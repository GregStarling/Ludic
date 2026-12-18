/**
 * Plays the real web game in a browser that Ludic starts and controls, for agents and for automatic checks.
 * The browser is marked as controlled by a program, so nothing it does can count as play by a person.
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { browserArgs, findBrowser, removeProfile } from "./browser.mjs";
import { GROUP_OPTIONS, watchGroup } from "./child-group.mjs";
import { saveMoment } from "./moments.mjs";
import { createStudioServer } from "./studio.mjs";

const START_MS = 20_000;
const ANSWER_MS = 60_000;
const MAX_ERRORS = 20;
const STEP_PARTS = ["frames", "until", "max_frames", "inputs", "keys", "ms", "label"];
const NOT_DRIVEN = "Ludic cannot pause this game or change its values. Either the game is still loading, or it does not call runGame() of Ludic's runtime (handbook: LUDIC-M08).";

/** Talks to the browser through two pipes, so no other program on this computer can give it orders. */
function connect(child) {
  const waiting = new Map();
  const listeners = new Set();
  let nextId = 1;
  let rest = "";
  let gone = null;
  const giveUp = (reason) => {
    gone ??= new Error(reason);
    for (const { reject, timer } of waiting.values()) {
      clearTimeout(timer);
      reject(gone);
    }
    waiting.clear();
  };
  child.stdio[4].setEncoding("utf8");
  child.stdio[4].on("data", (data) => {
    const parts = (rest + data).split("\0");
    rest = parts.pop();
    for (const part of parts) {
      const message = JSON.parse(part);
      const call = waiting.get(message.id);
      if (!call) {
        for (const fn of listeners) fn(message);
        continue;
      }
      waiting.delete(message.id);
      clearTimeout(call.timer);
      if (message.error) call.reject(new Error(message.error.message));
      else call.resolve(message.result);
    }
  });
  for (const pipe of [child.stdio[3], child.stdio[4]]) pipe.on("error", () => {});
  child.on("error", (err) => giveUp(`The browser could not be started: ${err.message}`));
  child.on("exit", () => giveUp("The browser closed."));
  return {
    listen: (fn) => listeners.add(fn),
    send(method, params = {}, { sessionId, timeoutMs = ANSWER_MS } = {}) {
      if (gone) return Promise.reject(gone);
      const id = nextId++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          waiting.delete(id);
          reject(new Error(`The game did not answer within ${timeoutMs / 1000} seconds. It may be stuck in an endless loop.`));
        }, timeoutMs);
        waiting.set(id, { resolve, reject, timer });
        child.stdio[3].write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`);
      });
    },
  };
}

const KEY_NAMES = { Space: " ", ArrowLeft: "ArrowLeft", ArrowRight: "ArrowRight", ArrowUp: "ArrowUp", ArrowDown: "ArrowDown", Enter: "Enter", Escape: "Escape", ShiftLeft: "Shift" };
const KEY_CODES = { Space: 32, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Enter: 13, Escape: 27, ShiftLeft: 16 };

/** "KeyD", "Digit1" and "ArrowRight" are the names that browsers use for places on the keyboard. */
function describeKey(code) {
  const letter = code.match(/^(?:Key([A-Z])|Digit(\d))$/);
  const key = letter ? (letter[1]?.toLowerCase() ?? letter[2]) : KEY_NAMES[code];
  if (!key) throw new Error(`Ludic does not know the key "${code}". Use names such as KeyD, Digit1, Space or ArrowRight.`);
  return { code, key, windowsVirtualKeyCode: letter ? (letter[1] ?? letter[2]).charCodeAt(0) : KEY_CODES[code], ...(key.length === 1 ? { text: key } : {}) };
}

const OLD_BRIDGE = "This project's ludic-runtime.js is older than this Ludic, so the game cannot be played step by step. Replace it with runtime/web/ludic-runtime.js from the Ludic folder.";

/** A value that is no number would otherwise be ignored by the game, and the default played instead. */
function checkNumbers(values) {
  const wrong = Object.entries(values ?? {}).find(([, value]) => !Number.isFinite(value));
  if (wrong) throw new Error(`${wrong[0]} must be a number, not ${JSON.stringify(wrong[1])}.`);
}

/**
 * Opens the game of this project, paused at the start of its level.
 * page is the file to open; use "dist/index.html" for a game that has a build step of its own.
 */
export async function openPlay(projectDir, { page = "index.html", seed, variant, values, window: isVisible = false, serve = [], readOnly = false } = {}) {
  const root = path.resolve(projectDir);
  checkNumbers(values);
  if (!fs.existsSync(path.join(root, page))) {
    throw new Error(`There is no ${page} in ${root}. Ludic plays web games this way. For a game with a build step, build it first and name its page, such as --page dist/index.html. For Unity, Unreal and Godot, use "ludic build", which plays ludic/drive.json in the real game.`);
  }
  const browser = findBrowser();
  const studio = createStudioServer({ projectDir: root, port: 0, serve, keepLive: false, readOnly });
  const { gameUrl } = await studio.start();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-browser-"));
  const child = spawn(browser, [...browserArgs(profile, isVisible), "--enable-automation", "--remote-debugging-pipe", "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"], ...GROUP_OPTIONS });
  const group = watchGroup(child, { guarded: true });
  const errors = [];
  let isClosed = false;
  const close = async () => {
    if (isClosed) return;
    isClosed = true;
    group.release();
    await studio.stop();
    removeProfile(profile);
  };

  try {
    const { send, listen } = connect(child);
    const note = (text) => errors.length < MAX_ERRORS && !errors.includes(text) && errors.push(text);
    let hasThrown = false;
    listen(({ method, params }) => {
      if (method === "Runtime.exceptionThrown") {
        hasThrown = true;
        const { exception, text, url = "", lineNumber } = params.exceptionDetails;
        note(`${(exception?.description ?? text).split("\n")[0]} (${url.split("/").slice(4).join("/") || page}:${lineNumber + 1})`);
      } else if (method === "Log.entryAdded" && params.entry.level === "error" && params.entry.source === "network") {
        const file = String(params.entry.url ?? "").split("/game/")[1];
        if (file && !/^(favicon\.ico|ludic\/ludic\.build\.json)/.test(file)) note(`The game asked for ${file} and did not get it.`);
      }
    });
    const { targetInfos } = await send("Target.getTargets", {}, { timeoutMs: START_MS });
    const { sessionId } = await send("Target.attachToTarget", { targetId: targetInfos.find((t) => t.type === "page").targetId, flatten: true });
    const tell = (method, params, timeoutMs) => send(method, params, { sessionId, timeoutMs });
    for (const domain of ["Runtime", "Log", "Page"]) await tell(`${domain}.enable`);

    /** Runs a function inside the page. Its arguments and its result travel as JSON. */
    async function ask(fn, args = [], timeoutMs = ANSWER_MS) {
      const { result, exceptionDetails } = await tell("Runtime.evaluate", { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true }, timeoutMs);
      if (exceptionDetails) throw new Error((exceptionDetails.exception?.description ?? exceptionDetails.text).split("\n")[0].replace(/^Error: /, ""));
      return result.value;
    }

    await tell("Page.navigate", { url: new URL(page, gameUrl).href });
    let canDrive = false;
    /** Takes hold of the game once it has started. Games that load for long may do that only after a while. */
    async function takeHold(limit) {
      if (canDrive) return;
      canDrive = await ask(
        async (ms, old) => {
          for (const start = Date.now(); ; await new Promise((r) => setTimeout(r, 50))) {
            if (window.ludic && !(ludic.canDrive && ludic.getInputNames)) throw new Error(old);
            if (window.ludic?.canDrive()) return true;
            const usesLudic = window.ludic || performance.getEntriesByType("resource").some((e) => /ludic-runtime[^/]*\.js/.test(e.name));
            if (Date.now() - start >= (usesLudic || document.readyState !== "complete" ? ms : Math.min(ms, 3_000))) return false;
          }
        }, [limit, OLD_BRIDGE], limit + 10_000);
      if (canDrive) await ask((s) => { ludic.pause(); ludic.reset(s ?? undefined); }, [seed]);
    }
    const holding = takeHold(START_MS);
    holding.catch(() => {}); // it may still wait when the game is closed
    /** After an error at the start, waiting on is of little use. */
    const brokenStart = async () => {
      while (!isClosed && !canDrive && !hasThrown) await new Promise((r) => setTimeout(r, 100));
      await new Promise((r) => setTimeout(r, 1_000));
    };
    await Promise.race([holding, brokenStart()]);

    /** Waits until Studio has everything the game had to say, so that closing the game loses nothing. */
    const settle = (limit) => ask(async (ms) => {
      for (const end = Date.now() + ms; window.ludic && Date.now() < end; await new Promise((r) => setTimeout(r, 20))) {
        const { state, waiting, pictures_waiting } = ludic.getConnection();
        if (state === "none" || (state === "connected" && !waiting && !pictures_waiting)) return;
      }
    }, [limit], limit + 5_000);
    await settle(3_000);

    const host = {
      page,
      get canDrive() {
        return canDrive;
      },
      errors: () => [...errors],
      ask,
      /** What the game says about itself now. */
      async describe() {
        await takeHold(0);
        return ask((isReady, why) => window.ludic
          ? { session_id: ludic.sessionId, variant: ludic.getActiveVariant(), values: ludic.getValues(), actions: ludic.getActions(), state: ludic.state(), events: ludic.getEvents().length, ...(isReady ? {} : { note: why }) }
          : { session_id: null, note: why }, [canDrive, NOT_DRIVEN]);
      },
      /** Pictures that came too quickly one after another to be kept. Their state was saved. */
      picturesLost: () => ask(() => window.ludic?.getConnection().pictures_lost ?? 0),
      events: (from = 0) => ask((n) => window.ludic?.getEvents(n) ?? [], [from]),

      async change({ variant: wanted, values: numbers } = {}) {
        checkNumbers(numbers);
        await takeHold(0);
        if (!canDrive && (wanted || numbers)) throw new Error(NOT_DRIVEN);
        return ask((v, set) => {
          if (v && !ludic.applyVariant(v)) throw new Error(`There is no variant ${v}.`);
          const known = ludic.getTuning().params;
          for (const [k, n] of Object.entries(set ?? {})) {
            if (!(k in known)) throw new Error(`The tuning file has no parameter ${k}. It has: ${Object.keys(known).join(", ")}.`);
            ludic.setParam(k, n);
          }
          return { variant: ludic.getActiveVariant(), values: ludic.getValues() };
        }, [wanted, numbers]);
      },

      /** Plays one step of a drive file, or presses real keys for a while: { keys: ["KeyD"], ms: 500 }. */
      async play(step) {
        await takeHold(0);
        const unknown = Object.keys(step).filter((k) => !STEP_PARTS.includes(k));
        if (unknown.length) throw new Error(`A step has no "${unknown[0]}". It can have: ${STEP_PARTS.join(", ")}.`);
        if (step.keys) {
          const keys = step.keys.map(describeKey);
          const ms = Math.min(Math.max(0, Number(step.ms ?? 100)), 30_000);
          if (canDrive) await ask(() => ludic.resume());
          for (const key of keys) await tell("Input.dispatchKeyEvent", { type: "keyDown", ...key });
          await new Promise((r) => setTimeout(r, ms));
          for (const { text: _text, ...key } of keys) await tell("Input.dispatchKeyEvent", { type: "keyUp", ...key });
          if (canDrive) await ask(() => ludic.pause());
          return { keys: step.keys, ms, state: canDrive ? await ask(() => ludic.state()) : null };
        }
        if (!canDrive) throw new Error(`${NOT_DRIVEN} Keys work in every game, for example { "keys": ["ArrowRight"], "ms": 500 }.`);
        if (step.frames === undefined && step.until === undefined) throw new Error('A step needs "frames", "until" or "keys".');
        const played = await ask(({ frames, until, max_frames, inputs = {} }) => {
          const known = ludic.getInputNames();
          const wrong = known.length ? Object.keys(inputs).find((k) => !known.includes(k)) : undefined;
          if (wrong !== undefined) throw new Error(`The game has no input "${wrong}". It has: ${known.join(", ")}. An input that the game reads only now and then must always be in what readInputs() returns, with 0 when it is not pressed.`);
          try {
            return until === undefined ? { frames, state: ludic.step(frames, inputs) } : ludic.runUntil(until, max_frames, inputs);
          } catch (err) {
            if (err.step) return { ...err.step, step: undefined, reached: false };
            throw err;
          }
        }, [step]);
        if (played.error) note(`${played.error.message} (${played.error.where})`);
        return played;
      },

      /** A picture of the whole page as people see it, saved beside the state of that moment. */
      async look(label = "look") {
        const { data } = await tell("Page.captureScreenshot", { format: "png" });
        const now = await ask(() => (window.ludic ? { session_id: ludic.sessionId, state: ludic.state(), variant: ludic.getActiveVariant(), t_ms: Math.round(performance.now()) } : { t_ms: Math.round(performance.now()) }));
        const saved = saveMoment(root, { session_id: now.session_id ?? `page-${child.pid}`, source: "bot" }, { ...now, label, screenshot_data_url: `data:image/png;base64,${data}` });
        return { data, mimeType: "image/png", state: now.state ?? null, picture: saved.picture, file: saved.file };
      },

      settle: () => settle(5_000),
      tell,
      reset: (newSeed) => ask((s) => ludic.reset(s ?? undefined), [newSeed]),
      close,
    };
    if (variant || values) await host.change({ variant, values });
    if (canDrive && (variant || values)) await host.reset(seed);
    return host;
  } catch (err) {
    await close();
    throw err;
  }
}

/** Plays a list of steps, and looks after each. This is what "ludic play" does. */
export async function playSteps(projectDir, { steps = [], seed, look = "each", ...options } = {}) {
  const host = await openPlay(projectDir, { seed, ...options });
  try {
    const start = await host.describe();
    const picture = async (label) => (look === "none" ? {} : { picture: (await host.look(label)).picture });
    const result = {
      schema_version: "1.0.0",
      kind: "ludic-play",
      source: "bot",
      start: { ...start, ...(await picture("start")) },
      steps: [],
      events: [],
      errors: [],
    };
    let seen = start.events ?? 0;
    for (const [i, step] of steps.entries()) {
      const { set, variant, ...move } = step;
      if (set || variant) await host.change({ values: set, variant });
      const played = Object.keys(move).some((k) => k !== "label") ? await host.play(move) : { state: (await host.describe()).state ?? null };
      const events = (await host.events(seen));
      seen += events.length;
      const isLast = i === steps.length - 1;
      result.steps.push({ step: i + 1, ...(step.label ? { label: step.label } : {}), ...played, events: events.map((e) => e.type), ...(look === "each" || (look === "last" && isLast) ? await picture(step.label || `step-${i + 1}`) : {}) });
      result.events.push(...events);
      if (played.reached === false) {
        result.stopped = played.error
          ? `The game reported an error in step ${i + 1}, so the later steps were not played: ${played.error.message} (${played.error.where})`
          : `Step ${i + 1} was not reached within ${played.frames} frames, so the later steps were not played.`;
        break;
      }
    }
    await host.settle();
    const lost = await host.picturesLost();
    if (lost) result.pictures_lost = lost;
    result.errors = host.errors();
    result.passed = !result.stopped && !result.errors.length;
    return result;
  } finally {
    await host.close();
  }
}
