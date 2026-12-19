import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { make } from "../src/build-web.mjs";
import { runSimulation, simulate } from "../src/sim.mjs";
import { validateTuningConfig } from "../src/tuning.mjs";
import { GENRE_STARTERS, loadStarter, playDrive } from "./genre-starters.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const loaded = new Map();
/** Each starter is scaffolded once, into a folder that is removed after the tests. */
async function starter(t, template) {
  if (!loaded.has(template)) loaded.set(template, await loadStarter(template));
  return loaded.get(template);
}
test.after(() => {
  for (const { dir } of loaded.values()) fs.rmSync(dir, { recursive: true, force: true });
});

const IMPORT_MAP = { three: "./vendor/three/build/three.module.js", "three/addons/": "./vendor/three/addons/", rapier: "./vendor/rapier/rapier.mjs" };

for (const template of GENRE_STARTERS) {
  test(`${template}: scaffolds a page that fits Studio, with its libraries and their licences`, async (t) => {
    const { dir, tuning } = await starter(t, template);
    for (const file of ["index.html", "game.js", "rules.mjs", "sim.mjs", "ludic-runtime.js", "ludic-sfx.js", "ludic/ludic.tuning.json", "ludic/drive.json", ".gitignore"]) {
      assert.ok(fs.existsSync(path.join(dir, file)), `${template} has no ${file}`);
    }
    for (const file of ["vendor/three/build/three.module.js", "vendor/three/build/three.core.js", "vendor/three/LICENSE", "vendor/rapier/rapier.mjs", "vendor/rapier/LICENSE"]) {
      assert.ok(fs.existsSync(path.join(dir, file)), `${template} has no ${file}`);
    }
    assert.match(fs.readFileSync(path.join(dir, "vendor/rapier/LICENSE"), "utf8"), /Apache License/);
    assert.match(fs.readFileSync(path.join(dir, "vendor/three/LICENSE"), "utf8"), /MIT License/);

    const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
    assert.deepEqual(JSON.parse(html.match(/<script type="importmap">([^]*?)<\/script>/)[1]).imports, IMPORT_MAP);
    assert.match(html, /width: min\(960px, 100vw, calc\(\(100vh - 30px\) \* 16 \/ 9\)\)/);
    assert.match(html, /aspect-ratio: 16 \/ 9/);
    assert.match(html, /overflow: hidden/);
    assert.match(html, /Starting the engine…/);
    assert.match(html, new RegExp(`<title>Test ${template}</title>`));

    const game = fs.readFileSync(path.join(dir, "game.js"), "utf8");
    assert.match(game, /game: "Test /, "the game's name is filled in");
    assert.match(game, /ludic\.runGame\(/);
    assert.match(game, /"KeyP" \|\| e\.code === "Escape"/, "P and Esc pause");
    assert.doesNotMatch(game, /resetRun\("auto"\)|setTimeout/, "a finished run waits for the player");
    // The variant letter on screen would tell a blind taster which version they are playing.
    assert.doesNotMatch(game + html, /Variant:|\$\{[^}]*[Vv]ariant[^}]*\}/);
    // Studio and the runtime restart the game when the version changes, so the page never needs to know which one it is.
    assert.doesNotMatch(game + html, /getActiveVariant|active_?[vV]ariant|currentVariant|ActiveVariant/);
    assert.equal(tuning.game, `Test ${template}`);

    const rules = fs.readFileSync(path.join(dir, "rules.mjs"), "utf8");
    assert.match(rules, /from "\.\/vendor\/rapier\/rapier\.mjs"/);
    assert.doesNotMatch(rules, /from "three"|document\.|window\./, "rules must run in Node");
    for (const file of ["rules.mjs", "sim.mjs"]) {
      const code = fs.readFileSync(path.join(dir, file), "utf8");
      const imports = [...code.matchAll(/^import .* from "([^"]+)";$/gm)].map((m) => m[1]);
      assert.deepEqual(imports.filter((from) => !from.startsWith("./")), [], `${file} must load in the browser as well as in Node`);
    }
  });

  test(`${template}: three distinct versions, and rules defaults that match the tuning file`, async (t) => {
    const { rules, tuning, values, sim, drive } = await starter(t, template);
    assert.equal(validateTuningConfig(tuning).valid, true, JSON.stringify(validateTuningConfig(tuning).errors));
    assert.deepEqual(Object.keys(tuning.variants), ["A", "B", "C"]);
    const signatures = new Set(["default", "A", "B", "C"].map((v) => JSON.stringify(values(v))));
    assert.equal(signatures.size, 4, "no version equals another or the defaults");
    for (const [key, param] of Object.entries(tuning.params)) assert.equal(rules.DEFAULTS[key], param.default, `${key}: rules.mjs and the tuning file disagree`);
    assert.deepEqual(Object.keys(rules.DEFAULTS).sort(), Object.keys(tuning.params).sort());

    // The same inputs lead somewhere different in each version: they feel different, not just read differently.
    const ends = new Set();
    for (const variant of ["A", "B", "C"]) {
      const world = rules.createWorld((key, fallback) => values(variant)[key] ?? fallback);
      let frames = 0;
      for (const step of drive.steps) for (let i = 0; i < (step.frames ?? step.max_frames) && frames < 240; i += 1, frames += 1) world.step(step.inputs);
      ends.add(JSON.stringify(world.player ? { ...world.player } : world.carPose()));
      world.free();
    }
    assert.equal(ends.size, 3);
    assert.equal(typeof sim.driverChoice, "function");
  });

  test(`${template}: the bots' game runs the same every time, and the greedy bot wins every version`, async (t) => {
    const { sim, values } = await starter(t, template);
    const options = { createGameFn: sim.createGame, runsPerPersona: 3, personas: ["greedy", "random"], seed: 11 };
    const first = await simulate({ ...options, config: values("A") });
    assert.deepEqual(await simulate({ ...options, config: values("A") }), first);
    for (const variant of ["A", "B", "C"]) {
      const report = await simulate({ createGameFn: sim.createGame, runsPerPersona: 6, personas: ["greedy", "noop"], config: values(variant) });
      assert.ok(report.personas.greedy.wins >= 4, `${template} ${variant}: greedy won ${report.personas.greedy.wins} of 6`);
      assert.equal(report.personas.noop.wins, 0, `${template} ${variant}: doing nothing must not win`);
      assert.equal(report.passed, true, JSON.stringify(report.red_flags));
    }
  });

  test(`${template}: ludic/drive.json wins the active version`, async (t) => {
    const { rules, tuning, values, drive } = await starter(t, template);
    const result = playDrive(rules, values(tuning.active_variant), drive);
    assert.equal(result.passed, true, `${template}: the drive no longer wins; record it again with "node tests/genre-starters.mjs ${template}"`);
    assert.equal(result.won, true);
    assert.ok(result.frames < 60 * 40, `${template} takes ${result.frames / 60} s`);
  });
}

test("web-racing: ludic sim loads the starter in its own process", async (t) => {
  const { dir } = await starter(t, "web-racing");
  const report = await runSimulation({ modulePath: path.join(dir, "sim.mjs"), runsPerPersona: 2, personas: ["greedy"], timeoutMs: 60_000 });
  assert.equal(report.personas.greedy.wins, 2);
});

test("a build of a genre starter keeps the libraries' licences beside them", async (t) => {
  const { dir } = await starter(t, "web-racing");
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-genre-build-"));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  const notes = [];
  await make({ root: dir, out, release: true, serve: [], tools: { source: dir }, stamp: { release: true }, notes });
  for (const file of ["vendor/rapier/rapier.mjs", "vendor/rapier/LICENSE", "vendor/three/build/three.module.js", "vendor/three/LICENSE"]) {
    assert.ok(fs.existsSync(path.join(out, file)), `the build has no ${file}`);
  }
  assert.doesNotMatch(notes.join("\n"), /LICENSE/);
});

test("web-racing: the creator's crash rules hold", async (t) => {
  const { rules } = await starter(t, "web-racing");
  const race = rules.createWorld();
  const drive = (frames, inputs = {}) => {
    const events = [];
    for (let i = 0; i < frames; i += 1) events.push(...race.step(inputs));
    return events;
  };
  try {
    // A square hit on a slower car leaves you at its speed: 33 m/s (120 km/h) into a car at 20 m/s.
    race.placeCar(0, 55, 33.3);
    assert.ok(drive(90, { gas: 1 }).includes("crash"));
    assert.ok(Math.abs(race.race.speed - 20) < 1, `ended at ${race.race.speed} m/s`);

    // Clipping a corner glances off and keeps most of the speed.
    race.reset();
    race.placeCar(1.55, 55, 33.3);
    assert.ok(drive(60).includes("hit"));
    assert.ok(race.race.lastHit.lost < 33.3 * 0.2, `lost ${race.race.lastHit.lost} m/s`);
    assert.ok(Math.abs(race.carPose().x) > 1.6, "and pushes the car aside");

    // A square hit on a pole stops you dead, and you can steer off it.
    race.reset();
    race.placeCar(8.5, 30, 30);
    assert.ok(drive(40, { gas: 1 }).includes("crash"));
    assert.ok(race.race.speed < 0.5, `still at ${race.race.speed} m/s`);
    drive(240, { gas: 1, steer: -1 });
    assert.ok(race.carPose().x < 7.5 && race.race.speed > 3, "steered off the pole");

    // The rumble strip drags harder the longer you stay on it.
    race.reset();
    race.placeCar(6.5, 20, 30);
    const loss = () => {
      const before = race.race.speed || 30;
      drive(1);
      return 1 - race.race.speed / before;
    };
    drive(11);
    const early = loss();
    drive(108);
    assert.ok(loss() > early * 2, "the drag at 2 s is much more than at 0.2 s");
  } finally {
    race.free();
  }
});

test("web-platformer: coyote time and jump buffering", async (t) => {
  const { rules, values } = await starter(t, "web-platformer");
  const make = (more) => rules.createWorld((key, fallback) => ({ ...values("A"), ...more })[key] ?? fallback);
  /** Runs off the first ledge, then presses jump `late` frames after the feet left it. */
  function jumpAfterEdge(world, late) {
    for (let i = 0; i < 600 && (world.player.grounded || world.run.phase === "ready"); i += 1) world.step({ move: 1 });
    for (let i = 0; i < late; i += 1) world.step({ move: 1 });
    return world.step({ move: 1, jump: 1 }).includes("jump");
  }
  const forgiving = make({ coyoteFrames: 6 });
  const strict = make({ coyoteFrames: 0 });
  assert.equal(jumpAfterEdge(forgiving, 3), true, "a jump just after the edge still works");
  assert.equal(jumpAfterEdge(strict, 3), false, "without coyote time it does not");

  /** Jumps, then presses jump again `early` frames before landing. Returns whether the second jump happened. */
  function jumpBeforeLanding(world, early) {
    world.step({ move: 0, jump: 1 });
    const frames = [];
    for (let i = 0; i < 200; i += 1) {
      const events = world.step({});
      frames.push(events);
      if (events.includes("land")) break;
    }
    const landedAt = frames.length;
    world.reset(); // the same jump again, now with a second press

    world.step({ move: 0, jump: 1 });
    let jumped = false;
    for (let i = 1; i <= landedAt + 2; i += 1) {
      const pressing = i >= landedAt - early;
      if (world.step({ jump: pressing ? 1 : 0 }).includes("jump") && i >= landedAt) jumped = true;
    }
    return jumped;
  }
  assert.equal(jumpBeforeLanding(make({ jumpBufferFrames: 8 }), 5), true, "a press just before landing jumps on landing");
  assert.equal(jumpBeforeLanding(make({ jumpBufferFrames: 0 }), 5), false, "without a buffer it is lost");
  assert.equal(jumpBeforeLanding(make({ jumpBufferFrames: 0 }), -1), true, "a press once standing always works");
  for (const world of [forgiving, strict]) world.free();
});

test("web-top-down-3d: holding dash dashes once, and a dash recharges", async (t) => {
  const { rules, values } = await starter(t, "web-top-down-3d");
  const world = rules.createWorld((key, fallback) => values("A")[key] ?? fallback);
  try {
    let dashes = 0;
    for (let i = 0; i < 120; i += 1) dashes += world.step({ move_x: 1, dash: 1 }).filter((e) => e === "dash").length;
    assert.equal(dashes, 1);
    world.step({ move_x: 1 });
    assert.equal(world.canDash(), true);
    assert.ok(world.step({ move_x: 1, dash: 1 }).includes("dash"));
  } finally {
    world.free();
  }
});

test("ludic new --template web-racing records the racing genre and copies the libraries", (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-genre-home-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const dir = path.join(home, "night-run");
  const env = { ...process.env, HOME: home, LUDIC_TASTE: path.join(home, "taste.json"), LUDIC_GAPS: path.join(home, "gaps.json") };
  execFileSync(process.execPath, [path.join(ROOT, "bin", "ludic.mjs"), "new", "--platform", "browser", "--taste-declined", "a test", "--template", "web-racing", "--dir", dir, "--name", "Night Run"], { env, encoding: "utf8" });
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "ludic", "STATE.json"), "utf8")).project.genre, "racing");
  assert.ok(fs.existsSync(path.join(dir, "vendor", "rapier", "rapier.mjs")));
  // Like web-3d, the copied libraries are recorded with their licences, and Git keeps three.js.
  const assets = fs.readFileSync(path.join(dir, "ludic", "ASSETS.json"), "utf8");
  for (const lib of ["vendor/three/", "vendor/rapier/"]) assert.ok(assets.includes(lib), `${lib} has an asset record`);
  assert.match(fs.readFileSync(path.join(dir, ".gitignore"), "utf8"), /^!\/vendor\/three\/build\/$/m);
});
