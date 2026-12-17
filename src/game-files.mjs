/**
 * Gives the files of a game one fingerprint, so a result can be tied to the exact game that produced it.
 * Ludic reads the files itself: Git only says which files belong to the project.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { changedPaths, gitPath, listProjectFiles, pathsChangedSince, runGit } from "./git.mjs";
import { INSTALLED_PATHS } from "./install.mjs";
import { sha256, writeJsonAtomic } from "./store.mjs";

const MAX_REPORT_BYTES = 8 * 1024 * 1024;
/** Notes that people keep beside a game. One that no game file names is not part of the game. */
const NOTE = /\.(txt|md|rtf|docx?|pdf)$/i;
const MAX_TEXT_BYTES = 1024 * 1024;
const CHUNK = 4 * 1024 * 1024;
/** Reading a small file is as quick as looking it up. */
const WORTH_REMEMBERING = 256 * 1024;
/** A file that changed this recently could change again without its time stamp showing it. */
const SETTLED_MS = 3_000;

const isReport = (data) =>
  (typeof data?.build?.ludic_version === "string" && "source_tree" in data.build) ||
  (Array.isArray(data?.sessions) && typeof data.source === "string" && data.sessions.every((s) => s?.session_id && Array.isArray(s.events)));

/** A simulation result or saved playtest, wherever it was put. Writing one does not change the game. */
function isLudicReport(full) {
  if (!full.endsWith(".json")) return false;
  try {
    if (fs.statSync(full).size > MAX_REPORT_BYTES) return false;
    const text = fs.readFileSync(full, "utf8");
    return /"(ludic_version|session_id)"/.test(text) && isReport(JSON.parse(text));
  } catch {
    return false;
  }
}

/** Records, notes, Ludic's own files and the tuning file. Tuning is compared value by value instead. */
function isNotGame(dir, name, skip) {
  return (
    /^\.?ludic\//.test(name) || name.endsWith(".md") || skip.has(name) || path.basename(name) === "ludic.build.json" ||
    INSTALLED_PATHS.some((p) => name === p || name.startsWith(`${p}/`)) || isLudicReport(path.join(dir, name))
  );
}

/** A hash of what a file says. Text files get the same one with Windows and Unix line endings. */
function hashContent(full, size) {
  const hash = crypto.createHash("sha256");
  if (size <= CHUNK) {
    const bytes = fs.readFileSync(full);
    return hash.update(bytes.includes(0) ? bytes : bytes.toString("latin1").replace(/\r\n/g, "\n"), "latin1").digest("hex");
  }
  const fd = fs.openSync(full, "r");
  try {
    const buffer = Buffer.allocUnsafe(CHUNK);
    for (let n; (n = fs.readSync(fd, buffer, 0, CHUNK, null)) > 0; ) hash.update(buffer.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest("hex");
}

/** Remembers the hashes of large files between commands, inside Git's own folder. */
function openMemory(dir) {
  const file = gitPath(dir, "ludic/file-hashes.json");
  let known = {};
  try {
    known = JSON.parse(fs.readFileSync(file, "utf8")) || {};
  } catch {
    // Missing or damaged: the files are read again.
  }
  const next = {};
  let changed = false;
  return {
    hash(full) {
      const stat = fs.statSync(full, { bigint: true });
      const size = Number(stat.size);
      if (size < WORTH_REMEMBERING) return hashContent(full, size);
      const key = [stat.size, stat.mtimeNs, stat.ctimeNs, stat.ino].join(" ");
      const old = known[full];
      if (Array.isArray(old) && old[0] === key) {
        next[full] = old;
        return old[1];
      }
      const started = Date.now();
      const value = hashContent(full, size);
      const after = fs.statSync(full, { bigint: true });
      const last = Math.max(Number(after.mtimeMs), Number(after.ctimeMs));
      if (key === [after.size, after.mtimeNs, after.ctimeNs, after.ino].join(" ") && started - last > SETTLED_MS) {
        next[full] = [key, value];
        changed = true;
      }
      return value;
    },
    save() {
      if (!changed) return;
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        writeJsonAtomic(file, next);
      } catch {
        // The folder may be read-only. Remembering only saves time.
      }
    },
  };
}

const readText = (full) => {
  try {
    const stat = fs.lstatSync(full);
    const bytes = stat.isFile() && stat.size <= MAX_TEXT_BYTES ? fs.readFileSync(full) : null;
    return bytes && !bytes.includes(0) ? bytes.toString("utf8") : "";
  } catch {
    return "";
  }
};

/** Folders whose files a game loads, often by a built path or an ID instead of the file name. */
const GAME_DATA = /(^|\/)(Assets|Resources|StreamingAssets|Content|levels?|data|dialogues?|localization|locales?)\//i;

/** The notes among `names` that no other file among them names. Text in a game's data folders, or with a Unity .meta file, is game data. */
function looseNotes(dir, names) {
  const listed = new Set(names);
  const notes = names.filter((name) => NOTE.test(name) && !GAME_DATA.test(name) && !listed.has(`${name}.meta`));
  if (!notes.length) return new Set();
  const texts = names.filter((name) => !NOTE.test(name)).map((name) => readText(path.join(dir, name)));
  return new Set(notes.filter((note) => !texts.some((text) => text.includes(path.basename(note)))));
}

/** Adds one line for each game file to `found`, and returns whether any file differs from the last commit. */
function collect(dir, prefix, { tuning, leaveOut }, memory, found) {
  const { files, nested, checkouts } = listProjectFiles(dir);
  const skip = new Set([...leaveOut, ...checkouts]);
  for (const { name, full, stat } of files) {
    if (name === tuning || isNotGame(dir, name, skip)) continue;
    const isLink = stat.isSymbolicLink();
    if (isLink || stat.isFile()) found.push(`${isLink ? `link ${sha256(fs.readlinkSync(full))}` : memory.hash(full)} ${prefix}${name}`);
  }
  const above = runGit(dir, ["rev-parse", "--show-prefix"]).replace(/\n$/, "").length;
  let changed = changedPaths(dir)
    .map((file) => file.slice(above).replace(/\/$/, ""))
    .some((name) => name === tuning || !isNotGame(dir, name, skip));
  for (const name of nested) changed = collect(path.join(dir, name), `${prefix}${name}/`, { leaveOut: [] }, memory, found) || changed;
  return changed;
}

/**
 * Names the exact game files: two folders with the same files get the same source_tree.
 * `tuning` is the tuning file's path from `dir`. `leaveOut` names files to treat as if they were not there.
 * When the files cannot be compared, `source_problem` says why. `notCompared` gives that reason without trying.
 */
export function describeSource(projectDir, { tuning, leaveOut = [], notCompared, gameTree = false } = {}) {
  const dir = path.resolve(projectDir);
  let commit = null;
  try {
    commit = runGit(dir, ["rev-parse", "--verify", "--quiet", "HEAD"], { allow: [1] }).trim() || null;
    if (notCompared) throw new Error(notCompared);
    const memory = openMemory(dir);
    const found = [];
    const changed = collect(dir, "", { tuning, leaveOut }, memory, found);
    memory.save();
    const treeOf = (lines) => sha256([...lines].sort().join("\0"));
    if (!gameTree) return { commit, uncommitted_changes: changed, source_tree: treeOf(found) };
    // `game_tree` leaves out loose notes, so writing one down does not count as changing the game.
    const nameOf = (line) => line.replace(/^(link )?\S+ /, "");
    const loose = looseNotes(dir, found.map(nameOf));
    return { commit, uncommitted_changes: changed, source_tree: treeOf(found), game_tree: treeOf(found.filter((line) => !loose.has(nameOf(line)))) };
  } catch (err) {
    const problem = /not a git repository/i.test(err.message) ? "the folder is not in a Git repository" : err.message;
    return { commit, uncommitted_changes: null, source_tree: null, source_problem: problem };
  }
}

/** The game files that differ from `commit`, loose notes left out, for a person to read. Null when Git cannot tell. */
export function changedGameFiles(projectDir, commit) {
  const dir = path.resolve(projectDir);
  try {
    const game = (name) => !isNotGame(dir, name, new Set());
    const loose = looseNotes(dir, listProjectFiles(dir).files.map((f) => f.name).filter(game));
    return pathsChangedSince(dir, commit).filter((name) => game(name) && !loose.has(name)).sort();
  } catch {
    return null;
  }
}
