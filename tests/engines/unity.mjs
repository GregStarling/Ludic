/**
 * Proves in a real Unity that a Blender model and a tuning value both arrive correctly, and that the starter can be driven and built.
 * Run with "npm run test:unity". Needs Unity 6, signed in, and Blender. Takes about ten minutes, and opens a game window for a moment.
 *
 * Unity also writes outside the test folder: its logs, caches and licence files under your user Library folder.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { exportModel, findBlender } from "../../src/blender.mjs";
import { scaffoldToy } from "../../src/scaffold.mjs";
import { analyzePlaytestBundle } from "../../src/telemetry.mjs";
import { loadTuningConfig, resolveVariantValues } from "../../src/tuning.mjs";
import { findUnity } from "../../src/unity.mjs";
import { findProgram } from "../../src/build-desktop.mjs";
import { changeFile, checkBuiltGame } from "./built-game.mjs";
import { startRestartingStudio } from "./restarting-studio.mjs";
import { createStudioServer } from "../../src/studio.mjs";
import { watchStudio } from "./watched-studio.mjs";
import net from "node:net";
import http from "node:http";
import { unityProblems, usualExportProblems } from "./unity/compare.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RESULT = path.join(HERE, "results", "unity.json");

/** The keys of a recording, the same as the web runtime's. */
const RECORDING_KEYS = ["schema_version", "kind", "game", "source", "seed", "variant", "values", "steps", "outcomes", "end_state", "build"];
const parse = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

function readMoments(project) {
  const dir = path.join(project, "ludic", "moments");
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
}

/** What the editor test saw of attempts, tuning, the tester, sending, pictures, recording and drive files. */
function playChecks(report, played, studioSaw, moments) {
  const [session] = played.sessions;
  const events = session.events;
  const starts = events.filter((e) => e.type === "attempt_start");
  const changes = events.filter((e) => e.type === "tuning_change");
  const visit = events.find((e) => e.type === "visit");
  const early = studioSaw.flatMap((s) => s.events).filter((e) => e.type === "test_early").map((e) => e.n);
  const recording = parse(report.recording);
  const replay = parse(report.replay);
  const compare = parse(report.compare);
  const quit = parse(report.quitSaved);
  const endedBy = (text) => parse(text)?.steps?.[0]?.ended_by;
  const stored = parse(report.storedPlayer);
  return {
    "attempts say why they started and with what values": [
      !starts.length && "no attempt_start",
      ...starts.filter((e) => !["first", "player", "auto", "program", "unknown"].includes(e.reason)).map((e) => `an attempt started with reason ${e.reason}`),
      ...starts.filter((e) => typeof e.values?.moveSpeed !== "number").map((e) => `an attempt started without values: ${JSON.stringify(e.values)}`),
      starts[0]?.reason !== "first" && `the first attempt says ${starts[0]?.reason}`,
      !starts.some((e) => e.reason === "player") && "the player's restart is missing",
      !starts.some((e) => e.reason === "program") && "the start by Ludic is not marked as program",
      starts.filter((e) => e.reason === "player").length !== 1 && "more than one attempt claims the player",
    ].filter(Boolean),
    "tuning changes are recorded once per drag, and changes in the file too": [
      changes.filter((e) => e.by === "game").length !== 1 && `game changes: ${JSON.stringify(changes.filter((e) => e.by === "game"))}`,
      (() => {
        const c = changes.find((e) => e.by === "game")?.changed?.gravity;
        return !(c && c.to - c.from === 20) && `gravity changed ${JSON.stringify(c)}`;
      })(),
      !changes.some((e) => e.by === "file" && e.changed?.moveSpeed?.from === 340 && e.changed.moveSpeed.to === 170) && `file changes: ${JSON.stringify(changes.filter((e) => e.by === "file"))}`,
    ].filter(Boolean),
    "the tester gets a code, no name, and a visit": [
      !/^P-[0-9A-Z]{6}$/.test(session.tester) && `the tester is ${session.tester}`,
      JSON.stringify(played).includes("A script") && "a name was saved",
      stored?.id !== session.tester && `the device keeps ${report.storedPlayer}`,
      !(visit && visit.visit === 1 && visit.days_since_last === null && visit.prompted === null) && `visit is ${JSON.stringify(visit)}`,
      !session.tester_confirmed_at && "the answer has no time",
    ].filter(Boolean),
    "play data that Studio missed arrives later, complete and in order": [
      report.connectionWithoutStudio !== "waiting" && `without Studio, the state was ${report.connectionWithoutStudio}`,
      report.connectionAtEnd !== "connected" && `at the end, the state was ${report.connectionAtEnd}`,
      !report.sentEverything && "events or pictures still waited at the end",
      early.join(" ") !== "1 2 3 4 5" && `events from before Studio: ${early.join(" ") || "none"}`,
      !(quit?.sessions?.[0]?.events?.length >= events.length) && "no playtest was saved when the game closed",
    ].filter(Boolean),
    "wins, failures and hesitations leave a state, and say why there is no picture": ["win", "fail", "hesitation"].flatMap((label) => {
      const found = moments.filter((m) => m.label === label);
      if (!found.length) return [`no ${label} moment`];
      return found.filter((m) => typeof m.state?.frame !== "number" || !m.no_picture).map((m) => `${label}: ${JSON.stringify(m)}`).slice(0, 1);
    }),
    "a recording replays the same, and a variant shows where it differs": [
      !recording && "nothing was recorded",
      recording && JSON.stringify(Object.keys(recording)) !== JSON.stringify(RECORDING_KEYS) && `the recording has ${Object.keys(recording)}`,
      recording && recording.steps.reduce((sum, s) => sum + s.frames, 0) !== recording.end_state.frame && "the steps do not add up to the end frame",
      recording && !(recording.end_state.jumps === 2 && recording.outcomes.some((o) => o.type === "attempt_win")) && `recorded ${JSON.stringify([recording.end_state, recording.outcomes])}`,
      !report.recordingKeptPerson && "recording made the session a bot's",
      replay?.same !== true && `replay says ${report.replay}`,
      report.replayAddedEvents !== 0 && `replaying added ${report.replayAddedEvents} events to the session`,
      !(compare?.same === false && compare.first_difference?.frame >= 1 && compare.changed_values?.moveSpeed) && `compare says ${report.compare}`,
    ].filter(Boolean),
    'until "end" stops at a win or a failure, and says which': [
      !report.untilEndReached && "RunUntil(\"end\") did not reach the end",
      endedBy(report.driveFail) !== "fail" && `a failing run ended by ${endedBy(report.driveFail)}`,
      endedBy(report.driveWin) !== "win" && `a winning run ended by ${endedBy(report.driveWin)}`,
    ].filter(Boolean),
  };
}

/** The four rules that the review added, and errors in driven steps. */
function reviewChecks(report, played, studioSaw, seen) {
  const events = played.sessions[0].events;
  const types = (list) => list.map((e) => e.type);
  const firstActions = parse(report.firstActions) ?? [];
  const restarted = parse(report.restartRecording);
  const restartReplay = parse(report.restartReplay);
  const errorStep = parse(report.driveError)?.steps?.[0];
  const sessionId = played.sessions[0].session_id;
  const object = studioSaw.flatMap((s) => s.events).find((e) => e.type === "test_object");
  return {
    "consent: the editor records at once; choosing not to be recorded keeps nothing and asks Studio to delete the session": [
      report.askedInEditor && "the editor asked who is playing",
      !report.refusalAsked && "the question did not open in the editor when asked for",
      !report.refusalFilesGone && "the playtests saved in this run were not removed",
      report.refusalEventsLeft !== 0 && `${report.refusalEventsLeft} events were kept after the refusal`,
      report.refusalPicturesLeft !== 0 && `${report.refusalPicturesLeft} moments were kept after the refusal`,
      !report.refusalExportRefused && "a playtest could still be saved after the refusal",
      !seen.forget.includes(sessionId) && `Studio was not asked to delete ${sessionId}: ${JSON.stringify(seen.forget)}`,
      !report.forgotten && "the game did not hear that Studio deleted the session",
      report.savedAfterRefusal && "the game saved a playtest when it closed after the refusal",
    ].filter(Boolean),
    "only a new press counts: a fall while holding left and a restart by the game is one attempt with an action": [
      types(firstActions).filter((t) => t === "attempt_start").length !== 2 && `starts: ${types(firstActions).join(" ")}`,
      types(firstActions).filter((t) => t === "first_action").length !== 1 && `events: ${types(firstActions).join(" ")}`,
      firstActions.find((e) => e.type === "attempt_start" && e.reason === "auto") === undefined && "the game's own restart is not marked auto",
    ].filter(Boolean),
    "a restart while recording starts the recording again, and it replays to the same end": [
      !restarted && "nothing was recorded",
      restarted?.restarted !== true && `the recording does not say it restarted: ${Object.keys(restarted ?? {})}`,
      restarted && restarted.steps.reduce((sum, s) => sum + s.frames, 0) !== restarted.end_state.frame && "the steps do not add up to the end frame",
      restarted && JSON.stringify(restarted.outcomes.map((o) => o.type)) !== '["attempt_win"]' && `outcomes: ${JSON.stringify(restarted.outcomes)}`,
      restartReplay?.same !== true && `replay says ${report.restartReplay}`,
    ].filter(Boolean),
    "pictures wait until Studio saved them, and objects in text fields become text": [
      !seen.pictures.length && "no moment reached Studio",
      !(object && object.cause === '{"kind":"pit","n":1}' && object.zone === "[1,2]" && object.n === 3) && `the event arrived as ${JSON.stringify(object)}`,
    ].filter(Boolean),
    "an error in a driven step comes back in that step, with its place, and in the events": [
      errorStep?.ended_by !== "error" && `the step ended by ${errorStep?.ended_by}`,
      !/LudicTestRunner\.cs:\d+/.test(errorStep?.error?.where ?? "") && `the error is ${JSON.stringify(errorStep?.error)}`,
      !(errorStep?.error?.message ?? "").includes("test explosion on purpose") && "the message is missing",
      !events.some((e) => e.type === "error" && /LudicTestRunner\.cs:\d+/.test(e.where)) && "no error event with its place",
    ].filter(Boolean),
  };
}

/**
 * A build for testers that a person starts asks who is playing, and until then sends nothing and saves nothing.
 * Nobody answers here, so the game is closed after a few seconds.
 */
async function waitsForAnswer(project) {
  const builds = path.join(project, "ludic-builds");
  const again = fs.readdirSync(builds).map((name) => path.join(builds, name, "again")).find((dir) => fs.existsSync(dir));
  const program = again && findProgram(again)?.program;
  if (!program) return ["the build for testers was not found"];
  let port = 4400;
  while (!(await isFree(port))) port += 1;
  const heard = [];
  const server = http.createServer((req, res) => { heard.push(req.url); res.end("{}"); });
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  // Unity's data folder for this game, from the names in its settings.
  const settings = fs.readFileSync(path.join(project, "ProjectSettings", "ProjectSettings.asset"), "utf8");
  const named = (key) => settings.match(new RegExp(`^  ${key}: (.*)$`, "m"))?.[1].trim();
  const saved = path.join(os.homedir(), "Library", "Application Support", named("companyName") ?? "DefaultCompany", named("productName") ?? "Game");
  const playtests = () => (fs.existsSync(saved) ? fs.readdirSync(saved).filter((f) => /^ludic-playtest-\d+\.json$/.test(f)) : []);
  const before = new Set(playtests());
  try {
    const window = ["-screen-fullscreen", "0", "-screen-width", "960", "-screen-height", "540"];
    // A normal close after 6 seconds, as when a person closes the window.
    await promisify(execFile)(program, [...window, `-ludicStudio=http://127.0.0.1:${port}/api/telemetry`], { timeout: 6_000, killSignal: "SIGTERM" }).catch(() => null);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  const added = playtests().filter((f) => !before.has(f));
  return [
    heard.length && `Studio got ${heard.length} messages before anybody answered`,
    added.length && `the game saved ${added.join(", ")} before anybody answered`,
  ].filter(Boolean);
}

/** A build for testers records the drive file's run, plays it again, and compares it with variant B. */
function commandLineReplay(project) {
  const builds = path.join(project, "ludic-builds");
  const again = fs.existsSync(builds) ? fs.readdirSync(builds).map((name) => path.join(builds, name, "again")).find((dir) => fs.existsSync(dir)) : null;
  const program = again && findProgram(again)?.program;
  if (!program) return ["the build for testers was not found"];
  const file = (name) => path.join(path.dirname(again), name);
  const play = (...args) => spawnSync(program, ["-batchmode", "-nographics", ...args], { timeout: 5 * 60_000, stdio: "ignore" });
  const read = (name) => (fs.existsSync(file(name)) ? parse(fs.readFileSync(file(name), "utf8")) : null);
  play(`-ludicDrive=${path.join(project, "ludic", "drive.json")}`, `-ludicRecord=${file("run.recording.json")}`, `-ludicResult=${file("run.json")}`);
  play(`-ludicReplay=${file("run.recording.json")}`, `-ludicResult=${file("replay.json")}`);
  play(`-ludicReplay=${file("run.recording.json")}`, "-ludicVariant=B", `-ludicResult=${file("compare.json")}`);
  const [run, recording, replay, compare] = ["run.json", "run.recording.json", "replay.json", "compare.json"].map(read);
  return [
    !run?.passed && `the drive says ${JSON.stringify(run?.errors ?? run)}`,
    !recording?.outcomes?.some((o) => o.type === "attempt_win") && `the recording holds ${JSON.stringify(recording?.outcomes ?? recording)}`,
    recording && JSON.stringify(Object.keys(recording)) !== JSON.stringify(RECORDING_KEYS) && `the recording has ${Object.keys(recording)}`,
    replay?.same !== true && `replay says ${JSON.stringify(replay)}`,
    !(compare && compare.first_difference && compare.changed_values?.moveSpeed) && `compare says ${JSON.stringify(compare)}`,
  ].filter(Boolean);
}

const isFree = (port) => new Promise((resolve) => {
  const server = net.createServer().once("error", () => resolve(false)).once("listening", () => server.close(() => resolve(true)));
  server.listen(port, "127.0.0.1");
});

/** The build for testers sends to a Studio given on the command line. It runs with a window here, because only then does Unity draw. */
async function windowedPicture(project) {
  const builds = path.join(project, "ludic-builds");
  const again = fs.readdirSync(builds).map((name) => path.join(builds, name, "again")).find((dir) => fs.existsSync(dir));
  const program = again && findProgram(again)?.program;
  if (!program) return ["the build for testers was not found"];
  const fall = path.join(path.dirname(again), "fall.json");
  fs.writeFileSync(fall, JSON.stringify({ schema_version: "1.0.0", seed: 7, steps: [{ until: "end", max_frames: 600, inputs: { move: 1 } }] }));
  const before = new Set(fs.existsSync(path.join(project, "ludic", "moments")) ? fs.readdirSync(path.join(project, "ludic", "moments")) : []);
  let port = 4300;
  while (!(await isFree(port))) port += 1;
  const studio = createStudioServer({ projectDir: project, port });
  await studio.start();
  // The first time, Studio does not say that it saved the picture, so the game has to send it again.
  const front = await watchStudio(`http://127.0.0.1:${port}/api/telemetry`, { holdFirstPicture: true });
  try {
    const window = ["-screen-fullscreen", "0", "-screen-width", "1280", "-screen-height", "720"];
    await promisify(execFile)(program, [...window, `-ludicStudio=${front.url}`, `-ludicDrive=${fall}`, `-ludicResult=${path.join(path.dirname(again), "fall.result.json")}`], { timeout: 2 * 60_000 }).catch(() => null);
  } finally {
    await front.stop();
    await studio.stop();
  }
  const sent = front.seen.pictures.filter((p) => p.label === "fail");
  const dir = path.join(project, "ludic", "moments");
  const folder = fs.readdirSync(dir).find((name) => !before.has(name) && fs.statSync(path.join(dir, name)).isDirectory());
  if (!folder) return ["Studio saved no moment"];
  const moments = fs.readdirSync(path.join(dir, folder)).filter((n) => n.endsWith(".json")).map((n) => JSON.parse(fs.readFileSync(path.join(dir, folder, n), "utf8")));
  const fail = moments.find((m) => m.label === "fail");
  if (!fail) return [`the moments are ${moments.map((m) => m.label).join(", ")}`];
  const picture = fail.picture && path.join(project, fail.picture);
  const bytes = picture && fs.existsSync(picture) ? fs.readFileSync(picture) : null;
  return [
    !bytes && `no picture: ${fail.no_picture}`,
    bytes && bytes.toString("hex", 0, 3) !== "ffd8ff" && "the picture is not a JPEG",
    bytes && (bytes.length * 4) / 3 > 900_000 && "the picture is larger than 900,000 characters",
    !(sent.length >= 2 && sent[0].t_ms === sent[1].t_ms) && `a picture that Studio did not save was not sent again: ${JSON.stringify(front.seen.pictures)}`,
    // The camera shows y from -2.5 to 7.5.
    !(fail.state?.failed === true && fail.state.y <= -1 && fail.state.y > -2.5) && `the state at the fall is ${JSON.stringify(fail.state)}`,
  ].filter(Boolean);
}

/** Studio at its usual address hears nothing from a driven run, so a maker's own Studio does not fill with test runs. */
async function quietWithoutStudio(project) {
  const builds = path.join(project, "ludic-builds");
  const again = fs.readdirSync(builds).map((name) => path.join(builds, name, "again")).find((dir) => fs.existsSync(dir));
  const program = again && findProgram(again)?.program;
  if (!program) return ["the build for testers was not found"];
  if (!(await isFree(4173))) return ["port 4173 is in use, so this was not tried. Stop Ludic Studio and run the test again"];
  const heard = [];
  const server = http.createServer((req, res) => { heard.push(req.url); res.end("{}"); });
  await new Promise((resolve) => server.listen(4173, "127.0.0.1", resolve));
  try {
    const fall = path.join(path.dirname(again), "fall.json");
    await promisify(execFile)(program, ["-batchmode", "-nographics", `-ludicDrive=${fall}`, `-ludicResult=${path.join(path.dirname(again), "quiet.result.json")}`], { timeout: 2 * 60_000 }).catch(() => null);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
  return heard.length ? [`Studio's usual address got ${heard.length} messages`] : [];
}

function run(program, args, name) {
  const res = spawnSync(program, args, { encoding: "utf8", timeout: 8 * 60_000, maxBuffer: 64 * 1024 * 1024 });
  if (res.status !== 0) throw new Error(`${name} failed (exit ${res.status ?? res.signal}).\n${(res.stdout || "").slice(-1500)}`);
}

const unity = findUnity();
const blender = findBlender();
const work = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-unity-"));
const project = path.join(work, "Game");
const models = path.join(project, "Assets", "Models");
let failed = false;
try {
  run(blender, ["--background", "--factory-startup", "--python-exit-code", "3", "--python", path.join(HERE, "make_models.py"), "--", work], "Making the models");
  const truth = JSON.parse(fs.readFileSync(path.join(work, "truth.json"), "utf8"));
  run(unity, ["-batchmode", "-nographics", "-quit", "-createProject", project, "-logFile", "-"], "Creating the project");
  scaffoldToy(project, { template: "unity", name: "Unity engine test" });
  for (const name of ["SM_Ship", "SK_Body", "SM_Twins"]) await exportModel(path.join(work, `${name}.blend`), { target: "unity", out: models, blender });
  fs.copyFileSync(path.join(work, "Usual_Ship.fbx"), path.join(models, "Usual_Ship.fbx"));
  fs.mkdirSync(path.join(project, "Assets", "Test", "Editor"), { recursive: true });
  for (const file of ["LudicTestMover.cs", "LudicTestRunner.cs"]) fs.copyFileSync(path.join(HERE, "unity", file), path.join(project, "Assets", "Test", file));
  fs.copyFileSync(path.join(HERE, "unity", "LudicEngineTest.cs"), path.join(project, "Assets", "Test", "Editor", "LudicEngineTest.cs"));
  const { config } = loadTuningConfig(project);
  const keys = Object.keys(config.params);
  fs.writeFileSync(path.join(project, "ludic-engine-keys.txt"), keys.join("\n"));
  const tuningFile = path.join(project, "Assets", "StreamingAssets", "ludic.tuning.json");
  const tuning = fs.readFileSync(tuningFile, "utf8");
  const studio = await startRestartingStudio(project);
  // The test ends with a player who does not want to be recorded. Then Studio deletes the session, so it is read just before.
  let seen = null;
  const front = await watchStudio(studio.url, { beforeForget: async () => (seen ??= { session: await studio.read(), moments: readMoments(project) }) });
  fs.writeFileSync(path.join(project, "ludic-engine-studio.txt"), front.url);
  // Not with run(), because Studio has to answer in the meantime.
  const args = ["-batchmode", "-nographics", "-projectPath", project, "-executeMethod", "LudicEngineTest.Run", "-logFile", "-"];
  const problem = await promisify(execFile)(unity, args, { timeout: 8 * 60_000, maxBuffer: 64 * 1024 * 1024 }).then(() => null, (err) => err);
  const left = [...((await studio.read()) ? ["the session"] : []), ...(readMoments(project).length ? ["moments"] : [])];
  await front.stop();
  const studioSaw = seen?.session ? [seen.session] : [];
  const studioProblems = await studio.finish(seen?.session);
  if (problem) throw new Error(`The Unity test failed (exit ${problem.code ?? problem.signal}).\n${(problem.stdout || "").slice(-1500)}`);

  const report = JSON.parse(fs.readFileSync(path.join(project, "ludic-engine-test.json"), "utf8"));
  const find = (name) => report.models.find((m) => m.name === name);
  const usual = find("Usual_Ship");
  const usualProblems = unityProblems(usual, truth.models.SM_Ship);
  // Asking for an unknown variant must fail and leave the last good one, A, in place.
  const variantProblems = report.variants
    .filter((v) => {
      const want = resolveVariantValues(config, v.accepted ? v.name : "A");
      const same = keys.every((key, i) => Math.abs(v.values[i] - want[key]) < 0.0001);
      return !same || v.accepted !== (v.name !== "no-such-variant");
    })
    .map((v) => `variant ${v.name} gave ${JSON.stringify(v)}`);
  const played = JSON.parse(report.playData);
  const [session] = played.sessions;
  const playProblems = [
    analyzePlaytestBundle(played).source !== "bot" && "a run without a window was not marked as a bot",
    !session.build.engine.includes(report.unity) && `engine is ${session.build.engine}`,
    // The editor always runs the newest files, so it says so instead of naming a saved version. Studio adds the version.
    !(session.build.live === true && session.build.stamp === null) && "the editor did not say that it runs the live project",
    session.tuning.at(-1)?.values.moveSpeed !== 170 && `last tuning is ${JSON.stringify(session.tuning.at(-1))}`,
    !session.events.some((e) => e.type === "attempt_start") && "the event is missing",
  ].filter(Boolean);
  const checks = {
    "static model with rotated parts": unityProblems(find("SM_Ship"), truth.models.SM_Ship),
    "rigged model with two animations": unityProblems(find("SK_Body"), truth.models.SK_Body),
    "pictures with the same name": unityProblems(find("SM_Twins"), truth.models.SM_Twins),
    "play data names the player, engine and tuning": playProblems,
    "a restarted Studio gets the build, the tuning and all play in order": studioProblems,
    "variants match the command line": report.variants.length === 5 ? variantProblems : ["not every variant was tried"],
    "tuning file moves the model": Math.abs(report.speedBefore - 3.4) < 0.1 && Math.abs(report.speedAfter - 1.7) < 0.1 ? [] : [`speed was ${report.speedBefore}, then ${report.speedAfter}; expected 3.4, then 1.7`],
    "the test notices Blender's usual export settings": usualExportProblems(usualProblems),
    ...playChecks(report, played, studioSaw, seen?.moments ?? []),
    "consent: after a refusal, Studio has nothing of the session left": left.map((what) => `${what} is still there`),
    ...reviewChecks(report, played, studioSaw, front.seen),
    "no errors in Unity": report.errors,
  };
  fs.writeFileSync(tuningFile, tuning);
  Object.assign(checks, await checkBuiltGame(project, {
    playArgs: ["-batchmode", "-nographics"],
    message: "boom on purpose",
    breakGame: () => changeFile(path.join(project, "Assets", "Scripts", "ToyController.cs"), "float dt = Time.fixedDeltaTime;", 'float dt = Time.fixedDeltaTime; if (transform.position.x > 2f) throw new System.InvalidOperationException("boom on purpose");'),
  }));
  checks["command line: record a drive, replay it, compare it with B"] = commandLineReplay(project);
  checks["pictures: a build with a window sends the moment of a fall into the pit, with the player in view"] = await windowedPicture(project);
  checks["a run that Ludic starts sends nothing to a Studio it did not name"] = await quietWithoutStudio(project);
  checks["consent: a build for testers sends and saves nothing before the tester answers"] = await waitsForAnswer(project);
  for (const [name, problems] of Object.entries(checks)) console.log(`${problems.length ? "FAIL" : "ok  "} ${name}${problems.length ? `: ${problems.join("; ")}` : ""}`);
  failed = Object.values(checks).some((p) => p.length);
  fs.mkdirSync(path.dirname(RESULT), { recursive: true });
  fs.writeFileSync(RESULT, JSON.stringify({ passed: !failed, engine: `Unity ${report.unity}`, blender: `Blender ${truth.blender}`, platform: `${process.platform}-${process.arch}`, tested_at: new Date().toISOString(), checks, usual_export: { scale: usual?.scale, rotation: usual?.rotation, problems: usualProblems } }, null, 2) + "\n");
  console.log(`${failed ? "FAILED" : "PASSED"} with Unity ${report.unity} and Blender ${truth.blender}`);
} finally {
  if (process.env.LUDIC_KEEP) console.log(`Kept ${work}`);
  else fs.rmSync(work, { recursive: true, force: true, maxRetries: 5 });
}
process.exitCode = failed ? 1 : 0;
