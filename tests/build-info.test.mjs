import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describeBuild, findOlderEvidence, writeStamp } from "../src/build-info.mjs";
import { scaffoldToy } from "../src/scaffold.mjs";
import { adoptProject, loadState, updateCriterion } from "../src/state.mjs";
import { createStudioServer } from "../src/studio.mjs";
import { ingestPlaytestBundle } from "../src/telemetry.mjs";
import { loadTuningConfig, resolveVariantValues } from "../src/tuning.mjs";
import { createLudicRuntime } from "../runtime/web/ludic-runtime.js";
import { cleanPlayedBuild } from "../src/build-info.mjs";

const CLI = path.resolve("bin", "ludic.mjs");

function git(dir, ...args) {
  const res = spawnSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.invalid", ...args], { cwd: dir, encoding: "utf8" });
  assert.equal(res.status, 0, res.stderr);
  return res.stdout;
}

function makeProject(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-build-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  git(dir, "init", "-q");
  scaffoldToy(dir, { template: "web-canvas", name: "Toy" });
  adoptProject(dir, { stage: 4, name: "Toy" });
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "start");
  return dir;
}

function makeBundle(dir, session = {}) {
  const { config } = loadTuningConfig(dir);
  // Unity keeps 32-bit numbers, which must not look like a change.
  const values = Object.fromEntries(Object.entries(resolveVariantValues(config, "A")).map(([k, v]) => [k, Math.fround(v)]));
  return {
    schema_version: "1.1.0",
    source: "human",
    game: "Toy",
    sessions: [{
      session_id: "S", tester: "Maya", tester_confirmed_at: "2026-01-01T00:00:00Z",
      build: { platform: "web", engine: "web", app_version: "0.3", stamp: JSON.parse(JSON.stringify(writeStamp(dir))) },
      tuning: [{ t_ms: 0, variant: "A", values }], events: [{ type: "attempt_start", t_ms: 1 }], ...session,
    }],
  };
}

const reasons = (dir) => Object.fromEntries(findOlderEvidence(dir, loadState(dir)).map((f) => [f.id, f.reasons.join("; ")]));
const setTuning = (dir, change) => {
  const { path: file, config } = loadTuningConfig(dir);
  change(config);
  fs.writeFileSync(file, JSON.stringify(config, null, 2));
};

test("a playtest is flagged once the tuning or game files it was played with have changed", (t) => {
  const dir = makeProject(t);
  const before = git(dir, "count-objects", "-v");
  const { record } = ingestPlaytestBundle(dir, makeBundle(dir));
  const [build] = record.played.builds;
  assert.equal(build.commit, git(dir, "rev-parse", "HEAD").trim());
  assert.deepEqual([build.uncommitted_changes, build.app_version, build.platform], [false, "0.3", "web"]);
  assert.match(record.played.tuning[0].sha256, /^[0-9a-f]{64}$/);
  assert.deepEqual(reasons(dir), {});

  setTuning(dir, (c) => (c.params.hitstopMs.default = 50));
  const after = reasons(dir)[record.id];
  assert.match(after, /hitstopMs 20 → 50/);
  assert.doesNotMatch(after, /game files/);
  const shown = spawnSync(process.execPath, [CLI, "status", "--dir", dir], { encoding: "utf8" }).stdout;
  assert.match(shown, /out of date[\s\S]*PT-001.*hitstopMs 20 → 50/);
  setTuning(dir, (c) => (c.params.hitstopMs.default = 20));

  fs.writeFileSync(path.join(dir, "NOTES.md"), "not the game");
  assert.deepEqual(reasons(dir), {});
  fs.appendFileSync(path.join(dir, "rules.mjs"), "\n// changed\n");
  assert.match(reasons(dir)[record.id], /game files have changed/);
  assert.equal(describeBuild(dir).uncommitted_changes, true);
  assert.equal(git(dir, "count-objects", "-v"), before);
  git(dir, "add", "-A");
  const tree = describeBuild(dir).source_tree;
  git(dir, "commit", "-qm", "same files");
  assert.equal(describeBuild(dir).source_tree, tree);
});

test("criteria, checks and simulation reports say when they no longer describe the game", (t) => {
  const dir = makeProject(t);
  const cli = (...args) => spawnSync(process.execPath, [CLI, ...args, "--dir", dir], { encoding: "utf8", cwd: dir });
  const sim = cli("sim", "sim.mjs", "--runs", "2", "--out", "sim.json");
  assert.equal(JSON.parse(sim.stdout).build.tuning.variant, "A");
  // The report itself is a new file, so the game folder is committed again before it is cited.
  fs.renameSync(path.join(dir, "sim.json"), path.join(dir, "ludic", "sim.json"));
  const complete = (id, evidence_type, ref) => updateCriterion(dir, 4, id, { status: "complete", evidence_type, summary: "s", ref });
  complete("S04-C1", "automated_technical", "ludic/sim.json");
  complete("S04-C2", "document", "ludic/DESIGN.md");
  assert.deepEqual(reasons(dir), {});

  setTuning(dir, (c) => (c.active_variant = "B"));
  assert.deepEqual(Object.keys(reasons(dir)), ["S04-C1"]);
  assert.match(reasons(dir)["S04-C1"], /sim\.json: the active variant was A and is now B/);
  fs.appendFileSync(path.join(dir, "ludic", "DESIGN.md"), "\nnew idea\n");
  assert.match(reasons(dir)["S04-C2"], /DESIGN\.md was edited/);
  const json = JSON.parse(cli("status", "--json").stdout);
  assert.equal(json.older_evidence.length, 2);
});

test("projects without Git, and old records, are reported as unknown instead of failing", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-nogit-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  scaffoldToy(dir, { template: "web-canvas", name: "Toy" });
  adoptProject(dir, { stage: 4, name: "Toy" });
  const { record } = ingestPlaytestBundle(dir, makeBundle(dir));
  assert.equal(record.played.builds[0].commit, null);
  assert.deepEqual(reasons(dir), {});
  const statePath = path.join(dir, "ludic", "STATE.json");
  const state = JSON.parse(fs.readFileSync(statePath, "utf8"));
  delete state.playtests[0].played;
  fs.writeFileSync(statePath, JSON.stringify(state));
  assert.match(reasons(dir)["PT-001"], /not recorded/);
});

test("play counts as human only after the tester confirms it", async (t) => {
  const dir = makeProject(t);
  for (const session of [{ tester_confirmed_at: undefined }, { tester: " " }]) {
    const res = ingestPlaytestBundle(dir, makeBundle(dir, session));
    assert.deepEqual([res.human_eligible, res.record, res.analysis.source], [false, null, "unverified"]);
  }
  assert.equal(ingestPlaytestBundle(dir, { ...makeBundle(dir), sessions: [] }).human_eligible, false);
  assert.equal(createLudicRuntime({ source: "human", tester: "Maya" }).exportBundle().source, "unverified");
  assert.equal(createLudicRuntime({ source: "bot" }).exportBundle().source, "bot");

  const studio = createStudioServer({ projectDir: dir, port: 0 });
  const { url } = await studio.start();
  t.after(() => studio.stop());
  const post = (body) => fetch(`${url}/api/telemetry`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session_id: "S", ...body }) });
  const live = async () => (await (await fetch(`${url}/api/telemetry`)).json()).live_bundle;
  await post({ source: "human", tester: "Maya", event: { type: "session_start", t_ms: 0 }, build: { engine: "Unity", live: true, stamp: { commit: "old" } } });
  assert.equal((await live()).source, "unverified");
  await post({ source: "human", tester: "Maya", tester_confirmed_at: "2026-01-01T00:00:00Z", event: { type: "tester_confirmed", t_ms: 5 }, tuning: { t_ms: 0, variant: "A", values: { a: 1 } } });
  await post({ source: "human", tester: "Maya", tester_confirmed_at: "2026-01-01T00:00:00Z", event: { type: "attempt_start", t_ms: 6 } });
  // A second game with the same session name, whose player has not confirmed anything.
  await post({ source: "unverified", event: { type: "attempt_fail", t_ms: 6 } });
  await post({ source: "bot", event: { type: "attempt_win", t_ms: 7 } });
  const bundle = await live();
  assert.equal(bundle.source, "human");
  assert.equal(bundle.sessions.length, 1);
  assert.deepEqual(bundle.sessions[0].events.map((e) => e.type), ["session_start", "tester_confirmed", "attempt_start"]);
  assert.equal(bundle.sessions[0].build.stamp.commit, git(dir, "rev-parse", "HEAD").trim());
  assert.equal(ingestPlaytestBundle(dir, bundle).human_eligible, true);
  const served = await (await fetch(`${url}/game/ludic/ludic.build.json`)).json();
  assert.equal(served.source_tree, describeBuild(dir).source_tree);
});

const runCli = (dir, ...args) => spawnSync(process.execPath, [CLI, ...args, "--dir", dir], { encoding: "utf8", cwd: dir });
const edit = (dir, name, text = "\n// changed\n") => fs.appendFileSync(path.join(dir, name), text);

test("every saved result is compared with the game, whether or not a criterion cites it", (t) => {
  const dir = makeProject(t);
  assert.equal(runCli(dir, "sim", "sim.mjs", "--runs", "2", "--out", "ludic/sim.json").status, 0);
  ingestPlaytestBundle(dir, { ...makeBundle(dir), source: "bot" });
  const { record, archived_path } = ingestPlaytestBundle(dir, makeBundle(dir));
  const cited = path.relative(dir, archived_path).split(path.sep).join("/");
  updateCriterion(dir, 4, "S04-C1", { status: "complete", evidence_type: "automated_technical", summary: "s", ref: cited });
  assert.deepEqual(reasons(dir), {});

  edit(dir, "rules.mjs");
  const found = findOlderEvidence(dir, loadState(dir));
  assert.deepEqual(found.map((f) => f.kind).sort(), ["criterion", "playtest", "report", "report"]);
  for (const f of found) assert.match(f.reasons.join(), /game files have changed/, f.id);
  assert.match(reasons(dir)["S04-C1"], new RegExp(`^${cited}: game files`));
  assert.ok(reasons(dir)[record.id]);
});

test("results that Ludic or a check writes, and installed skills, do not count as changes to the game", (t) => {
  const dir = makeProject(t);
  const { record } = ingestPlaytestBundle(dir, makeBundle(dir));
  runCli(dir, "sim", "sim.mjs", "--runs", "2", "--out", "sim.json");
  fs.writeFileSync(path.join(dir, "playtest.json"), JSON.stringify(makeBundle(dir)));
  assert.equal(runCli(dir, "install", "--target", "cursor").status, 0);
  assert.deepEqual(reasons(dir), {});
  assert.equal(describeBuild(dir).uncommitted_changes, false);

  const writes = (text) => ["run-check", "--kind", "regression", "--dir", dir, "--", process.execPath, "-e", text];
  const check = (text) => JSON.parse(spawnSync(process.execPath, [CLI, ...writes(text)], { encoding: "utf8", cwd: dir }).stdout).build.source_tree;
  const before = describeBuild(dir).source_tree;
  assert.equal(check("require('fs').writeFileSync('results.xml', 'ok')"), describeBuild(dir).source_tree);
  assert.notEqual(describeBuild(dir).source_tree, before);
  // A check that edits the game tested the version from before that.
  const tested = describeBuild(dir).source_tree;
  assert.equal(check("require('fs').appendFileSync('rules.mjs', '\\n//x'); require('fs').writeFileSync('more.xml', 'ok')"), tested);
  assert.match(reasons(dir)[record.id], /game files/);
});

test("evidence that can no longer be compared says so instead of looking current", { skip: process.platform === "win32" }, (t) => {
  const dir = makeProject(t);
  const { record } = ingestPlaytestBundle(dir, makeBundle(dir));
  edit(dir, "rules.mjs");
  fs.mkdirSync(path.join(dir, "vendor"));
  git(path.join(dir, "vendor"), "init", "-q");
  assert.match(reasons(dir)[record.id], /game files have changed/);
  fs.writeFileSync(path.join(dir, "locked.bin"), "x", { mode: 0o000 });
  assert.match(reasons(dir)[record.id], /could not be compared: .*locked\.bin/);
  fs.rmSync(path.join(dir, "locked.bin"));
  fs.renameSync(path.join(dir, ".git"), path.join(dir, "moved"));
  assert.match(reasons(dir)[record.id], /could not be compared: the folder is not in a Git repository/);
});

test("edits in a submodule, quick edits and line endings are judged by content", (t) => {
  const dir = makeProject(t);
  const inner = path.join(dir, "addon");
  fs.mkdirSync(inner);
  git(inner, "init", "-q");
  fs.writeFileSync(path.join(inner, "a.js"), "one\ntwo\n");
  git(inner, "add", "-A");
  git(inner, "commit", "-qm", "addon");
  const first = describeBuild(dir).source_tree;
  // The same length, in place and in the same second.
  fs.writeFileSync(path.join(inner, "a.js"), "one\nTWO\n");
  assert.notEqual(describeBuild(dir).source_tree, first);
  fs.writeFileSync(path.join(inner, "a.js"), "one\r\ntwo\r\n");
  assert.equal(describeBuild(dir).source_tree, first);
  git(dir, "worktree", "add", "-q", "other");
  assert.equal(describeBuild(dir).source_tree, first);

  // Large files are remembered between commands, but never after an edit.
  const big = path.join(dir, "big.bin");
  const old = new Date(Date.now() - 60_000);
  const trees = ["a", "b"].map((letter) => {
    fs.writeFileSync(big, letter.repeat(300_000));
    fs.utimesSync(big, old, old);
    return [describeBuild(dir).source_tree, describeBuild(dir).source_tree];
  });
  assert.equal(trees[0][0], trees[0][1]);
  assert.notEqual(trees[0][0], trees[1][0]);
});

test("simulations of other variants and tried values are described truthfully", (t) => {
  const dir = makeProject(t);
  const sim = (...args) => JSON.parse(runCli(dir, "sim", "sim.mjs", "--runs", "2", "--out", "ludic/s.json", ...args).stdout).build.tuning;
  assert.deepEqual([sim("--variant", "B").variant, sim("--variant", "B").active_variant], ["B", "A"]);
  assert.deepEqual(reasons(dir), {});
  setTuning(dir, (c) => (c.active_variant = "C"));
  assert.deepEqual(reasons(dir), {});
  sim("--variant", "B", "--set", "gravity=1234");
  assert.match(reasons(dir)["ludic/s.json"], /^it tried values that variant B does not have: gravity 1234 instead of \d+$/);
});

test("missing, added and slightly changed tuning is noticed", (t) => {
  const dir = makeProject(t);
  const bare = ingestPlaytestBundle(dir, makeBundle(dir, { tuning: [] })).record.id;
  assert.match(reasons(dir)[bare], /tuning it was made with was not recorded/);
  setTuning(dir, (c) => (c.params.big = { label: "Big", group: "Test", default: 1_000_000, min: 0, max: 2_000_000, step: 1 }));
  const { record } = ingestPlaytestBundle(dir, makeBundle(dir));
  assert.equal(reasons(dir)[record.id], undefined);
  setTuning(dir, (c) => (c.params.big.default = 1_000_004));
  assert.match(reasons(dir)[record.id], /big 1000000 → 1000004/);

  const { path: file } = loadTuningConfig(dir);
  const text = fs.readFileSync(file);
  fs.rmSync(file);
  updateCriterion(dir, 4, "S04-C1", { status: "complete", evidence_type: "automated_technical", summary: "s", ref: "rules.mjs" });
  assert.equal(reasons(dir)["S04-C1"], undefined);
  fs.writeFileSync(file, text);
  assert.match(reasons(dir)["S04-C1"], /tuning it was made with was not recorded/);
  fs.writeFileSync(file, "{ broken");
  for (const id of ["S04-C1", record.id]) assert.match(reasons(dir)[id], /tuning could not be compared, because the tuning file has a mistake/);
});

test("a playtest that a person writes down belongs to the present game, and the game's version is kept", (t) => {
  const dir = makeProject(t);
  fs.writeFileSync(path.join(dir, "package.json"), '{"version":"1.2.3","type":"module"}');
  assert.equal(runCli(dir, "playtest", "--observer", "Greg", "--findings", "ok").status, 0);
  assert.deepEqual(reasons(dir), {});
  edit(dir, "rules.mjs");
  assert.match(reasons(dir)["PT-001"], /game files/);
  const { record } = ingestPlaytestBundle(dir, makeBundle(dir, { build: { engine: "web", platform: "web", app_version: null, stamp: writeStamp(dir) } }));
  assert.equal(record.played.builds[0].app_version, "1.2.3");
});

test("an open web game tells a restarted Studio which version it is", async (t) => {
  const dir = makeProject(t);
  const { config } = loadTuningConfig(dir);
  let studio = createStudioServer({ projectDir: dir, port: 0 });
  const { url } = await studio.start();
  const port = Number(new URL(url).port);
  const game = createLudicRuntime({ tuning: config, bridgeUrl: url, appVersion: "9" });
  const live = async () => (await (await fetch(`${url}/api/telemetry`)).json()).live_bundle?.sessions?.[0];
  const until = async (ok) => {
    for (let i = 0; i < 100; i += 1) {
      const session = await live();
      if (session && ok(session)) return session;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error("Studio never received it");
  };
  await until((s) => s.build?.app_version === "9" && s.tuning.length === 1);
  await studio.stop();
  studio = createStudioServer({ projectDir: dir, port });
  await studio.start();
  t.after(() => studio.stop());
  // The first message may meet the closed connection. The game then tries again a second later.
  game.track("attempt_start");
  await new Promise((resolve) => setTimeout(resolve, 1200));
  game.track("attempt_fail");
  game.track("attempt_start");
  const session = await until((s) => s.build && s.events.some((e) => e.type === "retry_start"));
  assert.deepEqual([session.build.app_version, session.tuning[0].variant], ["9", "A"]);
});

test("a retry is reported once, not for every later start", () => {
  const game = createLudicRuntime({ source: "bot" });
  for (const type of ["attempt_start", "attempt_fail", "attempt_start", "attempt_start", "attempt_win", "attempt_start"]) game.track(type);
  const types = game.exportBundle().sessions[0].events.map((e) => e.type).filter((type) => type !== "session_start");
  assert.deepEqual(types, ["attempt_start", "attempt_fail", "retry_start", "attempt_start", "attempt_start", "attempt_win", "retry_start", "attempt_start"]);
});

test("play data keeps the number of a build that has one", () => {
  assert.equal(cleanPlayedBuild({ stamp: { commit: "a", number: 12 } }).stamp.number, 12);
  assert.ok(!("number" in cleanPlayedBuild({ stamp: { commit: "a", number: "12" } }).stamp));
});
