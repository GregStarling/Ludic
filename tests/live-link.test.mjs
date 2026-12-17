import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createLudicRuntime } from "../runtime/web/ludic-runtime.js";
import { scaffoldToy } from "../src/scaffold.mjs";
import { createStudioServer } from "../src/studio.mjs";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, ms = 5_000) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(20)) {
    const found = await what();
    if (found) return found;
  }
  assert.fail(`waited ${ms} ms for ${what}`);
}

function project(t) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-link-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  scaffoldToy(dir, { template: "web-canvas", name: "Link" });
  return { dir, tuningFile: path.join(dir, "ludic", "ludic.tuning.json") };
}

async function studio(t, dir, options = {}) {
  const server = createStudioServer({ projectDir: dir, port: 0, ...options });
  const { url, gameUrl } = await server.start();
  t.after(() => server.stop());
  const api = async (place, body) => {
    const res = await fetch(`${url}${place}`, body ? { method: "POST", headers: { "Content-Type": "application/json", Origin: url }, body: JSON.stringify(body) } : {});
    return { status: res.status, body: await res.json() };
  };
  return { server, url, gameOrigin: new URL(gameUrl).origin, api };
}

/** A small game with a counter, so that a lost state would show. */
async function game(studioUrl, options = {}) {
  const ludic = createLudicRuntime({ game: "Link", bridgeUrl: studioUrl, ...options });
  let count = 0;
  ludic.runGame({ step: () => (count += 1), state: () => ({ count }), reset: () => (count = 0) });
  await ludic.loadTuningFromUrl(`${studioUrl}/game/ludic/ludic.tuning.json`);
  return ludic;
}

test("a running game takes over saved values within a second and keeps its state", async (t) => {
  const { dir, tuningFile } = project(t);
  const { url, api } = await studio(t, dir);
  const ludic = await game(url);
  const [connected] = await until(async () => { const { body } = await api("/api/games"); return body.length && body[0].status?.values?.hitstopMs === 20 ? body : null; });
  assert.equal(connected.follows_file, true);
  ludic.step(30);
  const heard = [];
  ludic.onTuningChange(({ values }) => heard.push(values.hitstopMs));

  const save = (value) => {
    const config = JSON.parse(fs.readFileSync(tuningFile, "utf8"));
    (config.variants[config.active_variant] ??= {}).hitstopMs = value;
    fs.writeFileSync(tuningFile, JSON.stringify(config));
  };
  for (const value of [70, 90]) {
    const started = Date.now();
    save(value);
    await until(() => ludic.getParam("hitstopMs") === value, 1_000);
    await until(async () => (await api("/api/games")).body[0]?.status?.values?.hitstopMs === value, 1_000);
    assert.ok(Date.now() - started < 1_000);
  }
  assert.deepEqual(heard, [70, 90]);
  assert.equal(ludic.state().count, 30);

  // Values that somebody tries out in the game stay when another value is saved.
  ludic.setParam("moveSpeed", 222, "overlay");
  save(60);
  await until(() => ludic.getParam("hitstopMs") === 60, 1_000);
  assert.equal(ludic.getParam("moveSpeed"), 222);
  const noted = await until(() => { const e = ludic.getEvents().filter((x) => x.type === "tuning_change"); return e.some((x) => x.by === "overlay") && e.some((x) => x.by === "file") && e; });
  assert.deepEqual(noted.find((e) => e.by === "overlay").changed, { moveSpeed: { from: 340, to: 222 } });

  // A file with a mistake changes nothing.
  fs.writeFileSync(tuningFile, "{ broken");
  await wait(500);
  assert.equal(ludic.getParam("hitstopMs"), 60);
});

test("Studio can set, switch, pause, step and restart a running game, and only play by a program is marked as such", async (t) => {
  const { dir } = project(t);
  const { url, api } = await studio(t, dir);
  const ludic = await game(url);
  await until(async () => (await api("/api/games")).body.length);
  const order = async (wanted) => (await api("/api/order", { session_id: ludic.sessionId, order: wanted })).body;

  assert.deepEqual(await order({ do: "set", values: { moveSpeed: 250 } }), { ok: true, result: { moveSpeed: 250 } });
  assert.deepEqual(await order({ do: "variant", variant: "B" }), { ok: true, result: { variant: "B" } });
  assert.equal((await order({ do: "variant", variant: "Z" })).ok, false);
  assert.deepEqual(await order({ do: "pause" }), { ok: true, result: { paused: true } });
  assert.equal((await order({ do: "snapshot" })).ok, true);
  assert.equal(ludic.exportBundle().source, "unverified");
  assert.equal((await order({ do: "step", frames: 5 })).result.state.count, 5);
  assert.equal((await order({ do: "reset", seed: 9 })).result.state.seed, 9);
  assert.equal(ludic.exportBundle().source, "bot");

  assert.equal((await api("/api/order", { session_id: ludic.sessionId, order: { do: "eval" } })).status, 400);
  assert.equal((await api("/api/order", { session_id: "nobody", order: { do: "pause" } })).status, 404);
});

test("play data from before Studio ran arrives once it runs, without gaps or repeats", async (t) => {
  const { dir } = project(t);
  const ludic = createLudicRuntime({ game: "Link", bridgeUrl: "http://127.0.0.1:1" });
  // The page comes from another server, so Studio has to be told about it, and runs at its own address.
  for (let i = 0; i < 5; i += 1) ludic.track("thing", { i });
  await until(() => ludic.getConnection().state === "waiting");
  assert.equal(ludic.getConnection().waiting, 6);

  const plain = http.createServer((req, res) => res.writeHead(501).end("no"));
  await new Promise((r) => plain.listen(0, "127.0.0.1", r));
  t.after(() => plain.close());
  const first = await studio(t, dir);
  const other = createLudicRuntime({ game: "Link", bridgeUrl: first.url });
  other.track("thing", { i: 0 });
  await until(() => other.getConnection().waiting === 0);
  const session = async (s, id) => {
    const { live_bundle, earlier_bundles } = (await s.api("/api/telemetry")).body;
    const found = live_bundle.sessions.find((x) => x.session_id === id);
    assert.ok(found, `Studio does not show ${id}. The game says ${JSON.stringify(other.getConnection())}. Studio has ${JSON.stringify({ live_bundle, earlier_bundles })}`);
    return found;
  };
  assert.equal((await session(first, other.sessionId)).events.length, 2);

  // Studio restarts at the same address and has forgotten everything.
  const { port } = new URL(first.url);
  await first.server.stop();
  other.track("thing", { i: 1 });
  await until(() => other.getConnection().state === "waiting");
  other.track("thing", { i: 2 });
  const second = await studio(t, dir, { port: Number(port) });
  await until(() => other.getConnection().state === "connected" && other.getConnection().waiting === 0, 12_000);
  const { events, build, tuning } = await session(second, other.sessionId);
  assert.deepEqual(events.map((e) => e.i ?? e.type), ["session_start", 0, 1, 2]);
  assert.equal(build.engine, "web");
  assert.ok(Array.isArray(tuning));
});

test("a session that a program takes over keeps its earlier part apart", async (t) => {
  const { dir } = project(t);
  const { url, server } = await studio(t, dir);
  const ludic = await game(url);
  ludic.track("by_player");
  await until(() => ludic.getConnection().waiting === 0);
  ludic.step(1);
  ludic.track("by_program");
  await until(() => ludic.getConnection().waiting === 0);
  const { source, sessions } = server.liveBundle();
  assert.equal(source, "unverified");
  assert.ok(sessions[0].events.some((e) => e.type === "by_player") && !sessions[0].events.some((e) => e.type === "by_program"));
});

test("a game can save values that fit the tuning file, and nothing else", async (t) => {
  const { dir, tuningFile } = project(t);
  const { url, gameOrigin } = await studio(t, dir);
  const before = JSON.parse(fs.readFileSync(tuningFile, "utf8"));
  const save = async (body, origin = gameOrigin, at = gameOrigin) => (await fetch(`${at}/api/tuning-values`, { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify(body) })).status;
  for (const bad of [
    { variant: "A", values: {} }, { variant: "A", values: { moveSpeed: "fast" } }, { variant: "A", values: { moveSpeed: 1e9 } },
    { variant: "A", values: { constructor: 1 } }, { variant: "__proto__", values: { moveSpeed: 200 } }, { variant: "Z", values: { moveSpeed: 200 } }, { variant: "A" },
  ]) assert.equal(await save(bad), 400, JSON.stringify(bad));
  assert.equal(await save({ variant: "A", values: { moveSpeed: 200 } }, "http://evil.example"), 403);
  assert.deepEqual(JSON.parse(fs.readFileSync(tuningFile, "utf8")), before);
  assert.equal(await save({ variant: "A", values: { moveSpeed: 200 } }), 200);
  const after = JSON.parse(fs.readFileSync(tuningFile, "utf8"));
  assert.equal(after.variants.A.moveSpeed, 200);
  assert.deepEqual({ ...after, variants: 0 }, { ...before, variants: 0 });
  // Orders come from Studio's own page only.
  for (const at of [gameOrigin, url]) {
    const res = await fetch(`${at}/api/order`, { method: "POST", headers: { "Content-Type": "application/json", Origin: gameOrigin }, body: "{}" });
    assert.ok([403, 404].includes(res.status));
  }
});

test("recorded play can be repeated and compared with another variant", () => {
  const tuning = { params: { speed: { label: "Speed", min: 0, max: 10, step: 1, default: 2 } }, variants: { A: {}, B: { speed: 5 } } };
  const ludic = createLudicRuntime({ tuning });
  let x = 0;
  let noise = 0;
  let held = { move: 1 };
  ludic.runGame({
    step: ({ move = 0 }) => {
      x += move * ludic.getParam("speed") + noise * ludic.random();
      if (x >= 60) ludic.track("attempt_win");
    },
    reset: () => { x = 0; ludic.track("attempt_start"); },
    state: () => ({ x }),
    readInputs: () => held,
  });
  const seed = ludic.startRecording(5);
  assert.equal(seed, 5);
  // Steps as the loop would run them, with a key that is let go again.
  ludic.step(10, { move: 1 });
  ludic.step(7, { move: 0 });
  ludic.step(5, { move: 1 });
  const made = ludic.stopRecording();
  assert.deepEqual(made.steps.map((s) => [s.frames, s.inputs.move]), [[10, 1], [7, 0], [5, 1]]);
  assert.equal(made.end_state.x, 30);
  const events = ludic.getEvents().length;
  assert.equal(ludic.replay(made).same, true);
  const compared = ludic.compareReplay(made, "B");
  assert.equal(compared.first_difference.frame, 1);
  assert.deepEqual(compared.changed_values, { speed: [2, 5] });
  assert.equal(compared.same_outcome, false);
  assert.deepEqual(compared.compared.outcomes.map((o) => o.frame), [19, 20, 21, 22]);
  // Nothing of it counts as play: only the restart of the level afterwards is noted.
  assert.deepEqual(ludic.getEvents(events).map((e) => [e.type, e.reason]), [["attempt_start", "program"], ["attempt_start", "program"]]);
  assert.equal(ludic.getParam("speed"), 2);

  noise = 1;
  made.end_state.x += 0.5;
  assert.equal(ludic.replay(made).same, false);
  held = {};
});

test("a blind test tells nobody which variant is played, and mixes the order", () => {
  const tuning = { params: { speed: { label: "Speed", min: 0, max: 10, step: 1, default: 2 } }, variants: { A: { speed: 3 }, B: { speed: 5 } } };
  let first = 0;
  for (let i = 0; i < 400; i += 1) {
    const ludic = createLudicRuntime({ tuning });
    const told = [];
    ludic.onTuningChange(({ variant }) => told.push(variant));
    ludic.startBlindAB("A", "B");
    first += ludic.getParam("speed") === 3 ? 1 : 0;
    assert.equal(ludic.getActiveVariant(), "#1");
    assert.deepEqual(told, ["#1"]);
    assert.throws(() => ludic.submitBlindVote(1), /Play both/);
    ludic.selectBlindSlot(2);
    ludic.submitBlindVote(2);
    const vote = ludic.getEvents().find((e) => e.type === "blind_ab_vote");
    assert.equal(vote.order_source, "crypto");
    assert.notEqual(vote.slot1_variant, vote.slot2_variant);
  }
  assert.ok(first > 140 && first < 260, `A came first ${first} of 400 times`);
});
