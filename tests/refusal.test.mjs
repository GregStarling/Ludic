import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { initProject } from "../src/state.mjs";
import { createStudioServer } from "../src/studio.mjs";
import { ingestPlaytestBundle } from "../src/telemetry.mjs";
import { namesUnder } from "./files.mjs";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

async function studio(t, dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-live-"))) {
  const srv = createStudioServer({ projectDir: dir, port: 0 });
  const { gameUrl } = await srv.start();
  const origin = new URL(gameUrl).origin;
  t.after(() => srv.stop());
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const send = async (body) => {
    const post = () => fetch(`${origin}/api/telemetry`, { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify(body) });
    // A restarted Studio has the same port, and fetch may first try the old connection. The game also tries again.
    const res = await post().catch(post);
    return { status: res.status, ...(await res.json()) };
  };
  return { dir, srv, send };
}

const textsIn = (dir) => namesUnder(dir).map((f) => path.join(dir, f)).filter((f) => fs.statSync(f).isFile()).map((f) => fs.readFileSync(f, "utf8")).join("\n");

test("play data survives a restart of Studio, for a person and for a bot", async (t) => {
  const { dir, srv, send } = await studio(t);
  const person = { session_id: "SES-1", source: "human", tester: "P-ABC234", tester_confirmed_at: "2026-01-01T00:00:00Z" };
  await send({ ...person, from: 0, events: [{ type: "attempt_start", t_ms: 1 }, { type: "attempt_fail", t_ms: 9 }] });
  await send({ session_id: "SES-2", source: "bot", from: 0, events: [{ type: "attempt_win", t_ms: 2 }] });
  await srv.stop();
  assert.match(fs.readFileSync(path.join(dir, "ludic", "playtests", ".gitignore"), "utf8"), /^\*$/m);

  const again = await studio(t, dir);
  // Earlier play is shown apart, so it does not hide or join what is played now.
  assert.equal(again.srv.liveBundle().sessions.length, 0);
  assert.deepEqual(again.srv.earlierBundles().map((b) => [b.source, b.sessions.length, b.sessions[0].events.length]), [["human", 1, 2], ["bot", 1, 1]]);
  // The game goes on where it was, and nothing arrives twice.
  const reply = await again.send({ ...person, from: 1, events: [{ type: "attempt_fail", t_ms: 9 }, { type: "attempt_start", t_ms: 12 }] });
  assert.equal(reply.have, 3);
  assert.equal(again.srv.liveBundle().sessions[0].events.length, 3);
});

test("a file that only claims to be a person's is not taken over", async (t) => {
  const { dir, srv, send } = await studio(t);
  await send({ session_id: "SES-1", source: "unverified", from: 0, events: [{ type: "attempt_start", t_ms: 1 }] });
  await srv.stop();
  const live = path.join(dir, "ludic", "playtests", "live");
  const [name] = fs.readdirSync(live);
  fs.writeFileSync(path.join(live, name), fs.readFileSync(path.join(live, name), "utf8").replace('"unverified"', '"human"'));
  assert.deepEqual((await studio(t, dir)).srv.earlierBundles(), []);
});

test("who refuses leaves nothing behind, also when a message was still on its way", async (t) => {
  const { dir, srv, send } = await studio(t);
  const events = [{ type: "attempt_start", t_ms: 1 }, { type: "attempt_fail", t_ms: 9, cause: "secret-pit" }];
  assert.equal((await send({ session_id: "SES-1", source: "unverified", from: 0, events, snapshot: { label: "fail", t_ms: 9, state: { x: 1 }, screenshot_data_url: PNG } })).snapshot_saved, true);
  await send({ session_id: "SES-2", source: "unverified", from: 0, events: [{ type: "attempt_start", t_ms: 1 }] });
  await send({ session_id: "SES-1", source: "bot", from: 0, events: [{ type: "attempt_win", t_ms: 2, cause: "secret-bot" }] });
  assert.equal((await send({ session_id: "SES-1", forget: true })).forgotten, true);
  assert.equal((await send({ session_id: "SES-1", source: "unverified", from: 2, events })).forgotten, true);
  assert.deepEqual(srv.liveBundle().sessions.map((s) => s.session_id), ["SES-2"]);
  await srv.stop();
  assert.doesNotMatch(textsIn(dir), /SES-1|secret/);
  assert.match(textsIn(dir), /SES-2/);
});

test("a tester's pictures can be found by their code, also those from before they answered", async (t) => {
  const { dir, send } = await studio(t);
  const snapshot = (label) => ({ label, t_ms: 9, state: { x: 1 }, screenshot_data_url: PNG });
  await send({ session_id: "SES-1", source: "unverified", from: 0, events: [], snapshot: snapshot("fail") });
  const person = { session_id: "SES-1", source: "human", tester: "P-ABC234", tester_confirmed_at: "2026-01-01T00:00:00Z" };
  await send({ ...person, from: 0, events: [], snapshot: snapshot("win") });
  const folder = path.join(dir, "ludic", "moments", "SES-1");
  const records = fs.readdirSync(folder).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(fs.readFileSync(path.join(folder, f), "utf8")));
  assert.deepEqual(records.map((r) => r.tester), ["P-ABC234", "P-ABC234"]);
});

test("a picture that Studio has no place for yet stays with the game", async (t) => {
  const { send } = await studio(t);
  const reply = await send({ session_id: "SES-1", source: "unverified", from: 5, events: [], snapshot: { label: "fail", t_ms: 9, screenshot_data_url: PNG } });
  assert.deepEqual([reply.have, reply.snapshot_saved], [0, false]);
});

const confirmed = (id, tester) => ({ session_id: id, source: "human", tester, tester_confirmed_at: "2026-01-01T00:00:00Z" });

test("a second test day does not hold the first day's sessions again, and reading them in twice is said", async (t) => {
  const { dir, srv, send } = await studio(t);
  initProject(dir, { name: "Days" });
  await send({ ...confirmed("SES-MON", "P-ABC234"), from: 0, events: [{ type: "attempt_start", t_ms: 1 }] });
  const monday = srv.liveBundle();
  ingestPlaytestBundle(dir, monday);
  await srv.stop();
  const tuesday = await studio(t, dir);
  assert.deepEqual(tuesday.srv.earlierBundles(), []);
  await tuesday.send({ ...confirmed("SES-TUE", "P-DEF567"), from: 0, events: [{ type: "attempt_start", t_ms: 1 }] });
  assert.deepEqual(tuesday.srv.liveBundle().sessions.map((s) => s.session_id), ["SES-TUE"]);
  assert.match(ingestPlaytestBundle(dir, monday).warning, /1 of these sessions is in PT-001 already/);
});

test("a name from a game with an older bridge never reaches the disk", async (t) => {
  const { dir, srv, send } = await studio(t);
  const events = [{ type: "tester_confirmed", tester: "Bob Smith", t_ms: 1 }];
  await send({ ...confirmed("SES-OLD", "Bob Smith"), events, snapshot: { label: "win", t_ms: 2, state: {}, screenshot_data_url: PNG } });
  await send({ session_id: "SES-OLDER", source: "unverified", tester: "Bob Smith", events: [{ type: "attempt_start", t_ms: 1 }] });
  const [session] = srv.liveBundle().sessions;
  assert.match(session.tester, /^P-[0-9A-Z]{6}$/);
  assert.equal(session.events[0].tester, session.tester);
  await srv.stop();
  assert.doesNotMatch(textsIn(dir), /Bob/i);
});

test("Studio says that saving failed only until it works again", { skip: process.platform === "win32" || process.getuid() === 0 }, async (t) => {
  const { dir, send, srv } = await studio(t);
  const problem = async () => (await (await fetch(`${new URL(srv.url).origin}/api/telemetry`, { headers: {} })).json()).save_problem;
  fs.mkdirSync(path.join(dir, "ludic"), { recursive: true });
  fs.chmodSync(path.join(dir, "ludic"), 0o500);
  await send({ session_id: "SES-1", source: "unverified", from: 0, events: [{ type: "attempt_start", t_ms: 1 }] });
  await new Promise((r) => setTimeout(r, 1_300));
  const said = await problem();
  fs.chmodSync(path.join(dir, "ludic"), 0o700);
  assert.match(said, /EACCES/);
  await send({ session_id: "SES-1", source: "unverified", from: 1, events: [{ type: "attempt_win", t_ms: 5 }] });
  await new Promise((r) => setTimeout(r, 1_300));
  assert.equal(await problem(), null);
});

test("a failed save is tried again without more play, so the last play of a session is not lost", { skip: process.platform === "win32" || process.getuid() === 0 }, async (t) => {
  const { dir, send, srv } = await studio(t);
  const problem = async () => (await (await fetch(`${new URL(srv.url).origin}/api/telemetry`)).json()).save_problem;
  fs.mkdirSync(path.join(dir, "ludic"), { recursive: true });
  fs.chmodSync(path.join(dir, "ludic"), 0o500);
  await send({ session_id: "SES-1", source: "unverified", from: 0, events: [{ type: "attempt_start", t_ms: 1 }, { type: "attempt_win", t_ms: 5 }] });
  await new Promise((r) => setTimeout(r, 1_300));
  assert.match(await problem(), /EACCES/);
  fs.chmodSync(path.join(dir, "ludic"), 0o700);
  // Nothing more is sent. The play reaches the disk anyway.
  for (let i = 0; i < 40 && (await problem()); i += 1) await new Promise((r) => setTimeout(r, 250));
  assert.equal(await problem(), null);
  assert.match(textsIn(path.join(dir, "ludic", "playtests", "live")), /attempt_win/);
});
