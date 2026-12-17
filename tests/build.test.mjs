import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FRAME_LIMITS_MS, createLudicRuntime } from "../runtime/web/ludic-runtime.js";
import { findBrowser } from "../src/browser.mjs";
import { buildGame } from "../src/build.mjs";
import { runCheck } from "../src/evidence.mjs";
import { migrateState } from "../src/migrate.mjs";
import { checkPerformance } from "../src/perf.mjs";
import { checkRelease } from "../src/release-check.mjs";
import { scaffoldToy } from "../src/scaffold.mjs";
import { initProject } from "../src/state.mjs";
import { STORES, loadStoreProfile, prepareStore } from "../src/stores.mjs";
import { analyzePlaytestBundle } from "../src/telemetry.mjs";
import { passPerformance, writeBudget, writeCapture } from "./measured.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(REPO, "bin", "ludic.mjs");
const ludic = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8" });
const read = (...parts) => fs.readFileSync(path.join(...parts), "utf8");

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-build-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}

function webGame(t) {
  const dir = tempDir(t);
  scaffoldToy(dir, { template: "web-canvas", name: "Build Test" });
  initProject(dir, { name: "Build Test" });
  const change = (file, from, to) => {
    const full = path.join(dir, file);
    const before = read(full);
    assert.ok(before.includes(from), `${file} has no "${from}"`);
    fs.writeFileSync(full, before.replace(from, to));
    return () => fs.writeFileSync(full, before);
  };
  return { dir, change };
}

const put = (dir, files) => {
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
};
const rules = (result) => [...new Set(result.problems.map((p) => p.rule))].sort();

let noBrowser = false;
try {
  findBrowser();
} catch (err) {
  noBrowser = err.message;
}

test("a release of the web starter is built, played, measured and clean, and the build for testers is not", { skip: noBrowser }, async (t) => {
  const { dir } = webGame(t);
  const release = await buildGame(dir, { release: true, capture: true, device: "Test computer" });
  assert.deepEqual(release.problems, []);
  assert.equal(release.passed, true);
  assert.ok(release.test_run.steps.length > 1 && release.test_run.steps.every((s) => s.reached !== false));
  assert.equal(release.release_check, "passed");
  const game = path.join(dir, release.folder, "game");
  assert.deepEqual(rules(checkRelease(game)), []);
  assert.ok(rules(checkRelease(path.join(dir, release.folder, "capture"))).includes("capture"));
  assert.ok(!fs.existsSync(path.join(game, "ludic", "ludic.tuning.json")));

  const capture = JSON.parse(read(dir, release.capture));
  assert.equal(capture.build.release, true);
  assert.equal(capture.device.name, "Test computer");
  assert.ok(capture.performance.p95_ms > 0);
  assert.ok(!JSON.stringify(capture).includes(os.homedir()));

  const testers = await buildGame(dir, {});
  assert.equal(testers.passed, true);
  assert.equal(testers.number, 2);
  const found = rules(checkRelease(path.join(dir, testers.folder, "game")));
  for (const rule of ["release", "variants", "controls"]) assert.ok(found.includes(rule), `${rule} is missing in ${found}`);
});

test("a game that throws, or asks for a missing file, fails its build", { skip: noBrowser }, async (t) => {
  const { dir, change } = webGame(t);
  const game = read(dir, "game.js");
  fs.writeFileSync(path.join(dir, "game.js"), `${game}\nsetTimeout(() => { throw new Error("boom on purpose"); }, 50);\nnew Image().src = "art/not-there.png";\n`);
  const broken = await buildGame(dir, {});
  assert.equal(broken.passed, false);
  assert.match(broken.problems.join("\n"), /boom on purpose/);
  assert.match(broken.problems.join("\n"), /art\/not-there\.png/);
  assert.equal(JSON.parse(read(dir, "ludic", "builds.json")).builds[0].result, "failed");
  fs.writeFileSync(path.join(dir, "game.js"), game);
  change("ludic/drive.json", '"win"', '"never_happens"');
  const stuck = await buildGame(dir, {});
  assert.match(stuck.problems.join("\n"), /Step \d of the drive file was not reached/);
});

test("a bad drive file or a missing engine stops a build before it starts", async (t) => {
  const { dir } = webGame(t);
  put(dir, { "ludic/drive.json": '{ "schema_version": "1.0.0", "steps": [{ "until": "win" }] }' });
  await assert.rejects(buildGame(dir, {}), /ludic\/drive\.json cannot be played/);
  assert.ok(!fs.existsSync(path.join(dir, "ludic-builds")));

  const godot = tempDir(t);
  scaffoldToy(godot, { template: "godot", name: "G" });
  const { status, stderr } = spawnSync(process.execPath, [CLI, "build", "--dir", godot], { encoding: "utf8", env: { ...process.env, LUDIC_GODOT: path.join(godot, "no-godot") } });
  assert.equal(status, 1);
  assert.match(stderr, /LUDIC_GODOT names/);
});

test("the budget names what is too slow, what nobody decided and what nobody measured", (t) => {
  const { dir } = webGame(t);
  writeCapture(dir);
  assert.equal(checkPerformance(dir).status, "undecided");
  passPerformance(dir);
  assert.equal(checkPerformance(dir).status, "passed");

  writeCapture(dir, (c) => Object.assign(c.performance, { p95_ms: 47, memory_mb: null }));
  const slow = checkPerformance(dir);
  assert.equal(slow.status, "failed");
  assert.deepEqual(slow.findings.map((f) => f.limit), ["p95_ms"]);
  assert.match(slow.findings[0].problem, /frame time.*47 ms.*1\.2 s into the run, in step 2/);
  assert.deepEqual(slow.unchecked, ["memory: not measured"]);

  for (const [change, says] of [
    [(c) => (c.build.release = false), /not from a release build/],
    [(c) => (c.played = false), /no drive file/],
    [(c) => (c.performance.seconds = 0.4), /only 0\.4 seconds/],
    [(c) => (c.passed = false), /the run itself failed/],
  ]) {
    writeCapture(dir, change);
    const result = checkPerformance(dir);
    assert.equal(result.status, "failed");
    assert.match(result.problems.join(), says);
  }
  writeBudget(dir, { fps: 60 });
  writeCapture(dir);
  assert.throws(() => checkPerformance(dir), /unknown limit "fps"/);
});

test("a baseline finds what got slower, but only under the same conditions", (t) => {
  const { dir } = webGame(t);
  passPerformance(dir);
  const older = writeCapture(dir, (c) => (c.captured_at = "2026-11-01T00:00:00.000Z"), "0-older");
  assert.equal(checkPerformance(dir, { baseline: older }).status, "passed");
  writeCapture(dir, (c) => (c.performance.load_ms = 900));
  assert.deepEqual(checkPerformance(dir, { baseline: older }).findings.map((f) => f.limit), ["load_ms"]);
  writeCapture(dir, (c) => (c.device.name = "Another computer"));
  assert.match(checkPerformance(dir, { baseline: older }).problems.join(), /other conditions/);
});

test("a saved performance result needs a measurement of the game as it is now", async (t) => {
  const { dir, change } = webGame(t);
  passPerformance(dir);
  assert.equal((await runCheck(dir, { kind: "performance" })).record.passed, true);
  await assert.rejects(runCheck(dir, { kind: "performance", command: [process.execPath, "-e", ""] }), /leave out the command/);
  change("rules.mjs", "FIXED_DT = 1 / 60", "FIXED_DT = 1 / 50");
  assert.equal((await runCheck(dir, { kind: "performance" })).record.passed, false);
});

test("the release check reads compiled programs and Godot's packed files", (t) => {
  const stamp = (more) => JSON.stringify({ schema_version: "1.0.0", commit: "abc", uncommitted_changes: false, source_tree: "x", number: 1, release: true, capture: false, ...more }, null, 2);
  const unity = (mode, build) => {
    const dir = tempDir(t);
    put(dir, {
      "Game_Data/globalgamemanagers": "x",
      "Game_Data/Managed/Assembly-CSharp.dll": Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from(mode, "utf16le")]),
      "Game_Data/StreamingAssets/ludic.build.json": build,
    });
    return checkRelease(dir);
  };
  assert.equal(unity("LUDIC_MODE_RELEASE", stamp()).status, "passed");
  assert.deepEqual(rules(unity("LUDIC_MODE_DEVELOPMENT", stamp())), ["controls"]);
  assert.deepEqual(rules(unity("LUDIC_MODE_RELEASE", stamp({ release: false }))), ["release"]);
  assert.deepEqual(rules(unity("LUDIC_MODE_RELEASE", "{")), ["stamp"]);

  const godot = (content) => {
    const dir = tempDir(t);
    put(dir, { "Game.pck": `GDPC\0\0${content}\0\0`, "Game.x86_64": "x" });
    return rules(checkRelease(dir));
  };
  assert.deepEqual(godot(stamp()), []);
  assert.deepEqual(godot(stamp({ release: false }) + '{ "active_variant": "A" }'), ["release", "variants"]);
  assert.deepEqual(godot(stamp({ capture: true })), ["capture"]);
  assert.deepEqual(godot("nothing"), ["stamp"]);
  assert.throws(() => checkRelease(tempDir(t)), /does not look like a finished game/);
});

test("all engines count frames in the same groups and write the same file version", () => {
  const bridges = {
    unity: read(REPO, "runtime/unity/LudicBridge.Drive.cs") + read(REPO, "runtime/unity/LudicBridge.cs"),
    godot: read(REPO, "runtime/godot/LudicBridge.gd"),
    unreal: read(REPO, "runtime/unreal/LudicBridge/Source/LudicBridge/Private/LudicFrames.h") + read(REPO, "runtime/unreal/LudicBridge/Source/LudicBridge/Private/LudicBridgeSubsystem.cpp") + read(REPO, "runtime/unreal/LudicBridge/Source/LudicBridge/Private/LudicDrive.cpp"),
  };
  const { schema_version } = createLudicRuntime({}).exportBundle();
  for (const [engine, text] of Object.entries(bridges)) {
    assert.ok(text.includes(FRAME_LIMITS_MS.join(", ")), `${engine} has other limits`);
    assert.ok(text.includes(schema_version), `${engine} does not write ${schema_version}`);
    for (const type of ["frame_report", "long_frame", "input_delay", "error"]) assert.ok(text.includes(`"${type}"`), `${engine} never sends ${type}`);
  }
});

test("speed is summed over reports, and files from before have none", () => {
  const report = (fast, slow, worst, errors = 0) => {
    const histogram = new Array(FRAME_LIMITS_MS.length + 1).fill(0);
    histogram[FRAME_LIMITS_MS.indexOf(17)] = fast;
    histogram[FRAME_LIMITS_MS.indexOf(50)] = slow;
    return { type: "frame_report", t_ms: 10000, frames: fast + slow, worst_ms: worst, worst_at_ms: 4000, long_frames: 0, errors, histogram };
  };
  const bundle = (events) => ({ schema_version: "1.2.0", source: "bot", game: "G", sessions: [{ session_id: "S", tester: "T", events: [{ type: "attempt_start", t_ms: 0 }, ...events] }] });
  const { performance } = analyzePlaytestBundle(bundle([report(900, 0, 17), report(10, 90, 49, 3), { type: "error", t_ms: 5, message: "boom", where: "game.js:1", count: 1 }]));
  assert.deepEqual([performance.frames, performance.p50_ms, performance.p95_ms, performance.worst_moment.ms, performance.errors], [1000, 17, 49, 49, 3]);
  assert.equal(performance.different_errors[0].message, "boom");
  assert.equal(analyzePlaytestBundle({ ...bundle([]), schema_version: "1.0.0" }).performance, null);
});

test("every store entry names an official page and a date, and stores differ", (t) => {
  const official = { steam: /^(partner\.steamgames|store\.steampowered)\.com$/, itch: /^itch\.io$/, ios: /^developer\.apple\.com$/, android: /^(support\.google|developer\.android)\.com$/, web: /^(developer\.mozilla\.org|web\.dev)$/ };
  for (const store of STORES) {
    const { read_on, entries } = loadStoreProfile(store);
    assert.match(read_on, /^\d{4}-\d\d-\d\d$/);
    assert.equal(new Set(entries.map((e) => e.id)).size, entries.length);
    for (const e of entries) {
      assert.match(new URL(e.source_url).hostname, official[store], e.id);
      assert.ok(e.requirement && e.source_title && ["person_must_do", "tool_can_check", "agent_can_prepare"].includes(e.who), e.id);
    }
  }
  const { dir } = webGame(t);
  const texts = ["steam", "itch"].map((store) => read(dir, prepareStore(dir, { store, today: "2026-12-20" }).file));
  assert.notEqual(texts[0], texts[1]);
  for (const text of texts) {
    const entries = text.match(/^- \[ \] .*$/gm).length;
    assert.equal(text.match(/Source: \[.+\]\(https:\/\/.+\), .*read 2026-12-17/g).length, entries);
    assert.match(text, /A person submits/);
  }
  assert.throws(() => prepareStore(dir, { store: "gog" }), /Use one of: steam/);
});

test("a store list keeps marks and notes, and says when it is old", (t) => {
  const { dir } = webGame(t);
  const first = prepareStore(dir, { store: "itch", today: "2026-12-20" });
  assert.deepEqual(first.warnings, []);
  const file = path.join(dir, first.file);
  fs.writeFileSync(file, read(file).replace(/- \[ \] (.*<!-- itch-cover-image -->)/, "- [x] $1\n\n  - Note: made by Maya"));
  const again = prepareStore(dir, { store: "itch", today: "2027-06-01" });
  assert.equal(again.open, first.open - 1);
  assert.match(read(file), /- \[x\] .*<!-- itch-cover-image -->/);
  assert.match(read(file), /- Note: made by Maya/);
  assert.match(again.warnings[0], /166 days old/);
  assert.equal(ludic("store-ready", "--dir", dir).status, 1);
});

test("a small project reviews its release too, also after an upgrade", (t) => {
  const dir = tempDir(t);
  const { state } = initProject(dir, { name: "Small", scale: "lightweight" });
  const ids = (s) => s.stages["9"].criteria.map((c) => c.id);
  assert.ok(ids(state).includes("S09-C4"));
  const old = structuredClone(state);
  old.schema_version = "1.0.0";
  old.stages["9"].criteria = old.stages["9"].criteria.filter((c) => c.id !== "S09-C4");
  assert.deepEqual(ids(migrateState(old).state), ids(state));
});

test("a build stops when the tuning file cannot be used, or the number was taken", async (t) => {
  const { dir } = webGame(t);
  const file = path.join(dir, "ludic", "ludic.tuning.json");
  const before = read(file);
  const tuning = JSON.parse(before);
  const [key] = Object.keys(tuning.params);
  tuning.params[key].max = tuning.params[key].min;
  for (const text of [JSON.stringify(tuning), "{"]) {
    fs.writeFileSync(file, text);
    await assert.rejects(buildGame(dir, { release: true }), /tuning file cannot be used/);
  }
  assert.ok(!fs.existsSync(path.join(dir, "ludic-builds")));
  fs.writeFileSync(file, before);
  await assert.rejects(buildGame(dir, { number: 1.5 }), /whole number/);
  put(dir, { "ludic/builds.json": JSON.stringify({ schema_version: "1.0.0", builds: [{ number: 7 }] }) });
  await assert.rejects(buildGame(dir, { number: 7 }), /already is a build 7/);
});

test("a syntax error fails a web build soon, and an old build folder is noticed", { skip: noBrowser }, async (t) => {
  const { dir } = webGame(t);
  const made = tempDir(t);
  fs.cpSync(dir, made, { recursive: true });
  fs.cpSync(made, path.join(dir, "dist"), { recursive: true });
  put(dir, { "dist/ludic-builds/1-old/index.html": "old" });
  const later = new Date(Date.now() + 60_000);
  fs.utimesSync(path.join(dir, "rules.mjs"), later, later);
  const old = await buildGame(dir, { from: "dist", number: 12 });
  assert.equal(old.number, 12);
  assert.match(old.notes.join(), /newer than everything in dist/);
  assert.ok(!fs.existsSync(path.join(dir, old.folder, "game", "ludic-builds")));
  fs.appendFileSync(path.join(dir, "game.js"), "\nconst = 1;\n");
  const startedAt = Date.now();
  const broken = await buildGame(dir, {});
  assert.match(broken.problems.join(), /SyntaxError/);
  assert.ok(Date.now() - startedAt < 60_000);
});

test("a page that was hidden counts no giant frame, and one error does not stop the game", (t) => {
  const globals = ["window", "document", "requestAnimationFrame"];
  const before = globals.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
  t.after(() => globals.forEach((name, i) => (before[i] ? Object.defineProperty(globalThis, name, before[i]) : delete globalThis[name])));
  const listeners = {};
  const listen = (type, fn) => (listeners[type] ??= []).push(fn);
  let next = null;
  let now = 0;
  Object.assign(globalThis, { window: { addEventListener: listen }, document: { addEventListener: listen, visibilityState: "visible", hidden: false }, requestAnimationFrame: (fn) => (next = fn) });
  const frame = (ms) => next((now += ms));
  const runtime = createLudicRuntime({ game: "G" });
  let drawn = 0;
  runtime.runGame({ step() {}, reset() {}, state: () => ({}), draw() { drawn += 1; if (drawn === 4) throw new Error("once"); } });
  for (const fn of listeners.load ?? []) fn();
  for (let i = 0; i < 3; i += 1) frame(16);
  assert.throws(() => frame(16), /once/);
  for (let i = 0; i < 5; i += 1) frame(16);
  assert.ok(drawn >= 9, `drew ${drawn} times`);
  for (const fn of listeners.visibilitychange) fn();
  frame(6_000);
  frame(16);
  const report = runtime.exportBundle().sessions[0].events.findLast((e) => e.type === "frame_report");
  assert.equal(report.worst_ms, 16);
  assert.equal(report.left_out_ms.hidden, 6_000);
});

test("limits that were not checked are named, and an older measurement says so", (t) => {
  const { dir, change } = webGame(t);
  passPerformance(dir);
  const file = path.join(dir, "ludic", "BUDGET.json");
  const budget = JSON.parse(read(file));
  Object.assign(budget.platforms, { browser: { p95_ms: 5 }, Android: { p95_ms: 1 }, macOS: { p95_ms: null } });
  fs.writeFileSync(file, JSON.stringify(budget));
  const result = checkPerformance(dir);
  assert.equal(result.unchecked.length, 2);
  assert.match(result.unchecked.join(), /"browser".*"Android"/);
  assert.deepEqual(result.notes, []);
  change("ludic/ludic.tuning.json", '"moveSpeed": 340', '"moveSpeed": 341');
  assert.match(checkPerformance(dir).notes.join(), /tuning has changed/);
  assert.match(read(dir, prepareStore(dir, { store: "web" }).file), /passed \(the tuning has changed/);
});

test("addresses of running servers are refused, and placeholders are only noted", (t) => {
  const check = (code) => {
    const dir = tempDir(t);
    put(dir, { "index.html": "<p>", "a.js": code, "ludic/ludic.build.json": JSON.stringify({ release: true, commit: "a" }) });
    return checkRelease(dir);
  };
  for (const url of ["http://localhost:8080", "//localhost:8080/x", "ws://192.168.1.20:4173", "http://10.0.0.2:80", "http://172.20.1.1:3000"]) assert.deepEqual(rules(check(`f("${url}")`)), ["address"], url);
  for (const url of ["http://localhost", "http://127.0.0.1/"]) {
    const result = check(`new URL(u, "${url}")`);
    assert.equal(result.status, "passed");
    assert.match(result.notes.join(), /placeholder/);
  }
  for (const url of ["https://example.com:8080", "http://172.40.1.1:3000", "http://localhost.example.com"]) assert.ok(!/placeholder|network/.test(JSON.stringify(check(`f("${url}")`))), url);
});

test("the CI template makes a build, also when there are builds from somebody's own computer", { skip: noBrowser || process.platform === "win32" }, (t) => {
  const { dir } = webGame(t);
  put(dir, { "ludic/builds.json": JSON.stringify({ schema_version: "1.0.0", builds: [{ number: 1 }, { number: 2 }] }) });
  const line = read(REPO, "starter/ci/github-actions.yml").match(/- run: node \.ludic\/bin\/ludic\.mjs (build .*)/)[1].replace("${{ github.run_number }}", "1");
  const { status, stdout } = spawnSync("sh", ["-c", `"$0" "$1" ${line}`, process.execPath, CLI], { cwd: dir, encoding: "utf8" });
  assert.equal(status, 0);
  assert.equal(JSON.parse(stdout).number, 100001);
});
