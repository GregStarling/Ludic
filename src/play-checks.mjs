/** Checks that play the real web game: bots, measurements of how it feels, and replays of recorded play. */

import fs from "node:fs";
import path from "node:path";
import { describeBuild } from "./build-info.mjs";
import { openPlay } from "./play-host.mjs";
import { assertRecordsWritable, getLudicDir } from "./state.mjs";
import { withProjectLock, writeJsonAtomic } from "./store.mjs";

const readJson = (file, what) => {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error(err.code === "ENOENT" ? `There is no ${what} at ${file}.` : `${file} is not valid JSON: ${err.message}`);
  }
};

async function inGame(projectDir, options, work) {
  const host = await openPlay(projectDir, options);
  try {
    if (!host.canDrive) {
      const errors = host.errors();
      if (errors.length) throw new Error(`The game did not start: ${errors.join(" ")}`);
      throw new Error("The game did not call ludic.runGame() within 20 seconds, so Ludic cannot play it. The handbook describes how in LUDIC-M08.");
    }
    const { variant, values } = await host.describe();
    const result = await work(host);
    return { ...result, errors: host.errors(), build: describeBuild(projectDir, { variant, values }) };
  } finally {
    await host.close();
  }
}

const BOTS = ["random", "search"];
/** A game may give runGame() bots of its own. The page says which exist. */
const BOT_NAME = /^[A-Za-z][\w-]*$/;
const OWN_BOT_HINT = 'A long level needs a bot that knows the game: give runGame() one, such as bots: { lanes: (state, rng) => inputs } (LUDIC-M09).';

/** Lets bots play. It passes when one of them wins and the game reports no error. */
export async function playBotsInGame(projectDir, { runs, seconds, run_seconds: runSeconds, seed, policies, ...options } = {}) {
  const unknown = (policies ?? []).find((p) => !BOT_NAME.test(String(p)));
  if (unknown !== undefined) throw new Error(`There is no bot "${unknown}". There are: ${BOTS.join(", ")}, and the bots the game gives runGame().`);
  const maxFrames = runSeconds === undefined ? undefined : Math.round(runSeconds * 60);
  if (maxFrames !== undefined && !(maxFrames > 0 && maxFrames <= 216_000)) throw new Error("--run-seconds must be a number from 1 to 3600.");
  const wanted = Object.fromEntries(Object.entries({ runs, seconds, seed, policies, maxFrames }).filter(([, v]) => v !== undefined));
  const result = await inGame(projectDir, options, async (host) => {
    // The game's own bots and the search each have the time in seconds.
    const report = await host.ask(async (o) => (await import("/runtime/ludic-bots.js")).playBots(window.ludic, o), [wanted], ((seconds ?? 20) * 2 + 60) * 1000);
    let script = null;
    const file = path.join(getLudicDir(projectDir), "drive.json");
    if (fs.existsSync(file) && !report.error) {
      const { passed, steps, errors } = await host.ask((plan) => ludic.drive(plan), [readJson(file, "drive file")]);
      script = { file: "ludic/drive.json", passed, steps: steps.length, errors };
    }
    return { ...report, ...(script ? { policies: { ...report.policies, script } } : {}) };
  });
  const { random, search, script } = result.policies;
  const own = Object.values(result.policies).filter((p) => p?.kind === "game");
  const hasWon = Boolean(random?.wins || search?.won || script?.passed || own.some((p) => p.wins));
  const problems = [];
  if (result.error?.in_bot) problems.push(`The game's own bot "${result.error.policy}" failed: ${result.error.message} (${result.error.where}). Fix the bot; "replay" holds the inputs up to there.`);
  else if (result.error) problems.push(`The game reported an error while a bot played: ${result.error.message} (${result.error.where}). "replay" holds the inputs that lead to it.`);
  for (const error of script?.errors ?? []) problems.push(`The game reported an error while ludic/drive.json was played: ${error.message} (${error.where}).`);
  if (script && !script.passed && !script.errors.length) problems.push("ludic/drive.json no longer reaches its end. Either the game changed, or the file needs new steps.");
  for (const error of result.errors) if (!problems.some((p) => p.includes(error.split(" (")[0]))) problems.push(error);
  if (!result.error && !hasWon) {
    const limit = (maxFrames ?? 3600) / 60;
    const why = random?.unfinished
      ? `No bot won, and ${random.unfinished} of ${random.runs} random tries were cut off after ${limit} seconds of play. If the level takes longer, set a higher --run-seconds. Otherwise try --seconds 120, or play it yourself.`
      : "No bot won. Either the level cannot be won, or it is too hard for these bots: try --seconds 120, or play it yourself before you change the level.";
    problems.push(own.length || result.own_bots ? why : `${why} ${OWN_BOT_HINT}`);
  }
  return { schema_version: "1.0.0", kind: "ludic-bots", passed: !problems.length, problems, ...result };
}

const BASELINE = "feel-baseline.json";

/** One step of the game. A little less, because the numbers are rounded. */
const ONE_STEP = { frames: 0.99, ms: 16.6 };

/** A value counts as another feel when it moved by more than 5% and by at least one step. */
const hasMoved = ({ value, unit }, now) => Math.abs(now - value) > Math.abs(value) * 0.05 && Math.abs(now - value) >= (ONE_STEP[unit] ?? 0);

function compareFeel(before, now) {
  const changed = [];
  for (const [name, was] of Object.entries(before)) {
    const is = now[name];
    if (was.value === null && !is?.value) continue;
    if (!is || is.value === null || was.value === null || hasMoved(was, is.value)) {
      changed.push({ name, meaning: was.meaning, from: was.value, to: is?.value ?? null, unit: was.unit });
    }
  }
  return changed;
}

/** Measures the real game and compares it with the saved numbers. */
export async function checkFeel(projectDir, { save = false, ...options } = {}) {
  const file = path.join(getLudicDir(projectDir), "feel.json");
  const setup = fs.existsSync(file) ? readJson(file, "feel setup") : {};
  const measured = await inGame(projectDir, options, (host) => host.ask(async (o) => (await import("/runtime/ludic-feel.js")).measureFeel(window.ludic, o), [setup]));
  const saved = path.join(getLudicDir(projectDir), BASELINE);
  const problems = [...measured.errors];
  const isEmpty = !Object.values(measured.metrics).some((m) => m.value !== null);
  if (isEmpty) problems.push("Nothing could be measured, so there is nothing to save or compare. The notes say why. Name your game's actions and values in ludic/feel.json.");
  const result = { schema_version: "1.0.0", kind: "ludic-feel", passed: true, problems, ...measured };
  if (isEmpty) {
    result.baseline = null;
  } else if (save) {
    withProjectLock(projectDir, () => {
      assertRecordsWritable(projectDir);
      fs.mkdirSync(path.dirname(saved), { recursive: true });
      writeJsonAtomic(saved, { schema_version: "1.0.0", saved_at: new Date().toISOString(), build: measured.build, metrics: measured.metrics });
    });
    result.baseline = { file: `ludic/${BASELINE}`, saved: true };
  } else if (fs.existsSync(saved)) {
    const before = readJson(saved, "saved measurement");
    const changed = compareFeel(before.metrics, measured.metrics);
    result.baseline = { file: `ludic/${BASELINE}`, saved_at: before.saved_at, changed };
    const unsaved = Object.keys(measured.metrics).filter((name) => !(name in before.metrics));
    if (unsaved.length === Object.keys(measured.metrics).length) problems.push("The saved file holds none of these numbers, so nothing was compared. Save them again with --save.");
    else if (unsaved.length) result.baseline.not_compared = unsaved;
    for (const c of changed) problems.push(`${c.name} changed from ${c.from} to ${c.to ?? "nothing measurable"} ${c.unit} (${c.meaning}).`);
    if (changed.length) result.next = "If the new feel is what you want, save it with --save. If not, undo the change.";
  } else {
    result.baseline = null;
    result.next = `Nothing to compare with yet. When the game feels right to the person who decides, save these numbers with --save.`;
  }
  result.passed = !problems.length;
  return result;
}

/** Plays a recording again, or with other values, and reports whether the outcome is the same. */
export async function replayInGame(projectDir, recordingFile, { against, ...options } = {}) {
  const recording = readJson(path.resolve(recordingFile), "recording");
  return inGame(projectDir, options, async (host) => {
    const again = await host.ask((made) => ludic.replay(made), [recording]);
    if (!against) return { passed: again.same, ...again };
    return { passed: !again.error, same_when_repeated: again.same, ...(await host.ask((made, v) => ludic.compareReplay(made, v), [recording, against])) };
  });
}
