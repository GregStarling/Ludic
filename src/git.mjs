/**
 * Reads and writes a project's Git storage without touching the user's branch, staging area or files.
 * A downloaded project can bring Git settings that start programs, so none of those settings are followed.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const SAFE_ENV = { GIT_OPTIONAL_LOCKS: "0", GIT_NO_LAZY_FETCH: "1", GIT_ALLOW_PROTOCOL: "none", GIT_TERMINAL_PROMPT: "0" };
const SAFE_CONFIG = ["-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null"];

/** `allow` lists other exit codes that are an answer and not a failure. */
export function runGit(cwd, args, { input, env, config = [], allow = [] } = {}) {
  const options = { cwd, input, env: { ...process.env, ...SAFE_ENV, ...env }, maxBuffer: 1024 * 1024 * 1024 };
  const res = spawnSync("git", [...SAFE_CONFIG, ...config, ...args], options);
  if (res.error) throw new Error(`Git could not be started: ${res.error.message}`);
  if (res.status !== 0 && !allow.includes(res.status)) {
    throw new Error(`Git could not complete "${args[0]}": ${res.stderr.toString().trim()}`);
  }
  return res.stdout.toString();
}

const lines0 = (text) => text.split("\0").filter(Boolean);

/** Settings that switch off the file filters a repository defines itself. The user's own, such as Git LFS, stay on. */
function withoutOwnFilters(dir) {
  const found = runGit(dir, ["config", "--show-scope", "-z", "--get-regexp", "^filter\\."], { allow: [1] }).split("\0");
  const mine = new Map();
  const theirs = new Set();
  for (let i = 0; i + 1 < found.length; i += 2) {
    const end = found[i + 1].indexOf("\n");
    const key = end < 0 ? found[i + 1] : found[i + 1].slice(0, end);
    if (["local", "worktree"].includes(found[i])) theirs.add(key);
    else mine.set(key, end < 0 ? "true" : found[i + 1].slice(end + 1));
  }
  return [...theirs].flatMap((key) => {
    if (/[=\n]/.test(key)) throw new Error(`This repository has a file filter with an unsafe name: ${JSON.stringify(key)}`);
    return ["-c", `${key}=${mine.get(key) ?? (key.endsWith(".required") ? "false" : "")}`];
  });
}

/** Paths, from the top of the repository, that differ from the last commit. Submodules are not looked into. */
export function changedPaths(dir) {
  const args = ["status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all", "--ignore-submodules=dirty", "--", "."];
  return lines0(runGit(dir, args, { config: withoutOwnFilters(dir) })).map((line) => line.slice(3));
}

/** Paths from `dir` that differ from `commit`, new files included. Submodules are not looked into. */
export function pathsChangedSince(dir, commit) {
  // The commit comes from a project file, and Git would read "--output=..." as an option.
  if (!/^[0-9a-f]{40,64}$/.test(commit)) throw new Error(`${JSON.stringify(commit)} is not a commit.`);
  const changed = runGit(dir, ["diff", "--name-only", "-z", "--no-renames", "--relative", "--ignore-submodules=dirty", commit, "--", "."], { config: withoutOwnFilters(dir) });
  const added = runGit(dir, ["ls-files", "-z", "--others", "--exclude-standard", "--", "."]);
  return [...new Set([...lines0(changed), ...lines0(added)])].filter((name) => !OWN_TEMPORARY.test(name));
}

/** Ludic's lock and half-written records. They come and go while other agents work. */
const OWN_TEMPORARY = /(^|\/)(ludic\/\.+state\.lock[^/]*|ludic\/\.promoting\.json|\.[^/]+\.\d+\.[0-9a-f-]{36}\.tmp)$/;

/**
 * The files of a project that Git tracks or would track, as they are on disk, with paths from `dir`.
 * `nested` names the folders that are repositories of their own, and `checkouts` other working copies
 * of a repository (git worktree), which are not part of the game.
 */
export function listProjectFiles(dir) {
  const files = [];
  const nested = [];
  const checkouts = [];
  const names = lines0(runGit(dir, ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", "."]));
  for (const name of new Set(names.map((n) => n.replace(/\/$/, "")))) {
    if (OWN_TEMPORARY.test(name)) continue;
    const full = path.join(dir, name);
    const stat = fs.lstatSync(full, { throwIfNoEntry: false });
    if (!stat) continue;
    if (!stat.isDirectory()) files.push({ name, full, stat });
    else {
      const git = fs.statSync(path.join(full, ".git"), { throwIfNoEntry: false });
      if (git) (git.isFile() && /[\\/]worktrees[\\/]/.test(fs.readFileSync(path.join(full, ".git"), "utf8")) ? checkouts : nested).push(name);
    }
  }
  return { files, nested, checkouts };
}

export function withTempFolder(fn) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-git-"));
  try {
    return fn(temp);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

/** The path of something inside the repository's own storage. */
export const gitPath = (dir, name) => path.resolve(dir, runGit(dir, ["rev-parse", "--git-path", name]).replace(/\n$/, ""));
