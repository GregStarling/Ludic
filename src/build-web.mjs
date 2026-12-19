/** Builds of web games: the project's own files, or what the game's own build step made from them. */

import fs from "node:fs";
import path from "node:path";
import { findBrowser, openWebGame } from "./browser.mjs";
import { DRIVE_FILE, copyBuild, isDir } from "./build.mjs";
import { INSTALLED_PATHS } from "./install.mjs";
import { slashed } from "./places.mjs";
import { listGameFiles } from "./probe.mjs";
import { EMPTY_SLOT, STAMP_FILE } from "./release-check.mjs";
import { writeJsonAtomic } from "./store.mjs";
import { contentRefusal, gameFileRefusal, parseServeOptions } from "./studio-guard.mjs";
import { findTuningFiles, resolveTuningPath } from "./tuning-path.mjs";

const TUNING = "ludic.tuning.json";
const SLOT = new RegExp(`(["'\`])${EMPTY_SLOT}\\1`, "g");
const CODE = /\.(m?js|cjs|html?)$/i;
/** Files for making the game, which no player needs. */
const NOT_FOR_PLAYERS = /(^|\/)(package(-lock)?\.json|pnpm-lock\.yaml|yarn\.lock|tsconfig[^/]*\.json|jsconfig\.json|[^/]+\.config\.(m?js|cjs|ts|json)|license[^/]*\.txt)$|\.(test|spec)\.\w+$|(^|\/)(tests?|__tests__)\/|\.md$/i;
/** The licence of a library copied into vendor/ (LUDIC-M20). Its terms ask that it travel with every copy of the game. */
const VENDOR_LICENCE = /^vendor\/(.+\/)?(licen[cs]e|copying|notice)(\.(txt|md))?$/i;

function readPackage(root) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  } catch {
    return {};
  }
}

export async function prepare({ root, from }) {
  findBrowser();
  if (from === undefined && readPackage(root).scripts?.build) {
    throw new Error('This game has a build step of its own (the "build" script in package.json). Run that first, then name the folder that it makes, for example: ludic build --from dist');
  }
  const source = from === undefined ? root : path.resolve(root, from);
  if (!isDir(source)) throw new Error(`There is no folder ${from}. Run the game's own build step first.`);
  if (!fs.existsSync(path.join(source, "index.html"))) throw new Error(`There is no index.html in ${from ?? "the project folder"}, so no browser could open the game.`);
  return { source };
}

/** Every file below a folder that another tool made. */
function listAll(dir, at = "") {
  return fs.readdirSync(path.join(dir, at), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listAll(dir, path.join(at, e.name)) : [path.join(at, e.name)]));
}

export async function make({ root, out, release, from, serve, tools: { source }, stamp, notes }) {
  const allowed = parseServeOptions(serve);
  const real = fs.realpathSync(source);
  const unknown = new Set();
  const refused = [];
  const isPart = (rel) => {
    const name = path.posix.basename(rel);
    if (name === STAMP_FILE || name === DRIVE_FILE || name === TUNING || rel.startsWith("ludic-builds/")) return false;
    return from !== undefined || VENDOR_LICENCE.test(rel) || !(NOT_FOR_PLAYERS.test(rel) || INSTALLED_PATHS.some((p) => rel === p || rel.startsWith(`${p}/`)));
  };
  if (from !== undefined) {
    const newest = (dir, files) => Math.max(0, ...files.map((f) => fs.statSync(path.join(dir, f)).mtimeMs));
    const own = listGameFiles(root).filter((f) => !path.join(root, f).startsWith(source + path.sep));
    if (source !== root && newest(root, own) > newest(source, listAll(source))) notes.push(`The game has files that are newer than everything in ${from}. If its own build step did not run since, this build holds an older game than its stamp says.`);
  }
  for (const file of from === undefined ? listGameFiles(source) : listAll(source)) {
    const rel = slashed(file);
    const full = path.join(source, file);
    if (!isPart(rel) || rel.split("/").some((part) => part.startsWith("."))) continue;
    if (!fs.realpathSync(full).startsWith(real + path.sep)) {
      refused.push(`${rel} (it is a link to a file outside the project)`);
      continue;
    }
    const refusal = VENDOR_LICENCE.test(rel) ? null : gameFileRefusal(rel, allowed);
    if (refusal) {
      if (/does not know this type/.test(refusal)) unknown.add(path.extname(rel) || rel);
      else refused.push(rel);
      continue;
    }
    if (contentRefusal(full, rel, allowed)) {
      refused.push(`${rel} (it seems to hold a private key or an access token)`);
      continue;
    }
    fs.mkdirSync(path.dirname(path.join(out, file)), { recursive: true });
    fs.copyFileSync(full, path.join(out, file), fs.constants.COPYFILE_FICLONE);
  }
  if (unknown.size) notes.push(`Left out, because Ludic does not know these types of file: ${[...unknown].join(", ")}. If the game needs them, add --serve "${[...unknown][0]}".`);
  if (refused.length) notes.push(`Left out: ${refused.slice(0, 10).join(", ")}${refused.length > 10 ? ` and ${refused.length - 10} more` : ""}.`);

  // A release has its values in the stamp, so a changed tuning file cannot do anything.
  const tuning = resolveTuningPath(root);
  if (!release && findTuningFiles(root).includes(tuning)) {
    const to = path.join(out, path.relative(root, tuning));
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(tuning, to);
  }
  if (!writeSlot(out, SLOT, stamp)) {
    throw new Error("Ludic's runtime (ludic-runtime.js) is not in this game, so Ludic could neither test it nor keep tuning controls out of a release. Copy runtime/web/ludic-runtime.js into the game and use it, as the handbook describes in LUDIC-M08.");
  }
  fs.mkdirSync(path.join(out, "ludic"), { recursive: true });
  writeJsonAtomic(path.join(out, "ludic", STAMP_FILE), stamp);
}

/** The stamp as a text inside code. "<" would end a script that is inside a page. */
const asText = (stamp) => JSON.stringify(JSON.stringify(stamp)).replace(/</g, "\\u003c");

function writeSlot(dir, pattern, stamp) {
  let written = 0;
  for (const file of listAll(dir).filter((f) => CODE.test(f))) {
    const full = path.join(dir, file);
    const code = fs.readFileSync(full, "utf8");
    const next = code.replaceAll(pattern, () => asText(stamp));
    if (next === code) continue;
    fs.writeFileSync(full, next);
    written += 1;
  }
  return written;
}

export async function makeTwin({ out, twin, stamp, drive }) {
  copyBuild(out, twin);
  writeSlot(twin, asText({ ...stamp, capture: false }), stamp);
  writeJsonAtomic(path.join(twin, "ludic", STAMP_FILE), stamp);
  if (drive) writeJsonAtomic(path.join(twin, DRIVE_FILE), drive);
}

export const play = ({ twin, window, timeoutMs }) => openWebGame(twin, { window, timeoutMs });

export async function watch({ out, watchMs }) {
  const { problem, errors, missing, opened } = await openWebGame(out, { watchMs });
  return { problem: problem ?? (opened ? null : "the browser did not open it"), errors, missing };
}
