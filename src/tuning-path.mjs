/**
 * Where a project keeps its tuning file. Each engine reads it from one place, so every tool must use that place.
 */

import fs from "node:fs";
import path from "node:path";

const FILE = "ludic.tuning.json";
const UNITY_DIR = path.join("Assets", "StreamingAssets");
const UNREAL_DIR = path.join("Content", "Ludic");

const has = (dir, ...parts) => fs.existsSync(path.join(dir, ...parts));

function isUnityProject(dir) {
  return (
    has(dir, "ProjectSettings", "ProjectVersion.txt") ||
    has(dir, "Packages", "manifest.json") ||
    has(dir, UNITY_DIR, FILE) ||
    has(dir, "Assets", "Scripts", "LudicBridge.cs")
  );
}

/** The project file of an Unreal game, or undefined. */
export function unrealProjectFile(dir) {
  if (!fs.existsSync(dir)) return undefined;
  return fs.readdirSync(dir).filter((name) => /\.uproject$/i.test(name)).map((name) => path.join(dir, name)).sort()[0];
}

/** The place this project's engine reads tuning from. */
export function engineTuningPath(projectDir) {
  const dir = path.resolve(projectDir || ".");
  if (has(dir, "project.godot")) return path.join(dir, FILE);
  if (unrealProjectFile(dir)) return path.join(dir, UNREAL_DIR, FILE);
  if (isUnityProject(dir)) return path.join(dir, UNITY_DIR, FILE);
  return path.join(dir, "ludic", FILE);
}

/** Every tuning file in the places Ludic knows, with the engine's own place first. */
export function findTuningFiles(projectDir) {
  const dir = path.resolve(projectDir || ".");
  const places = [engineTuningPath(dir), path.join(dir, "ludic", FILE), path.join(dir, FILE)];
  return [...new Set(places)].filter((p) => fs.existsSync(p));
}

/**
 * Accepts a tuning file or a project folder. A file in another place is never used for a folder,
 * because editing it would change nothing in the game.
 */
export function resolveTuningPath(fileOrProjectDir) {
  const abs = path.resolve(fileOrProjectDir || ".");
  if (fs.existsSync(abs) && fs.statSync(abs).isFile()) return abs;
  return engineTuningPath(abs);
}

/** The project folder that a tuning file belongs to. */
export function projectDirForTuning(filePath) {
  const parent = path.dirname(path.resolve(filePath));
  if ([UNITY_DIR, UNREAL_DIR].some((place) => parent.endsWith(path.sep + place))) return path.dirname(path.dirname(parent));
  return path.basename(parent) === "ludic" ? path.dirname(parent) : parent;
}

/** Problems with where the tuning files are, or an empty list. */
export function tuningPathProblems(projectDir) {
  const dir = path.resolve(projectDir || ".");
  const used = resolveTuningPath(dir);
  const others = findTuningFiles(dir).filter((p) => p !== used);
  const show = (p) => path.relative(dir, p);
  if (!others.length) return [];
  return fs.existsSync(used)
    ? [`More than one tuning file: the game reads only ${show(used)}. Copy any value you want to keep from ${others.map(show).join(" and ")} into it, then delete the other.`]
    : [`The tuning file is at ${others.map(show).join(" and ")}, but Ludic and the game use ${show(used)}. Run "ludic tuning-init" to move it there.`];
}
