/**
 * Proves in a real Unreal Engine that both starters play by their tuning file and save correct play data,
 * and that a starter can be driven and built.
 * Run with "npm run test:unreal". Needs Unreal Engine 5 and its C++ tools (Xcode on a Mac, Visual Studio on Windows).
 *
 * Two parts open a game window for a moment, because the question to the tester only exists on a screen.
 * Unreal also writes outside the test folder: logs and caches under your user Library or AppData folder.
 *
 * While you change the plugin, "node tests/engines/unreal-game.mjs quick" leaves out the slow parts:
 * the first-person starter and the packaged games. It does not save a result.
 */

import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { changeFile, checkBuiltGame } from "./built-game.mjs";
import { writeStamp } from "../../src/build-info.mjs";
import { scaffoldToy } from "../../src/scaffold.mjs";
import { listMoments } from "../../src/moments.mjs";
import { createStudioServer } from "../../src/studio.mjs";
import { analyzePlaytestBundle } from "../../src/telemetry.mjs";
import { resolveVariantValues, validateTuningConfig } from "../../src/tuning.mjs";
import { editorOf, engineCommand, findUnreal, NO_UPLOADS, PLATFORM, QUIET_RUN, unrealVersion } from "../../src/unreal.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RESULT = path.join(HERE, "results", "unreal-game.json");
const isWindows = process.platform === "win32";

/** Runs a program, hands each line to onLine, and stops only that program when it takes too long. */
function run(program, args, name, { minutes = 10, onLine = () => {}, isSecond = false } = {}) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const start = engineCommand(program, args);
    const child = spawn(start.program, start.args, { stdio: ["ignore", "pipe", "pipe"], detached: !isWindows, ...start.options });
    const lines = [];
    let rest = "";
    const read = (data) => {
      const parts = (rest + data).split(/\r?\n/);
      rest = parts.pop();
      for (const line of parts) { lines.push(line); onLine(line); }
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    const stop = () => { try { isWindows ? child.kill() : process.kill(-child.pid, "SIGKILL"); } catch { /* It just ended. */ } };
    const timer = setTimeout(() => { lines.push(`error: stopped after ${minutes} minutes`); stop(); }, minutes * 60_000);
    child.on("error", reject);
    child.on("exit", (code, signal) => {
      clearTimeout(timer);
      read("\n");
      keep(`${name}.log`, lines);
      if (code === 0) return resolve(lines);
      // Unreal's own crash while macOS opens it, as in src/build-unreal.mjs. The game has not begun by then.
      if (process.platform === "darwin" && signal && !isSecond && Date.now() - startedAt < 1_500 && !lines.some(Boolean)) {
        console.log(`     ${name}: Unreal crashed before the game began, so it is started once more`);
        return resolve(run(program, args, name, { minutes, onLine, isSecond: true }));
      }
      const errors = lines.filter((l) => /error/i.test(l)).slice(0, 15).join("\n");
      reject(new Error(`${name} failed (exit ${code ?? signal}).\n${errors || lines.slice(-20).join("\n")}`));
    });
  });
}

const engine = findUnreal();
const version = unrealVersion(engine);
const scripts = path.join(engine, "Engine", "Build", "BatchFiles");
// Unreal's build tool loses files in a folder that is reached through a link, as the one for temporary files is on a Mac.
const work = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-unreal-game-"));

/** With LUDIC_KEEP, the project and its logs stay for a closer look. */
const keep = (name, lines) => process.env.LUDIC_KEEP && fs.writeFileSync(path.join(work, name), lines.join("\n"));

const reportsIn = (lines) => {
  const found = {};
  for (const line of lines) {
    const m = line.match(/LUDIC_TEST (\w+) (\{.*\})/);
    if (m) (found[m[1]] ??= []).push(JSON.parse(m[2]));
  }
  return found;
};

const playtestsIn = (lines) => {
  const files = lines.map((l) => l.match(/Saved this playtest in (.*\.json)/)?.[1]).filter(Boolean);
  if (!files.length) throw new Error("The game saved no playtest.\n" + lines.filter((l) => /LogLudic|Fatal|Error:/.test(l)).slice(-15).join("\n"));
  return files.map((file) => JSON.parse(fs.readFileSync(file, "utf8")));
};
const playtestIn = (lines) => playtestsIn(lines)[0];

/** Studio must have the same events as the playtest file, in the same order. */
function studioProblems(live, { session_id, events }) {
  const sent = live.live_bundle.sessions.find((s) => s.session_id === session_id);
  if (!sent) return ["Studio has no such session"];
  if (sent.events.length !== events.length) return [`${sent.events.length} of ${events.length} events arrived`];
  const at = events.findIndex((e, i) => JSON.stringify(e) !== JSON.stringify(sent.events[i]));
  return [
    at >= 0 && `event ${at} is ${JSON.stringify(sent.events[at])}, not ${JSON.stringify(events[at])}`,
    !sent.build?.engine && "Studio does not know the engine",
    !sent.tuning.length && "Studio does not know the values it was played with",
  ].filter(Boolean);
}

/** What the question to the tester says, the same in every engine. */
const consentNote = (code) =>
  `This test version records how you play: when you start, act, fail and win, where you pause, what you answer, how smoothly the game runs, and pictures of the game at some of those moments. It does not ask for your name. You are known by a code, ${code}, which stays on this device. The people who asked you to test get this data, to improve the game. To have it deleted, give them your code. You can stop at any time by closing the game.`;
const CODE = /^P-[0-9A-Z]{6}$/;
const codeIn = (texts = []) => texts.map((t) => t.match(/You are known by a code, (P-[0-9A-Z]{6}),/)?.[1]).find(Boolean);
const dayOf = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/** Each attempt says why it started, and carries the values of the newest tuning before it. */
function attemptProblems(session, reasons) {
  const starts = session.events.filter((e) => e.type === "attempt_start");
  const got = starts.map((e) => e.reason).join(" ");
  const valuesAt = (e) => session.tuning.filter((t) => t.t_ms <= e.t_ms).at(-1)?.values;
  return [
    got !== reasons.join(" ") && `attempts started for "${got}", not "${reasons.join(" ")}"`,
    ...starts.filter((e) => JSON.stringify(e.values) !== JSON.stringify(valuesAt(e))).map((e) => `the attempt at ${e.t_ms} ms has the values ${JSON.stringify(e.values)}, not ${JSON.stringify(valuesAt(e))}`),
  ].filter(Boolean);
}

/** Studio saved a picture, or the reason for none, and the state, for each of these events, at the same time as the event. */
function momentProblems(dir, session, labels, { picture }) {
  const moments = listMoments(dir).filter((m) => m.session_id === session.session_id);
  const ofEvent = { win: "attempt_win", fail: "attempt_fail", hesitation: "hesitation" };
  return labels.flatMap((label) => {
    const events = session.events.filter((e) => e.type === ofEvent[label]);
    if (!events.length) return [`there is no ${ofEvent[label]} to compare`];
    const saved = moments.filter((m) => m.label === label);
    if (saved.length !== events.length) return [`${saved.length} ${label} moments were saved for ${events.length} events (${saved.map((m) => m.t_ms).join(", ")})`];
    return events.flatMap((e) => {
      const found = saved.find((m) => m.t_ms === e.t_ms);
      if (!found) return [`no saved moment for the ${label} at ${e.t_ms} ms (saved: ${moments.map((m) => `${m.label}@${m.t_ms}`).join(", ")})`];
      // A lost character is gone when it is noticed, so that state has no position.
      const hasCharacter = e.cause !== "character_lost";
      if (typeof found.state?.frame !== "number" || (hasCharacter && typeof found.state?.x !== "number")) return [`the ${label} moment has the state ${JSON.stringify(found.state)}`];
      if (!picture) return /no graphics/.test(found.no_picture ?? "") && !found.picture ? [] : [`the ${label} moment says ${found.no_picture} and has the picture ${found.picture}`];
      if (!found.picture?.endsWith(".jpg")) return [`the ${label} moment has no picture: ${found.no_picture}`];
      const bytes = fs.readFileSync(path.join(dir, found.picture));
      return bytes.subarray(0, 3).toString("hex") === "ffd8ff" && bytes.length > 2_000 ? [] : [`the ${label} picture is not a JPEG of a game (${bytes.length} bytes)`];
    });
  });
}

const near = (a, b, share) => Math.abs(a - b) <= Math.abs(b) * share + 1e-4;

/** What the test player measured, against what the tuning file asks for. */
function roundProblems(round, want, hasArm) {
  const problems = [];
  const same = (name, got, value, share = 0.001) => near(got, value, share) || problems.push(`${round.name}: ${name} is ${got}, not ${value}`);
  same("walking speed", round.moveSpeed, want.moveSpeed, 0.01);
  // The height of a jump proves the jump speed and the gravity together.
  same("jump height", round.jumpHeight, want.jumpVelocity ** 2 / (2 * want.gravity), 0.03);
  for (const key of ["acceleration", "deceleration", "airControl", "fieldOfView", "lookSensitivity"]) same(key, round[key], want[key]);
  same("looking up", round.lookUp, want.lookSensitivity);
  if (hasArm) for (const key of ["cameraArmLength", "cameraLagSpeed"]) same(key, round[key], want[key]);
  return problems;
}

/** Changes the file in one step, so the game never reads half of it. */
function replaceFile(file, text) {
  fs.writeFileSync(`${file}.new`, text);
  fs.renameSync(`${file}.new`, file);
}

async function makeGame(kind) {
  const dir = path.join(work, kind);
  const { files } = scaffoldToy(dir, { template: `unreal-${kind}-person`, name: `Ludic ${kind}`, unreal: engine });
  const uproject = path.join(dir, files.find((f) => f.endsWith(".uproject")));
  fs.cpSync(path.join(HERE, "unreal", "LudicBridgeTest"), path.join(dir, "Plugins", "LudicBridgeTest"), { recursive: true });
  const build = isWindows ? path.join(scripts, "Build.bat") : path.join(scripts, process.platform === "darwin" ? "Mac" : "Linux", "Build.sh");
  await run(build, [`${path.basename(uproject, ".uproject")}Editor`, PLATFORM, "Development", `-project=${uproject}`, "-WaitMutex"], `Building the ${kind}-person starter`, { minutes: 30 });
  return { dir, uproject };
}

/** Plays a starter without a window, with the real Studio listening. */
async function checkPlay(kind, { dir, uproject }) {
  const studio = createStudioServer({ projectDir: dir, port: 0 });
  const address = await studio.start();
  const tuningFile = path.join(dir, "Content", "Ludic", "ludic.tuning.json");
  const before = fs.readFileSync(tuningFile, "utf8");
  const original = JSON.parse(before);
  const edited = structuredClone(original);
  edited.variants.A = { moveSpeed: 750, jumpVelocity: 600, gravity: 1400, fieldOfView: 75, lookSensitivity: 2, ...(kind === "third" && { cameraArmLength: 520, cameraLagSpeed: 6 }) };
  const onLine = (line) => {
    if (line.includes("LUDIC_TEST edit")) replaceFile(tuningFile, JSON.stringify(edited));
  };
  // Equal steps make the movement the same on every computer.
  const args = [uproject, "-game", ...QUIET_RUN, "-benchmark", "-fps=60", "-deterministic", "-LudicTest=play", `-LudicStudio=${address.url}`];
  let lines, live;
  try {
    lines = await run(editorOf(engine), args, `Playing the ${kind}-person starter`, { onLine });
    live = await (await fetch(`${address.url}/api/telemetry`)).json();
  } finally {
    await studio.stop();
    replaceFile(tuningFile, before);
  }

  const found = reportsIn(lines);
  const [first, second, third] = found.round || [];
  const hasArm = kind === "third";
  const bundle = playtestIn(lines);
  const [session] = bundle.sessions;
  const types = session.events.map((e) => e.type);
  const count = (type) => types.filter((t) => t === type).length;
  const win = session.events.find((e) => e.type === "attempt_win");
  const analysis = analyzePlaytestBundle(bundle);
  const fileChange = session.events.find((e) => e.type === "tuning_change" && e.by === "file");
  const switched = session.events.find((e) => e.type === "variant_switch");
  return {
    [`${kind} person: each attempt says why it started and with which values`]: attemptProblems(session, ["first", "auto"]),
    [`${kind} person: a changed file and a variant switch are recorded`]: [
      !(fileChange?.changed.moveSpeed?.from === resolveVariantValues(original, "A").moveSpeed && fileChange.changed.moveSpeed.to === 750) && `the edit is recorded as ${JSON.stringify(fileChange)}`,
      !(switched?.variant === "C" && switched.by === "game") && `the switch is recorded as ${JSON.stringify(switched)}`,
    ].filter(Boolean),
    [`${kind} person: Studio keeps the state of each failure and win, and says why there is no picture`]: momentProblems(dir, session, ["fail", "win"], { picture: false }),
    [`${kind} person: the game moves the way the file says`]: first ? roundProblems(first, resolveVariantValues(original, "A"), hasArm) : ["nothing was measured"],
    [`${kind} person: an edit works while the game runs`]: second ? roundProblems(second, resolveVariantValues(edited, "A"), hasArm) : ["nothing was measured"],
    [`${kind} person: another variant works`]: [
      ...(third ? roundProblems(third, resolveVariantValues(edited, "C"), hasArm) : ["nothing was measured"]),
      !(found.variants?.[0].C === 1 && found.variants[0].missing === 0) && "a variant that is not in the file was accepted",
    ].filter(Boolean),
    [`${kind} person: falling out of the level is a failed attempt, and the player comes back`]: [
      !found.after_fall?.[0].has_new_character && "there is no new character",
      !(count("attempt_start") === 2 && count("attempt_fail") === 1 && count("retry_start") === 1) && `wrong attempts: ${types.join(", ")}`,
      // The test player moves the character without keys, so no attempt counts as played.
      !(analysis.attempts_started === 2 && analysis.total_fails === 1 && analysis.total_wins === 1) && `Ludic counts the attempts differently: ${JSON.stringify({ started: analysis.attempts_started, fails: analysis.total_fails, wins: analysis.total_wins })}`,
    ].filter(Boolean),
    [`${kind} person: play data`]: [
      bundle.schema_version !== "1.2.0" && `the version is ${bundle.schema_version}`,
      bundle.source !== "bot" && `play by a program counts as ${bundle.source}`,
      session.tester_confirmed_at !== null && "nobody confirmed this, yet it says so",
      session.build.engine !== `Unreal Engine ${version.full}` && `the engine is ${session.build.engine}`,
      !(session.build.live === true && session.build.stamp === null) && "the editor did not say that it runs the live project",
      !(session.tuning.at(-1).variant === "C" && session.tuning.at(-1).values.moveSpeed === original.variants.C.moveSpeed) && "the values it was played with are missing",
      !(win?.score === 5 && win.note === 'said "wow"\n' && win.type === "attempt_win") && `the win is saved as ${JSON.stringify(win)}`,
    ].filter(Boolean),
    [`${kind} person: Studio receives every event`]: [
      ...studioProblems(live, session),
      live.live_bundle.source !== "bot" && `Studio counts it as ${live.live_bundle.source}`,
    ].filter(Boolean),
  };
}

/** Loses, swaps and replaces the character, and changes levels. Studio starts after the game. */
async function checkAttempts({ dir, uproject }) {
  const early = createStudioServer({ projectDir: dir, port: 0 });
  const { url } = await early.start();
  await early.stop();
  const studio = createStudioServer({ projectDir: dir, port: Number(new URL(url).port) });
  let levels = 0, started, lines, live;
  const onLine = (line) => {
    if (/LogLoad: LoadMap/.test(line) && ++levels === 2) started = studio.start();
  };
  try {
    lines = await run(editorOf(engine), [uproject, "-game", ...QUIET_RUN, "-LudicTest=attempts", `-LudicStudio=${url}`], "Losing and changing the character", { onLine });
    await started;
    live = await (await fetch(`${url}/api/telemetry`)).json();
  } finally {
    await started;
    await studio.stop();
  }

  const [session] = playtestIn(lines).sessions;
  const name = (e) => (e.type === "test" ? `[${e.step}]` : e.type === "attempt_fail" ? `fail:${e.cause}` : e.type.replace("attempt_", "").replace("retry_start", "retry"));
  const events = session.events.filter((e) => !["session_start", "burst"].includes(e.type));
  const about = (pattern) => events.filter((e) => pattern.test(e.type)).map(name).join(" ");
  const want =
    "start [key] [removed] fail:character_lost retry start [car_appears] [leaves_body] [takes_car] [returns] " +
    "[dies] [new_one] fail:character_lost retry start [body_goes] [transforms] [watches] [plays_again] fail:character_lost retry start " +
    "[level] [seamless_level] [leaves_body] [level] [wins] win [level] retry start " +
    "[spikes] fail:spikes [leaves_body] [new_one] retry start [spikes] fail:spikes [leaves_body] [returns] [same_one] retry start [starts_over] start [cutscene] [returns] [wins] win";
  const got = about(/^(test|attempt_.*|retry_start)$/);

  // When something happened, against when the test player did it.
  const step = (wanted, n = 0) => events.filter((e) => e.step === wanted)[n]?.t_ms;
  const of = (type) => events.filter((e) => e.type === type);
  const fails = of("attempt_fail"), retries = of("retry_start").map((e) => e.retry_delay_ms), idle = of("hesitation");
  const close = (what, value, expected, off = 150) => Math.abs(value - expected) <= off ? [] : [`${what} is ${value}, not about ${expected}`];
  return {
    "attempts: only a lost character is a failure": got === want ? [] : [`got ${got}, not ${want}`],
    // Ludic brings back a removed character, the test makes the others as a game would, and says twice that the player chose it.
    "attempts: each attempt says why it started": attemptProblems(session, ["first", "auto", "unknown", "player", "unknown", "unknown", "unknown", "player"]),
    "attempts: a failure and a retry have the right times": [
      ...close("the first failure", fails[0]?.t_ms, step("removed")),
      ...close("the failure with a body left behind", fails[1]?.t_ms, step("dies")),
      ...close("the failure of a player who watches", fails[2]?.t_ms, step("watches")),
      ...close("the first retry", retries[0], 1000),
      ...close("the second retry", retries[1], step("new_one") - step("dies")),
      ...close("the third retry", retries[2], step("plays_again") - step("watches")),
      ...close("the retry after a win", retries[3], of("attempt_start")[4]?.t_ms - step("wins")),
      ...close("the retry after a reported failure", retries[4], step("new_one", 1) - step("spikes")),
      ...close("the retry with the same character", retries[5], step("same_one") - step("spikes", 1)),
    ],
    "attempts: only a wait while playing is a hesitation": [
      idle.length !== 1 && `${idle.length} hesitations, not 1`,
      ...idle.slice(0, 1).flatMap((e) => [...close("the wait", e.idle_ms, 3000), ...close("its time", e.t_ms, of("attempt_start")[0]?.t_ms + 3000)]),
      !of("first_action").length && "the first key press is missing",
    ].filter(Boolean),
    "attempts: Studio gets the whole session, even when it starts later": studioProblems(live, session),
  };
}

/** Studio closes while somebody plays, and opens again. The new one has to learn what is being played. */
async function checkStudio({ uproject }, { atOnce = false } = {}) {
  // Studio keeps play data on disk, and shows only the most trusted kind, so this run gets a folder of its own.
  const dir = fs.mkdtempSync(path.join(work, "studio-"));
  const open = async (port) => {
    const studio = createStudioServer({ projectDir: dir, port });
    return { studio, url: (await studio.start()).url };
  };
  const bundle = async () => (await (await fetch(`${first.url}/api/telemetry`)).json()).live_bundle;
  const first = await open(0);
  let before, second;
  const onLine = (line) => {
    if (line.includes("LUDIC_TEST close_studio")) before = bundle().then(async (b) => { await first.studio.stop(); return b; });
    // Opened at once, Studio is back before the game has anything to send. The game can't notice that by itself.
    if (line.includes(atOnce ? "LUDIC_TEST close_studio" : "LUDIC_TEST open_studio")) second = before.then(() => open(Number(new URL(first.url).port)));
  };
  let lines, after;
  try {
    lines = await run(editorOf(engine), [uproject, "-game", ...QUIET_RUN, "-LudicTest=studio", `-LudicStudio=${first.url}`], "Closing Studio during a game", { onLine });
    await second;
    after = await bundle();
  } finally {
    await (second ? (await second).studio : first.studio).stop();
  }
  const [session] = playtestIn(lines).sessions;
  const got = (await before).sessions.find((s) => s.session_id === session.session_id)?.events.length ?? 0;
  const tuning = after.sessions.find((s) => s.session_id === session.session_id)?.tuning.map((t) => t.variant).join(" ");
  // A new Studio has nothing, so the game sends it the whole session again, from the start.
  if (atOnce) return { "Studio: after a quick restart, it gets the whole session again": studioProblems({ live_bundle: after }, session) };
  return {
    "Studio: after it closes and opens again, it gets the whole session in order": [
      !(got > 0 && got < session.events.length) && `the first Studio had ${got} of ${session.events.length} events, so this proves nothing`,
      ...studioProblems({ live_bundle: after }, session),
      !tuning?.endsWith("C A") && `the new Studio knows the variants "${tuning}", not all up to "C A"`,
    ].filter(Boolean),
  };
}

/** Good and bad values, and three games in one program. */
async function checkValues({ dir, uproject }) {
  const tuningFile = path.join(dir, "Content", "Ludic", "ludic.tuning.json");
  const original = fs.readFileSync(tuningFile, "utf8");
  const inSmallLetters = original.replaceAll('"A"', '"a"');

  // Every file must get the same verdict from Unreal and from Ludic.
  const tiny = (change = () => {}) => {
    const config = { schema_version: "1.0.0", game: "G", active_variant: "A", params: { s: { label: "L", group: "G", min: 1, max: 10, step: 1, default: 5 } }, variants: { A: { s: 6 } } };
    change(config);
    return JSON.stringify(config);
  };
  const files = {
    good: tiny(),
    good_default_with_capital: tiny((c) => (c.variants.Default = {})),
    bad_default_above: tiny((c) => (c.params.s.default = 11)),
    bad_default_below: tiny((c) => (c.params.s.default = 0)),
    bad_variant_above: tiny((c) => (c.variants.A.s = 11)),
    bad_variant_below: tiny((c) => (c.variants.A.s = 0)),
    bad_step_zero: tiny((c) => (c.params.s.step = 0)),
    bad_step_negative: tiny((c) => (c.params.s.step = -1)),
    bad_default_nan: tiny().replace('"default":5', '"default":NaN'),
    bad_variant_nan: tiny().replace('"s":6', '"s":NaN'),
    bad_max_endless: tiny().replace('"max":10', '"max":1e999'),
    bad_active_capital: tiny((c) => (c.active_variant = "a")),
    bad_param_capital: tiny((c) => (c.variants.A = { S: 6 })),
    bad_cut_off: tiny().slice(0, 60),
  };
  const folder = path.join(work, "files");
  fs.mkdirSync(folder, { recursive: true });
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(folder, `${name}.json`), text);
  const ludicAccepts = (text) => {
    try { return validateTuningConfig(JSON.parse(text)).valid; } catch { return false; }
  };

  const onLine = (line) => {
    if (line.includes("LUDIC_TEST write_broken")) replaceFile(tuningFile, original.replace(/"default": 500/, '"default": NaN'));
    if (line.includes("LUDIC_TEST write_small_letters")) replaceFile(tuningFile, inSmallLetters);
  };
  const studio = createStudioServer({ projectDir: dir, port: 0 });
  const { url } = await studio.start();
  let lines, live;
  try {
    lines = await run(editorOf(engine), [uproject, "-game", ...QUIET_RUN, "-LudicTest=values", `-LudicFiles=${folder}`, `-LudicStudio=${url}`], "Reading good and bad values", { onLine });
    live = await (await fetch(`${url}/api/telemetry`)).json();
  } finally {
    await studio.stop();
    replaceFile(tuningFile, original);
  }

  const found = reportsIn(lines);
  const same = (what, value, wanted) => (JSON.stringify(value) === JSON.stringify(wanted) ? [] : [`${what}: ${JSON.stringify(value)}, not ${JSON.stringify(wanted)}`]);
  const verdicts = Object.fromEntries((found.file || []).map((f) => [f.name, f.accepted === 1]));
  const sessions = playtestsIn(lines).map((p) => p.sessions[0]);
  const player = (who) => sessions.filter((s) => s.events.some((e) => e.type === "player" && e.who === who));
  const main = sessions.find((s) => s.events.some((e) => e.type === "pickup"));
  const pickup = main?.events.find((e) => e.type === "pickup");
  const byGame = main?.events.find((e) => e.type === "tuning_change" && e.by === "game");
  const startSpeed = resolveVariantValues(JSON.parse(original), JSON.parse(original).active_variant).moveSpeed;
  return {
    "values: changes by the game are one event, from the value before the first to the value after the last": same("the change", byGame?.changed, { moveSpeed: { from: startSpeed, to: 777 }, MOVESPEED: { from: null, to: 5 } }),
    "values: a value set by the game stays inside its limits": same("values", found.set?.[0], { moveSpeed: ["1500", "100", "100", "100", "777"], after_other_name: "777", has_mine: 0 }),
    "values: Unreal and Ludic accept the same files": Object.entries(files).flatMap(([name, text]) => [
      ...same(`Unreal accepts ${name}`, verdicts[name], name.startsWith("good")),
      ...same(`Ludic accepts ${name}`, ludicAccepts(text), name.startsWith("good")),
    ]),
    "values: a broken file changes nothing": [
      ...same("after it", found.after_broken?.[0], { variant: "a", moveSpeed: "777" }),
      !lines.some((l) => l.includes("Ignored ludic.tuning.json")) && "the game did not say that it ignored the file",
    ].filter(Boolean),
    "values: names that differ in capitals are different": same("after the edit", found.after_small_letters?.[0], { variant: "a", moveSpeed: "500" }),
    "values: odd event data keeps the file readable": same("the event", pickup && [pickup.id, pickup.count, pickup.Type], ["9".repeat(400), 3, "coin"]),
    "values: games in one program keep their own sessions": [
      ...same("files of player one and two", [player("one").length, player("two").length], [1, 1]),
      ...same("different session names", new Set(sessions.map((s) => s.session_id)).size, 3),
      ...sessions.flatMap((s) => studioProblems(live, s)),
    ],
  };
}

/** A menu that opens while the question is on screen gets the keys afterwards. */
async function checkMenu({ uproject }) {
  const shown = ["-game", "-windowed", "-ResX=640", "-ResY=360", "-nosplash", "-nosound", "-nopause", "-stdout", "-FullStdOutLogOutput", "-notraceserver", NO_UPLOADS];
  const tuningFile = path.join(path.dirname(uproject), "Content", "Ludic", "ludic.tuning.json");
  const before = fs.readFileSync(tuningFile, "utf8");
  const onLine = (line) => {
    if (!line.includes("LUDIC_TEST edit")) return;
    const config = JSON.parse(before);
    config.variants.B.moveSpeed = 333;
    replaceFile(tuningFile, JSON.stringify(config));
  };
  const playerFile = path.join(path.dirname(uproject), "Saved", "Ludic", "player.json");
  const lines = await run(editorOf(engine), [uproject, ...shown, "-LudicTest=menu"], "Opening a menu during the question", { onLine }).finally(() => replaceFile(tuningFile, before));
  const types = playtestIn(lines).sessions[0].events.map((e) => e.type);
  const lastAnswer = types.lastIndexOf("tester_prompt_closed");
  const found = reportsIn(lines);
  const { source, sessions: [session] } = playtestIn(lines);
  const is = (step, want) => Object.entries(want).filter(([k, v]) => found[step]?.[0][k] !== v).map(([k, v]) => `${step}: ${k} is ${found[step]?.[0][k]}, not ${v}`);
  return {
    "menu: the keys go where the game last asked for": [
      ...is("menu_opened", { asking: 1, source: "unverified", input_off: 1, menu_has_keys: 0 }),
      ...is("menu_back", { asking: 0, source: "human", input_off: 1, capture: 0, menu_has_keys: 1, clicks: 0 }),
      ...is("menu_used", { asking: 0, input_off: 1, clicks: 1 }),
      ...is("answered", { asking: 0, input_off: 0, capture: 1 }),
    ],
    "question: what happens behind it is nobody's play": [
      types.slice(0, types.indexOf("tester_prompt_closed")).some((t) => /attempt|retry|hesitation/.test(t)) && `before the first answer: ${types.join(", ")}`,
      types.includes("attempt_fail") && "a character that was lost behind the question counts as a failure",
      !(types[lastAnswer + 1] === "attempt_start" || types.slice(lastAnswer).includes("attempt_start")) && "no attempt starts after the answer",
      types.slice(lastAnswer).includes("retry_start") && "the first attempt after the answer counts as a retry",
    ].filter(Boolean),
    "keys: 2 and 1 switch variants, an edit keeps the one in use, and a held key is play": [
      ...Object.entries({ key_two: "B 333", key_one: "A" }).filter(([step, want]) => !`${found[step]?.[0].variant} ${found[step]?.[0].moveSpeed}`.startsWith(want)).map(([step, want]) => `${step}: ${JSON.stringify(found[step])}, not ${want}`),
      types.slice(lastAnswer).includes("hesitation") && "holding a key for 4 seconds counts as hesitation",
    ].filter(Boolean),
    "menu: an answer is kept, and nobody is asked twice": [
      ...is("answered", { source: "human" }),
      !(source === "human" && CODE.test(session.tester)) && `saved as ${source} by "${session.tester}"`,
      types.filter((t) => t === "tester_prompt_closed").length !== 1 && `the question closed ${types.filter((t) => t === "tester_prompt_closed").length} times`,
    ].filter(Boolean),
    "question: it says what is recorded under which code, asks for no name, and keeps the code on this computer": [
      ...[found.first_question?.[0]].flatMap((q, i) => {
        const code = codeIn(q?.texts);
        return [
          !code && `question ${i + 1} names no code: ${JSON.stringify(q?.texts)}`,
          code && !q.texts.includes(consentNote(code)) && `question ${i + 1} does not say the note in full`,
          !["I am a person, and that is fine", "Do not record my play"].every((t) => q?.texts.includes(t)) && `question ${i + 1} has the answers ${JSON.stringify(q?.texts)}`,
          q?.text_boxes !== 0 && `question ${i + 1} has a field to type in`,
        ];
      }),
      session.tester !== codeIn(found.first_question?.[0].texts) && `the session is saved for ${session.tester}, not for the code in the question`,
      found.tester?.[0].id !== session.tester && `GetTesterId says ${found.tester?.[0].id}`,
      JSON.parse(fs.readFileSync(playerFile, "utf8")).id !== session.tester && "the code on this computer is another",
      JSON.stringify(session.events.filter((e) => e.type === "visit"), ["visit", "days_since_last", "prompted"]) !== JSON.stringify([{ visit: 1, days_since_last: null, prompted: null }]) && `the visits are ${JSON.stringify(session.events.filter((e) => e.type === "visit"))}`,
    ].filter(Boolean),
  };
}

/** A player who played here on an earlier day comes back, says why, waits and wins. Studio keeps pictures of both moments. */
async function checkReturning({ dir, uproject }) {
  const playerFile = path.join(dir, "Saved", "Ludic", "player.json");
  fs.mkdirSync(path.dirname(playerFile), { recursive: true });
  fs.writeFileSync(playerFile, JSON.stringify({ id: "P-TEST22", days: ["2026-01-01"] }));
  const studio = createStudioServer({ projectDir: dir, port: 0 });
  const { url } = await studio.start();
  const shown = ["-game", "-windowed", "-ResX=960", "-ResY=540", "-nosplash", "-nosound", "-nopause", "-stdout", "-FullStdOutLogOutput", "-notraceserver", NO_UPLOADS];
  let lines;
  try {
    lines = await run(editorOf(engine), [uproject, ...shown, "-LudicTest=returning", `-LudicStudio=${url}`], "A player comes back on another day");
  } finally {
    await studio.stop();
  }
  const found = reportsIn(lines);
  const [session] = playtestIn(lines).sessions;
  const visit = session.events.find((e) => e.type === "visit");
  const today = dayOf(new Date());
  const days = Math.round((Date.parse(today) - Date.parse("2026-01-01")) / 86_400_000);
  const known = found.known_player?.[0].texts ?? [];
  return {
    "question: a player who comes back is asked why, and keeps the code": [
      !known.includes(consentNote("P-TEST22")) && `the note does not name the known code: ${JSON.stringify(known)}`,
      !["This game was played here before, by P-TEST22.", "That was me", "I am someone else", "Do not record my play"].every((t) => known.includes(t)) && `the known player sees ${JSON.stringify(known)}`,
      !known.some((t) => /Ludic Studio/.test(t)) && "the question does not say whether play data reaches Studio",
      !["Why did you play again today?", "I wanted to", "Somebody asked or reminded me", "No answer"].every((t) => found.why_again?.[0].texts.includes(t)) && `the second page is ${JSON.stringify(found.why_again?.[0].texts)}`,
      session.tester !== "P-TEST22" && `the session is saved for ${session.tester}`,
      JSON.stringify([visit?.visit, visit?.days_since_last, visit?.prompted]) !== JSON.stringify([2, days, "own"]) && `the visit is ${JSON.stringify(visit)}`,
      JSON.stringify(JSON.parse(fs.readFileSync(playerFile, "utf8")).days) !== JSON.stringify(["2026-01-01", today]) && `the days kept are ${fs.readFileSync(playerFile, "utf8")}`,
    ].filter(Boolean),
    "moments: a hesitation and a win are saved with a picture of that moment and its state": momentProblems(dir, session, ["hesitation", "win"], { picture: true }),
  };
}

/** A drive step that waits for the end of an attempt, and an attempt that a program started. Without graphics, Studio gets states without pictures. */
async function checkDrive({ dir, uproject }) {
  const file = path.join(work, "end.drive.json");
  fs.writeFileSync(file, JSON.stringify({ schema_version: "1.0.0", seed: 3, steps: [{ frames: 30, inputs: {} }, { until: "end", max_frames: 120, inputs: { boom: 1 } }, { frames: 30, inputs: { oops: 1 } }, { frames: 5, inputs: {} }] }));
  const studio = createStudioServer({ projectDir: dir, port: 0 });
  const { url } = await studio.start();
  let lines;
  try {
    lines = await run(editorOf(engine), [uproject, "-game", ...QUIET_RUN, "-LudicTest=drive", `-LudicTestDrive=${file}`, `-LudicStudio=${url}`], "Driving until the end of an attempt");
  } finally {
    await studio.stop();
  }
  const result = JSON.parse(fs.readFileSync(`${file}.result.json`, "utf8"));
  const [session] = playtestIn(lines).sessions;
  return {
    'drive: "until": "end" stops at the failure and names it': [
      !(result.steps[1]?.ended_by === "fail" && result.steps[1].reached === true) && `the result is ${JSON.stringify(result.steps)}`,
    ].filter(Boolean),
    "drive: an error in a step comes back in that step's result": [
      !(result.steps.length === 3 && result.steps[2].ended_by === "error" && result.steps[2].reached === false) && `the steps are ${JSON.stringify(result.steps.map(({ state, ...s }) => s))}`,
      !/broke on purpose/.test(result.steps[2]?.error?.message ?? "") && `the step's error is ${JSON.stringify(result.steps[2]?.error)}`,
      result.steps[2]?.frames > 2 && `the step went on for ${result.steps[2].frames} frames after the error`,
      result.passed !== false && "the run passed",
      reportsIn(lines).drive_done?.[0].reached !== 0 && "OnDriveDone said that every step was reached",
    ].filter(Boolean),
    "drive: an attempt that a program started says so": attemptProblems(session, ["first", "program"]),
    "moments: without graphics, Studio keeps the state and why there is no picture": momentProblems(dir, session, ["fail"], { picture: false }),
  };
}

/**
 * Answers as Studio does, and keeps every message. It can refuse the first picture and the first request to delete a session,
 * which this repository's own Studio never does.
 */
async function stubStudio({ refuseFirstPicture = false, refuseFirstForget = false } = {}) {
  const posts = [];
  const have = new Map();
  let pictureRefused = !refuseFirstPicture;
  let forgetRefused = !refuseFirstForget;
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const reply = (code, json) => res.writeHead(code, { "Content-Type": "application/json" }).end(JSON.stringify(json));
      if (req.method !== "POST") return reply(200, { ok: true });
      const msg = JSON.parse(body);
      posts.push(msg);
      if (msg.forget === true) {
        if (!forgetRefused) return (forgetRefused = true), reply(503, { error: "busy" });
        return reply(200, { ok: true, forgotten: true });
      }
      const got = have.get(msg.session_id) ?? 0;
      if (msg.from > got) return reply(200, { ok: true, have: got, link: true, snapshot_saved: false });
      have.set(msg.session_id, Math.max(got, msg.from + (msg.events?.length ?? 0)));
      const saved = !msg.snapshot ? {} : pictureRefused ? { snapshot_saved: true } : ((pictureRefused = true), { snapshot_saved: false });
      reply(200, { ok: true, have: have.get(msg.session_id), link: true, ...saved });
    });
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return { url: `http://127.0.0.1:${server.address().port}`, posts, close: () => new Promise((done) => server.close(done)) };
}

/** "Do not record my play": nothing of the run stays, here or in Studio, and nobody asks again. */
async function checkRefuse({ dir, uproject }) {
  const shown = ["-game", "-windowed", "-ResX=640", "-ResY=360", "-nosplash", "-nosound", "-nopause", "-stdout", "-FullStdOutLogOutput", "-notraceserver", NO_UPLOADS];
  const studio = await stubStudio({ refuseFirstForget: true });
  let lines;
  try {
    lines = await run(editorOf(engine), [uproject, ...shown, "-LudicTest=refuse", `-LudicStudio=${studio.url}`], "Choosing not to be recorded");
  } finally {
    await studio.close();
  }
  const found = reportsIn(lines);
  const step = (name) => found[name]?.[0] ?? {};
  const forgets = studio.posts.filter((p) => p.forget === true);
  const session = studio.posts.find((p) => p.events)?.session_id;
  const afterForget = studio.posts.slice(studio.posts.indexOf(forgets[0]) + 1).filter((p) => !p.forget);
  return {
    'question: "Do not record my play" deletes what was recorded and asks nothing more': [
      !found.question?.[0].texts.includes("Do not record my play") && `the question has ${JSON.stringify(found.question?.[0].texts)}`,
      found.question?.[0].texts.includes("Not now") && 'the question still has "Not now"',
      // In the editor the maker usually plays, so play data leaves at once.
      !session && "nothing was sent before the answer, though this is the editor",
      !(step("saved_before").file_exists === 1) && `the playtest file before the answer: ${JSON.stringify(step("saved_before"))}`,
      step("refused").file_exists !== 0 && "the playtest file of this run is still there",
      !(step("refused").asking === 0 && step("refused").input_off === 0) && `after the answer: ${JSON.stringify(step("refused"))}`,
      !/not recorded/.test(step("refused").status ?? "") && `the status says ${step("refused").status}`,
      step("asked_again").asking !== 0 && "the question opens again",
      step("asked_again").file !== "" && `a playtest can still be saved: ${step("asked_again").file}`,
      lines.some((l) => /Saved this playtest in/.test(l)) && "a playtest was saved at the end",
      !(forgets.length === 2 && forgets.every((f) => f.session_id === session)) && `Studio was asked to delete ${JSON.stringify(forgets)}, not twice the session ${session}`,
      afterForget.length && `${afterForget.length} messages came after the request to delete`,
      studio.posts.some((p) => p.events?.some((e) => e.type === "after_refusal")) && "an event after the answer was sent",
    ].filter(Boolean),
  };
}

/** Only a new press is play: not a key held since before, not its repeats, not Ludic's own keys. */
async function checkHeld({ uproject }) {
  const shown = ["-game", "-windowed", "-ResX=640", "-ResY=360", "-nosplash", "-nosound", "-nopause", "-stdout", "-FullStdOutLogOutput", "-notraceserver", NO_UPLOADS];
  const lines = await run(editorOf(engine), [uproject, ...shown, "-LudicTest=held"], "Holding a direction through a fall");
  const [session] = playtestIn(lines).sessions;
  const types = session.events.map((e) => e.type);
  const attempts = [];
  for (const t of types) {
    if (t === "attempt_start") attempts.push(0);
    else if (t === "first_action" && attempts.length) attempts[attempts.length - 1] += 1;
  }
  const said = (name) => JSON.stringify(reportsIn(lines)[name]?.[0]);
  return {
    "question: Space and Enter choose nothing, Tab then Space answers": [
      said("jumped") !== JSON.stringify({ asking: 1, source: "unverified" }) && `after Space and Enter: ${said("jumped")}`,
      said("tab_space") !== JSON.stringify({ asking: 0, source: "human" }) && `after Tab and Space: ${said("tab_space")}`,
    ].filter(Boolean),
    "attempts: only a new press counts as acting": [
      reportsIn(lines).back?.[0].has_character !== 1 && "the character did not come back",
      attempts.length !== 2 && `${attempts.length} attempts started: ${types.join(", ")}`,
      JSON.stringify(attempts) !== "[1,0]" && `first actions per attempt: ${JSON.stringify(attempts)}`,
      !types.includes("variant_switch") && "Ludic's keys did nothing",
    ].filter(Boolean),
  };
}

/** Eight moments at once: the oldest pictures give way, every state arrives, and a picture Studio did not save is sent again. */
async function checkBurst({ uproject }) {
  const shown = ["-game", "-windowed", "-ResX=640", "-ResY=360", "-nosplash", "-nosound", "-nopause", "-stdout", "-FullStdOutLogOutput", "-notraceserver", NO_UPLOADS];
  const studio = await stubStudio({ refuseFirstPicture: true });
  try {
    await run(editorOf(engine), [uproject, ...shown, "-LudicTest=burst", `-LudicStudio=${studio.url}`], "Many moments at once");
  } finally {
    await studio.close();
  }
  const snaps = studio.posts.filter((p) => p.snapshot).map((p) => p.snapshot);
  const hesitations = snaps.filter((s) => s.label === "hesitation");
  const burst = snaps.filter((s) => s.label !== "hesitation");
  return {
    "moments: when too many wait, only pictures are left out, and a picture stays until Studio saved it": [
      // The first picture is of the hesitation before the burst. Studio refuses to save it once.
      !(hesitations.length === 2 && JSON.stringify(hesitations[0]) === JSON.stringify(hesitations[1]) && hesitations[0].screenshot_data_url) && `the picture that Studio did not save was sent ${hesitations.length} times`,
      burst.length !== 8 && `${burst.length} moments of the burst were sent, not 8`,
      burst.filter((s) => s.screenshot_data_url?.startsWith("data:image/jpeg;base64,")).length !== 5 && `${burst.filter((s) => s.screenshot_data_url).length} pictures, not 5`,
      burst.filter((s) => s.no_picture === "Too many moments at once.").length !== 3 && `the others say ${JSON.stringify(burst.map((s) => s.no_picture ?? "picture"))}`,
      burst.some((s) => typeof s.state?.frame !== "number") && "a moment lost its state",
    ].filter(Boolean),
  };
}

/** Studio answers with errors at first, then runs. Nothing may be lost, and the game says what goes on. */
async function checkNoLoss({ uproject }) {
  const dir = fs.mkdtempSync(path.join(work, "studio-"));
  const broken = http.createServer((req, res) => {
    req.resume();
    res.writeHead(503, { "Content-Type": "text/plain" }).end("busy");
  });
  await new Promise((done) => broken.listen(0, "127.0.0.1", done));
  const port = broken.address().port;
  const url = `http://127.0.0.1:${port}`;
  let studio, started;
  const onLine = (line) => {
    if (line.includes("LUDIC_TEST open_studio")) {
      started = new Promise((done) => broken.close(done)).then(async () => {
        studio = createStudioServer({ projectDir: dir, port });
        await studio.start();
      });
    }
  };
  let lines, live;
  try {
    lines = await run(editorOf(engine), [uproject, "-game", ...QUIET_RUN, "-LudicTest=studio", `-LudicStudio=${url}`], "Studio answers with errors at first", { onLine });
    await started;
    live = await (await fetch(`${url}/api/telemetry`)).json();
  } finally {
    await started;
    broken.close();
    await studio?.stop();
  }
  const [session] = playtestIn(lines).sessions;
  const said = lines.filter((l) => /LogLudic: .*Ludic Studio/.test(l)).join("\n");
  return {
    "Studio: what it refused at first arrives later, all of it, in order": studioProblems(live, session),
    "Studio: the game says whether play data arrives": [
      !/Not connected to Ludic Studio: Ludic Studio answered with error 503\./.test(said) && `the game never said that Studio failed: ${said}`,
      !/Connected to Ludic Studio\. Play data is saved there\./.test(said) && `the game never said that Studio has the data: ${said}`,
    ].filter(Boolean),
  };
}

/** Studio never runs, and the game is not set to save a playtest. It is saved anyway, because nothing reached Studio. */
async function checkAlone({ uproject }) {
  const free = http.createServer();
  await new Promise((done) => free.listen(0, "127.0.0.1", done));
  const url = `http://127.0.0.1:${free.address().port}`;
  await new Promise((done) => free.close(done));
  const noFile = "-ini:Game:[/Script/LudicBridge.LudicBridgeSubsystem]:bSavePlaytestAtEnd=False";
  const lines = await run(editorOf(engine), [uproject, "-game", ...QUIET_RUN, noFile, "-LudicTest=alone", `-LudicStudio=${url}`], "Playing while Studio never runs");
  const saved = lines.some((l) => /Saved this playtest in/.test(l)) ? playtestIn(lines).sessions[0] : null;
  return {
    "Studio: play data that never reached it is saved in a file": [
      reportsIn(lines).alone?.[0].save_at_end !== 0 && `the game was set to save a playtest anyway: ${JSON.stringify(reportsIn(lines).alone)}`,
      !saved?.events.some((e) => e.type === "alone") && "no playtest was saved",
    ].filter(Boolean),
  };
}

/** Packages a starter, then answers the question to the tester in its window. */
async function checkPackaged({ dir, uproject }) {
  const git = (...args) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], { cwd: dir, stdio: "pipe" });
  git("init", "-q");
  git("add", "Source", "Config", ".gitignore", path.basename(uproject), "Content/Ludic");
  git("commit", "-qm", "Start");
  const stamp = JSON.parse(fs.readFileSync(writeStamp(dir).file, "utf8"));
  const out = path.join(work, "packaged");
  const uat = path.join(scripts, isWindows ? "RunUAT.bat" : "RunUAT.sh");
  await run(uat, ["BuildCookRun", `-project=${uproject}`, `-platform=${PLATFORM}`, "-clientconfig=Development", "-build", "-cook", "-stage", "-pak", "-package", "-archive", `-archivedirectory=${out}`, "-nop4", "-utf8output", "-unattended", "-WaitForUATMutex", `-additionalcookeroptions=${NO_UPLOADS}`], "Packaging the third-person starter", { minutes: 60 });
  const name = path.basename(uproject, ".uproject");
  const home = path.join(out, fs.readdirSync(out)[0]);
  const program = { darwin: path.join(home, `${name}.app`, "Contents", "MacOS", name), win32: path.join(home, `${name}.exe`), linux: path.join(home, `${name}.sh`) }[process.platform];
  const shown = ["-stdout", "-FullStdOutLogOutput", "-nosound", NO_UPLOADS];
  // A tester's computer: nothing leaves the game before the answer.
  const studio = await stubStudio();
  let postsBeforeAnswer = null;
  const onLine = (line) => { if (line.includes("LUDIC_TEST typed")) postsBeforeAnswer = studio.posts.length; };
  let asked, refused;
  const refusing = await stubStudio();
  try {
    asked = await run(program, [...shown, "-windowed", "-ResX=960", "-ResY=540", "-LudicTest=prompt", "-LudicShot=ludic-prompt.png", `-LudicStudio=${studio.url}`], "Playing the packaged game in a window", { minutes: 5, onLine });
    refused = await run(program, [...shown, "-windowed", "-ResX=640", "-ResY=360", "-LudicTest=refuse", `-LudicStudio=${refusing.url}`], "Choosing not to be recorded in the packaged game", { minutes: 5 });
  } finally {
    await studio.close();
    await refusing.close();
  }
  const refusedSteps = reportsIn(refused);
  const quiet = await run(program, [...shown, "-unattended", "-nullrhi", "-LudicTest=prompt"], "Playing the packaged game without a window", { minutes: 5 });

  const steps = Object.fromEntries(Object.entries(reportsIn(asked)).map(([key, [value]]) => [key, value]));
  const person = playtestIn(asked);
  const program2 = playtestIn(quiet);
  const [session] = person.sessions;
  const types = session.events.map((e) => e.type);
  const is = (step, want) => Object.entries(want).filter(([k, v]) => steps[step]?.[k] !== v).map(([k, v]) => `${step}: ${k} is ${steps[step]?.[k]}, not ${v}`);
  return {
    "packaged game: the question comes first and keeps the game still": [
      ...is("open", { asking: 1, source: "unverified", input_off: 1 }),
      !(codeIn(steps.question?.texts) && steps.question.text_boxes === 0) && `the question is ${JSON.stringify(steps.question)}`,
      ...is("enter_and_space", { asking: 1, source: "unverified" }),
      ...is("typed", { asking: 1, variant: "A", x: steps.open?.x, y: steps.open?.y, yaw: steps.open?.yaw, pitch: steps.open?.pitch }),
    ].filter(Boolean),
    "packaged game: an answer makes it human and gives the keys back": [
      ...is("answered", { asking: 0, source: "human", input_off: 0 }),
      ...is("played", { variant: "B" }),
      steps.played?.x === steps.answered?.x && steps.played?.y === steps.answered?.y && "the character does not walk",
      !(person.source === "human" && session.tester === codeIn(steps.question?.texts) && session.tester_confirmed_at) && `saved as ${person.source} by "${session.tester}"`,
      !(types.includes("tester_confirmed") && types.includes("tester_prompt_closed") && types.includes("first_action")) && `wrong events: ${types.join(", ")}`,
    ].filter(Boolean),
    "packaged game: nothing leaves the game before the tester answers": [
      postsBeforeAnswer !== 0 && `Studio got ${postsBeforeAnswer} messages before the answer`,
      !studio.posts.some((p) => p.events?.some((e) => e.type === "session_start") && p.tester === session.tester) && "Studio did not get the session after the answer",
      refusedSteps.saved_before?.[0].file !== "" && `a playtest was saved before the answer: ${refusedSteps.saved_before?.[0].file}`,
      !/before your answer/.test(refusedSteps.saved_before?.[0].status ?? "") && `the status before the answer says ${refusedSteps.saved_before?.[0].status}`,
      refusing.posts.length && `Studio got ${refusing.posts.length} messages from a tester who said no`,
      refused.some((l) => /Saved this playtest in/.test(l)) && "a playtest was saved for a tester who said no",
      refusedSteps.asked_again?.[0].asking !== 0 && "the question opened again after the tester said no",
    ].filter(Boolean),
    "packaged game: play data names the version": [
      session.build.live !== false && "it says that it runs the live project",
      JSON.stringify(session.build.stamp) !== JSON.stringify(stamp) && `the stamp is ${JSON.stringify(session.build.stamp)}`,
      !stamp.commit && "the stamp has no commit, so this test proves nothing",
    ].filter(Boolean),
    "packaged game: without a window it is a bot and asks nobody": program2.source === "bot" && !program2.sessions[0].events.some((e) => e.type.startsWith("tester_")) ? [] : [`saved as ${program2.source}`],
  };
}

/** Builds the starter as a user would: without this test's own plugin. */
async function checkBuilds({ dir, uproject }) {
  fs.rmSync(path.join(dir, "Plugins", "LudicBridgeTest"), { recursive: true, force: true });
  const name = path.basename(uproject, ".uproject");
  return checkBuiltGame(dir, {
    unreal: engine,
    playArgs: ["-unattended", "-nullrhi", "-nosound", NO_UPLOADS],
    message: "boom on purpose",
    breakGame: () => changeFile(path.join(dir, "Source", name, `${name}Character.cpp`), /SetupPlayerInputComponent\([^)]*\)\s*\{/, '$&\n\tensureMsgf(false, TEXT("boom on purpose"));'),
  });
}

let failed = false;
try {
  const isQuick = process.argv[2] === "quick";
  const third = await makeGame("third");
  const checks = { ...(await checkPlay("third", third)), ...(await checkAttempts(third)), ...(await checkStudio(third)), ...(await checkStudio(third, { atOnce: true })), ...(await checkValues(third)), ...(await checkMenu(third)),
    ...(await checkReturning(third)), ...(await checkDrive(third)), ...(await checkNoLoss(third)), ...(await checkAlone(third)),
    ...(await checkRefuse(third)), ...(await checkHeld(third)), ...(await checkBurst(third)) };
  if (!isQuick) Object.assign(checks, await checkPlay("first", await makeGame("first")), await checkPackaged(third), await checkBuilds(third));
  for (const [name, problems] of Object.entries(checks)) console.log(`${problems.length ? "FAIL" : "ok  "} ${name}${problems.length ? `: ${problems.join("; ")}` : ""}`);
  failed = Object.values(checks).some((p) => p.length);
  fs.mkdirSync(path.dirname(RESULT), { recursive: true });
  if (!isQuick) fs.writeFileSync(RESULT, JSON.stringify({ passed: !failed, engine: `Unreal Engine ${version.full}`, platform: `${process.platform}-${process.arch}`, tested_at: new Date().toISOString(), checks }, null, 2) + "\n");
  console.log(`${failed ? "FAILED" : "PASSED"} with Unreal Engine ${version.full}`);
} finally {
  if (process.env.LUDIC_KEEP) console.log(`Kept ${work}`);
  else fs.rmSync(work, { recursive: true, force: true, maxRetries: 5 });
}
process.exitCode = failed ? 1 : 0;
