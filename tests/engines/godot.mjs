/**
 * Proves in a real Godot that Blender models arrive correctly, and that the starter's bridge does what the web bridge does:
 * variants, errors and slow frames, driving, why attempts start, tuning changes, testers' consent and codes,
 * play data that survives a restarted Studio, pictures of important moments, recording and replaying, and finished builds.
 * Run with "npm run test:godot". Needs Godot 4 and Blender; set LUDIC_GODOT or LUDIC_BLENDER if they are not found.
 * Most runs are headless with --fixed-fps 60. Some open a window for a moment, because only a window has pictures and a person;
 * set LUDIC_GODOT_HEADLESS=1 to leave them out. The builds need Godot's export templates; without them the result says so.
 *
 * Godot keeps a game's own files (user://) outside the test folder, under the game's name. The test removes them.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { exportModel, findBlender } from "../../src/blender.mjs";
import { scaffoldToy } from "../../src/scaffold.mjs";
import { createStudioServer } from "../../src/studio.mjs";
import { loadTuningConfig } from "../../src/tuning.mjs";
import { changeFile, checkBuiltGame } from "./built-game.mjs";
import { startRestartingStudio } from "./restarting-studio.mjs";
import { unityProblems } from "./unity/compare.mjs";
import {
  attemptProblems, commandLineProblems, consentProblems, deliveryProblems, endProblems, findGodot, oddValueProblems, pictureProblems, playProblems,
  privacyProblems, replayProblems, tuningProblems, webRecordingKeys,
} from "./godot-checks.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// LUDIC_ENGINE_RESULT lets the fast tests run this script without changing the saved result.
const RESULT = process.env.LUDIC_ENGINE_RESULT || path.join(HERE, "results", "godot.json");
const MODELS = ["SM_Ship", "SK_Body", "SM_Twins"];
const WINDOWS = process.env.LUDIC_GODOT_HEADLESS !== "1";

function readJson(file) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
}

/** The moments that Studio saved, of one session or of all but one. */
function momentsOf(project, { only = null, except = null }) {
  const root = path.join(project, "ludic", "moments");
  if (!fs.existsSync(root)) return [];
  const sessions = fs.readdirSync(root).filter((s) => !s.startsWith(".") && (only === null || s === only) && s !== except);
  return sessions.flatMap((s) => fs.readdirSync(path.join(root, s)).filter((n) => n.endsWith(".json")).map((n) => readJson(path.join(root, s, n))));
}

const errorsIn = (text) => text.split("\n").filter((line) => /^(SCRIPT |USER )?ERROR: /.test(line));

const { godot, version } = findGodot();
const work = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-godot-"));
const project = path.join(work, "Game");
const name = `Ludic engine test ${path.basename(work)}`;
const out = (file) => path.join(work, file);
const said = [];
let userDir = null;
let failed = false;

/** Starts Godot and keeps the errors it printed. Not with spawnSync, because Studio has to answer in the meantime. */
async function play(args, { window = false, fixedFps = true } = {}) {
  const head = window ? ["--windowed", "--resolution", "1152x648"] : ["--headless"];
  const all = [...head, ...(fixedFps ? ["--fixed-fps", "60"] : []), "--path", project, ...(args[0] === "--import" ? args : ["--", ...args])];
  const { stdout, stderr } = await promisify(execFile)(godot, all, { timeout: 4 * 60_000, maxBuffer: 64 * 1024 * 1024 }).catch((err) => {
    throw new Error(`Godot failed (exit ${err.code ?? err.signal}) with ${args.join(" ")}.\n${`${err.stdout}${err.stderr}`.slice(-2500)}`);
  });
  said.push(...errorsIn(stdout + stderr));
}

/** One part of LudicEngineTest.gd, and what it wrote down. */
async function part(mode, args = [], options = {}) {
  const report = out(`${mode}.json`);
  await play([`--ludic-engine-test=${mode}`, `--ludic-report=${report}`, ...args], options);
  return readJson(report);
}

/** Models made in Blender, exported by Ludic and read by Godot, compared with where Blender put every point. */
async function modelChecks() {
  try {
    const blender = findBlender();
    const made = spawnSync(blender, ["--background", "--factory-startup", "--python-exit-code", "3", "--python", path.join(HERE, "make_models.py"), "--", work], { encoding: "utf8", timeout: 5 * 60_000 });
    if (made.status !== 0) throw new Error(`Blender could not make the models.\n${made.stdout.slice(-1500)}`);
    const truth = readJson(path.join(work, "truth.json"));
    const models = path.join(project, "models");
    for (const model of MODELS) await exportModel(path.join(work, `${model}.blend`), { target: "godot", out: models, blender });
    await play(["--import"], { fixedFps: false });
    // Made with Blender's usual settings, as a copy that must fail. Its pictures stay behind, so Godot's complaints about them do not count.
    fs.copyFileSync(path.join(work, "Usual_Ship.fbx"), path.join(models, "Usual_Ship.fbx"));
    const before = said.length;
    await play(["--import"], { fixedFps: false });
    said.splice(before);
    const seen = (await part("models")).models;
    const model = (wanted) => seen.find((m) => m.name === wanted);
    return {
      blender: `Blender ${truth.blender}`,
      checks: {
        "models: static model with rotated parts": unityProblems(model("SM_Ship"), truth.models.SM_Ship),
        "models: rigged model with two animations": unityProblems(model("SK_Body"), truth.models.SK_Body),
        "models: pictures with the same name": unityProblems(model("SM_Twins"), truth.models.SM_Twins),
        "models: the test notices Blender's usual export settings": unityProblems(model("Usual_Ship"), truth.models.SM_Ship).includes("not at scale 1: SM_Ship") ? [] : ["its scale of 100 was not noticed"],
      },
    };
  } catch (err) {
    return { blender: null, checks: { "models: Blender models arrive in Godot": [err.message.split("\n")[0]] } };
  }
}

try {
  scaffoldToy(project, { template: "godot", name });
  fs.mkdirSync(path.join(project, "test"), { recursive: true });
  fs.copyFileSync(path.join(HERE, "godot", "LudicEngineTest.gd"), path.join(project, "test", "LudicEngineTest.gd"));
  const settings = path.join(project, "project.godot");
  const starterSettings = fs.readFileSync(settings, "utf8");
  // Before LudicBridge, so it can set the bridge up before the bridge starts.
  fs.writeFileSync(settings, starterSettings.replace("[autoload]\n", '[autoload]\nLudicEngineTest="*res://test/LudicEngineTest.gd"\n'));
  const drive = readJson(path.join(project, "ludic", "drive.json"));
  const plans = {
    fail: { schema_version: "1.0.0", seed: 3, steps: [{ until: "end", max_frames: 600, inputs: { move: 1 } }] },
    win: { ...drive, seed: 3, steps: drive.steps.map((s) => (s.until === "win" ? { ...s, until: "end" } : s)) },
  };
  for (const [kind, plan] of Object.entries(plans)) fs.writeFileSync(out(`${kind}.json`), JSON.stringify(plan));
  const models = await modelChecks();

  // A program plays while Studio is stopped and started again.
  const studio = await startRestartingStudio(project);
  const run = await part("studio", [`--ludic-studio=${studio.url}`, `--ludic-fail-plan=${out("fail.json")}`, `--ludic-win-plan=${out("win.json")}`]);
  const studioEvents = (await (await fetch(studio.url)).json()).live_bundle.sessions[0]?.events ?? [];
  const studioProblems = await studio.finish();
  userDir = run.user_dir;
  const bundle = readJson(path.join(userDir, `ludic-playtest-${run.session_id}.json`));

  // Variants, errors, a slow frame and the driving calls, in real time.
  const played = await part("play", [], { fixedFps: false });

  // A person, then the same person on another day.
  const person = await part("person");
  const playerFile = path.join(userDir, "ludic-player.json");
  const player = readJson(playerFile);
  const yesterday = new Date(Date.now() - 86_400_000);
  const day = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(yesterday.getDate()).padStart(2, "0")}`;
  fs.writeFileSync(playerFile, JSON.stringify({ ...player, days: [day] }));
  const returning = await part("returning");
  const personBundle = readJson(path.join(userDir, `ludic-playtest-${person.session_id}.json`));

  // The command line: record by playing the drive file, then replay and compare. The same drive file twice ends the same.
  const driveFile = path.join(project, "ludic", "drive.json");
  await play([`--ludic-drive=${driveFile}`, `--ludic-record=${out("recording.json")}`, `--ludic-result=${out("recorded-run.json")}`]);
  await play([`--ludic-drive=${driveFile}`, `--ludic-result=${out("drive-again.json")}`]);
  await play([`--ludic-replay=${out("recording.json")}`, `--ludic-result=${out("replayed.json")}`]);
  await play([`--ludic-replay=${out("recording.json")}`, "--ludic-compare=B", `--ludic-result=${out("compared.json")}`]);
  const runs = [readJson(out("recorded-run.json")), readJson(out("drive-again.json"))];
  const ending = (r) => JSON.stringify([r?.steps, r?.final_state]);

  // Windows: pictures of moments, a driven run that is a bot's from its first event, and the question at the start of a build.
  const windowed = {};
  if (WINDOWS) {
    const shown = createStudioServer({ projectDir: project, port: 0 });
    const { url } = await shown.start();
    try {
      for (const kind of ["fail", "win"]) await play([`--ludic-studio=${url}/api/telemetry`, `--ludic-drive=${out(`${kind}.json`)}`, `--ludic-result=${out(`window-${kind}.json`)}`], { window: true });
      const live = (await (await fetch(`${url}/api/telemetry`)).json()).live_bundle;
      const consent = await part("consent", [`--ludic-studio=${url}/api/telemetry`], { window: true });
      const after = (await (await fetch(`${url}/api/telemetry`)).json()).live_bundle;
      windowed["5. with a window, the moments have pictures"] = pictureProblems(momentsOf(project, { except: run.session_id }), { withPicture: true });
      // Studio shows unverified play before a bot's, so a single event sent as unverified would show here.
      windowed["a driven run with a window is a bot's from its first event"] = live.source === "bot" ? [] : [`Studio shows ${live.source} play`];
      windowed["3. outside the editor nothing is kept before the answer, and a refusal is deleted here and in Studio"] = consentProblems(consent, {
        studioSessions: after.sessions.map((s) => s.session_id),
        moments: momentsOf(project, { only: consent?.session_id }),
      });
    } finally {
      await shown.stop();
    }
  }

  const { config } = loadTuningConfig(project);
  const [saved] = played?.saved?.sessions ?? [];
  const checks = {
    ...models.checks,
    "1. attempts say why they started, and only a new press after the start is the first action": attemptProblems(run.events ?? []),
    "2. tuning changes are recorded once, and only real ones": tuningProblems(run.events ?? [], run.move_speed_before),
    "3. testers get a code, the note and visits, and no name": privacyProblems(person, returning, personBundle),
    "4. nothing is lost when Studio restarts, and Studio gets the last words when the game closes": [...studioProblems, ...deliveryProblems({ studioEvents, bundle, connection: run.connection })],
    "4. infinity, NaN and objects in plain fields neither stop the sending nor break the file": oddValueProblems({ studioEvents, bundle, afterNan: run.after_nan, before: run.move_speed_before }),
    "5. wins, failures and hesitations save their state, and say why there is no picture": pictureProblems(momentsOf(project, { only: run.session_id }), { withPicture: false }),
    "6. a person's recording replays the same, also with a key held and 2 pressed, and differs on B": replayProblems(person, webRecordingKeys()),
    "6. record, replay and compare from the command line": commandLineProblems({ recording: readJson(out("recording.json")), replayed: readJson(out("replayed.json")), compared: readJson(out("compared.json")) }),
    "drive: until end ends at a failure or a win": endProblems(run.fail_run, run.win_run),
    "drive: the same file twice ends in the same state": runs.every((r) => r?.passed) && ending(runs[0]) === ending(runs[1]) ? [] : [`${ending(runs[0])}, then ${ending(runs[1])}`],
    ...playProblems(played, { config, saved, person }),
    ...windowed,
  };
  checks["no other errors in Godot"] = said.filter((line) => !/on purpose|fail_on_purpose|no variant no-such-variant/.test(line));

  // The builds are made from the starter alone, as a person has it.
  fs.writeFileSync(settings, starterSettings);
  for (const extra of ["models", "test", ".godot"]) fs.rmSync(path.join(project, extra), { recursive: true, force: true });
  fs.writeFileSync(path.join(project, "export_presets.cfg"), `[preset.0]\n\nname="Test"\nplatform="${{ darwin: "macOS", win32: "Windows Desktop" }[process.platform] ?? "Linux"}"\nrunnable=true\nexport_filter="all_resources"\ninclude_filter=""\nexclude_filter=""\nexport_path=""\n\n[preset.0.options]\n\napplication/bundle_identifier="com.example.ludic-test"\n`);
  const built = await checkBuiltGame(project, {
    playArgs: ["--headless", "--fixed-fps", "60"],
    driveArgs: (file, result) => ["--", `--ludic-drive=${file}`, `--ludic-result=${result}`],
    message: "boom on purpose",
    breakGame: () => changeFile(path.join(project, "scripts", "ToyPlayer.gd"), "\tmove_and_slide()\n", '\tmove_and_slide()\n\tif position.x > 300.0:\n\t\tpush_error("boom on purpose")\n'),
  });
  const noTemplates = Object.values(built).flat().some((p) => p.includes("export templates are missing"));
  if (!noTemplates) Object.assign(checks, built);

  for (const [title, problems] of Object.entries(checks)) console.log(`${problems.length ? "FAIL" : "ok  "} ${title}${problems.length ? `: ${problems.join("; ").slice(0, 1500)}` : ""}`);
  failed = Object.values(checks).some((p) => p.length);
  const notTested = [...(noTemplates ? ["finished builds, because Godot's export templates are not installed"] : []), ...(WINDOWS ? [] : ["the runs with a window"])];
  for (const what of notTested) console.log(`Not tested: ${what}.`);
  fs.mkdirSync(path.dirname(RESULT), { recursive: true });
  fs.writeFileSync(RESULT, JSON.stringify({ passed: !failed, engine: `Godot ${version}`, blender: models.blender, platform: `${process.platform}-${process.arch}`, tested_at: new Date().toISOString(), checks, not_tested: notTested }, null, 2) + "\n");
  console.log(`${failed ? "FAILED" : "PASSED"} with Godot ${version}`);
} finally {
  if (process.env.LUDIC_KEEP) console.log(`Kept ${work}${userDir ? ` and ${userDir}` : ""}`);
  else {
    fs.rmSync(work, { recursive: true, force: true, maxRetries: 5 });
    if (userDir && path.basename(userDir) === name) fs.rmSync(userDir, { recursive: true, force: true });
  }
}
process.exitCode = failed ? 1 : 0;
