/** Where every asset came from, who may use it, and who approved it. Kept in ludic/ASSETS.json. */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assetKind } from "./asset-kinds.mjs";
import { foreignNotice, licensesIn, readLicense } from "./code-notices.mjs";
import { covers, isLudicFile, slashed } from "./places.mjs";
import { listGameFiles, listSkippedFolders } from "./probe.mjs";
import { getLudicDir, getStatePath } from "./state.mjs";
import { findGenerationJob } from "./spend.mjs";
import { sha256, undoOnFailure, withProjectLock, writeFileAtomic, writeJsonAtomic } from "./store.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MAX_TEXT_BYTES = 8 * 1024 * 1024;

export const SOURCES = ["made", "generated", "bought", "downloaded", "commissioned", "unknown"];
const THIRD_PARTY = ["bought", "downloaded", "commissioned"];
/** What a person can fill in. Everything else in a record is worked out from the file. */
export const RECORD_FIELDS = ["source", "author", "tool", "model", "prompt", "seed", "gen_id", "license", "license_file", "proof", "human_edits", "notes"];

/** What a person agrees to when approving, besides the file itself. */
const APPROVED_FACTS = ["source", "license", "proof", "author", "tool", "model"];
const OWN_WORK = "own work";

/** Folders that usually hold other people's code. Each subfolder is one plugin. Unity and Unreal write Plugins with a capital P. */
const OTHERS_FOLDER = /^(?:.*?\/)??(?:[Aa]ddons|[Vv]endor|[Tt]hird[-_]?[Pp]arty|Plugins)\/([^/]+\/)?/;
const EMBEDDED_PACKAGE = /^(?:.*?\/)??Packages\/[^/]+\//;
/** Folders in which a package.json more likely belongs to a library than to a part of the game. */
const LIBRARY_FOLDER = /(^|\/)(libs?|node_modules)\//i;
/** Files that a system or an engine adds by itself, next to the files that people put there. */
const ADDED_FILE = /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini|[^/]+\.(meta|import|uid))$/i;
const LICENSE_FILE = /^(licen[sc]e|copying|eula|ofl)([.-].*)?$/i;
const LIBRARY = /\.(min\.m?js|wasm(\.m?js)?|dll|so|dylib|aar|jar|lib|a)$/i;
const SCRIPT = /\.(m?[jt]sx?|cjs|gd|cs|lua|py|c|cc|cpp|h|hpp|gdshader|shader|hlsl|glsl|wgsl)$/i;
const TEXT_FILES = /\.(html?|css|scss|less|uss|uxml|m?[jt]sx?|cjs|json|tscn|tres|gd|gdshader|godot|cfg|cs|unity|prefab|asset|mat|controller|anim|shader|lua|py|xml|yaml|yml|toml|ini|cpp|h)$/i;

/** What people write when they have no answer, after words such as "license" are taken out. */
const NO_ANSWER = /^(|na|no|none|nil|null|undefined|missing|https?|text|url|none (found|given|known|stated|provided|specified)|not (applicable|available|found|given|stated|provided|specified|recorded))$/;
const NOT_YET = /^((tb[acd]|to ?do|fixme)( .*)?|xxx+|wip|pending|placeholder|unknown|unspecified|unsure|unclear|idk|dunno|no (idea|clue)|(i )?(don ?t|do not) know|not (known|sure|clear|decided|checked|confirmed)|to be (added|announced|checked|clarified|confirmed|decided|defined|determined|done|filled in|found))$/;

const isBlank = (value) => !String(value ?? "").trim();
function isPlaceholder(value) {
  const text = String(value ?? "").toLowerCase();
  const says = (part) => {
    const words = (part.match(/[\p{L}\p{N}]+/gu) || []).filter((w) => !["license", "licence", "proof", "yet", "still", "currently"].includes(w));
    return words.join(" ").replace(/(?<![\p{L}\p{N}])(\p{L}) (?=\p{L}(?![\p{L}\p{N}]))/gu, "$1");  // "t b d" is "tbd"
  };
  // "Unknown (asked the author)" is still no answer.
  return NO_ANSWER.test(says(text)) || NOT_YET.test(says(text)) || NOT_YET.test(says(text.split(/[(,;:[]|\s[-–—]\s|\.\s/)[0]));
}

/** One value for the facts a person approved, so that a change to them shows, also one made in the file by hand. */
const factsHash = (record) => sha256(JSON.stringify(APPROVED_FACTS.map((key) => record[key] ?? "")));
const isApproved = (record, fileHash) => record.approval?.status === "approved" && record.approval.sha256 === fileHash && record.approval.facts_sha256 === factsHash(record);

const manifestPath = (projectDir) => path.join(getLudicDir(projectDir), "ASSETS.json");

function requireProject(projectDir) {
  const root = path.resolve(projectDir);
  if (!fs.existsSync(getStatePath(root))) throw new Error(`No Ludic project in ${root}. Run "ludic init" or "ludic adopt" first.`);
  return root;
}

export function loadAssets(projectDir) {
  const file = manifestPath(projectDir);
  if (!fs.existsSync(file)) return { schema_version: "1.0.0", assets: [] };
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error(`ludic/ASSETS.json is not valid JSON (${err.message}). Nothing was changed.`);
  }
  if (data?.schema_version !== "1.0.0" || !Array.isArray(data.assets)) throw new Error("ludic/ASSETS.json has a format that this version of Ludic cannot read. Nothing was changed.");
  return data;
}

function hashFile(file) {
  const hash = crypto.createHash("sha256");
  const fd = fs.openSync(file, "r");
  try {
    const chunk = Buffer.allocUnsafe(1024 * 1024);
    for (let n = fs.readSync(fd, chunk); n > 0; n = fs.readSync(fd, chunk)) hash.update(chunk.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest("hex");
}

function readJson(root, file) {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) return null;
  try {
    return JSON.parse(fs.readFileSync(full, "utf8").replace(/^\uFEFF/, ""));
  } catch (err) {
    throw new Error(`${file} is not valid JSON (${err.message}), so Ludic cannot tell which packages the game uses. Repair that file first.`);
  }
}

/** Packages that a project downloads instead of keeping their files. Unity's own packages belong to the engine. */
function listPackages(root) {
  const npmLock = readJson(root, "package-lock.json");
  const npm = Object.entries(readJson(root, "package.json")?.dependencies || {}).map(([name, range]) => {
    const locked = npmLock?.packages?.[`node_modules/${name}`] ?? npmLock?.dependencies?.[name];
    const commit = String(locked?.resolved).startsWith("git") ? locked.resolved : null;
    return { path: `npm:${name}`, version: String(commit ?? locked?.version ?? range) };
  });
  const unityLock = readJson(root, "Packages/packages-lock.json");
  const unity = Object.entries(readJson(root, "Packages/manifest.json")?.dependencies || {})
    .filter(([name]) => !name.startsWith("com.unity.") && !fs.existsSync(path.join(root, "Packages", name, "package.json")))
    .map(([name, wanted]) => {
      const locked = unityLock?.dependencies?.[name];
      return { path: `unity:${name}`, version: [locked?.version ?? wanted, locked?.hash].filter(Boolean).join("#") };
    });
  return [...npm, ...unity].map((p) => ({ ...p, kind: "package" }));
}

/** The names and licenses that stand for the user: in the project's own license, in package.json, and in records of things they made. */
function readOwner(root, records) {
  const file = fs.readdirSync(root).find((name) => /^(licen[sc]e|copying)(\.(md|txt))?$/i.test(name) && fs.statSync(path.join(root, name), { throwIfNoEntry: false })?.isFile());
  const stated = file ? readLicense(path.join(root, file)) : null;
  const { author, license } = readJson(root, "package.json") ?? {};
  return {
    names: [
      ...(stated?.owners ?? []),
      String((typeof author === "string" ? author : author?.name) ?? "").split(/[<(]/)[0],
      ...records.filter((r) => r.source === "made").map((r) => r.author ?? ""),
      "Epic Games",                                          // Unreal puts this notice into every new project
    ],
    licenses: stated || author || license ? [...(stated?.licenses ?? []), ...licensesIn(`License: ${license}`)] : null,
  };
}

/** The plugin that a file is part of. Whatever a plugin brings along is part of it too. */
function pluginOf(rel, files) {
  const [folder, plugin] = OTHERS_FOLDER.exec(rel) ?? [];
  const [embedded] = EMBEDDED_PACKAGE.exec(rel) ?? [];
  const around = [plugin && folder, files.has(`${embedded}package.json`) && embedded].filter(Boolean);
  return around.sort((a, b) => a.length - b.length)[0] ?? null;
}

/** The most specific record for a file: its own, or the one for the nearest folder around it. */
function recordedPath(rel, recorded) {
  if (recorded.has(rel)) return rel;
  for (let end = rel.lastIndexOf("/"); end > 0; end = rel.lastIndexOf("/", end - 1)) {
    if (recorded.has(rel.slice(0, end + 1))) return rel.slice(0, end + 1);
  }
  return null;
}

/**
 * Whether a dist/ or build/ folder that the probe leaves out has to be looked at after all. In a copied library, that folder
 * is the library itself. In a part of the game, it is output. A record for a folder covers everything in it, also such a folder.
 */
function isWanted(root, folder, named) {
  if (!/(^|\/)(dist|builds?)\/$/i.test(folder)) return false;
  if (OTHERS_FOLDER.test(folder) || EMBEDDED_PACKAGE.test(folder) || named.some((name) => name.endsWith("/") && folder.startsWith(name))) return true;
  const parent = path.posix.dirname(folder);
  if (parent === ".") return false;                          // the game's own output
  let about = {};
  try {
    about = readJson(root, `${parent}/package.json`) ?? {};
  } catch {
    // A broken package.json of a library says nothing about it.
  }
  const entries = JSON.stringify([about.main, about.module, about.browser, about.exports, about.unpkg, about.jsdelivr]);
  const isEntry = new RegExp(`"(\\./)?${path.posix.basename(folder)}/`).test(entries);
  return !about.private && (LIBRARY_FOLDER.test(folder) || isEntry);
}

/** Lists the files in a folder of the project, and the folders that were left out. */
function lookInto(root, folder, named) {
  const dir = path.join(root, folder);
  let files = listGameFiles(dir).map((rel) => folder + slashed(rel));
  let skipped = [];
  for (const name of listSkippedFolders(dir).map((rel) => folder + rel)) {
    const inside = isWanted(root, name, named) ? lookInto(root, name, named) : { files: [], skipped: [name] };
    files = files.concat(inside.files);
    skipped = skipped.concat(inside.skipped);
  }
  return { files, skipped };
}

/**
 * The files of the game, without Ludic's own and without what a system or an engine adds.
 * The files and folders in `named` are included wherever they are.
 */
function listFiles(root, named) {
  let { files, skipped } = lookInto(root, "", named);
  const seen = files;
  const seenFiles = new Set(seen);
  for (const name of named) {
    if (seenFiles.has(name) || /^\.?ludic\/|(^|\/)\.\.(\/|$)/i.test(name)) continue;
    const stat = fs.statSync(path.join(root, name), { throwIfNoEntry: false });
    if (stat?.isFile() && !name.endsWith("/")) files = files.concat(name);
    if (!stat?.isDirectory() || !name.endsWith("/") || seen.some((rel) => rel.startsWith(name))) continue;
    const inside = lookInto(root, name, named);
    files = files.concat(inside.files);
    skipped = skipped.filter((folder) => !folder.startsWith(name)).concat(inside.skipped);
  }
  return { files: [...new Set(files)].filter((rel) => !isLudicFile(rel) && !ADDED_FILE.test(rel)), skipped: [...new Set(skipped)] };
}
const pathsOf = (records) => records.map((r) => r.path);

function kindOf(name, files) {
  if (name.endsWith("/")) return pluginOf(name, files) ? "plugin" : "folder";
  return assetKind(name) ?? (SCRIPT.test(name) || LIBRARY.test(name) ? "code" : "file");
}

/** Everything in a project that has a record or needs one. A plugin is one thing, and so is a folder that has a record of its own. */
function listThings(root, records, list = listFiles(root, pathsOf(records)).files) {
  const files = new Set(list);
  const recorded = new Set(pathsOf(records));
  const owner = readOwner(root, records);
  const things = new Map(listPackages(root).map((p) => [p.path, p]));
  for (const rel of files) {
    const name = path.posix.basename(rel);
    const key = recordedPath(rel, recorded) ?? pluginOf(rel, files) ?? rel;
    let notice = null;
    if (key === rel && !recorded.has(rel)) {
      const isOthers = OTHERS_FOLDER.test(rel) && !name.startsWith(".") && (SCRIPT.test(name) || !LICENSE_FILE.test(name));
      const isKnown = assetKind(rel) || LIBRARY.test(rel) || isOthers;
      if (!isKnown) notice = SCRIPT.test(rel) ? foreignNotice(path.join(root, rel), owner) : null;
      if (!isKnown && !notice) continue;
    }
    if (!things.has(key)) things.set(key, { path: key, kind: kindOf(key, files), files: [], notice });
    things.get(key).files.push(rel);
  }
  return [...things.values()].sort((a, b) => (a.path < b.path ? -1 : 1));
}

/** One hash for a file, for everything in a folder, or for the version of a package. */
function fingerprint(root, thing) {
  if (thing.version) return `version:${thing.version}`;
  if (!thing.path.endsWith("/")) return hashFile(path.join(root, thing.path));
  const hash = crypto.createHash("sha256");
  for (const rel of [...thing.files].sort()) hash.update(`${rel}\0${hashFile(path.join(root, rel))}\n`);
  return hash.digest("hex");
}

/** A license file next to an asset. It is shown to a person, never taken as the answer. */
function licenseHint(root, thing) {
  if (thing.version) return null;
  const folder = thing.path.endsWith("/") ? thing.path : path.posix.dirname(thing.path);
  try {
    const name = fs.readdirSync(path.join(root, folder)).find((n) => LICENSE_FILE.test(n));
    return name ? path.posix.join(folder, name) : null;
  } catch {
    return null;
  }
}

/** Which text files name each asset. Unity names assets by the ID in their .meta file. */
function findUses(root, things) {
  const byName = new Map();
  const byGuid = new Map();
  for (const thing of things) {
    if (!thing.files || thing.path.endsWith("/")) continue;
    const name = path.posix.basename(thing.path).toLowerCase();
    byName.set(name, [...(byName.get(name) || []), thing.path]);
    const meta = path.join(root, `${thing.path}.meta`);
    const guid = fs.existsSync(meta) && /^guid:\s*([0-9a-f]{32})/m.exec(fs.readFileSync(meta, "utf8"))?.[1];
    if (guid) byGuid.set(guid, thing.path);
  }
  const uses = new Map(things.map((t) => [t.path, new Set()]));
  const endings = [...new Set([...byName.keys()].map((name) => path.posix.extname(name).slice(1)).filter(Boolean))];
  const ending = new RegExp(`\\.(?:${endings.map((e) => e.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")).join("|")})(?![\\p{L}\\p{N}_])`, "gu");
  const longest = Math.max(0, ...[...byName.keys()].map((name) => name.length));
  for (const rel of listGameFiles(root).map(slashed)) {
    if (!TEXT_FILES.test(rel) || fs.statSync(path.join(root, rel)).size > MAX_TEXT_BYTES) continue;
    const text = fs.readFileSync(path.join(root, rel), "utf8").toLowerCase().replaceAll("%20", " ");
    for (const [, guid] of text.matchAll(/guid:\s*([0-9a-f]{32})/g)) if (byGuid.has(guid)) uses.get(byGuid.get(guid)).add(rel);
    if (!endings.length) continue;
    for (const found of text.matchAll(ending)) {
      const end = found.index + found[0].length;
      // Looking back no further than the longest name keeps this quick on files that are one long line.
      const before = text.slice(Math.max(0, end - longest - 1), end);
      for (const start of [0, ...[...before.matchAll(/[\s"'`()<>|:*?\\/=,;[\]{}]/g)].map((m) => m.index + 1)]) {
        for (const asset of byName.get(before.slice(start)) || []) if (asset !== rel) uses.get(asset).add(rel);
      }
    }
  }
  return uses;
}

const newRecord = (thing) => ({ path: thing.path, kind: thing.kind, sha256: null, source: "unknown", license: "unknown", approval: null, used_in: [], added_at: new Date().toISOString() });

function changeAssets(projectDir, change) {
  const root = requireProject(projectDir);
  return withProjectLock(root, () => {
    const data = loadAssets(root);
    const result = change(root, data);
    data.assets.sort((a, b) => (a.path < b.path ? -1 : 1));
    writeJsonAtomic(manifestPath(root), data);
    return result;
  });
}

/** Adds a record for everything that has none. What nobody has stated stays "unknown". */
export function scanAssets(projectDir) {
  // Reading every text file takes a while, so it happens before anyone else has to wait for the records.
  const project = requireProject(projectDir);
  const uses = findUses(project, listThings(project, loadAssets(project).assets));
  return changeAssets(projectDir, (root, data) => {
    const things = listThings(root, data.assets);
    const records = new Map(data.assets.map((r) => [r.path, r]));
    const added = [];
    const hints = [];
    for (const thing of things) {
      let record = records.get(thing.path);
      if (!record) {
        record = { ...newRecord(thing), sha256: fingerprint(root, thing) };
        data.assets.push(record);
        added.push(thing.path);
      }
      if (uses.has(thing.path)) record.used_in = [...uses.get(thing.path)].sort();
      const hint = isPlaceholder(record.license) && licenseHint(root, thing);
      if (hint) hints.push({ asset: thing.path, read: hint });
    }
    return { total: things.length, added, license_files_to_read: hints };
  });
}

/** The project path that each name stands for, as the disk spells it. Some systems do not tell Art/ from art/. */
function projectPaths(root, names) {
  const known = new Map();
  const list = (folder) => {
    if (!known.has(folder)) known.set(folder, fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory() ? fs.readdirSync(folder) : []);
    return known.get(folder);
  };
  const spelledOnDisk = (rel) => {
    let found = "";
    for (const part of rel.split("/")) {
      const here = list(path.join(root, found));
      const name = here.includes(part) ? part : here.find((n) => n.toLowerCase() === part.toLowerCase());
      if (!name) return rel;
      found = path.posix.join(found, name);
    }
    return found;
  };
  return names.map((given) => {
    const rel = slashed(path.relative(root, path.resolve(root, given)));
    if (!rel || /^\.\.(\/|$)/.test(rel) || path.isAbsolute(rel)) throw new Error(`"${given}" matches no asset, because it is not a file or folder inside this project. Nothing was changed.`);
    return spelledOnDisk(rel) + (/[\\/]$/.test(given) ? "/" : "");
  });
}

function noMatch(root, given, name, records, files) {
  const here = files.filter((rel) => covers(name, rel));
  const recorded = new Set(pathsOf(records));
  const around = here.length ? recordedPath(here[0], recorded) : null;
  const reason = () => {
    if (recorded.has(name)) return "It has a record, but no file of its own.";
    if (around) return `The record for ${around} covers it. Use that name, or give one file, or a folder with / at the end, a record of its own with "ludic asset-record".`;
    if (here.length) return "Ludic sees nothing there that needs a record. To record it anyway, use \"ludic asset-record\" with the name of one file, or of a folder with / at the end.";
    if (/^ludic(\/|$)/i.test(name) || isLudicFile(name)) return "It belongs to Ludic and needs no record.";
    if (!fs.existsSync(path.join(root, name.split("*")[0]))) return "Check the spelling.";
    return "Ludic asks for no record there. It leaves out empty folders, files that the system or the engine adds, and folders that a tool fills, such as build/ and node_modules/. To record something in such a folder, use \"ludic asset-record\" with the name of one file, or of a folder with / at the end.";
  };
  return new Error(`"${given}" matches no asset in this project. ${reason()} Nothing was changed.`);
}

/** Runs `find` for the project path of each name, and fails if a name stands for nothing. */
function select(root, records, names, files, find) {
  if (!names.length) throw new Error("Name at least one asset, for example art/hero.png or \"music/**\".");
  const places = projectPaths(root, names);
  return [...new Set(names.flatMap((given, i) => {
    const name = places[i];
    const found = find(name);
    if (!found.length) throw noMatch(root, given, name, records, files);
    return found;
  }))];
}

/** Writes down what a person knows about an asset, as it is now. */
export function recordAsset(projectDir, names, fields) {
  const given = Object.fromEntries(RECORD_FIELDS.filter((key) => fields[key] !== undefined).map((key) => [key, String(fields[key]).trim()]));
  if (!Object.keys(given).length) throw new Error("Say something about the asset, for example --source downloaded --license CC-BY-4.0 --proof https://example.com/where-it-came-from");
  if (given.gen_id) {
    given.gen_id = given.gen_id.toUpperCase();
    if (!/^GEN-\d{3,}$/.test(given.gen_id)) {
      throw new Error(`Invalid generation job ID "${given.gen_id}". Expected format like GEN-001. Nothing was changed.`);
    }
    const job = findGenerationJob(projectDir, given.gen_id);
    if (!job) {
      throw new Error(`Generation job "${given.gen_id}" was not found in ludic/spend/ledger.json. Plan it first with "ludic spend-plan", or omit --gen-id. Nothing was changed.`);
    }
    given.source ??= "generated";
    given.tool ??= job.provider;
    given.model ??= job.model;
  }
  if (given.source && !SOURCES.includes(given.source)) throw new Error(`Unknown source "${given.source}". Use ${SOURCES.join(", ")}.`);
  return changeAssets(projectDir, (root, data) => {
    if (given.license_file) {
      const file = path.resolve(root, given.license_file);
      if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) throw new Error(`The license file "${given.license_file}" is not in this project. Nothing was changed.`);
      given.license_file = slashed(path.relative(root, file));
    }
    const { files } = listFiles(root, [...pathsOf(data.assets), ...projectPaths(root, names)]);
    const allFiles = new Set(files);
    const before = new Map(listThings(root, data.assets, files).map((t) => [t.path, t]));
    const paths = select(root, data.assets, names, files, (name) => {
      if (name.endsWith("/")) return files.some((rel) => rel.startsWith(name)) ? [name] : [];
      return allFiles.has(name) ? [name] : [...before.keys()].filter((key) => covers(name, key));
    });

    const records = new Map(data.assets.map((r) => [r.path, r]));
    const recorded = new Set(records.keys());
    const added = paths.filter((name) => !recorded.has(name));
    // A part with a record of its own leaves the folder record around it. That is no change to the rest of the folder.
    const folderAround = (name) => recordedPath(name.replace(/\/$/, ""), recorded);
    const around = new Set(added.map(folderAround).filter((name) => before.has(name)));
    const unchanged = [...around].map((name) => records.get(name)).filter((r) => r.sha256 === fingerprint(root, before.get(r.path)));
    // The same file that a person rejected as part of a folder stays rejected in a record of its own.
    const rejections = new Map();
    for (const name of added) {
      const folder = unchanged.find((r) => r.path === folderAround(name));
      if (folder?.approval?.status === "rejected" && folder.approval.sha256 === folder.sha256) rejections.set(name, { ...folder.approval });
    }
    for (const name of added) {
      const record = newRecord({ path: name, kind: before.get(name)?.kind ?? kindOf(name, allFiles) });
      data.assets.push(record);
      records.set(name, record);
    }
    const now = new Map(listThings(root, data.assets, files).map((t) => [t.path, t]));
    const idle = paths.find((name) => name.endsWith("/") && !now.has(name));
    if (idle) throw new Error(`Every file in ${idle} has a record of its own, so a record for the folder would cover nothing. Change the records inside it by their own names. Nothing was changed.`);
    const currentHash = (name) => fingerprint(root, now.get(name) ?? { path: name, files: [] });
    for (const record of unchanged) {
      const hash = currentHash(record.path);
      if (record.approval?.sha256 === record.sha256) record.approval.sha256 = hash;
      record.sha256 = hash;
    }

    const cleared = [];
    let isChanged = added.length > 0;
    for (const name of paths) {
      const record = records.get(name);
      const old = { ...record };
      Object.assign(record, given, { sha256: currentHash(name) });
      if (given.license === undefined) {
        if (record.source === "made" && isPlaceholder(record.license)) record.license = OWN_WORK;
        if (record.source !== "made" && old.source === "made" && record.license === OWN_WORK) record.license = "unknown";
      }
      if (rejections.has(name)) record.approval = { ...rejections.get(name), sha256: record.sha256 };
      const differs = (key) => (record[key] ?? "") !== (old[key] ?? "");
      if (record.approval?.status === "approved" && !isApproved(record, record.sha256)) {
        record.approval = null;
        cleared.push(name);
      }
      isChanged ||= ["sha256", ...RECORD_FIELDS].some(differs);
    }
    if (!isChanged) throw new Error(`Nothing was changed, because the records already say this: ${paths.join(", ")}.`);
    const inside = data.assets.filter((r) => !paths.includes(r.path) && paths.some((p) => p.endsWith("/") && r.path.startsWith(p)));
    return {
      recorded: paths.map((name) => records.get(name)),
      approvals_cleared: cleared,
      rejections_kept: [...rejections.keys()],
      records_kept_inside: pathsOf(inside),
      records_still_empty: pathsOf(inside.filter((r) => isPlaceholder(r.source) && isPlaceholder(r.license))),
    };
  });
}

/** A named person approves the exact files. A file that changes later is not approved any more. */
export function approveAsset(projectDir, names, { observer, reason, reject = false } = {}) {
  if (isBlank(observer)) throw new Error("Approval needs the name of the person who looked at it: --observer NAME.");
  if (reject && isBlank(reason)) throw new Error("Rejecting an asset needs a --reason.");
  return changeAssets(projectDir, (root, data) => {
    const { files } = listFiles(root, pathsOf(data.assets));
    const things = new Map(listThings(root, data.assets, files).map((t) => [t.path, t]));
    const records = new Map(data.assets.map((r) => [r.path, r]));
    const paths = select(root, data.assets, names, files, (name) => {
      if (things.has(name)) return [name];
      return records.has(name) ? [] : [...things.keys()].filter((key) => covers(name, key));
    });
    let isChanged = false;
    const approved = paths.map((name) => {
      const record = records.get(name);
      if (!record) throw new Error(`${name} has no record yet. Run "ludic assets-scan" first. Nothing was changed.`);
      const hash = fingerprint(root, things.get(name));
      if (record.sha256 !== hash) throw new Error(`${name} changed after it was recorded. Run "ludic asset-record" for it first, because its origin may have changed too. Nothing was changed.`);
      const approval = { status: reject ? "rejected" : "approved", by: observer.trim(), reason: reason || null, sha256: hash, facts_sha256: factsHash(record) };
      if (Object.keys(approval).every((key) => record.approval?.[key] === approval[key])) return record;
      isChanged = true;
      record.approval = { ...approval, date: new Date().toISOString().slice(0, 10) };
      return record;
    });
    if (!isChanged) throw new Error(`Nothing was changed, because ${observer.trim()} already ${reject ? "rejected" : "approved"} this: ${paths.join(", ")}.`);
    return approved;
  });
}

/** What is missing in one record, whatever the state of the file. */
function recordProblems(root, record) {
  const problems = [];
  if (isPlaceholder(record.source)) problems.push("nobody recorded where it came from");
  if (isPlaceholder(record.license)) problems.push("it has no license");
  if (THIRD_PARTY.includes(record.source) && isPlaceholder(record.proof)) problems.push("there is no proof of the license");
  if (record.source === "generated" && (isBlank(record.tool) || isBlank(record.model))) problems.push("the tool and the model that made it are not recorded");
  if (record.license_file && !fs.existsSync(path.join(root, record.license_file))) problems.push(`its license file ${record.license_file} is gone`);
  return problems;
}

/** Lists every asset that has a problem. With `release`, approval counts too. */
export function checkAssets(projectDir, { release = false } = {}) {
  const root = requireProject(projectDir);
  const { assets } = loadAssets(root);
  const records = new Map(assets.map((r) => [r.path, r]));
  const { files, skipped } = listFiles(root, pathsOf(assets));
  const things = listThings(root, assets, files);
  const problems = [];

  for (const thing of things) {
    const record = records.get(thing.path);
    const found = [];
    if (!record) {
      found.push("it has no record");
      if (thing.notice?.owner) found.push(`its first lines name ${thing.notice.owner} as the owner (if that is you, put this name in the LICENSE file at the top of the project, or in "author" in package.json, and Ludic stops asking)`);
      else if (thing.notice) found.push("its first lines state a license, but not who owns it (if you wrote it, put this license in the LICENSE file at the top of the project, or add a line such as \"Copyright 2026 YOUR NAME\" to the script, with a name from that file)");
    } else {
      const now = fingerprint(root, thing);
      if (now !== record.sha256) found.push(thing.version ? `the version changed to ${thing.version}` : "it changed after it was recorded");
      found.push(...recordProblems(root, record));
      if (record.approval?.status === "rejected" && record.approval.sha256 === now) found.push(`${record.approval.by} rejected it, but it is still in the game`);
      else if (release && !isApproved(record, now)) found.push("nobody approved this version");
    }
    if (found.length) problems.push({ asset: thing.path, problems: found });
  }
  const present = new Set(things.map((t) => t.path));
  return {
    status: problems.length ? "failed" : "passed",
    release,
    checked: things.length,
    problems,
    records_without_a_file: assets.filter((r) => !present.has(r.path)).map((r) => r.path),
    skipped_folders: skipped,
  };
}

const HEADER = "<!-- Made from ludic/ASSETS.json by `ludic credits`. Change the records, not this file. -->\n\n";
const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

function creditsPage(name, good) {
  const people = new Map();
  for (const r of good) {
    const who = isBlank(r.author) ? (r.source === "generated" ? `Generated with ${r.tool}` : "Not named") : r.author;
    people.set(who, [...(people.get(who) || []), r]);
  }
  const lines = [`# ${name} — Credits`, ""];
  for (const [who, list] of [...people].sort(([a], [b]) => a.localeCompare(b))) {
    lines.push(`## ${who}`, "", ...list.map((r) => `- ${r.path} (${r.license})`), "");
  }
  return lines;
}

/** The text of a license file, or null for a PDF or another file that is not plain text. */
function readLicenseText(file) {
  const bytes = fs.readFileSync(file);
  const text = bytes.toString("latin1");
  if (/^(%PDF-|\{\\rtf)|[\0-\x08\x0e-\x19]/.test(text)) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return text;                                            // an older text file that is not UTF-8
  }
}

/** Says that a page has nothing to list, without claiming it for the assets that were left out. */
const nothing = (what, leftOut) => (leftOut.length ? `None of the complete records names anything ${what}. This page cannot say it for the assets that were left out.` : `The records list nothing ${what}.`);

function noticesPage(root, name, good, leftOut, hasLudic) {
  const lines = [`# ${name} — Third-Party Notices`, ""];
  const notText = [];
  const section = (title, facts, text) => lines.push(`## ${title}`, "", ...facts.filter(Boolean).map((f) => `- ${f}`), "", ...(text ? ["```text", text.trimEnd().replaceAll("```", "'''"), "```", ""] : []));
  for (const r of good.filter((r) => THIRD_PARTY.includes(r.source))) {
    const text = r.license_file ? readLicenseText(path.join(root, r.license_file)) : "";
    if (text === null) notText.push({ asset: r.path, license_file: r.license_file });
    section(r.path, [r.author && `By ${r.author}`, `License: ${r.license}`, `Proof: ${r.proof}`, text === null && `License text: in the file ${r.license_file}`], text);
  }
  if (hasLudic) section("Ludic runtime", ["License: MIT"], fs.readFileSync(path.join(REPO_ROOT, "LICENSE-MIT"), "utf8"));
  if (lines.length === 2) lines.push(nothing("made by others", leftOut), "");
  return { lines, notText };
}

function disclosurePage(name, good, leftOut, filesOf) {
  const made = good.filter((r) => r.source === "generated");
  const unfinished = leftOut.filter((r) => r.source === "generated").map((r) => r.path);
  const lines = [`# ${name} — AI Disclosure`, ""];
  if (unfinished.length) lines.push(`Generated with AI, but not described here because the records are incomplete: ${unfinished.join(", ")}.`, "");
  if (!made.length) return unfinished.length ? lines : [...lines, nothing("that was generated with AI", leftOut), ""];
  lines.push("Some content in this game was generated with AI tools before release:", "");
  const groups = new Map();
  for (const r of made.filter((r) => !r.path.endsWith("/"))) {
    const key = JSON.stringify([r.kind.replace("_", " "), r.tool, r.model]);
    groups.set(key, [...(groups.get(key) || []), r]);
  }
  for (const [key, list] of groups) {
    const [kind, tool, model] = JSON.parse(key);
    const edited = list.filter((r) => !isBlank(r.human_edits)).length;
    lines.push(`- ${plural(list.length, kind === "file" ? "file" : `${kind} file`)} made with ${tool} (${model}). ${edited ? `A person edited ${edited === list.length ? "all" : edited} of them afterwards.` : "The records show no human edits."}`);
  }
  for (const r of made.filter((r) => r.path.endsWith("/"))) {
    lines.push(`- ${plural(filesOf(r.path).length, "file")} in ${r.path} made with ${r.tool} (${r.model}). ${isBlank(r.human_edits) ? "The records show no human edits." : "A person edited this folder afterwards."}`);
  }
  return [...lines, "", "This covers recorded assets only. It does not cover code, or anything the game generates while it runs.", ""];
}

/** Writes the three pages from complete records. Anything incomplete is left out and named, so it is not published by accident. */
export function writeCredits(projectDir, gameName) {
  const { problems } = checkAssets(projectDir);
  const root = path.resolve(projectDir);
  const { assets } = loadAssets(root);
  const things = new Map(listThings(root, assets).map((t) => [t.path, t]));
  const missing = problems.map((p) => p.asset);
  const good = assets.filter((r) => things.has(r.path) && !missing.includes(r.path));
  const leftOut = missing.map((name) => assets.find((r) => r.path === name) ?? { path: name });
  const notices = noticesPage(root, gameName, good, leftOut, listGameFiles(root).some(isLudicFile));
  const pages = {
    "CREDITS.md": creditsPage(gameName, good),
    "THIRD_PARTY_NOTICES.md": notices.lines,
    "AI_DISCLOSURE.md": disclosurePage(gameName, good, leftOut, (name) => things.get(name).files),
  };
  const note = missing.length ? [`> **Not complete:** ${plural(missing.length, "asset")} left out, because the records have problems. Run \`ludic assets-check\`.`, ""] : [];
  const files = Object.keys(pages).map((name) => path.join(getLudicDir(root), name));
  withProjectLock(root, () =>
    undoOnFailure(files, () => Object.values(pages).forEach((lines, i) => writeFileAtomic(files[i], HEADER + [lines[0], "", ...note, ...lines.slice(2)].join("\n"))))
  );
  return { written: files.map((f) => slashed(path.relative(root, f))), listed: good.length, left_out: missing, license_files_not_copied: notices.notText };
}
