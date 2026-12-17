import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { scaffoldToy } from "../src/scaffold.mjs";
import { initTuningConfig, loadTuningConfig, resolveVariantValues, validateTuningConfig } from "../src/tuning.mjs";
import { runSimulation } from "../src/sim.mjs";

function makeTempDir(prefix = "ludic-scaf-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("scaffoldToy creates self-contained web-canvas toy whose sim.mjs passes bot simulation", async () => {
  const dir = makeTempDir();
  try {
    const res = scaffoldToy(dir, { template: "web-canvas", name: "Dash Toy" });
    assert.ok(res.files.includes("index.html"));
    assert.ok(res.files.includes("game.js"));
    assert.ok(res.files.includes("sim.mjs"));
    assert.ok(res.files.includes("ludic-runtime.js"));
    assert.ok(res.files.includes("ludic-sfx.js"));

    // Protect existing files without --force
    assert.throws(() => scaffoldToy(dir, { template: "web-canvas" }), /Refusing to overwrite/);

    const { config } = loadTuningConfig(dir);
    assert.equal(validateTuningConfig(config).valid, true);

    const simRes = await runSimulation({
      modulePath: path.join(dir, "sim.mjs"),
      runsPerPersona: 20,
      maxSteps: 400,
    });
    assert.equal(simRes.passed, true);
    assert.equal(simRes.personas.noop.win_rate, 0);
    assert.ok(simRes.personas.greedy.win_rate >= 0.8);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("scaffoldToy creates valid godot and unity starters", () => {
  const godotDir = makeTempDir();
  const unityDir = makeTempDir();
  try {
    const g = scaffoldToy(godotDir, { template: "godot", name: "Godot Toy" });
    assert.ok(g.files.includes("project.godot"));
    assert.ok(fs.existsSync(path.join(godotDir, "scripts", "LudicBridge.gd")));

    const u = scaffoldToy(unityDir, { template: "unity", name: "Unity Toy" });
    assert.ok(u.files.includes(path.join("Assets", "Scripts", "LudicBridge.cs")));
    assert.ok(fs.existsSync(path.join(unityDir, "Assets", "StreamingAssets", "ludic.tuning.json")));
  } finally {
    fs.rmSync(godotDir, { recursive: true, force: true });
    fs.rmSync(unityDir, { recursive: true, force: true });
  }
});

/** Plays game.js itself with a pretend browser, one frame per step, and returns where the player is after each frame. */
const PLAY_GAME = `
import fs from "node:fs";
const handlers = {};
let frame;
const blank = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => "" : k === "width" ? 800 : k === "height" ? 420 : t[k] ?? blank()), set: () => true, apply: () => blank() });
globalThis.window = { location: { port: "" }, addEventListener: (type, fn) => (handlers[type] ??= []).push(fn) };
globalThis.document = { getElementById: blank, createElement: blank, body: blank() };
globalThis.requestAnimationFrame = (fn) => (frame = fn);
globalThis.fetch = async (url) => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(url, "utf8")) });
const send = (type, code) => handlers[type].forEach((fn) => fn({ code, key: code }));
const keys = JSON.parse(process.argv[2]);
await import("./game.js");
const out = [];
// Half a step away from the next one, so rounding never decides when a step happens.
let now = performance.now();
frame(now);
frame((now += 1000 / 120));
for (const [type, code] of keys) {
  if (type) send(type, code);
  frame((now += 1000 / 60 + 1e-6));
  const { x, y, grounded } = window.LudicRuntime.state();
  out.push([x, y, grounded]);
}
console.log(JSON.stringify(out));
`;

test("the playable toy and the simulator follow the same rules", async (t) => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  scaffoldToy(dir, { template: "web-canvas", name: "Same Rules" });
  fs.writeFileSync(path.join(dir, "package.json"), '{"type":"module"}');
  fs.writeFileSync(path.join(dir, "play.mjs"), PLAY_GAME);
  const keys = [["keydown", "ArrowRight"], ...Array(40).fill([]), ["keydown", "Space"], ["keyup", "Space"], ...Array(100).fill([]), ["keydown", "Space"], ["keyup", "Space"], ...Array(130).fill([]), ["keyup", "ArrowRight"], ...Array(20).fill([])];
  const played = spawnSync(process.execPath, ["play.mjs", JSON.stringify(keys)], { cwd: dir, encoding: "utf8" });
  assert.equal(played.status, 0, played.stderr);
  const game = JSON.parse(played.stdout);

  const { createWorld } = await import(pathToFileURL(path.join(dir, "rules.mjs")));
  const values = resolveVariantValues(loadTuningConfig(dir).config, "A");
  const world = createWorld((key, fallback) => values[key] ?? fallback);
  let direction = 0;
  const seen = new Set();
  let hasWon = false;
  const simulated = keys.map(([type, code]) => {
    if (code === "ArrowRight") direction = type === "keydown" ? 1 : 0;
    // After a win, the toy waits until the player wants to play again.
    if (hasWon) {
      if (type === "keydown") {
        world.reset();
        hasWon = false;
      }
      return [Math.round(world.player.x), Math.round(world.player.y), world.player.grounded];
    }
    const events = world.step({ direction, jump: type === "keydown" && code === "Space" });
    events.forEach((e) => seen.add(e));
    hasWon = events.includes("win");
    if (events.includes("retry")) world.reset();
    return [Math.round(world.player.x), Math.round(world.player.y), world.player.grounded];
  });
  assert.deepEqual(game.map(([x, y, grounded]) => [Math.round(x), Math.round(y), grounded]), simulated);
  assert.deepEqual([...seen], ["jump", "win", "fail", "retry"]);

  const rules = path.join(dir, "rules.mjs");
  fs.writeFileSync(rules, fs.readFileSync(rules, "utf8").replace("const events = [];", "throw new Error('broken rules');"));
  const broken = await runSimulation({ modulePath: path.join(dir, "sim.mjs"), runsPerPersona: 1 });
  assert.equal(broken.passed, false);
  assert.match(broken.red_flags[0].summary, /broken rules/);
});

test("simulations use the project's tuning file and say which values they used", (t) => {
  const dir = makeTempDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  scaffoldToy(dir, { template: "web-canvas", name: "Tuned" });
  const sim = (...args) => {
    const res = spawnSync(process.execPath, [path.resolve("bin", "ludic.mjs"), "sim", path.join(dir, "sim.mjs"), "--runs", "10", ...args], { encoding: "utf8" });
    return { ...res, report: res.stdout && JSON.parse(res.stdout) };
  };
  const base = path.join(dir, "base.json");
  const first = sim("--out", base);
  assert.equal(first.status, 0);
  assert.deepEqual([first.report.tuning.file, first.report.tuning.variant, first.report.tuning.values.moveSpeed], ["ludic/ludic.tuning.json", "A", 340]);
  assert.deepEqual(first.report.tuning.never_read, ["screenShakeScale"]);
  assert.equal(sim("--variant", "B").report.tuning.values.moveSpeed, 290);
  assert.deepEqual(sim("--set", "gravity=1500").report.tuning.changed, { gravity: 1500 });
  assert.match(sim("--set", "nope=1").stderr, /not in the tuning file/);
  assert.match(sim("--set", "gravity=1").stderr, /from 400 to 3000/);

  // The bots must not count as the game reading a value.
  const rules = path.join(dir, "rules.mjs");
  const source = fs.readFileSync(rules, "utf8");
  fs.writeFileSync(rules, source.replace('getParam("coyoteTimeMs", 120)', "0"));
  assert.deepEqual(sim().report.tuning.never_read.sort(), ["coyoteTimeMs", "screenShakeScale"]);
  fs.writeFileSync(rules, source);

  const file = path.join(dir, "ludic", "ludic.tuning.json");
  const config = JSON.parse(fs.readFileSync(file, "utf8"));
  config.variants.A.jumpVelocity = config.params.jumpVelocity.min;
  fs.writeFileSync(file, JSON.stringify(config));
  const low = sim("--baseline", base);
  assert.notEqual(low.status, 0);
  assert.equal(low.report.regression.passed, false);
  assert.ok(low.report.red_flags.some((f) => f.code === "IMPOSSIBLE_OR_UNSOLVABLE"));
});

test("values tuned before the engine was chosen move to where the engine reads them", (t) => {
  for (const [template, place] of [["godot", "ludic.tuning.json"], ["unity", "Assets/StreamingAssets/ludic.tuning.json"]]) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-tuned-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const { path: file, config } = initTuningConfig(dir, { genre: "action", game: "G" });
    config.variants.A.jumpVelocity = 555;
    fs.writeFileSync(file, JSON.stringify(config));
    assert.equal(scaffoldToy(dir, { template, name: "G" }).tuning_moved_from, path.join("ludic", "ludic.tuning.json"));
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, place), "utf8")).variants.A.jumpVelocity, 555);
    assert.equal(fs.existsSync(file), false);
  }
});
