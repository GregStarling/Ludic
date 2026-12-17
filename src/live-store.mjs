/**
 * Live play data on disk, so that it is still there after Studio or the computer stops.
 * Each session is one file in ludic/playtests/live/. It is an ordinary play file that "ludic playtest-ingest" reads.
 */

import fs from "node:fs";
import path from "node:path";
import { keepOutOfGit } from "./private-folders.mjs";
import { getLudicDir } from "./state.mjs";
import { sha256 } from "./store.mjs";

const WRITE_MS = 1_000;
/** Older sessions stay on disk, but Studio no longer shows them as live. */
const SHOW_MS = 7 * 24 * 60 * 60 * 1_000;
const MAX_FILE_BYTES = 64 * 1024 * 1024;
/** A temporary file whose name never ends in .json, so a half-written one is never read. This does not wait for the disk
 * as writeJsonAtomic does, because that would stop Studio for seconds when many people play. At worst, a power cut costs a session its last seconds. */
function write(file, data) {
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(data));
  fs.renameSync(`${file}.tmp`, file);
}
const NAME = /^[a-z0-9-]{1,80}-[a-f0-9]{12}\.json$/;

export const liveDir = (projectDir) => path.join(getLudicDir(projectDir), "playtests", "live");

/** A file name from any session ID. The ID itself can hold anything, so part of its fingerprint makes the name safe and unique. */
const fileOf = (key) => `${key.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "session"}-${sha256(key).slice(0, 12)}.json`;

/**
 * check() throws when the project's folders may not be written. onProblem gets the reason when saving fails, and null when it works again.
 */
export function createLiveStore(projectDir, { game, check, onProblem = () => {} }) {
  const changed = new Map();
  let timer = null;
  let retrying = false;

  function flush() {
    clearTimeout(timer);
    timer = null;
    retrying = false;
    if (!changed.size) return;
    try {
      check();
      keepOutOfGit(projectDir, "playtests");
      fs.mkdirSync(liveDir(projectDir), { recursive: true });
      for (const [key, { source, first, session }] of changed) {
        write(path.join(liveDir(projectDir), fileOf(key)), { schema_version: "1.2.0", source, game, live: { key, first }, sessions: [session] });
        changed.delete(key);
      }
      onProblem(null);
    } catch (err) {
      onProblem(err.message);
      // Tried again until it works, so the last play of a session is not left waiting for more play.
      timer = setTimeout(flush, WRITE_MS * 5);
      timer.unref?.();
      retrying = true;
    }
  }

  return {
    /** Remembers to save this session. It is written at most a second later. */
    save(key, entry) {
      changed.set(key, entry);
      // New play is saved as soon as ever, also while a failed save waits to be tried again.
      if (retrying) {
        clearTimeout(timer);
        timer = null;
        retrying = false;
      }
      timer ??= setTimeout(flush, WRITE_MS);
    },
    flush,
    forget(key) {
      changed.delete(key);
      if (!changed.size) onProblem(null);
      check();
      fs.rmSync(path.join(liveDir(projectDir), fileOf(key)), { force: true });
    },
    /** The sessions of the last days, the newest first. A file that cannot be read is left alone. */
    load(limit) {
      const dir = liveDir(projectDir);
      if (!fs.existsSync(dir)) return [];
      check();
      const files = fs.readdirSync(dir)
        .filter((name) => NAME.test(name))
        .map((name) => ({ name, stat: fs.lstatSync(path.join(dir, name)) }))
        .filter(({ stat }) => stat.isFile() && stat.size < MAX_FILE_BYTES && Date.now() - stat.mtimeMs < SHOW_MS)
        .sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs)
        .slice(0, limit);
      const found = [];
      for (const { name } of files) {
        try {
          const { source, live, sessions } = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));
          if (typeof live?.key === "string" && fileOf(live.key) === name && Array.isArray(sessions?.[0]?.events)) found.push([live.key, { source, first: live.first ?? 0, session: sessions[0] }]);
        } catch {
          // Being written by another Studio, or damaged.
        }
      }
      return found;
    },
  };
}
