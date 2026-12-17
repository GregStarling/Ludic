/** Builds of Godot games for this computer, exported by Godot itself. */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runProgram, runTool } from "./build.mjs";
import { stampPath } from "./build-info.mjs";
import { findProgram, tellingLines } from "./build-desktop.mjs";
import { DRIVE_FILE } from "./release-check.mjs";
import { writeJsonAtomic } from "./store.mjs";
import { engineTuningPath } from "./tuning-path.mjs";

/** What Godot calls this kind of computer in an export preset, and what the exported program is called. */
const TARGET = { darwin: { names: ["macOS", "Mac OSX"], ending: ".app" }, win32: { names: ["Windows Desktop"], ending: ".exe" } }[process.platform] ?? { names: ["Linux", "Linux/X11"], ending: ".x86_64" };
const ERRORS = /^(SCRIPT |USER )?ERROR: |handle_crash/;

export function findGodot(wanted = process.env.LUDIC_GODOT) {
  const places = wanted ? [wanted] : ["godot", "godot4", ...(process.platform === "darwin" ? ["/Applications/Godot.app/Contents/MacOS/Godot"] : [])];
  for (const program of places) {
    const { status, stdout } = spawnSync(program, ["--version"], { encoding: "utf8", timeout: 30_000 });
    const version = /^(\d+)\.(\d+)\S*/m.exec(stdout ?? "");
    if (status === 0 && version) {
      if (Number(version[1]) < 4 || (Number(version[1]) === 4 && Number(version[2]) < 2)) throw new Error(`Godot ${version[0]} is too old. Ludic needs Godot 4.2 or later.`);
      return { godot: program, version: version[0] };
    }
  }
  throw new Error(wanted ? `LUDIC_GODOT names ${wanted}, which is not a Godot program that can be started.` : "Godot was not found. Install Godot 4.2 or later, or say where its program is with LUDIC_GODOT.");
}

/** The name of the export preset for this computer. */
function findPreset(root) {
  const file = path.join(root, "export_presets.cfg");
  const presets = fs.existsSync(file) ? fs.readFileSync(file, "utf8").split(/^\[preset\.\d+\]$/m).slice(1) : [];
  for (const text of presets) {
    const value = (key) => new RegExp(`^${key}="([^"]*)"`, "m").exec(text)?.[1];
    if (TARGET.names.includes(value("platform"))) return value("name");
  }
  throw new Error(`The project has no export preset for ${TARGET.names[0]}. In Godot, open Project > Export, add one, and let Godot download its export templates there.`);
}

export async function prepare({ root }) {
  const { godot, version } = findGodot();
  return { version: `Godot ${version}`, godot, preset: findPreset(root) };
}

/** Godot leaves JSON files out of an export unless the preset names them. */
function includeLudicFiles(file, names) {
  const text = fs.readFileSync(file, "utf8").replace(/^include_filter="([^"]*)"/gm, (_, before) => `include_filter="${[before, ...names].filter(Boolean).join(", ")}"`);
  fs.writeFileSync(file, text);
}

/** Exports from a copy, so the project itself never holds a stamp, a drive file or a changed preset. */
async function exportGame({ root, out, release, log, tools, stamp, drive }) {
  const copy = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-godot-"));
  const inCopy = (file) => path.join(copy, path.relative(root, file));
  try {
    const skipped = new Set([".git", "ludic-builds"].map((name) => path.join(root, name)));
    fs.cpSync(root, copy, { recursive: true, verbatimSymlinks: true, mode: fs.constants.COPYFILE_FICLONE, filter: (from) => !skipped.has(from) });
    const tuning = inCopy(engineTuningPath(root));
    if (release) fs.rmSync(tuning, { force: true });
    writeJsonAtomic(inCopy(stampPath(root)), stamp);
    if (drive) writeJsonAtomic(path.join(path.dirname(tuning), DRIVE_FILE), drive);
    includeLudicFiles(path.join(copy, "export_presets.cfg"), ["ludic.build.json", DRIVE_FILE, ...(release ? [] : ["ludic.tuning.json"])]);
    const program = path.join(out, `${path.basename(root).replace(/[^\w-]+/g, "-") || "game"}${TARGET.ending}`);
    // The first one makes Godot's own copies of pictures and sounds, which a fresh clone does not have.
    await runTool(tools.godot, ["--headless", "--path", copy, "--import"], { log });
    const code = await runTool(tools.godot, ["--headless", "--path", copy, release ? "--export-release" : "--export-debug", tools.preset, program], { log });
    const errors = () => tellingLines(log, ERRORS, copy);
    if (tellingLines(log, /No export template found|export templates? (is|are) missing/i, copy).length) throw new Error("Godot's export templates are missing. In Godot, open Editor > Manage Export Templates and install those of this version.");
    // Godot can end well although a script in the game does not compile.
    const broken = tellingLines(log, /^SCRIPT ERROR: (Parse|Compile) Error|Failed to load script/, copy);
    if (code !== 0 || broken.length || !findProgram(out)) throw new Error(`Godot could not build the game (${code}). ${(broken.length ? broken : errors()).join(" ") || "The file build.log says why."}`);
  } finally {
    fs.rmSync(copy, { recursive: true, force: true, maxRetries: 5 });
  }
}

export const make = (ctx) => exportGame(ctx);

/** Godot packs the stamp, so the twin is exported once more and differs only in that and the drive file. */
export async function makeTwin(ctx) {
  fs.mkdirSync(ctx.twin, { recursive: true });
  await exportGame({ ...ctx, out: ctx.twin });
}

export async function play({ root, twin, timeoutMs }) {
  const resultFile = path.join(path.dirname(twin), "run.json");
  const playerLog = path.join(path.dirname(twin), "player.log");
  const found = await runProgram(findProgram(twin).program, ["--windowed", "--resolution", "1280x720", "--", `--ludic-result=${resultFile}`], { resultFile, timeoutMs, log: playerLog });
  fs.rmSync(resultFile, { force: true });
  return { ...found, errors: tellingLines(playerLog, ERRORS, root) };
}

export async function watch({ root, out, watchMs }) {
  const playerLog = path.join(path.dirname(out), "release.log");
  const { problem } = await runProgram(findProgram(out).program, ["--windowed"], { watchMs: watchMs + 2_000, log: playerLog });
  return { problem: problem?.replace("The game never reported: ", "") ?? null, errors: tellingLines(playerLog, ERRORS, root) };
}
