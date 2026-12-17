/**
 * Finds the user's own Unreal Engine and runs it without sending anything to Epic.
 */

import fs from "node:fs";
import path from "node:path";

/** What Unreal calls this kind of computer. */
export const PLATFORM = { darwin: "Mac", win32: "Win64" }[process.platform] || "Linux";

function installedEngines() {
  const homes = { darwin: ["/Users/Shared/Epic Games"], win32: [path.join(process.env.ProgramFiles || "C:\\Program Files", "Epic Games")] };
  const found = [];
  for (const home of homes[process.platform] || []) {
    for (const name of fs.existsSync(home) ? fs.readdirSync(home) : []) if (/^UE_\d/.test(name)) found.push(path.join(home, name));
  }
  return found.sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
}

/** The editor program that shows no window. */
export const editorOf = (engine) =>
  path.join(engine, "Engine", "Binaries", PLATFORM, process.platform === "win32" ? "UnrealEditor-Cmd.exe" : process.platform === "darwin" ? "UnrealEditor-Cmd" : "UnrealEditor");

/** The folder of an installed engine, such as ".../UE_5.8". */
export function findUnreal(chosen) {
  const wanted = chosen || process.env.LUDIC_UNREAL;
  const engine = wanted || installedEngines()[0];
  if (engine && fs.existsSync(editorOf(engine))) return engine;
  throw new Error(
    wanted
      ? `There is no Unreal Engine in ${wanted}. Name the folder that has "Engine" in it, such as UE_5.8.`
      : "Unreal Engine was not found. Install it with the Epic Games Launcher, or say where it is with --unreal <folder> or LUDIC_UNREAL."
  );
}

export function unrealVersion(engine) {
  const { MajorVersion, MinorVersion, PatchVersion } = JSON.parse(fs.readFileSync(path.join(engine, "Engine", "Build", "Build.version"), "utf8"));
  return { association: `${MajorVersion}.${MinorVersion}`, full: `${MajorVersion}.${MinorVersion}.${PatchVersion}` };
}

/**
 * Without these settings, Unreal uploads a crash report to Epic
 * after a crash that nobody watched, with the project's log and paths in it. "-nocrashreports" does not stop that on macOS.
 */
export const NO_UPLOADS =
  "-ini:EditorSettings:[/Script/UnrealEd.CrashReportsPrivacySettings]:bSendUnattendedBugReports=False,[/Script/UnrealEd.AnalyticsPrivacySettings]:bSendUsageData=False";

/**
 * How to start an engine program. Windows runs a .bat file only through cmd.exe, which splits a path such as
 * "C:\Program Files" unless it is quoted, and takes off the outermost quotes itself.
 */
export function engineCommand(program, args) {
  if (!/\.(bat|cmd)$/i.test(program)) return { program, args, options: {} };
  // Commas, "=" and ";" also split arguments there. A "\" before the last quote would keep that quote from closing.
  const quote = (text) => (/^[\w.:/\\-]+$/.test(text) ? text : `"${text.replace(/\\+$/, "$&$&")}"`);
  return { program: "cmd.exe", args: ["/d", "/s", "/c", `"${[program, ...args].map(quote).join(" ")}"`], options: { windowsVerbatimArguments: true } };
}

/** For runs that nobody watches. */
export const QUIET_RUN = [
  "-unattended", "-nullrhi", "-nosplash", "-nosound", "-nopause", "-stdout", "-FullStdOutLogOutput", "-notraceserver",
  NO_UPLOADS,
];
