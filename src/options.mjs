/**
 * Several versions of something that is judged by feel or look. The agent looks at each one, rejects the weak ones
 * with a reason, and shows the person only the best, or says that none is good enough.
 */

import fs from "node:fs";
import path from "node:path";
import { requirePerson } from "./person.mjs";
import { slashed } from "./places.mjs";
import { assertRecordsWritable, getLudicDir, loadState } from "./state.mjs";
import { sha256, undoOnFailure, withProjectLock, writeJsonAtomic } from "./store.mjs";
import { activeEntries, checkAbout, filled, loadTaste, tasteFile } from "./taste-file.mjs";
import { addEntry, askAbout, describeEntry, findConflicts, TasteConflict, whyNoLonger } from "./taste.mjs";
import { loadTuningConfig, resolveVariantValues } from "./tuning.mjs";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VERSION = "1.0.0";
export const DEFAULT_AT_LEAST = 3;
/** These can only be judged by playing. */
const PLAYED = ["feel", "controls", "camera", "pacing", "difficulty"];
/** These can only be judged by seeing them. */
const SEEN = ["look", "interface"];
const FROM_PLAYING = /^(ludic\/(captures|moments|playtests|checks)\/|ludic-builds\/)/;
const PICTURE = /\.(png|jpe?g|webp|gif)$/i;
const VISIBLE = /\.(png|jpe?g|webp|gif|mp4|webm|mov)$/i;
const MEDIA = /\.(png|jpe?g|webp|gif|mp4|webm|mov|wav|ogg|mp3)$/i;
/** Documents in which a project names the games and works it looks up to. */
const DIRECTION = ["BAR.json", "VISION.md", "DESIGN.md", "ART.md", "AUDIO.md", "UI.md", "STYLE.json"];

const optionsDir = (projectDir) => path.join(getLudicDir(projectDir), "options");
const fileOf = (projectDir, id) => path.join(optionsDir(projectDir), `${id}.json`);
const readIfThere = (file) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "");

function needText(text, what) {
  if (!filled(text)) throw new Error(what);
  return text.trim();
}

export function loadOptions(projectDir, id) {
  const file = /^OPT-\d+$/.test(id ?? "") && fileOf(projectDir, id);
  if (!file || !fs.existsSync(file)) throw new Error(`There are no options "${id ?? ""}" in this project. "ludic options" lists them.`);
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error(`${file} is not valid JSON (${err.message}). Nothing was changed.`);
  }
}

export function listOptions(projectDir) {
  const dir = optionsDir(projectDir);
  if (!fs.existsSync(dir)) return [];
  const number = (name) => Number(name.match(/\d+/)[0]);
  return fs.readdirSync(dir).filter((name) => /^OPT-\d+\.json$/.test(name)).sort((a, b) => number(a) - number(b)).map((name) => loadOptions(projectDir, name.replace(/\.json$/, "")));
}

function save(projectDir, set) {
  fs.mkdirSync(optionsDir(projectDir), { recursive: true });
  writeJsonAtomic(fileOf(projectDir, set.id), set);
  return set;
}

function changeOptions(projectDir, id, change, { byPerson = false } = {}) {
  loadState(projectDir);
  return withProjectLock(projectDir, () => {
    assertRecordsWritable(projectDir);
    const set = loadOptions(projectDir, id);
    if (set.choice && !byPerson) throw new Error(`The person has already chosen ${set.choice.version} in ${id}. Start a new set for a new question.`);
    const result = change(set);
    save(projectDir, set);
    return result;
  });
}

export function startOptions(projectDir, { question, about, atLeast = DEFAULT_AT_LEAST, now = new Date().toISOString() }) {
  needText(question, "Say what is being decided, for example --question \"How heavy should the jump feel?\".");
  refuseQuotes(question);
  checkAbout(about);
  if (!Number.isInteger(atLeast) || atLeast < 2) throw new Error("--at-least is a whole number, 2 or more. One version is not a choice.");
  loadState(projectDir);
  return withProjectLock(projectDir, () => {
    assertRecordsWritable(projectDir);
    const last = listOptions(projectDir).at(-1);
    const id = `OPT-${String(last ? Number(last.id.slice(4)) + 1 : 1).padStart(3, "0")}`;
    return save(projectDir, { schema_version: VERSION, id, created_at: now, question: question.trim(), about, at_least: atLeast, versions: [], result: null, choice: null });
  });
}

// --- What a version is --------------------------------------------------------------------------------------------

/** A file inside the project, as a path from its folder. Null when it is not there. */
function projectFile(projectDir, name) {
  const root = fs.realpathSync(path.resolve(projectDir));
  const full = path.resolve(root, name);
  if (!fs.existsSync(full)) return null;
  const real = fs.realpathSync(full);
  if (!real.startsWith(root + path.sep)) throw new Error(`"${name}" is outside the project, so it would be missing on another computer. Copy it into the project first.`);
  return { full: real, rel: slashed(path.relative(root, real)), stat: fs.statSync(real) };
}

const hashFile = (file) => sha256(fs.readFileSync(file));

function readVersionFiles(projectDir, names) {
  return names.map((name) => {
    const found = projectFile(projectDir, name);
    if (!found?.stat.isFile() || !found.stat.size) throw new Error(`"${name}" is not a file with content in this project.`);
    return { file: found.rel, sha256: hashFile(found.full) };
  });
}

/** Two versions with the same fingerprint are the same thing, whatever they are called. */
function fingerprint(values, hashes) {
  return sha256(JSON.stringify([Object.entries(values ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)), [...new Set(hashes)].sort()]));
}

/** A version's files may have changed, or may be gone because the version was rejected. */
function fingerprintNow(projectDir, version) {
  return fingerprint(version.values, version.files.map(({ file, sha256: before }) => {
    const found = projectFile(projectDir, file);
    return found ? hashFile(found.full) : `${before} gone`;
  }));
}

function valuesOf(projectDir, variant, set) {
  if (!variant && !Object.keys(set).length) return null;
  let config;
  try {
    ({ config } = loadTuningConfig(projectDir));
  } catch (err) {
    if (variant) throw err;
    return set;
  }
  const unknown = Object.keys(set).find((key) => !(key in config.params));
  if (unknown) throw new Error(`"${unknown}" is not in the tuning file. It has: ${Object.keys(config.params).join(", ")}`);
  return { ...resolveVariantValues(config, variant ?? "default"), ...set };
}

export function addVersion(projectDir, id, { name, idea, variant = null, set = {}, files = [], now = new Date().toISOString() }) {
  needText(name, "Give the version a name: --name TEXT.");
  needText(idea, "Say what this version tries that the others do not: --idea TEXT.");
  refuseQuotes(name);
  refuseQuotes(idea);
  return changeOptions(projectDir, id, (options) => {
    const values = valuesOf(projectDir, variant, set);
    const own = readVersionFiles(projectDir, files);
    if (!values && !own.length) throw new Error("Say what this version is made of: --variant NAME, --set name=number,... or --path FILE. Without that nobody can tell it from the others.");
    const print = fingerprint(values, own.map((f) => f.sha256));
    const twin = options.versions.find((v) => fingerprintNow(projectDir, v) === print || v.fingerprint === print);
    if (twin) throw new Error(`This has the same values and files as ${twin.id} (${twin.name}), so it is not another version.`);
    const version = { id: `V${options.versions.length + 1}`, name: name.trim(), idea: idea.trim(), variant, values, files: own, fingerprint: print, added_at: now, looks: [], rejected: null, earlier_rejections: [] };
    options.versions.push(version);
    options.result = null;
    return { options, version };
  });
}

function findVersion(options, id) {
  const version = options.versions.find((v) => v.id === id);
  if (!version) throw new Error(`${options.id} has no version "${id ?? ""}". It has: ${options.versions.map((v) => v.id).join(", ") || "none yet"}.`);
  return version;
}

// --- Looking ------------------------------------------------------------------------------------------------------

/** Finds what shows a version: a file, a build folder, or a playtest or experiment in the project's records. */
function findProof(projectDir, ref) {
  const state = loadState(projectDir);
  if ([...state.playtests, ...state.experiments].some((r) => r.id === ref)) return { ref, kind: "record", sha256: null };
  const found = projectFile(projectDir, ref);
  if (!found) return null;
  if (found.stat.isDirectory()) {
    const report = path.join(found.full, "report.json");
    return /^ludic-builds\/[^/]+$/.test(found.rel) && fs.existsSync(report) ? { ref: found.rel, kind: "build", sha256: hashFile(report) } : null;
  }
  if (!found.stat.size || /^ludic\/(STATE\.json|options\/.*|\..*)$/i.test(found.rel)) return null;
  return { ref: found.rel, kind: "file", sha256: hashFile(found.full), full: found.full };
}

/** A measured run says which values it was played with. */
function wrongValues(proof, version) {
  if (!version.values || !proof.ref.endsWith(".json") || proof.kind !== "file") return null;
  let played;
  try {
    played = JSON.parse(fs.readFileSync(proof.full, "utf8")).build?.tuning?.values;
  } catch {
    return null;
  }
  const key = played && Object.keys(version.values).find((k) => k in played && played[k] !== version.values[k]);
  return key ? `${proof.ref} was played with ${key} ${played[key]}, but ${version.id} has ${version.values[key]}` : null;
}

export function lookAtVersion(projectDir, id, versionId, { saw, ref, now = new Date().toISOString() }) {
  needText(saw, "Say what you saw or noticed while playing: --saw TEXT.");
  needText(ref, "Name what shows it: --ref with a capture, a play result, a build folder or a file.");
  refuseQuotes(saw);
  return changeOptions(projectDir, id, (options) => {
    const version = findVersion(options, versionId);
    const proof = findProof(projectDir, ref.trim());
    if (!proof) throw new Error(`"${ref}" is not a file, a build in ludic-builds/ or a playtest of this project. Look at the version first, and save what you saw.`);
    if (PLAYED.includes(options.about) && proof.kind === "file" && (!FROM_PLAYING.test(proof.ref) || version.files.some((f) => f.file === proof.ref))) {
      throw new Error(`"${ref}" does not show the game being played, and ${options.about} cannot be judged without that. Name a capture or moment from playing, a play result or a build.`);
    }
    if (SEEN.includes(options.about) && proof.kind === "file" && !FROM_PLAYING.test(proof.ref) && !VISIBLE.test(proof.ref)) {
      throw new Error(`"${ref}" is not a picture, a video or a capture, and ${options.about} cannot be judged without seeing it. Name one of those, a play result or a build.`);
    }
    const wrong = wrongValues(proof, version);
    if (wrong) throw new Error(`${wrong}. Play this version itself.`);
    const other = proof.kind === "file" && options.versions.find((v) => v !== version && v.looks.some((l) => l.sha256 === proof.sha256));
    if (other) throw new Error(`"${ref}" is already what ${other.id} looked like. Each version needs its own. If both really look the same, they are not different versions.`);
    const print = fingerprintNow(projectDir, version);
    const gone = version.files.find((f) => !projectFile(projectDir, f.file));
    if (gone) throw new Error(`${gone.file} of ${version.id} is gone, so there is nothing to look at.`);
    // Looking again after something changed reopens a rejection that no longer holds.
    const lapsed = whyLapsed(projectDir, version);
    if (lapsed) {
      version.earlier_rejections.push({ ...version.rejected, withdrawn_at: now, withdrawn_because: lapsed });
      version.rejected = null;
    }
    version.looks.push({ at: now, saw: saw.trim(), ref: proof.ref, kind: proof.kind, sha256: proof.sha256, fingerprint: print });
    options.result = null;
    return { options, version };
  });
}

/** Why nobody can rely on what was seen of this version, or null. */
function whyNotSeen(projectDir, version) {
  const look = version.looks.at(-1);
  if (!look) return "was never looked at";
  if (look.fingerprint !== fingerprintNow(projectDir, version)) return "has changed since it was looked at";
  const proof = findProof(projectDir, look.ref);
  if (!proof) return `was shown by ${look.ref}, which is gone`;
  return proof.sha256 === look.sha256 ? null : `was shown by ${look.ref}, which has changed since`;
}

// --- Judging ------------------------------------------------------------------------------------------------------

function handbookHas(id) {
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).some((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full) : e.name.endsWith(".md") && fs.readFileSync(full, "utf8").startsWith(`---\nid: ${id}\n`);
  });
  return /^LUDIC-[A-Z]\d{2}$/.test(id) && walk(path.join(REPO_ROOT, "handbook"));
}

/** A name that the project itself wrote into its direction files, such as a game it wants to be measured against. */
function namedIn(projectDir, name) {
  if (name.length < 3 || !/^[\p{Lu}\p{N}]/u.test(name)) return null;
  return DIRECTION.find((doc) => {
    const has = (text) => text.toLowerCase().includes(name.toLowerCase());
    return has(readIfThere(path.join(getLudicDir(projectDir), doc))) && !has(readIfThere(path.join(REPO_ROOT, "starter", "project", doc)));
  });
}

/** What a rejection may rest on. */
function findGround(projectDir, options, because) {
  if (/^T-/.test(because)) {
    if (activeEntries(loadTaste()).some((e) => e.id === because)) return { kind: "taste", ref: because };
    throw new Error(`${because} is not an entry that counts now. "ludic taste" lists them.`);
  }
  if (handbookHas(because)) return { kind: "handbook", ref: because };
  // A planning note or a data file is the agent's own opinion again, so only a picture, a recording or a play result counts.
  const proof = findProof(projectDir, because);
  const shown = proof?.kind === "file" && options.versions.find((v) => v.looks.some((l) => l.ref === proof.ref) || (MEDIA.test(proof.ref) && v.files.some((f) => f.file === proof.ref)));
  if (shown) throw new Error(`"${because}" is the picture of ${shown.id} itself. It shows what the version is like, not why that is weak. Name what it falls short of: a taste entry, a handbook ID such as LUDIC-P08, or a reference.`);
  if (proof && (proof.kind !== "file" || MEDIA.test(proof.ref) || FROM_PLAYING.test(proof.ref))) return { kind: proof.kind, ref: proof.ref };
  const doc = namedIn(projectDir, because);
  if (doc) return { kind: "reference", ref: because, named_in: `ludic/${doc}` };
  throw new Error(`"${because}" is nothing that a reason can rest on. Use the ID of a taste entry (see "ludic taste"), a handbook ID such as LUDIC-P08, a picture, recording or play result in this project, or a reference that ludic/${DIRECTION.join(", ludic/")} names.`);
}

/** So many words of an entry in a row are a quote. */
const QUOTE_WORDS = 6;

/** The taste file is private and a project is not, so the record names the entry and never repeats it. */
function refuseQuotes(text, { because = false } = {}) {
  const plain = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const data = loadTaste();
  const said = ` ${plain(text)} `;
  // A whole entry of four words or more, or any six words of it in a row.
  const repeats = (words) => {
    const w = plain(words).split(" ").filter(Boolean);
    if (w.length < 4) return false;
    const run = Math.min(QUOTE_WORDS, w.length);
    for (let i = 0; i + run <= w.length; i += 1) if (said.includes(` ${w.slice(i, i + run).join(" ")} `)) return true;
    return false;
  };
  const quoted = [...data.entries, ...data.waiting].find((e) => repeats(e.words ?? ""));
  if (quoted) throw new Error(`This repeats the person's private words from ${quoted.id}. The project may be shared, so write it in your own words${because ? ` and name ${quoted.id} with --because` : ""}.`);
}

export function rejectVersion(projectDir, id, versionId, { reason, because, now = new Date().toISOString() }) {
  needText(reason, "Say what is wrong with it: --reason TEXT.");
  needText(because, "Say what the reason rests on: --because with the ID of a taste entry, or a reference.");
  refuseQuotes(reason, { because: true });
  return changeOptions(projectDir, id, (options) => {
    const version = findVersion(options, versionId);
    const unseen = whyNotSeen(projectDir, version);
    if (unseen) throw new Error(`${version.id} ${unseen}. Look at it before you judge it: "ludic options-look ${id} ${version.id}".`);
    if (version.rejected && !whyLapsed(projectDir, version)) throw new Error(`${version.id} is rejected already: ${version.rejected.reason}`);
    if (version.rejected) version.earlier_rejections.push({ ...version.rejected, withdrawn_at: now, withdrawn_because: whyLapsed(projectDir, version) });
    version.rejected = { at: now, reason: reason.trim(), because: findGround(projectDir, options, because.trim()), fingerprint: fingerprintNow(projectDir, version) };
    options.result = null;
    return { options, version };
  });
}

/** Why a rejection no longer holds: the taste entry behind it changed or went away, or the version is another one now. */
function whyLapsed(projectDir, version) {
  const { rejected } = version;
  if (!rejected) return null;
  if (rejected.because.kind === "taste") {
    const gone = whyNoLonger(loadTaste(), rejected.because.ref, rejected.at);
    if (gone) return gone;
  }
  const present = version.files.every((f) => projectFile(projectDir, f.file));
  return present && rejected.fingerprint !== fingerprintNow(projectDir, version) ? `${version.id} has changed since` : null;
}

/** Everything that speaks against recommending this version, or against saying that none is good enough. */
function problemsWith(projectDir, options, versionId) {
  const problems = [];
  for (const v of options.versions) {
    const lapsed = whyLapsed(projectDir, v);
    if (lapsed) problems.push(`the rejection of ${v.id} no longer holds, because ${lapsed}. Look at it again`);
    const unseen = !(v.rejected && !lapsed) && whyNotSeen(projectDir, v);
    if (unseen) problems.push(`${v.id} ${unseen}`);
  }
  if (versionId === "none") {
    const open = options.versions.filter((v) => !v.rejected);
    if (!options.versions.length) problems.push("there are no versions yet");
    if (open.length) problems.push(`${open.map((v) => v.id).join(", ")} ${open.length > 1 ? "were" : "was"} not rejected. Give a reason for each`);
    return problems;
  }
  const version = findVersion(options, versionId);
  if (version.rejected) problems.push(`${version.id} was rejected: ${version.rejected.reason}`);
  const prints = options.versions.map((v) => [v, fingerprintNow(projectDir, v)]);
  const own = prints.find(([v]) => v === version)[1];
  const twin = prints.find(([v, print]) => v !== version && v.rejected && print === own);
  if (twin) problems.push(`${version.id} is the same as ${twin[0].id}, which was rejected`);
  const different = new Set(prints.map(([, print]) => print)).size;
  if (different < options.at_least) problems.push(`there ${different === 1 ? "is" : "are"} ${different} different version${different === 1 ? "" : "s"}, and this set needs ${options.at_least}`);
  return problems;
}

/** `versionId` is a version, or "none" when none is good enough. */
export function recommendVersion(projectDir, id, versionId, { why, now = new Date().toISOString() }) {
  needText(why, versionId === "none" ? "Say what all of them were missing: --why TEXT." : "Say why this one is the best: --why TEXT.");
  if (/[.!?]\s+\S/.test(why.trim())) throw new Error("Say why in one sentence. The person reads it first, and the record keeps the rest.");
  refuseQuotes(why);
  return changeOptions(projectDir, id, (options) => {
    const problems = problemsWith(projectDir, options, versionId);
    if (problems.length) throw new Error(`${versionId === "none" ? `Not yet a result for ${id}` : `${versionId} cannot be recommended`}: ${problems.join("; ")}.`);
    options.result = { kind: versionId === "none" ? "none" : "recommended", version: versionId === "none" ? null : versionId, why: why.trim(), at: now };
    return options;
  });
}

// --- The person ---------------------------------------------------------------------------------------------------

const label = (version) => `${version.name}: ${version.idea}`;

/** What the taste file learns when the person chooses another version than the one recommended. */
function overruledEntry(projectDir, options, version, input) {
  const recommended = options.versions.find((v) => v.id === options.result?.version);
  const keys = Object.keys(version.values ?? {}).filter((k) => recommended?.values && k in recommended.values && recommended.values[k] !== version.values[k]);
  return {
    ...input,
    kind: "overruled",
    about: options.about,
    offered: recommended ? label(recommended) : "none of the versions",
    chosen: label(version),
    from: { project: loadState(projectDir).project.name, build: null, values: Object.fromEntries(keys.map((k) => [k, { chosen: version.values[k], other: recommended.values[k] }])) },
  };
}

/** What choosing would do. A taste entry that a rejection of the chosen version rests on must be settled with the new entry. */
function planChoice(projectDir, id, versionId, input, answer = {}) {
  const options = loadOptions(projectDir, id);
  const version = findVersion(options, versionId);
  if (!options.result) throw new Error(`${id} has no recommendation yet, so there is nothing to agree with or overrule.`);
  const overruled = options.result.version !== version.id;
  if (overruled && !filled(input.words)) throw new Error(`${options.result.version ?? "None"} was recommended. Say in your own words why ${version.id} is better: --words TEXT.`);
  const counts = activeEntries(loadTaste());
  const ruledOut = version.rejected?.because.kind === "taste" && !whyLapsed(projectDir, version) && counts.find((e) => e.id === version.rejected.because.ref);
  const earlier = options.choice?.taste_entry && counts.find((e) => e.id === options.choice.taste_entry);
  const entry = overruled ? overruledEntry(projectDir, options, version, input) : null;
  // When what the person says now does not contradict the entry, both can hold: the agent applied it wrongly.
  const canHoldBoth = Boolean(ruledOut && entry) && !findConflicts(loadTaste(), entry).some((e) => e.id === ruledOut.id);
  // "both,new" and "both,each" also answer for the other entries that the new one contradicts.
  const { holds: given, ...rest } = answer;
  const [holds, forOthers] = given === undefined ? [] : String(given).split(",").map((s) => s.trim());
  if (forOthers !== undefined && (holds !== "both" || !["new", "each"].includes(forOthers))) throw new Error(`--holds ${given} is not an answer. Use new, each, both, both,new or both,each.`);
  if (holds === "both" && !ruledOut) throw new Error(`--holds both is for a version that was rejected because of a taste entry, and ${version.id} was not.`);
  if (holds === "both" && !canHoldBoth) throw new Error(`${ruledOut.id} says the opposite of what you say now, so both cannot hold. Use --holds new or --holds each.`);
  const both = holds === "both";
  return {
    options,
    version,
    ruledOut,
    earlier,
    entry,
    canHoldBoth,
    appliedWrongly: both ? ruledOut : null,
    answer: both ? { ...rest, ...(forOthers ? { holds: forOthers } : {}) } : ruledOut ? { ...answer, against: [...(answer.against ?? []), ruledOut.id] } : answer,
  };
}

/** A contradiction that comes only from the rejection can also be answered with --holds both. */
function offeringBoth(plan, run) {
  try {
    return run();
  } catch (err) {
    if (!(err instanceof TasteConflict)) throw err;
    // The person said already that the rejection's entry holds. An answer without "both," would replace it.
    if (plan.appliedWrongly) throw new TasteConflict(err.entry, err.found, [], "both,");
    if (!plan.canHoldBoth || !err.conflicts.includes(plan.ruledOut.id)) throw err;
    const others = err.conflicts.length > 1 ? `, and answer for ${err.conflicts.filter((c) => c !== plan.ruledOut.id).join(", ")} with --holds both,new or --holds both,each` : "";
    throw new TasteConflict(err.entry, err.found, [`- ${plan.ruledOut.id} still holds, but it was applied wrongly to ${plan.version.id}: repeat the command with --holds both${others}`]);
  }
}

/** The question for the person. Throws when the choice could not be saved. */
export function askAboutChoice(projectDir, id, versionId, input = {}, answer = {}) {
  const plan = planChoice(projectDir, id, versionId, input, answer);
  const { options, version, ruledOut, earlier, entry, appliedWrongly } = plan;
  return [
    `${options.question}\nYou choose ${version.id}, ${label(version)}`,
    ...(ruledOut ? [`${version.id} was rejected because of your entry ${ruledOut.id}: ${version.rejected.reason}`] : []),
    ...(appliedWrongly ? [`You say that ${appliedWrongly.id} still holds and was applied wrongly to ${version.id}. It stays as it is.`] : []),
    ...(earlier ? [`You chose ${options.choice.version} before. The entry from then still counts and stays:`, `  ${describeEntry(earlier)}`, `If it no longer holds, answer no and run "ludic taste-remove ${earlier.id}" first.`] : []),
    ...(entry ? [offeringBoth(plan, () => askAbout(entry, plan.answer))] : []),
  ].join("\n");
}

/** Saves the person's choice. Another choice than the recommended one also goes into their taste file. */
export function chooseVersion(projectDir, id, versionId, input, confirmation, { now = new Date().toISOString(), ...answer } = {}) {
  const { at, via } = requirePerson(confirmation);
  return withProjectLock(projectDir, () => {
    const plan = planChoice(projectDir, id, versionId, input, answer);
    return undoOnFailure([tasteFile(), fileOf(projectDir, id)], () => {
      const saved = plan.entry ? offeringBoth(plan, () => addEntry(plan.entry, confirmation, { now, ...plan.answer })).entry : null;
      return changeOptions(projectDir, id, (options) => {
        const wrongly = plan.appliedWrongly?.id;
        if (wrongly) {
          const chosen = findVersion(options, versionId);
          chosen.earlier_rejections.push({ ...chosen.rejected, withdrawn_at: at, withdrawn_because: `the person said ${wrongly} was applied wrongly here` });
          chosen.rejected = null;
        }
        if (options.choice) (options.earlier_choices ??= []).push(options.choice);
        options.choice = { version: versionId, at, via, overruled: Boolean(plan.entry), taste_entry: saved?.id ?? null, ...(wrongly ? { applied_wrongly: wrongly } : {}) };
        return options;
      }, { byPerson: true });
    });
  });
}

// --- Showing ------------------------------------------------------------------------------------------------------

function describeVersion(projectDir, version) {
  const look = version.looks.at(-1);
  const lapsed = whyLapsed(projectDir, version);
  const state = version.rejected ? (lapsed ? `rejected, but that no longer holds: ${lapsed}` : "rejected") : whyNotSeen(projectDir, version) ?? "looked at";
  return [
    `### ${version.id}: ${version.name} (${state})`,
    "",
    version.idea,
    ...(look ? ["", `Seen: ${look.saw} (${look.ref})`] : []),
    ...(version.rejected ? ["", `Rejected: ${version.rejected.reason} (rests on ${version.rejected.because.ref})`] : []),
    ...version.earlier_rejections.map((r) => `\nRejected before: ${r.reason} (rested on ${r.because.ref}). Open again: ${r.withdrawn_because}.`),
  ].join("\n");
}

/** What Ludic knows was not checked about the recommended version. */
function notChecked(options, version) {
  const { ref, kind } = version.looks.at(-1);
  const gaps = [];
  if (kind === "file" && PICTURE.test(ref)) gaps.push("it was seen in a still picture, not in motion");
  else if (kind === "file" && MEDIA.test(ref)) gaps.push("it was seen or heard in a recording, not played");
  else if (kind === "file" && !FROM_PLAYING.test(ref)) gaps.push(`it was judged from ${ref}, not in the game`);
  if (!activeEntries(loadTaste()).some((e) => e.about === options.about)) gaps.push(`your taste file says nothing about ${options.about} yet, so this is my own judgment`);
  return gaps.length ? gaps.join("; ") : `anything beyond what ${ref} shows`;
}

/** The recommendation as a short answer for the person: the best version, its picture, why, the gaps and the next step. */
function shortAnswer(id, options, best) {
  const { ref } = best.looks.at(-1);
  const left = options.versions.length - 1;
  return [
    "Show the person the lines below as they are. Do not describe the other versions.",
    "",
    `${options.question} I recommend ${best.id}, ${best.name}: ${best.idea}`,
    `${PICTURE.test(ref) ? "Picture" : "Seen in"}: ${ref}`,
    `Why: ${options.result.why}`,
    `Not checked: ${notChecked(options, best)}.`,
    `To choose it, run in your own terminal: ludic options-choose ${id} ${best.id}`,
    `To see the other ${left} version${left === 1 ? "" : "s"} and why ${left === 1 ? "it was" : "they were"} not chosen: ludic options ${id} --all`,
  ].join("\n");
}

/** Shows only the best version, with a pointer to the rest. `all` shows everything. */
export function describeOptions(projectDir, id, { all = false } = {}) {
  const options = loadOptions(projectDir, id);
  const { result, choice, versions } = options;
  const out = [`# ${id}: ${options.question}`, ""];
  const problems = result && !choice ? problemsWith(projectDir, options, result.version ?? "none") : [];
  const rejected = versions.filter((v) => v.rejected).length;
  if (!all && !choice && !problems.length && result?.version) return shortAnswer(id, options, findVersion(options, result.version));
  if (choice) out.push(`Chosen by the person: ${choice.version}${choice.overruled ? `, instead of ${result.version ?? "none"}. Their reason is in their taste file (${choice.taste_entry})` : ""}.${options.earlier_choices?.length ? ` Chosen before: ${options.earlier_choices.map((c) => c.version + (c.taste_entry ? ` (${c.taste_entry})` : "")).join(", ")}.` : ""}`);
  else if (problems.length) out.push(`The result no longer holds: ${problems.join("; ")}.`);
  else if (result?.kind === "none") out.push(`None of the ${versions.length} versions is good enough. ${result.why}`);
  else if (result) out.push(`Recommended: ${result.version}. ${result.why}`);
  else out.push(`No result yet. ${versions.length} versions so far, at least ${options.at_least} different ones are needed.`);
  const best = versions.find((v) => v.id === (choice?.version ?? (problems.length ? null : result?.version)));
  const shown = all || !result ? versions : best ? [best] : [];
  for (const v of shown) out.push("", describeVersion(projectDir, v));
  if (shown.length < versions.length) {
    const left = versions.length - shown.length;
    out.push("", `${left} ${best ? "other " : ""}version${left > 1 ? "s" : ""} (${rejected} rejected) with the reasons: ludic options ${id} --all`);
  }
  return out.join("\n");
}
