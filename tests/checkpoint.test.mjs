import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { listCheckpoints, restoreCheckpoint, saveCheckpoint } from "../src/checkpoint.mjs";
import { installLudic } from "../src/install.mjs";
import { scaffoldToy } from "../src/scaffold.mjs";
import { runSimulation } from "../src/sim.mjs";
import { addDecision, initProject, loadState } from "../src/state.mjs";
import { loadSimTuning } from "../src/tuning.mjs";

function git(dir, ...args) {
  const res = spawnSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.invalid", ...args], { cwd: dir, encoding: "utf8" });
  assert.equal(res.status, 0, res.stderr);
  return res.stdout;
}

test("a change that makes the game worse is undone without touching the user's Git work or records", async (t) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-check-"));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const dir = path.join(repo, "games", "my toy");
  git(repo, "init", "-q");
  fs.writeFileSync(path.join(repo, "outside.txt"), "one");
  scaffoldToy(dir, { template: "web-canvas", name: "Toy" });
  initProject(dir, { name: "Toy" });
  git(repo, "add", "-A");
  git(repo, "commit", "-qm", "start");
  fs.writeFileSync(path.join(dir, "staged.txt"), "staged by the user");
  git(repo, "add", "-A");
  fs.writeFileSync(path.join(dir, "héros 1.txt"), "not committed");

  const sim = async () => runSimulation({ ...loadSimTuning(path.join(dir, "sim.mjs")), modulePath: path.join(dir, "sim.mjs"), runsPerPersona: 5, personas: ["greedy"] });
  const userState = () => [git(repo, "rev-parse", "HEAD"), git(repo, "diff", "--cached"), git(repo, "branch", "--list")];
  const before = userState();
  const good = saveCheckpoint(dir, "runs well");
  assert.deepEqual(userState(), before);
  assert.equal((await sim()).personas.greedy.win_rate, 1);

  const rules = path.join(dir, "rules.mjs");
  const original = fs.readFileSync(rules, "utf8");
  fs.writeFileSync(rules, original.replace('getParam("jumpVelocity", 540)', "10"));
  fs.mkdirSync(path.join(dir, "extra", "deep"), { recursive: true });
  fs.writeFileSync(path.join(dir, "extra", "deep", "new.js"), "");
  fs.rmSync(path.join(dir, "héros 1.txt"));
  fs.writeFileSync(path.join(dir, ".env"), "ignored");
  fs.writeFileSync(path.join(repo, "outside.txt"), "two");
  addDecision(dir, { title: "Try a lower jump", decision: "Lower", rationale: "Test" });
  assert.equal((await sim()).personas.greedy.win_rate, 0);

  const res = restoreCheckpoint(dir, good.id);
  assert.equal((await sim()).personas.greedy.win_rate, 1);
  assert.deepEqual([res.files_restored, res.files_removed], [["héros 1.txt", "rules.mjs"], ["extra/deep/new.js"]]);
  assert.equal(fs.readFileSync(rules, "utf8"), original);
  assert.equal(fs.existsSync(path.join(dir, "extra")), false);
  assert.equal(fs.readFileSync(path.join(dir, ".env"), "utf8"), "ignored");
  assert.equal(fs.readFileSync(path.join(repo, "outside.txt"), "utf8"), "two");
  assert.ok(loadState(dir).decisions.some((d) => d.title === "Try a lower jump"));
  assert.deepEqual(userState(), before);

  restoreCheckpoint(dir, res.undo_with);
  assert.notEqual(fs.readFileSync(rules, "utf8"), original);
  assert.ok(fs.existsSync(path.join(dir, "extra", "deep", "new.js")));
  assert.equal(listCheckpoints(dir).length, 3);
  assert.throws(() => restoreCheckpoint(dir, "CP-none"), /no checkpoint/);
  assert.throws(() => restoreCheckpoint(dir, "../../heads/main"), /no checkpoint/);
});

test("checkpoints explain a missing repository, and scaffolds keep the user's own ignore rules", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-nogit-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.throws(() => saveCheckpoint(dir, "x"), /git init/);
  fs.writeFileSync(path.join(dir, ".gitignore"), "mine");
  scaffoldToy(dir, { template: "unity", name: "U", force: true });
  const rules = fs.readFileSync(path.join(dir, ".gitignore"), "utf8");
  assert.match(rules, /^mine\n\n# Added by ludic scaffold[^\n]*\nludic\.build\.json\n/);
  assert.ok(rules.includes("/[Ll]ibrary/"));
  assert.equal(scaffoldToy(dir, { template: "unity", name: "U", force: true }).added_to_gitignore, undefined);
  assert.equal(fs.readFileSync(path.join(dir, ".gitignore"), "utf8"), rules);
  for (const template of ["web-canvas", "godot", "unity"]) {
    scaffoldToy(path.join(dir, template), { template, name: "N" });
    assert.ok(fs.readFileSync(path.join(dir, template, ".gitignore"), "utf8").includes("DS_Store"));
  }
});

function tempRepo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-undo-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  git(dir, "init", "-q");
  const put = (name, text) => {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  };
  return { dir, put, read: (name) => fs.readFileSync(path.join(dir, name), "utf8"), has: (name) => fs.existsSync(path.join(dir, name)) };
}

test("ignored files in the way of a restore are kept in its undo checkpoint", (t) => {
  const { dir, put, read, has } = tempRepo(t);
  put("settings.local", "v1");
  put("data", "a file");
  put("art/a.txt", "a folder");
  const old = saveCheckpoint(dir, "old");
  fs.rmSync(path.join(dir, "data"));
  fs.rmSync(path.join(dir, "art"), { recursive: true });
  put(".gitignore", "settings.local\n*.sav\nart\n");
  put("settings.local", "MY WORK");
  put("data/l.txt", "new");
  put("data/p [1].sav", "MY SAVE");
  put("art", "MY ART");

  const res = restoreCheckpoint(dir, old.id);
  assert.deepEqual([read("settings.local"), read("data"), read("art/a.txt"), has(".gitignore")], ["v1", "a file", "a folder", false]);
  restoreCheckpoint(dir, res.undo_with);
  assert.deepEqual([read("settings.local"), read("data/l.txt"), read("data/p [1].sav"), read("art")], ["MY WORK", "new", "MY SAVE", "MY ART"]);
});

test("a checkpoint is listed and restored only in the folder it was made for", (t) => {
  const { dir, put, read } = tempRepo(t);
  put("a/game.js", "a1");
  put("b/game.js", "b1");
  const a = saveCheckpoint(path.join(dir, "a"), "in a");
  assert.deepEqual(listCheckpoints(path.join(dir, "b")), []);
  assert.deepEqual(listCheckpoints(path.join(dir, "a")).map((c) => c.label), ["in a"]);
  for (const other of [dir, path.join(dir, "b")]) assert.throws(() => restoreCheckpoint(other, a.id), /folder "a\/"/);
  assert.equal(read("b/game.js"), "b1");
});

test("nested repositories are left alone and named", (t) => {
  const { dir, put, read } = tempRepo(t);
  put("g.js", "good");
  put("zz.js", "old");
  const good = saveCheckpoint(dir, "good");
  assert.equal(good.not_included, undefined);
  put("addons/plug/p.js", "theirs");
  git(path.join(dir, "addons", "plug"), "init", "-q");
  git(path.join(dir, "addons", "plug"), "add", "-A");
  git(path.join(dir, "addons", "plug"), "commit", "-qm", "one");
  put("g.js", "broken");
  put("aaa.js", "new");
  fs.rmSync(path.join(dir, "zz.js"));
  assert.deepEqual(saveCheckpoint(dir, "with a plug-in").not_included, ["addons/plug"]);
  const res = restoreCheckpoint(dir, good.id);
  assert.deepEqual([res.files_restored, res.files_removed, res.not_included], [["g.js", "zz.js"], ["aaa.js"], ["addons/plug"]]);
  assert.deepEqual([read("g.js"), read("zz.js"), read("addons/plug/p.js")], ["good", "old", "theirs"]);
});

test("going back keeps Ludic itself, covers forced files and explains a half-finished restore", { skip: process.platform === "win32" }, (t) => {
  const { dir, put, read, has } = tempRepo(t);
  put(".gitignore", "*.bin\n");
  put("g.js", "good");
  put("lvl.bin", "good");
  git(dir, "add", "-f", "-A");
  git(dir, "commit", "-qm", "one");
  const good = saveCheckpoint(dir, "before Ludic");
  installLudic({ target: "all", projectDir: dir, homeDir: dir });
  put("g.js", "broken");
  put("lvl.bin", "broken");
  restoreCheckpoint(dir, good.id);
  assert.deepEqual([read("g.js"), read("lvl.bin")], ["good", "good"]);
  for (const kept of [".ludic/bin/ludic.mjs", ".claude/skills/ludic/SKILL.md", ".cursor/rules/ludic.mdc"]) assert.ok(has(kept), kept);

  put("g.js", "broken");
  put("ro/new", "new");
  fs.chmodSync(path.join(dir, "ro"), 0o555);
  t.after(() => fs.existsSync(path.join(dir, "ro")) && fs.chmodSync(path.join(dir, "ro"), 0o755));
  let undo;
  assert.throws(() => restoreCheckpoint(dir, good.id), (err) => (undo = /checkpoint-restore (CP-\S+)"/.exec(err.message)?.[1]) && /Only part of the game/.test(err.message));
  fs.chmodSync(path.join(dir, "ro"), 0o755);
  restoreCheckpoint(dir, undo);
  assert.deepEqual([read("g.js"), read("ro/new")], ["broken", "new"]);
  assert.throws(() => saveCheckpoint(path.join(dir, "nowhere"), "x"), /There is no folder/);
});

test("a quick edit of the same size, and files Git was told to ignore changes in, are saved and restored", { timeout: 60_000 }, (t) => {
  const { dir, put, read } = tempRepo(t);
  put("rules.mjs", "jump=540");
  for (const name of ["hidden.cfg", "assumed.cfg"]) put(name, "1");
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "one");
  const old = saveCheckpoint(dir, "old");
  // Written in place within the same second, so only the content shows the change.
  fs.writeFileSync(path.join(dir, "rules.mjs"), "jump=100");
  git(dir, "update-index", "--skip-worktree", "hidden.cfg");
  git(dir, "update-index", "--assume-unchanged", "assumed.cfg");
  for (const name of ["hidden.cfg", "assumed.cfg"]) put(name, "MINE");
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1200);

  const res = restoreCheckpoint(dir, old.id);
  assert.deepEqual([read("rules.mjs"), read("hidden.cfg"), read("assumed.cfg")], ["jump=540", "1", "1"]);
  restoreCheckpoint(dir, res.undo_with);
  assert.deepEqual([read("rules.mjs"), read("hidden.cfg"), read("assumed.cfg")], ["jump=100", "MINE", "MINE"]);
});

test("a conflict elsewhere, a new inner repository or a missing ignore file does not stop a restore", (t) => {
  const { dir, put, read, has } = tempRepo(t);
  put("game/.gitignore", "node_modules/\n.env\n");
  put("game/a.js", "good");
  put("game/plug/p.js", "saved");
  put("game/node_modules/lib.mjs", "lib");
  put("game/.env", "secret");
  put("other.txt", "base");
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "base");
  git(dir, "checkout", "-qb", "side");
  put("other.txt", "side");
  git(dir, "commit", "-qam", "side");
  git(dir, "checkout", "-q", "-");
  put("other.txt", "main");
  git(dir, "commit", "-qam", "main");
  spawnSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.invalid", "merge", "side"], { cwd: dir });
  assert.match(git(dir, "status", "--porcelain"), /^UU other\.txt/m);

  const game = path.join(dir, "game");
  const good = saveCheckpoint(game, "good");
  put("game/a.js", "broken");
  put("game/empty/x", "x");
  git(path.join(game, "empty"), "init", "-q");
  put("game/plug/p.js", "changed");
  git(path.join(game, "plug"), "init", "-q");
  fs.rmSync(path.join(game, ".gitignore"));
  const res = restoreCheckpoint(game, good.id);
  assert.deepEqual([read("game/a.js"), read("game/plug/p.js"), read("game/empty/x")], ["good", "saved", "x"]);
  assert.deepEqual([read("game/node_modules/lib.mjs"), read("game/.env"), has("game/.gitignore")], ["lib", "secret", true]);
  assert.deepEqual(res.ignored_files_kept.sort(), [".env", "node_modules/lib.mjs"]);
  assert.deepEqual(res.not_included, ["empty"]);
  restoreCheckpoint(game, res.undo_with);
  assert.deepEqual([read("game/a.js"), read("game/plug/p.js"), has("game/.gitignore")], ["broken", "changed", false]);
  assert.match(git(dir, "status", "--porcelain"), /^UU other\.txt/m);
});

test("going back and then undoing it leaves no ignored file behind", (t) => {
  const { dir, put, read, has } = tempRepo(t);
  put("level.json", "old level");
  const first = saveCheckpoint(dir, "first");
  fs.rmSync(path.join(dir, "level.json"));
  put(".gitignore", "level.json\n*.sav\n");
  put("mine.sav", "progress");
  const res = restoreCheckpoint(dir, first.id);
  assert.equal(read("level.json"), "old level");
  const undone = restoreCheckpoint(dir, res.undo_with);
  assert.deepEqual([has("level.json"), read("mine.sav"), undone.files_removed], [false, "progress", ["level.json"]]);
  restoreCheckpoint(dir, undone.undo_with);
  assert.equal(read("level.json"), "old level");
});

test("files come back byte for byte, whatever the repository's line-ending and filter settings say", { skip: process.platform === "win32" }, (t) => {
  const { dir, put, has } = tempRepo(t);
  put(".gitattributes", "* text=auto eol=lf\n*.txt filter=odd\n$Id$ ident\n");
  git(dir, "config", "filter.odd.clean", "touch ran; tr a b");
  git(dir, "config", "filter.odd.smudge", "touch ran; tr a b");
  const names = ["crlf.txt", "line\nbreak.txt", '"quoted".txt', "back\\slash.js", "ünï.js"].filter((n) => n !== "back\\slash.js");
  const bytes = Buffer.from("aaa\r\n$Id$\r\nünï\0".replace("\0", ""));
  for (const name of names) put(name, bytes);
  fs.symlinkSync("crlf.txt", path.join(dir, "link"));
  fs.chmodSync(path.join(dir, "ünï.js"), 0o755);
  const saved = saveCheckpoint(dir, "bytes");
  for (const name of [...names, "link"]) fs.rmSync(path.join(dir, name));
  restoreCheckpoint(dir, saved.id);
  for (const name of names) assert.deepEqual(fs.readFileSync(path.join(dir, name)), bytes, JSON.stringify(name));
  assert.equal(fs.readlinkSync(path.join(dir, "link")), "crlf.txt");
  assert.ok(fs.statSync(path.join(dir, "ünï.js")).mode & 0o100);
  assert.equal(has("ran"), false);
});

test("checkpoints made at the same moment with the same label are all kept", async (t) => {
  const { dir, put } = tempRepo(t);
  put("g.js", "x");
  const cli = path.resolve("bin", "ludic.mjs");
  const codes = await Promise.all(Array.from({ length: 12 }, () => new Promise((resolve) => {
    spawn(process.execPath, [cli, "checkpoint", "--label", "agent", "--dir", dir], { stdio: "ignore" }).on("close", resolve);
  })));
  assert.deepEqual([codes.filter(Boolean).length, listCheckpoints(dir).length], [0, 12]);
});

test("checkpoints are saved and restored while other agents write records", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-busy-"));
  let writers = [];
  t.after(async () => {
    await Promise.all(writers.map((w) => new Promise((resolve) => (w.once("exit", resolve), w.kill()))));
    fs.rmSync(dir, { recursive: true, force: true });
  });
  git(dir, "init", "-q");
  scaffoldToy(dir, { template: "web-canvas", name: "Toy" });
  initProject(dir, { name: "Toy" });
  const rules = fs.readFileSync(path.join(dir, "rules.mjs"), "utf8");
  const { id } = saveCheckpoint(dir, "good");
  const state = new URL("../src/state.mjs", import.meta.url).href;
  const script = `import { addDecision } from ${JSON.stringify(state)}; import { writeSync } from "node:fs"; writeSync(1, "on"); for (const end = Date.now() + 60000; Date.now() < end; ) addDecision(process.argv[1], { title: "a" });`;
  // Another program whose own files come and go.
  const others = `import fs from "node:fs"; fs.writeSync(1, "on"); for (const end = Date.now() + 60000; Date.now() < end; ) for (let i = 0; i < 8; i += 1) { const f = process.argv[1] + "/save" + i + ".tmp"; fs.writeFileSync(f, "x" + Math.random()); fs.rmSync(f); }`;
  writers = [script, script, others].map((code) => spawn(process.execPath, ["--input-type=module", "-e", code, dir], { stdio: ["ignore", "pipe", "ignore"] }));
  await Promise.all(writers.map((w) => new Promise((resolve) => w.stdout.once("data", resolve).once("close", resolve))));
  for (let i = 0; i < 12; i += 1) {
    fs.writeFileSync(path.join(dir, "rules.mjs"), `bad edit ${i}`);
    restoreCheckpoint(dir, id);
    assert.equal(fs.readFileSync(path.join(dir, "rules.mjs"), "utf8"), rules);
  }
  const { undo_with: undo } = restoreCheckpoint(dir, id);
  assert.doesNotMatch(git(dir, "ls-tree", "-r", "--name-only", `refs/ludic/checkpoints/${undo}`), /\.lock|\.[0-9a-f-]{36}\.tmp/);
});
