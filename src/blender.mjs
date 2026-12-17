/**
 * Exports models with the user's own copy of Blender. The .blend file is opened but never saved.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { GROUP_OPTIONS, watchGroup } from "./child-group.mjs";
import { checkLimits, checkModel, statusOf } from "./models.mjs";
import { undoOnFailure, writeFileAtomic, writeJsonAtomic } from "./store.mjs";

const RUNTIME = fileURLToPath(new URL("../runtime/", import.meta.url));
const SCRIPT = path.join(RUNTIME, "blender", "ludic_export.py");
const TIME_LIMIT_MS = 10 * 60_000;

/** Which file types each engine gets, and where these exact settings were checked. Blender picks when there are two. */
export const EXPORT_TARGETS = {
  unity: { exts: [".fbx"], tested_in: "Unity 6000.7.0f1" },
  unreal: { exts: [".fbx", ".glb"], tested_in: "Unreal Engine 5.8.2" },
  godot: { exts: [".glb"], tested_in: "Godot 4.8" },
  web: { exts: [".glb"], tested_in: null },
};

function installedBlenders() {
  const found = [];
  const add = (p) => fs.existsSync(p) && found.push(p);
  for (const dir of (process.env.PATH || "").split(path.delimiter).filter(Boolean)) {
    add(path.join(dir, process.platform === "win32" ? "blender.exe" : "blender"));
  }
  add("/Applications/Blender.app/Contents/MacOS/Blender");
  add(path.join(os.homedir(), "Applications/Blender.app/Contents/MacOS/Blender"));
  const windows = path.join(process.env.ProgramFiles || "C:\\Program Files", "Blender Foundation");
  if (process.platform === "win32" && fs.existsSync(windows)) {
    const versions = fs.readdirSync(windows).sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
    for (const version of versions) add(path.join(windows, version, "blender.exe"));
  }
  return found;
}

const NO_BLENDER = "Blender was not found. Install it from blender.org, or say where it is with --blender <path> or LUDIC_BLENDER.";

export function findBlender(chosen) {
  const wanted = chosen || process.env.LUDIC_BLENDER;
  if (wanted) {
    const inside = path.join(wanted, "Contents", "MacOS", "Blender");
    const file = fs.existsSync(inside) ? inside : wanted;
    if (fs.existsSync(file) && fs.statSync(file).isFile()) return file;
    throw new Error(`There is no Blender at ${wanted}.`);
  }
  const [first] = installedBlenders();
  if (first) return first;
  throw new Error(NO_BLENDER);
}

/** Runs Ludic's script on a .blend file in a new temporary folder, and passes that folder to `use`. */
async function runScript(blendFile, { blender, target, fileName, ext }, use) {
  const program = findBlender(blender);
  if (!fs.existsSync(blendFile)) throw new Error(`There is no file at ${blendFile}.`);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-blender-"));
  try {
    const reportFile = path.join(work, "report.json");
    const staging = path.join(work, "out");
    fs.mkdirSync(staging);
    const job = { report: reportFile, target, ext, out: fileName ? path.join(staging, fileName) : undefined };
    const args = [
      "--background", "--factory-startup", "--disable-autoexec", path.resolve(blendFile),
      "--python-exit-code", "3", "--python", SCRIPT, "--", JSON.stringify(job),
    ];
    const { code, output } = await new Promise((resolve, reject) => {
      const child = spawn(program, args, { stdio: ["ignore", "pipe", "pipe"], ...GROUP_OPTIONS });
      const group = watchGroup(child);
      const timer = setTimeout(group.stop, TIME_LIMIT_MS);
      const settle = () => {
        clearTimeout(timer);
        group.release();
      };
      let text = "";
      const keep = (data) => (text = (text + data).slice(-20_000));
      child.stdout.on("data", keep);
      child.stderr.on("data", keep);
      child.on("error", (error) => {
        settle();
        reject(new Error(`Blender could not start: ${error.message}`));
      });
      child.on("close", (exit) => {
        settle();
        resolve({ code: exit, output: text });
      });
    });
    if (code !== 0 || !fs.existsSync(reportFile)) {
      const reason = output.split("\n").filter((line) => /error|unable|cannot/i.test(line)).pop();
      throw new Error(`Blender could not process ${path.basename(blendFile)}. ${reason?.trim() || output.trim().split("\n").pop()}`);
    }
    const report = JSON.parse(fs.readFileSync(reportFile, "utf8"));
    if (report.error) throw new Error(`Blender could not process ${path.basename(blendFile)}. ${report.error}`);
    return use(report, staging, program);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

function filesUnder(dir, inside = "") {
  return fs.readdirSync(path.join(dir, inside), { withFileTypes: true }).flatMap((entry) => {
    const name = path.join(inside, entry.name);
    return entry.isDirectory() ? filesUnder(dir, name) : [name];
  });
}

const hash = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

function unityProjectOf(dir) {
  for (let at = path.resolve(dir); ; at = path.dirname(at)) {
    if (fs.existsSync(path.join(at, "ProjectSettings", "ProjectVersion.txt"))) return at;
    if (at === path.dirname(at)) return null;
  }
}

function installUnityImporter(outDir) {
  const project = unityProjectOf(outDir);
  if (!project) return null;
  const dest = path.join(project, "Assets", "Ludic", "Editor", "LudicModelImport.cs");
  if (fs.existsSync(dest)) return null;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(path.join(RUNTIME, "unity", "Editor", "LudicModelImport.cs"), dest);
  return dest;
}

const SCALE_RULES = ["unapplied-scale", "mirrored", "saved-at-scale-0"];

/** Drivers that Blender did not run, on something that is not exported itself but may shape or move what is. */
const blockedDrivers = ({ blocked = [] }) => blocked.map((code) => `what this driver changes, because Ludic does not run Python from a model file: ${code}`);

/** What the user should know but Ludic cannot find out. */
function notesOn({ scripts, unclear }) {
  return [
    ...(scripts.length ? [`what the scripts in the file would change (${scripts.join(", ")}), because Ludic never runs programs from a model file`] : []),
    ...Object.entries(unclear).map(([clip, owners]) => `which of ${owners.join(", ")} the animation ${clip} belongs to, because the file does not say; each of them gets it`),
  ];
}

/** Checks a .blend file in Blender without exporting it. */
export async function checkBlend(blendFile, { blender, limits = {} } = {}) {
  // A wrong --blender or LUDIC_BLENDER is a mistake to correct, and findBlender says so.
  if (fs.existsSync(blendFile) && !blender && !process.env.LUDIC_BLENDER && !installedBlenders().length) {
    return { file: blendFile, status: "unchecked", findings: [], not_checked: [`everything: ${NO_BLENDER}`], facts: null };
  }
  return runScript(blendFile, { blender }, (report) => {
    const { findings, notes, missed: unread } = checkLimits(report, limits);
    const missed = [...unread, ...blockedDrivers(report), ...report.not_played];
    const all = [...report.findings, ...findings];
    if (!report.triangles) all.push({ rule: "no-mesh", object: null, message: "It has no visible mesh." });
    return { file: blendFile, status: statusOf(all, missed), findings: all, not_checked: [...notes, ...notesOn(report), "whether textures and movement survive an export; export-model compares them", ...missed], facts: report };
  });
}

const exportsRecord = (folder) => path.join(folder, ".ludic-export.json");
function readExportsRecord(folder) {
  try {
    return JSON.parse(fs.readFileSync(exportsRecord(folder), "utf8"));
  } catch {
    return {};
  }
}

/**
 * Copies an export into place. Either every file arrives or none does. Pictures that someone changed
 * after the last export are kept, because they may be hand-painted.
 */
function placeExport({ staging, outDir, fileName }) {
  // The model goes last, so it never arrives without its textures.
  const names = [...filesUnder(staging).filter((made) => made !== fileName), fileName];
  const textures = path.join(outDir, `${path.basename(fileName, path.extname(fileName))}.fbm`);
  const lastExport = readExportsRecord(textures);
  const thisExport = {};
  const result = { written: [], replaced: [], unchanged: [], kept: [] };
  const planned = names.map((name) => {
    const dest = path.join(outDir, name);
    const made = hash(path.join(staging, name));
    const isTexture = name !== fileName;
    if (isTexture) thisExport[path.basename(name)] = made;
    const now = fs.existsSync(dest) ? (fs.statSync(dest).isFile() ? hash(dest) : "folder") : null;
    const list = now === null ? "written" : now === made ? "unchanged" : isTexture && lastExport[path.basename(name)] !== now ? "kept" : "replaced";
    result[list].push(dest);
    return { name, dest, skip: list === "unchanged" || list === "kept" };
  }).filter((p) => !p.skip);

  const record = names.length > 1 ? [exportsRecord(textures)] : [];
  undoOnFailure([...planned.map((p) => p.dest).filter((f) => !fs.existsSync(f) || fs.statSync(f).isFile()), ...record], () => {
    for (const { name, dest } of planned) {
      try {
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        writeFileAtomic(dest, fs.readFileSync(path.join(staging, name)));
      } catch (error) {
        throw new Error(`${dest} could not be written, so nothing was exported. It may be locked, open in another program, or a folder. (${error.code || error.message})`);
      }
    }
    if (record.length) writeJsonAtomic(record[0], thisExport);
  });
  return result;
}

/** Unity looks for a texture beside the model first, so another picture of the same name would be used. */
function rivalTextures(outDir, textures) {
  return textures
    .filter((file) => fs.existsSync(path.join(outDir, path.basename(file))) && hash(path.join(outDir, path.basename(file))) !== hash(file))
    .map((file) => ({ rule: "same-name-texture", object: path.basename(file), message: `${path.join(outDir, path.basename(file))} has the same name, so Unity may show that picture instead. Rename one of them.` }));
}

// ---- What differs between the exported file and Blender, as measured by runtime/blender/ludic_export.py

/** About half a minute of work. A model with more points than this is compared in part, and the result says so. */
const MAX_POINTS = 40_000_000;
/** Positions are measured to a hundredth of a millimetre. */
const ROUNDING = 1e-5;
/** These findings already say why the model looks different. */
const EXPLAINED = ["hidden-rig", "modifier-after-armature", "too-many-bones-per-point", "shape-keys-lost", "saved-at-scale-0"];

const list = (names) => (names.length > 4 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.join(", "));
const metres = (v) => `${Number(v.toPrecision(2))} m`;

/** Math.max takes only so many numbers at once, and a model can have millions. */
const largest = (numbers) => numbers.reduce((most, v) => Math.max(most, v), 0);

function reach(points) {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (const p of points) for (let i = 0; i < 3; i++) { low[i] = Math.min(low[i], p[i]); high[i] = Math.max(high[i], p[i]); }
  return Math.hypot(...high.map((v, i) => v - low[i]));
}

/**
 * Looks in the file, at one moment, for each point that Blender shows: how far the nearest point of the same object is,
 * and the numbers of all that lie there. An object that has no part of its own name in the file may be anywhere in it.
 */
function findPoints(shown, limits, flat, parts) {
  const cell = 2 * largest(Object.values(limits));
  const key = (x, y, z) => (x * 73856093) ^ (y * 19349663) ^ (z * 83492791);
  const named = new Set(parts.map((p) => p.name));
  const cells = new Map();
  const wanted = Object.entries(shown).flatMap(([name, points]) => points.map((at) => ({ name, at, limit: limits[name], own: named.has(name), gap: Infinity, places: [] })));
  for (const want of wanted) {
    const [from, to] = [-1, 1].map((side) => want.at.map((v) => Math.floor((v + side * want.limit) / cell)));
    for (let x = from[0]; x <= to[0]; x++) for (let y = from[1]; y <= to[1]; y++) for (let z = from[2]; z <= to[2]; z++) {
      const k = key(x, y, z);
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(want);
    }
  }
  const isCandidate = (want, name) => !want.own || want.name === name;
  function visit(eachPoint) {
    let i = 0;
    for (const { name, count } of parts) for (let n = 0; n < count; n++, i++) eachPoint(i, name);
  }
  visit((i, name) => {
    const [x, y, z] = [flat[i * 3], flat[i * 3 + 1], flat[i * 3 + 2]];
    for (const want of cells.get(key(Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell))) || []) {
      if (!isCandidate(want, name)) continue;
      const gap = gapTo(want.at, flat, i);
      const same = Math.max(want.limit * 1e-3, ROUNDING);
      if (gap < want.gap - same) want.places = [];
      if (gap <= want.limit && gap <= want.gap + same) want.places.push(i);
      want.gap = Math.min(want.gap, gap);
    }
  });
  for (const want of wanted.filter((w) => w.gap > w.limit)) visit((i, name) => { if (isCandidate(want, name)) want.gap = Math.min(want.gap, gapTo(want.at, flat, i)); });
  return wanted;
}

const gapTo = (at, flat, i) => Math.hypot(flat[i * 3] - at[0], flat[i * 3 + 1] - at[1], flat[i * 3 + 2] - at[2]);

/** Finds the same point of an object again at another moment, and forgets places that only looked right until then. */
function followPoint(at, limit, flat, places) {
  const gaps = places.map((place) => gapTo(at, flat, place));
  const gap = gaps.reduce((least, v) => Math.min(least, v), Infinity);
  return { gap, places: gap > limit ? places : places.filter((_, i) => gaps[i] <= limit) };
}

/** The farthest gap of each object that is out of place. */
function farthest(found) {
  const far = new Map();
  for (const { name, gap, limit } of found) if (gap > limit) far.set(name, Math.max(far.get(name) || 0, gap));
  return far;
}

/**
 * Compares shape and movement. Each point of Blender is found in the file at rest, and those same points of the file must
 * then be where Blender shows it in every clip. So a turn is noticed even when the shape looks the same after it.
 */
function movementProblems(report, facts, explained) {
  const { seen, advice } = report;
  const findings = [];
  const unchecked = [];
  const points = Object.values(seen.still).flat();
  // One percent of an object is easy to see. Far from the middle of the scene, numbers in files are less exact.
  const inexact = ROUNDING * Math.max(largest(points.flat().map(Math.abs)), 1);
  const limits = Object.fromEntries(Object.entries(seen.still).map(([name, at]) => [name, Math.max(reach(at) * 0.01, inexact)]));
  const only = (shown, isWanted) => Object.fromEntries(Object.entries(shown).filter(([name]) => !explained.has(name) && isWanted(name)));

  const atRest = facts.pose();
  const found = findPoints(only(seen.still, () => true), limits, atRest, facts.parts);
  for (const [name, far] of farthest(found)) {
    explained.add(name);
    findings.push({ rule: "different-shape", object: name, message: `In the file it is up to ${metres(far)} away from where Blender shows it. Apply its modifiers and constraints in Blender, and export again.` });
  }
  for (const name of report.physics) explained.add(name);      // Ludic never plays physics, and has said so
  const places = new Map();
  for (const { name, places: own } of found) places.set(name, [...(places.get(name) || []), own]);

  const inFile = new Map(facts.clips.map((c) => [c.name, c]));
  const clips = seen.clips.filter((c) => inFile.has(c.name));
  const perMoment = atRest.length / 3;
  const moments = clips.reduce((sum, c) => sum + c.moments.length, 0);
  const room = Math.max(1, Math.floor(MAX_POINTS / Math.max(perMoment, 1) / Math.max(moments / Math.max(clips.length, 1), 1)));
  const lost = new Map();
  const reshaped = new Map();
  const flickers = new Map(seen.flickers.map((name) => [name, new Set()]));
  const note = (map, names, clip) => names.filter((name) => !explained.has(name)).forEach((name) => map.set(name, (map.get(name) || new Set()).add(clip.action)));
  for (const clip of clips) {
    const { seconds } = inFile.get(clip.name);
    if (Math.abs(seconds - clip.seconds) > Math.max(0.045, clip.seconds * 0.005)) {
      findings.push({ rule: "clip-length", object: clip.name, message: `It lasts ${seconds} s in the file, but ${Number(clip.seconds.toFixed(3))} s in Blender. Set the frame rate to a whole number with base 1 in Output Properties.` });
      continue;
    }
    if (clips.indexOf(clip) >= room) continue;
    for (const moment of clip.moments) {
      note(reshaped, moment.reshaped, clip);
      note(flickers, moment.flickers, clip);
      const now = facts.pose(clip.name, moment.at);
      const shown = { ...seen.still, ...moment.shown };
      // An object can be much larger now than at rest, where it may even have no size at all.
      const limitsNow = Object.fromEntries(Object.entries(shown).map(([name, at]) => [name, Math.max(limits[name], reach(at) * 0.002)]));
      // What Blender hides at this moment has no place to compare.
      const followed = only(shown, (name) => ![...moment.regrouped, ...moment.reshaped, ...moment.flickers].includes(name));
      const far = farthest([
        ...findPoints(only(shown, (name) => moment.regrouped.includes(name)), limitsNow, now, facts.parts),
        ...Object.entries(followed).flatMap(([name, at]) => at.map((p, i) => {
          const point = followPoint(p, limitsNow[name], now, places.get(name)[i]);
          places.get(name)[i] = point.places;
          return { name, limit: limitsNow[name], gap: point.gap };
        })),
      ]);
      for (const [name, gap] of far) {
        if (!lost.has(name)) lost.set(name, { far: 0, clips: new Set() });
        lost.get(name).far = Math.max(lost.get(name).far, gap);
        lost.get(name).clips.add(clip.action);
      }
    }
  }
  for (const [name, names] of reshaped) {
    lost.delete(name);
    findings.push({ rule: "movement-lost", object: name, message: `In the animation ${list([...names])} it gets other faces, and a model file holds only one fixed shape. ${advice[name] || ""}`.trim() });
  }
  for (const [name, { far, clips: names }] of lost) {
    findings.push({ rule: "movement-lost", object: name, message: `In the animation ${list([...names])} it is up to ${metres(far)} away from where Blender shows it. ${advice[name] || ""}`.trim() });
  }
  for (const name of seen.moving.filter((n) => !explained.has(n) && !lost.has(n) && !reshaped.has(n))) {
    findings.push({ rule: "movement-lost", object: name, message: `It moves in Blender without keyframes of its own, and the file does not hold that. ${advice[name] || ""}`.trim() });
  }
  const isKeyed = (name) => report.findings.some((f) => f.rule === "visibility-lost" && f.object === name);
  for (const [name, names] of flickers) {
    if (isKeyed(name) || reshaped.has(name)) continue;
    findings.push({ rule: "visibility-lost", object: name, message: `It appears or disappears ${names.size ? `in the animation ${list([...names])}` : "while Blender plays"}, and a model file cannot hold that. ${report.how_to_hide[name]}` });
  }

  const named = (some) => list(some.map((c) => c.name));
  const tooMany = clips.slice(room);
  if (tooMany.length) unchecked.push(`movement in ${named(tooMany)}, because the model has too many points and animations to compare them all`);
  if (seen.too_slow.length) unchecked.push(`movement in ${named(seen.too_slow)}, because Blender took too long to play them`);
  const linked = seen.linked.filter((c) => inFile.has(c.name));
  if (linked.length) unchecked.push(`movement in ${named(linked)}, because what it moves is linked from another .blend file`);
  const known = new Set([...seen.clips, ...seen.too_slow, ...seen.linked].map((c) => c.name));
  const strange = facts.clips.filter((c) => !known.has(c.name));
  if (strange.length) unchecked.push(`movement in ${named(strange)}, because Ludic does not know which object of the .blend file it belongs to`);
  return { findings, unchecked };
}

/** Animations that Blender has but the file does not. What belongs to hidden things is not lost, but left out on purpose. */
function lostClips({ seen, lost }, facts) {
  const inFile = new Set(facts.clips.map((c) => c.name));
  const why = (clip) => {
    if (seen.linked.includes(clip)) return "What it moves is linked from another .blend file. Select that in Blender, choose Object > Relations > Make Local > All, and export again.";
    if (clip.only.length) return `It changes only ${list(clip.only)}, and a model file holds only movement of objects, bones and shape keys. Use those instead, or make this change in the engine.`;
    if (clip.why) return clip.why;
    return "Blender did not write it, although a visible object uses it. Export one rig or object per .blend file.";
  };
  // Keyframes that only hide and show an object have a finding of their own.
  const isOnlyHiding = (clip) => clip.only.join() === "visibility";
  const missing = [...seen.clips, ...seen.too_slow, ...seen.linked].filter((c) => !inFile.has(c.name) && !isOnlyHiding(c)).map((c) => ({ name: c.action, why: why(c) }));
  const reasons = new Map([...lost, ...missing].map((c) => [c.is_part ? `${c.name} ${c.why}` : c.name, c]));
  return [...reasons.values()].map(({ name, why: reason, is_part: isPart }) => ({ rule: "animation-lost", object: name, message: `${isPart ? "Part of this animation" : "This animation"} is not in the exported file. ${reason}` }));
}

const stem = (name) => name.replace(/\.(png|jpe?g|tga|bmp|tiff?|exr|hdr|webp|dds|psd)$/i, "").toLowerCase();
/** Blender names a picture after the image or its file, and leaves out what follows the last dot, also a number as in "Skin.001". */
const namesOf = (picture) => [stem(picture.name), picture.name.replace(/\.[^.]*$/, "").toLowerCase(), stem(picture.file)].filter(Boolean);

/** Blender joins the names when it puts several pictures into one. So "brick-color" can hold "brick", unless it is a picture itself. */
function isSamePicture(inFile, picture, all) {
  const there = stem(inFile);
  if (namesOf(picture).includes(there)) return true;
  if (all.some((other) => namesOf(other).includes(there))) return false;
  return namesOf(picture).some((name) => {
    const [start, ...tiles] = name.split("<udim>");
    return `-${there}-`.includes(tiles.length ? `-${start}` : `-${start}-`);
  });
}

const BAKE_HEIGHT = "Bake it to a normal map in Blender (Render Properties > Bake, type Normal), and connect that with a Normal Map node.";

/** Pictures that Blender shows but the file does not hold, or holds in other colours. */
function lostPictures(report, facts, known) {
  const gone = new Set(known.filter((f) => f.rule === "missing-texture").map((f) => f.object));
  const present = new Set(facts.textures.filter((t) => !t.isMissing).map((t) => t.name));
  const named = new Set(facts.materials);
  return report.pictures.filter((p) => !gone.has(p.name)).flatMap((p) => {
    const inMaterial = facts.pictures.filter((f) => f.material === p.material && !(p.is_height && f.isNormalMap));
    const arrived = (named.has(p.material) ? inMaterial.map((f) => f.texture) : facts.textures.map((t) => t.name)).some((name) => present.has(name) && isSamePicture(name, p, report.pictures));
    // The same picture can be a height and a colour at once, so each use is looked at by itself.
    const isMisread = p.is_height && facts.pictures.some((f) => f.material === p.material && f.isNormalMap && isSamePicture(f.texture, p, report.pictures));
    const asHeight = !p.is_height ? [] : isMisread
      ? [{ rule: "height-as-normal", object: p.name, message: `It is a height picture in the material ${p.material}, but the file uses it as a normal map, so the surface is lit wrongly. ${BAKE_HEIGHT}` }]
      : [{ rule: "texture-lost", object: p.name, message: `The material ${p.material} uses it as a height picture, and a model file has no place for those. ${BAKE_HEIGHT}` }];
    if (!p.is_colour || (arrived && !p.changed_by.length)) return asHeight;
    const changes = p.changed_by.join(", ");
    if (arrived) return [...asHeight, { rule: "texture-changed", object: p.name, message: `The material ${p.material} changes its colours with ${changes}, but the file holds the picture without that change. Bake the material to a picture in Blender.` }];
    const why = p.is_tiled ? "it is made of UDIM tiles. Use one picture per material, or bake them into one" : facts.format === "FBX"
      ? "an .fbx file holds only pictures that are connected straight to Principled BSDF. Connect it directly, or bake the material to pictures"
      : "a .glb file has no place for it in this material. Connect it to Principled BSDF, or bake the material to pictures";
    return [...asHeight, { rule: "texture-lost", object: p.name, message: `The material ${p.material} shows it, but the file does not hold it, because ${why}.` }];
  });
}

/** Everything in which the exported file differs from Blender. */
function compareWithBlender(report, facts, known) {
  const explained = new Set(known.filter((f) => EXPLAINED.includes(f.rule)).map((f) => f.object));
  const movement = movementProblems(report, facts, explained);
  return { findings: [...lostPictures(report, facts, known), ...lostClips(report, facts), ...movement.findings], unchecked: movement.unchecked };
}

/** Files that name a folder of this computer. Others who get them would learn the user's name and where the game is kept. */
function privateFolders(files, folders) {
  const real = (dir) => { try { return fs.realpathSync(dir); } catch { return dir; } };
  const names = [...new Set([...folders, os.homedir(), os.tmpdir()].flatMap((dir) => [path.resolve(dir), real(dir)]))].filter((dir) => dir.length > 3);
  // Windows folders are also written with / and, in .glb files, with each \ doubled.
  const written = [...new Set(names.map((dir) => dir + path.sep).flatMap((dir) => [dir, dir.replaceAll("\\", "/"), dir.replaceAll("\\", "\\\\")]))].flatMap((dir) => {
    const wide = Buffer.from(dir, "utf16le");
    return [Buffer.from(dir), wide, Buffer.from(wide).swap16()];
  });
  return files.filter((file) => { const data = fs.readFileSync(file); return written.some((text) => data.includes(text)); })
    .map((file) => ({ rule: "private-folder", object: path.basename(file), message: "It contains the name of a folder on your computer, which everyone who gets the file can read. Look for it in names, notes and custom properties in Blender, and in the picture's own notes." }));
}

/** Blender names the object that has the scale. The file may show it on another one, or lose its faces by it. */
const saysTheSame = (inBlender, inFile) => (inBlender.object === inFile.object && (inBlender.rule === inFile.rule || (inBlender.rule === "saved-at-scale-0" && inFile.rule === "no-visible-faces")))
  || (SCALE_RULES.includes(inBlender.rule) && SCALE_RULES.includes(inFile.rule));

/** What to change in Blender when some of the faces that it shows did not arrive. */
function howToExportAll({ to_convert: toConvert, copies_from_nodes: copied, hidden_originals: hidden }) {
  const advice = [
    toConvert.length && `Geometry Nodes make the faces of ${list(toConvert)}, which is not a mesh. Turn it into one in Blender (Object > Convert > Mesh).`,
    copied.length && `Geometry Nodes make copies in ${list(copied)}, and a model file holds only real objects. Put a Realize Instances node right before the Group Output node of each node group.`,
    hidden.length && `A particle system shows copies of ${list(hidden)}, which is hidden, and a .glb file then leaves the copies out. Show it in Blender, or make the copies real (Object > Apply > Make Instances Real) and then remove the particle system.`,
  ].filter(Boolean);
  return advice.join(" ") || "Turn curves and text into meshes (Object > Convert) in Blender. Make copies real (Object > Apply > Make Instances Real), and then remove what made them.";
}

/** Exports a .blend file for one engine. Nothing is written unless the export is complete. */
export async function exportModel(blendFile, { target, out, blender } = {}) {
  if (!Object.hasOwn(EXPORT_TARGETS, target || "")) {
    throw new Error(`--target must be one of: ${Object.keys(EXPORT_TARGETS).join(", ")}.`);
  }
  if (!out) throw new Error("--out is required: a folder, or a file name for the export.");
  const { exts, tested_in: testedIn } = EXPORT_TARGETS[target];
  const given = path.extname(out).toLowerCase();
  const isFile = exts.includes(given);
  if (!isFile && path.extname(out) && !fs.existsSync(out)) throw new Error(`For ${target}, --out must end in ${exts.join(" or ")}, or be a folder.`);
  const outDir = path.resolve(isFile ? path.dirname(out) : out);
  const stem = isFile ? path.basename(out, path.extname(out)) : path.basename(blendFile, path.extname(blendFile));
  // With two file types, the script adds the right one: .fbx for a model with a skeleton, .glb for any other.
  const job = exts.length > 1 ? { fileName: stem, ext: isFile ? path.extname(out) : undefined } : { fileName: stem + (isFile ? path.extname(out) : exts[0]) };
  const before = fs.existsSync(blendFile) ? hash(blendFile) : null;

  return runScript(blendFile, { blender, target, ...job }, (report, staging, program) => {
    const fileName = report.file;
    if (hash(blendFile) !== before) throw new Error(`${blendFile} changed during the export. Nothing was written.`);
    const check = checkModel(path.join(staging, fileName), { target });
    if (!check.facts) throw new Error(`The export could not be checked, so nothing was written. ${check.not_checked[0]}`);
    const { facts } = check;
    if (facts.triangles !== report.triangles) {
      throw new Error(`The export has ${facts.triangles} triangles but Blender shows ${report.triangles}, so nothing was written. ${howToExportAll(report)}`);
    }

    const known = [
      ...report.findings,
      ...check.findings.filter((f) => !report.findings.some((r) => saysTheSame(r, f))),
    ];
    const compared = compareWithBlender(report, facts, known);
    const leaks = privateFolders(filesUnder(staging).map((name) => path.join(staging, name)), [path.dirname(blendFile), path.dirname(staging)]);
    const unread = [...facts.unchecked, ...compared.unchecked, ...blockedDrivers(report), ...report.not_played];

    const placed = placeExport({ staging, outDir, fileName });
    const importer = target === "unity" ? installUnityImporter(outDir) : null;
    const textures = [...placed.written, ...placed.replaced, ...placed.unchanged, ...placed.kept].filter((f) => path.basename(f) !== fileName);
    const findings = [
      ...known,
      ...compared.findings,
      ...leaks,
      ...placed.kept.map((file) => ({ rule: "old-texture-kept", object: path.basename(file), message: `${file} was changed after the last export, so it was kept and the model shows that picture. Delete it to use the one from Blender.` })),
      ...(target === "unity" ? rivalTextures(outDir, textures) : []),
    ];
    return {
      file: path.join(outDir, fileName),
      target,
      status: statusOf(findings, unread),
      findings,
      settings_tested_in: testedIn || "not run in this engine yet",
      blender: { path: program, version: report.blender },
      triangles: facts.triangles,
      bones: facts.bones,
      clips: facts.clips,
      written: importer ? [...placed.written, importer] : placed.written,
      replaced: placed.replaced,
      kept_different_textures: placed.kept,
      hidden_not_exported: report.hidden,
      animations_not_exported: report.left_out,
      not_checked: [...notesOn(report), ...unread],
    };
  });
}
