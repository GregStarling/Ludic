/** Finds the user's own Unity. */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HUB = { darwin: "/Applications/Unity/Hub/Editor", win32: "C:\\Program Files\\Unity\\Hub\\Editor" }[process.platform] || path.join(os.homedir(), "Unity", "Hub", "Editor");
const INSIDE = { darwin: "Unity.app/Contents/MacOS/Unity", win32: "Editor\\Unity.exe" }[process.platform] || "Editor/Unity";

export function installedUnities() {
  const versions = fs.existsSync(HUB) ? fs.readdirSync(HUB) : [];
  return versions.sort((a, b) => b.localeCompare(a, "en", { numeric: true }))
    .map((version) => ({ version, program: path.join(HUB, version, INSIDE) })).filter((u) => fs.existsSync(u.program));
}

/** With a version, only exactly that one: another one would convert the project. */
export function findUnity(version) {
  const chosen = process.env.LUDIC_UNITY;
  if (chosen) {
    if (!fs.existsSync(chosen)) throw new Error(`There is no Unity program at ${chosen}, which LUDIC_UNITY names.`);
    return chosen;
  }
  const installed = installedUnities();
  const found = version ? installed.find((u) => u.version === version) : installed[0];
  if (found) return found.program;
  throw new Error(
    version && installed.length
      ? `This project needs Unity ${version}, and only ${installed.map((u) => u.version).join(", ")} is installed. Install ${version} with Unity Hub, or open the project in Unity once to convert it.`
      : `Unity ${version ?? ""} was not found. Install it with Unity Hub, or set LUDIC_UNITY to the Unity program.`.replace("  ", " ")
  );
}
