/**
 * Looks at a finished build, the way players would get it, for controls and addresses that belong to its makers.
 */

import fs from "node:fs";
import path from "node:path";
import { slashed } from "./places.mjs";
import { readPrivacyDeclaration } from "./privacy.mjs";

export const STAMP_FILE = "ludic.build.json";
export const DRIVE_FILE = "ludic.drive.json";
/** In the web runtime, until "ludic build" replaces it. Split, so a search for it does not find this file. */
export const EMPTY_SLOT = ["LUDIC", "BUILD", "SLOT"].join("_");
/** The Unity and Unreal bridges hold one of these two texts, depending on how they were compiled. */
const DEVELOPMENT_MARK = "LUDIC_MODE_DEVELOPMENT";
const RELEASE_MARK = "LUDIC_MODE_RELEASE";

const CHUNK = 8 * 1024 * 1024;
const OVERLAP = 512;
/** With a port it is a server that somebody runs. Without one, libraries use it as a placeholder, so that is only a note. */
const LOCAL_HOST = "//(?:localhost|127\\.0\\.0\\.1|0\\.0\\.0\\.0|\\[::1\\]|192\\.168\\.\\d{1,3}\\.\\d{1,3}|10\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}|172\\.(?:1[6-9]|2\\d|3[01])\\.\\d{1,3}\\.\\d{1,3})";
const LOCAL_ADDRESS = new RegExp(`(?:(?:https?|wss?):)?${LOCAL_HOST}:\\d{2,5}`, "i");
const LOCAL_NAME = new RegExp(`(?:https?|wss?):${LOCAL_HOST}(?![\\w.:-])`, "i");
const PACKED = /\.(zip|gz|br|pak|ucas|utoc|bundle|unityweb|apk|aab|ipa|7z)$/i;
/** Services that send what players do, or their crashes, to someone. Found in the game's own files. */
const PLAYER_DATA = /google-analytics\.com|googletagmanager\.com|GameAnalytics|firebase[-/]analytics|Unity\.Services\.Analytics|api\.mixpanel\.com|amplitude\.com|@amplitude\/|posthog|sentry\.io|sentry-cdn\.com|@sentry\/|cdn\.mxpnl\.com|plausible\.io|(?:api|cdn)\.segment\.(?:io|com)|playfabapi\.com/i;
/** Ways a web game sends data to a server of its own, with the address when it is written out. */
const SENDS = /(?:sendBeacon|new\s+WebSocket)\s*\(\s*(?:"[^"\n]{0,200}"|'[^'\n]{0,200}'|`[^`\n]{0,200}`)?/;
/** Program files of such services, which Unity keeps beside its own. */
const PLAYER_DATA_FILE = /(^|\/)(Unity\.Services\.Analytics[^/]*|Sentry[^/]*|GameAnalytics[^/]*)\.dll$/i;

const GODOT_PACK = {
  stamp: /"source_tree":[^{}]{0,600}?"release":\s*(?:true|false)[^{}]{0,100}/,
  variants: /"active_variant":\s*"/,
  play: /"play_data":\s*true/,
};

function listFiles(root) {
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) files.push({ full, rel: slashed(path.relative(root, full)), size: fs.statSync(full).size });
    }
  };
  walk(root);
  return files;
}

/** The first match of each pattern in a file of any size. Programs keep texts with one or with two bytes for each letter. */
function search(file, patterns) {
  const found = {};
  const fd = fs.openSync(file, "r");
  try {
    const buffer = Buffer.alloc(CHUNK);
    for (let at = 0, size; (size = fs.readSync(fd, buffer, 0, CHUNK, at)) > 0; at += Math.max(1, size - OVERLAP)) {
      const bytes = buffer.subarray(0, size);
      const texts = [bytes.toString("latin1")];
      if (bytes.includes(0)) texts.push(bytes.toString("utf16le"), bytes.subarray(1).toString("utf16le"));
      for (const [name, pattern] of Object.entries(patterns)) if (!found[name]) found[name] = texts.map((t) => t.match(pattern)?.[0]).find(Boolean);
      if (size < CHUNK) break;
    }
  } finally {
    fs.closeSync(fd);
  }
  return found;
}

/** Which engine made the folder, and which of its files belong to the game and not to the engine. */
function recognize(files) {
  const has = (pattern) => files.some((f) => pattern.test(f.rel));
  if (has(/(^|\/)globalgamemanagers$|\/Data\/data\.unity3d$|_Data\/data\.unity3d$/)) {
    // Unity's own code and .NET's hold such addresses too.
    return { engine: "unity", isOwn: (rel) => /(^|\/)(level\d+|sharedassets\d+\.assets|resources\.assets|globalgamemanagers(\.assets)?|data\.unity3d)$|StreamingAssets\/|Managed\/(?!Unity|System|Mono|mscorlib|netstandard|Newtonsoft)[^/]+\.dll$/.test(rel) };
  }
  if (has(/\.(pak|utoc)$/) && has(/\/Content\/Paks\//)) return { engine: "unreal", isOwn: (rel) => /\/Content\/(?!Paks)|\.ini$/.test(rel) && !/(^|\/)Engine\//.test(rel) };
  if (has(/\.pck$/)) return { engine: "godot", isOwn: (rel) => !/\.(dylib|so|dll|exe)$/.test(rel) };
  if (has(/(^|\/)index\.html$/)) return { engine: "web", isOwn: () => true };
  return null;
}

const readJson = (file) => {
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return data && typeof data === "object" && !Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
};

/** The project a build folder belongs to: the nearest folder above it with Ludic records. */
function projectOf(root) {
  for (let dir = path.dirname(root); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, "ludic", "STATE.json"))) return dir;
    if (dir === path.dirname(dir)) return null;
  }
}

/** A release that can send or save player data needs a person's declaration of what it collects. */
function privacyOpen(root, signs, projectDir) {
  if (!signs.length) return { open: [], notes: [] };
  const project = projectDir ? path.resolve(projectDir) : projectOf(root);
  const { declaration, problem } = project ? readPrivacyDeclaration(project) : { problem: "no Ludic project was found above this folder" };
  if (declaration) return { open: [], notes: [`It can send or save player data (${signs.join("; ")}). ${declaration.declared_by} declared what it collects in ludic/PRIVACY.json on ${String(declaration.declared_at).slice(0, 10)}.`] };
  return {
    open: [{
      item: "privacy declaration",
      why: `it can send or save player data: ${signs.join("; ")}. Nobody has declared what it collects, because ${problem}`,
      todo: 'A person runs "ludic privacy-declare --collects TEXT --sent-to TEXT --delete TEXT" in the project and confirms it. Handbook: LUDIC-M12, Testers\' privacy.',
    }],
    notes: [],
  };
}

export function checkRelease(folder, { projectDir } = {}) {
  const root = path.resolve(folder || ".");
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new Error(`There is no folder ${root}. Name the folder of the finished build, such as ludic-builds/12-ab34cd5/game.`);
  const files = listFiles(root);
  const problems = [];
  const notes = [];
  const unread = files.filter((f) => PACKED.test(f.rel)).map((f) => f.rel);
  const say = (rule, problem, file) => problems.push({ rule, ...(file ? { file } : {}), problem });
  const kind = recognize(files);
  if (!kind) throw new Error(`${root} does not look like a finished game: there is no index.html and nothing that Unity, Unreal or Godot makes. Name the folder that players get.`);
  const { engine, isOwn } = kind;

  const stamps = files.filter((f) => path.basename(f.rel) === STAMP_FILE);
  const stamp = stamps.length ? readJson(stamps[0].full) : null;
  // Godot packs its files one after the other into a .pck file, without compressing them.
  const packs = engine === "godot" ? files.filter((f) => f.rel.endsWith(".pck")).map((f) => ({ ...f, found: search(f.full, GODOT_PACK) })) : [];
  const packed = packs.find((f) => f.found.stamp);
  if (packed) {
    if (!/"release":\s*true/.test(packed.found.stamp)) say("release", 'its stamp says that it is a build for testers, with the tuning controls in it. Make it with "ludic build --release"', packed.rel);
    if (/"capture":\s*true/.test(packed.found.stamp)) say("capture", "this copy plays a drive file and writes down the result. Give players the folder named game, not this one", packed.rel);
    if (!/"commit":\s*"/.test(packed.found.stamp) || /"uncommitted_changes":\s*true/.test(packed.found.stamp)) notes.push("It was made from files that were not committed, so nobody can make the same build again.");
  } else if (!stamp) say("stamp", `there is no readable ${STAMP_FILE}, so nothing shows that this is a release. Make the build with "ludic build --release"`);
  else {
    if (stamp.release !== true) say("release", 'its stamp says that it is a build for testers, with the tuning controls in it. Make it with "ludic build --release"', stamps[0].rel);
    if (stamp.capture === true) say("capture", "this copy plays a drive file and writes down the result. Give players the folder named game, not this one", stamps[0].rel);
    if (!stamp.commit || stamp.uncommitted_changes) notes.push("It was made from files that were not committed, so nobody can make the same build again.");
  }
  const drive = files.find((f) => path.basename(f.rel) === DRIVE_FILE);
  if (drive) say("capture", "a release holds no drive file", drive.rel);

  for (const f of packs.filter((x) => x.found.variants)) say("variants", "it holds the tuning file. A release carries only the promoted values, in its stamp", f.rel);
  for (const f of files.filter((x) => path.basename(x.rel) === "ludic.tuning.json")) {
    const variants = Object.keys(readJson(f.full)?.variants ?? {});
    say("variants", `it holds the tuning file${variants.length ? ` with the variants ${variants.join(", ")}` : ""}. A release carries only the promoted values, in its stamp`, f.rel);
  }

  const signs = files.filter((f) => PLAYER_DATA_FILE.test(f.rel)).map((f) => `it holds ${f.rel}`);
  let marks = { release: false, development: false };
  let slots = 0;
  for (const f of files) {
    if (PACKED.test(f.rel)) continue;
    const own = isOwn(f.rel);
    const found = search(f.full, {
      ...(own ? { address: LOCAL_ADDRESS, name: LOCAL_NAME } : {}),
      ...(engine === "web" && /\.(m?js|cjs|html?)$/i.test(f.rel) ? { slot: new RegExp(`["'\`]${EMPTY_SLOT}["'\`]`), filled: /["'`]\{\\"schema_version\\":[^\n]{0,4000}?\\"release\\":(true|false)/ } : {}),
      ...(own ? { data: PLAYER_DATA } : {}),
      ...(engine === "web" && /\.(m?js|cjs|html?)$/i.test(f.rel) ? { sends: SENDS } : {}),
      development: new RegExp(DEVELOPMENT_MARK),
      release: new RegExp(RELEASE_MARK),
    });
    if (found.address) say("address", `it holds ${found.address}, which is on the maker's computer or network. Players cannot reach it`, f.rel);
    else if (found.name) notes.push(`${f.rel} holds ${found.name}. Libraries often use it as a placeholder. Check that the game does not really load anything from there.`);
    if (found.data) signs.push(`${f.rel} uses ${found.data}`);
    if (found.sends) notes.push(`${f.rel} sends data with ${found.sends.replace(/\s*\(\s*["'`]?(.*?)["'`]?$/, (_, to) => (to ? ` to ${to}` : "")).replace(/\s+/g, " ")}. If it sends anything about players, a person declares it with "ludic privacy-declare" (LUDIC-M12, Releases).`);
    if (found.slot) say("controls", "the tuning overlay, its hotkeys and play data are switched on in it, because it was not made by \"ludic build\"", f.rel);
    if (found.filled) {
      slots += 1;
      if (/false$/.test(found.filled)) say("controls", "the tuning overlay and its hotkeys can open", f.rel);
    }
    marks = { release: marks.release || Boolean(found.release), development: marks.development || Boolean(found.development) };
  }
  if (engine === "web" && !slots && !problems.some((p) => p.rule === "controls")) notes.push("No Ludic runtime was found in it, so there are no tuning controls to find either.");
  if (["unity", "unreal"].includes(engine)) {
    if (marks.development) say("controls", "Ludic's tuning keys and play data are compiled into it");
    else if (!marks.release) notes.push("No Ludic bridge was found in the program, or it is compressed, so Ludic cannot say whether tuning keys are in it.");
  }
  if (unread.length) notes.push(`Ludic cannot look inside these packed files: ${unread.slice(0, 10).join(", ")}${unread.length > 10 ? ` and ${unread.length - 10} more` : ""}.`);
  const playStamp = packed ? Boolean(packed.found.play) : stamp?.play_data === true;
  if (playStamp) signs.unshift("its stamp says that it records play data");
  if (problems.some((p) => ["release", "controls"].includes(p.rule))) signs.unshift("Ludic's play data is switched on in it");
  const privacy = privacyOpen(root, signs, projectDir);
  notes.push(...privacy.notes);
  const status = problems.length ? "failed" : privacy.open.length ? "open" : "passed";
  return { status, engine, files: files.length, stamp, problems, open: privacy.open, notes };
}
