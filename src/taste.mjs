/**
 * What one person likes and dislikes in games, in their own words. Only the person adds to it: an agent can write
 * down what they said, and that waits until they confirm it. Their blind votes count without another question.
 */

import fs from "node:fs";
import path from "node:path";
import { describePlayedBuilds, valuesPlayed } from "./build-info.mjs";
import { requirePerson } from "./person.mjs";
import { activeEntries, checkAbout, filled, loadTaste, newId, tasteFile, updateTaste } from "./taste-file.mjs";
import { pickByVote, tasteDecision } from "./taste-test.mjs";
import { isConfirmed, validatePlaytestBundle } from "./telemetry.mjs";

export const KINDS = ["liked", "disliked", "rejected-build", "overruled"];
export const STRENGTHS = ["strong", "normal", "slight"];
export const STANCES = ["more", "less", "like", "dislike"];

const WEIGHT = { strong: 3, normal: 2, slight: 1 };
/** An entry loses half its weight in a year. */
const HALF_LIFE_DAYS = 365;
const DAY_MS = 86_400_000;
const MAX_WORDS = 2000;
const SHOWN_WORDS = 240;
const CHARS_PER_TOKEN = 4;
export const DEFAULT_BUDGET = 700;
const MIN_BUDGET = 200;

const wants = ({ stance }) => stance === "more" || stance === "like";
const oneLine = (text) => String(text).replace(/\s+/g, " ").trim();
const cut = (text, max) => (text.length > max ? `${text.slice(0, max).trimEnd()}…` : text);

// --- Contradictions -----------------------------------------------------------------------------------------------

const SMALL_WORDS = new Set(["the", "a", "an", "of", "in", "on", "with", "and", "or", "my", "for", "to", "very", "too", "so", "more", "less", "is", "are", "at", "by", "when", "while", "during", "always", "never", "all", "whole", "time", "some", "any", "much", "many", "no", "not", "lot"]);
/** Common words for games that mean the opposite of each other. The list is short on purpose: the person sees related entries too. */
const OPPOSITES = [
  ["floaty", "heavy"], ["fast", "slow"], ["quick", "slow"], ["bright", "dark"], ["loud", "quiet"], ["hard", "easy"], ["difficult", "easy"],
  ["big", "small"], ["long", "short"], ["busy", "calm"], ["realistic", "stylised"], ["simple", "complex"], ["soft", "sharp"], ["warm", "cold"],
];

/** Takes off common endings, so that "floaty jumps" and "floating jump" meet. */
function stem(word) {
  let left = word;
  for (let i = 0; i < 2; i += 1) {
    const shorter = left.replace(/(ness|ation|ion|ing|ed|ly|es|s|y|e)$/, "");
    if (shorter.length < 3) break;
    left = shorter;
  }
  return left;
}

const OPPOSITE_OF = new Map(OPPOSITES.flatMap(([a, b]) => [[a, b], [b, a]]).reduce((map, [a, b]) => map.set(stem(a), [...(map.get(stem(a)) ?? []), stem(b)]), new Map()));
const stemsOf = (trait) => new Set((trait.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => !SMALL_WORDS.has(w)).map(stem));
const holdsAll = (big, small) => small.size > 0 && [...small].every((w) => big.has(w));
/** Two words in common are enough: a question too many costs less than a contradiction that nobody sees. */
const isSameQuality = (a, b) => holdsAll(a, b) || holdsAll(b, a) || [...a].filter((w) => b.has(w)).length >= 2;

/** Wanting more of two opposites contradicts. Wanting less of both does not: the person wants something in between. */
function areOpposites(a, b) {
  const turned = [...a].map((w) => (OPPOSITE_OF.get(w) ?? []).find((o) => b.has(o)) ?? w);
  return turned.some((w, i) => w !== [...a][i]) && isSameQuality(new Set(turned), b);
}

function contradictTraits(a, b) {
  const [x, y] = [stemsOf(a.trait), stemsOf(b.trait)];
  return wants(a) !== wants(b) ? isSameQuality(x, y) : wants(a) && areOpposites(x, y);
}

/** The same two versions, with the other one preferred. */
function contradictValues(a, b) {
  const keys = Object.keys(a ?? {});
  return keys.length > 0 && keys.length === Object.keys(b ?? {}).length && keys.every((k) => b[k] && a[k].chosen === b[k].other && a[k].other === b[k].chosen);
}

/** Entries that count and say the opposite, unless both name the cases they are for. */
export function findConflicts(data, entry, against = []) {
  return activeEntries(data).filter((e) => {
    if (e.id === entry.id) return false;
    if (against.includes(e.id)) return true;
    if (e.when && entry.when && oneLine(e.when).toLowerCase() !== oneLine(entry.when).toLowerCase()) return false;
    return e.traits.some((x) => entry.traits.some((y) => contradictTraits(x, y))) || contradictValues(e.from?.values, entry.from?.values);
  });
}

/** `more` are other answers that the command knows. */
export class TasteConflict extends Error {
  /** `before` goes in front of the answers, such as "both," when the person already said that another entry still holds. */
  constructor(entry, conflicts, more = [], before = "") {
    super([
      "Nothing was saved, because this contradicts what counts now.",
      `New:     ${describeEntry(entry)}`,
      ...conflicts.map((c) => `Earlier: ${describeEntry(c)}`),
      "Show both to the person and ask which holds. Do not choose for them.",
      `- The new one replaces the earlier one: repeat the command with --holds ${before}new`,
      `- Each holds in its own case: repeat it with --holds ${before}each --when "the case of the new one" --old-when "the case of the earlier one"`,
      ...more,
      "- The earlier one still holds: do nothing.",
    ].join("\n"));
    this.entry = entry;
    this.found = conflicts;
    this.conflicts = conflicts.map((c) => c.id);
  }
}

// --- Making entries -----------------------------------------------------------------------------------------------

function checkTraits(traits) {
  const clean = traits.map(({ trait, stance }) => ({ trait: oneLine(trait), stance }));
  for (const { trait, stance } of clean) {
    if (!STANCES.includes(stance)) throw new Error(`A trait needs a direction: ${STANCES.join(", ")}.`);
    if (!stemsOf(trait).size || trait.length > 80) throw new Error(`"${trait}" is not a usable trait. Use a short name for a quality, such as "floaty jumps".`);
  }
  return clean;
}

function makeEntry(input, now) {
  const { kind, about, words = "", traits = [], strength = "normal", when = null, offered = null, chosen = null, game = null, from = {} } = input;
  if (kind !== "vote" && !KINDS.includes(kind)) throw new Error(`Say what kind of entry it is with --kind: ${KINDS.join(", ")}.`);
  checkAbout(about);
  if (!STRENGTHS.includes(strength)) throw new Error(`Say how strong it is with --strength: ${STRENGTHS.join(", ")}.`);
  if (kind !== "vote") {
    if (!filled(words)) throw new Error("Give the person's own words with --words. If they gave no reason, ask them. Never write one for them.");
    if (!traits.length) throw new Error('Name at least one quality with a direction, for example --less "floaty jumps" or --more "silence".');
  }
  if (words.length > MAX_WORDS) throw new Error(`The words are longer than ${MAX_WORDS} characters. Keep the part that gives the reason.`);
  if (filled(game) && oneLine(game).length > 80) throw new Error("--game is the title of one game, at most 80 characters.");
  if (kind === "overruled" && !(filled(offered) && filled(chosen))) throw new Error("Say what was offered and what the person chose instead: --offered TEXT --chosen TEXT.");
  if (kind === "rejected-build" && !filled(from.build)) throw new Error("Say which build was turned down, for example --build 12-ab34cd5.");
  return {
    id: input.id ?? newId("T"),
    added_at: input.added_at ?? now,
    kind,
    about,
    traits: checkTraits(traits),
    strength,
    words: words.trim(),
    when: filled(when) ? oneLine(when) : null,
    offered: filled(offered) ? offered.trim() : null,
    chosen: filled(chosen) ? chosen.trim() : null,
    ...(filled(game) ? { game: oneLine(game) } : {}),
    from: { project: from.project ?? null, build: from.build ?? null, ...(from.session ? { session: from.session } : {}), values: from.values ?? {} },
    status: "active",
  };
}

const note = (data, entry, what, at) => data.changes.push({ id: entry.id, what, at, added_at: entry.added_at });

/** Puts an entry in, after the person said what happens to the ones it contradicts. Throws when that is still open. */
function settle(data, entry, { holds, oldWhen, against = [], over, optional = false }, now) {
  const unknown = against.find((id) => !activeEntries(data).some((e) => e.id === id));
  if (unknown) throw new Error(`There is no entry "${unknown}" that counts now. See "ludic taste".`);
  const conflicts = findConflicts(data, entry, against);
  if (!conflicts.length) {
    if (holds && !over && !optional) throw new Error("--holds says what happens to an earlier entry, but Ludic found none that this contradicts. Name it with --against ID. Nothing was saved.");
    return { entry, conflicts };
  }
  // An answer that was given about other entries does not cover this one.
  if (!holds || (over && conflicts.some((c) => !over.includes(c.id)))) throw new TasteConflict(entry, conflicts);
  if (holds === "new") {
    for (const old of conflicts) {
      Object.assign(old, { status: "replaced", replaced_by: entry.id, replaced_at: now });
      note(data, old, "replaced", now);
    }
  } else if (holds === "each") {
    if (!entry.when || !filled(oldWhen)) throw new Error('Say when each one applies: --when "the case of the new one" --old-when "the case of the earlier one".');
    if (oneLine(oldWhen).toLowerCase() === entry.when.toLowerCase()) throw new Error("Both cases are the same, so the two entries would still contradict each other.");
    for (const old of conflicts) {
      Object.assign(old, { when: oneLine(oldWhen), changed_at: now });
      note(data, old, "edited", now);
    }
  } else throw new Error('--holds is "new" or "each". If the earlier entry still holds, do nothing.');
  return { entry, conflicts };
}

/** Works out on a copy what saving would do, so that the person is asked only about something that can be saved. */
function tryOut(change) {
  const copy = structuredClone(loadTaste());
  return change(copy);
}

/** Entries that share a word with the new one, whatever their topic, and then the five strongest about its topic. */
function relatedTo(data, entry) {
  const words = new Set((entry.traits ?? []).flatMap((t) => [...stemsOf(t.trait)]));
  const others = activeEntries(data).filter((e) => e.id !== entry.id).sort(byWeight(new Date().toISOString()));
  const sharing = others.filter((e) => e.traits.some((t) => [...stemsOf(t.trait)].some((w) => words.has(w))));
  return [...sharing, ...others.filter((e) => e.about === entry.about && !sharing.includes(e)).slice(0, 5)];
}

export const relatedHeading = (about) => `What counts now about ${about}, and entries with the same words`;

/** What the answer does to the agent's permission to decide small taste questions. */
function permissionLines(before, after) {
  const [was, will] = [tasteDecision(before), tasteDecision(after)];
  return was.may_decide && !will.may_decide ? [`Agents then ask you again about small taste questions: ${will.reason}`] : [];
}

/** Writes down what the person said. It does not count until they confirm it. */
export function proposeEntry(input, { holds, oldWhen, against, now = new Date().toISOString() } = {}) {
  return updateTaste((data) => {
    const related = relatedTo(data, input).map((e) => describeEntry(e, { short: true }));
    const { entry, conflicts } = settle(structuredClone(data), makeEntry(input, now), { holds, oldWhen, against }, now);
    const waiting = { ...entry, status: "waiting", ...(conflicts.length ? { answer: { holds, oldWhen: oldWhen ?? null, against: against ?? [], over: conflicts.map((c) => c.id) } } : {}) };
    data.waiting.push(waiting);
    return { entry: waiting, related };
  });
}

function confirmed(confirmation) {
  const { name, at, via } = requirePerson(confirmation);
  return { name, at, via };
}

function insert(data, input, options, confirmation, now) {
  const { entry, conflicts } = settle(data, makeEntry(input, now), options, now);
  data.entries.push({ ...entry, confirmed: confirmation });
  return { entry: data.entries.at(-1), conflicts };
}

/** The earlier entries that an answer replaces or limits, as they were before it. */
const conflictLines = (conflicts, { holds, oldWhen }, indent = "  ") =>
  conflicts.length ? [holds === "new" ? `${indent.slice(2)}It replaces:` : `${indent.slice(2)}These then count only for "${oldWhen}":`, ...conflicts.map((c) => `${indent}${describeEntry(c)}`)] : [];

const questionFor = (data, entry, conflicts, answer, after) => [
  "This will be saved as your taste, for all your games:",
  `  ${describeEntry(entry, { full: true })}`,
  ...conflictLines(conflicts, answer),
  ...(conflicts.length ? [] : relatedTo(data, entry).map((e, i) => `${i ? "" : `${relatedHeading(entry.about)}. Stop here if one of these says the opposite:\n`}  ${describeEntry(e, { short: true })}`)),
  ...permissionLines(data, after),
  "Are these your own words and your own opinion?",
].join("\n");

const answersOf = (waiting, options) => (options.holds ? options : { ...waiting.answer, ...Object.fromEntries(Object.entries(options).filter(([, v]) => v !== undefined)) });

function findWaiting(data, id) {
  const waiting = data.waiting.find((w) => w.id === id);
  if (!waiting) throw new Error(data.entries.some((e) => e.id === id) ? `${id} is confirmed already.` : `Nothing with the ID "${id ?? ""}" is waiting. "ludic taste-confirm" lists what is.`);
  return waiting;
}

/** The question for the person, for a new entry or one that waits. Throws when it could not be saved. */
export function askAbout(input, options = {}) {
  return tryOut((data) => {
    const source = typeof input === "string" ? findWaiting(data, input) : input;
    const before = structuredClone(data);
    const answer = typeof input === "string" ? answersOf(source, options) : options;
    const { entry, conflicts } = settle(data, makeEntry({ ...source, ...(options.when ? { when: options.when } : {}) }, new Date().toISOString()), answer, new Date().toISOString());
    const old = conflicts.map((c) => before.entries.find((e) => e.id === c.id));
    return questionFor(before, entry, old, answer, data);
  });
}

export function addEntry(input, confirmation, { now = new Date().toISOString(), ...options } = {}) {
  const who = confirmed(confirmation);
  return updateTaste((data) => insert(data, input, options, who, now));
}

export function confirmEntry(id, confirmation, { now = new Date().toISOString(), ...options } = {}) {
  const who = confirmed(confirmation);
  return updateTaste((data) => {
    const waiting = findWaiting(data, id);
    const result = insert(data, { ...waiting, ...(options.when ? { when: options.when } : {}) }, answersOf(waiting, options), who, now);
    data.waiting = data.waiting.filter((w) => w.id !== id);
    return result;
  });
}

// --- Changing and removing ----------------------------------------------------------------------------------------

function findEntry(data, id) {
  const entry = data.entries.find((e) => e.id === id);
  if (!entry) throw new Error(`There is no entry "${id ?? ""}". "ludic taste --all" lists them.`);
  return entry;
}

function changeEntry(data, id, changes, options, now) {
  const old = findEntry(data, id);
  if (old.status !== "active") throw new Error(`${id} was replaced by ${old.replaced_by} and no longer counts. Edit that one, or add a new entry.`);
  const given = Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined));
  if (!Object.keys(given).length) throw new Error("Say what to change, for example --words TEXT or --strength slight.");
  const { entry, conflicts } = settle(data, makeEntry({ ...old, ...given }, now), options, now);
  for (const key of Object.keys(given)) old[key] = entry[key];
  old.changed_at = now;
  note(data, old, "edited", now);
  return { entry: old, conflicts };
}

/** The question to the person before an entry is edited. It shows every entry that the edit replaces or limits. */
export const askAboutEdit = (id, changes, options = {}) =>
  tryOut((data) => {
    const before = structuredClone(data);
    const was = describeEntry(findEntry(data, id), { full: true });
    const { entry, conflicts } = changeEntry(data, id, changes, options, new Date().toISOString());
    const old = conflicts.map((c) => before.entries.find((e) => e.id === c.id));
    return ["Change your entry", `  ${was}`, "to", `  ${describeEntry(entry, { full: true })}`, ...conflictLines(old, options), ...permissionLines(before, data)].join("\n");
  });

export function editEntry(id, changes, confirmation, { now = new Date().toISOString(), ...options } = {}) {
  const who = confirmed(confirmation);
  return updateTaste((data) => Object.assign(changeEntry(data, id, changes, options, now).entry, { confirmed: who }));
}

export const isWaiting = (id) => loadTaste().waiting.some((w) => w.id === id);

function forget(data, id, now) {
  const entry = findEntry(data, id);
  data.entries = data.entries.filter((e) => e !== entry);
  note(data, entry, "removed", now);
  // Without this, the next "ludic taste-votes" would bring a removed vote back.
  if (entry.kind === "vote") data.changes.at(-1).vote = { offered: entry.offered, chosen: entry.chosen, from: { session: entry.from.session } };
  return entry;
}

export const askAboutRemoval = (id) =>
  tryOut((data) => {
    const before = structuredClone(data);
    const entry = forget(data, id, new Date().toISOString());
    return ["Delete this entry for good:", `  ${describeEntry(entry, { full: true })}`, ...permissionLines(before, data)].join("\n");
  });

/** Deletes the entry. Only its ID stays, so that work which rested on it can be judged again. */
export function removeEntry(id, confirmation, { now = new Date().toISOString() } = {}) {
  requirePerson(confirmation);
  return updateTaste((data) => ({ removed: forget(data, id, now).id }));
}

/** Takes back something that never counted. */
export function dropWaiting(id) {
  return updateTaste((data) => {
    findWaiting(data, id);
    data.waiting = data.waiting.filter((w) => w.id !== id);
    return { removed: id };
  });
}

/** Why something that rested on an entry since `at` no longer does, or null. Says nothing about entries in another person's file. */
export function whyNoLonger(data, id, at) {
  const change = data.changes.filter((c) => c.id === id && c.at > at).at(-1);
  return change ? `${id} was ${change.what}` : null;
}

// --- Blind votes --------------------------------------------------------------------------------------------------

const buildName = (session) => {
  const [build] = describePlayedBuilds([session]).builds;
  return build.number ? `build ${build.number}` : build.commit ? String(build.commit).slice(0, 7) : build.app_version ?? null;
};

function votesIn(session, project) {
  const votes = new Map();
  const events = session.events.filter((e) => e?.type === "blind_ab_vote" && filled(e.chosen_variant)).sort((a, b) => (a.t_ms ?? 0) - (b.t_ms ?? 0));
  for (const e of events) {
    const names = [e.slot1_variant, e.slot2_variant];
    const at = new Date(Date.parse(session.started_at) + (e.t_ms ?? 0));
    if (!names.every(filled) || names[0] === names[1] || !names.includes(e.chosen_variant) || Number.isNaN(at.getTime())) continue;
    const options = names.map((variant) => ({ variant, values: valuesPlayed(session, variant, e.t_ms ?? 0) }));
    // Only the latest vote of a player about the same two versions counts.
    votes.set(JSON.stringify([...names].sort()), {
      project, session: session.session_id, build: buildName(session), at: at.toISOString(), chosen: e.chosen_variant, options, words: filled(e.notes) ? e.notes : "",
    });
  }
  return [...votes.values()];
}

function voteEntry(vote, about) {
  const chosen = vote.options.find((o) => o.variant === vote.chosen);
  const other = vote.options.find((o) => o !== chosen);
  const keys = chosen.values && other.values ? Object.keys(chosen.values).filter((k) => k in other.values && chosen.values[k] !== other.values[k]) : [];
  return {
    kind: "vote",
    about,
    words: vote.words,
    offered: `variant ${other.variant}`,
    chosen: `variant ${chosen.variant}`,
    from: { project: vote.project, build: vote.build, session: vote.session, values: Object.fromEntries(keys.map((k) => [k, { chosen: chosen.values[k], other: other.values[k] }])) },
  };
}

const isSameVote = (a, b) => a.from.session === b.from.session && a.offered === b.offered && a.chosen === b.chosen;

/** Says once which player ID is the person's. From then on, votes by that player are theirs. */
export function linkPlayer(playerId, confirmation) {
  requirePerson(confirmation);
  if (!filled(playerId)) throw new Error("Say which player ID is yours, for example --me P-7K3QX9.");
  return updateTaste((data) => {
    if (!data.player_ids.includes(playerId)) data.player_ids.push(playerId);
    return data.player_ids;
  });
}

const sessionsIn = (files) =>
  files.flatMap((file) => {
    const read = JSON.parse(fs.readFileSync(file, "utf8"));
    const bundle = read.bundle ?? read;
    const check = validatePlaytestBundle(bundle);
    if (!check.valid) throw new Error(`${file} is not play data: ${check.errors.join("; ")}`);
    return bundle.source === "human" ? bundle.sessions.filter(isConfirmed) : [];
  });

/** Reads the person's blind votes out of saved play data. A vote can also be the pick in an open prediction test. */
export function readVotes(files, { project, about = "feel", holds, over, when, oldWhen, confirmation = null, now = new Date().toISOString() }) {
  const sessions = sessionsIn(files);
  const answer = holds ? { holds, over, when, oldWhen, confirmation: confirmed(confirmation), optional: true } : {};
  return updateTaste((data) => {
    const { replacing: _replacing, ...result } = importVotes(data, sessions, { project, about, answer, now });
    return result;
  });
}

/** The question before votes replace earlier entries: each vote and what it replaces. Null when nothing would be replaced. */
export function askAboutVotes(files, { project, about = "feel", holds, when, oldWhen, now = new Date().toISOString() }) {
  const sessions = sessionsIn(files);
  return tryOut((data) => {
    const before = structuredClone(data);
    const { replacing } = importVotes(data, sessions, { project, about, answer: { holds, when, oldWhen, optional: true }, now });
    if (!replacing.length) return null;
    const lines = replacing.flatMap(({ vote, old }) => [`  ${vote}`, ...conflictLines(old.map((id) => before.entries.find((e) => e.id === id) ?? data.entries.find((e) => e.id === id)), { holds, oldWhen }, "    ")]);
    return { question: ["These blind votes will be saved as your taste:", ...lines, ...permissionLines(before, data)].join("\n"), over: replacing.flatMap((r) => r.old) };
  });
}

/** The two versions a vote was about, whichever was chosen: the values that differed, or else the variant names. */
function versionsOf(entry) {
  const values = Object.entries(entry.from.values).map(([key, v]) => [key, [v.chosen, v.other].map(String).sort()]).sort(([a], [b]) => (a < b ? -1 : 1));
  return JSON.stringify([entry.from.project, values.length ? values : [entry.offered, entry.chosen].sort()]);
}

function importVotes(data, sessions, { project, about, answer, now }) {
  const result = { saved: [], picks: [], contradictions: [], other_players: [], replacing: [] };
  const all = sessions.flatMap((s) => votesIn(s, project).map((vote) => ({ ...vote, player: s.tester })));
  result.other_players = [...new Set(all.map((vote) => vote.player).filter((player) => !data.player_ids.includes(player)))];
  const votes = all
    .filter((vote) => data.player_ids.includes(vote.player))
    .sort((a, b) => (a.at < b.at ? -1 : 1))
    .map((vote) => ({ vote, entry: makeEntry({ ...voteEntry(vote, about), added_at: vote.at }, now) }));
  // The person may change their mind between two plays. Only their newest vote about the same two versions becomes an entry.
  const newest = new Map(votes.map(({ entry }) => [versionsOf(entry), entry]));
  for (const { vote, entry } of votes) {
    const pick = pickByVote(data, vote, now);
    if (pick) result.picks.push(pick);
    const known = [...data.entries, ...data.changes.filter((c) => c.vote).map((c) => c.vote)].some((e) => e.from && isSameVote(e, entry));
    if (known) continue;
    const later = newest.get(versionsOf(entry));
    if (later !== entry) {
      result.contradictions.push(`Not saved: ${describeEntry(entry)} A newer vote about the same two versions (${later.added_at.slice(0, 10)}) counts instead.`);
      continue;
    }
    // An older vote never replaces what the person said later.
    const newer = findConflicts(data, entry).filter((c) => (c.changed_at ?? c.added_at) > entry.added_at);
    if (newer.length) {
      result.contradictions.push(`Not saved: ${describeEntry(entry)} It is older than ${newer.map((c) => c.id).join(", ")}, which says the opposite, so the newer one holds.`);
      continue;
    }
    try {
      // One --when names the case of one vote.
      if (answer.holds === "each" && filled(answer.when) && findConflicts(data, entry).length) entry.when = oneLine(answer.when);
      const { conflicts } = settle(data, entry, answer, now);
      data.entries.push({ ...entry, confirmed: answer.confirmation ?? { at: vote.at, via: "blind vote" } });
      result.saved.push(describeEntry(entry));
      if (conflicts.length) result.replacing.push({ vote: describeEntry(entry), old: conflicts.map((c) => c.id) });
    } catch (err) {
      if (!(err instanceof TasteConflict)) throw err;
      result.contradictions.push(err.message);
    }
  }
  if (answer.holds === "each" && result.replacing.length > 1) throw new Error("--holds each answers one vote at a time, but these play files hold several that contradict earlier entries. Read in one play file at a time, or use --holds new. Nothing was saved.");
  return result;
}

// --- Reading ------------------------------------------------------------------------------------------------------

const weightOf = (entry, now) => WEIGHT[entry.strength] * 0.5 ** (Math.max(0, Date.parse(now) - Date.parse(entry.changed_at ?? entry.added_at)) / DAY_MS / HALF_LIFE_DAYS);
const byWeight = (now) => (a, b) => weightOf(b, now) - weightOf(a, now);
const rulesOut = (entry) => entry.strength === "strong" && entry.traits.some((t) => !wants(t));

const describeValues = (values) => Object.entries(values ?? {}).map(([key, v]) => `${key} ${v.chosen} over ${v.other}`).join(", ");

/** One entry in one line. */
export function describeEntry(entry, { full = false, short = false } = {}) {
  const traits = entry.traits.map((t) => `${t.stance.toUpperCase()} ${t.trait}`).join("; ");
  const values = describeValues(entry.from?.values);
  const choice = entry.offered && entry.chosen ? `${entry.kind === "vote" ? "Preferred" : "Chose"} ${oneLine(entry.chosen)} over ${oneLine(entry.offered)}.` : "";
  const from = [entry.from?.project, entry.from?.build].filter(Boolean).join(", ");
  const words = oneLine(entry.words ?? "");
  return [
    `${entry.id} [${entry.about}, ${entry.strength}, ${entry.kind}, ${entry.added_at.slice(0, 10)}]`,
    entry.game ? `Game: ${entry.game}.` : "",
    traits ? `${traits}.` : "",
    entry.when ? `Only when: ${entry.when}.` : "",
    full ? choice : cut(choice, SHOWN_WORDS),
    words ? `"${full ? words : cut(words, short ? 100 : SHOWN_WORDS)}"` : "",
    !short && (from || values) ? `(${[from, values].filter(Boolean).join(": ")})` : "",
  ].filter(Boolean).join(" ");
}

/** The two questions to ask before pitching game ideas or starting a game. */
export const PITCH_QUESTIONS = [
  "What is one game you love, and why?",
  "What is one game you dislike, and why?",
];

/**
 * Whether Ludic knows enough of this person's taste to pitch ideas or start a game: one game they love and one
 * they dislike, each named with --game. Entries still waiting for the person count here, because answering is
 * what matters before a pitch; they still do not count as taste anywhere else until the person confirms them.
 */
export function pitchReadiness(data = loadTaste()) {
  const named = [...activeEntries(data), ...data.waiting].filter((e) => filled(e.game));
  const loved = [...new Set(named.filter((e) => e.kind === "liked").map((e) => e.game))];
  const disliked = [...new Set(named.filter((e) => e.kind === "disliked" || e.kind === "rejected-build").map((e) => e.game))];
  const missing = [...(loved.length ? [] : ["a game they love"]), ...(disliked.length ? [] : ["a game they dislike"])];
  const line = missing.length
    ? `Not ready to pitch: do not pitch game ideas or start a game until you know ${missing.join(" and ")}. Ask "${missing.map((m) => PITCH_QUESTIONS[m.includes("love") ? 0 : 1]).join('" and "')}", then save each answer in their words with "ludic taste-add --kind ${loved.length ? "disliked" : "liked"} --game TITLE --about other --words TEXT --more|--less QUALITY". Answers still waiting for them count for this.`
    : `Ready to pitch: they love ${loved.join(", ")} and dislike ${disliked.join(", ")}. Build pitches from what they said about these.`;
  return { ready: missing.length === 0, loved, disliked, missing, line };
}

/** What an agent reads first. Strong and recent entries come first, and the rest is counted when it does not fit. */
export function describeTaste({ about, budget = DEFAULT_BUDGET, all = false, now = new Date().toISOString() } = {}) {
  if (about !== undefined) checkAbout(about);
  if (!(budget >= MIN_BUDGET)) throw new Error(`--budget is a number of tokens, at least ${MIN_BUDGET}.`);
  const data = loadTaste();
  const decision = tasteDecision(data, now);
  const pitch = pitchReadiness(data);
  // A strong no rules something out however old it is, so it is never cut for newer entries.
  const entries = activeEntries(data).filter((e) => !about || e.about === about).sort((a, b) => rulesOut(b) - rulesOut(a) || byWeight(now)(a, b));
  const head = [
    `# What this person likes in games${about ? `: ${about}` : ""}`,
    "",
    entries.length
      ? "In their own words, strong dislikes first, then the strongest and newest. What an entry says no to is ruled out, also under another name. If no entry covers a choice, say so."
      : `Nothing is recorded${about ? ` about ${about}` : ""} yet. Do not guess their taste: ask for one example they love, one they dislike, and why, then use "ludic taste-add".`,
    decision.line,
    ...(about ? [] : [pitch.line]),
  ];
  const foot = data.waiting.length ? [`${data.waiting.length} more ${data.waiting.length === 1 ? "waits" : "wait"} for the person and ${data.waiting.length === 1 ? "does" : "do"} not count yet. Ask them to run "ludic taste-confirm" in their terminal.`] : [];
  const lines = entries.map((e) => `- ${describeEntry(e, { full: all })}`);
  const tail = (left) => {
    const no = entries.slice(lines.length - left).filter((e) => e.traits.some((t) => !wants(t))).length;
    return `${left} more ${left === 1 ? "entry does" : "entries do"} not fit here${no ? `, and ${no} of them ${no === 1 ? "says" : "say"} no to something` : ""}. See them with "ludic taste --about TOPIC" or "ludic taste --all".`;
  };
  let shown = lines.length;
  if (!all) {
    const room = budget * CHARS_PER_TOKEN - [...head, ...foot, tail(lines.length), "", ""].join("\n").length;
    let used = 0;
    shown = lines.findIndex((line) => (used += line.length + 1) > room);
    if (shown < 0) shown = lines.length;
    else shown = Math.max(1, shown);
  }
  const left = lines.length - shown;
  const replaced = all ? data.entries.filter((e) => e.status === "replaced" && (!about || e.about === about)) : [];
  const text = [
    ...head,
    ...(shown ? ["", ...lines.slice(0, shown)] : []),
    ...(left || foot.length ? ["", ...(left ? [tail(left)] : []), ...foot] : []),
    ...(replaced.length ? ["", "## No longer counts", "", ...replaced.map((e) => `- ${describeEntry(e, { full: true })} Replaced by ${e.replaced_by}.`)] : []),
  ].join("\n");
  return { file: tasteFile(), text, decision, pitch, entries: entries.slice(0, shown), left_out: left, waiting: data.waiting.length };
}

export function listWaiting() {
  return loadTaste().waiting.map((w) => describeEntry(w, { full: true }));
}

export const projectName = (dir) => {
  try {
    const { project } = JSON.parse(fs.readFileSync(path.join(path.resolve(dir), "ludic", "STATE.json"), "utf8"));
    if (filled(project?.name)) return project.name;
  } catch {
    // Not a Ludic project.
  }
  return null;
};
