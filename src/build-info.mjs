/**
 * Records which version of a game produced a result, and finds results that are older than the game is now.
 */

import fs from "node:fs";
import path from "node:path";
import { latestResults } from "./bar.mjs";
import { describeSource } from "./game-files.mjs";
import { whyMissing } from "./private-folders.mjs";
import { sha256, writeJsonAtomic } from "./store.mjs";
import { loadTuningConfig, resolveVariantValues } from "./tuning.mjs";
import { engineTuningPath, findTuningFiles, resolveTuningPath } from "./tuning-path.mjs";
import { getLudicVersion } from "./version.mjs";

const STAMP = "ludic.build.json";
const MAX_REPORT_BYTES = 8 * 1024 * 1024;
const MAX_TUNINGS = 20;
/** How many saved reports "status" reads, newest first. */
const MAX_REPORTS = 200;
/** Evidence about a document stays good while that document is unchanged, whatever happens to the game. */
const ABOUT_DOCUMENTS = ["ai_design", "document"];

const filled = (value) => typeof value === "string" && value.trim() !== "";
const slashed = (file) => file.split(path.sep).join("/");

/** Some engines keep 32-bit numbers. This is the shortest number that is the same one in 32 bits. */
function plainNumber(n) {
  for (let digits = 1; digits < 10; digits += 1) {
    const short = Number(n.toPrecision(digits));
    if (Math.fround(short) === Math.fround(n)) return short;
  }
  return n;
}

/** A variant with its final values and a hash of them. */
export function describeTuning(variant, values) {
  const sorted = Object.keys(values).sort().map((key) => [key, plainNumber(values[key])]);
  return { variant, sha256: sha256(JSON.stringify(sorted)), values: Object.fromEntries(sorted) };
}

/** The present tuning, or why it cannot be used. Both are missing when the project has no tuning file. */
function currentTuning(projectDir) {
  try {
    return findTuningFiles(projectDir).length ? { config: loadTuningConfig(projectDir).config } : {};
  } catch (err) {
    return { problem: err.message };
  }
}

/** Why the project's tuning cannot be used, or null. A build without it would quietly play with the values in the game's code. */
export const tuningProblem = (projectDir) => currentTuning(projectDir).problem ?? null;

/** The text of a project file. A link to a file outside the project is not followed. */
function readText(dir, name) {
  const file = path.join(dir, name);
  if (!fs.existsSync(file)) return "";
  return fs.realpathSync(file).startsWith(fs.realpathSync(dir) + path.sep) ? fs.readFileSync(file, "utf8") : "";
}

/** The version number the game itself shows, from wherever its engine keeps it. */
function readAppVersion(dir) {
  const places = [
    [path.join("ProjectSettings", "ProjectSettings.asset"), /^\s*bundleVersion:\s*(\S+)/m],
    ["project.godot", /^config\/version\s*=\s*"([^"]*)"/m],
    [path.join("Config", "DefaultGame.ini"), /^ProjectVersion\s*=\s*(\S+)/m],
    ["package.json", /"version"\s*:\s*"([^"]*)"/],
  ];
  for (const [file, pattern] of places) {
    const version = pattern.exec(readText(dir, file))?.[1];
    if (version) return version;
  }
  return null;
}

/** The tuning a result was made with. `changed` holds values that were different for this run only. */
function recordTuning(config, { variant, values, changed = {} }) {
  if (!values && !config) return null;
  const name = variant || config?.active_variant || "default";
  return {
    ...describeTuning(name, values || resolveVariantValues(config, name)),
    active_variant: config?.active_variant ?? null,
    ...(Object.keys(changed).length ? { changed } : {}),
  };
}

/** The game as it is in the project folder right now. */
export function describeBuild(projectDir, { leaveOut, notCompared, gameTree, ...played } = {}) {
  const dir = path.resolve(projectDir);
  return {
    ...describeSource(dir, { tuning: slashed(path.relative(dir, resolveTuningPath(dir))), leaveOut, notCompared, gameTree }),
    app_version: readAppVersion(dir),
    platform: `${process.platform}-${process.arch}`,
    ludic_version: getLudicVersion(),
    tuning: recordTuning(currentTuning(dir).config ?? null, played),
    recorded_at: new Date().toISOString(),
  };
}

/** For a playtest that a person writes down: the game in the folder is taken to be the one that was played. */
export function describePlayedNow(projectDir) {
  const { tuning, recorded_at, ludic_version, ...build } = describeBuild(projectDir);
  return { builds: [build], tuning: tuning ? [tuning] : [], tuning_left_out: 0 };
}

export const stampPath = (projectDir) => path.join(path.dirname(engineTuningPath(projectDir)), STAMP);

/** What a game carries with it, so its play data can say which version was played. */
export function createStamp(projectDir) {
  const { commit, uncommitted_changes, source_tree, app_version, recorded_at } = describeBuild(projectDir);
  return { schema_version: "1.0.0", commit, uncommitted_changes, source_tree, app_version, stamped_at: recorded_at };
}

export function writeStamp(projectDir) {
  const file = stampPath(projectDir);
  const stamp = createStamp(projectDir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeJsonAtomic(file, stamp);
  return { file, ...stamp };
}

const plainFields = (from, names) =>
  Object.fromEntries(names.map((name) => [name, ["string", "boolean", "number"].includes(typeof from?.[name]) ? from[name] : null]));

/** Keeps only the known, plain fields of what a game said about its build. */
export function cleanPlayedBuild(build) {
  const said = plainFields(build, ["platform", "engine", "app_version"]);
  const { app_version, ...stamp } = plainFields(build?.stamp, ["commit", "uncommitted_changes", "source_tree", "stamped_at", "app_version"]);
  // Only builds that "ludic build" made have a number.
  return { ...said, app_version: said.app_version ?? app_version, stamp: { ...stamp, ...(Number.isInteger(build?.stamp?.number) ? { number: build.stamp.number } : {}) } };
}

/** Keeps only the usable entries of the values a game was played with. */
export function cleanPlayedTuning(list) {
  return (Array.isArray(list) ? list : []).filter(
    (t) =>
      t && filled(t.variant) && t.values && typeof t.values === "object" && !Array.isArray(t.values) &&
      Object.values(t.values).every((v) => typeof v === "number" && Number.isFinite(v))
  );
}

/** The values that a variant last had in this session at time t_ms. Null when the game did not record them. */
export function valuesPlayed(session, variant, t) {
  const seen = cleanPlayedTuning(session?.tuning).filter((u) => u.variant === variant && !(u.t_ms > t));
  return seen.at(-1)?.values ?? null;
}

/** Which builds and tuning values a playtest was played with, without repeats. */
export function describePlayedBuilds(sessions) {
  const builds = new Map();
  const tunings = new Map();
  for (const session of sessions) {
    const { stamp, ...rest } = cleanPlayedBuild(session?.build);
    const build = { ...rest, ...stamp };
    builds.set(JSON.stringify(build), build);
    for (const { variant, values } of cleanPlayedTuning(session?.tuning)) {
      const tuning = describeTuning(variant, values);
      tunings.set(variant + tuning.sha256, tuning);
    }
  }
  const all = [...tunings.values()];
  return { builds: [...builds.values()], tuning: all.slice(-MAX_TUNINGS), tuning_left_out: Math.max(0, all.length - MAX_TUNINGS) };
}

function tuningChanges(recorded, { config, problem }) {
  if (problem) return ["the tuning could not be compared, because the tuning file has a mistake (see \"ludic tuning-validate\")"];
  if (!config) return recorded ? ["the tuning file is gone"] : [];
  if (!recorded) return ["the tuning it was made with was not recorded"];
  const { variant, values, changed = {} } = recorded;
  if (variant !== "default" && !(variant in config.variants)) return [`variant ${variant} no longer exists`];
  const now = describeTuning(variant, resolveVariantValues(config, variant));
  if (now.sha256 === recorded.sha256) return [];
  const show = (value) => value ?? "missing";
  const keys = [...new Set([...Object.keys(values), ...Object.keys(now.values)])].filter((key) => values[key] !== now.values[key]);
  const tried = keys.filter((key) => key in changed).map((key) => `${key} ${values[key]} instead of ${show(now.values[key])}`);
  const edited = keys.filter((key) => !(key in changed)).map((key) => `${key} ${show(values[key])} → ${show(now.values[key])}`);
  return [
    ...(tried.length ? [`it tried values that variant ${variant} does not have: ${tried.join(", ")}`] : []),
    ...(edited.length ? [`tuning of variant ${variant} is different now: ${edited.join(", ")}`] : []),
  ];
}

function fileChanges(build, now) {
  if (!build.source_tree) return now.source_tree ? ["its game version was not recorded"] : [];
  if (!now.source_tree) return [`the game files could not be compared: ${now.source_problem}`];
  // Notes beside the game are not part of it. Older records have only the tree with them.
  if (build.game_tree && now.game_tree) return now.game_tree !== build.game_tree ? ["game files have changed since"] : [];
  return now.source_tree !== build.source_tree ? ["game files have changed since"] : [];
}

function buildChanges(build, now, tuning) {
  if (!build) return ["its game version was not recorded"];
  const { variant, active_variant = variant } = build.tuning || {};
  // A result for a variant that was not the active one stays true when the active one changes.
  const active = tuning.config?.active_variant;
  const switched = variant && active && variant === active_variant && active !== variant;
  return [
    ...fileChanges(build, now),
    ...(switched ? [`the active variant was ${variant} and is now ${active}`] : []),
    ...tuningChanges(build.tuning, tuning),
  ];
}

function playtestChanges(played, now, tuning) {
  if (!played) return ["its game version was not recorded"];
  const tunings = played.tuning.length ? played.tuning : [null];
  return [...new Set([...played.builds.flatMap((b) => fileChanges(b, now)), ...tunings.flatMap((t) => tuningChanges(t, tuning))])];
}

/** Why a saved report, such as a simulation result or an archived playtest, may be out of date. Null if it names no build. */
function reportChanges(file, now, tuning) {
  try {
    if (!file.endsWith(".json") || fs.statSync(file).size > MAX_REPORT_BYTES) return null;
    const { build, bundle } = JSON.parse(fs.readFileSync(file, "utf8"));
    if (Array.isArray(bundle?.sessions)) return playtestChanges(describePlayedBuilds(bundle.sessions), now, tuning);
    return build && typeof build === "object" && "source_tree" in build ? buildChanges(build, now, tuning) : null;
  } catch {
    return null;
  }
}

/** The state of each file a criterion cites, so a later edit can be noticed. */
export function describeRefs(projectDir, refs) {
  return Object.fromEntries(refs.filter((r) => r.hit?.type === "file").map((r) => [r.ref, sha256(fs.readFileSync(r.hit.path))]));
}

function criterionChanges(projectDir, state, criterion, now, tuning) {
  const reasons = [];
  let dated = false;
  for (const [ref, hash] of Object.entries(criterion.ref_files || {})) {
    const file = path.resolve(projectDir, ref.replace(/#.*$/, ""));
    const direct = path.resolve(projectDir, ref);
    const found = [direct, file].find((f) => fs.existsSync(f));
    if (!found) reasons.push(whyMissing(ref));
    else if (sha256(fs.readFileSync(found)) !== hash) reasons.push(`${ref} was edited after it was cited`);
    const changes = found && reportChanges(found, now, tuning);
    if (changes) {
      dated = true;
      reasons.push(...changes.map((r) => `${ref}: ${r}`));
    }
  }
  for (const id of String(criterion.ref || "").split(",").map((r) => r.trim())) {
    const pt = state.playtests.find((p) => p.id === id);
    const card = state.scorecards.find((s) => s.id === id);
    if (!pt && !card) continue;
    dated = true;
    reasons.push(...(pt ? playtestChanges(pt.played, now, tuning) : buildChanges(card.build, now, tuning)).map((r) => `${id}: ${r}`));
  }
  // Evidence that names its own build is judged by that one, not by the day the criterion was completed.
  if (!dated && !ABOUT_DOCUMENTS.includes(criterion.evidence_type)) reasons.push(...buildChanges(criterion.build, now, tuning));
  return reasons;
}

/** Saved results that no record or criterion already speaks for, oldest first. */
function looseReports(projectDir, state) {
  const root = path.join(projectDir, "ludic");
  if (!fs.existsSync(root)) return [];
  const spokenFor = new Set([
    ...state.playtests.map((pt) => pt.bundle),
    ...Object.values(state.stages).flatMap((stage) => stage.criteria.flatMap((c) => Object.keys(c.ref_files || {}))),
  ]);
  const found = [];
  const look = (folder) => {
    for (const entry of fs.readdirSync(path.join(root, folder), { withFileTypes: true })) {
      const name = folder ? `${folder}/${entry.name}` : entry.name;
      if (entry.name.startsWith(".") || name === "backups" || name === "STATE.json") continue;
      if (entry.isDirectory()) look(name);
      else if (entry.isFile() && name.endsWith(".json") && !spokenFor.has(`ludic/${name}`)) {
        const file = path.join(root, name);
        found.push({ id: `ludic/${name}`, file, at: fs.statSync(file).mtimeMs });
      }
    }
  };
  look("");
  return found.sort((a, b) => a.at - b.at).slice(-MAX_REPORTS);
}

/** Evidence that may no longer describe the game, each with the reasons. Nothing is blocked because of it. */
export function findOlderEvidence(projectDir, state) {
  // With the game alone too, so that a note written since does not make evidence look older.
  const now = describeBuild(projectDir, { gameTree: true });
  const tuning = currentTuning(projectDir);
  const found = [];
  const add = (kind, id, reasons) => reasons?.length && found.push({ kind, id, reasons });
  for (const stage of Object.values(state.stages)) {
    for (const c of stage.criteria) {
      if (c.status === "complete" && !c.legacy_unverified) add("criterion", c.id, criterionChanges(projectDir, state, c, now, tuning));
    }
  }
  for (const pt of state.playtests) add("playtest", pt.id, playtestChanges(pt.played, now, tuning));
  for (const test of latestResults(projectDir)) add("bar", test.id, buildChanges(test.build, now, tuning));
  for (const card of state.scorecards) add("scorecard", card.id, buildChanges(card.build, now, tuning));
  for (const { id, file } of looseReports(projectDir, state)) add("report", id, reportChanges(file, now, tuning));
  return found;
}

export function renderOlderEvidence(found) {
  if (!found.length) return "";
  const latest = (list, max) => [
    ...(list.length > max ? [`- ${list.length - max} more; see them all with "ludic status --json".`] : []),
    ...list.slice(-max).map((f) => `- ${f.id}: ${f.reasons.join("; ")}`),
  ];
  // Saved reports get less room, because nothing in the records rests on them.
  const lines = [...latest(found.filter((f) => f.kind !== "report"), 12), ...latest(found.filter((f) => f.kind === "report"), 5)];
  return `\nEvidence that may be out of date •\n${lines.join("\n")}\n`;
}
