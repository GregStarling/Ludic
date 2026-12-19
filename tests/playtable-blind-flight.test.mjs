/**
 * Studio's blind tasting flights (LUDIC-M06): every slot starts at the start line, Studio shows when the game cannot hear
 * the keys, and nothing names the variant until the pick.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findBrowser } from "../src/browser.mjs";
import { openPlay } from "../src/play-host.mjs";
import { SCAFFOLD_TEMPLATES, scaffoldToy } from "../src/scaffold.mjs";
import { createStudioServer } from "../src/studio.mjs";
import { resolveTuningPath } from "../src/tuning-path.mjs";

const REPO = path.resolve(import.meta.dirname, "..");

// Studio's Play room commits a prediction beside the taste file: never into the real ~/.ludic.
const privateHome = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-flight-home-"));
process.env.LUDIC_TASTE = path.join(privateHome, "taste.json");
process.env.LUDIC_GAPS = path.join(privateHome, "gaps.json");
process.on("exit", () => fs.rmSync(privateHome, { recursive: true, force: true }));

let skip = false;
try {
  findBrowser();
} catch (err) {
  skip = err.message;
}

const tempDir = (t, prefix) => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
};

// --- Nothing in a starter shows the variant ---

/** Ludic's own libraries, which the starters copy. The runtime's overlay is checked in a real browser below. */
const isLibrary = (rel) => /(^|\/)(ludic-(runtime|sfx|feel|bots)\.js|LudicBridge[^/]*|vendor\/.*)$/.test(rel) || rel.split("/").includes("addons");
/** Rules, simulations and tests run in Node for bots and checks, where reading the variant shows nobody anything. */
const isNodeSide = (rel) => /(^|\/)(rules|sim)\.mjs$|\.test\.mjs$|(^|\/)tests?\//.test(rel);
const READS_VARIANT = /getActiveVariant|active_?[vV]ariant|currentVariant|ActiveVariant/;
const SHOWS_VARIANT = /["'`]Variant:? *\$?\{|["'`]Variant: /;

function codeFiles(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" || entry.name.startsWith(".") ? [] : codeFiles(full, base);
    const rel = path.relative(base, full).split(path.sep).join("/");
    return /\.(m?js|html|gd|cs)$/.test(entry.name) && !isLibrary(rel) && !isNodeSide(rel) ? [rel] : [];
  });
}

test("no starter game reads or prints the active variant, so a blind flight stays blind", (t) => {
  const found = [];
  const checked = [];
  // Every template Ludic makes, also ones added later. Unreal's starters are Epic's own code.
  for (const template of SCAFFOLD_TEMPLATES.filter((name) => !name.startsWith("unreal-"))) {
    const dir = tempDir(t, `ludic-blind-scan-${template}-`);
    scaffoldToy(dir, { template, name: "Scan" });
    for (const rel of codeFiles(dir)) {
      checked.push(`${template}/${rel}`);
      fs.readFileSync(path.join(dir, rel), "utf8").split("\n").forEach((line, i) => {
        if (READS_VARIANT.test(line) || SHOWS_VARIANT.test(line)) found.push(`${template}/${rel}:${i + 1}: ${line.trim()}`);
      });
    }
  }
  // Files kept in starter/ itself, such as genre starters.
  for (const rel of codeFiles(path.join(REPO, "starter"))) {
    checked.push(`starter/${rel}`);
    fs.readFileSync(path.join(REPO, "starter", rel), "utf8").split("\n").forEach((line, i) => {
      if (READS_VARIANT.test(line) || SHOWS_VARIANT.test(line)) found.push(`starter/${rel}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.ok(checked.some((f) => f.endsWith("game.js")), "the scan found the web starters");
  assert.deepEqual(found, [], "A starter must never show the variant: it unblinds Studio's tasting flight (handbook LUDIC-M06). Show nothing, or ludic.getActiveVariant() only while ludic.isBlind().");
});

test("every web starter can go back to its start line without loading again", { skip }, async (t) => {
  const templates = SCAFFOLD_TEMPLATES.filter((name) => name.startsWith("web-"));
  assert.ok(templates.length >= 4, "the web starters");
  for (const template of templates) {
    const dir = tempDir(t, `ludic-restart-${template}-`);
    scaffoldToy(dir, { template, name: "Restart" });
    // In the running game, whichever way the starter wires it: runGame()'s reset, or ludic.onRestart().
    const host = await openPlay(dir, {});
    try {
      assert.equal(await host.ask(() => window.ludic.canRestart()), true, `${template} gives runGame() a reset, or registers ludic.onRestart()`);
    } finally {
      await host.close();
    }
  }
});

// --- The runtime in Studio's frame ---

/** A page inside Studio's frame, without a browser. */
async function inFrame(t, address) {
  const listeners = {};
  const sent = [];
  const parent = { postMessage: (message, origin) => sent.push({ message, origin }) };
  const had = Object.fromEntries(["location", "document", "window"].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  globalThis.location = new URL(address);
  globalThis.document = { hasFocus: () => true, readyState: "complete", hidden: false, addEventListener() {} };
  globalThis.window = { parent, addEventListener: (type, fn) => (listeners[type] ??= []).push(fn), removeEventListener() {} };
  t.after(() => {
    for (const [k, d] of Object.entries(had)) {
      if (d) Object.defineProperty(globalThis, k, d);
      else delete globalThis[k];
    }
  });
  const { createLudicRuntime } = await import("../runtime/web/ludic-runtime.js");
  const fromStudio = (data, origin = "http://127.0.0.1:4173", source = parent) => {
    for (const fn of listeners.message ?? []) fn({ source, origin, data });
    return sent.at(-1);
  };
  return { createLudicRuntime, sent, fromStudio, listeners };
}

const TUNING = { schema_version: "1.0.0", game: "Frame", active_variant: "A", params: { speed: { label: "Speed", min: 0, max: 10, step: 1, default: 2 } }, variants: { A: { speed: 3 }, B: { speed: 5 }, C: { speed: 7 } } };

test("in a blind flight the game names only the slot, and a slot switch restarts it at the start line", async (t) => {
  const { createLudicRuntime, sent, fromStudio } = await inFrame(t, "http://127.0.0.1:5001/game/index.html?ludic_blind=2");
  const ludic = createLudicRuntime({ tuning: TUNING });
  const told = [];
  ludic.onTuningChange(({ variant }) => told.push(variant));
  assert.equal(ludic.getActiveVariant(), "#2");
  assert.equal(ludic.isBlind(), true);
  assert.deepEqual(sent[0], { message: { ludic: "hello", has: true }, origin: "*" });

  let x = 0;
  ludic.runGame({ step: () => { x += 1; }, reset: () => { x = 0; ludic.track("attempt_start"); }, state: () => ({ x }) });
  assert.deepEqual(sent.at(-1).message, { ludic: "ready", can_restart: true });
  ludic.step(30);
  ludic.track("attempt_fail");
  const before = ludic.getEvents().length;

  // Another page cannot restart the game.
  assert.equal(fromStudio({ ludic: "restart", id: 1, variant: "B", slot: 3 }, "https://example.com"), sent.at(-1));
  assert.equal(ludic.getParam("speed"), 3);

  const answer = fromStudio({ ludic: "restart", id: 2, variant: "B", slot: 3 });
  assert.deepEqual(answer, { message: { ludic: "restarted", id: 2, ok: true, frame: 0 }, origin: "http://127.0.0.1:4173" });
  assert.equal(x, 0, "back at the start line");
  assert.equal(ludic.getParam("speed"), 5);
  assert.equal(ludic.getActiveVariant(), "#3");
  assert.ok(told.length && told.every((v) => /^#\d$/.test(v)), `listeners heard only slots: ${told}`);
  const after = ludic.getEvents(before).map((e) => [e.type, e.reason ?? null, e.variant]);
  assert.deepEqual(after, [["variant_switch", null, "B"], ["attempt_start", "switch", "B"]], "a switch is no retry, and the play data names the variant");

  // Revealed labels: slot 0 ends the blind flight.
  fromStudio({ ludic: "restart", id: 3, variant: "C", slot: 0 });
  assert.equal(ludic.getActiveVariant(), "C");
  assert.equal(ludic.isBlind(), false);
});

test("a game with its own loop restarts through onRestart, and a game without a restart says so", async (t) => {
  const { createLudicRuntime, sent, fromStudio } = await inFrame(t, "http://localhost:5001/game/?ludic_blind=1");
  const ludic = createLudicRuntime({ tuning: TUNING });
  assert.equal(ludic.canRestart(), false);
  const refused = fromStudio({ ludic: "restart", id: 1, variant: "B", slot: 2 }).message;
  assert.equal(refused.ok, false);
  assert.match(refused.reason, /no restart/);
  assert.equal(ludic.getParam("speed"), 3, "the variant waits for the new page");

  const restarts = [];
  ludic.onRestart(({ variant }) => restarts.push(variant));
  assert.deepEqual(sent.at(-1).message, { ludic: "ready", can_restart: true });
  assert.equal(fromStudio({ ludic: "restart", id: 2, variant: "B", slot: 2 }).message.ok, true);
  assert.deepEqual(restarts, ["#2"]);
  assert.equal(ludic.getParam("speed"), 5);
});

test("a game that goes back to a start screen counts its next start as the switch, not as the player's retry", async (t) => {
  const { createLudicRuntime, fromStudio } = await inFrame(t, "http://localhost:5001/game/?ludic_blind=1");
  const ludic = createLudicRuntime({ tuning: TUNING });
  ludic.onRestart(() => {}); // back to the title screen; the race starts when the player presses Enter
  ludic.track("attempt_start", { reason: "first" });
  ludic.track("first_action");
  ludic.track("attempt_fail");
  const before = ludic.getEvents().length;
  assert.equal(fromStudio({ ludic: "restart", id: 1, variant: "B", slot: 2 }).message.ok, true);
  ludic.track("attempt_start", { reason: "player" }); // Enter on the start screen
  ludic.track("first_action");
  const after = ludic.getEvents(before);
  assert.equal(after.find((e) => e.type === "attempt_start").reason, "switch");
  assert.equal(after.some((e) => e.type === "retry_start"), false, "a switch is no retry");
  ludic.track("attempt_fail");
  ludic.track("attempt_start", { reason: "player" });
  assert.equal(ludic.getEvents().at(-1).reason, "player", "only the first start after the switch is the switch's");
  assert.equal(ludic.getEvents().at(-2).type, "retry_start");
});

test("a switch during the overlay's own blind test keeps the game as it is, so that test's vote is not lost", async (t) => {
  const { createLudicRuntime, fromStudio } = await inFrame(t, "http://localhost:5001/game/");
  const ludic = createLudicRuntime({ tuning: TUNING });
  ludic.startBlindAB("A", "B");
  // Also a game without a restart: Studio must not load it again.
  const answer = fromStudio({ ludic: "restart", id: 1, variant: "C", slot: 0 }).message;
  assert.equal(answer.ok, false);
  assert.equal(answer.keep, true);
  assert.notEqual(ludic.getParam("speed"), 7, "variant C waits for the vote");
});

test("play data: a switch is no retry and no choice to play again, and the attempt it cut short did not end", async () => {
  const { analyzePlaytestBundle } = await import("../src/telemetry.mjs");
  const at = (type, t_ms, more = {}) => ({ type, t_ms, ...more });
  const a = analyzePlaytestBundle({
    schema_version: "1.1.0",
    source: "human",
    game: "Toy",
    sessions: [{
      session_id: "S-1",
      tester: "P-AAAAAA",
      tester_confirmed_at: "2026-01-01T00:00:00Z",
      events: [
        at("attempt_start", 0, { reason: "first", variant: "A" }),
        at("first_action", 100),
        at("attempt_fail", 2000),
        at("attempt_start", 2500, { reason: "switch", variant: "B" }),
        at("first_action", 2600),
        at("attempt_start", 4000, { reason: "switch", variant: "C" }),
        at("first_action", 4100),
        at("attempt_win", 6000),
      ],
    }],
  });
  assert.equal(a.attempt_reasons.switch, 2);
  assert.equal(a.voluntary_replay_rate, 0, "nobody chose to play again");
  assert.equal(a.retry.after_player_restart.count + a.retry.after_automatic_restart.count, 0, "no retries");
  assert.equal(a.completion_rate, 0.5, "the fail and the win ended; the attempt the switch cut short did not");
});

// --- Studio and the game together, in a real browser ---

const NAMES = { A: "Zephyr", B: "Quokka", C: "Narwhal" };
const SECRET = /Zephyr|Quokka|Narwhal/;

/** A starter whose variants have names that no page would show by chance. */
function blindGame(t, change = (game) => game) {
  const dir = tempDir(t, "ludic-flight-");
  scaffoldToy(dir, { template: "web-canvas", name: "Flight" });
  const file = resolveTuningPath(dir);
  const cfg = JSON.parse(fs.readFileSync(file, "utf8"));
  cfg.variants = Object.fromEntries(Object.entries(cfg.variants).map(([k, v]) => [NAMES[k] ?? k, v]));
  cfg.active_variant = NAMES[cfg.active_variant] ?? cfg.active_variant;
  fs.writeFileSync(file, `${JSON.stringify(cfg, null, 2)}\n`);
  const game = path.join(dir, "game.js");
  fs.writeFileSync(game, change(fs.readFileSync(game, "utf8")));
  return { dir, activeVariant: () => JSON.parse(fs.readFileSync(file, "utf8")).active_variant };
}

const until = async (fn, ms = 15_000, what = "the page") => {
  for (const end = Date.now() + ms; ; await new Promise((r) => setTimeout(r, 50))) {
    const value = await fn().catch(() => null);
    if (value) return value;
    if (Date.now() > end) assert.fail(`${what} did not get there in time`);
  }
};

/** Opens Studio's Play room in a browser that Ludic controls, and gives the test hands for it and for the game in its frame. */
async function openStudio(t, dir) {
  const host = await openPlay(dir, {});
  t.after(() => host.close());
  const studio = createStudioServer({ projectDir: dir, port: 0, keepLive: false });
  const { url } = await studio.start();
  t.after(() => studio.stop());
  // The page counts as the one in front, as on a person's screen.
  await host.tell("Emulation.setFocusEmulationEnabled", { enabled: true });
  await host.tell("Page.navigate", { url: `${url}/#play` });
  await until(() => host.ask(() => Boolean(document.getElementById("play-iframe")) && document.getElementById("keys-cue")?.classList.contains("loading") === false), 20_000, "Studio's Play room");
  await host.ask(() => {
    window.fromGame = [];
    window.frameLoads = 0;
    addEventListener("message", (e) => e.data?.ludic && fromGame.push(e.data));
    document.getElementById("play-iframe").addEventListener("load", () => (frameLoads += 1));
  });
  /** Runs a function in the game's page, beside its own scripts, with the same page and text. */
  const inGame = async (fn) => {
    const { frameTree } = await host.tell("Page.getFrameTree", {});
    const frameId = frameTree.childFrames?.[0]?.frame.id;
    if (!frameId) throw new Error("no game frame");
    const { executionContextId } = await host.tell("Page.createIsolatedWorld", { frameId, worldName: "flight-test" });
    const { result, exceptionDetails } = await host.tell("Runtime.evaluate", { expression: `(${fn})()`, contextId: executionContextId, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.text);
    return result.value;
  };
  /** A press of the real mouse, at the middle of what the selector finds in Studio. */
  const click = async (selector) => {
    const at = await host.ask((s) => {
      document.querySelector(s)?.scrollIntoView({ block: "center" });
      const r = document.querySelector(s)?.getBoundingClientRect();
      return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
    }, [selector]);
    assert.ok(at, `Studio has no ${selector}`);
    for (const type of ["mousePressed", "mouseReleased"]) await host.tell("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1 });
  };
  const cue = () => host.ask(() => {
    const el = document.getElementById("keys-cue");
    return { shown: !el.hidden, text: el.textContent, keys: document.getElementById("play-iframe").dataset.keys };
  });
  const flight = () => host.ask(() => ({
    active: [...document.querySelectorAll(".slot-btn")].findIndex((b) => b.classList.contains("active")),
    slots: document.querySelectorAll(".slot-btn").length,
    src: document.getElementById("play-iframe").src,
    popOut: document.getElementById("popout-link").href,
  }));
  return { host, studio, inGame, click, cue, flight };
}

test("Studio restarts the game at its start line on a slot switch, shows when the game cannot hear the keys, and never names the variant", { skip }, async (t) => {
  const { dir, activeVariant } = blindGame(t);
  const { host, studio, inGame, click, cue, flight } = await openStudio(t, dir);

  const start = await flight();
  assert.equal(start.slots, 3);
  assert.match(start.src, new RegExp(`[?&]ludic_blind=${start.active + 1}$`), "the game knows the slot, not the variant");
  assert.match(start.popOut, /[?&]studio=.*&ludic_blind=\d/, "a popped-out game stays blind too");
  assert.deepEqual(await cue(), { shown: true, text: "Click the game to give it your keys", keys: "no" });
  assert.doesNotMatch(await host.ask(() => document.body.innerText), SECRET);
  await until(() => inGame(() => /Jump/.test(document.getElementById("status").textContent)), 10_000, "the game's status line");
  assert.doesNotMatch(await inGame(() => document.body.innerText), /Variant:|Variant [A-Z]|Zephyr|Quokka|Narwhal/);

  // A switch to another slot: the game restarts by itself, and has the keys.
  const next = (start.active + 1) % 3;
  const wasPlaying = activeVariant();
  const played = studio.liveBundle().sessions.flatMap((s) => s.events).length;
  await click(`.slot-btn[data-slot="${next}"]`);
  const restarted = await until(() => host.ask(() => fromGame.find((m) => m.ludic === "restarted")), 10_000, "the restart");
  assert.equal(restarted.ok, true, restarted.reason);
  assert.ok(restarted.frame < 5, `the game started again at frame ${restarted.frame}`);
  assert.equal(await host.ask(() => frameLoads), 0, "the game restarted without loading again");
  await until(async () => (await cue()).keys === "yes", 5_000, "the keys");
  assert.equal((await cue()).shown, false);
  const now = await flight();
  assert.match(now.src, new RegExp(`[?&]ludic_blind=${start.active + 1}$`));
  assert.match(now.popOut, new RegExp(`&ludic_blind=${next + 1}$`));
  assert.notEqual(activeVariant(), wasPlaying, "the file names the variant of the new slot");
  const events = await until(() => {
    const all = studio.liveBundle().sessions.flatMap((s) => s.events).slice(played);
    return Promise.resolve(all.some((e) => e.type === "attempt_start" && e.reason === "switch") && all);
  }, 10_000, "the play data");
  assert.equal(events.find((e) => e.reason === "switch").variant, activeVariant(), "the play data names the variant");

  // The game's own panel stays blind.
  for (const type of ["keyDown", "keyUp"]) await host.tell("Input.dispatchKeyEvent", { type, key: "F9", code: "F9", windowsVirtualKeyCode: 120 });
  const panel = await until(() => inGame(() => document.getElementById("ludic-tuning-overlay")?.innerText.includes("Blind flight") && document.body.innerText), 5_000, "the game's panel");
  assert.match(panel, new RegExp(`you are playing #${next + 1}`));
  assert.doesNotMatch(panel, SECRET);
  assert.equal(await inGame(() => document.querySelectorAll("#ludic-tuning-overlay input[type=range]").length), 0);

  // A click elsewhere in Studio takes the keys away, and the play area says so. A click on it gives them back.
  await click("#tasting-reason");
  await until(async () => (await cue()).shown, 5_000, "the cue");
  assert.equal((await cue()).text, "Click the game to give it your keys");
  await click("#keys-cue");
  await until(async () => (await cue()).keys === "yes", 5_000, "the keys after a click on the cue");
  assert.doesNotMatch(await host.ask(() => document.body.innerText), SECRET);
});

test("Studio loads a game again in the new slot when the game cannot restart by itself", { skip }, async (t) => {
  const { dir } = blindGame(t, (game) => game.replace(", reset: () => resetRun() });", " });\nresetRun();"));
  const { host, inGame, click, cue, flight } = await openStudio(t, dir);
  const start = await flight();
  const next = (start.active + 2) % 3;
  await click(`.slot-btn[data-slot="${next}"]`);
  await until(() => host.ask(() => frameLoads === 1), 10_000, "the reloaded game");
  assert.match((await flight()).src, new RegExp(`[?&]ludic_blind=${next + 1}$`), "the new page knows its slot");
  assert.equal((await host.ask(() => fromGame.find((m) => m.ludic === "restarted"))).ok, false);
  await until(async () => (await cue()).keys === "yes", 10_000, "the keys after the reload");
  assert.match(await inGame(() => location.search), new RegExp(`ludic_blind=${next + 1}`));
});

test("a game popped out of a blind flight restarts on a slot switch too, and no longer claims a slot", { skip }, async (t) => {
  const { dir, activeVariant } = blindGame(t);
  const host = await openPlay(dir, {});
  t.after(() => host.close());
  const studio = createStudioServer({ projectDir: dir, port: 0, keepLive: false });
  const { url, gameUrl } = await studio.start();
  t.after(() => studio.stop());
  await host.tell("Page.navigate", { url: `${gameUrl}index.html?studio=${encodeURIComponent(url)}&ludic_blind=2` });
  await until(() => host.ask(() => window.ludic?.canDrive() && ludic.getConnection().state === "connected"), 20_000, "the popped-out game");
  assert.equal(await host.ask(() => ludic.getActiveVariant()), "#2");
  const before = await host.ask(() => ludic.getEvents().length);
  // Studio switches the slot: it writes the tuning file, which the game follows.
  const file = resolveTuningPath(dir);
  const cfg = JSON.parse(fs.readFileSync(file, "utf8"));
  const other = Object.keys(cfg.variants).find((v) => v !== activeVariant());
  fs.writeFileSync(file, `${JSON.stringify({ ...cfg, active_variant: other }, null, 2)}\n`);
  const events = await until(() => host.ask((n) => {
    const now = ludic.getEvents(n);
    return now.some((e) => e.type === "attempt_start" && e.reason === "switch") ? now : null;
  }, [before]), 15_000, "the restart after the switch");
  assert.equal(events.find((e) => e.reason === "switch").variant, other);
  assert.equal(await host.ask(() => ludic.getActiveVariant()), "#?");
  assert.doesNotMatch(await host.ask(() => document.body.innerText), SECRET);
});
