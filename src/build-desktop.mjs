/** What builds of Unity and Unreal games for this computer have in common. */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/** The program of the game in a folder that an engine made. */
export function findProgram(folder) {
  const names = fs.readdirSync(folder);
  if (process.platform === "darwin") {
    const app = names.find((n) => n.endsWith(".app"));
    if (!app) return null;
    const dir = path.join(folder, app, "Contents", "MacOS");
    const [program] = fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => !n.startsWith(".")) : [];
    return program ? { app: path.join(folder, app), program: path.join(dir, program) } : null;
  }
  const isProgram = (n) => (process.platform === "win32" ? n.endsWith(".exe") && !/^(UnityCrashHandler|CrashReport|UEPrereq)/i.test(n) : /\.(x86_64|sh)$/.test(n));
  const program = names.find(isProgram);
  return program ? { app: null, program: path.join(folder, program) } : null;
}

/** macOS refuses to start an app whose files were changed after it was signed. This signature is only for this computer. */
export function signAgain(folder, { entitlements } = {}) {
  const app = process.platform === "darwin" && findProgram(folder)?.app;
  if (!app) return;
  const extra = entitlements ? ["--entitlements", entitlements] : [];
  const { status, stderr } = spawnSync("codesign", ["--force", "--deep", "--sign", "-", ...extra, app], { encoding: "utf8" });
  if (status !== 0) throw new Error(`The app could not be signed again after Ludic put its stamp in it: ${stderr.trim()}`);
}

/** The lines of a log that say what went wrong, without folders on this computer. */
export function tellingLines(file, pattern, root) {
  if (!fs.existsSync(file)) return [];
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/).filter((line) => pattern.test(line));
  return [...new Set(lines.map((line) => line.trim().replaceAll(`${root}${path.sep}`, "").slice(0, 400)))].slice(0, 5);
}
