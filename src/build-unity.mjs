/** Builds of Unity games for this computer, made by Unity itself. */

import fs from "node:fs";
import path from "node:path";
import { copyBuild, runProgram, runTool } from "./build.mjs";
import { findProgram, signAgain, tellingLines } from "./build-desktop.mjs";
import { DRIVE_FILE, STAMP_FILE } from "./release-check.mjs";
import { writeJsonAtomic } from "./store.mjs";
import { findUnity } from "./unity.mjs";

/** LudicBridge.cs and the files that hold the rest of its class. */
export const BRIDGE_FILES = ["LudicBridge.cs", "LudicBridge.Drive.cs", "LudicBridge.Replay.cs", "LudicBridge.Studio.cs", "LudicBridge.Tester.cs"];
const WINDOW = ["-screen-fullscreen", "0", "-screen-width", "1280", "-screen-height", "720"];

export async function prepare({ root }) {
  const file = path.join(root, "ProjectSettings", "ProjectVersion.txt");
  const version = fs.existsSync(file) ? /^m_EditorVersion:\s*(\S+)/m.exec(fs.readFileSync(file, "utf8"))?.[1] : null;
  if (!version) throw new Error("This is not a whole Unity project yet: ProjectSettings/ProjectVersion.txt is missing. Open the folder in Unity once, then build again.");
  const places = findFiles(path.join(root, "Assets"), [...BRIDGE_FILES, "LudicBuild.cs"]);
  if (places.length < BRIDGE_FILES.length + 1) throw new Error(`Ludic's Unity files are missing or old. Copy ${BRIDGE_FILES.join(", ")} and Editor/LudicBuild.cs from Ludic's runtime/unity folder into Assets, the last one into a folder named Editor.`);
  return { version: `Unity ${version}`, unity: findUnity(version) };
}

function findFiles(dir, names) {
  if (!fs.existsSync(dir)) return [];
  const found = new Set();
  const look = (at) => {
    for (const entry of fs.readdirSync(at, { withFileTypes: true })) {
      if (entry.isDirectory()) look(path.join(at, entry.name));
      else if (names.includes(entry.name)) found.add(entry.name);
    }
  };
  look(dir);
  return [...found];
}

/** The folder that the game reads its loose files from. */
function looseFiles(folder) {
  const { app, program } = findProgram(folder) ?? {};
  if (!program) throw new Error("Unity said that it was done, but there is no program in the build.");
  return app ? path.join(app, "Contents", "Resources", "Data", "StreamingAssets") : path.join(folder, `${path.basename(program, path.extname(program))}_Data`, "StreamingAssets");
}

export async function make({ root, out, release, log, tools, stamp }) {
  const args = ["-batchmode", "-nographics", "-projectPath", root, "-executeMethod", "Ludic.LudicBuild.Run", "-logFile", "-"];
  const code = await runTool(tools.unity, args, { log, env: { LUDIC_BUILD_OUT: out, LUDIC_BUILD_RELEASE: release ? "1" : "0" } });
  if (code !== 0) {
    const said = tellingLines(log, /^LUDIC: /, root).map((line) => line.replace(/^LUDIC: /, ""));
    if (said.length) throw new Error(said.join(" "));
    if (tellingLines(log, /another Unity instance is running with this project open/i, root).length) throw new Error("The project is open in Unity. Close it there, because only one Unity can use a project at a time.");
    const errors = tellingLines(log, /error CS\d+|No valid Unity Editor license|Aborting batchmode/i, root);
    throw new Error(`Unity could not build the game (${code}). ${errors.join(" ") || "The file build.log says why."}`);
  }
  // Unity puts these beside the game for the maker's own use.
  for (const name of fs.readdirSync(out)) if (/_(BurstDebugInformation_DoNotShip|BackUpThisFolder_ButDontShipItWithYourGame)$/.test(name)) fs.rmSync(path.join(out, name), { recursive: true, force: true });
  const loose = looseFiles(out);
  fs.mkdirSync(loose, { recursive: true });
  if (release) fs.rmSync(path.join(loose, "ludic.tuning.json"), { force: true });
  writeJsonAtomic(path.join(loose, STAMP_FILE), stamp);
  signAgain(out);
}

export async function makeTwin({ out, twin, stamp, drive }) {
  copyBuild(out, twin);
  const loose = looseFiles(twin);
  writeJsonAtomic(path.join(loose, STAMP_FILE), stamp);
  if (drive) writeJsonAtomic(path.join(loose, DRIVE_FILE), drive);
  signAgain(twin);
}

const EXCEPTION = /^\w*Exception\b.*/;

export async function play({ root, twin, log, timeoutMs }) {
  const resultFile = path.join(path.dirname(twin), "run.json");
  const playerLog = path.join(path.dirname(twin), "player.log");
  const found = await runProgram(findProgram(twin).program, [...WINDOW, `-ludicResult=${resultFile}`, "-logFile", playerLog], { resultFile, timeoutMs, log });
  fs.rmSync(resultFile, { force: true });
  return { ...found, errors: tellingLines(playerLog, EXCEPTION, root) };
}

export async function watch({ root, out, log, watchMs }) {
  const playerLog = path.join(path.dirname(out), "release.log");
  const { problem } = await runProgram(findProgram(out).program, [...WINDOW, "-logFile", playerLog], { watchMs: watchMs + 6_000, log });
  return { problem: problem?.replace("The game never reported: ", "") ?? null, errors: tellingLines(playerLog, EXCEPTION, root) };
}
