/**
 * Saves and restores whole-project checkpoints, so any change to a game can be undone.
 * They live in the project's own Git storage under refs/ludic/checkpoints. The branch, the staging area
 * and the files are never touched by saving, and ignored files are not included. Files are kept byte for byte.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { gitPath, listProjectFiles, runGit, withTempFolder } from "./git.mjs";
import { INSTALLED_PATHS } from "./install.mjs";

const REF_ROOT = "refs/ludic/checkpoints/";
const IDENTITY = { NAME: "Ludic checkpoint", EMAIL: "checkpoint@ludic.invalid" };
const FOLDER_LINE = "Ludic-Folder: ";
const NESTED_LINE = "Ludic-Nested: ";
const ABSENT_LINE = "Ludic-Absent: ";
const NESTED_NOTE = "Folders in not_included are Git repositories of their own. Commit inside them to be able to go back.";
/** Git may turn line endings or run filters when it writes files. A checkpoint must give back the same bytes. */
const AS_IS = "* -text -eol -filter -ident -working-tree-encoding\n";

/** Going back must not erase the record of what was tried, or Ludic itself, so these stay as they are. */
const isRecord = (file) =>
  (file.startsWith("ludic/") && file !== "ludic/ludic.tuning.json") || INSTALLED_PATHS.some((p) => file === p || file.startsWith(`${p}/`));

/** The project folder as Git sees it. Projects may be a subfolder of a larger repository. */
function openProject(projectDir) {
  const dir = path.resolve(projectDir);
  if (!fs.existsSync(dir)) throw new Error(`There is no folder ${dir}.`);
  try {
    return { dir, prefix: runGit(dir, ["rev-parse", "--show-prefix"]).replace(/\n$/, "") };
  } catch (err) {
    if (!/not a git repository/i.test(err.message)) throw err;
    throw new Error(`${dir} is not in a Git repository, so there is nowhere to save checkpoints. Run "git init" there first.`);
  }
}

const listFiles = (text) => text.split("\0").filter(Boolean);

/** The name under which Git stores this content, or null when the file has just been deleted. */
function contentId(full, kind, buffer) {
  let fd;
  try {
    fd = fs.openSync(full, "r");
  } catch (err) {
    if (err.code === "ENOENT") return null;
    throw err;
  }
  try {
    const hash = crypto.createHash(kind).update(`blob ${fs.fstatSync(fd).size}\0`);
    for (let n; (n = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0; ) hash.update(buffer.subarray(0, n));
    return hash.digest("hex");
  } finally {
    fs.closeSync(fd);
  }
}

/** Saves the content of each file and returns the lines that describe them to Git. */
function saveContents(dir, files) {
  let regular = files.filter((f) => f.stat.isFile());
  // Git reads one name per line, and names in quotes follow C rules.
  const quote = (full) => (/[\r\n]|^"/.test(full) ? `"${full.replace(/[\\"]/g, "\\$&").replace(/\n/g, "\\n").replace(/\r/g, "\\r")}"` : full);
  // Most files are in storage already. Git would compress them all again before noticing.
  const kind = runGit(dir, ["rev-parse", "--show-object-format"]).trim();
  const buffer = Buffer.allocUnsafe(4 * 1024 * 1024);
  const found = new Map(regular.map((f) => [f, contentId(f.full, kind, buffer)]));
  regular = regular.filter((f) => found.get(f));
  const before = regular.map((f) => found.get(f));
  const missing = new Set(runGit(dir, ["cat-file", "--batch-check"], { input: before.map((id) => id + "\n").join("") }).split("\n").filter((l) => l.endsWith(" missing")).map((l) => l.split(" ")[0]));
  const unsaved = regular.filter((f, i) => missing.has(before[i]));
  const input = unsaved.map((f) => quote(f.full) + "\n").join("");
  const added = runGit(dir, ["hash-object", "-w", "--no-filters", "--stdin-paths"], { input, config: ["-c", "core.compression=1"] }).split("\n");
  const written = new Map(unsaved.map((f, i) => [f, added[i]]));
  const ids = regular.map((f, i) => written.get(f) ?? before[i]);
  const entries = ids.map((id, i) => [regular[i].stat.mode & 0o100 ? "100755" : "100644", id, regular[i].name]);
  for (const link of files.filter((f) => f.stat.isSymbolicLink())) {
    entries.push(["120000", runGit(dir, ["hash-object", "-w", "--stdin"], { input: fs.readlinkSync(link.full) }).trim(), link.name]);
  }
  return entries.map(([mode, id, name]) => `${mode} ${id}\t${name}\0`).join("");
}

const TRIES = 8;

/** Other programs may delete a file between listing and reading it. Nothing has been changed then, so try again. */
function createCheckpoint(project, label, options) {
  for (let left = TRIES; ; left -= 1) {
    try {
      return createOnce(project, label, options);
    } catch (err) {
      if (err.code !== "ENOENT" && !/could not open|unable to (stat|open|read)|No such file/i.test(err.message)) throw err;
      if (left <= 1) throw new Error(`Files kept disappearing while they were being saved, so nothing was saved or put back. Try again when no other program is writing to the project. (${err.message})`);
    }
  }
}

/** Files that Git ignores get in only through `alsoAdd`. `absent` names ignored files that must be gone after going back. */
function createOnce(project, label, { alsoAdd = [], absent = [] } = {}) {
  const { dir, prefix } = project;
  const { files, nested } = listProjectFiles(dir);
  const have = new Set(files.map((f) => f.name));
  for (const name of alsoAdd.filter((n) => !have.has(n))) {
    const full = path.join(dir, name);
    files.push({ name, full, stat: fs.lstatSync(full) });
  }
  const tree = withTempFolder((temp) => {
    const env = { GIT_INDEX_FILE: path.join(temp, "index") };
    runGit(dir, ["update-index", "-z", "--index-info"], { env, input: saveContents(dir, files) });
    return runGit(dir, ["write-tree"], { env }).trim();
  });
  const who = Object.fromEntries(["AUTHOR", "COMMITTER"].flatMap((r) => Object.entries(IDENTITY).map(([k, v]) => [`GIT_${r}_${k}`, v])));
  const text = label.replace(/\s+/g, " ").trim();
  // The folder is part of the record, because one repository may hold several games.
  const notes = `${FOLDER_LINE}${JSON.stringify(prefix)}\n${NESTED_LINE}${JSON.stringify(nested)}\n${ABSENT_LINE}${JSON.stringify(absent)}`;
  const commit = runGit(dir, ["commit-tree", tree, "-m", text, "-m", notes], { env: who }).trim();
  const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 17);
  const id = `CP-${stamp}-${crypto.randomBytes(3).toString("hex")}`;
  runGit(dir, ["update-ref", REF_ROOT + id, commit, ""]);
  return { id, label: text, nested };
}

const aboutNested = (nested) => (nested.length ? { not_included: nested, note: NESTED_NOTE } : {});

export function saveCheckpoint(projectDir, label) {
  if (!label || !String(label).trim()) throw new Error('A checkpoint needs a label, for example --label "jump feels right".');
  const { nested, ...saved } = createCheckpoint(openProject(projectDir), String(label));
  return { ...saved, ...aboutNested(nested) };
}

/** Every checkpoint in this repository, with the folder it covers. */
function allCheckpoints(project) {
  const format = "%(refname)%00%(creatordate:iso-strict)%00%(contents:subject)%00%(contents:body)";
  return runGit(project.dir, ["for-each-ref", "--sort=-refname", `--format=${format}%00%00`, REF_ROOT])
    .split("\0\0\n")
    .filter(Boolean)
    .map((entry) => entry.split("\0"))
    .map(([ref, saved_at, label, body]) => {
      const note = (line) => JSON.parse(body?.split("\n").find((l) => l.startsWith(line))?.slice(line.length) || "null");
      return { id: ref.slice(REF_ROOT.length), saved_at, label, folder: note(FOLDER_LINE), nested: note(NESTED_LINE) || [], absent: note(ABSENT_LINE) || [] };
    });
}

export function listCheckpoints(projectDir) {
  const project = openProject(projectDir);
  return allCheckpoints(project).filter((c) => c.folder === project.prefix).map(({ id, saved_at, label }) => ({ id, saved_at, label }));
}

function findCheckpoint(project, id) {
  const found = allCheckpoints(project).find((c) => c.id === id);
  if (!found) throw new Error(`There is no checkpoint "${id}". Run "ludic checkpoint-list" to see them.`);
  if (found.folder !== project.prefix) {
    throw new Error(`Checkpoint ${id} is for the folder "${found.folder || "."}" of this repository, not for this one. Nothing was changed.`);
  }
  return found;
}

/** Lists what differs between two checkpoints, with paths from the project folder. */
function differences(project, fromRef, toRef) {
  const parts = listFiles(runGit(project.dir, ["diff-tree", "-r", "--raw", "--no-renames", "-z", fromRef, toRef]));
  const changes = [];
  for (let i = 0; i + 1 < parts.length; i += 2) changes.push({ status: parts[i].split(" ").pop(), file: parts[i + 1] });
  return changes.filter((c) => !isRecord(c.file));
}

function isThere(full) {
  try {
    return Boolean(fs.lstatSync(full, { throwIfNoEntry: false }));
  } catch (err) {
    if (err.code === "ENOTDIR") return false;
    throw err;
  }
}

/** Which of these files the ignore rules in the folder cover right now. */
function ignoredNow(project, files) {
  if (!files.length) return [];
  return listFiles(runGit(project.dir, ["check-ignore", "--no-index", "-z", "--stdin"], { input: files.join("\0") + "\0", allow: [1] }));
}

/** Files that putting `files` back would replace or delete. They may be ignored by Git, and so not be saved yet. */
function filesInTheWay(project, files) {
  const found = new Set();
  const statOf = (file) => fs.lstatSync(path.join(project.dir, file), { throwIfNoEntry: false });
  const collect = (file) => {
    const stat = statOf(file);
    if (!stat) return;
    if (!stat.isDirectory()) return found.add(file);
    if (fs.existsSync(path.join(project.dir, file, ".git"))) {
      throw new Error(`${file} is a Git repository of its own and is in the way of a saved file. Move it first. Nothing was changed.`);
    }
    for (const name of fs.readdirSync(path.join(project.dir, file))) collect(`${file}/${name}`);
  };
  for (const file of files) {
    const parts = file.split("/");
    const blocked = parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join("/")).find((p) => statOf(p) && !statOf(p).isDirectory());
    collect(blocked || file);
  }
  return [...found];
}

function removeFiles(project, files) {
  for (const file of files) {
    const full = path.join(project.dir, file);
    fs.rmSync(full, { force: true });
    for (let at = path.dirname(full); at !== project.dir && fs.existsSync(at) && !fs.readdirSync(at).length; at = path.dirname(at)) fs.rmdirSync(at);
  }
}

/** Writes saved files into the project. A throwaway repository does it, so no setting can change their content. */
/** The file's permissions, or null when it is not a plain file. */
function modeOf(file) {
  try {
    const stat = fs.lstatSync(file);
    return stat.isFile() ? stat.mode : null;
  } catch {
    return null;
  }
}

/** Git writes files with the usual permissions. A file the user had made private stays so; only Git's executable bit is taken over. */
function keepModes(project, modes) {
  for (const [file, old] of modes) {
    const now = modeOf(path.join(project.dir, file));
    if (now !== null) fs.chmodSync(path.join(project.dir, file), (old & 0o666) | (now & 0o100 ? (old & 0o444) >> 2 : 0));
  }
}

function writeFiles(project, ref, files) {
  if (!files.length) return;
  const modes = files.map((file) => [file, modeOf(path.join(project.dir, file))]).filter(([, mode]) => mode !== null);
  withTempFolder((temp) => {
    const commit = runGit(project.dir, ["rev-parse", "--verify", ref]).trim();
    runGit(temp, ["init", "-q", "--template=", ...(commit.length === 64 ? ["--object-format=sha256"] : []), "."]);
    fs.mkdirSync(path.join(temp, ".git", "info"), { recursive: true });
    fs.writeFileSync(path.join(temp, ".git", "info", "attributes"), AS_IS);
    const env = { GIT_DIR: path.join(temp, ".git"), GIT_WORK_TREE: project.dir, GIT_OBJECT_DIRECTORY: gitPath(project.dir, "objects") };
    runGit(project.dir, ["read-tree", commit], { env });
    runGit(project.dir, ["checkout-index", "--force", "-z", "--stdin"], { env, input: files.join("\0") + "\0" });
  });
  keepModes(project, modes);
}

/** Puts the game back as it was. The present version is saved first, so this can be undone too. */
export function restoreCheckpoint(projectDir, id) {
  const project = openProject(projectDir);
  const checkpoint = findCheckpoint(project, id);
  const target = REF_ROOT + id;
  const label = `Before going back to ${id}`;
  let undo = createCheckpoint(project, label);
  const changes = differences(project, REF_ROOT + undo.id, target);
  const removable = changes.filter((c) => c.status === "D").map((c) => c.file);
  const restored = changes.filter((c) => c.status !== "D").map((c) => c.file);

  const inTheWay = filesInTheWay(project, restored);
  const saved = new Set(listFiles(runGit(project.dir, ["ls-tree", "-r", "-z", "--name-only", REF_ROOT + undo.id])));
  const unsaved = inTheWay.filter((file) => !saved.has(file));
  // Files that appear now and are ignored by the present rules would otherwise stay behind after an undo.
  const absent = ignoredNow(project, restored.filter((file) => !isThere(path.join(project.dir, file))));
  if (unsaved.length || absent.length) {
    runGit(project.dir, ["update-ref", "-d", REF_ROOT + undo.id]);
    undo = createCheckpoint(project, label, { alsoAdd: unsaved, absent });
  }

  const isRule = (file) => path.posix.basename(file) === ".gitignore";
  let kept = [];
  try {
    // The ignore rules go back first. Files that the saved game ignored, such as installed packages, were not part
    // of the checkpoint, so their absence from it does not mean that they should go.
    removeFiles(project, removable.filter(isRule));
    writeFiles(project, target, restored.filter(isRule));
    const others = removable.filter((file) => !isRule(file));
    const mustGo = new Set(checkpoint.absent);
    kept = ignoredNow(project, others).filter((file) => !mustGo.has(file));
    const stays = new Set(kept);
    removeFiles(project, others.filter((file) => !stays.has(file)));
    writeFiles(project, target, restored.filter((file) => !isRule(file)));
  } catch (err) {
    throw new Error(`Only part of the game was put back: ${err.message} To return to how it was before, fix that and run "ludic checkpoint-restore ${undo.id}".`);
  }
  const stays = new Set(kept);
  return {
    restored_to: id,
    files_restored: restored,
    files_removed: removable.filter((file) => !stays.has(file)),
    ...(kept.length ? { ignored_files_kept: kept } : {}),
    ...aboutNested([...new Set([...checkpoint.nested, ...undo.nested])]),
    undo_with: undo.id,
  };
}
