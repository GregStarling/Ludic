/** Builds of Unreal games for this computer, packaged by Unreal itself. */

import fs from "node:fs";
import path from "node:path";
import { copyBuild, runProgram, runTool } from "./build.mjs";
import { stampPath } from "./build-info.mjs";
import { findProgram, signAgain, tellingLines } from "./build-desktop.mjs";
import { DRIVE_FILE, STAMP_FILE } from "./release-check.mjs";
import { writeFileAtomic, writeJsonAtomic } from "./store.mjs";
import { NO_UPLOADS, PLATFORM, engineCommand, findUnreal, unrealVersion } from "./unreal.mjs";

const WINDOW = ["-windowed", "-ResX=1280", "-ResY=720", "-ForceRes", "-nosplash", "-unattended", "-stdout", "-FullStdOutLogOutput", NO_UPLOADS];
const ERRORS = /\bError: |Fatal error|Assertion failed|Ensure condition failed/;

export async function prepare({ root, unreal }) {
  const projects = fs.readdirSync(root).filter((name) => /\.uproject$/i.test(name)).sort();
  if (!projects.length) throw new Error("There is no .uproject file in this folder. Run this in the folder that has it.");
  if (projects.length > 1) throw new Error(`There are several Unreal projects in this folder: ${projects.join(", ")}. Keep one.`);
  if (!fs.existsSync(path.join(root, "Plugins", "LudicBridge", "Source", "LudicBridge", "Private", "LudicDrive.cpp"))) {
    throw new Error("Ludic's plugin is missing or old. Copy the folder LudicBridge from Ludic's runtime/unreal folder into Plugins.");
  }
  const engine = findUnreal(unreal);
  return { version: `Unreal Engine ${unrealVersion(engine).full}`, engine, project: path.join(root, projects[0]) };
}

/** The folder of the game's own loose files in a package. */
function looseFiles(folder, project) {
  const { app } = findProgram(folder) ?? {};
  const name = path.basename(project, path.extname(project));
  return path.join(app ? path.join(app, "Contents", "UE") : folder, name, "Content", "Ludic");
}

export async function make({ root, out, release, log, tools, stamp, notes }) {
  // Unreal compiles release mode in, and packs the stamp itself, so the stamp has to be in the project before.
  const stampFile = stampPath(root);
  // Only "ludic build" writes a number, so a stamp with one was left behind by a build that was killed.
  const found = fs.existsSync(stampFile) ? fs.readFileSync(stampFile, "utf8") : null;
  const earlier = found && !/"number"\s*:/.test(found) ? found : null;
  const restore = () => (earlier ? writeFileAtomic(stampFile, earlier) : fs.rmSync(stampFile, { force: true }));
  // Also when somebody stops Ludic in the middle. Otherwise the next package made by hand would be a release.
  process.once("exit", restore);
  tools.restoreStamp = () => {
    process.removeListener("exit", restore);
    restore();
  };
  writeJsonAtomic(stampFile, stamp);

  const archive = `${out}-unreal`;
  const uat = path.join(tools.engine, "Engine", "Build", "BatchFiles", process.platform === "win32" ? "RunUAT.bat" : "RunUAT.sh");
  const command = engineCommand(uat, [
    "BuildCookRun", `-project=${tools.project}`, `-platform=${PLATFORM}`, `-clientconfig=${release ? "Shipping" : "Development"}`,
    "-build", "-cook", "-stage", "-pak", "-package", "-archive", `-archivedirectory=${archive}`, "-nop4", "-utf8output", "-unattended", "-WaitForUATMutex",
    `-additionalcookeroptions=${NO_UPLOADS}`,
  ]);
  try {
    // Unreal's tools keep their own logs in the engine's folder unless they are told otherwise.
    const code = await runTool(command.program, command.args, { log, options: command.options, env: { uebp_EngineSavedFolder: path.join(root, "Saved", "LudicBuild") } });
    if (code !== 0) {
      const errors = tellingLines(log, /\berror(:| [A-Z]+\d+)|Error: /, root);
      throw new Error(`Unreal could not build the game (${code}). ${errors.join(" ") || "The file build.log says why."}`);
    }
    const [made] = fs.existsSync(archive) ? fs.readdirSync(archive).filter((name) => fs.statSync(path.join(archive, name)).isDirectory()) : [];
    if (!made || !findProgram(path.join(archive, made))) throw new Error("Unreal said that it was done, but there is no program in the build.");
    fs.rmSync(out, { recursive: true, force: true });
    fs.renameSync(path.join(archive, made), out);
  } finally {
    fs.rmSync(archive, { recursive: true, force: true });
  }
  if (!fs.existsSync(path.join(looseFiles(out, tools.project), STAMP_FILE))) throw new Error("Unreal left the stamp out of the build. Check that the plugin LudicBridge is switched on in the project.");
  if (release) notes.push('Unreal leaves its error messages out of a release, so this run only notices a crash or a step that was not reached. Run "ludic build" without --release too: that build reports errors.');
}

export async function makeTwin({ out, twin, stamp, drive, tools }) {
  copyBuild(out, twin);
  const loose = looseFiles(twin, tools.project);
  writeJsonAtomic(path.join(loose, STAMP_FILE), stamp);
  if (drive) writeJsonAtomic(path.join(loose, DRIVE_FILE), drive);
  // Without Unreal's sandbox, because the twin writes its result beside the build.
  signAgain(twin);
}

/**
 * Unreal 5.8 sometimes crashes on a Mac in its first half second, while macOS opens the program and before any part of the game runs.
 * Only that is tried again, once, and the report says so. A fault in the game comes later or comes back.
 */
async function startGame(folder, args, { log, notes, ...options }) {
  const sizeOf = () => (fs.existsSync(log) ? fs.statSync(log).size : 0);
  const [before, startedAt] = [sizeOf(), Date.now()];
  const { program } = findProgram(folder);
  const found = await runProgram(program, args, { log, ...options });
  const isFalseStart = process.platform === "darwin" && /\(SIG/.test(found.problem ?? "") && Date.now() - startedAt < 1_500 && sizeOf() === before;
  if (!isFalseStart) return found;
  notes.push("Unreal crashed while macOS was opening the program, before the game began, so Ludic started it once more.");
  return runProgram(program, args, { log, ...options });
}

export async function play({ root, twin, timeoutMs, notes }) {
  const resultFile = path.join(path.dirname(twin), "run.json");
  const playerLog = path.join(path.dirname(twin), "player.log");
  const found = await startGame(twin, [...WINDOW, `-ludicResult=${resultFile}`], { resultFile, timeoutMs, log: playerLog, notes });
  fs.rmSync(resultFile, { force: true });
  return { ...found, errors: tellingLines(playerLog, ERRORS, root) };
}

export async function watch({ root, out, watchMs, notes }) {
  const playerLog = path.join(path.dirname(out), "release.log");
  const { problem } = await startGame(out, WINDOW, { watchMs: watchMs + 6_000, log: playerLog, notes });
  return { problem: problem?.replace("The game never reported: ", "") ?? null, errors: tellingLines(playerLog, ERRORS, root) };
}

export async function cleanUp({ tools }) {
  tools.restoreStamp?.();
}
