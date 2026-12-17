import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findBrowser } from "../src/browser.mjs";
import { handleMcpRequest } from "../src/mcp.mjs";
import { checkFeel, playBotsInGame, replayInGame } from "../src/play-checks.mjs";
import { openPlay, playSteps } from "../src/play-host.mjs";
import { scaffoldToy } from "../src/scaffold.mjs";
import { createLudicRuntime } from "../runtime/web/ludic-runtime.js";

let skip = false;
try {
  findBrowser();
} catch (err) {
  skip = err.message;
}

/** A new web game, with changes: { "game.js": [[old, new], ...] }. */
function game(t, changes = {}) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-repair-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  scaffoldToy(dir, { template: "web-canvas", name: "Repair" });
  for (const [file, edits] of Object.entries(changes)) {
    let text = fs.readFileSync(path.join(dir, file), "utf8");
    for (const [from, to] of edits) {
      assert.ok(text.includes(from), `${file} has no "${from}"`);
      text = text.replace(from, () => to);
    }
    fs.writeFileSync(path.join(dir, file), text);
  }
  return dir;
}
const STEP = "function step({ move = 0, jump = 0, restart = 0 }) {";
const right = (frames) => ({ frames, inputs: { move: 1 } });

test("an error while the agent plays keeps the earlier steps and says where it happened", { skip }, async (t) => {
  const dir = game(t, { "game.js": [[STEP, `${STEP}\n  if (player.x > 300) throw new Error("boom at 300");`]] });
  const result = await playSteps(dir, { steps: [right(10), right(100), right(10)], look: "none" });
  assert.equal(result.passed, false);
  assert.deepEqual(result.steps.map((s) => s.ended_by ?? "frames"), ["frames", "error"]);
  assert.match(result.stopped, /step 2.*boom at 300 \(game\.js:\d+:\d+\)/);
  assert.ok(result.events.some((e) => e.type === "error" && e.message === "boom at 300"));
  assert.deepEqual(result.errors.length, 1);
});

test("bots notice errors in the drawing and in the win screen", { skip }, async (t) => {
  const inAir = await playBotsInGame(game(t, { "game.js": [["  ctx.save();", `  if (!player.grounded) throw new Error("draw broke in the air");\n  ctx.save();`]] }), { seconds: 5 });
  assert.equal(inAir.passed, false);
  assert.match(inAir.problems[0], /draw broke in the air/);
  assert.ok(inAir.error.replay.steps.length);
  const atWin = await playBotsInGame(game(t, { "game.js": [["  ctx.save();", `  if (hasWon) throw new Error("win screen broke");\n  ctx.save();`]] }), { seconds: 5 });
  assert.equal(atWin.passed, false);
  assert.match(atWin.problems.join(), /win screen broke/);
});

test("bots can play long levels, and say when a try was cut off", { skip }, async (t) => {
  const dir = game(t, { "rules.mjs": [["  function step({ direction = 0, jump = false } = {}) {", "  let survived = 0;\n  function step() {\n    survived += 1;\n    return survived === 3700 ? [\"win\"] : [];\n  }\n  function oldStep({ direction = 0, jump = false } = {}) {"], ["    failed = false;\n  }", "    failed = false;\n    survived = 0;\n  }"]] });
  fs.rmSync(path.join(dir, "ludic", "drive.json"));
  const short = await playBotsInGame(dir, { runs: 2, seconds: 1 });
  assert.match(short.problems[0], /2 of 2 random tries were cut off after 60 seconds of play.*--run-seconds/);
  assert.equal((await playBotsInGame(dir, { runs: 2, seconds: 1, run_seconds: 70 })).policies.random.wins, 2);
  await assert.rejects(playBotsInGame(dir, { policies: ["bogus"] }), /no bot "bogus".*random, search/);
});

test("a game that loads slowly is waited for, and a broken one is named as broken", { skip }, async (t) => {
  const slow = await openPlay(game(t, { "game.js": [["const ludic = createLudicRuntime({", "await new Promise((r) => setTimeout(r, 5000));\nconst ludic = createLudicRuntime({"]] }));
  assert.equal(slow.canDrive, true);
  await slow.close();
  const broken = game(t, { "game.js": [[STEP, `${STEP}\n  let = ;`]] });
  await assert.rejects(playBotsInGame(broken), /did not start: SyntaxError.*game\.js/);
  await assert.rejects(checkFeel(broken), /did not start: SyntaxError/);
});

test("the feel check refuses empty measurements and notices one step of delay", { skip }, async (t) => {
  const renamed = game(t, { "game.js": [["const actions = { move: [-1, 0, 1], jump: [0, 1] };", "const actions = { walk: [-1, 0, 1], hop: [0, 1] };"], [STEP, "function step({ walk: move = 0, hop: jump = 0, restart = 0 }) {"]] });
  const empty = await checkFeel(renamed, { save: true });
  assert.equal(empty.passed, false);
  assert.match(empty.problems.join(), /Nothing could be measured/);
  assert.equal(fs.existsSync(path.join(renamed, "ludic", "feel-baseline.json")), false);

  const dir = game(t);
  assert.equal((await checkFeel(dir, { save: true })).passed, true);
  assert.equal((await checkFeel(dir)).passed, true);
  const file = path.join(dir, "game.js");
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("const events = world.step({ direction: Math.sign(move), jump: isNewJump });", "const events = world.step({ direction: Math.sign(move), jump: step.late });\n  step.late = isNewJump;"));
  const late = await checkFeel(dir);
  assert.equal(late.passed, false);
  assert.ok(late.baseline.changed.some((c) => c.name === "jump_to_motion" && c.from === 1 && c.to === 2));
});

test("misspelled steps and inputs are refused, with what the game knows", { skip }, async (t) => {
  const host = await openPlay(game(t));
  t.after(() => host.close());
  await assert.rejects(host.play({ frames: 10, inputs: { mvoe: 1 } }), /no input "mvoe". It has: move, jump, restart/);
  await assert.rejects(host.play({ frame: 30, inputs: { move: 1 } }), /A step has no "frame"/);
  await assert.rejects(host.play({}), /needs "frames", "until" or "keys"/);
});

test("a recording with the retry key, and one that is started again from outside, both play back the same", { skip }, async (t) => {
  const dir = game(t);
  const host = await openPlay(dir);
  const record = async (restart) => {
    await host.ask(() => ludic.startRecording(5));
    await host.play({ keys: ["ArrowRight"], ms: 250 });
    await restart();
    await host.play({ keys: ["ArrowRight"], ms: 150 });
    return host.ask(() => ludic.stopRecording());
  };
  const withKey = await record(() => host.play({ keys: ["KeyR"], ms: 60 }));
  const fromOutside = await record(() => host.ask(() => { ludic.reset(); }));
  await host.close();
  assert.deepEqual([withKey.restarted, fromOutside.restarted], [undefined, true]);
  assert.ok(withKey.steps.some((s) => s.inputs.restart));
  for (const [i, made] of [withKey, fromOutside].entries()) {
    const file = path.join(dir, `rec-${i}.json`);
    fs.writeFileSync(file, JSON.stringify(made));
    const again = await replayInGame(dir, file);
    assert.deepEqual([again.same, again.differs], [true, {}]);
  }
  const played = await playSteps(dir, { steps: withKey.steps, seed: withKey.seed, look: "none" });
  assert.equal(played.passed, true, "a recording is also a list of steps");
});

test("a long step keeps the state of every failure", { skip }, async (t) => {
  const dir = game(t);
  const result = await playSteps(dir, { steps: [right(1500)], look: "none" });
  const fails = result.events.filter((e) => e.type === "attempt_fail").length;
  const folder = path.join(dir, "ludic", "moments", result.start.session_id);
  const saved = fs.readdirSync(folder).filter((f) => f.includes("-fail") && f.endsWith(".json")).map((f) => JSON.parse(fs.readFileSync(path.join(folder, f), "utf8")));
  assert.ok(fails > 10);
  assert.equal(saved.length, fails);
  assert.equal(saved.filter((m) => !m.picture).length, result.pictures_lost);
});

test("a picture that is too large for Studio is made smaller and kept", { skip }, async (t) => {
  // Noise cannot be packed well, so this picture is far over the limit at first.
  const dir = game(t, { "game.js": [["  ctx.restore();", `  ctx.restore();
  if (canvas.width !== 1280) { canvas.width = 1280; canvas.height = 2400; }
  const noise = ctx.createImageData(1280, 2400);
  const words = new Uint32Array(noise.data.buffer);
  for (let i = 0; i < words.length; i += 1) words[i] = 0xff000000 | Math.floor(Math.random() * 0xffffff);
  ctx.putImageData(noise, 0, 0);`]] });
  const host = await openPlay(dir);
  t.after(() => host.close());
  const whole = await host.ask(async () => {
    const copy = new OffscreenCanvas(1280, 2400);
    copy.getContext("2d").drawImage(document.querySelector("canvas"), 0, 0);
    return (await copy.convertToBlob({ type: "image/webp", quality: 0.85 })).size;
  });
  assert.ok(whole * 1.4 > 1_500_000, `the picture fits already: ${whole}`);
  await host.ask(() => { ludic.captureSnapshot("noise"); });
  await host.settle();
  const folder = path.join(dir, "ludic", "moments", await host.ask(() => ludic.sessionId));
  const moment = fs.readdirSync(folder).filter((f) => f.includes("noise") && f.endsWith(".json")).map((f) => JSON.parse(fs.readFileSync(path.join(folder, f), "utf8")))[0];
  assert.ok(moment?.picture, "the picture was lost");
  assert.equal(await host.picturesLost(), 0);
  assert.ok(fs.statSync(path.join(dir, moment.picture)).size < whole);
});

test("a project with an older runtime is told to replace it", { skip }, async (t) => {
  const dir = game(t, { "ludic-runtime.js": [["    canDrive:", "    couldDrive:"]] });
  await assert.rejects(openPlay(dir), /ludic-runtime\.js is older than this Ludic.*Replace it/);
});

test("the agent's play tools wait for every moment, count only new losses, and refuse values that are no numbers", { skip }, async (t) => {
  const dir = game(t);
  const call = async (name, args = {}) => {
    const { result } = await handleMcpRequest({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: { dir, ...args } } }, { projectDir: dir });
    return result.isError ? result.content[0].text : JSON.parse(result.content[0].text);
  };
  await call("ludic_play_start");
  const long = await call("ludic_play", { steps: [right(1500)], look: false });
  const fails = long.events.filter((e) => e.type === "attempt_fail").length;
  assert.ok(long.pictures_lost > 0);
  assert.ok((await call("ludic_moments", { limit: 100 })).moments.filter((m) => m.label === "fail").length === fails);
  assert.equal((await call("ludic_play", { steps: [right(1)], look: false })).pictures_lost, undefined);
  assert.match(String(await call("ludic_play_change", { set: { moveSpeed: "fast" } })), /moveSpeed must be a number, not "fast"/);
  await call("ludic_play_stop");
  assert.match(String(await call("ludic_feel", { set: { moveSpeed: "3oo" }, save: true })), /moveSpeed must be a number/);
  assert.ok(!fs.existsSync(path.join(dir, "ludic", "feel-baseline.json")));
});

test("play tools that are called together wait for each other", { skip }, async (t) => {
  const dir = game(t);
  const call = async (name, args = {}) => {
    const { result } = await handleMcpRequest({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: { dir, ...args } } }, { projectDir: dir });
    return result.isError ? result.content[0].text : JSON.parse(result.content[0].text);
  };
  const [, one, two] = await Promise.all([
    call("ludic_play_start"), call("ludic_play", { steps: [right(30), right(30)], look: false }), call("ludic_play", { steps: [{ frames: 30, inputs: { move: -1 } }], look: false }),
  ]);
  assert.deepEqual([one.steps.map((s) => s.state.frame), two.steps[0].state.frame], [[30, 60], 90]);
  await Promise.all([call("ludic_play_start"), call("ludic_play_stop")]);
  assert.match(String(await call("ludic_play_events")), /No game is open/);
});

test("a key that is still held after the automatic restart, and the keys of the panel, are no new try", { skip }, async (t) => {
  const host = await openPlay(game(t));
  t.after(() => host.close());
  await host.ask(() => { ludic.resume(); });
  const key = (type, code, more = {}) => host.tell("Input.dispatchKeyEvent", { type, code, key: code, ...more });
  await key("keyDown", "ArrowRight");
  const started = () => host.ask(() => ludic.getEvents().filter((e) => e.type === "attempt_start" && e.reason === "auto").length);
  for (let i = 0; i < 100 && !(await started()); i += 1) {
    await key("keyDown", "ArrowRight", { autoRepeat: true });
    await new Promise((r) => setTimeout(r, 30));
  }
  assert.ok(await started());
  for (let i = 0; i < 5; i += 1) await key("keyDown", "ArrowRight", { autoRepeat: true });
  await key("keyUp", "ArrowRight");
  await key("keyDown", "F9");
  const after = await host.ask(() => { const all = ludic.getEvents(); return all.slice(all.findLastIndex((e) => e.type === "attempt_start")).filter((e) => e.type === "first_action").length; });
  assert.equal(after, 0);
});

test("away from the maker's computer nothing is sent before the player agrees, and a refusal empties the session", async (t) => {
  const sent = [];
  const saved = { document: globalThis.document, location: globalThis.location, fetch: globalThis.fetch };
  t.after(() => Object.assign(globalThis, saved));
  globalThis.fetch = async (url, { body }) => {
    sent.push(JSON.parse(body));
    return { ok: true, json: async () => ({ ok: true }) };
  };
  globalThis.document = { readyState: "loading", addEventListener() {} };
  const play = (hostname) => {
    globalThis.location = { hostname, protocol: "http:", origin: `http://${hostname}` };
    const ludic = createLudicRuntime({ game: "Away", bridgeUrl: "http://127.0.0.1:1" });
    ludic.track("attempt_start");
    return ludic;
  };
  const away = play("192.168.1.20");
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(sent.length, 0);
  assert.equal(away.exportBundle(), null);
  assert.equal(away.getEvents().length, 2); // they wait in the page
  play("localhost");
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(sent.length > 0);
});
