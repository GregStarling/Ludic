/** Compares a project's images, sounds and text with the rules in ludic/STYLE.json. */

import fs from "node:fs";
import path from "node:path";
import { assetKind } from "./asset-kinds.mjs";
import { contrastRatio, parseColor, toLinear } from "./css-values.mjs";
import { openQuestions } from "./direction-files.mjs";
import { measureLoudness, readMediaInfo, readPixels } from "./media.mjs";
import { statusOf } from "./models.mjs";
import { covers, isLudicFile, slashed } from "./places.mjs";
import { listGameFiles, listSkippedFolders } from "./probe.mjs";
import { languageOf } from "./source-text.mjs";
import { getLudicDir } from "./state.mjs";
import { findTextContrast, findTextSizes, gatherFacts, readSource } from "./ui-text.mjs";

const MAX_TEXT_BYTES = 8 * 1024 * 1024;
/** The rules that Ludic measures, by the part of STYLE.json they are in. */
const MEASURED = {
  visual: ["palette", "palette_tolerance", "palette_coverage", "data_textures", "pixel_scale", "max_image_size"],
  audio: ["loudness", "max_peak_db", "sample_rates"],
  ui: ["type_scale", "min_text_px", "min_contrast"],
};
/** Decided by the project and kept by people, except for contrast_pairs, which needs no file. */
const DESCRIBED = {
  visual: ["contrast_pairs", "texels_per_metre", "shape_language", "line_weight", "lighting", "animation_style", "references", "banned_looks"],
  audio: ["sound_palette", "music_intent", "mix_priorities"],
  ui: ["hud_hierarchy", "component_states"],
};
/** Files of paint programs that an engine can import as they are. */
const PAINT_FILES = new Set([".psd", ".psb", ".ase", ".aseprite"]);

const isEmpty = (value) => value === null || value === undefined || (typeof value === "string" && !value.trim()) || (Array.isArray(value) && !value.length);
const round = (value, digits = 1) => Number(value.toFixed(digits));
const hex = (rgb) => `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;

const isColors = (list, n) => Array.isArray(list) && list.length >= n && list.every((c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c));
const isNumber = (low, high) => (v) => typeof v === "number" && v >= low && v <= high;
const isNumbers = (v) => Array.isArray(v) && v.every((n) => typeof n === "number" && n > 0);
const isText = (v) => typeof v === "string" && v.trim() !== "";
/** A mistake in a rule must be reported, because a rule that cannot be read would otherwise never be broken. */
const VALID = {
  "visual.palette": [(v) => isColors(v, 1), 'a list of colors such as "#1b2a41"'],
  "visual.palette_tolerance": [isNumber(0, 100), "a number from 0 to 100"],
  "visual.palette_coverage": [isNumber(0, 100), "a number from 0 to 100"],
  "visual.contrast_pairs": [(v) => Array.isArray(v) && v.every((p) => p?.name && isColors(p.colors, 2) && p.colors.length === 2 && isNumber(1, 21)(p.min)), "a list of {name, colors, min}"],
  "visual.pixel_scale": [(v) => Number.isInteger(v) && v > 0, "a whole number above 0"],
  "visual.texels_per_metre": [isNumber(Number.MIN_VALUE, Infinity), "a number above 0"],
  "visual.max_image_size": [isNumber(1, Infinity), "a number above 0"],
  "audio.loudness": [(v) => Array.isArray(v) && v.every((l) => isText(l?.files) && isNumber(-70, 0)(l.max_lufs)), "a list of {files, max_lufs} with max_lufs from -70 to 0"],
  "audio.max_peak_db": [isNumber(-100, 0), "a number from -100 to 0"],
  "audio.sample_rates": [isNumbers, "a list such as [44100, 48000]"],
  "ui.type_scale": [isNumbers, "a list of sizes such as [16, 20, 28]"],
  "ui.min_text_px": [isNumber(1, Infinity), "a number above 0"],
  "ui.min_contrast": [isNumber(1, 21), "a number from 1 to 21"],
};

export function loadStyle(projectDir) {
  const file = path.join(getLudicDir(projectDir), "STYLE.json");
  if (!fs.existsSync(file)) throw new Error('This project has no ludic/STYLE.json. Run "ludic init" in it; that adds missing files and changes no others.');
  let style;
  try {
    style = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error(`ludic/STYLE.json is not valid JSON (${err.message}).`);
  }
  for (const part of Object.keys(MEASURED)) if (!style?.[part] || typeof style[part] !== "object") throw new Error(`ludic/STYLE.json has no "${part}" part.`);
  for (const [name, [isValid, wanted]] of Object.entries(VALID)) {
    const [part, key] = name.split(".");
    const value = style[part][key];
    if (!isEmpty(value) && value !== "any" && !isValid(value)) throw new Error(`ludic/STYLE.json: ${name} must be ${wanted}, or "any" for no limit.`);
  }
  const { data_textures: data } = style.visual;
  if (data !== undefined && data !== null && !(Array.isArray(data) && data.every(isText))) {
    throw new Error('ludic/STYLE.json: visual.data_textures must be a list of file patterns such as ["**/*_normal.*"], or [] for none.');
  }
  const { exceptions = [] } = style;
  if (!Array.isArray(exceptions) || !exceptions.every((item) => isText(item?.files) && isText(item.reason))) {
    throw new Error('ludic/STYLE.json: exceptions must be a list, and every exception needs files and a reason, both as text. For example: [{"files": "art/dream/**", "reason": "The dream has its own colors"}]');
  }
  return style;
}

/** Everything that nobody has decided yet. With `parts`, only the rules that Ludic measures in those parts. */
export function undecided(projectDir, style, parts) {
  const isOpen = (part, key) => (key === "data_textures" ? style[part][key] === null || style[part][key] === undefined : isEmpty(style[part][key]));
  const open = (rules, part) => rules[part].filter((key) => isOpen(part, key)).map((key) => `STYLE.json: ${part}.${key}`);
  if (parts) return parts.flatMap((part) => open(MEASURED, part));
  return [
    ...(isEmpty(style.feelings) ? ["STYLE.json: feelings"] : []),
    ...Object.keys(MEASURED).flatMap((part) => [...open(MEASURED, part), ...open(DESCRIBED, part)]),
    ...openQuestions(getLudicDir(projectDir)),
  ];
}

/** Oklab, where the same distance looks about equally different for every color. Lightness runs from 0 to 100. */
function toOklab(rgb) {
  const [r, g, b] = rgb.map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    100 * (0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s),
    100 * (1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s),
    100 * (0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s),
  ];
}

/** Every solid color in an image with its number of pixels. Soft edges mix two colors, so they are left out. */
function countColors({ rgba }) {
  const colors = new Map();
  for (const solidFrom of [250, 1]) {
    for (let i = 0; i < rgba.length; i += 4) {
      if (rgba[i + 3] < solidFrom) continue;
      const key = (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2];
      colors.set(key, (colors.get(key) || 0) + 1);
    }
    // An image without any solid pixel, such as smoke, is judged by the ones it has.
    if (colors.size) break;
  }
  return colors;
}

/** How much of an image fits the palette, and the most common color that does not. */
export function comparePalette(image, palette, tolerance) {
  const wanted = palette.map((color) => toOklab(parseColor(color)));
  let fits = 0;
  let total = 0;
  let worst = null;
  for (const [key, count] of countColors(image)) {
    const rgb = [key >> 16, (key >> 8) & 255, key & 255];
    const lab = toOklab(rgb);
    const distance = Math.min(...wanted.map((w) => Math.hypot(w[0] - lab[0], w[1] - lab[1], w[2] - lab[2])));
    total += count;
    // Rounding must not make an exact match fail.
    if (distance <= tolerance + 1e-6) fits += count;
    else if (!worst || count > worst.count) worst = { count, color: hex(rgb), distance: round(distance) };
  }
  return { coverage: total ? (100 * fits) / total : 100, worst };
}

/** Whether every drawn pixel is a square of `scale` image pixels. What is fully see-through has no color to compare. */
export function isPixelScale({ width, height, rgba }, scale) {
  if (width % scale || height % scale) return false;
  const pixels = new Uint32Array(rgba.buffer, rgba.byteOffset, width * height);
  const seen = (at) => (rgba[at * 4 + 3] ? pixels[at] : 0);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (seen(y * width + x) !== seen((y - (y % scale)) * width + x - (x % scale))) return false;
    }
  }
  return true;
}

const NORMAL_NAMES = new Set(["n", "nrm", "nor", "norm", "nmap", "normal", "normals", "normalmap"]);

/** True for "rock_n.png", "RockNormal.png" and "rock_normal_gl_2k.png". */
function isNamedNormalMap(rel) {
  const words = path.posix.parse(rel).name.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase().split(/[^a-z0-9]+/);
  while (/^(map|gl|dx|ogl|opengl|directx|\d+k?)$/.test(words.at(-1))) words.pop();
  return NORMAL_NAMES.has(words.at(-1));
}

const MAX_SAMPLES = 250_000;
/**
 * The ways in which engines store a direction in a normal map, as [x, y, z] from 0 to 255. Undefined means that a pixel
 * does not fit, and null that nothing was drawn there. With two channels, z follows from the others.
 */
const NORMAL_LAYOUTS = [
  (r, g, b, a) => (a && r + g + b ? [r, g, b] : null),
  (r, g, b, a) => (a && r + g + b ? (b <= 8 || b >= 247 ? [r, g] : undefined) : null),
  (r, g, b, a) => (r + g + b + a ? ((r >= 247 || r === g) && (b >= 247 || b === g) ? [a, g] : undefined) : null),
];

/** Whether a picture is mostly blue-violet, or one of the other layouts, as a normal map is. A sprite called "player_n" is not. */
export function looksLikeNormalMap({ rgba }) {
  const step = 4 * Math.ceil(rgba.length / 4 / MAX_SAMPLES);
  return NORMAL_LAYOUTS.some((read) => {
    let used = 0;
    let fits = 0;
    let [sumX, sumY] = [0, 0];
    for (let i = 0; i < rgba.length; i += step) {
      const direction = read(rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]);
      if (direction === null) continue;
      used += 1;
      if (!direction) continue;
      const [x, y, z] = direction.map((v) => v / 127.5 - 1);
      const length = Math.hypot(x, y, z ?? 0);
      // Every direction has length 1 and points out of the surface.
      if (z === undefined ? length > 1.05 : z < 0 || Math.abs(length - 1) > 0.25) continue;
      fits += 1;
      sumX += x;
      sumY += y;
    }
    // Slopes in all directions cancel out. A blue sky also has valid directions, but they all point the same way.
    return fits > 0 && fits / used >= 0.9 && Math.abs(sumX / fits) < 0.25 && Math.abs(sumY / fits) < 0.25;
  });
}

async function checkImage(full, rel, { visual }, report) {
  const info = readMediaInfo(full);
  if (info.problem) return report.unchecked(rel, info.problem);
  const longest = Math.max(info.width, info.height);
  if (typeof visual.max_image_size === "number" && longest > visual.max_image_size) {
    report.found("max_image_size", rel, `${info.width} x ${info.height}`, `at most ${visual.max_image_size} on the longest side`);
  }
  const hasPalette = Array.isArray(visual.palette) && visual.palette_tolerance !== "any" && visual.palette_coverage !== "any";
  const isNamedData = hasPalette && (visual.data_textures || []).some((place) => covers(place, rel));
  const mayBeNormalMap = isNamedData && isNamedNormalMap(rel);
  const usesScale = typeof visual.pixel_scale === "number" && visual.pixel_scale > 1;
  const needsPixels = usesScale || (hasPalette && (!isNamedData || mayBeNormalMap));
  const image = needsPixels ? await readPixels(full) : null;
  if (image?.unchecked) return report.unchecked(rel, image.unchecked);
  const isData = isNamedData && (!mayBeNormalMap || looksLikeNormalMap(image));
  if (isData) report.data(rel);
  else if (hasPalette) {
    const { coverage, worst } = comparePalette(image, visual.palette, visual.palette_tolerance ?? 6);
    const needed = visual.palette_coverage ?? 95;
    const name = mayBeNormalMap ? ". It is named like a normal map, but its pixels do not look like one" : "";
    if (coverage < needed) report.found("palette", rel, `${round(coverage)}% fits the palette; most common other color ${worst.color}, distance ${worst.distance}${name}`, `${needed}%`);
  }
  if (usesScale && !isPixelScale(image, visual.pixel_scale)) {
    report.found("pixel_scale", rel, `${info.width} x ${info.height} with smaller or uneven pixels`, `squares of ${visual.pixel_scale} x ${visual.pixel_scale}`);
  }
  return report.checked(rel, image?.reader);
}

async function checkSound(full, rel, { audio }, report) {
  const info = readMediaInfo(full);
  if (Array.isArray(audio.sample_rates) && info.sample_rate && !audio.sample_rates.includes(info.sample_rate)) {
    report.found("sample_rates", rel, `${info.sample_rate} Hz`, audio.sample_rates.map((rate) => `${rate} Hz`).join(" or "));
  }
  const limits = Array.isArray(audio.loudness) ? audio.loudness.filter((entry) => covers(entry.files, rel)) : [];
  const [limit] = limits.sort((a, b) => a.max_lufs - b.max_lufs);
  const usesPeak = typeof audio.max_peak_db === "number";
  if (!limit && !usesPeak) return info.problem ? report.unchecked(rel, info.problem) : report.checked(rel);
  const sound = await measureLoudness(full);
  if (sound.unchecked) return report.unchecked(rel, sound.unchecked);
  if (limit && sound.lufs !== null && sound.lufs > limit.max_lufs + 0.05) report.found("loudness", rel, `${round(sound.lufs)} LUFS`, `at most ${limit.max_lufs} LUFS (${limit.files})`);
  if (usesPeak && sound.peak_db !== null && sound.peak_db > audio.max_peak_db + 0.05) report.found("max_peak_db", rel, `${round(sound.peak_db)} dB`, `at most ${audio.max_peak_db} dB`);
  return report.checked(rel, sound.reader);
}

const isRuled = ({ ui }) => ({ sizes: typeof ui.min_text_px === "number" || Array.isArray(ui.type_scale), contrast: typeof ui.min_contrast === "number" });

function checkText(full, rel, ext, style, { facts, sources }, report) {
  if (fs.statSync(full).size > MAX_TEXT_BYTES) return report.unchecked(rel, "It is too large to search for text sizes.");
  const { ui } = style;
  const ruled = isRuled(style);
  const source = sources.get(full) ?? readSource(fs.readFileSync(full, "utf8"), ext);
  let isMeasured = false;
  for (const { line, px, why, grows, rem } of ruled.sizes ? findTextSizes(source, facts) : []) {
    const place = `${rel}:${line}`;
    if (why) {
      report.unchecked(rel, `The size of this text is not known: ${why}.`, place);
      continue;
    }
    isMeasured = true;
    if (rem) report.usedRem();
    const size = `${round(px, 2)} px${grows ? " at its smallest" : ""}`;
    // 12pt is 16 px, also when the computer is a hair below.
    if (typeof ui.min_text_px === "number" && px < ui.min_text_px - 0.01) report.found("min_text_px", place, size, `at least ${ui.min_text_px} px`);
    else if (!Array.isArray(ui.type_scale)) continue;
    else if (grows) report.unchecked(rel, "The size of this text changes with the window, so it cannot be compared with type_scale.", place);
    else if (!ui.type_scale.some((wanted) => Math.abs(wanted - px) < 0.01)) report.found("type_scale", place, size, ui.type_scale.join(", "));
  }
  for (const { line, name, ratio, why } of ruled.contrast ? findTextContrast(source, facts) : []) {
    const place = `${rel}:${line}`;
    if (why) {
      report.unchecked(rel, `The contrast in "${name}" is not known: ${why}.`, place);
      continue;
    }
    isMeasured = true;
    if (ratio < ui.min_contrast) report.found("min_contrast", place, `${round(ratio, 2)} in "${name}"`, `at least ${ui.min_contrast}`);
  }
  return isMeasured ? report.checked(rel) : undefined;
}

/**
 * Variables and the size of 1rem can come from any file of the project, also when only one is checked. The files to
 * check come back as `sources`, so that none of them is read twice.
 */
function readFacts(files, toCheck) {
  const checked = new Set(toCheck.map((file) => file.full));
  const sources = new Map();
  function* readAll() {
    for (const { full, rel } of files) {
      const ext = path.extname(rel).toLowerCase();
      if (!["css", "scss", "js", "page"].includes(languageOf(ext)) || isLudicFile(rel) || fs.statSync(full).size > MAX_TEXT_BYTES) continue;
      const source = readSource(fs.readFileSync(full, "utf8"), ext);
      if (checked.has(full)) sources.set(full, source);
      yield source;
    }
  }
  return { facts: gatherFacts(readAll()), sources };
}

/** The files to check, and the folders that were left out of them. */
function chooseFiles(root, project, names) {
  const skipped = listSkippedFolders(root);
  if (!names.length) return { files: project, skipped, empty: [] };
  const files = new Map();
  const left = new Set();
  const empty = [];
  for (const name of names) {
    const full = path.resolve(root, name);
    if (!fs.existsSync(full)) throw new Error(`There is no file or folder "${name}".`);
    const rel = slashed(path.relative(root, full));
    if (!fs.statSync(full).isDirectory()) {
      files.set(rel, { full, rel, isNamed: true });
      continue;
    }
    const start = rel ? `${rel}/` : "";
    let inside = project.filter((file) => file.rel.startsWith(start));
    let without = skipped.filter((folder) => folder.startsWith(start));
    // Naming a folder that is left out otherwise, or one outside the project, means that it should be checked.
    if (!inside.length) {
      inside = listGameFiles(full).map((file) => ({ full: path.join(full, file), rel: start + slashed(file) }));
      without = listSkippedFolders(full).map((folder) => start + folder);
    }
    inside = inside.map((file) => ({ ...file, isInNamedFolder: start !== "" }));
    if (!inside.some((file) => kindOf(file, project))) empty.push(start || "./");
    for (const file of inside) if (!files.has(file.rel)) files.set(file.rel, file);
    for (const folder of without) left.add(folder);
  }
  return { files: [...files.values()], skipped: [...left], empty };
}

/** Whether a file is in a folder whose pictures end up in the game: Unity's Assets, a Godot project, or a public web folder. */
function shipsWithGame(rel, project) {
  // Unity ignores folders that end in ~.
  if (/(^|\/)Assets\//.test(rel)) return !/~\//.test(rel);
  if (/(^|\/)(public|static|www)\//.test(rel)) return true;
  const holds = (marker) => project.some((file) => path.posix.basename(file.rel) === marker && rel.startsWith(file.rel.slice(0, -marker.length)));
  return holds("project.godot") && !holds(".gdignore");
}

/** Which check a file gets, or null when the style rules say nothing about it. */
function kindOf({ rel, isNamed, isInNamedFolder }, project) {
  if (isLudicFile(rel) && !isNamed) return null;
  const ext = path.extname(rel).toLowerCase();
  if (languageOf(ext)) return "text";
  const kind = assetKind(rel);
  if (kind === "image" || kind === "texture" || (PAINT_FILES.has(ext) && (isNamed || isInNamedFolder || shipsWithGame(rel, project)))) return "image";
  if (kind === "audio" || kind === "engine_asset") return kind;
  return isNamed ? "other" : null;
}

const PARTS = { image: "visual", audio: "audio", text: "ui" };

/**
 * Checks the named files, or everything in the project.
 * The status is "passed" only when every rule is decided and kept, and every file could be measured. For named files only
 * the rules about them have to be decided.
 */
export async function checkStyle(projectDir, named = []) {
  const root = path.resolve(projectDir);
  // Naming the project's own folder is the same as naming nothing.
  const names = named.every((name) => path.resolve(root, name) === root) ? [] : named;
  const style = loadStyle(root);
  const findings = [];
  const unchecked = [];
  const excepted = [];
  const dataTextures = [];
  const readers = {};
  const notes = [];
  let notMeasured = null;
  let usedRem = false;
  const report = {
    found: (rule, file, found, wanted) => findings.push({ rule, file, found, wanted }),
    unchecked: (file, reason, place = file) => {
      unchecked.push({ file: place, reason });
      notMeasured ??= file;
    },
    checked: (_file, reader = "ludic") => void (readers[reader] = (readers[reader] || 0) + 1),
    data: (file) => dataTextures.push(file),
    usedRem: () => (usedRem = true),
  };

  for (const pair of Array.isArray(style.visual.contrast_pairs) ? style.visual.contrast_pairs : []) {
    const ratio = contrastRatio(...pair.colors.map(parseColor));
    if (ratio < pair.min) report.found("contrast_pairs", "ludic/STYLE.json", `${round(ratio, 2)} for "${pair.name}"`, `at least ${pair.min}`);
  }
  const project = listGameFiles(root).map((rel) => ({ full: path.join(root, rel), rel: slashed(rel) }));
  const { files, skipped, empty } = chooseFiles(root, project, names);
  const isExcepted = (file) => {
    const exception = (style.exceptions || []).find((item) => covers(item.files, file));
    if (exception) excepted.push({ file, reason: exception.reason });
    return Boolean(exception);
  };
  for (const folder of empty) if (!isExcepted(folder)) report.unchecked(folder, "It holds no picture, sound or text that the style rules are about.");
  const ruled = isRuled(style);
  const needsFacts = (ruled.sizes || ruled.contrast) && files.some((file) => kindOf(file, project) === "text");
  const text = needsFacts ? readFacts([...new Map([...project, ...files].map((file) => [file.full, file])).values()], files) : null;
  const kinds = new Set();
  for (const file of files) {
    const { full, rel } = file;
    const ext = path.extname(rel).toLowerCase();
    const kind = kindOf(file, project);
    if (!kind) continue;
    kinds.add(kind);
    if (isExcepted(rel)) continue;
    if (kind === "engine_asset") report.unchecked(rel, "Only Unreal can read this file.");
    else if (kind === "audio") await checkSound(full, rel, style, report);
    else if (kind === "image") await checkImage(full, rel, style, report);
    else if (kind === "other") report.unchecked(rel, `The style rules are about pictures, sounds and text sizes, not about ${ext || "such"} files.`);
    else if (text) checkText(full, rel, ext, style, text, report);
  }

  const open = undecided(root, style, names.length ? Object.keys(PARTS).filter((kind) => kinds.has(kind)).map((kind) => PARTS[kind]) : undefined);
  if (open.length) notes.push('Decide what is listed under "undecided". In STYLE.json, write a value, or "any" if there is no limit.');
  if (unchecked.length) {
    notes.push(
      `Ludic could not check everything. Look at what is listed under "unchecked" yourself. When a file is fine, add it to "exceptions" in ludic/STYLE.json, without a line number: ${JSON.stringify({ files: notMeasured, reason: "Who looked at it, and why it is fine" })}`
    );
  }
  if (dataTextures.length) notes.push('The files under "data_textures" were not compared with the palette, because they hold data and not colors. Is one of them a normal picture? Then rename it, or change data_textures in ludic/STYLE.json.');
  if (skipped.length) notes.push('The folders under "skipped_folders" were left out, because a tool makes their files again. Name one to check it: ludic style-check <folder>');
  if (usedRem) notes.push(`1rem was read as ${round(text.facts.rem.px, 2)} px.`);
  return {
    status: statusOf([...findings, ...open], unchecked),
    checked: Object.values(readers).reduce((sum, n) => sum + n, 0),
    readers,
    findings,
    undecided: open,
    unchecked,
    excepted,
    data_textures: dataTextures,
    skipped_folders: skipped,
    notes,
  };
}
