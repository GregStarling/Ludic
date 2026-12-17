/**
 * Safe storage for project records: one writer at a time, whole-file replacement,
 * and detection of changes made by someone else since a file was read.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { engineTuningPath } from "./tuning-path.mjs";

const LOCK_NAME = ".state.lock";
const LOCK_TIMEOUT_MS = 30_000;
const STEAL_GUARD_MAX_AGE_MS = 10_000;
const UNREADABLE_LOCK_MAX_AGE_MS = 3_000;
const TEMP_FILE = /^\..+\.(\d+)\.[0-9a-f-]{36}\.tmp$/;

/** Locks this process already holds, so nested record updates do not wait on themselves. */
const heldLocks = new Set();

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function readOrNull(filePath) {
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch (err) {
    if (err.code === "ENOENT") return null;
    throw err;
  }
}

function isProcessGone(pid) {
  try {
    process.kill(pid, 0);
    return false;
  } catch (err) {
    return err.code === "ESRCH";
  }
}

function isAbandoned(lockPath, raw) {
  let owner;
  try {
    owner = JSON.parse(raw);
  } catch {
    const stat = fs.statSync(lockPath, { throwIfNoEntry: false });
    return Boolean(stat) && Date.now() - stat.mtimeMs > UNREADABLE_LOCK_MAX_AGE_MS;
  }
  return owner.host === os.hostname() && Number.isInteger(owner.pid) && isProcessGone(owner.pid);
}

const tempPathFor = (filePath) =>
  path.join(path.dirname(filePath), `.${path.basename(filePath)}.${process.pid}.${crypto.randomUUID()}.tmp`);

/** Creates the lock with its owner already inside, so a crash cannot leave an unreadable one. */
function tryCreateLock(lockPath, token) {
  const temp = tempPathFor(lockPath);
  fs.writeFileSync(temp, token, { flag: "wx" });
  try {
    fs.linkSync(temp, lockPath);
    return true;
  } catch (err) {
    if (err.code === "EEXIST") return false;
    // Some drives (such as exFAT) have no hard links.
    try {
      fs.writeFileSync(lockPath, token, { flag: "wx" });
      return true;
    } catch (second) {
      if (second.code === "EEXIST") return false;
      throw second;
    }
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

/** Deletes unfinished files left by processes that were killed. Call only while holding the lock. */
function removeLeftovers(projectDir) {
  const ludicDir = path.join(path.resolve(projectDir), "ludic");
  const tuningDir = path.dirname(engineTuningPath(projectDir));
  for (const dir of new Set([ludicDir, path.join(ludicDir, "playtests"), path.join(ludicDir, "checks"), path.join(ludicDir, "options"), tuningDir])) {
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      const match = TEMP_FILE.exec(name);
      // Outside ludic/, touch only the one file Ludic writes there.
      if (!match || (!dir.startsWith(ludicDir) && !name.startsWith(".ludic.tuning.json."))) continue;
      if (isProcessGone(Number(match[1]))) fs.rmSync(path.join(dir, name), { force: true });
    }
  }
}

/** Projects that share one STATE.json through a link must also share its lock. */
function lockPathFor(ludicDir) {
  const statePath = path.join(ludicDir, "STATE.json");
  const dir = fs.existsSync(statePath) ? path.dirname(fs.realpathSync(statePath)) : fs.realpathSync(ludicDir);
  return path.join(dir, LOCK_NAME);
}

/** Removes a lock left by a crashed process. The guard stops two waiters removing a newer lock. */
function clearAbandonedLock(lockPath) {
  const seen = readOrNull(lockPath);
  if (seen === null || !isAbandoned(lockPath, seen)) return;
  const guardPath = `${lockPath}.recover`;
  try {
    fs.closeSync(fs.openSync(guardPath, "wx"));
  } catch (err) {
    if (err.code !== "EEXIST") throw err;
    const guard = fs.statSync(guardPath, { throwIfNoEntry: false });
    if (guard && Date.now() - guard.mtimeMs > STEAL_GUARD_MAX_AGE_MS) fs.rmSync(guardPath, { force: true });
    return;
  }
  try {
    if (readOrNull(lockPath) === seen) fs.rmSync(lockPath, { force: true });
  } finally {
    fs.rmSync(guardPath, { force: true });
  }
}

/**
 * Runs a synchronous function while holding a lock file. `what` names the thing that is being updated.
 * Throws, rather than writing, if the lock cannot be taken in time.
 */
export function withFileLock(lockPath, what, fn, { timeoutMs = LOCK_TIMEOUT_MS } = {}) {
  if (heldLocks.has(lockPath)) return fn();

  const token = JSON.stringify({ pid: process.pid, host: os.hostname(), id: crypto.randomUUID() });
  const deadline = Date.now() + timeoutMs;
  while (!tryCreateLock(lockPath, token)) {
    clearAbandonedLock(lockPath);
    if (Date.now() > deadline) {
      throw new Error(
        `Nothing was saved: another process is still updating ${what} (lock: ${lockPath}). ` +
          "Try again, or delete that file if no other Ludic process is running."
      );
    }
    sleep(5 + Math.floor(Math.random() * 20));
  }

  heldLocks.add(lockPath);
  try {
    return fn();
  } finally {
    heldLocks.delete(lockPath);
    if (readOrNull(lockPath) === token) fs.rmSync(lockPath, { force: true });
  }
}

/** Runs a synchronous function while holding the project's record lock. */
export function withProjectLock(projectDir, fn, options) {
  const ludicDir = path.join(path.resolve(projectDir), "ludic");
  if (!fs.existsSync(ludicDir)) return fn();
  const lockPath = lockPathFor(ludicDir);
  if (heldLocks.has(lockPath)) return fn();
  return withFileLock(lockPath, "this project", () => {
    removeLeftovers(projectDir);
    return fn();
  }, options);
}

/** What this process last wrote to each file, so undoing never removes another program's newer version. */
const ownWrites = new Map();
let writeCount = 0;

/**
 * Replaces a file in one step, so a reader never sees a half-written version.
 * `beforeReplace` runs at the last moment and can stop the write by throwing. `mode` is for a new file.
 */
export function writeFileAtomic(filePath, content, { beforeReplace, mode } = {}) {
  let target = path.resolve(filePath);
  if (fs.existsSync(target)) {
    target = fs.realpathSync(target);
    fs.accessSync(target, fs.constants.W_OK);
    mode = fs.statSync(target).mode & 0o777;
  }
  const temp = tempPathFor(target);
  try {
    const fd = fs.openSync(temp, "wx", mode);
    try {
      if (mode !== undefined) fs.fchmodSync(fd, mode);
      fs.writeFileSync(fd, content, "utf8");
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    beforeReplace?.();
    fs.renameSync(temp, target);
  } catch (err) {
    fs.rmSync(temp, { force: true });
    throw err;
  }
  writeCount += 1;
  ownWrites.set(path.resolve(filePath), { hash: sha256(content), order: writeCount });
}

export function writeJsonAtomic(filePath, data) {
  writeFileAtomic(filePath, JSON.stringify(data, null, 2) + "\n");
}

/**
 * Runs a function that writes several files with writeFileAtomic. If it fails, puts them back as they were.
 * A file that another program changed since is left alone.
 */
export function undoOnFailure(files, fn) {
  const start = writeCount;
  const before = files.map((file) => [file, fs.existsSync(file) ? fs.readFileSync(file) : null]);
  try {
    return fn();
  } catch (err) {
    const stuck = [];
    for (const [file, content] of before) {
      try {
        const own = ownWrites.get(path.resolve(file));
        if (!own || own.order <= start || !fs.existsSync(file) || sha256(fs.readFileSync(file)) !== own.hash) continue;
        if (content === null) fs.rmSync(file, { force: true });
        else writeFileAtomic(file, content);
      } catch {
        stuck.push(file);
      }
    }
    if (stuck.length) throw new Error(`${err.message} These files were changed and could not be put back: ${stuck.join(", ")}`);
    throw err;
  }
}

export function sha256(content) {
  return crypto.createHash("sha256").update(content).digest("hex");
}
