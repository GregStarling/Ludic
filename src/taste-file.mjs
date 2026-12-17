/**
 * The file that holds one person's taste, for all their games. It is private: it never lies in a game project,
 * and Ludic does not write it where Git would pick it up.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runGit } from "./git.mjs";
import { sha256, withFileLock, writeFileAtomic } from "./store.mjs";

export const TASTE_VERSION = "1.0.0";
export const ABOUT = ["feel", "look", "sound", "pacing", "difficulty", "controls", "camera", "story", "interface", "content", "other"];

const LISTS = ["entries", "waiting", "tests", "changes", "player_ids"];
const LETTERS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

/** IDs are random, so an ID in a shared project never points to an entry in another person's file. */
export const newId = (kind) => `${kind}-${Array.from({ length: 6 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join("")}`;

export const filled = (value) => typeof value === "string" && value.trim() !== "";

export function checkAbout(about) {
  if (!ABOUT.includes(about)) throw new Error(`Say what it is about with --about: ${ABOUT.join(", ")}.`);
  return about;
}

/** The real place of a file that may not exist yet. */
function realPlace(file) {
  if (fs.existsSync(file)) return fs.realpathSync(file);
  const dir = path.dirname(file);
  return dir === file ? file : path.join(realPlace(dir), path.basename(file));
}

/** Where the taste file is. Refuses a place inside a game project, because projects are shared. */
export function tasteFile() {
  const file = realPlace(path.resolve(process.env.LUDIC_TASTE || path.join(os.homedir(), ".ludic", "taste.json")));
  for (let dir = path.dirname(file); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, "ludic", "STATE.json"))) {
      throw new Error(`The taste file is private and must not lie in a game project, but ${file} is inside ${dir}. Set LUDIC_TASTE to a file outside your projects.`);
    }
    if (dir === path.dirname(dir)) return file;
  }
}

function refuseInGit(file) {
  let shared;
  try {
    const dir = path.dirname(file);
    shared = runGit(dir, ["rev-parse", "--is-inside-work-tree"]).trim() === "true" && !runGit(dir, ["check-ignore", "--", file], { allow: [1] });
  } catch {
    return; // Not in a repository, or no Git here.
  }
  if (shared) throw new Error(`${file} is in a Git repository that does not ignore it, so your private taste could be shared with others. Add it to .gitignore, or set LUDIC_TASTE to a file elsewhere. Nothing was saved.`);
}

const emptyTaste = () => ({
  about: "One person's taste in games, for Ludic. Private. See \"ludic taste\".",
  schema_version: TASTE_VERSION,
  ...Object.fromEntries(LISTS.map((name) => [name, []])),
});

function parseTaste(raw, file) {
  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    throw new Error(`${file} is not valid JSON (${err.message}). Repair it by hand. Nothing was changed.`);
  }
  if (data?.schema_version !== TASTE_VERSION) throw new Error(`${file} has format ${data?.schema_version ?? "unknown"}, and this version of Ludic reads ${TASTE_VERSION}. Nothing was changed.`);
  for (const name of LISTS) {
    if (!Array.isArray(data[name] ??= [])) throw new Error(`In ${file}, "${name}" must be a list. Nothing was changed.`);
  }
  return data;
}

export function loadTaste() {
  const file = tasteFile();
  return fs.existsSync(file) ? parseTaste(fs.readFileSync(file, "utf8"), file) : emptyTaste();
}

/** Reads, changes and saves the file as one step. Nothing is saved when `change` throws. */
export function updateTaste(change) {
  const file = tasteFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  refuseInGit(file);
  return withFileLock(path.join(path.dirname(file), `.${path.basename(file)}.lock`), "the taste file", () => {
    const raw = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
    const data = raw === null ? emptyTaste() : parseTaste(raw, file);
    const result = change(data);
    writeFileAtomic(file, `${JSON.stringify(data, null, 2)}\n`, {
      mode: 0o600,
      beforeReplace: () => {
        const now = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
        if ((now === null) !== (raw === null) || (now !== null && sha256(now) !== sha256(raw))) throw new Error("The taste file was changed by another program at the same moment. Nothing was saved. Try again.");
      },
    });
    return result;
  });
}

/** Only entries that the person confirmed, or cast as a blind vote, and that still hold. */
export const activeEntries = (data) => data.entries.filter((e) => e.status === "active" && e.confirmed?.at);
