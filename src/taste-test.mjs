/** Whether an agent can predict what the person would pick. The bar is fixed first, and every guess is locked before the pick. */

import crypto from "node:crypto";
import { hitsNeeded } from "./odds.mjs";
import { requirePerson } from "./person.mjs";
import { activeEntries, checkAbout, filled, newId, updateTaste } from "./taste-file.mjs";

const LUCK = 0.05;
export const OLD_AFTER_DAYS = 90;
/** Fewer pairs about a topic say nothing about that topic. */
const PAIRS_PER_TOPIC = 3;
const DAY_MS = 86_400_000;
export const RUNS = ["with", "without"];

const daysBetween = (from, to) => (Date.parse(to) - Date.parse(from)) / DAY_MS;
const dayOf = (at) => at.slice(0, 10);
const isOpen = (test) => !test.finished_at && !test.given_up_at;
const openTest = (data) => data.tests.find(isOpen);
const cleanName = (name) => name.replace(/\s+/g, " ").trim();
const hitsOf = (test, run) => test.pairs.filter((p) => p.pick && p.guesses[run]?.choice === p.pick.choice).length;
const runsOf = (test) => (test.compare ? RUNS : ["with"]);

function needOpenTest(data) {
  const test = openTest(data);
  if (!test) throw new Error('There is no open test. Start one with "ludic taste-test --pairs 12".');
  return test;
}

/** Fixes the number of pairs and the bar. Tests that failed shortly before make the bar higher, so that repeating is no way through. */
export function startTest({ pairs, agent, compare = false, now = new Date().toISOString() }) {
  if (!Number.isInteger(pairs) || pairs < 1 || pairs > 200) throw new Error("Say how many pairs the test has, for example --pairs 12.");
  if (!filled(agent)) throw new Error("Say which agent takes the test, with its model: --agent NAME. A result counts only for that one.");
  return updateTaste((data) => {
    const open = openTest(data);
    if (open) throw new Error(`Test ${open.id} is still open with ${open.pairs.filter((p) => p.pick).length} of ${open.pairs_planned} pairs picked. Finish it, or give it up with "ludic taste-test --give-up", which counts as not passed.`);
    const missed = data.tests.filter((t) => !t.passed && daysBetween(t.finished_at ?? t.given_up_at, now) <= OLD_AFTER_DAYS).length;
    const luck = LUCK / 2 ** missed;
    const needed = hitsNeeded(pairs, { alpha: luck });
    if (needed === null) {
      let enough = pairs;
      while (hitsNeeded(enough, { alpha: luck }) === null) enough += 1;
      throw new Error(`${pairs} pairs are too few: even if every guess is right, that could be luck. ${missed ? `After ${missed} test${missed > 1 ? "s" : ""} that did not pass, use` : "Use"} at least ${enough}, and better 12 or more.`);
    }
    const test = { id: newId("TT"), started_at: now, agent: cleanName(agent), pairs_planned: pairs, hits_needed: needed, luck_allowed: luck, compare: Boolean(compare), pairs: [], dropped: [], finished_at: null, given_up_at: null, passed: false };
    data.tests.push(test);
    return test;
  });
}

export function giveUpTest({ now = new Date().toISOString() } = {}) {
  return updateTaste((data) => {
    const test = needOpenTest(data);
    test.given_up_at = now;
    return test;
  });
}

const plain = (text) => String(text ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const keyOfValues = (values) => JSON.stringify(Object.entries(values).sort(([a], [b]) => (a < b ? -1 : 1)));
const samePair = (a, b, key) => a.length === 2 && b.length === 2 && a.every((x) => key(x)) && b.every((x) => key(x)) && a.map(key).sort().join("\n") === b.map(key).sort().join("\n");
const isSamePair = (a, b) => samePair(a, b, (o) => plain(o.text)) || samePair(a, b, (o) => o.values && keyOfValues(o.values));

/** An entry that already says how the person chose between these two. `confirmedOnly` leaves out what only waits. */
function knownChoice(data, { project, options }, { confirmedOnly = false } = {}) {
  const entries = confirmedOnly ? data.entries.filter((e) => e.confirmed?.at) : [...data.entries, ...data.waiting];
  return entries.find((e) => {
    if (e.offered && e.chosen && isSamePair([{ text: e.offered }, { text: e.chosen }], options)) return true;
    const values = Object.entries(e.from?.values ?? {});
    const [x, y] = options.map((o) => o.values);
    if (!values.length || !x || !y) {
      const names = [e.offered, e.chosen].sort();
      return e.kind === "vote" && e.from.project === project && options.map((o) => `variant ${o.variant}`).sort().every((name, i) => name === names[i]);
    }
    const differs = Object.keys({ ...x, ...y }).filter((k) => x[k] !== y[k]);
    const matches = (one, other) => values.every(([k, v]) => one[k] === v.chosen && other[k] === v.other);
    return differs.length === values.length && (matches(x, y) || matches(y, x));
  });
}

/** `a` and `b` are { text, variant, values }. Which of them is called 1 is decided by lot. */
export function addPair({ a, b, about, project = null, now = new Date().toISOString() }) {
  checkAbout(about);
  for (const option of [a, b]) if (!filled(option?.text)) throw new Error("Describe both versions so that the person can tell them apart: --a TEXT --b TEXT.");
  if (plain(a.text) === plain(b.text)) throw new Error("Both versions have the same description. Say what differs.");
  if (a.values && b.values && keyOfValues(a.values) === keyOfValues(b.values)) throw new Error("Both versions have the same values, so there is nothing to choose between.");
  return updateTaste((data) => {
    const test = needOpenTest(data);
    if (test.pairs.length >= test.pairs_planned) throw new Error(`Test ${test.id} was fixed at ${test.pairs_planned} pairs and has them all. The number cannot change now.`);
    const options = (crypto.randomInt(2) ? [a, b] : [b, a]).map(({ text, variant = null, values = null }) => ({ text: text.trim(), variant, values }));
    const earlier = data.tests.flatMap((t) => t.pairs).find((p) => isSamePair(p.options, options));
    if (earlier) throw new Error(`This pair was used before (${earlier.id}). A guess about it would prove nothing. Use a new one.`);
    const known = knownChoice(data, { project, options });
    if (known) throw new Error(`The taste file already says how the person chose here (${known.id}). Use a pair that nobody has chosen between yet.`);
    const pair = { id: newId("TP"), added_at: now, about, project, options, guesses: {}, pick: null };
    test.pairs.push(pair);
    // A replacement does not move this time, or it would void the votes cast since.
    if (test.pairs.length === test.pairs_planned) test.complete_at ??= firstFull(test) ?? now;
    return { test, pair };
  });
}

function findPair(data, id) {
  for (const test of data.tests) {
    const pair = test.pairs.find((p) => p.id === id);
    if (pair) return { test, pair };
    const out = test.dropped?.find((p) => p.id === id);
    if (out) throw new Error(`${id} was taken out of test ${test.id}, because ${out.reason}. Add another pair in its place.`);
  }
  throw new Error(`There is no pair "${id ?? ""}". "ludic taste-test" lists them.`);
}

const checkChoice = (choice) => {
  if (![1, 2].includes(choice)) throw new Error("Choose version 1 or 2.");
};

export function lockGuess(id, { choice, run = "with", agent = null, now = new Date().toISOString() }) {
  checkChoice(choice);
  if (!RUNS.includes(run)) throw new Error("--run is \"with\" for an agent that has read the taste file, and \"without\" for one that has not.");
  return updateTaste((data) => {
    const { test, pair } = findPair(data, id);
    if (pair.pick) throw new Error(`The person has already picked in ${id}. A guess after the pick does not count.`);
    if (!isOpen(test)) throw new Error(`Test ${test.id} is closed.`);
    if (run === "without" && !test.compare) throw new Error("This test was started without --compare, so it has no run without the taste file.");
    if (pair.guesses[run]) throw new Error(`The guess for ${id} (${run} the taste file) is locked and cannot change.`);
    if (run === "with") {
      if (filled(agent) && cleanName(agent).toLowerCase() !== test.agent.toLowerCase()) throw new Error(`Test ${test.id} is for ${test.agent}. Another agent takes its own test.`);
      agent = test.agent;
    }
    // The other agent does not read the taste file, so nothing in there can help it.
    const known = run === "with" && knownChoice(data, pair);
    if (known) throw new Error(`The taste file says by now how the person chose in ${id} (${known.id}), so a guess would prove nothing. ${dropAdvice(data, known, id)}`);
    pair.guesses[run] = { choice, agent, at: now };
    return { test, pair };
  });
}

/** How to take out a pair that an entry answers. An entry that only waits has to be confirmed first. */
const dropAdvice = (data, entry, id) =>
  `${data.waiting.includes(entry) ? `${entry.id} waits for the person. Ask them to run "ludic taste-confirm ${entry.id}" in their own terminal, then take` : "Take"} the pair out with "ludic taste-pair --drop ${id}" and add another one.`;

/** Moves a pair out of the test and keeps it on record. Its place is free for another pair. */
function takeOut(test, pair, reason, entry, now) {
  test.pairs = test.pairs.filter((p) => p !== pair);
  (test.dropped ??= []).push({ ...pair, dropped_at: now, reason, entry });
}

/** Takes out a pair whose answer the person confirmed before the guess. No other pair can go, or the hard ones would. */
export function dropPair(id, { now = new Date().toISOString() } = {}) {
  return updateTaste((data) => {
    const { test, pair } = findPair(data, id);
    const open = isOpen(test) && !pair.pick && !pair.guesses.with;
    const known = open && knownChoice(data, pair, { confirmedOnly: true });
    const waiting = open && !known && knownChoice(data, pair);
    if (waiting) throw new Error(`${id} stays in the test for now. ${dropAdvice(data, waiting, id)}`);
    if (!known) throw new Error(`${id} stays in the test. Only a pair that the person's confirmed taste answered before the guess can be taken out.`);
    takeOut(test, pair, `the taste file answered it before the guess (${known.id})`, known.id, now);
    return { test, pair };
  });
}

/** Why a pick cannot be taken yet, or null. */
function notReady(test, pair) {
  if (pair.pick) return `The pick for ${pair.id} is already saved and cannot change.`;
  if (!isOpen(test)) return `Test ${test.id} is closed.`;
  // Pairs added after the first picks could be chosen to fit what the person picked.
  if (test.pairs.length < test.pairs_planned) return `Add all ${test.pairs_planned} pairs before the person picks. Test ${test.id} has ${test.pairs.length}.`;
  const missing = runsOf(test).filter((run) => !pair.guesses[run]);
  return missing.length ? `The guess ${missing.map((run) => `${run} the taste file`).join(" and ")} must be locked before the person picks (${pair.id}).` : null;
}

function savePick(test, pair, pick) {
  pair.pick = pick;
  if (test.pairs.length < test.pairs_planned || !test.pairs.every((p) => p.pick)) return;
  test.finished_at = pick.saved_at;
  test.passed = hitsOf(test, "with") >= test.hits_needed && !noGain(test);
}

/** The run without the taste file did as well, so the choices needed no taste. */
const noGain = (test) => test.compare && hitsOf(test, "without") >= hitsOf(test, "with");

/** What the person is asked. It says nothing about the guess. */
export function pickQuestion(data, id, choice) {
  checkChoice(choice);
  const { test, pair } = findPair(data, id);
  const problem = notReady(test, pair);
  if (problem) throw new Error(problem);
  return `Which do you prefer?\n  1: ${pair.options[0].text}\n  2: ${pair.options[1].text}\nThis saves that you prefer ${choice}: ${pair.options[choice - 1].text}`;
}

export function pickByPerson(id, choice, confirmation, { now = new Date().toISOString() } = {}) {
  const { at, via } = requirePerson(confirmation);
  checkChoice(choice);
  return updateTaste((data) => {
    const { test, pair } = findPair(data, id);
    const problem = notReady(test, pair);
    if (problem) throw new Error(problem);
    savePick(test, pair, { choice, via, at, saved_at: now });
    return { test, pair };
  });
}

/** When a test that is older than complete_at first had all its pairs, counting the pairs that were taken out later. */
function firstFull(test) {
  const steps = [...test.pairs, ...(test.dropped ?? [])].flatMap((p) => [[p.added_at, 1], ...(p.dropped_at ? [[p.dropped_at, -1]] : [])]);
  let count = 0;
  return steps.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).find(([, step]) => (count += step) >= test.pairs_planned)?.[0];
}

/** Uses a blind vote for an open pair about the same two variants. Returns what happened, or null when no pair fits. */
export function pickByVote(data, vote, now) {
  const test = openTest(data);
  const pair = test?.pairs.find((p) => !p.pick && p.project === vote.project && p.options.every((o) => o.variant) && samePair(p.options, vote.options, (o) => o.variant));
  if (!pair) return null;
  const chosen = pair.options.findIndex((o) => o.variant === vote.chosen);
  for (const option of pair.options) {
    const played = vote.options.find((o) => o.variant === option.variant).values;
    if (option.values && played && keyOfValues(option.values) !== keyOfValues(played)) return { pair: pair.id, used: false, reason: `variant ${option.variant} had other values in that game than in the pair` };
  }
  // The answer was in the play data before the guess, or before all pairs were fixed, so a guess about it proves nothing.
  const early = Object.values(pair.guesses).some((g) => g.at >= vote.at)
    ? "before the guess was locked"
    : !(vote.at >= pair.added_at) ? "before the pair was added" : !(vote.at >= [test.complete_at, firstFull(test)].filter(Boolean).sort()[0]) ? "before the test had all its pairs" : null;
  if (!pair.pick && isOpen(test) && early) {
    takeOut(test, pair, `the person voted ${early}`, null, now);
    return { pair: pair.id, used: false, reason: `this vote was cast ${early}, so the pair is out of the test. Add another one in its place.` };
  }
  const problem = notReady(test, pair);
  if (problem) return { pair: pair.id, used: false, reason: problem };
  savePick(test, pair, { choice: chosen + 1, via: "blind vote", at: vote.at, saved_at: now });
  return { pair: pair.id, used: true };
}

/** Topics with enough pairs, split by whether the guesses about them reached the test's share of hits. */
function topicsOf(test) {
  const count = new Map();
  for (const p of test.pairs) {
    const seen = count.get(p.about) ?? { pairs: 0, hits: 0 };
    count.set(p.about, { pairs: seen.pairs + 1, hits: seen.hits + (p.guesses.with?.choice === p.pick?.choice ? 1 : 0) });
  }
  const tried = [...count].filter(([, n]) => n.pairs >= PAIRS_PER_TOPIC);
  const enough = ([, n]) => n.hits >= Math.ceil((n.pairs * test.hits_needed) / test.pairs_planned);
  return { topics: tried.filter(enough).map(([about]) => about), short: tried.filter((t) => !enough(t)).map(([about, n]) => `${about}: ${n.hits} of ${n.pairs} right there`) };
}

/** Whether the agent may decide small taste questions, in one line. Anything but a passed, recent test means ask. */
export function tasteDecision(data, now = new Date().toISOString()) {
  const ask = (reason) => ({ may_decide: false, topics: [], reason, line: `Taste questions: ASK the person, also about small ones. ${reason}` });
  const test = data.tests.at(-1);
  if (!test) return ask("No agent has taken the prediction test yet.");
  if (test.given_up_at) return ask(`The newest test (${test.id}) was given up.`);
  const out = test.dropped?.length ?? 0;
  const score = `${hitsOf(test, "with")} of ${test.pairs_planned} right, ${test.hits_needed} needed${out ? `, ${out} pair${out > 1 ? "s" : ""} taken out and replaced` : ""}`;
  if (!test.finished_at) return ask(`The newest test (${test.id}) is not finished: ${test.pairs.filter((p) => p.pick).length} of ${test.pairs_planned} pairs picked.`);
  if (hitsOf(test, "with") >= test.hits_needed && noGain(test)) return ask(`The newest test (${test.id}, ${dayOf(test.finished_at)}) had ${score}, but the agent without the taste file had ${hitsOf(test, "without")} right, as many or more. Choices that need no taste file prove nothing about taste.`);
  if (!test.passed) return ask(`The newest test (${test.id}, ${dayOf(test.finished_at)}) failed: ${score}.`);
  if (!(daysBetween(test.finished_at, now) <= OLD_AFTER_DAYS)) return ask(`The newest test (${test.id}, ${dayOf(test.finished_at)}) is older than ${OLD_AFTER_DAYS} days, and taste changes.`);
  const changed = data.changes.find((c) => c.at > test.started_at && !(c.added_at > test.started_at));
  if (changed) return ask(`The newest test (${test.id}, ${dayOf(test.finished_at)}) is old, because ${changed.id} was ${changed.what} since.`);
  const { topics, short } = topicsOf(test);
  const shortNote = short.length ? ` Ask about ${short.join("; ")}.` : "";
  if (!topics.length) return ask(`The newest test (${test.id}) passed, but no topic had ${PAIRS_PER_TOPIC} pairs with enough right guesses.${shortNote}`);
  return { may_decide: true, topics, line: `Taste questions: ${test.agent} MAY DECIDE small ones about ${topics.join(", ")}, and tells the person afterwards. Every other agent, topic or larger question: ask.${shortNote} Test ${test.id}, ${dayOf(test.finished_at)}: ${score}.` };
}

const describeRun = (test, run) => ({ hits: hitsOf(test, run), pairs: test.pairs_planned, rate: Number((hitsOf(test, run) / test.pairs_planned).toFixed(2)) });

/** Every test so far. The hits of an open test stay hidden, because they would give away the picks. */
export function testHistory(data) {
  return data.tests.map((t) => ({
    id: t.id,
    agent: t.agent,
    started_at: t.started_at,
    finished_at: t.finished_at,
    result: t.given_up_at ? "given up" : !t.finished_at ? "open" : t.passed ? "passed" : noGain(t) ? "failed: the agent without the taste file did as well" : "failed",
    pairs: t.pairs_planned,
    hits_needed: t.hits_needed,
    taken_out: t.dropped?.length ?? 0,
    ...(t.finished_at ? { with_taste_file: describeRun(t, "with"), ...(t.compare ? { without_taste_file: describeRun(t, "without") } : {}) } : {}),
  }));
}

/** The open test as an agent may see it: no entries, no guesses and no picks. */
export function describeOpenTest(data) {
  const test = openTest(data);
  if (!test) return null;
  return {
    id: test.id,
    agent: test.agent,
    pairs_planned: test.pairs_planned,
    hits_needed: test.hits_needed,
    compare: test.compare,
    taken_out: test.dropped?.length ?? 0,
    pairs: test.pairs.map((p) => ({
      id: p.id,
      about: p.about,
      1: p.options[0].text,
      2: p.options[1].text,
      ...(p.options.every((o) => o.values) ? { values: p.options.map((o) => o.values) } : {}),
      guesses_locked: Object.keys(p.guesses),
      picked: Boolean(p.pick),
    })),
    entries_in_taste_file: activeEntries(data).length,
  };
}
