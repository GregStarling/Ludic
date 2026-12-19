import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { findBrowser } from "../src/browser.mjs";
import { checkFeel, playBotsInGame, replayInGame } from "../src/play-checks.mjs";
import { openPlay, playSteps } from "../src/play-host.mjs";
import { scaffoldToy } from "../src/scaffold.mjs";
import { createStudioServer } from "../src/studio.mjs";
import { headersFor } from "../src/studio-guard.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(REPO, "bin", "ludic.mjs");
const TO_THE_GOAL = [
  { until: { state: "x", at_least: 240 }, max_frames: 300, inputs: { move: 1 } },
  { frames: 12, inputs: { move: 1, jump: 1 } },
  { until: "win", max_frames: 600, inputs: { move: 1 } },
];

let skip = false;
try {
  findBrowser();
} catch (err) {
  skip = err.message;
}

function webGame(t) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-play-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  scaffoldToy(dir, { template: "web-canvas", name: "Play" });
  const change = (file, from, to) => {
    const full = path.join(dir, file);
    const before = fs.readFileSync(full, "utf8");
    assert.ok(before.includes(from), `${file} has no "${from}"`);
    fs.writeFileSync(full, before.replace(from, to));
  };
  return { dir, change };
}

test("an agent with nothing but MCP plays the game, wins and sees it", { skip }, async (t) => {
  const { dir } = webGame(t);
  const server = spawn(process.execPath, [path.join(REPO, "bin", "ludic-mcp.mjs")], { cwd: dir, stdio: ["pipe", "pipe", "inherit"] });
  t.after(() => server.kill());
  const waiting = new Map();
  readline.createInterface({ input: server.stdout }).on("line", (line) => {
    const message = JSON.parse(line);
    waiting.get(message.id)?.(message.result);
  });
  let id = 0;
  const call = (name, args = {}) => new Promise((resolve) => {
    waiting.set(++id, resolve);
    server.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } })}\n`);
  });
  const imageOf = (result) => Buffer.from(result.content.find((c) => c.type === "image").data, "base64");

  assert.equal((await call("ludic_play", { steps: [{ frames: 1 }] })).isError, true);
  const started = await call("ludic_play_start", { seed: 7 });
  assert.deepEqual(started.structuredContent.actions, { move: [-1, 0, 1], jump: [0, 1] });
  assert.equal(imageOf(started).toString("latin1", 1, 4), "PNG");
  const played = await call("ludic_play", { steps: TO_THE_GOAL });
  assert.equal(played.structuredContent.steps.at(-1).ended_by, "win");
  assert.ok(!imageOf(played).equals(imageOf(started)));
  const { events } = (await call("ludic_play_events")).structuredContent;
  assert.ok(events.some((e) => e.type === "attempt_win"));
  const changed = await call("ludic_play_change", { set: { moveSpeed: 200 } });
  assert.equal(changed.structuredContent.values.moveSpeed, 200);
  assert.equal(changed.structuredContent.state.won, true);
  assert.equal((await call("ludic_play_stop")).structuredContent.closed, true);
  // The win was saved by itself, and the agent can look at it later.
  const { moments } = (await call("ludic_moments")).structuredContent;
  const win = moments.find((m) => m.label === "win");
  const shown = await call("ludic_moments", { file: win.file });
  assert.equal(shown.structuredContent.shown.state.won, true);
  assert.ok(imageOf(shown).length > 500);
  assert.equal((await call("ludic_moments", { file: "../../etc/passwd" })).isError, true);
  server.stdin.end();
  assert.equal(await new Promise((resolve) => server.on("exit", resolve)), 0);
});

test("wins, failures and hesitations save a picture and the state of that moment", { skip }, async (t) => {
  const { dir } = webGame(t);
  const result = await playSteps(dir, { look: "none", steps: [{ until: "fail", max_frames: 600, inputs: { move: 1 } }] });
  assert.equal(result.passed, true);
  const root = path.join(dir, "ludic", "moments");
  const [session] = fs.readdirSync(root).filter((n) => !n.startsWith("."));
  const files = fs.readdirSync(path.join(root, session));
  const record = JSON.parse(fs.readFileSync(path.join(root, session, files.find((n) => n.endsWith("-fail.json"))), "utf8"));
  const { state } = result.steps[0];
  assert.ok(state.y < 420, "the player can be seen at the moment of failure");
  assert.deepEqual(record.state, state);
  assert.equal(record.state.failed, true);
  assert.equal(record.source, "bot");
  assert.equal(record.t_ms, result.events.find((e) => e.type === "attempt_fail").t_ms);
  assert.ok(fs.statSync(path.join(dir, record.picture)).size > 500);
  assert.equal(spawnSync("git", ["init", "-q"], { cwd: dir }).status, 0);
  assert.equal(spawnSync("git", ["check-ignore", "-q", record.picture], { cwd: dir }).status, 0);
});

test("bots win the real game, and a broken or impossible game fails", { skip }, async (t) => {
  const { dir, change } = webGame(t);
  const good = await playBotsInGame(dir, {});
  assert.deepEqual(good.problems, []);
  assert.equal(good.source, "bot");
  assert.equal(good.policies.script.passed, true);
  // What the bot found is a drive file that works.
  const again = await playSteps(dir, { look: "none", seed: good.way_to_win.seed, steps: good.way_to_win.steps });
  assert.ok(again.events.some((e) => e.type === "attempt_win"));

  const impossible = await playBotsInGame(dir, { values: { jumpVelocity: 200 }, seconds: 2, policies: ["random", "search"] });
  assert.equal(impossible.passed, false);
  assert.match(impossible.problems.join(), /No bot won/);

  change("rules.mjs", "if (failed) {", 'if (player.x > 200) throw new Error("boom past 200");\n    if (failed) {');
  const broken = await playBotsInGame(dir, {});
  assert.equal(broken.passed, false);
  assert.match(broken.problems.join(), /boom past 200 \(rules\.mjs:\d+/);
  const replayed = await playSteps(dir, { look: "none", seed: broken.error.replay.seed, steps: broken.error.replay.steps }).catch((err) => err);
  assert.match(String(replayed.message ?? replayed.errors), /boom past 200/);
});

test("the feel of the real game is measured and compared with the saved numbers", { skip }, async (t) => {
  const { dir } = webGame(t);
  const first = await checkFeel(dir, { save: true });
  assert.deepEqual(first.notes, []);
  const names = ["input_to_motion", "to_full_speed", "stop_distance", "jump_apex", "jump_freeze", "retry_time"];
  for (const name of names) assert.equal(typeof first.metrics[name].value, "number", name);
  assert.equal((await checkFeel(dir)).passed, true);
  // Twice the time to reach full speed.
  const file = path.join(dir, "ludic", "ludic.tuning.json");
  const config = JSON.parse(fs.readFileSync(file, "utf8"));
  config.variants[config.active_variant].acceleration = 1300;
  fs.writeFileSync(file, JSON.stringify(config));
  const slower = await checkFeel(dir);
  assert.equal(slower.passed, false);
  assert.deepEqual(slower.baseline.changed.map((c) => c.name), ["to_full_speed"]);
  const { from, to } = slower.baseline.changed[0];
  assert.ok(to >= from * 1.8 && to <= from * 2.2, `${from} to ${to}`);
});

test("a recording from the game ends the same way again and shows what another variant changes", { skip }, async (t) => {
  const { dir } = webGame(t);
  const host = await openPlay(dir, {});
  let recording;
  try {
    recording = await host.ask((steps) => {
      ludic.startRecording(11);
      ludic.runUntil(steps[0].until, 300, steps[0].inputs);
      ludic.step(12, steps[1].inputs);
      ludic.runUntil("win", 600, { move: 1 });
      return ludic.stopRecording();
    }, [TO_THE_GOAL]);
  } finally {
    await host.close();
  }
  const file = path.join(dir, "recording.json");
  fs.writeFileSync(file, JSON.stringify(recording));
  const same = await replayInGame(dir, file);
  assert.equal(same.same, true);
  assert.equal(same.outcomes[0].type, "attempt_win");
  const other = await replayInGame(dir, file, { against: "C" });
  assert.equal(other.same, false);
  assert.ok(other.first_difference.frame > 0);
  assert.ok(Object.keys(other.changed_values).length);
});

test("a game from another server sends its earlier play once Studio runs, and the overlay says so", { skip }, async (t) => {
  const { dir } = webGame(t);
  const files = http.createServer((req, res) => {
    const file = path.join(dir, new URL(req.url, "http://x").pathname);
    if (req.method !== "GET" || !fs.existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, headersFor(file));
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => files.listen(0, "127.0.0.1", r));
  t.after(() => files.close());
  const origin = `http://127.0.0.1:${files.address().port}`;
  // Studio's usual address may be in use on this computer, so the test names one that is free now.
  const probe = http.createServer();
  const port = await new Promise((r) => probe.listen(0, "127.0.0.1", () => r(probe.address().port)));
  await new Promise((r) => probe.close(r));
  const game = fs.readFileSync(path.join(dir, "game.js"), "utf8");
  fs.writeFileSync(path.join(dir, "game.js"), game.replace("window.location.port ? window.location.origin : null", JSON.stringify(`http://127.0.0.1:${port}`)));

  const host = await openPlay(dir, {});
  t.after(() => host.close());
  const status = () => host.ask(() => document.querySelector("#ludic-tuning-overlay [role=status]")?.textContent ?? "");
  await host.ask((url) => { location.href = url; }, [`${origin}/index.html`]).catch(() => {});
  const until = async (what, ms = 10_000) => {
    for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) {
      const found = await Promise.resolve(what()).catch(() => null);
      if (found) return found;
    }
    return assert.fail(`waited for ${what}`);
  };
  await until(() => host.ask(() => window.ludic?.canDrive() && location.port));
  await host.ask(() => dispatchEvent(new KeyboardEvent("keydown", { key: "F9" })));
  await until(async () => /Not connected/.test(await status()));
  await host.ask(() => { ludic.reset(3); ludic.runUntil("fail", 600, { move: 1 }); });

  const studio = createStudioServer({ projectDir: dir, port, gameOrigins: [origin] });
  await studio.start();
  t.after(() => studio.stop());
  await until(async () => /Connected to Ludic Studio/.test(await status()), 20_000);
  const events = await until(() => studio.liveBundle().sessions[0]?.events);
  assert.equal(events[0].type, "session_start");
  assert.ok(events.some((e) => e.type === "attempt_fail"));
});

test("the overlay hides everything about the variants during a blind test", { skip }, async (t) => {
  const { dir } = webGame(t);
  const host = await openPlay(dir, {});
  t.after(() => host.close());
  const text = () => host.ask(() => document.body.innerText + [...document.querySelectorAll("[title]")].map((e) => e.title).join(" "));
  await host.ask(() => dispatchEvent(new KeyboardEvent("keydown", { key: "F9" })));
  assert.match(await text(), /Run Speed|Move|Speed/i);
  const click = (label) => host.ask((l) => { [...document.querySelectorAll("#ludic-tuning-overlay button")].find((b) => b.textContent === l).click(); }, [label]);
  await click("Blind test");
  await host.ask(() => dispatchEvent(new KeyboardEvent("keydown", { key: "2" })));
  await host.ask(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const hidden = await text();
  assert.match(hidden, /Blind test: you are playing #1/);
  assert.doesNotMatch(hidden, /Variant: /, "the starter shows no variant at all");
  assert.equal(await host.ask(() => document.querySelectorAll("#ludic-tuning-overlay input[type=range]").length), 0);
  assert.doesNotMatch(hidden, /variant [ABC]\b|\b340\b/i);
  await click("Play #2");
  await click("#2 is better");
  assert.match(await text(), /You chose variant [AB]\. One vote does not settle it/);
});

test("the play commands print a result and end with an error when something failed", { skip }, (t) => {
  const { dir } = webGame(t);
  const run = (...args) => spawnSync(process.execPath, [CLI, ...args, "--dir", dir], { encoding: "utf8" });
  const played = run("play", "--steps", JSON.stringify(TO_THE_GOAL), "--look", "last");
  assert.equal(played.status, 0, played.stderr);
  assert.ok(fs.existsSync(path.join(dir, JSON.parse(played.stdout).steps.at(-1).picture)));
  const ends = (inputs) => JSON.parse(run("play", "--steps", JSON.stringify([...(inputs.jump ? TO_THE_GOAL.slice(0, 2) : []), { until: "end", max_frames: 600, inputs: { move: 1 } }]), "--look", "none").stdout).steps.at(-1).ended_by;
  assert.deepEqual([ends({ jump: 1 }), ends({})], ["win", "fail"]);
  assert.equal(run("play", "--steps", '[{ "until": "win", "max_frames": 5 }]', "--look", "none").status, 1);
  assert.match(run("play", "--set", "nope=3").stderr, /no parameter nope/);
  fs.rmSync(path.join(dir, "index.html"));
  assert.match(run("play").stderr, /There is no index\.html/);
});
