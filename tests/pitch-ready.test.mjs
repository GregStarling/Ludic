// Taste before ideas: the trial pitched four games before knowing what the creator liked, and they disliked the one
// that was built. Ludic now refuses to start a game until it knows one game they love and one they dislike.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const CLI = path.resolve("bin", "ludic.mjs");

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-pitch-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const env = { ...process.env, HOME: path.join(root, "home"), LUDIC_TASTE: path.join(root, "taste.json"), LUDIC_GAPS: path.join(root, "gaps.json") };
  // No terminal: taste-add saves an entry that waits for the person, as when an agent records their answers.
  const run = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", env, input: "" });
  return { root, run, game: path.join(root, "game") };
}

test("with no taste, ludic taste says not ready and ludic new refuses with the two questions", (t) => {
  const { run, game } = setup(t);
  const taste = run("taste");
  assert.equal(taste.status, 0, taste.stderr);
  assert.match(taste.stdout, /Not ready to pitch: do not pitch game ideas or start a game until you know a game they love and a game they dislike/);
  const res = run("new", "--dir", game, "--platform", "browser");
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /What is one game you love, and why\?/);
  assert.match(res.stderr, /What is one game you dislike, and why\?/);
  assert.match(res.stderr, /--taste-declined/);
  assert.equal(fs.existsSync(path.join(game, "ludic", "STATE.json")), false, "nothing is created");
});

test("ludic new asks where people will play, and sends non-browser platforms to the tools catalog", (t) => {
  const { run, game } = setup(t);
  let res = run("new", "--dir", game, "--taste-declined", "just testing");
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /where people will play.*--platform browser\|phone\|computer\|console\|vr/s);
  res = run("new", "--dir", game, "--platform", "phone", "--taste-declined", "just testing");
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /plays on phones with nothing to install/);
  assert.match(res.stderr, /LUDIC-M20/);
  assert.equal(fs.existsSync(path.join(game, "ludic", "STATE.json")), false);
});

test("a liked quality is not a loved game: only entries naming a game count", (t) => {
  const { run } = setup(t);
  const add = run("taste-add", "--kind", "liked", "--about", "camera", "--words", "the classic chase camera", "--more", "steady camera");
  assert.equal(add.status, 0, add.stderr);
  assert.match(run("taste").stdout, /Not ready to pitch/);
});

test("one loved and one disliked game, still waiting for confirmation, are enough to start", (t) => {
  const { run, game } = setup(t);
  let res = run("taste-add", "--kind", "liked", "--game", "An arcade racer", "--about", "other", "--words", "simple, fast fun", "--more", "simple controls");
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /Game: An arcade racer\./);
  assert.match(run("taste").stdout, /until you know a game they dislike\. Ask "What is one game you dislike, and why\?"/);
  res = run("taste-add", "--kind", "disliked", "--game", "A slow sim", "--about", "pacing", "--words", "too slow to get going", "--less", "slow starts");
  assert.equal(res.status, 0, res.stderr);
  const taste = run("taste");
  assert.match(taste.stdout, /Ready to pitch: they love An arcade racer and dislike A slow sim\./);
  assert.match(taste.stdout, /2 more wait for the person and do not count yet/, "waiting entries still do not count as taste");

  res = run("new", "--dir", game, "--platform", "browser", "--name", "Night Run");
  assert.equal(res.status, 0, res.stderr);
  const state = JSON.parse(fs.readFileSync(path.join(game, "ludic", "STATE.json"), "utf8"));
  assert.equal(state.project.platform, "browser");
  assert.equal(state.overrides.length, 0);
});

test("a creator who declines to answer can start, and it is saved as their decision", (t) => {
  const { run, game } = setup(t);
  const res = run("new", "--dir", game, "--platform", "web", "--taste-declined", "I just want to try the starter first");
  assert.equal(res.status, 0, res.stderr);
  const state = JSON.parse(fs.readFileSync(path.join(game, "ludic", "STATE.json"), "utf8"));
  assert.equal(state.project.platform, "browser");
  assert.equal(state.overrides.length, 1);
  assert.match(state.overrides[0].rationale, /I just want to try the starter first/);
  assert.equal(state.overrides[0].authorized_by, "user");
  assert.ok(state.decisions.some((d) => d.rationale === "I just want to try the starter first"));
  assert.equal(run("check", "--dir", game).status, 0, "the saved state is still valid");
});
