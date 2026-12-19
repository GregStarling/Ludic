/**
 * Ludic Behavioral Playtest Telemetry Analyzer & Ingestor.
 * Parses human or bot playtest bundles into quantitative game-feel & onboarding signals.
 * Only play that a person confirmed counts as human. Bot and unconfirmed play never satisfies human_only gates.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describePlayedBuilds, valuesPlayed } from "./build-info.mjs";
import { shareRange, winnerOf } from "./odds.mjs";
import { summarizeSpeed } from "./play-speed.mjs";
import { FREE_TEXT_NOTE, withTesterIds } from "./privacy.mjs";
import { keepOutOfGit, notKeptByGit } from "./private-folders.mjs";
import { addPlaytest, assertRecordsWritable, getLudicDir, getStatePath, loadState, stateFiles } from "./state.mjs";
import { undoOnFailure, withProjectLock, writeFileAtomic, writeJsonAtomic } from "./store.mjs";

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return Number(((sorted[mid - 1] + sorted[mid]) / 2).toFixed(1));
}

function quantizeCoord(val, grid = 50) {
  if (typeof val !== "number" || Number.isNaN(val)) return null;
  return Math.round(val / grid) * grid;
}

export const PLAY_SOURCES = ["human", "unverified", "bot"];
const filled = (value) => typeof value === "string" && value.trim() !== "";

const isTime = (value) => typeof value === "string" && /^\d{4}-\d\d-\d\dT/.test(value) && !Number.isNaN(Date.parse(value));

/** True when the tester has an ID and confirmed in the game, at a time it recorded, that a person was playing. */
export const isConfirmed = (session) => filled(session?.tester) && isTime(session?.tester_confirmed_at);

/** Who really played. A bundle that only claims to be human is unverified. */
function playSource(bundle) {
  if (bundle.source !== "human") return bundle.source;
  return bundle.sessions.length && bundle.sessions.every(isConfirmed) ? "human" : "unverified";
}

const NOT_HUMAN = {
  bot: "Played by a bot, so this was archived for engineering analysis only and cannot satisfy human_only playtest gates.",
  unverified:
    "Nobody confirmed that a person played, so this was archived but does not count as a human playtest. " +
    "The tester must confirm in the game's Ludic prompt that a person is playing before the play data is saved.",
};

export function validatePlaytestBundle(bundle) {
  const errors = [];
  if (!bundle || typeof bundle !== "object" || Array.isArray(bundle)) {
    return { valid: false, errors: ["Playtest bundle must be a JSON object."] };
  }
  if (!bundle.schema_version) errors.push('Missing "schema_version".');
  if (!PLAY_SOURCES.includes(bundle.source)) {
    errors.push(`Invalid "source" (${bundle.source}); expected ${PLAY_SOURCES.map((s) => `"${s}"`).join(", ")}.`);
  }
  if (!bundle.game || typeof bundle.game !== "string") {
    errors.push('Missing string "game".');
  }
  if (!Array.isArray(bundle.sessions)) {
    errors.push('"sessions" must be an array.');
  } else {
    bundle.sessions.forEach((ses, idx) => {
      if (!ses || typeof ses !== "object") {
        errors.push(`Session at index ${idx} must be an object.`);
        return;
      }
      if (!ses.session_id) errors.push(`Session ${idx} missing "session_id".`);
      if (!ses.tester) errors.push(`Session ${idx} missing "tester".`);
      if (!Array.isArray(ses.events)) errors.push(`Session ${idx} missing "events" array.`);
    });
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Why an attempt started. Older games did not say, and that is never read as the player's choice.
 * "switch" is a new version from the start line, after Studio switched the slot of a blind flight (LUDIC-M06).
 */
const REASONS = ["first", "player", "auto", "program", "switch"];
const reasonOf = (evt) => (REASONS.includes(evt.reason) ? evt.reason : "unknown");

/** The attempts of one session, in order. An attempt is played when the player acted in it at least once. */
function readAttempts(events) {
  const attempts = [];
  let sessionStartMs = null;
  const looseFirstActions = [];
  for (const evt of events) {
    const t = typeof evt.t_ms === "number" ? evt.t_ms : 0;
    const current = attempts.at(-1);
    if (evt.type === "session_start" && sessionStartMs === null) sessionStartMs = t;
    else if (evt.type === "attempt_start") {
      attempts.push({ reason: reasonOf(evt), start: t, ready: t, acted: null, outcome: null, end: null });
    } else if (evt.type === "tester_prompt_closed" && current) {
      // Time spent answering the Ludic prompt is not time spent playing.
      if (current.acted === null) current.ready = t;
      if (current.outcome) current.end = t;
    } else if (evt.type === "first_action") {
      if (!current) looseFirstActions.push(Math.max(0, t - (sessionStartMs ?? 0)));
      else if (current.acted === null) current.acted = t;
    } else if ((evt.type === "attempt_fail" || evt.type === "attempt_win") && current && !current.outcome) {
      current.outcome = evt.type === "attempt_win" ? "win" : "fail";
      current.end = t;
    }
  }
  return { attempts, looseFirstActions };
}

/**
 * Did the player choose to play again? "yes" needs a played attempt that the player started.
 * A restart that the game made itself is "no"; a restart without a reason is "unknown".
 */
function replayAnswer(attempts) {
  const again = attempts.slice(1).filter((a) => a.acted !== null && a.reason !== "switch");
  if (again.some((a) => a.reason === "player")) return "yes";
  return again.some((a) => a.reason === "unknown") ? "unknown" : "no";
}

/** The values both variants of a pair last had before the vote, as a short key. Null when the game did not record them. */
function tuningKey(session, pair, t) {
  const values = pair.map((variant) => valuesPlayed(session, variant, t));
  if (values.includes(null)) return null;
  const sorted = values.map((v) => Object.keys(v).sort().map((key) => [key, v[key]]));
  return crypto.createHash("sha256").update(JSON.stringify(sorted)).digest("hex").slice(0, 16);
}

/** Every blind vote of a bundle, in order, with what is needed to count it together with votes of other playtests. */
function readVotes(bundle) {
  const votes = [];
  bundle.sessions.forEach((session) => {
    const startedAt = Date.parse(session.started_at ?? "");
    for (const evt of session.events || []) {
      if (evt?.type !== "blind_ab_vote" || !evt.chosen_variant) continue;
      const [one, two] = [evt.slot1_variant, evt.slot2_variant].map((v) => (v === undefined || v === null ? null : String(v)));
      const pair = one && two && one !== two ? [one, two].sort() : null;
      votes.push({
        tester: session.tester,
        pair,
        chosen: String(evt.chosen_variant),
        first: pair ? one : null,
        random: evt.order_source === "crypto",
        at: Number.isNaN(startedAt) ? null : startedAt + (Number(evt.t_ms) || 0),
        tuning: pair ? tuningKey(session, pair, Number(evt.t_ms) || 0) : null,
      });
    }
  });
  return votes;
}

/** The fewest further votes that could show a winner: all of them for the variant that leads now. */
function votesStillNeeded(a, b) {
  const [high, low] = a >= b ? [a, b] : [b, a];
  for (let more = 0; more <= 10000; more += 1) if (winnerOf(high + more, low)) return more;
  return null;
}

function summarizePair([a, b], votes, { human, otherValues }) {
  const count = (list, variant) => list.filter((v) => v.chosen === variant).length;
  const random = votes.filter((v) => v.random);
  const [ca, cb] = [count(random, a), count(random, b)];
  const side = human ? winnerOf(ca, cb) : null;
  const winner = side === "a" ? a : side === "b" ? b : null;
  const leader = ca === cb ? null : ca > cb ? a : b;
  const notes = [
    random.length < votes.length ? `${votes.length - random.length} vote(s) came from a test without a random order, so they are shown but cannot name a winner.` : null,
    otherValues ? `${otherValues} vote(s) were left out, because they were not made with the same values of ${a} and ${b} as the latest vote.` : null,
    human ? null : "Nobody confirmed that a person played, so these votes cannot name a winner.",
  ].filter(Boolean);
  return {
    variants: [a, b],
    votes: votes.length,
    counts: { [a]: count(votes, a), [b]: count(votes, b) },
    random_order_votes: random.length,
    shown_first: { [a]: votes.filter((v) => v.first === a).length, [b]: votes.filter((v) => v.first === b).length },
    winner,
    leader,
    share_range: leader ? shareRange(Math.max(ca, cb), random.length) : null,
    more_votes_needed: !human ? null : winner ? 0 : votesStillNeeded(ca, cb),
    left_out_other_values: otherValues,
    ...(notes.length ? { note: notes.join(" ") } : {}),
  };
}

const later = (a, b) => (a.at !== null && b.at !== null ? a.at >= b.at : a.order >= b.order);

/**
 * Counts blind votes. For each pair only the votes made with the values of its latest vote count, and of those one per
 * tester: the latest. Votes of play that no person confirmed are shown but cannot name a winner.
 */
export function tallyVotes(list, { human = true } = {}) {
  const groups = new Map();
  list.forEach((vote, order) => {
    const key = vote.pair ? vote.pair.join("\u0000") : "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ ...vote, order });
  });
  const counted = [];
  const pairs = [];
  let replaced = 0;
  for (const [key, group] of groups) {
    const current = group.reduce((a, b) => (later(b, a) ? b : a)).tuning ?? null;
    const same = key ? group.filter((v) => (v.tuning ?? null) === current) : group;
    const latest = new Map();
    for (const vote of same) if (!latest.has(vote.tester) || later(vote, latest.get(vote.tester))) latest.set(vote.tester, vote);
    const kept = [...latest.values()].sort((a, b) => a.order - b.order);
    replaced += same.length - kept.length;
    counted.push(...kept);
    if (key) pairs.push(summarizePair(group[0].pair, kept, { human, otherValues: group.length - same.length }));
  }
  const unpaired = counted.filter((v) => !v.pair);
  const counts = {};
  for (const vote of counted) counts[vote.chosen] = (counts[vote.chosen] || 0) + 1;
  const only = pairs.length === 1 && !unpaired.length ? pairs[0] : null;
  const notes = [];
  if (replaced) notes.push(`${replaced} earlier vote(s) were replaced by the same tester's later vote on the same pair.`);
  if (unpaired.length) notes.push(`${unpaired.length} vote(s) do not say which two variants were shown, or in which order, so they cannot name a winner.`);
  return {
    total_votes: counted.length,
    counts,
    pairs,
    winner: only?.winner ?? null,
    win_pct: only?.winner ? Number(((only.counts[only.winner] / only.votes) * 100).toFixed(1)) : null,
    replaced_votes: replaced,
    unpaired_votes: unpaired.length,
    notes,
  };
}

/**
 * The blind votes of the project's recorded playtests, from each record or else from its archived play data, and the
 * playtests that had votes but whose play data is not on this computer.
 */
export function recordedVotes(projectDir, playtests) {
  const votes = [];
  const unreadable = [];
  for (const pt of playtests) {
    let list = Array.isArray(pt.blind_votes) ? pt.blind_votes.filter((v) => v && (v.pair === null || Array.isArray(v.pair))) : null;
    if (!list && pt.bundle) {
      try {
        list = readVotes(JSON.parse(fs.readFileSync(path.join(projectDir, pt.bundle), "utf8")).bundle);
      } catch {
        list = null;
      }
    }
    if (list) votes.push(...list.map((vote) => ({ ...vote, playtest: pt.id })));
    else if (pt.blind_tests?.length) unreadable.push(pt.id);
  }
  return { votes, unreadable };
}

/** One line per blind pair, for findings and PLAYTESTS.md. */
export function describeBlindPair(pair) {
  const [a, b] = pair.variants;
  const left = pair.left_out_other_values ? ` (${pair.left_out_other_values} more left out, made with other values)` : "";
  const tally = `${pair.votes} vote(s)${left}, ${a} ${pair.counts[a]} and ${b} ${pair.counts[b]}`;
  if (pair.winner) return `${a} vs ${b}: ${tally}; ${pair.winner} won (true share ${pair.share_range[0]} to ${pair.share_range[1]})`;
  const more = pair.more_votes_needed === null ? "" : `; at least ${pair.more_votes_needed} more vote(s) needed, if all agree`;
  return `${a} vs ${b}: ${tally}; no winner${more}`;
}

const percent = (rate) => `${Math.round(rate * 100)}%`;

const DELIBERATE_PACING_GENRE = /\b(horror|survival|tactic|strategy|turn[- ]?based|puzzle|narrative|adventure|cozy|card|deckbuilder|rpg)\b/i;
const REFLECTIVE_HESITATION_GENRE = /\b(puzzle|strategy|tactic|turn[- ]?based|narrative|adventure|card|deckbuilder|rpg|simulation)\b/i;
const LINEAR_PROGRESSION_GENRE = /\b(narrative|adventure|puzzle|story|visual[- ]?novel)\b/i;

export function analyzePlaytestBundle(bundle, { genre = "" } = {}) {
  const check = validatePlaytestBundle(bundle);
  if (!check.valid) {
    throw new Error(`Invalid playtest bundle: ${check.errors.join("; ")}`);
  }
  const genreText = String(genre || bundle.genre || "").trim();

  const testers = new Set();
  const firstActionDeltas = [];
  const playerRestartDeltas = [];
  const autoRestartDeltas = [];
  const hesitationMap = new Map();
  const deathMap = new Map();
  const exitSurveys = [];
  const reasons = {};
  const replay = { yes: 0, no: 0, unknown: 0 };

  let attemptsStarted = 0;
  let totalAttempts = 0;
  let playedWins = 0;
  let endedAttempts = 0;
  let totalWins = 0;
  let totalFails = 0;
  let hesitationCount = 0;
  let totalEvents = 0;

  for (const session of bundle.sessions) {
    testers.add(session.tester);
    const events = [...(session.events || [])].sort((a, b) => (a.t_ms ?? 0) - (b.t_ms ?? 0));
    totalEvents += events.length;

    const { attempts, looseFirstActions } = readAttempts(events);
    firstActionDeltas.push(...looseFirstActions);
    attemptsStarted += attempts.length;
    attempts.forEach((attempt, i) => {
      reasons[attempt.reason] = (reasons[attempt.reason] || 0) + 1;
      if (attempt.acted === null) return;
      totalAttempts += 1;
      // The last attempt has no outcome when the player stopped during it. It is not counted as a failure.
      // Neither is one that Studio cut short by switching to another version of a blind flight.
      if (attempt.outcome || (i < attempts.length - 1 && attempts[i + 1].reason !== "switch")) endedAttempts += 1;
      if (attempt.outcome === "win") playedWins += 1;
      firstActionDeltas.push(Math.max(0, attempt.acted - attempt.ready));
      // Only a failure leads to a retry. The player can act again at once when they restart, or when the game has restarted.
      const before = attempts[i - 1];
      if (before?.outcome !== "fail" || attempt.reason === "switch") return;
      if (attempt.reason === "player") playerRestartDeltas.push(Math.max(0, attempt.start - before.end));
      else autoRestartDeltas.push(Math.max(0, attempt.acted - attempt.ready));
    });
    replay[replayAnswer(attempts)] += 1;

    for (const evt of events) {
      const t = typeof evt.t_ms === "number" ? evt.t_ms : 0;
      if (evt.type === "hesitation") {
        hesitationCount += 1;
        const bucket = evt.zone || evt.state || `${Math.floor(t / 10000) * 10}s-${Math.floor(t / 10000) * 10 + 10}s`;
        hesitationMap.set(bucket, (hesitationMap.get(bucket) || 0) + 1);
      } else if (evt.type === "attempt_fail") {
        totalFails += 1;
        const qx = quantizeCoord(evt.x);
        const qy = quantizeCoord(evt.y);
        const loc = evt.zone || (qx !== null && qy !== null ? `(${qx},${qy})` : "unspecified");
        const key = `${evt.cause || "fail"} @ ${loc}`;
        deathMap.set(key, (deathMap.get(key) || 0) + 1);
      } else if (evt.type === "attempt_win") {
        totalWins += 1;
      } else if (evt.type === "exit_survey") {
        exitSurveys.push({
          tester: session.tester,
          stood_out: typeof evt.stood_out === "string" ? evt.stood_out : "",
          confusedBy: evt.confusedBy || "",
          wouldReplay: typeof evt.wouldReplay === "boolean" ? evt.wouldReplay : null,
          notes: evt.notes || "",
        });
      }
    }
  }

  const sessionCount = bundle.sessions.length;
  const judged = replay.yes + replay.no;
  const voluntaryReplayRate = judged > 0 ? Number((replay.yes / judged).toFixed(2)) : null;
  const completionRate = endedAttempts > 0 ? Number((playedWins / endedAttempts).toFixed(2)) : null;

  const hesitationHotspots = [...hesitationMap.entries()]
    .map(([hotspot, count]) => ({ hotspot, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const deathHotspots = [...deathMap.entries()]
    .map(([hotspot, count]) => ({ hotspot, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const blind = tallyVotes(readVotes(bundle), { human: playSource(bundle) === "human" });

  const replaySurveyAnswers = exitSurveys.filter((s) => s.wouldReplay !== null);
  const wouldReplayRate =
    replaySurveyAnswers.length > 0
      ? Number(
          (replaySurveyAnswers.filter((s) => s.wouldReplay).length / replaySurveyAnswers.length).toFixed(2)
        )
      : null;

  const retryDeltas = [...playerRestartDeltas, ...autoRestartDeltas];
  const medianFirstActionMs = median(firstActionDeltas);
  const medianRetryMs = median(retryDeltas);
  const maxRetryMs = retryDeltas.length ? retryDeltas.reduce((a, b) => Math.max(a, b)) : null;

  const scorecardSignals = [];
  if (medianRetryMs !== null && medianRetryMs > 2000) {
    const deliberateGenre = DELIBERATE_PACING_GENRE.test(genreText);
    scorecardSignals.push({
      dimension: "failure_quality",
      signal: deliberateGenre ? "info" : "warning",
      diagnostic_only: true,
      summary: deliberateGenre
        ? `After failing, players took a median ${medianRetryMs} ms to play again. In ${genreText}, confirm whether this pause supports intentional pacing or adds unwanted friction.`
        : `After failing, players took a median ${medianRetryMs} ms (> 2000 ms) to play again, counted from the moment they could, so retrying has friction (LUDIC-P05).`,
    });
  } else if (medianRetryMs !== null) {
    scorecardSignals.push({
      dimension: "failure_quality",
      signal: "positive",
      diagnostic_only: true,
      summary: `After failing, players played again within a median ${medianRetryMs} ms of being able to.`,
    });
  }

  const unknownNote = replay.unknown
    ? ` ${replay.unknown} session(s) cannot be judged, because the game did not say why its attempts started.`
    : "";
  if (voluntaryReplayRate !== null && voluntaryReplayRate >= 0.6 && !replay.unknown) {
    scorecardSignals.push({
      dimension: "core_interaction",
      signal: "positive",
      diagnostic_only: true,
      summary: `Players chose to play again in ${percent(voluntaryReplayRate)} of ${judged} session(s).`,
    });
  } else if (voluntaryReplayRate !== null && voluntaryReplayRate < 0.3 && totalAttempts > 0) {
    const linearGenre = LINEAR_PROGRESSION_GENRE.test(genreText);
    scorecardSignals.push({
      dimension: "core_interaction",
      signal: linearGenre ? "info" : "warning",
      diagnostic_only: true,
      summary: linearGenre
        ? `Players immediately replayed in ${percent(voluntaryReplayRate)} of ${judged} session(s). In ${genreText}, low immediate replay is often expected; evaluate progression pull and exit feedback instead.${unknownNote}`
        : `Players chose to play again in only ${percent(voluntaryReplayRate)} of ${judged} session(s), which suggests a weak core loop pull.${unknownNote}`,
    });
  }

  if (sessionCount > 0 && hesitationCount / sessionCount >= 2) {
    const reflectiveGenre = REFLECTIVE_HESITATION_GENRE.test(genreText);
    scorecardSignals.push({
      dimension: "clarity",
      signal: reflectiveGenre ? "info" : "warning",
      diagnostic_only: true,
      summary: reflectiveGenre
        ? `Players averaged ${(hesitationCount / sessionCount).toFixed(1)} pauses (>=3s) per session. In ${genreText}, separate thoughtful deliberation from confusion using observation.`
        : `Players averaged ${(hesitationCount / sessionCount).toFixed(1)} hesitation spikes per session; check onboarding clarity.`,
    });
  }

  const performance = summarizeSpeed(bundle.sessions);
  if (performance?.p95_ms > 34) {
    scorecardSignals.push({
      dimension: "game_feel",
      signal: "warning",
      diagnostic_only: true,
      summary: `5 of 100 frames took ${performance.p95_ms} ms or longer, so the game ran below 30 frames a second at times. Judge its feel again after that is fixed.`,
    });
  }

  return {
    game: bundle.game,
    ...(genreText ? { genre: genreText } : {}),
    diagnostic_note: "Quantitative telemetry signals are diagnostic evidence, not universal definitions of fun or defects. Interpret them alongside genre intent and human observation.",
    source: playSource(bundle),
    human_eligible: playSource(bundle) === "human",
    session_count: sessionCount,
    unique_testers: testers.size,
    total_events: totalEvents,
    attempts_started: attemptsStarted,
    attempt_reasons: reasons,
    total_attempts: totalAttempts,
    attempts_ended: endedAttempts,
    total_wins: totalWins,
    total_fails: totalFails,
    completion_rate: completionRate,
    voluntary_replay_rate: voluntaryReplayRate,
    voluntary_replay: {
      answer: voluntaryReplayRate === null ? "unknown" : voluntaryReplayRate,
      sessions_replayed: replay.yes,
      sessions_judged: judged,
      sessions_unknown: replay.unknown,
    },
    median_time_to_first_action_ms: medianFirstActionMs,
    median_time_to_retry_ms: medianRetryMs,
    max_time_to_retry_ms: maxRetryMs,
    retry: {
      after_player_restart: { count: playerRestartDeltas.length, median_ms: median(playerRestartDeltas) },
      after_automatic_restart: { count: autoRestartDeltas.length, median_ms: median(autoRestartDeltas) },
    },
    hesitation_count: hesitationCount,
    hesitation_hotspots: hesitationHotspots,
    death_count: totalFails,
    death_hotspots: deathHotspots,
    blind_ab_summary: blind,
    exit_surveys: {
      count: exitSurveys.length,
      would_replay_rate: wouldReplayRate,
      entries: exitSurveys,
      ...(exitSurveys.length ? { note: FREE_TEXT_NOTE } : {}),
    },
    performance,
    scorecard_signals: scorecardSignals,
  };
}

/** The findings line of a playtest record. It repeats the numbers above, so it says what they count. */
function describeFindings(analysis) {
  const replay = analysis.voluntary_replay;
  const replayText =
    replay.sessions_judged === 0
      ? "chose to play again: unknown, the game did not say why attempts started"
      : `chose to play again in ${replay.sessions_replayed} of ${replay.sessions_judged} session(s)${replay.sessions_unknown ? `, ${replay.sessions_unknown} unknown` : ""}`;
  const notPlayed = analysis.attempts_started - analysis.total_attempts;
  return [
    `Sessions: ${analysis.session_count} (${analysis.unique_testers} tester(s))`,
    `Played attempts: ${analysis.total_attempts}${notPlayed ? ` (${notPlayed} more started without any action)` : ""}; completion ${analysis.completion_rate ?? "n/a"}${analysis.attempts_ended < analysis.total_attempts ? ` of ${analysis.attempts_ended} that ended` : ""}; ${replayText}`,
    `Median retry after failing: ${analysis.median_time_to_retry_ms ?? "n/a"} ms from when the player could act; Median first action: ${analysis.median_time_to_first_action_ms ?? "n/a"} ms`,
    `Hesitations: ${analysis.hesitation_count}`,
    ...analysis.blind_ab_summary.pairs.map((pair) => `Blind A/B in this file: ${describeBlindPair(pair)}`),
    analysis.blind_ab_summary.unpaired_votes ? `Blind A/B: ${analysis.blind_ab_summary.unpaired_votes} vote(s) without the pair shown, so no winner` : null,
    analysis.performance?.frames ? `Frames: 95 of 100 within ${analysis.performance.p95_ms} ms, worst ${analysis.performance.worst_moment.ms} ms` : null,
    analysis.performance?.errors ? `Errors: ${analysis.performance.errors}` : null,
  ]
    .filter(Boolean)
    .join(" | ");
}

function readBundle(bundleOrPath) {
  if (typeof bundleOrPath !== "string") return bundleOrPath;
  const absFile = path.resolve(bundleOrPath);
  if (!fs.existsSync(absFile)) {
    throw new Error(`Playtest bundle file not found: ${absFile}`);
  }
  return JSON.parse(fs.readFileSync(absFile, "utf8"));
}

export function ingestPlaytestBundle(projectDir, bundleOrPath, options = {}) {
  const absDir = path.resolve(projectDir || ".");
  const given = readBundle(bundleOrPath);
  analyzePlaytestBundle(given);
  fs.mkdirSync(getLudicDir(absDir), { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const archivedPath = path.join(getLudicDir(absDir), "playtests", `PT-BUNDLE-${stamp}-${crypto.randomBytes(3).toString("hex")}.json`);
  const own = [".gitignore", ".tester-key"].map((name) => path.join(path.dirname(archivedPath), name));
  return withProjectLock(absDir, () => {
    assertRecordsWritable(absDir);
    return undoOnFailure([...own, archivedPath, path.join(getLudicDir(absDir), "PLAYTESTS.md"), ...stateFiles(absDir)], () => {
      keepOutOfGit(absDir, "playtests");
      // Names are replaced before anything is worked out or saved, so no copy of them is made.
      const { bundle, replaced } = withTesterIds(absDir, given);
      const analysis = analyzePlaytestBundle(bundle);
      const privacy = privacyReport(replaced, analysis, typeof bundleOrPath === "string" ? bundleOrPath : null);
      return { ...recordPlaytestBundle(absDir, { bundle, analysis, options, stamp, archivedPath }), privacy };
    });
  });
}

function privacyReport(replaced, analysis, sourceFile) {
  const notes = [];
  if (replaced) {
    notes.push(`${replaced} tester name(s) were replaced by generated IDs in the archived copy, the record and PLAYTESTS.md.`);
    if (sourceFile) notes.push(`The file you read in, ${sourceFile}, still holds the names. Delete it when you no longer need it.`);
  }
  if (analysis.exit_surveys.count) notes.push(FREE_TEXT_NOTE);
  notes.push("Git leaves ludic/playtests/ out, so the archived play data stays on this computer.");
  return { names_replaced: replaced, notes };
}

function recordPlaytestBundle(absDir, { bundle, analysis, options, stamp, archivedPath }) {
  const ludicDir = getLudicDir(absDir);
  fs.mkdirSync(path.dirname(archivedPath), { recursive: true });
  writeJsonAtomic(archivedPath, { bundle, analysis });

  if (!analysis.human_eligible) {
    return {
      ingested: true,
      human_eligible: false,
      warning: NOT_HUMAN[analysis.source],
      analysis,
      record: null,
      archived_path: archivedPath,
    };
  }

  const observer =
    options.observer ||
    bundle.sessions.map((s) => s.tester).filter(Boolean).join(", ") ||
    "runtime-telemetry";

  const findingsSummary = describeFindings(analysis);
  const archived = path.relative(absDir, archivedPath).split(path.sep).join("/");
  const votes = readVotes(bundle);

  let record = null;
  let inProject = null;
  let alreadyIn = [];
  if (fs.existsSync(getStatePath(absDir))) {
    const ids = new Set(bundle.sessions.map((s) => s.session_id).filter(Boolean));
    alreadyIn = loadState(absDir).playtests.filter((pt) => pt.session_ids?.some((id) => ids.has(id))).map((pt) => ({ playtest: pt.id, sessions: pt.session_ids.filter((id) => ids.has(id)) }));
    if (votes.length) inProject = blindTestsInProject(absDir, loadState(absDir).playtests, votes);
    const res = addPlaytest(absDir, {
      observer,
      testers: analysis.unique_testers || 1,
      hypothesis: options.hypothesis || "Behavioral telemetry playtest bundle",
      findings: findingsSummary,
      contradicts_ai: Boolean(options.contradictsAi),
      played: describePlayedBuilds(bundle.sessions),
      played_at: bundle.sessions.map((s) => new Date(s.started_at ?? NaN)).filter((d) => !Number.isNaN(d.getTime())).sort((a, b) => a - b).at(-1)?.toISOString(),
      session_ids: bundle.sessions.map((s) => s.session_id).filter((id) => typeof id === "string" && id),
      bundle: archived,
      blind_votes: votes,
    });
    record = res.record;
  }

  const playtestsMdPath = path.join(ludicDir, "PLAYTESTS.md");
  if (fs.existsSync(playtestsMdPath)) {
    const localOnly = notKeptByGit(absDir, [archived]).length > 0;
    const section = [
      "",
      `### ${record ? record.id : `PT-BUNDLE-${stamp}`} (${new Date().toISOString().slice(0, 10)})`,
      `- **Observer / Testers:** ${observer} (${analysis.unique_testers} unique, by generated ID)`,
      `- **Summary:** ${findingsSummary}`,
      `- **Archived Bundle:** \`${archived}\`${localOnly ? " (Git leaves it out, so it is only on this computer)" : ""}`,
      analysis.exit_surveys.count ? `- **Typed answers:** ${FREE_TEXT_NOTE}` : null,
      analysis.death_hotspots.length
        ? `- **Top Failure Hotspots:** ${analysis.death_hotspots.map((d) => `${d.hotspot} (${d.count})`).join(", ")}`
        : null,
      analysis.hesitation_hotspots.length
        ? `- **Hesitation Hotspots:** ${analysis.hesitation_hotspots.map((h) => `${h.hotspot} (${h.count})`).join(", ")}`
        : null,
    ]
      .filter((line) => line !== null)
      .join("\n");
    writeFileAtomic(playtestsMdPath, fs.readFileSync(playtestsMdPath, "utf8") + section + "\n");
  }

  return {
    ingested: true,
    human_eligible: true,
    analysis,
    record,
    ...(alreadyIn.length ? { already_recorded: alreadyIn, warning: `${alreadyIn.map((a) => `${a.sessions.length} of these sessions ${a.sessions.length === 1 ? "is" : "are"} in ${a.playtest} already`).join(", ")}, so do not add the numbers of these playtests together.` } : {}),
    ...(inProject ? { blind_tests_in_project: inProject } : {}),
    archived_path: archivedPath,
  };
}

/** What all recorded playtests together, this one included, show about the pairs of this playtest. */
function blindTestsInProject(projectDir, playtests, votes) {
  const { votes: earlier, unreadable } = recordedVotes(projectDir, playtests);
  const keys = new Set(votes.filter((v) => v.pair).map((v) => v.pair.join("\u0000")));
  const pairs = tallyVotes([...earlier, ...votes].filter((v) => keys.has(v.pair?.join("\u0000")))).pairs;
  return {
    playtests: playtests.filter((pt) => earlier.some((v) => v.playtest === pt.id && keys.has(v.pair?.join("\u0000")))).length + 1,
    pairs: pairs.map(describeBlindPair),
    ...(unreadable.length ? { note: `The votes of ${unreadable.join(", ")} were left out, because their play data is not on this computer.` } : {}),
  };
}
