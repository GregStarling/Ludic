import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { recordPlayer, recordResult, readBar, startTests } from "../src/bar.mjs";
import { describeBuild } from "../src/build-info.mjs";
import { addContentItem } from "../src/content.mjs";
import { adoptProject, loadState, updateCriterion } from "../src/state.mjs";
import { maya, watched, writeTestBar } from "./people.mjs";

const git = (dir, ...args) => spawnSync("git", args, { cwd: dir, encoding: "utf8" });

/** A project in stage 7 with a bar, in Git, whose comparison said stop. */
function stopped(t, files = {}) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-notes-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  adoptProject(dir, { stage: 7, scale: "lightweight", name: "Ripple" });
  for (const [name, text] of Object.entries({ "game.js": "console.log(1)\n", ...files })) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
  writeTestBar(dir, { comparison: "5 players, 10 minutes, pass 3, stop 1", returns: undefined, moment: "5 players, pass 3, stop 1" });
  for (const c of loadState(dir).stages[7].criteria) {
    updateCriterion(dir, 7, c.id, { status: "complete", evidence_type: c.human_only ? "human_playtest" : "document", observer: "Maya", summary: "Done", ref: c.human_only ? watched(dir) : "ludic/VISION.md", confirmation: maya() });
  }
  addContentItem(dir, { title: "World", tier: "must" });
  for (const args of [["init", "-q"], ["config", "user.email", "t@t"], ["config", "user.name", "t"], ["add", "-A"], ["commit", "-qm", "game"]]) git(dir, ...args);
  startTests(dir, "comparison");
  const test = readBar(dir).tests.at(-1);
  for (const p of test.players) recordPlayer(dir, p.id, { keeps: "theirs", why: "Other one", knew: "no", knows_maker: "no", minutes: "10" });
  assert.equal(recordResult(dir, "comparison", { confirmation: maya() }).result.verdict, "stop");
  return dir;
}

const status = (dir) => spawnSync(process.execPath, [path.resolve("bin", "ludic.mjs"), "status", "--dir", dir], { encoding: "utf8", env: { ...process.env, LUDIC_TASTE: path.join(dir, "taste.json") } }).stdout;

test("a note written after a stop changes neither the status nor the bar's view of the game", (t) => {
  const dir = stopped(t);
  fs.writeFileSync(path.join(dir, "playtest-notes.txt"), "players got lost\n");
  assert.doesNotMatch(status(dir), /BT-001: game files have changed since/);
  assert.throws(() => startTests(dir, "comparison"), /the game has not changed since/);
  // A real change is seen by both.
  fs.writeFileSync(path.join(dir, "game.js"), "console.log(2)\n");
  assert.match(status(dir), /BT-001: game files have changed since/);
  startTests(dir, "comparison");
  assert.equal(readBar(dir).tests.at(-1).id, "BT-002");
});

test("text that a game loads by ID or by a built path is game data, not a note", (t) => {
  const guid = "3f1c2a9b8d7e4f60a1b2c3d4e5f60718";
  const dir = stopped(t, {
    "Assets/Dialogue/intro.txt": "Guard: Halt!\n",
    "Assets/Dialogue/intro.txt.meta": `fileFormatVersion: 2\nguid: ${guid}\n`,
    "Assets/Scenes/Main.unity": `lines: {fileID: 4900000, guid: ${guid}, type: 3}\n`,
    "levels/3.txt": "#####\n#...#\n",
    "game.js": "fetch(`levels/${n}.txt`)\n",
  });
  const tree = () => describeBuild(dir, { gameTree: true }).game_tree;
  for (const [file, text] of [["Assets/Dialogue/intro.txt", "Guard: Welcome.\n"], ["levels/3.txt", "#####\n#.@.#\n"]]) {
    const before = tree();
    fs.writeFileSync(path.join(dir, file), text);
    assert.notEqual(tree(), before, `${file} is part of the game`);
  }
  const before = tree();
  fs.writeFileSync(path.join(dir, "ideas.txt"), "more fish\n");
  assert.equal(tree(), before, "a note beside the game is not part of it");
});
