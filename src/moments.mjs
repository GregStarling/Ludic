/** Pictures and states that a running game sent: at each win, failure and hesitation, and when somebody asked for one. */

import fs from "node:fs";
import path from "node:path";
import { keepOutOfGit } from "./private-folders.mjs";
import { getLudicDir } from "./state.mjs";
import { writeFileAtomic, writeJsonAtomic } from "./store.mjs";

/** The oldest go first. People who want to keep one copy it, or save a checkpoint of their evidence. */
const MAX_MOMENTS = 300;
const PICTURE = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+=*)$/;
const MOMENT_FILE = /^\d{9}-[a-z0-9_-]{1,40}\.(json|png|jpg|webp)$/;
const SESSION_FOLDER = /^[A-Za-z0-9_-]{1,80}$/;
const STARTS = { png: "89504e47", jpeg: "ffd8ff", webp: "52494646" };

export const momentsDir = (projectDir) => path.join(getLudicDir(projectDir), "moments");
const plainName = (text, fallback) => String(text ?? "").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || fallback;

/** What the game sent as a picture, or null when it is not one. */
function readPicture(url) {
  const found = typeof url === "string" ? url.match(PICTURE) : null;
  if (!found) return null;
  const bytes = Buffer.from(found[2], "base64");
  if (!bytes.toString("hex", 0, 4).startsWith(STARTS[found[1]])) return null;
  return { bytes, ext: found[1] === "jpeg" ? "jpg" : found[1] };
}

/** Saves one moment and returns its files, as paths inside the project. */
export function saveMoment(projectDir, session, snapshot) {
  const root = momentsDir(projectDir);
  const folder = folderOf(projectDir, session.session_id);
  keepOutOfGit(projectDir, "moments");
  fs.mkdirSync(folder, { recursive: true });
  const time = Number.isFinite(snapshot.t_ms) ? Math.min(Math.max(0, Math.round(snapshot.t_ms)), 999_999_999) : 0;
  const label = plainName(snapshot.label, "snapshot").toLowerCase().slice(0, 34);
  let name = `${String(time).padStart(9, "0")}-${label}`;
  for (let i = 2; fs.existsSync(path.join(folder, `${name}.json`)); i += 1) name = `${String(time).padStart(9, "0")}-${label}-${i}`;
  const picture = readPicture(snapshot.screenshot_data_url);
  const rel = (file) => path.relative(projectDir, path.join(folder, file)).split(path.sep).join("/");
  const record = {
    session_id: session.session_id,
    ...(session.tester ? { tester: session.tester } : {}),
    source: session.source,
    saved_at: new Date().toISOString(),
    t_ms: time,
    label: snapshot.label ?? null,
    variant: snapshot.variant ?? null,
    state: snapshot.state ?? null,
    picture: picture ? rel(`${name}.${picture.ext}`) : null,
    ...(picture ? {} : { no_picture: String(snapshot.no_picture ?? "The game sent no picture.").slice(0, 300) }),
  };
  if (picture) writeFileAtomic(path.join(folder, `${name}.${picture.ext}`), picture.bytes);
  writeJsonAtomic(path.join(folder, `${name}.json`), record);
  removeOldest(root);
  return { file: rel(`${name}.json`), ...record };
}

const folderOf = (projectDir, sessionId) => path.join(momentsDir(projectDir), plainName(sessionId, "session"));

/** Puts the player's code into the moments saved before they said who plays, so that a search for the code finds them. */
export function nameTester(projectDir, sessionId, tester) {
  const folder = folderOf(projectDir, sessionId);
  if (!fs.existsSync(folder)) return;
  for (const name of fs.readdirSync(folder).filter((n) => MOMENT_FILE.test(n) && n.endsWith(".json"))) {
    const file = path.join(folder, name);
    const { session_id, ...record } = JSON.parse(fs.readFileSync(file, "utf8"));
    writeJsonAtomic(file, { session_id, ...record, tester, source: "human" });
  }
}

/** Deletes the pictures and states of one session. */
export function forgetMoments(projectDir, sessionId) {
  fs.rmSync(folderOf(projectDir, sessionId), { recursive: true, force: true });
}

/** Every saved moment, newest first. */
export function listMoments(projectDir) {
  const root = momentsDir(projectDir);
  if (!fs.existsSync(root)) return [];
  const found = [];
  for (const session of fs.readdirSync(root, { withFileTypes: true })) {
    if (!session.isDirectory() || !SESSION_FOLDER.test(session.name)) continue;
    for (const name of fs.readdirSync(path.join(root, session.name))) {
      if (!MOMENT_FILE.test(name) || !name.endsWith(".json")) continue;
      const full = path.join(root, session.name, name);
      try {
        found.push({ file: path.relative(projectDir, full).split(path.sep).join("/"), ...JSON.parse(fs.readFileSync(full, "utf8")) });
      } catch {
        // Being written at this moment, or removed.
      }
    }
  }
  return found.sort((a, b) => String(b.saved_at).localeCompare(String(a.saved_at)) || b.t_ms - a.t_ms);
}

function removeOldest(root) {
  const moments = fs.readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && SESSION_FOLDER.test(d.name))
    .flatMap((d) => fs.readdirSync(path.join(root, d.name)).filter((n) => MOMENT_FILE.test(n) && n.endsWith(".json")).map((n) => path.join(root, d.name, n)));
  if (moments.length <= MAX_MOMENTS) return;
  const age = new Map(moments.map((file) => [file, fs.statSync(file).mtimeMs]));
  for (const file of moments.sort((a, b) => age.get(a) - age.get(b)).slice(0, moments.length - MAX_MOMENTS)) {
    for (const ext of ["json", "png", "jpg", "webp"]) fs.rmSync(file.replace(/json$/, ext), { force: true });
    if (!fs.readdirSync(path.dirname(file)).length) fs.rmdirSync(path.dirname(file));
  }
}

/** Where a picture is on disk, or null for anything that is not one of these files. */
export function findMomentPicture(projectDir, rel) {
  const [session, name, ...rest] = String(rel).split("/");
  if (rest.length || !SESSION_FOLDER.test(session) || !MOMENT_FILE.test(name ?? "") || name.endsWith(".json")) return null;
  const file = path.join(momentsDir(projectDir), session, name);
  return fs.existsSync(file) && fs.lstatSync(file).isFile() ? file : null;
}
