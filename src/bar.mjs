/**
 * The bar for great (LUDIC-M10): who the game is for, its peak moment, the published game it must hold up against, and
 * the player results that mean pass, change or stop. It is written before building starts, in ludic/BAR.json.
 *
 * - Versions are only added. Each test is judged by the version that was in force when it started.
 * - The newest test of a part decides. A test that is still running hides an older pass.
 * - Scores are never looked at here, so an AI's opinion cannot pass anything.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { barWords, countComparison, countMoments, countReturns } from "./bar-results.mjs";
import { describeBuild } from "./build-info.mjs";
import { changedGameFiles } from "./game-files.mjs";
import { chanceOfAtLeast, hitsNeeded, shareRange } from "./odds.mjs";
import { requirePerson } from "./person.mjs";
import { assertRecordsWritable, getLudicDir, loadState, stateFiles, updateState } from "./state.mjs";
import { sha256, undoOnFailure, withProjectLock, writeJsonAtomic } from "./store.mjs";
import { isConfirmed } from "./telemetry.mjs";

/** Since 1.1.0 every test carries a digest. Files in 1.0.0 are still read, and the next save signs them. */
const FORMAT = "1.1.0";
const OLD_FORMAT = "1.0.0";
const DAY = 86_400_000;

export const PARTS = {
  comparison: { title: "Player comparison", numbers: ["players", "minutes", "pass", "stop"], example: { lightweight: "5 players, 10 minutes, pass 3, stop 1", standard: "12 players, 15 minutes, pass 7, stop 3" } },
  returns: { title: "Return visits", numbers: ["players", "days", "pass", "stop"], example: { lightweight: "5 players, 3 days, pass 2, stop 0", standard: "12 players, 7 days, pass 4, stop 1" } },
  moment: { title: "Remembered moment", numbers: ["players", "pass", "stop"], example: { lightweight: "5 players, pass 3, stop 1", standard: "12 players, pass 6, stop 2" } },
};
const PART_NAMES = Object.keys(PARTS);

/** A small project needs a smaller bar: fewer players, and no return visits unless it wants them. */
const needsPart = (scale, part) => scale !== "lightweight" || part !== "returns";
/** With fewer players, not even a unanimous result differs from luck (5), or one other opinion would make it so (8). */
const fewestPlayers = (scale) => (scale === "lightweight" ? 5 : 8);

const GATES = {
  loop: { stage: 4, what: "Entering Stage 5" },
  production: { stage: 7, what: "Entering Stage 8" },
  release: { stage: 9, what: "Completing the release review (S09-C4)" },
};
export const gateAfter = (stage) => Object.keys(GATES).find((gate) => stage <= GATES[gate].stage);
const normalizeGate = (gate) => (gate === "toy" ? "loop" : gate);

const filled = (value) => typeof value === "string" && value.trim() !== "";
const barPath = (projectDir) => path.join(getLudicDir(projectDir), "BAR.json");
const percent = (x) => `${Math.round(x * 100)}%`;
const span = ([low, high]) => `${percent(low)} to ${percent(high)}`;
/** Versions, tests and overrides carry one, so an edit by hand is noticed. */
const digestOf = ({ digest: _ignored, ...record }) => sha256(JSON.stringify(record));
const sign = (record) => Object.assign(record, { digest: digestOf(record) });
const byPerson = (confirmation) => {
  try {
    return Boolean(requirePerson(confirmation));
  } catch {
    return false;
  }
};

/** The record, or null when there is none yet. */
export function readBar(projectDir) {
  const file = barPath(projectDir);
  if (!fs.existsSync(file)) return null;
  const broken = (why) => new Error(`ludic/BAR.json ${why}. Restore it from Git or a backup. Nothing was changed.`);
  let bar;
  try {
    bar = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    throw broken(`is not valid JSON (${err.message})`);
  }
  if (![FORMAT, OLD_FORMAT].includes(bar?.schema_version)) throw new Error(`ludic/BAR.json uses format ${bar?.schema_version ?? "unknown"}, and this version of Ludic knows only ${FORMAT}. Update Ludic. Nothing was changed.`);
  if (!Array.isArray(bar.versions) || !bar.versions.length || !Array.isArray(bar.tests)) throw broken("is damaged");
  for (const version of bar.versions) if (digestOf(version) !== version.digest) throw broken(`was edited by hand: version ${version.version} is not what was agreed. Use "ludic bar-set" for changes, so earlier results keep the bar they were made for`);
  for (const test of bar.tests) {
    const signed = bar.schema_version === FORMAT || "digest" in test;
    if (signed && digestOf(test) !== test.digest) throw broken(`was edited by hand: ${test.id} is not what Ludic recorded. Results and tests are changed only with the "ludic bar-" commands`);
    if (test.status === "recorded" && !byPerson(test.result?.confirmed)) throw broken(`has a result for ${test.id} that no person confirmed. Only "ludic bar-result" records one`);
  }
  return bar;
}

const current = (bar) => bar.versions.at(-1);
const versionOf = (bar, test) => bar.versions.find((v) => v.version === test.bar_version);
const latestTest = (bar, part) => bar.tests.filter((t) => t.part === part).at(-1);

/**
 * Saves the bar together with the project records, so the pages that people read always show both.
 * `bar` comes from readBar(), which checked every digest, so signing all tests again signs only Ludic's own changes.
 */
function saveBar(projectDir, bar, changeState = () => {}) {
  assertRecordsWritable(projectDir);
  bar.schema_version = FORMAT;
  bar.tests.forEach(sign);
  return undoOnFailure([barPath(projectDir), ...stateFiles(projectDir)], () => {
    writeJsonAtomic(barPath(projectDir), bar);
    return updateState(projectDir, (state) => {
      changeState(state);
      return state;
    });
  });
}

const VERSION_TITLE = /^Bar for great, version (\d+)$/;
/** The newest version of the bar that the decisions name. They stay when ludic/BAR.json is lost. */
const writtenVersion = (state) => Math.max(0, ...state.decisions.map((d) => Number(VERSION_TITLE.exec(d.title)?.[1] ?? 0)));

/** Why there is no bar, for every page that says so. */
export function noBarText(state) {
  const lost = writtenVersion(state);
  if (lost) return `ludic/BAR.json is missing, but the decisions show that version ${lost} of the bar was written. Restore the file from Git or a backup. A new bar needs a --reason and a person`;
  return "not written yet";
}

const addDecision = (state, title, decision, rationale) =>
  state.decisions.push({ id: `DEC-${String(state.decisions.length + 1).padStart(3, "0")}`, date: new Date().toISOString().slice(0, 10), title, decision, alternatives: [], rationale, status: "accepted" });

// ---------------------------------------------------------------- Writing the bar

/** Reads "12 players, 15 minutes, pass 7, stop 3". Both "12 players" and "players 12" are fine. */
export function parseNumbers(part, text) {
  const names = PARTS[part].numbers;
  const numbers = {};
  for (const piece of String(text).split(/[,;]/).map((p) => p.trim().toLowerCase()).filter(Boolean)) {
    const [, n1, w1, w2, n2] = /^(?:(\d+)\s*([a-z]+)|([a-z]+)\s*(\d+))$/.exec(piece) ?? [];
    const name = names.find((n) => n === (w1 ?? w2) || n === `${w1 ?? w2}s`);
    if (!name) throw new Error(`Could not read "${piece}" in --${part}. Write it like this: "${PARTS[part].example.standard}".`);
    numbers[name] = Number(n1 ?? n2);
  }
  return numbers;
}

function checkNumbers(part, numbers, scale) {
  const missing = PARTS[part].numbers.filter((n) => !Number.isInteger(numbers[n]));
  if (missing.length) return [`--${part} also needs a whole number for: ${missing.join(", ")}`];
  const { players, pass, stop } = numbers;
  const fewest = fewestPlayers(scale);
  return [
    ...(players < fewest ? [`--${part} needs at least ${fewest} players in a ${scale} project. With fewer, the result could be luck whatever they say`] : []),
    ...(players > 1000 ? [`--${part} can plan for 1000 players at most`] : []),
    ...(stop < pass && pass <= players ? [] : [`--${part}: "stop" must be lower than "pass", and "pass" cannot be more than the number of players`]),
    ...(numbers.minutes === 0 || numbers.days === 0 ? [`--${part} needs at least 1 minute or day`] : []),
  ];
}

/** The texts of the example that people are told to change. The handbook's example names no published game either. */
const EXAMPLE = { audience: "Who it is for", peak: "The moment players will remember", words: "word1, word2, word3, word4", against: "A published game" };
const PLACEHOLDERS = { ...Object.fromEntries(Object.entries(EXAMPLE).map(([key, text]) => [key, [text]])), against: [EXAMPLE.against, "the published game your players would play instead"] };
const isPlaceholder = (key, value) => {
  const said = (text) => String(text).trim().toLowerCase();
  if (key === "words") return value.some((word) => EXAMPLE.words.split(", ").includes(said(word)));
  return PLACEHOLDERS[key].some((text) => said(text) === said(value));
};

export const exampleCommand = (scale) =>
  [
    `ludic bar-set --audience "${EXAMPLE.audience}" --peak "${EXAMPLE.peak}"`,
    `--words "${EXAMPLE.words}" --against "${EXAMPLE.against}" --rewards none`,
    ...PART_NAMES.filter((p) => needsPart(scale, p)).map((p) => `--${p} "${PARTS[p].example[scale === "lightweight" ? scale : "standard"]}"`),
  ].join(" \\\n  ");

const FIELDS = {
  audience: "--audience: who the game is for",
  peak: "--peak: the moment that players should remember",
  words: "--words: words that a player who remembers it would use, separated by commas",
  against: "--against: the published game it must hold up against",
  rewards: '--rewards: what the game gives for coming back, such as a daily gift or a streak, or "none"',
};

/** What the next version would be. Throws when something is missing or wrong, and saves nothing. */
function planVersion(projectDir, input) {
  const state = loadState(projectDir);
  const bar = readBar(projectDir) ?? { schema_version: FORMAT, versions: [], tests: [] };
  const before = bar.versions.length ? current(bar) : null;
  const scale = state.project.workflow_scale;

  const next = Object.fromEntries(Object.keys(FIELDS).map((key) => [key, before?.[key] ?? null]));
  for (const key of ["audience", "peak", "against", "rewards"]) if (filled(input[key])) next[key] = input[key].trim();
  if (input.words) next.words = (Array.isArray(input.words) ? input.words : String(input.words).split(",")).map((w) => w.trim()).filter(Boolean);
  next.parts = structuredClone(before?.parts ?? {});
  for (const part of PART_NAMES) {
    if (input[part] === undefined) continue;
    const given = typeof input[part] === "string" ? parseNumbers(part, input[part]) : input[part];
    next.parts[part] = { ...next.parts[part], ...given };
  }

  const missing = [...Object.keys(FIELDS).filter((key) => !next[key]?.length).map((key) => FIELDS[key]), ...PART_NAMES.filter((p) => needsPart(scale, p) && !next.parts[p]).map((p) => `--${p}: the numbers for the ${PARTS[p].title.toLowerCase()}`)];
  if (missing.length) {
    throw new Error(`The bar is not complete. Nothing was saved. Still missing:\n${missing.map((m) => `- ${m}`).join("\n")}\nAn example to change. The numbers are only a start, and the game's owner decides them:\n  ${exampleCommand(scale).replaceAll("\n", "\n  ")}`);
  }
  const problems = Object.entries(next.parts).flatMap(([part, numbers]) => checkNumbers(part, numbers, scale));
  const copied = Object.keys(EXAMPLE).filter((key) => isPlaceholder(key, next[key]));
  if (copied.length) problems.push(`${copied.map((key) => `--${key}`).join(", ")} still ${copied.length > 1 ? "hold" : "holds"} the text of the example. Write what is true for this game`);
  if (barWords(next.words).length < 4) problems.push("--words needs at least 4 different words, because an answer counts as a match when it has two of them");
  if (problems.length) throw new Error(`Nothing was saved:\n${problems.map((p) => `- ${p}.`).join("\n")}`);

  const lost = before ? 0 : writtenVersion(state);
  if (before) {
    const same = Object.keys(next).every((key) => JSON.stringify(next[key]) === JSON.stringify(before[key]));
    if (same) throw new Error("That is what the bar says already. Nothing was changed.");
    if (!filled(input.reason)) throw new Error("Changing the bar needs a --reason. The old version stays in the record.");
  }
  if (lost && !filled(input.reason)) throw new Error(`Nothing was saved. ${noBarText(state)}.`);
  const number = (before?.version ?? lost) + 1;
  const version = { version: number, written_at: new Date().toISOString(), stage: state.lifecycle.current_stage, reason: filled(input.reason) ? input.reason.trim() : "First version", ...next };
  return { bar, before, version, lost, needsPerson: bar.tests.length > 0 || lost > 0 };
}

function describeChange(before, version) {
  const show = (value) => (Array.isArray(value) ? value.join(", ") : value && typeof value === "object" ? describeNumbers(value) : value ?? "nothing");
  const line = (name, a, b) => (JSON.stringify(a) === JSON.stringify(b) ? [] : [`- ${name}: ${show(a)} -> ${show(b)}`]);
  return [...Object.keys(FIELDS).flatMap((key) => line(key, before[key], version[key])), ...PART_NAMES.flatMap((p) => line(PARTS[p].title.toLowerCase(), before.parts[p], version.parts[p]))];
}
const describeNumbers = (n) => [`${n.players} players`, n.minutes && `${n.minutes} minutes`, n.days && `${n.days} days`, `pass ${n.pass}`, `stop ${n.stop}`].filter(Boolean).join(", ");

/** What a person has to confirm before this change of the bar, or null when nobody has to. */
export function askAboutBar(projectDir, input) {
  const { bar, before, version, lost, needsPerson } = planVersion(projectDir, input);
  if (!needsPerson) return null;
  if (lost) return [`ludic/BAR.json is missing. Version ${lost} of the bar and its results are lost with it. Start again with version ${version.version}?`, ...describeVersion(version).map((l) => `- ${l}`), "Restoring the file from Git or a backup keeps the earlier results instead."].join("\n");
  const reopened = PART_NAMES.flatMap((p) => {
    const test = latestTest(bar, p);
    const why = test?.result?.verdict === "pass" && version.parts[p] && outdated(bar, test, version);
    return why ? [`Open again: ${PARTS[p].title}, because ${why} (${test.id} passed by version ${test.bar_version}).`] : [];
  });
  return [`Change the bar for great, after tests with players have started?`, ...describeChange(before, version), `Reason: ${version.reason}`, "Tests that have started keep the old version. Only new tests use this one.", ...reopened].join("\n");
}

/** Writes the first version or a new one. Once a test has started, only a person can change the bar. */
export function writeBar(projectDir, input, { confirmation } = {}) {
  return withProjectLock(projectDir, () => {
    const { bar, before, version, needsPerson } = planVersion(projectDir, input);
    if (needsPerson) version.confirmed = requirePerson(confirmation);
    version.digest = digestOf(version);
    bar.versions.push(version);
    saveBar(projectDir, bar, (state) =>
      addDecision(state, `Bar for great, version ${version.version}`, before ? describeChange(before, version).map((l) => l.slice(2)).join("; ") : `Must hold up against ${version.against}; peak moment: ${version.peak}`, version.reason)
    );
    return version;
  });
}

// ---------------------------------------------------------------- Tests with players

const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const PLAYER_ID = /^P-[0-9A-Z]{4,12}$/;
const newPlayerId = () => `P-${Array.from({ length: 6 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join("")}`;
/** Older play data may hold a name. The records are shared, so they get an ID that always stands for the same name. */
const playerIdOf = (tester) => (PLAYER_ID.test(tester) ? tester : `P-${[...crypto.createHash("sha256").update(tester.trim().toLowerCase()).digest()].slice(0, 6).map((b) => ALPHABET[b % ALPHABET.length]).join("")}`);

/** Half of the players start with each game, in an order that nobody chose. */
function planPlayers(count) {
  const odd = crypto.randomInt(2);
  const orders = Array.from({ length: count }, (_, i) => ((i + odd) % 2 ? "ours first" : "theirs first"));
  for (let i = count - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [orders[i], orders[j]] = [orders[j], orders[i]];
  }
  const ids = new Set();
  while (ids.size < count) ids.add(newPlayerId());
  return [...ids].map((id, i) => ({ id, order: orders[i], answer: null }));
}

const NO_BAR = 'There is no bar for great yet. Write it first. "ludic bar" shows how.';
const rewarded = (version) => version.rewards.trim().toLowerCase() !== "none";

function assertPart(part) {
  if (!PART_NAMES.includes(part)) throw new Error(`There is no part "${part}". Use ${PART_NAMES.join(", ")}.`);
}

/** A test that ended with too few players, when even the missing ones could no longer have made it pass. */
const hopeless = (bar, t) => t.result.verdict === "inconclusive" && t.result.hits + (t.result.planned - t.result.players) < versionOf(bar, t).parts[t.part].pass;
const isMiss = (bar, t) => ["change", "stop"].includes(t.result.verdict) || hopeless(bar, t);
const missText = (bar, t) => (hopeless(bar, t) ? `${t.id} could no longer pass (${t.result.hits} of ${t.result.players})` : `${t.id} said ${t.result.verdict}`);

/** The last pass or miss of a part. An inconclusive test that could still have passed says nothing about the game. */
const lastVerdict = (bar, part) => bar.tests.filter((t) => t.part === part && t.status === "recorded" && (t.result.verdict !== "inconclusive" || hopeless(bar, t))).at(-1);

/** Whether the game is the same as when a test started: "same", "changed", or "unknown" when Ludic cannot compare. */
function sameGame(before, now) {
  if (!before?.source_tree || !now.source_tree) return "unknown";
  // Tests from before game_tree compare every file, notes included.
  const tree = (build) => (before.game_tree ? build.game_tree : build.source_tree);
  return tree(before) === tree(now) && (before.tuning?.sha256 ?? null) === (now.tuning?.sha256 ?? null) ? "same" : "changed";
}

/** What changed since a missed test, so that the people who start and confirm the next one can see it. */
function whatChanged(miss, now, projectDir) {
  const tuning = (miss.build.tuning?.sha256 ?? null) !== (now.tuning?.sha256 ?? null);
  return { test: miss.id, files: miss.build.commit ? changedGameFiles(projectDir, miss.build.commit) : null, ...(tuning ? { tuning } : {}), ...(miss.build.uncommitted_changes ? { uncommitted: true } : {}) };
}

export function changedLine(change) {
  const names = [...(change.files ?? []), ...(change.tuning ? ["the tuning"] : [])];
  const shown = names.length > 10 ? `${names.slice(0, 10).join(", ")} and ${names.length - 10} more` : names.join(", ");
  const unknown = change.files === null || !names.length ? `${names.length ? ", and " : ""}files that Ludic cannot name without a Git commit from then` : "";
  return `The game changed after ${change.test}: ${shown}${unknown}.${change.uncommitted ? ` ${change.test} itself was played with changes that were not committed, so some of these may be older.` : ""}`;
}

function planTests(projectDir, part) {
  if (part) assertPart(part);
  const bar = readBar(projectDir);
  if (!bar) throw new Error(NO_BAR);
  const state = loadState(projectDir);
  const version = current(bar);
  const why = (p) => {
    if (!version.parts[p]) return `The bar has no numbers for the ${PARTS[p].title.toLowerCase()}. Add them with: ludic bar-set --${p} "${PARTS[p].example.lightweight}" --reason TEXT`;
    if (latestTest(bar, p)?.status === "running") return `${latestTest(bar, p).id} is still running. End it with "ludic bar-result ${p}" before you start another one.`;
    if (p === "returns" && rewarded(version)) return `The game rewards coming back (${version.rewards}), so return visits say nothing about pull. Make a test build without that, then run: ludic bar-set --rewards none --reason "The test build has it switched off"`;
    return null;
  };
  const wanted = part ? [part] : PART_NAMES.filter((p) => version.parts[p] && latestTest(bar, p)?.status !== "running" && !partState(state, bar, p).passed);
  const ready = wanted.filter((p) => !why(p));
  if (!ready.length) throw new Error(wanted.length ? wanted.map(why).join("\n") : "No part of the bar needs a new test. Name one to repeat it, for example: ludic bar-test comparison");
  const build = describeBuild(projectDir, { gameTree: true });
  // After a miss, the game should change. Testing the same game again until it passes would pass by luck.
  const repeats = [];
  const changes = [];
  for (const p of ready) {
    const miss = lastVerdict(bar, p);
    if (!miss || !isMiss(bar, miss)) continue;
    const game = sameGame(miss.build, build);
    if (game === "changed") changes.push({ part: p, ...whatChanged(miss, build, projectDir) });
    else repeats.push({ part: p, after: miss.id, said: missText(bar, miss), known: game === "same", problem: build.source_problem ?? "it was not recorded then" });
  }
  return { bar, version, wanted, ready, why, build, repeats, changes };
}

/** What a person has to confirm before testing an unchanged game again after a miss, or null when nobody has to. */
export function askAboutTests(projectDir, part, reason) {
  const { repeats } = planTests(projectDir, part);
  if (!repeats.length) return null;
  if (!filled(reason)) throw new Error(repeatProblem(repeats));
  return [
    "Test the game again although it did not change after a miss?",
    ...repeats.map((r) => `- ${PARTS[r.part].title}: ${r.said}. ${r.known ? "The game files and tuning are the same as then." : `Ludic could not compare the game files (${r.problem}), so it cannot tell whether the game changed.`}`),
    `Reason: ${reason.trim()}`,
    "Repeating a test until it passes also passes by luck. The earlier results and this reason stay visible.",
  ].join("\n");
}

const repeatProblem = (repeats) =>
  `Nothing was started. ${repeats.map((r) => r.said).join(", ")}, and the game has ${repeats.every((r) => r.known) ? "not changed" : "not changed as far as Ludic can tell"} since. Change the game and test again, stop, or go on against the bar with "ludic bar-override". To test the same game again, a person decides it: ludic bar-test ${repeats.length > 1 ? "" : `${repeats[0].part} `}--reason TEXT`;

/** Starts tests and fixes the version of the bar that will judge them. Without a part, starts every one that can start. */
export function startTests(projectDir, part, { reason, confirmation } = {}) {
  return withProjectLock(projectDir, () => {
    const { bar, version, wanted, ready, why, build, repeats, changes } = planTests(projectDir, part);
    if (repeats.length && !filled(reason)) throw new Error(repeatProblem(repeats));
    const confirmed = repeats.length ? requirePerson(confirmation) : null;
    const repeatOf = (p) => repeats.find((r) => r.part === p);
    const changeOf = (p) => changes.find((c) => c.part === p);
    const started = ready.map((p) => ({
      id: "", part: p, bar_version: version.version, started_at: new Date().toISOString(), build, status: "running",
      ...(repeatOf(p) ? { same_game_as: { test: repeatOf(p).after, compared: repeatOf(p).known, reason: reason.trim(), confirmed } } : {}),
      ...(changeOf(p) ? { changed_since: (({ part: _part, ...change }) => change)(changeOf(p)) } : {}),
      ...(p === "comparison" ? { players: planPlayers(version.parts[p].players) } : {}),
      ...(p === "moment" ? { corrections: [] } : {}),
      result: null,
    }));
    for (const test of started) bar.tests.push(Object.assign(test, { id: `BT-${String(bar.tests.length + 1).padStart(3, "0")}` }));
    saveBar(projectDir, bar);
    return { version, started, not_started: wanted.filter((p) => !ready.includes(p)).map((p) => ({ part: p, because: why(p) })) };
  });
}

const yesNo = (value) => ({ yes: true, no: false, true: true, false: false })[String(value ?? "").trim().toLowerCase()];

/** Saves what one player said after playing both games. */
export function recordPlayer(projectDir, id, { keeps, why, knew, knows_maker, minutes, reason } = {}) {
  return withProjectLock(projectDir, () => {
    const bar = readBar(projectDir);
    if (!bar) throw new Error(NO_BAR);
    const test = latestTest(bar, "comparison");
    if (test?.status !== "running") throw new Error('No player comparison is running. Start one with "ludic bar-test comparison".');
    const version = versionOf(bar, test);
    const planned = version.parts.comparison.minutes;
    const slot = test.players.find((p) => p.id === String(id ?? "").toUpperCase());
    if (!slot) throw new Error(`"${id ?? ""}" is not a player in ${test.id}. Ludic fixed the ${test.players.length} players beforehand. "ludic bar" lists them.`);
    const missing = [
      ...(["ours", "theirs", "neither"].includes(keeps) ? [] : ["--keeps ours|theirs|neither: the game they would keep playing"]),
      ...(filled(why) ? [] : ["--why TEXT: their reason, in their words, without names"]),
      ...(yesNo(knew) === undefined ? [`--knew yes|no: whether they had played ${version.against} before`] : []),
      ...(yesNo(knows_maker) === undefined ? ["--knows-maker yes|no: whether they know you or anyone who made the game"] : []),
      ...(minutes === undefined ? [`--minutes N: how many minutes they played each game (planned: ${planned}). Both need the same time`] : []),
    ];
    if (missing.length) throw new Error(`Nothing was saved. Still missing for ${slot.id}:\n${missing.map((m) => `- ${m}`).join("\n")}`);
    if (yesNo(knows_maker)) throw new Error(`People who know the maker are kind to the game, so their choice cannot count. Nothing was saved. Let somebody else play as ${slot.id}, in the same order (${slot.order}).`);
    const [ours, theirs = ours] = String(minutes).split(",").map(Number);
    if (!(ours === theirs && ours >= planned)) throw new Error(`Both games need the same time, at least ${planned} minutes each. Nothing was saved. Let somebody else play as ${slot.id}, in the same order (${slot.order}).`);
    if (slot.answer && !filled(reason)) throw new Error(`${slot.id} has an answer already. To correct it, add --reason. The first answer stays in the record.`);
    if (slot.answer) (slot.earlier ??= []).push({ ...slot.answer, replaced_because: reason.trim() });
    slot.answer = { keeps, why: why.trim(), knew_published: yesNo(knew), knows_maker: false, minutes: { ours, theirs }, entered_at: new Date().toISOString() };
    saveBar(projectDir, bar);
    return { test: test.id, player: slot, entered: test.players.filter((p) => p.answer).length, planned: test.players.length };
  });
}

/** Play that a person confirmed, from every playtest that was read in. Names become IDs. */
function loadSessions(projectDir, state) {
  const found = new Map();
  const notes = [];
  for (const { id, bundle: file } of state.playtests.filter((pt) => pt.bundle)) {
    let bundle;
    try {
      bundle = JSON.parse(fs.readFileSync(path.resolve(projectDir, file), "utf8")).bundle;
    } catch {
      notes.push(`The play data of ${id} (${file}) is not on this computer, so it is not counted.`);
      continue;
    }
    for (const session of (bundle?.sessions ?? []).filter(isConfirmed)) {
      const at = Date.parse(session.started_at ?? session.tester_confirmed_at);
      if (Number.isNaN(at) || at > Date.now() + DAY) notes.push(`A session in ${id} has no date, or one in the future, so it is not counted.`);
      else found.set(`${session.tester} ${session.session_id}`, { player: playerIdOf(session.tester), at, events: Array.isArray(session.events) ? session.events : [] });
    }
  }
  return { sessions: [...found.values()], notes };
}

/** The result of a test as it stands now. Once recorded, the saved result is used and never worked out again. */
function evaluate(projectDir, state, bar, test) {
  const version = versionOf(bar, test);
  const numbers = version.parts[test.part];
  if (test.part === "comparison") return { ...countComparison(numbers, test.players), notes: [] };
  const { sessions, notes } = loadSessions(projectDir, state);
  const startedAt = Date.parse(test.started_at);
  const counted = test.part === "returns" ? countReturns(numbers, sessions, { startedAt, now: Date.now() }) : countMoments(numbers, version.words, sessions, { startedAt, corrections: test.corrections });
  return { ...counted, notes };
}

function findAnswer(projectDir, id, kind) {
  if (!["match", "miss", "unclear"].includes(kind)) throw new Error("Say what the answer is: --class match, miss or unclear.");
  const bar = readBar(projectDir);
  const test = bar && latestTest(bar, "moment");
  if (test?.status !== "running") throw new Error('No test of the remembered moment is running. Start one with "ludic bar-test moment". A recorded result is not changed.');
  const answer = evaluate(projectDir, loadState(projectDir), bar, test).each.find((a) => a.player === String(id ?? "").toUpperCase());
  if (!answer) throw new Error(`There is no counted answer from "${id ?? ""}". "ludic bar" lists the answers.`);
  return { bar, test, answer };
}

export function askAboutAnswer(projectDir, id, kind) {
  const { bar, test, answer } = findAnswer(projectDir, id, kind);
  return [`Call this answer "${kind}" instead of "${answer.class}"?`, `The moment it should match: ${versionOf(bar, test).peak}`, `${answer.player} said: "${answer.text}"`].join("\n");
}

/** A person says what a player meant. What the words alone said stays visible next to it. */
export function correctAnswer(projectDir, id, kind, { confirmation } = {}) {
  return withProjectLock(projectDir, () => {
    const { bar, test, answer } = findAnswer(projectDir, id, kind);
    const confirmed = requirePerson(confirmation);
    test.corrections.push({ player: answer.player, by_words: answer.by_words, class: kind, confirmed });
    saveBar(projectDir, bar);
    return { test: test.id, player: answer.player, by_words: answer.by_words, class: kind, confirmed };
  });
}

/**
 * Takes a tester's code out of every test of the bar, for a tester who asked to be deleted. Results keep their numbers.
 * Only codes change, so this needs no person: it cannot make a result better.
 */
export function forgetPlayer(projectDir, id) {
  const code = String(id ?? "").trim().toUpperCase();
  if (!PLAYER_ID.test(code)) throw new Error(`"${id ?? ""}" is not a tester code such as P-7K3QX9. Nothing was changed.`);
  return withProjectLock(projectDir, () => {
    const bar = readBar(projectDir);
    if (!bar) return { code, removed: 0 };
    let removed = 0;
    const clean = (value) => {
      if (typeof value === "string") {
        const parts = value.split(code);
        removed += parts.length - 1;
        return parts.join("deleted tester");
      }
      if (Array.isArray(value)) return value.map(clean);
      if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, clean(v)]));
      return value;
    };
    bar.tests = bar.tests.map(clean);
    if (removed) saveBar(projectDir, bar, (state) => addDecision(state, "A tester's code was deleted from the bar", `It was taken out of ${removed} place${removed === 1 ? "" : "s"} in ludic/BAR.json.`, "The tester asked to have their data deleted. The results keep their numbers."));
    return { code, removed };
  });
}

/** For someone who reads in play data before any test of the bar has started, because that play cannot count later. */
export function mentionUncounted(projectDir) {
  const bar = readBar(projectDir);
  const waiting = bar ? ["returns", "moment"].filter((p) => current(bar).parts[p] && !latestTest(bar, p)) : [];
  return waiting.length ? `This play does not count for the bar for great (${waiting.map((p) => PARTS[p].title.toLowerCase()).join(", ")}), because no test of it had started. Run "ludic bar-test" before the next players play.` : null;
}

const HITS = { comparison: "would keep playing your game", returns: "came back on their own on a later day", moment: "remembered the peak moment" };
const ADVICE = {
  stop: "stop. Too few players chose this game, came back or remembered its moment, so do not go on with it as it is",
  change: "change the game, then test again",
};

/** One line that says what happened, without more certainty than the number of players allows. */
function summarize(part, r) {
  if (!r.players) return `inconclusive, because none of the ${r.planned} planned players count yet`;
  if (r.players < r.planned) return `inconclusive, because only ${r.players} of the ${r.planned} planned players count (${r.hits} ${HITS[part]})`;
  return `${r.verdict} (${r.hits} of ${r.players} ${HITS[part]}; among all such players it could be ${span(r.range)})`;
}

/** Each player's answer, with every answer it replaced, because the reasons often say more than the count. */
function answerLines(players, against) {
  const game = { ours: "yours", theirs: against, neither: "neither" };
  const answered = players.filter((p) => p.answer);
  const replaced = answered.filter((p) => p.earlier?.length);
  const repeated = new Map();
  for (const p of answered) repeated.set(p.answer.why.toLowerCase(), [...(repeated.get(p.answer.why.toLowerCase()) ?? []), p]);
  return [
    ...answered.map((p) => {
      const a = p.answer;
      const was = (p.earlier ?? []).map((e) => ` Replaced an answer: was ${game[e.keeps]}, because: ${e.replaced_because}.`).join("");
      return `  ${p.id} (${p.order}, ${a.minutes.ours} and ${a.minutes.theirs} minutes, had played ${against} before: ${a.knew_published ? "yes" : "no"}): keeps ${game[a.keeps]}. "${a.why}"${was}`;
    }),
    ...(replaced.length ? [`  Replaced answers: ${replaced.length}. Check that each replacement is what the player said.`] : []),
    ...[...repeated.values()].filter((list) => list.length > 1).map((list) => `  The same reason from ${list.length} players: "${list[0].answer.why}".`),
  ];
}

function details(part, r, { against }, test) {
  const share = (label, x) => (x.players ? [`  ${label}: ${x.hits} of ${x.players} (${span(x.range)})`] : [`  ${label}: nobody`]);
  if (part === "comparison") {
    if (!r.players) return [];
    return [
      `  Keep playing yours: ${r.keeps.ours}. Keep playing ${against}: ${r.keeps.theirs}. Neither: ${r.keeps.neither}.`,
      ...share(`Chose yours, of those who had played ${against} before`, r.by_prior_knowledge.knew_it),
      ...share("Chose yours, of those who had not", r.by_prior_knowledge.did_not_know_it),
      ...share("Chose yours, of those who played yours first", r.by_order.ours_first),
      ...share("Chose yours, of those who played yours second", r.by_order.theirs_first),
      ...answerLines(test.players, against),
    ];
  }
  if (part === "returns") {
    const { own, reminded, not_answered, did_not_return } = r.outcomes;
    const out = r.left_out;
    return [
      `  Came back on their own: ${own}. After a reminder: ${reminded}. Came back but did not say why: ${not_answered}. Did not come back: ${did_not_return}. Still has time: ${r.still_has_time}.`,
      "  Only the first group counts.",
      ...(out.time_does_not_fit ? [`  Left out, because the time since the visit before does not fit the days that the game counted: ${out.time_does_not_fit} visits. Check the clock of the device, or whether the play data is real.`] : []),
      ...(out.played_before_the_test ? [`  Left out, because they had played before the test started: ${out.played_before_the_test}.`] : []),
      ...(out.no_visit_data ? [`  Left out, because their play data does not say whether it was a return visit: ${out.no_visit_data}.`] : []),
      ...(out.after_the_planned_number ? [`  Left out, because they came after the planned number: ${out.after_the_planned_number}.`] : []),
    ];
  }
  return [
    `  Match: ${r.classes.match}. Miss: ${r.classes.miss}. Unclear: ${r.classes.unclear}. Only a match counts.`,
    ...(r.each ?? []).filter((a) => a.text !== undefined).map((a) => `  ${a.player} ${a.class}${a.corrected_by ? ` (by words: ${a.by_words}; corrected by ${a.corrected_by})` : ""}: "${a.text}"`),
    ...(r.corrected ? [`  Corrected by a person: ${r.corrected}.`] : []),
  ];
}

function planResult(projectDir, part) {
  assertPart(part);
  const bar = readBar(projectDir);
  if (!bar) throw new Error(NO_BAR);
  const test = latestTest(bar, part);
  if (test?.status !== "running") throw new Error(`No test of this part is running. Start one with "ludic bar-test ${part}".`);
  return { bar, test, version: versionOf(bar, test), result: evaluate(projectDir, loadState(projectDir), bar, test) };
}

const PROMISE = {
  comparison: (v) => `By confirming, you say that real people who do not know the maker played both games for the same time (${v.parts.comparison.minutes} minutes or more), in the order that Ludic gave them, and that these are their answers.`,
  returns: () => "By confirming, you say that real people played, and that nobody reminded those who are counted as coming back on their own.",
  moment: () => "By confirming, you say that real people gave these answers before anybody told them about the moment, and that you read them.",
};

export function askAboutResult(projectDir, part) {
  const { bar, test, version, result } = planResult(projectDir, part);
  return [
    `Record the result of ${test.id} (${PARTS[part].title.toLowerCase()})? It cannot be changed afterwards.`,
    `By version ${version.version} of the bar (${describeNumbers(version.parts[part])}): ${summarize(part, result)}.`,
    ...details(part, result, version, test),
    ...history(bar, test),
    ...(test.changed_since ? [changedLine(test.changed_since)] : []),
    ...result.notes.map((n) => `  ${n}`),
    ...(result.players < result.planned ? ["This ends the test early. It will never count as a pass."] : []),
    PROMISE[part](version),
  ].join("\n");
}

/** Ends a test and fixes its result. The players' own words stay in the play data, which is not shared. */
export function recordResult(projectDir, part, { confirmation } = {}) {
  return withProjectLock(projectDir, () => {
    const { bar, test, result } = planResult(projectDir, part);
    const confirmed = requirePerson(confirmation);
    const each = result.each?.map(({ text: _text, ...rest }) => rest);
    test.status = "recorded";
    test.result = { ...result, ...(each ? { each } : {}), recorded_at: new Date().toISOString(), confirmed };
    saveBar(projectDir, bar, (state) => addDecision(state, `${PARTS[part].title} (${test.id}): ${result.verdict}`, `${summarize(part, result)}.`, `Judged by version ${test.bar_version} of the bar for great. Confirmed by ${confirmed.name}.`));
    return { ...test, summary: summarize(part, result) };
  });
}

// ---------------------------------------------------------------- Gates

/** When the project last went back to this stage or an earlier one. What was found before that was about another game. */
const wentBack = (state, stage) => state.lifecycle.history.filter((h) => h.action === "revisit" && h.to_stage <= stage).at(-1)?.date ?? "";

const repeatLine = (r) => `${r.compared ? `The game did not change after ${r.test}.` : `Ludic could not compare the game with ${r.test}.`} ${r.confirmed.name} decided to test it again: ${r.reason}.`;
const ORDINAL = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;

/**
 * What came before a test of the same part: earlier results, a bar that was changed after a miss, and a person's
 * decision to test the same game again. Repeating a test until it passes would otherwise look like one clean pass.
 */
function history(bar, test) {
  const earlier = bar.tests.filter((t) => t.part === test.part && t.status === "recorded" && bar.tests.indexOf(t) < bar.tests.indexOf(test));
  if (!earlier.length && !test.same_game_as) return [];
  const firstMiss = earlier.find((t) => isMiss(bar, t));
  const counted = ({ result }) => (result.verdict === "inconclusive" && result.players ? `, ${result.hits} of ${result.players}` : "");
  const [then, now] = [firstMiss && versionOf(bar, firstMiss), versionOf(bar, test)];
  const show = (v) => [describeNumbers(v.parts[test.part]), ...(test.part === "comparison" ? [`against ${v.against}`] : []), ...(test.part === "moment" ? [`words ${v.words.join(", ")}`] : [])].join(", ");
  const repeat = test.same_game_as;
  return [
    ...(earlier.length ? [`${ORDINAL(earlier.length + 1)} test of this part; earlier: ${earlier.map((t) => `${t.result.verdict}${counted(t)} (${t.id})`).join(", ")}.`] : []),
    ...(then && show(then) !== show(now) ? [`The bar was changed after a miss: ${show(then)} for ${firstMiss.id}, ${show(now)} for ${test.id}.`] : []),
    ...(repeat ? [repeatLine(repeat)] : []),
  ];
}

/** More players, a higher pass or a higher share of players for it, more minutes or fewer days. */
const stricter = (then, now) =>
  now.players > then.players || now.pass > then.pass || now.pass * then.players > then.pass * now.players || (now.minutes ?? 0) > (then.minutes ?? 0) || (now.days ?? 0) < (then.days ?? 0);

/** Why a pass by an older version of the bar does not hold against `now`, or null. An easier bar keeps it. */
function outdated(bar, test, now = current(bar)) {
  const then = versionOf(bar, test);
  if (then.version === now.version) return null;
  if (test.part === "comparison" && then.against !== now.against) return `the opponent is now ${now.against}`;
  if (test.part === "moment" && (then.peak !== now.peak || then.words.join() !== now.words.join())) return "the moment or its words changed";
  return stricter(then.parts[test.part], now.parts[test.part]) ? "its numbers are stricter" : null;
}

/** What a version of the bar measured a part against. */
const measured = (part, v) => (part === "comparison" ? `, against ${v.against}` : part === "moment" ? `, for "${v.peak}"` : "");

function partState(state, bar, part) {
  const version = current(bar);
  const test = latestTest(bar, part);
  if (part === "returns" && rewarded(version) && test?.status !== "recorded") return { key: `${part}:rewards`, text: `does not count, because the game rewards coming back (${version.rewards})` };
  if (!test) return { key: `${part}:none`, text: "not tested yet" };
  if (test.started_at <= wentBack(state, GATES.production.stage)) return { key: `${part}:${test.id}:old`, text: `${test.id} is from before the project went back a stage. Test the changed game` };
  const withHistory = (text) => [text, ...history(bar, test)].map((l) => l.replace(/\.$/, "")).join(". ");
  if (test.status === "running") return { key: `${part}:${test.id}:running`, text: withHistory(`${test.id} is running since ${test.started_at.slice(0, 10)}, and its result is not recorded yet`) };
  const { verdict } = test.result;
  const then = versionOf(bar, test);
  const why = verdict === "pass" && outdated(bar, test);
  if (why) return { key: `${part}:${test.id}:outdated-${version.version}`, text: withHistory(`not tested against version ${version.version} of the bar, because ${why}. ${test.id} was judged by version ${then.version}${measured(part, then)}: ${summarize(part, test.result)}`) };
  const older = then.version === version.version ? "" : `, judged by version ${then.version} of the bar${measured(part, then)}`;
  return { key: `${part}:${test.id}:${verdict}`, passed: verdict === "pass", verdict, text: withHistory(`${summarize(part, test.result)}, ${test.id}${older}`) };
}

/** What the bar says against passing a gate, before any override. */
function openProblems(projectDir, state, gate) {
  const canonical = normalizeGate(gate);
  const bar = readBar(projectDir);
  if (!bar) return [{ key: "no-bar", id: "bar", title: "Bar for great", reason: noBarText(state) }];
  if (canonical === "loop") return [];
  const scale = state.project.workflow_scale;
  return PART_NAMES.filter((p) => current(bar).parts[p] || needsPart(scale, p))
    .map((p) => ({ part: p, ...(current(bar).parts[p] ? partState(state, bar, p) : { key: `${p}:missing`, text: "the bar has no numbers for it" }) }))
    .filter((p) => !p.passed)
    .map((p) => ({ key: p.key, id: `bar-${p.part}`, title: PARTS[p.part].title, reason: p.text }));
}

/** Why an override of the bar does not count, or null when it does. Only "ludic bar-override" writes one that counts. */
const overrideProblem = (o) => {
  if (!byPerson(o.confirmed)) return "no person confirmed it";
  return "digest" in o && digestOf(o) !== o.digest ? "it was edited by hand" : null;
};
const validOverrides = (state, gate) => {
  const canonical = normalizeGate(gate);
  return state.overrides.filter((o) => normalizeGate(o.gate) === canonical && o.date > wentBack(state, GATES[canonical].stage) && !overrideProblem(o));
};

/** Records of the bar that do not count, for "ludic check". */
export function barRecordProblems(projectDir, state) {
  return [
    ...(writtenVersion(state) && !fs.existsSync(barPath(projectDir)) ? [`Bar for great: ${noBarText(state)}.`] : []),
    ...state.overrides.filter((o) => o.gate && overrideProblem(o)).map((o) => `${o.id} in ludic/STATE.json does not count, because ${overrideProblem(o)}. Only "ludic bar-override" in a terminal window writes one that counts.`),
  ];
}

/** What still blocks a gate: "loop" (Stage 5, Toy -> Loop), "production" (Stage 8) or "release" (S09-C4). A person's override covers only what it named. */
export function barBlocks(projectDir, state, gate) {
  const canonical = normalizeGate(gate);
  const covered = new Set(validOverrides(state, canonical).flatMap((o) => o.bar_problems));
  return openProblems(projectDir, state, canonical).filter((p) => !covered.has(p.key));
}

export const explainBlocks = (gate, blocks) => {
  const canonical = normalizeGate(gate);
  return `${blocks[0].key === "no-bar" ? `${GATES[canonical].what} needs a written bar for great. ${blocks[0].reason === "not written yet" ? 'There is none yet. Write it in Ludic Studio (Judge) or run "ludic bar".' : `${blocks[0].reason}.`}` : `${GATES[canonical].what} needs a pass for every part of the bar for great. Still open: ${blocks.map((b) => `${b.title} (${b.reason})`).join("; ")}. Open Ludic Studio (Judge) or run "ludic bar" for the next step.`} Only a person can decide to go on anyway, in Ludic Studio or with "ludic bar-override --reason TEXT".`;
};

function planOverride(projectDir, reason) {
  const state = loadState(projectDir);
  const stage = state.lifecycle.current_stage;
  const gate = Object.keys(GATES).find((g) => GATES[g].stage === stage);
  const blocks = gate ? barBlocks(projectDir, state, gate) : [];
  if (!blocks.length) throw new Error(`The bar for great does not stop anything in Stage ${stage}, so there is nothing to override.`);
  if (!filled(reason)) throw new Error("Going on against the bar needs a --reason. It stays visible in the status, the handoff and the release files.");
  return { gate, stage, blocks };
}

export function askAboutOverride(projectDir, reason) {
  const { gate, blocks } = planOverride(projectDir, reason);
  return [`Go on against the bar for great? This is for: ${GATES[gate].what}.`, ...blocks.map((b) => `- ${b.title}: ${b.reason}`), `Reason: ${reason.trim()}`, "The reason stays visible in the status, the handoff and the release files."].join("\n");
}

/** A person decides to go on although the bar says no. Covers exactly what is open now, at this gate. */
export function overrideBar(projectDir, { reason, confirmation } = {}) {
  return withProjectLock(projectDir, () => {
    const { gate, stage, blocks } = planOverride(projectDir, reason);
    const confirmed = requirePerson(confirmation);
    assertRecordsWritable(projectDir);
    return updateState(projectDir, (state) => {
      const record = {
        id: `OVR-${state.overrides.length + 1}`,
        date: new Date().toISOString(),
        stage,
        bypassed_criteria: blocks.map((b) => b.id),
        rationale: reason.trim(),
        authorized_by: confirmed.name,
        gate,
        bar_problems: blocks.map((b) => b.key),
        against: blocks.map((b) => `${b.title}: ${b.reason}`).join("; "),
        confirmed,
      };
      state.overrides.push(sign(record));
      addDecision(state, `Go on against the bar for great (Stage ${stage})`, record.against, record.rationale);
      return record;
    });
  });
}

// ---------------------------------------------------------------- What people read

const overrideLines = (state) =>
  state.overrides.filter((o) => o.gate).map((o) => (overrideProblem(o) ? `Override that does not count • ${o.id}, because ${overrideProblem(o)}.` : `Went on against the bar • ${o.id}, Stage ${o.stage}, ${o.date.slice(0, 10)}, decided by ${o.authorized_by}. Reason: ${o.rationale} (The bar said: ${o.against})`));

/** Short lines for the status, the handoff and the release files. Never fails, because those must always be readable. */
export function barLines(projectDir, state) {
  const stage = state.lifecycle.current_stage;
  const gate = gateAfter(stage);
  let bar;
  try {
    bar = readBar(projectDir);
  } catch (err) {
    return [`Bar for great • ${err.message}`, ...overrideLines(state)];
  }
  if (!bar && writtenVersion(state)) return [`Bar for great • ${noBarText(state)}.`, ...overrideLines(state)];
  if (!bar) {
    const need = gate === "loop" ? "Stage 5 stays closed until it is there (write it when graduating from Toy to Loop)." : `The project is past Stage 4 without one. You can go on with Stage ${stage}. ${GATES[gate].what} needs the bar and a pass for each part.`;
    return [`Bar for great • Not written yet. ${need} Open Ludic Studio (Judge) or run "ludic bar".`, ...overrideLines(state)];
  }
  const version = current(bar);
  const [first] = bar.versions;
  const parts = PART_NAMES.filter((p) => version.parts[p] || needsPart(state.project.workflow_scale, p));
  const states = parts.map((p) => ({ title: PARTS[p].title, ...(version.parts[p] ? partState(state, bar, p) : { text: "the bar has no numbers for it" }) }));
  const says = ["stop", "change"].find((v) => states.some((s) => s.verdict === v));
  return [
    `Bar for great • Version ${version.version} (${version.written_at.slice(0, 10)}), to hold up against ${version.against}.${first.stage > 4 ? ` It was first written in Stage ${first.stage}, after full loop building had begun.` : ""} "ludic bar" shows all of it.`,
    ...states.map((s) => `${s.title} • ${s.text}.`),
    ...(says ? [`The bar recommends • ${ADVICE[says]}.`] : []),
    ...overrideLines(state),
  ];
}

/** Everything about the bar, for people, Studio and other programs. Works out the running tests from the play data. */
export function describeBar(projectDir) {
  const state = loadState(projectDir);
  const stage = state.lifecycle.current_stage;
  const scale = state.project.workflow_scale;
  const gate = gateAfter(stage);
  const bar = readBar(projectDir);
  const tests = (bar?.tests ?? []).map((test) => {
    const result = test.result ?? evaluate(projectDir, state, bar, test);
    const { version, against, peak, parts } = versionOf(bar, test);
    return { ...test, judged_by: { version, against, peak, numbers: parts[test.part] }, result, summary: summarize(test.part, result) };
  });
  return {
    game: state.project.name,
    stage,
    scale,
    bar: bar ? current(bar) : null,
    ...(bar || !writtenVersion(state) ? {} : { missing: noBarText(state) }),
    versions: (bar?.versions ?? []).map(({ version, written_at, stage: at, reason }) => ({ version, written_at, stage: at, reason })),
    tests,
    next_gate: { gate, what: GATES[gate].what, blocked_by: barBlocks(projectDir, state, gate) },
    overrides: state.overrides.filter((o) => o.gate),
  };
}

/** The newest recorded test of each part, to tell whether the game has changed since. */
export function latestResults(projectDir) {
  try {
    const bar = readBar(projectDir);
    return bar ? PART_NAMES.map((p) => latestTest(bar, p)).filter((t) => t?.status === "recorded") : [];
  } catch {
    return [];
  }
}

const runningWork = (test) => {
  const { against, numbers } = test.judged_by;
  if (test.part === "comparison") {
    const open = test.players.filter((p) => !p.answer);
    if (!open.length) return ["All players have answered. A person records the result with: ludic bar-result comparison"];
    const [next] = open;
    return [
      "Players who still have to play. Each plays both games for " + numbers.minutes + " minutes:",
      ...open.map((p) => `  ${p.id}  ${p.order === "ours first" ? `your game first, then ${against}` : `${against} first, then your game`}`),
      `Choose people from your audience who do not know you. Do not say which game is yours. Afterwards ask: "Which of the two would you keep playing? Why?" and "Had you played ${against} before?" Then save the answer:`,
      `  ludic bar-player ${next.id} --keeps ours|theirs|neither --why "their words" --knew yes|no --knows-maker no --minutes ${numbers.minutes}`,
    ];
  }
  const { result } = test;
  const enough = result.players >= result.planned;
  if (enough) return [...(test.part === "moment" ? ["Read the answers above. To correct one: ludic bar-player <ID> --class match|miss|unclear"] : []), `A person records the result with: ludic bar-result ${test.part}`];
  return [
    test.part === "returns"
      ? `Let new players play a build for testers, and do not remind them. Each has ${numbers.days} days to come back. Read in their play data with: ludic playtest-ingest <file>`
      : "Let new players play a build for testers. At the end it asks what stood out. Do not mention the moment. Read in their play data with: ludic playtest-ingest <file>",
  ];
};

function describeVersion(version) {
  const { parts } = version;
  const rule = (part, { players, pass, stop }, extra) => [`${PARTS[part].title}: ${players} players${extra}. Pass: ${pass} or more ${HITS[part]}. Stop: ${stop ? `${stop} or fewer` : "nobody"}. In between: change.`];
  return [
    `Version ${version.version}, written on ${version.written_at.slice(0, 10)} in Stage ${version.stage}. Reason: ${version.reason}`,
    `For: ${version.audience}`,
    `Peak moment: ${version.peak}`,
    `Words for it: ${version.words.join(", ")}`,
    `Must hold up against: ${version.against}`,
    `Rewards for coming back: ${version.rewards}`,
    ...(parts.comparison ? rule("comparison", parts.comparison, `, ${parts.comparison.minutes} minutes with each game`) : []),
    ...(parts.returns ? rule("returns", parts.returns, `, ${parts.returns.days} days each`) : []),
    ...(parts.moment ? rule("moment", parts.moment, "") : []),
  ];
}

/** What the chosen numbers can show, said when they are chosen. */
export function explainNumbers({ parts }) {
  const { comparison } = parts;
  const tries = Math.max(1, Math.round(chanceOfAtLeast(comparison.pass, comparison.players) * 100));
  return [
    "What these numbers can show:",
    `- If players could not tell the two games apart, luck alone would still pass the comparison in about ${tries} of 100 tries.${tries > 5 ? ` With ${comparison.players} players it takes ${hitsNeeded(comparison.players)} to make luck unlikely.` : ""}`,
    ...PART_NAMES.filter((p) => parts[p]).map((p) => `- ${PARTS[p].title}: exactly ${parts[p].pass} of ${parts[p].players} would mean that ${span(shareRange(parts[p].pass, parts[p].players))} of all such players might do the same.`),
    "More players make this more certain. The numbers of a test are fixed once it starts.",
  ];
}

export function renderBar(view) {
  const { bar, tests, next_gate: gate, overrides } = view;
  if (!bar) {
    return [
      view.missing ? `${view.game} has no bar for great: ${view.missing}.` : `${view.game} has no bar for great yet.`,
      gate.gate === "loop" ? "Stage 5 stays closed until there is one." : `The project is in Stage ${view.stage} without one. You can go on there. ${gate.what} needs the bar and a pass for each part.`,
      ...(gate.blocked_by.length ? [] : ["A person decided to go on without it for now."]),
      "",
      "The bar says, before you build, what players must do for this game to count as great. Agree on it with the game's owner. Change this example and run it:",
      `  ${exampleCommand(view.scale).replaceAll("\n", "\n  ")}`,
      "",
      '"pass" is the number of players that is enough. With "stop" or fewer, the idea does not work. In between, change the game and test again.',
    ].join("\n") + "\n";
  }
  const lines = [`Bar for great of ${view.game}`, "", ...describeVersion(bar)];
  if (view.versions.length > 1) lines.push("", "Earlier versions:", ...view.versions.slice(0, -1).map((v) => `- Version ${v.version}, ${v.written_at.slice(0, 10)}: ${v.reason}`));
  if (tests.length) lines.push("", "Tests:");
  for (const test of tests) {
    lines.push(`- ${test.id} ${PARTS[test.part].title}, started ${test.started_at.slice(0, 10)}, judged by version ${test.bar_version}. ${test.status === "running" ? "So far" : "Result"}: ${test.summary}.`);
    const repeat = test.same_game_as;
    if (repeat) lines.push(`  ${repeatLine(repeat)}`);
    if (test.changed_since) lines.push(`  ${changedLine(test.changed_since)}`);
    lines.push(...details(test.part, test.result, test.judged_by, test).map((l) => `  ${l.trimStart()}`), ...(test.result.notes ?? []).map((n) => `  ${n}`));
  }
  for (const line of overrideLines({ overrides })) lines.push("", line);

  return [...lines, ...nextSteps(view)].join("\n") + "\n";
}

/** What the next gate waits for, and what somebody can do about it now. */
function nextSteps({ tests, next_gate: gate }) {
  const lines = [];
  lines.push("", gate.blocked_by.length ? `${gate.what} waits for:` : `The bar does not stop this: ${gate.what}.`, ...gate.blocked_by.map((b) => `- ${b.title}: ${b.reason}`));
  const running = PART_NAMES.map((p) => tests.filter((t) => t.part === p).at(-1)).filter((t) => t?.status === "running");
  if (running.length) lines.push("", "Next:", ...running.flatMap(runningWork));
  const couldNotPass = ({ result, judged_by: { numbers } }) => result.verdict === "inconclusive" && result.hits + result.planned - result.players < numbers.pass;
  const missed = PART_NAMES.map((p) => tests.filter((t) => t.part === p).at(-1)).filter((t) => t?.status === "recorded" && (["change", "stop"].includes(t.result.verdict) || couldNotPass(t)));
  if (gate.blocked_by.length && missed.some((t) => t.result.verdict === "stop")) {
    lines.push("", "The bar recommends stopping: too few players chose this game, came back or remembered its moment. Talk about it with the owner. You can stop here, or go back to the idea with \"ludic revisit --stage N --reason TEXT\" and test the new game.");
  } else if (gate.blocked_by.length && missed.length) {
    lines.push("", "The bar recommends changing the game. Find out why players chose as they did, change that, then test again with \"ludic bar-test\".");
  } else if (gate.blocked_by.length && !running.length) {
    lines.push("", "Next: when players can play the game, start the tests with \"ludic bar-test\". That fixes the numbers for them.");
  }
  return lines;
}

/** After starting a test: only what to do now, because the bar itself did not change. */
export const renderNext = (view) => `${nextSteps(view).slice(1).join("\n")}\n`;
