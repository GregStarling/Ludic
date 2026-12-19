// Lesson from the Neon Mile trial: browser games should start on proven tools (three.js and Rapier, LUDIC-M20),
// with rules that run the same in Node and the browser, and a page that fits Studio's frame from the start.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { openPlay } from "../src/play-host.mjs";
import { runProjectSimulation } from "../src/project-sim.mjs";
import { SCAFFOLD_TEMPLATES, scaffoldToy } from "../src/scaffold.mjs";
import { VENDOR_DIR } from "../src/scaffold-3d.mjs";
import { gameFileRefusal } from "../src/studio-guard.mjs";
import { loadTuningConfig, resolveVariantValues, validateTuningConfig } from "../src/tuning.mjs";

const CLI = path.resolve("bin", "ludic.mjs");

function tmpDir(t, prefix = "ludic-web3d-") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const VENDORED = ["vendor/three/build/three.module.js", "vendor/three/build/three.core.js", "vendor/three/LICENSE", "vendor/rapier/rapier.mjs", "vendor/rapier/LICENSE"];

test("web-3d copies three.js and Rapier, with their licences, into the project's own vendor folder", (t) => {
  assert.ok(SCAFFOLD_TEMPLATES.includes("web-3d"));
  const dir = tmpDir(t);
  const res = scaffoldToy(dir, { template: "web-3d", name: 'Roll <"Night"> & Co $& $$' });
  for (const rel of VENDORED) {
    assert.ok(res.files.includes(rel), `${rel} is listed`);
    const from = path.join(VENDOR_DIR, rel.replace(/^vendor\//, ""));
    assert.ok(fs.readFileSync(path.join(dir, rel)).equals(fs.readFileSync(from)), `${rel} is copied byte for byte`);
  }
  assert.match(fs.readFileSync(path.join(dir, "vendor/three/LICENSE"), "utf8"), /The MIT License/);
  assert.match(fs.readFileSync(path.join(dir, "vendor/rapier/LICENSE"), "utf8"), /Apache License\s+Version 2\.0/);
  assert.match(fs.readFileSync(path.join(dir, "vendor/three/build/three.core.js"), "utf8"), /const REVISION = '187'/);
  assert.equal(res.files.filter((f) => f.startsWith("vendor/")).length, VENDORED.length, "only the libraries the template needs");

  // three.js lives in vendor/three/build/, so the project's ignore rules must not hide it from Git.
  const ignored = fs.readFileSync(path.join(dir, ".gitignore"), "utf8").split("\n");
  assert.ok(ignored.includes("/build/") && !ignored.includes("build/") && !ignored.includes("dist/"));
  const hasGit = !spawnSync("git", ["init", "-q"], { cwd: dir }).error;
  if (hasGit) {
    const git = spawnSync("git", ["check-ignore", "--no-index", "-q", "vendor/three/build/three.module.js"], { cwd: dir });
    assert.equal(git.status, 1, "Git does not ignore vendored three.js");
    fs.rmSync(path.join(dir, ".git"), { recursive: true, force: true });
  }

  const page = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  const importMap = JSON.parse(page.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(importMap.imports, {
    three: "./vendor/three/build/three.module.js",
    "three/addons/": "./vendor/three/addons/",
    rapier: "./vendor/rapier/rapier.mjs",
  });
  assert.match(page, /width: min\(960px, 100vw, calc\(\(100vh - 30px\) \* 16 \/ 9\)\)/);
  assert.match(page, /aspect-ratio: 16 \/ 9/);
  assert.match(page, /html, body \{[^}]*overflow: hidden/);
  assert.match(page, /Starting the engine…/);
  assert.ok(page.includes("<title>Roll &lt;&quot;Night&quot;&gt; &amp; Co $&amp; $$ —"));

  const game = fs.readFileSync(path.join(dir, "game.js"), "utf8");
  assert.ok(game.includes('const GAME_NAME = "Roll <\\"Night\\"> & Co $& $$";'));
  assert.match(game, /from "three"/);
  assert.match(game, /ludic\.runGame\(/);
  const rules = fs.readFileSync(path.join(dir, "rules.mjs"), "utf8");
  assert.match(rules, /from "\.\/vendor\/rapier\/rapier\.mjs"/, "rules import Rapier by path, so Node runs them too");
  assert.deepEqual([...rules.matchAll(/^import .* from "([^"]+)";$/gm)].map((m) => m[1]), ["./vendor/rapier/rapier.mjs"], "rules need nothing but Rapier");
  const code = rules.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(code, /three|document|window|Math\.(random|sin|cos|hypot)|Date\.now|performance\.now/, "no browser, clock or chance in the rules");

  const { config } = loadTuningConfig(path.join(dir, "ludic", "ludic.tuning.json"));
  assert.equal(validateTuningConfig(config).valid, true);
  assert.equal(config.game, 'Roll <"Night"> & Co $& $$');
  assert.deepEqual(Object.keys(config.variants), ["A", "B", "C"]);
  assert.equal(new Set(Object.values(config.variants).map((v) => JSON.stringify(v))).size, 3, "three distinct variants");

  assert.throws(() => scaffoldToy(dir, { template: "web-3d" }), /Refusing to overwrite/);
});

test("Git keeps three.js: in a web-3d game whose folder already ignored build/, and in Ludic's own copy beside any starter", (t) => {
  if (spawnSync("git", ["--version"]).error) return t.skip("Git is not installed");
  const ignoredBy = (dir, rel) => spawnSync("git", ["check-ignore", "--no-index", "-q", rel], { cwd: dir }).status === 0;

  const game = tmpDir(t);
  fs.writeFileSync(path.join(game, ".gitignore"), "build/\ndist/\n");
  spawnSync("git", ["init", "-q"], { cwd: game });
  scaffoldToy(game, { template: "web-3d", name: "Old Folder" });
  assert.equal(ignoredBy(game, "vendor/three/build/three.module.js"), false, "the game's three.js is kept");
  assert.equal(ignoredBy(game, "build/game.zip"), true, "the folder's own build/ rule still works");

  // A project-scope install puts Ludic, with starter/vendor/three/build/, in .ludic/. A clone missing it cannot run Ludic.
  for (const template of SCAFFOLD_TEMPLATES.filter((name) => name.startsWith("web-") || name === "godot" || name === "unity")) {
    const dir = tmpDir(t);
    spawnSync("git", ["init", "-q"], { cwd: dir });
    scaffoldToy(dir, { template, name: template });
    assert.equal(ignoredBy(dir, ".ludic/starter/vendor/three/build/three.module.js"), false, `${template}: Ludic's own three.js is kept`);
  }
});

test("the web-3d rules run headless in Node: the same seed and inputs give the same result, also after a reset", async (t) => {
  const dir = tmpDir(t);
  scaffoldToy(dir, { template: "web-3d", name: "Same Every Time" });
  const { config } = loadTuningConfig(path.join(dir, "ludic", "ludic.tuning.json"));
  const { createWorld, FIXED_DT } = await import(pathToFileURL(path.join(dir, "rules.mjs")).href);
  const { createGame } = await import(pathToFileURL(path.join(dir, "sim.mjs")).href);
  assert.equal(FIXED_DT, 1 / 60);

  const trace = (world) => {
    const out = [];
    for (let i = 0; i < 420; i += 1) {
      const events = world.step({ dx: 1, dy: i % 90 < 20 ? 1 : 0, jump: i % 70 === 0 });
      out.push([world.player.px, world.player.py, world.player.pz, ...events]);
      if (world.isOver()) break;
    }
    return out;
  };
  const values = resolveVariantValues(config, "A");
  const world = createWorld((k, f) => values[k] ?? f);
  const first = trace(world);
  world.reset();
  assert.deepEqual(trace(world), first, "a reset world plays exactly like a new one");
  assert.deepEqual(trace(createWorld((k, f) => values[k] ?? f)), first);
  world.dispose();

  // A bot that holds forward and jumps at each edge wins every variant.
  for (const variant of ["A", "B", "C"]) {
    const play = (seed) => {
      const game = createGame(seed, resolveVariantValues(config, variant));
      const states = [];
      for (let n = 0; n < 400 && !game.isDone(); n += 1) {
        const best = game.getLegalActions().reduce((a, b) => (b.scoreHint > a.scoreHint ? b : a));
        game.step(best);
        states.push(game.getState());
      }
      return { states, result: game.getResult() };
    };
    const once = play(11);
    assert.deepEqual(play(11), once, `variant ${variant}: same seed, same game`);
    assert.equal(once.result.won, true, `variant ${variant}: a careful bot wins`);
  }

  // Ludic's own simulator, in its own process, agrees with itself.
  const runSim = () => runProjectSimulation(path.join(dir, "sim.mjs"), { projectDir: dir, runsPerPersona: 3, maxSteps: 200, seed: 7 });
  const a = await runSim();
  const b = await runSim();
  assert.deepEqual(a.personas, b.personas);
  assert.equal(a.personas.greedy.wins, 3);
  assert.equal(a.personas.random.crashes + a.personas.greedy.crashes, 0);
});

test("ludic new starts on web-3d when no template is named, and ludic check is clean", (t) => {
  const root = tmpDir(t, "ludic-web3d-new-");
  const env = { ...process.env, HOME: path.join(root, "home"), LUDIC_TASTE: path.join(root, "taste.json"), LUDIC_GAPS: path.join(root, "gaps.json") };
  const game = path.join(root, "game");
  const run = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", env, input: "" });
  // The creator named a game they love and one they dislike, so "ludic new" may start.
  assert.equal(run("taste-add", "--kind", "liked", "--game", "An arcade racer", "--about", "other", "--words", "simple, fast fun", "--more", "simple controls").status, 0);
  assert.equal(run("taste-add", "--kind", "disliked", "--game", "A slow sim", "--about", "pacing", "--words", "too slow to get going", "--less", "slow starts").status, 0);
  const made = run("new", "--dir", game, "--platform", "browser");
  assert.equal(made.status, 0, made.stderr);
  const out = JSON.parse(made.stdout);
  assert.equal(out.scaffold.template, "web-3d");
  for (const rel of VENDORED) assert.ok(fs.existsSync(path.join(game, rel)), rel);
  const check = run("check", "--dir", game);
  assert.equal(check.status, 0, check.stdout + check.stderr);
  assert.equal(JSON.parse(check.stdout).clean, true);
  // The vendored libraries arrive with asset records; only a person's approval is left for a release.
  assert.deepEqual(out.scaffold.asset_records, ["vendor/three/", "vendor/rapier/"]);
  const assets = run("assets-check", "--dir", game);
  assert.equal(JSON.parse(assets.stdout).status, "passed", assets.stdout + assets.stderr);
  const release = JSON.parse(run("assets-check", "--dir", game, "--release").stdout);
  assert.deepEqual(release.problems.flatMap((p) => p.problems), ["nobody approved this version", "nobody approved this version"]);
  const scope = run("scope-check", "--dir", game);
  assert.deepEqual(JSON.parse(scope.stdout).warnings, [], "the starter itself raises no scope warnings");
  assert.equal(run("new", "--dir", path.join(root, "flat"), "--platform", "browser", "--taste-declined", "x", "--template", "web-canvas").status, 0, "the 2D starters still work");
});

test("Studio and builds serve the licences of vendored libraries", () => {
  const allowed = { given: [], exts: [], paths: [] };
  for (const rel of ["vendor/three/LICENSE", "vendor/rapier/LICENSE", "vendor/lib/NOTICE", "vendor/lib/COPYING", "vendor/three/build/three.module.js"]) {
    assert.equal(gameFileRefusal(rel, allowed), null, rel);
  }
  assert.match(gameFileRefusal("vendor/lib/LICENSE.key", allowed), /does not know/);
  assert.match(gameFileRefusal(".secret/LICENSE", allowed), /hidden/);
});

test("web-3d plays in a real browser: it fits any window, pauses on P, and waits for the player after a fall", async (t) => {
  const dir = tmpDir(t);
  scaffoldToy(dir, { template: "web-3d", name: "Browser Roll" });
  const host = await openPlay(dir, { seed: 3, variant: "B" });
  t.after(() => host.close());
  assert.equal(host.canDrive, true, "the game started and Ludic can drive it");
  assert.deepEqual(host.errors(), []);
  // The page never shows which version is playing: that would unblind Studio's tasting flight.
  const showsNoVersion = async (when) => {
    const shown = await host.ask(() => document.body.innerText);
    assert.doesNotMatch(shown, /variant/i, `${when}: ${shown}`);
    assert.doesNotMatch(shown, /\b[ABC]\b/, `${when}: ${shown}`);
  };
  await showsNoVersion("at the start");

  for (const [width, height] of [[1280, 720], [800, 450], [640, 600], [1600, 500]]) {
    await host.tell("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    const fit = await host.ask(() => {
      const stage = document.getElementById("stage").getBoundingClientRect();
      const page = document.scrollingElement;
      return {
        stage: { w: stage.width, h: stage.height, top: stage.top, bottom: stage.bottom, left: stage.left, right: stage.right },
        scrolls: page.scrollHeight > innerHeight || page.scrollWidth > innerWidth,
        message: document.getElementById("message").textContent,
        canvas: Boolean(document.querySelector("#stage canvas")),
      };
    });
    const { stage } = fit;
    assert.equal(fit.scrolls, false, `${width}×${height}: no page scroll`);
    assert.ok(stage.left >= 0 && stage.right <= width && stage.top >= 0 && stage.bottom <= height - 29, `${width}×${height}: stage fits with room for the line below (${JSON.stringify(stage)})`);
    assert.ok(Math.abs(stage.w / stage.h - 16 / 9) < 0.02, `${width}×${height}: 16:9`);
    assert.ok(stage.w <= 960.5, `${width}×${height}: at most 960 wide`);
    assert.equal(fit.message, "", "the engine has started");
    assert.equal(fit.canvas, true);
  }
  await host.tell("Emulation.clearDeviceMetricsOverride");

  // P pauses inside the game, with real keys; P again goes on.
  let played = await host.play({ keys: ["KeyP"], ms: 150 });
  assert.equal(played.state.paused, true);
  await showsNoVersion("paused");
  const pausedAt = played.state.x;
  played = await host.play({ keys: ["KeyW"], ms: 300 });
  assert.equal(played.state.x, pausedAt, "nothing moves while paused");
  played = await host.play({ keys: ["Escape"], ms: 150 });
  assert.equal(played.state.paused, false, "Esc goes on too");

  // Keys typed into a text field, such as Ludic's own panel, stay there and do not play.
  await host.ask(() => {
    const field = Object.assign(document.createElement("input"), { id: "typing" });
    document.body.append(field);
    field.focus();
  });
  const before = played.state.x;
  played = await host.play({ keys: ["KeyW"], ms: 300 });
  assert.equal(await host.ask(() => document.getElementById("typing").value), "w");
  assert.equal(played.state.x, before, "typing W did not roll the ball");
  await host.ask(() => document.getElementById("typing").remove());

  // Chrome and Node play the same world: the same inputs end in the same place, to the centimetre.
  const { createWorld } = await import(pathToFileURL(path.join(dir, "rules.mjs")).href);
  const { config } = loadTuningConfig(path.join(dir, "ludic", "ludic.tuning.json"));
  const values = resolveVariantValues(config, "B");
  const node = createWorld((k, f) => values[k] ?? f);
  await host.reset(3);
  for (const { frames, inputs } of [
    { frames: 25, inputs: { move_x: 1, move_y: 1 } },
    { frames: 30, inputs: { move_x: 1, jump: 1 } },
    { frames: 50, inputs: { move_x: 1, move_y: -1 } },
    { frames: 40, inputs: { move_x: -1 } },
  ]) {
    played = await host.play({ frames, inputs });
    for (let i = 0; i < frames; i += 1) node.step({ dx: inputs.move_x, dy: inputs.move_y ?? 0, jump: Boolean(inputs.jump) && i === 0 });
    const { px, pz, py } = node.player;
    assert.deepEqual([played.state.x, played.state.z, played.state.height], [px, pz, py].map((n) => Math.round(n * 100) / 100), JSON.stringify(inputs));
  }
  assert.equal(node.isOver(), null, "both are still playing, so the comparison means something");
  assert.ok(node.player.pz < 0 && node.player.px > 3, `the ball went somewhere (${node.player.px}, ${node.player.pz})`);
  node.dispose();

  // Roll off the side, then wait: the game stays over until the player presses a key.
  await host.reset(3);
  played = await host.play({ until: { state: "failed", equals: true }, max_frames: 600, inputs: { move_y: 1 } });
  assert.equal(played.state.failed, true);
  played = await host.play({ frames: 240, inputs: {} });
  assert.equal(played.state.failed, true, "no restart by itself");
  await showsNoVersion("after a fall");
  played = await host.play({ frames: 2, inputs: { jump: 1 } });
  assert.equal(played.state.failed, false, "Space starts again");
  assert.deepEqual(host.errors(), []);
});

test("a web-3d page missing a vendored library says it could not start, instead of starting the engine forever", async (t) => {
  const dir = tmpDir(t);
  scaffoldToy(dir, { template: "web-3d", name: "Missing Rapier" });
  fs.rmSync(path.join(dir, "vendor", "rapier", "rapier.mjs"));
  const host = await openPlay(dir, { seed: 1 });
  t.after(() => host.close());
  assert.equal(host.canDrive, false);
  assert.match(await host.ask(() => document.getElementById("message").textContent), /^The game could not start: a file it needs did not load/);
});
