import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { recordResult, startTests } from "../src/bar.mjs";
import { initProject } from "../src/state.mjs";
import { createStudioServer } from "../src/studio.mjs";
import { maya, writeTestBar } from "./people.mjs";
import { namesUnder } from "./files.mjs";

/** A Studio on a project. Stopping it and calling again starts it anew on the same project. */
async function studio(t, dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-earlier-"))) {
  const srv = createStudioServer({ projectDir: dir, port: 0 });
  const { gameUrl } = await srv.start();
  const origin = new URL(gameUrl).origin;
  t.after(() => srv.stop());
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  // The game sends play data to its own address. Everything else is at Studio's.
  const own = new URL(srv.url).origin;
  const call = async (url, body, at = own) => {
    const go = () => fetch(`${at}${url}`, body ? { method: "POST", headers: { "Content-Type": "application/json", Origin: at }, body: JSON.stringify(body) } : {});
    const res = await go().catch(go);
    return { status: res.status, ...(await res.json()) };
  };
  return { dir, srv, send: (body) => call("/api/telemetry", body, origin), ingest: (bundle) => call("/api/playtests/ingest", { bundle }), telemetry: () => call("/api/telemetry") };
}

const person = (id, tester = "P-ABC234") => ({ session_id: id, source: "human", tester, tester_confirmed_at: new Date().toISOString() });
const events = (n, from = 0) => Array.from({ length: n }, (_, i) => ({ type: i % 2 ? "attempt_fail" : "attempt_start", t_ms: 10 * (from + i + 1) }));
const textsIn = (dir) => namesUnder(dir).map((f) => path.join(dir, f)).filter((f) => fs.statSync(f).isFile()).map((f) => fs.readFileSync(f, "utf8")).join("\n");

test("play after reading in is shown after a restart, and play that was read in completely is not offered again", async (t) => {
  const { dir, srv, send, ingest } = await studio(t);
  initProject(dir, { name: "Earlier" });
  await send({ ...person("SES-MON"), from: 0, events: events(2) });
  const read = await ingest(srv.liveBundle());
  assert.ok(read.record, JSON.stringify(read).slice(0, 900));
  // The tester played on after the maker read the play in.
  await send({ ...person("SES-MON"), from: 2, events: [...events(2, 2), { type: "exit_survey", t_ms: 99, stood_out: "the waves" }] });
  await srv.stop();

  const again = await studio(t, dir);
  const earlier = again.srv.earlierBundles();
  assert.deepEqual(earlier.map((b) => b.sessions.map((s) => [s.session_id, s.events.length])), [[["SES-MON", 5]]]);
  // Reading it in, here through Studio, ends the offer, and the reply warns that the session is in a record already.
  const second = await again.ingest(earlier[0]);
  assert.match(second.warning, /in PT-001 already/);
  assert.deepEqual(again.srv.earlierBundles(), []);
  await again.srv.stop();
  assert.deepEqual((await studio(t, dir)).srv.earlierBundles(), []);
});

test("an open page that only says it is still there does not make earlier play today's", async (t) => {
  const { dir, srv, send, ingest } = await studio(t);
  initProject(dir, { name: "Earlier" });
  await send({ ...person("SES-MON"), from: 0, events: events(4) });
  await send({ session_id: "SES-UNV", source: "unverified", from: 0, events: events(2) });
  await ingest(srv.liveBundle());
  await srv.stop();

  const again = await studio(t, dir);
  // The page of a session that was read in asks where to go on, and gets the end of what Studio has.
  assert.equal((await again.send({ ...person("SES-MON"), from: 4, events: [] })).have, 4);
  assert.equal((await again.send({ session_id: "SES-UNV", source: "unverified", from: 2, events: [] })).have, 2);
  assert.deepEqual(again.srv.liveBundle().sessions, []);
  assert.deepEqual(again.srv.earlierBundles().map((b) => b.sessions.map((s) => s.session_id)), [["SES-UNV"]]);
  // A page that sends everything again adds nothing new either.
  await again.send({ ...person("SES-MON"), from: 0, events: events(4) });
  assert.deepEqual(again.srv.liveBundle().sessions, []);
  // Only new play moves a session to today.
  await again.send({ session_id: "SES-UNV", source: "unverified", from: 2, events: events(1, 2) });
  assert.deepEqual(again.srv.liveBundle().sessions.map((s) => [s.session_id, s.events.length]), [["SES-UNV", 3]]);
});

test("earlier play without a record, read in by the maker, is not offered again", async (t) => {
  const { dir, srv, send } = await studio(t);
  initProject(dir, { name: "Earlier" });
  await send({ session_id: "SES-UNV", source: "unverified", from: 0, events: events(2) });
  await srv.stop();
  const again = await studio(t, dir);
  const [earlier] = again.srv.earlierBundles();
  const read = await again.ingest(earlier);
  assert.equal(read.record, null);
  assert.deepEqual(again.srv.earlierBundles(), []);
  await again.srv.stop();
  assert.deepEqual((await studio(t, dir)).srv.earlierBundles(), []);
});

test("a refusal deletes the session from archived play data, and says when a record keeps it", async (t) => {
  const { dir, srv, send, ingest, telemetry } = await studio(t);
  initProject(dir, { name: "Refusal" });
  await send({ session_id: "SES-ARCH", source: "unverified", from: 0, events: [{ type: "attempt_start", t_ms: 1, cause: "secret-arch" }] });
  await send({ session_id: "SES-KEEP", source: "unverified", from: 0, events: events(1) });
  await ingest(srv.liveBundle());
  await send({ ...person("SES-REC"), from: 0, events: events(2) });
  const recorded = await ingest(srv.liveBundle());
  assert.ok(recorded.record);
  assert.equal((await send({ session_id: "SES-ARCH", forget: true })).forgotten, true);
  assert.equal((await send({ session_id: "SES-REC", forget: true })).forgotten, true);
  assert.deepEqual((await telemetry()).kept_after_refusal, [{ session_id: "SES-REC", playtest: recorded.record.id }]);
  const archive = path.join(dir, "ludic", "playtests");
  const kept = fs.readdirSync(archive).filter((f) => f.endsWith(".json")).map((f) => fs.readFileSync(path.join(archive, f), "utf8")).join("\n");
  assert.doesNotMatch(kept, /SES-ARCH|secret-arch/);
  assert.match(kept, /SES-KEEP/);
  assert.match(kept, /SES-REC/);
});

test("ludic bar-forget takes a tester's code out of a recorded result, which keeps its numbers", async (t) => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-forget-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  initProject(dir, { name: "Forget", scale: "lightweight" });
  writeTestBar(dir, { comparison: "5 players, 10 minutes, pass 3, stop 1", returns: "5 players, 2 days, pass 1, stop 0", moment: "5 players, pass 3, stop 1" });
  startTests(dir, "moment");
  await new Promise((r) => setTimeout(r, 1_100));
  const { srv, send, ingest } = await studio(t, dir);
  for (const [id, code] of [["SES-GONE", "P-K7K7K7"], ["SES-STAY", "P-DEF567"]]) {
    await send({ ...person(id, code), from: 0, events: [{ type: "attempt_start", t_ms: 1 }, { type: "exit_survey", t_ms: 9, stood_out: "the waves" }] });
  }
  await ingest(srv.liveBundle());
  await srv.stop();
  const before = recordResult(dir, "moment", { confirmation: maya() });
  const barFile = path.join(dir, "ludic", "BAR.json");
  assert.match(fs.readFileSync(barFile, "utf8"), /P-K7K7K7/);

  const cli = (...args) => spawnSync(process.execPath, [path.resolve("bin", "ludic.mjs"), ...args, "--dir", dir], { encoding: "utf8", env: { ...process.env, LUDIC_TASTE: path.join(dir, "taste.json") } });
  const run = cli("bar-forget", "p-k7k7k7");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /Took P-K7K7K7 out of/);
  const text = fs.readFileSync(barFile, "utf8");
  assert.doesNotMatch(text, /P-K7K7K7/);
  assert.match(text, /P-DEF567/);
  // The record still reads, and its numbers are the same.
  const after = cli("bar", "--json");
  assert.equal(after.status, 0, after.stderr);
  assert.equal(JSON.parse(fs.readFileSync(barFile, "utf8")).tests[0].result.verdict, before.result.verdict);
  assert.equal(cli("bar-forget", "P-K7K7K7").stdout.trim(), "ludic/BAR.json does not hold P-K7K7K7.");
  assert.notEqual(cli("bar-forget", "Maya").status, 0);
  assert.doesNotMatch(textsIn(path.join(dir, "ludic")).split("\n").filter((l) => !l.includes("playtests")).join("\n"), /P-K7K7K7.*deleted/);
});
