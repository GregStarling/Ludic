/**
 * Counts what players did in a test of the bar for great and compares it with the numbers that the bar fixed beforehand.
 * Reads and writes no files. `numbers` are always those of the bar version that was in force when the test started.
 */

import { shareRange } from "./odds.mjs";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** A return on the next day of the player's calendar can come a few hours later, but not minutes later. */
const SHORTEST_RETURN = 6 * HOUR;

/** The bar's own rule. Fewer players than planned can never pass, change or stop anything. */
export function judge({ players, pass, stop }, hits, counted) {
  if (counted < players) return "inconclusive";
  if (hits >= pass) return "pass";
  return hits <= stop ? "stop" : "change";
}

const withRange = (hits, players) => ({ hits, players, range: shareRange(hits, players) });

export function countComparison(numbers, slots) {
  const answers = slots.filter((s) => s.answer).map((s) => ({ order: s.order, ...s.answer }));
  const keptOurs = (list) => list.filter((a) => a.keeps === "ours").length;
  const part = (list) => withRange(keptOurs(list), list.length);
  return {
    verdict: judge(numbers, keptOurs(answers), answers.length),
    planned: numbers.players,
    ...part(answers),
    keeps: Object.fromEntries(["ours", "theirs", "neither"].map((k) => [k, answers.filter((a) => a.keeps === k).length])),
    by_prior_knowledge: { knew_it: part(answers.filter((a) => a.knew_published)), did_not_know_it: part(answers.filter((a) => !a.knew_published)) },
    by_order: { ours_first: part(answers.filter((a) => a.order === "ours first")), theirs_first: part(answers.filter((a) => a.order === "theirs first")) },
  };
}

const visitOf = (session) => session.events.find((e) => e?.type === "visit" && Number.isInteger(e.visit)) ?? null;

function byPlayer(sessions) {
  const players = new Map();
  for (const session of [...sessions].sort((a, b) => a.at - b.at)) players.set(session.player, [...(players.get(session.player) ?? []), session]);
  return [...players].map(([player, list]) => ({ player, sessions: list }));
}

/**
 * When a player first played, as far as the play data tells. Null when it was before the data begins.
 * Ludic does not know the player's time zone, so it counts time and not dates. The game counts the days.
 */
function firstPlay(sessions) {
  const [first] = sessions;
  const { visit, days_since_last: gap } = visitOf(first);
  if (visit === 1) return first.at;
  return visit === 2 && gap >= 1 ? first.at - gap * DAY : null;
}

/** A return has to fit the days that the game counted since the visit before. */
const fits = (gap, since) => since >= Math.max(SHORTEST_RETURN, (gap - 1) * DAY - HOUR);

/** Each player has the planned days from their first play, counted as (days + 1) × 24 hours, so a return on the evening of the last day counts. */
function describeReturn({ player, sessions }, days, now) {
  const first = firstPlay(sessions);
  const end = first + (days + 1) * DAY;
  // The game counts days since the last day it saw the player, so a second session on the same day repeats the same gap.
  const dayBefore = (s, i) => sessions.slice(0, i).findLast((e) => visitOf(e).visit < visitOf(s).visit)?.at ?? first;
  const returns = sessions.map((s, i) => ({ ...visitOf(s), at: s.at, since: s.at - dayBefore(s, i) })).filter((v) => v.visit >= 2 && v.days_since_last >= 1 && v.at < end);
  const later = returns.filter((v) => fits(v.days_since_last, v.since));
  const unfit = returns.length - later.length;
  // A reminder before the first return on their own means that the player was reminded, also when that visit came too soon to count.
  const decided = later.find((v) => v.prompted === "own" || v.prompted === "reminded");
  const reminder = returns.find((v) => v.prompted === "reminded");
  if (reminder && !(decided?.at < reminder.at)) return { player, first, outcome: "reminded", final: true, unfit };
  if (decided) return { player, first, outcome: decided.prompted, final: true, unfit };
  return { player, first, outcome: later.length ? "not_answered" : "did_not_return", final: now >= end, unfit };
}

/**
 * Who came back on a later day because they wanted to. Each player gets the same number of days for it.
 * The first players count, as many as planned; adding more until it fits is not possible.
 */
export function countReturns(numbers, sessions, { startedAt, now }) {
  const all = byPlayer(sessions);
  const known = all.filter((p) => p.sessions.every(visitOf));
  const inTest = known.filter((p) => p.sessions[0].at >= startedAt && firstPlay(p.sessions) !== null && firstPlay(p.sessions) >= startedAt);
  const described = inTest.map((p) => describeReturn(p, numbers.days, now)).sort((a, b) => a.first - b.first);
  const counted = described.slice(0, numbers.players);
  const done = counted.filter((p) => p.final);
  const own = done.filter((p) => p.outcome === "own").length;
  return {
    verdict: judge(numbers, own, done.length),
    planned: numbers.players,
    ...withRange(own, done.length),
    still_has_time: counted.length - done.length,
    outcomes: Object.fromEntries(["own", "reminded", "not_answered", "did_not_return"].map((o) => [o, done.filter((p) => p.outcome === o).length])),
    each: counted.map(({ player, outcome, final }) => ({ player, outcome: final ? outcome : "still_has_time" })),
    left_out: {
      played_before_the_test: known.length - inTest.length,
      no_visit_data: all.length - known.length,
      after_the_planned_number: described.length - counted.length,
      time_does_not_fit: counted.reduce((sum, p) => sum + p.unfit, 0),
    },
  };
}

const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;
/**
 * An answer with one of these may be a complaint about the moment or a question, so a person has to read it.
 * "n't" needs its apostrophe, or "moment" and "went" would count. Forms without one are listed.
 */
const DOUBT = /\b(not|no|never|nothing|none|hardly|without|why|cannot|\w+n['’]t|(?:did|do|does|was|were|is|are|could|would|should|ca|wo|have|has|had|ai|must|need)nt|boring|bored|hate[ds]?|annoy\w*|confus\w*|frustrat\w*)\b/i;

const plain = (text) => String(text).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
const tokens = (text) => plain(text).match(/[\p{L}\p{N}]+/gu) ?? [];

/** Cuts common English endings, so "lifted" matches "lift". Other languages need their forms listed in the bar. */
function stem(word) {
  const cut = word.replace(/(ing|ed|es|s|e)$/, "");
  return cut.length >= 3 ? cut.replace(/([^aeiou])\1$/, "$1") : word;
}

const FILLER = new Set("a an the and or of to in on at it is was i my me you your we they he she this that with for from over when".split(" "));

/** The words that count, each with the form that answers are compared with. A phrase counts as its separate words. */
export function barWords(words) {
  const list = words.flatMap((w) => (UNSPACED.test(w) ? [{ word: w, form: plain(w) }] : tokens(w).filter((t) => !FILLER.has(t)).map((t) => ({ word: t, form: stem(t) }))));
  return list.filter((w, i) => list.findIndex((other) => other.form === w.form) === i);
}

/**
 * Compares what stood out for a player with the words for the peak moment: two different words are a match, none is a
 * miss, and everything in between is unclear. It compares words and does not understand them.
 */
export function classifyAnswer(text, words) {
  const said = new Set(tokens(text ?? "").map(stem));
  const found = barWords(words).filter((w) => said.has(w.form) || (UNSPACED.test(w.form) && plain(text ?? "").includes(w.form))).map((w) => w.word);
  if (!String(text ?? "").trim()) return { class: "unclear", found };
  if (!found.length) return { class: "miss", found };
  return { class: found.length >= 2 && !DOUBT.test(text) ? "match" : "unclear", found };
}

const surveyOf = (session) => session.events.find((e) => e?.type === "exit_survey" && "stood_out" in e) ?? null;

/** What stood out for each player the first time they were asked. `corrections` are a person's, by player. */
export function countMoments(numbers, words, sessions, { startedAt, corrections = [] }) {
  const asked = byPlayer(sessions.filter(surveyOf));
  const inTest = asked.filter((p) => p.sessions[0].at >= startedAt);
  const all = inTest.map(({ player, sessions: [first] }) => {
    const text = surveyOf(first).stood_out ?? "";
    const { class: byWords, found } = classifyAnswer(text, words);
    const correction = corrections.filter((c) => c.player === player).at(-1);
    return { player, text: String(text), class: correction?.class ?? byWords, by_words: byWords, words_found: found, ...(correction ? { corrected_by: correction.confirmed.name } : {}) };
  });
  const answers = all.slice(0, numbers.players);
  const count = (name) => answers.filter((a) => a.class === name).length;
  return {
    verdict: judge(numbers, count("match"), answers.length),
    planned: numbers.players,
    ...withRange(count("match"), answers.length),
    classes: { match: count("match"), miss: count("miss"), unclear: count("unclear") },
    corrected: answers.filter((a) => a.corrected_by).length,
    each: answers,
    left_out: { answered_before_the_test: asked.length - inTest.length, after_the_planned_number: all.length - answers.length },
  };
}
