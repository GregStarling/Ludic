/**
 * Makes numbered builds of a game, starts each one, lets it play the project's drive file, and measures it.
 * What differs between engines is in build-web.mjs, build-unity.mjs, build-unreal.mjs and build-godot.mjs.
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { drivePlanProblems } from "../runtime/web/ludic-runtime.js";
import { createStamp, describeBuild, tuningProblem } from "./build-info.mjs";
import { GROUP_OPTIONS, watchGroup } from "./child-group.mjs";
import { keepOutOfGit } from "./private-folders.mjs";
import { slashed } from "./places.mjs";
import { detectEngine } from "./probe.mjs";
import { DRIVE_FILE, checkRelease } from "./release-check.mjs";
import { withProjectLock, writeFileAtomic, writeJsonAtomic } from "./store.mjs";

const BUILDERS = {
  web: () => import("./build-web.mjs"),
  unity: () => import("./build-unity.mjs"),
  unreal: () => import("./build-unreal.mjs"),
  godot: () => import("./build-godot.mjs"),
};
/** How long a release has to keep running when Ludic only watches it. */
const WATCH_MS = 4_000;
const START_MS = 90_000;
const COMPUTER = { darwin: "macOS", win32: "Windows" }[process.platform] || "Linux";

const isDir = (dir) => fs.existsSync(dir) && fs.statSync(dir).isDirectory();
const inMb = (bytes) => Number((bytes / 1024 / 1024).toFixed(2));

function measureFolder(dir) {
  let files = 0;
  let bytes = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const inside = measureFolder(full);
      files += inside.files;
      bytes += inside.bytes;
    } else if (entry.isFile()) {
      files += 1;
      bytes += fs.statSync(full).size;
    }
  }
  return { files, bytes };
}

/** Runs a tool of the engine. Everything it says goes to a file, because it is thousands of lines. */
export function runTool(program, args, { log, cwd, env, options = {} }) {
  return new Promise((resolve, reject) => {
    const out = fs.openSync(log, "a");
    fs.writeSync(out, `> ${[path.basename(program), ...args].join(" ")}\n`);
    const child = spawn(program, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", out, out], ...GROUP_OPTIONS, ...options });
    const group = watchGroup(child, { guarded: true });
    const settle = (fn) => (value) => {
      group.release();
      fs.closeSync(out);
      fn(value);
    };
    child.on("error", settle((err) => reject(new Error(`Could not run ${program}: ${err.message}`))));
    child.on("exit", settle(resolve));
  });
}

/**
 * Starts a built program and waits until it writes `resultFile`, ends, or `timeoutMs` is over.
 * With `watchMs` it only has to keep running that long.
 */
export async function runProgram(program, args, { cwd, resultFile, timeoutMs = START_MS, watchMs, log, env }) {
  const out = fs.openSync(log, "a");
  const child = spawn(program, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", out, out], ...GROUP_OPTIONS });
  const group = watchGroup(child, { guarded: true });
  const readResult = () => {
    try {
      return JSON.parse(fs.readFileSync(resultFile, "utf8"));
    } catch {
      return null; // Not there yet, or only half written.
    }
  };
  let ended = null;
  child.on("error", (err) => (ended = `it could not be started: ${err.message}`));
  child.on("exit", (code, signal) => (ended ??= `it ended by itself (${signal ?? code})`));
  const end = Date.now() + (watchMs ?? timeoutMs);
  try {
    while (Date.now() < end) {
      const result = resultFile && readResult();
      if (result) return { result, problem: null };
      if (ended) return { result: (resultFile && readResult()) || null, problem: `The game never reported: ${ended}.` };
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return { result: null, problem: watchMs ? null : "The game never reported." };
  } finally {
    group.release();
    fs.closeSync(out);
  }
}

/** The project's drive file, or null when there is none. */
function readDrive(root) {
  const file = path.join(root, "ludic", "drive.json");
  if (!fs.existsSync(file)) return null;
  let plan;
  try {
    plan = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error(`ludic/drive.json is not valid JSON: ${err.message}`);
  }
  const problems = drivePlanProblems(plan);
  if (problems.length) throw new Error(`ludic/drive.json cannot be played: ${problems.join("; ")}.`);
  return plan;
}

/** Enough for a game that runs at a third of its speed. After that, something is wrong. */
const playTime = (drive) => START_MS + (drive ? (drive.steps.reduce((sum, s) => sum + (s.frames ?? s.max_frames), 0) / 60) * 3_000 : 0);

function readLog(file) {
  if (!fs.existsSync(file)) return { schema_version: "1.0.0", builds: [] };
  try {
    const log = JSON.parse(fs.readFileSync(file, "utf8"));
    if (Array.isArray(log.builds)) return log;
  } catch {
    // Said below.
  }
  throw new Error("ludic/builds.json cannot be read. It keeps build numbers from repeating, so repair it or take it from Git first.");
}

/** Takes the next number and makes its folder, so two builds at the same time never share one. */
function openBuild(root, { commit, uncommitted_changes }, { release, engine, wanted }) {
  const home = path.join(root, "ludic-builds");
  const file = path.join(root, "ludic", "builds.json");
  fs.mkdirSync(path.join(root, "ludic"), { recursive: true });
  return withProjectLock(root, () => {
    const log = readLog(file);
    fs.mkdirSync(home, { recursive: true });
    // Builds are large and can be made again. Godot would import what is in there.
    if (!fs.existsSync(path.join(home, ".gitignore"))) fs.writeFileSync(path.join(home, ".gitignore"), "*\n");
    if (engine === "godot" && !fs.existsSync(path.join(home, ".gdignore"))) fs.writeFileSync(path.join(home, ".gdignore"), "");
    const used = [...log.builds.map((b) => b.number), ...fs.readdirSync(home).map((name) => Number(/^(\d+)-/.exec(name)?.[1]))].filter(Number.isInteger);
    if (wanted !== undefined && used.includes(wanted)) throw new Error(`There already is a build ${wanted}. Numbers never repeat, so choose another one.`);
    const number = wanted ?? Math.max(0, ...used) + 1;
    const name = `${number}-${commit ? commit.slice(0, 7) : "nogit"}`;
    fs.mkdirSync(path.join(home, name));
    log.builds.push({ number, commit, uncommitted_changes, release, engine, made_at: new Date().toISOString(), result: "unfinished" });
    writeJsonAtomic(file, log);
    return { number, name, folder: path.join(home, name) };
  });
}

function closeBuild(root, number, result) {
  const file = path.join(root, "ludic", "builds.json");
  withProjectLock(root, () => {
    const log = readLog(file);
    const entry = log.builds.find((b) => b.number === number);
    if (entry) entry.result = result;
    writeJsonAtomic(file, log);
  });
}

/** This computer, as far as it decides how fast a game runs. Its name and its user are nobody's business. */
function describeComputer(name) {
  const [cpu] = os.cpus();
  const model = cpu?.model.trim() || process.arch;
  return { name: name || model, cpu: model, cores: os.cpus().length, memory_gb: Math.round(os.totalmem() / 1024 ** 3), os: `${COMPUTER} ${os.release().split(".")[0]}` };
}

/** What the test run showed, in words. Empty when the game did what it had to do. */
function runProblems({ result, problem, errors = [], missing = [] }, drive) {
  const found = [];
  if (!result) {
    found.push(problem);
    for (const e of errors.slice(0, 5)) found.push(`Error in the game: ${e}`);
  } else {
    for (const e of result.errors ?? []) found.push(`Error in the game: ${e.message} (${e.where}${e.count > 1 ? `, ${e.count} times` : ""})`);
    for (const s of result.steps ?? []) if (s.reached === false) found.push(`Step ${s.step} of the drive file was not reached in ${s.frames} frames.`);
    if (drive && (result.steps ?? []).length < drive.steps.length && !found.length) found.push(`The run ended after ${(result.steps ?? []).length} of ${drive.steps.length} steps.`);
    if (result.passed !== true && !found.length) found.push("The run did not pass.");
  }
  if (missing.length) found.push(`The game asked for files that are not in the build: ${missing.slice(0, 10).join(", ")}${missing.length > 10 ? ` and ${missing.length - 10} more` : ""}.`);
  return found;
}

function saveCapture(root, name, { result, stamp, engine, engineVersion, platform, device, sizeMb, window }) {
  const { device: seen = {}, build: _said, schema_version: _version, kind: _kind, ...run } = result;
  const now = describeBuild(root);
  const capture = {
    schema_version: "1.0.0",
    kind: "ludic-capture",
    captured_at: new Date().toISOString(),
    platform,
    device: describeComputer(device),
    settings: { engine, engine_version: engineVersion, window, ...seen },
    // In the same form as in other results, so "ludic status" can say when the game has changed since.
    build: { ...now, commit: stamp.commit, uncommitted_changes: stamp.uncommitted_changes, source_tree: stamp.source_tree, number: stamp.number, release: stamp.release, tuning: stamp.usedTuning },
    ...run,
    performance: { ...run.performance, build_mb: sizeMb },
  };
  const dir = keepOutOfGit(root, "captures");
  const file = path.join(dir, `${name}.json`);
  writeJsonAtomic(file, capture);
  return slashed(path.relative(root, file));
}

/** Builds the game, tests the result and describes both in report.json. Throws only when nothing could be built at all. */
export async function buildGame(projectDir, { release = false, capture = false, from, device, window = false, serve = [], unreal, number: wanted, say = () => {} } = {}) {
  const root = fs.realpathSync(path.resolve(projectDir || "."));
  const { engine } = detectEngine(root);
  if (!(engine in BUILDERS)) {
    throw new Error(engine === "unknown"
      ? `There is no game in ${root} that Ludic can build. Name the project folder with --dir.`
      : `Ludic cannot build ${engine} games. It builds web, Unity, Unreal and Godot games. Use the engine's own export.`);
  }
  if (from !== undefined && engine !== "web") throw new Error("--from is for web games that have a build step of their own.");
  const builder = await BUILDERS[engine]();
  const drive = readDrive(root);
  const unusable = tuningProblem(root);
  if (unusable) throw new Error(`The tuning file cannot be used, so the build would get other values than you chose. ${unusable}`);
  if (wanted !== undefined && !(Number.isInteger(wanted) && wanted > 0)) throw new Error("--number needs a whole number above 0.");
  // Everything that could be missing is looked for before a number is taken.
  const tools = await builder.prepare({ root, release, from, serve, unreal });

  const now = describeBuild(root);
  const stamp = createStamp(root);
  const { number, name, folder } = openBuild(root, stamp, { release, engine, wanted });
  Object.assign(stamp, { number, release, capture: false, ...(release ? { tuning: now.tuning && { variant: now.tuning.variant, values: now.tuning.values } } : {}) });
  const gameDir = path.join(folder, "game");
  const twinDir = path.join(folder, "capture");
  const log = path.join(folder, "build.log");
  const report = {
    schema_version: "1.0.0",
    number,
    passed: false,
    release,
    engine,
    engine_version: tools.version ?? null,
    platform: engine === "web" ? "Web" : COMPUTER,
    made_at: new Date().toISOString(),
    commit: stamp.commit,
    uncommitted_changes: stamp.uncommitted_changes,
    app_version: stamp.app_version,
    tuning: now.tuning ? { variant: now.tuning.variant, values: now.tuning.values } : null,
    problems: [],
    notes: [],
  };
  if (release && now.tuning && now.tuning.variant !== "default") report.notes.push(`It uses variant ${now.tuning.variant}, which is active but was never promoted. Run "ludic tuning-promote" when it is the one that players should get.`);
  if (stamp.uncommitted_changes) report.notes.push("It holds changes that were not committed, so nobody can make the same build again.");
  const ctx = { root, release, from, serve, log, tools, stamp, say, notes: report.notes };
  let outcome = "failed";
  try {
    say(`Build ${number}: building the ${engine} game...`);
    fs.mkdirSync(gameDir);
    await builder.make({ ...ctx, out: gameDir });
    const size = measureFolder(gameDir);
    Object.assign(report, { size_mb: inMb(size.bytes), files: size.files });

    say(drive ? "Starting it and playing ludic/drive.json..." : "Starting it...");
    fs.rmSync(twinDir, { recursive: true, force: true });
    const twinStamp = { ...stamp, capture: true };
    await builder.makeTwin({ ...ctx, out: gameDir, twin: twinDir, stamp: twinStamp, drive });
    const played = await builder.play({ ...ctx, twin: twinDir, drive, window, timeoutMs: playTime(drive) });
    report.problems.push(...runProblems(played, drive));
    report.test_run = { played: Boolean(drive && played.result?.played), passed: !report.problems.length, steps: played.result?.steps ?? [], performance: played.result?.performance ?? null };
    if (!drive) report.notes.push("There is no ludic/drive.json, so nobody played it. It only started and ran for two seconds.");

    if (release) {
      say("Starting the release itself and looking at its files...");
      const watched = await builder.watch({ ...ctx, out: gameDir, watchMs: WATCH_MS });
      for (const problem of [watched.problem, ...(watched.errors ?? []), ...(watched.missing ?? []).map((f) => `${f} is missing`)].filter(Boolean)) report.problems.push(`The release itself: ${problem}`);
      const { status, problems, notes, open } = checkRelease(gameDir, { projectDir: root });
      report.release_check = status;
      report.notes.push(...open.map((o) => `Still open: a ${o.item}, because ${o.why}. ${o.todo}`));
      report.problems.push(...problems.map((p) => `release-check: ${p.file ? `${p.file}: ` : ""}${p.problem}`));
      report.notes.push(...notes.filter((note) => !report.notes.some((n) => /not committed/.test(n) && /not committed/.test(note))));
    }
    if (capture && played.result?.performance) {
      report.capture = saveCapture(root, name, {
        result: played.result,
        stamp: { ...stamp, usedTuning: now.tuning },
        engine,
        engineVersion: tools.version ?? null,
        platform: report.platform,
        device,
        sizeMb: report.size_mb,
        window: window || engine !== "web" ? "visible" : "none",
      });
    }
    report.passed = !report.problems.length;
    outcome = report.passed ? "passed" : "failed";
  } catch (err) {
    report.problems.push(err.message);
  } finally {
    await builder.cleanUp?.(ctx);
    if (!capture) fs.rmSync(twinDir, { recursive: true, force: true });
    writeFileAtomic(path.join(folder, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
    closeBuild(root, number, outcome);
  }
  return { folder: slashed(path.relative(root, folder)), ...report, ...(fs.existsSync(log) ? { log: slashed(path.relative(root, log)) } : {}) };
}

/** Copies a build without doubling its size where the disk can share the data. Links inside it, as in Mac apps, stay links. */
export function copyBuild(from, to) {
  fs.cpSync(from, to, { recursive: true, verbatimSymlinks: true, mode: fs.constants.COPYFILE_FICLONE });
}

export { DRIVE_FILE, isDir };
