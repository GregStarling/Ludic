/**
 * Ludic Behavioral Playtest Telemetry Analyzer & Ingestor.
 * Parses human or bot playtest bundles into quantitative game-feel & onboarding signals.
 * Enforces strict separation: non-human telemetry ("bot") NEVER satisfies human_only gates.
 */

import fs from "node:fs";
import path from "node:path";
import { addPlaytest, getLudicDir, getStatePath } from "./state.mjs";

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

export function validatePlaytestBundle(bundle) {
  const errors = [];
  if (!bundle || typeof bundle !== "object" || Array.isArray(bundle)) {
    return { valid: false, errors: ["Playtest bundle must be a JSON object."] };
  }
  if (!bundle.schema_version) errors.push('Missing "schema_version".');
  if (!["human", "bot"].includes(bundle.source)) {
    errors.push(`Invalid "source" (${bundle.source}); expected "human" or "bot".`);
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

export function analyzePlaytestBundle(bundle) {
  const check = validatePlaytestBundle(bundle);
  if (!check.valid) {
    throw new Error(`Invalid playtest bundle: ${check.errors.join("; ")}`);
  }

  const testers = new Set();
  const firstActionDeltas = [];
  const retryDeltas = [];
  const hesitationMap = new Map();
  const deathMap = new Map();
  const blindVotes = {};
  const exitSurveys = [];

  let totalAttempts = 0;
  let totalWins = 0;
  let totalFails = 0;
  let hesitationCount = 0;
  let voluntaryReplaySessions = 0;
  let totalEvents = 0;

  for (const session of bundle.sessions) {
    testers.add(session.tester);
    const events = [...(session.events || [])].sort((a, b) => (a.t_ms ?? 0) - (b.t_ms ?? 0));
    totalEvents += events.length;

    let sessionAttempts = 0;
    let attemptStartMs = null;
    let sessionStartMs = null;
    let recordedFirstAction = false;
    let lastEndMs = null;

    for (const evt of events) {
      const t = typeof evt.t_ms === "number" ? evt.t_ms : 0;
      if (evt.type === "session_start" && sessionStartMs === null) {
        sessionStartMs = t;
      } else if (evt.type === "attempt_start") {
        sessionAttempts += 1;
        totalAttempts += 1;
        if (lastEndMs !== null) {
          retryDeltas.push(Math.max(0, t - lastEndMs));
          lastEndMs = null;
        }
        attemptStartMs = t;
        recordedFirstAction = false;
      } else if (evt.type === "retry_start" && typeof evt.retry_delay_ms === "number") {
        // Explicit retry_delay_ms recorded by runtime SDK
        if (lastEndMs === null) {
          retryDeltas.push(Math.max(0, evt.retry_delay_ms));
        }
      } else if (evt.type === "first_action" && !recordedFirstAction) {
        const baseline = attemptStartMs ?? sessionStartMs ?? 0;
        firstActionDeltas.push(Math.max(0, t - baseline));
        recordedFirstAction = true;
      } else if (evt.type === "hesitation") {
        hesitationCount += 1;
        const bucket = evt.zone || evt.state || `${Math.floor(t / 10000) * 10}s-${Math.floor(t / 10000) * 10 + 10}s`;
        hesitationMap.set(bucket, (hesitationMap.get(bucket) || 0) + 1);
      } else if (evt.type === "attempt_fail") {
        totalFails += 1;
        lastEndMs = t;
        const qx = quantizeCoord(evt.x);
        const qy = quantizeCoord(evt.y);
        const loc = evt.zone || (qx !== null && qy !== null ? `(${qx},${qy})` : "unspecified");
        const cause = evt.cause || "fail";
        const key = `${cause} @ ${loc}`;
        deathMap.set(key, (deathMap.get(key) || 0) + 1);
      } else if (evt.type === "attempt_win") {
        totalWins += 1;
        lastEndMs = t;
      } else if (evt.type === "blind_ab_vote" && evt.chosen_variant) {
        const v = String(evt.chosen_variant);
        blindVotes[v] = (blindVotes[v] || 0) + 1;
      } else if (evt.type === "exit_survey") {
        exitSurveys.push({
          tester: session.tester,
          confusedBy: evt.confusedBy || "",
          wouldReplay: typeof evt.wouldReplay === "boolean" ? evt.wouldReplay : null,
          notes: evt.notes || "",
        });
      }
    }

    if (sessionAttempts >= 2) {
      voluntaryReplaySessions += 1;
    }
  }

  const sessionCount = bundle.sessions.length;
  const voluntaryReplayRate = sessionCount > 0 ? Number((voluntaryReplaySessions / sessionCount).toFixed(2)) : 0;
  const completionRate = totalAttempts > 0 ? Number((totalWins / totalAttempts).toFixed(2)) : null;

  const hesitationHotspots = [...hesitationMap.entries()]
    .map(([hotspot, count]) => ({ hotspot, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const deathHotspots = [...deathMap.entries()]
    .map(([hotspot, count]) => ({ hotspot, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const totalVotes = Object.values(blindVotes).reduce((a, b) => a + b, 0);
  let blindWinner = null;
  let blindWinPct = null;
  if (totalVotes > 0) {
    const sortedVotes = Object.entries(blindVotes).sort((a, b) => b[1] - a[1]);
    blindWinner = sortedVotes[0][0];
    blindWinPct = Number(((sortedVotes[0][1] / totalVotes) * 100).toFixed(1));
  }

  const replaySurveyAnswers = exitSurveys.filter((s) => s.wouldReplay !== null);
  const wouldReplayRate =
    replaySurveyAnswers.length > 0
      ? Number(
          (replaySurveyAnswers.filter((s) => s.wouldReplay).length / replaySurveyAnswers.length).toFixed(2)
        )
      : null;

  const medianFirstActionMs = median(firstActionDeltas);
  const medianRetryMs = median(retryDeltas);
  const maxRetryMs = retryDeltas.length ? Math.max(...retryDeltas) : null;

  const scorecardSignals = [];
  if (medianRetryMs !== null && medianRetryMs > 2000) {
    scorecardSignals.push({
      dimension: "failure_quality",
      signal: "warning",
      summary: `Median retry delay is ${medianRetryMs} ms (> 2000 ms), creating high retry friction (LUDIC-P05).`,
    });
  } else if (medianRetryMs !== null) {
    scorecardSignals.push({
      dimension: "failure_quality",
      signal: "positive",
      summary: `Fast retry loop observed (median ${medianRetryMs} ms).`,
    });
  }

  if (sessionCount > 0 && voluntaryReplayRate >= 0.6) {
    scorecardSignals.push({
      dimension: "core_interaction",
      signal: "positive",
      summary: `Voluntary replay rate is ${(voluntaryReplayRate * 100).toFixed(0)}% across ${sessionCount} session(s).`,
    });
  } else if (sessionCount > 0 && voluntaryReplayRate < 0.3 && totalAttempts > 0) {
    scorecardSignals.push({
      dimension: "core_interaction",
      signal: "warning",
      summary: `Low voluntary replay rate (${(voluntaryReplayRate * 100).toFixed(0)}%) suggests weak core loop pull.`,
    });
  }

  if (sessionCount > 0 && hesitationCount / sessionCount >= 2) {
    scorecardSignals.push({
      dimension: "clarity",
      signal: "warning",
      summary: `Players averaged ${(hesitationCount / sessionCount).toFixed(1)} hesitation spikes per session; check onboarding clarity.`,
    });
  }

  return {
    game: bundle.game,
    source: bundle.source,
    human_eligible: bundle.source === "human",
    session_count: sessionCount,
    unique_testers: testers.size,
    total_events: totalEvents,
    total_attempts: totalAttempts,
    total_wins: totalWins,
    total_fails: totalFails,
    completion_rate: completionRate,
    voluntary_replay_rate: voluntaryReplayRate,
    median_time_to_first_action_ms: medianFirstActionMs,
    median_time_to_retry_ms: medianRetryMs,
    max_time_to_retry_ms: maxRetryMs,
    hesitation_count: hesitationCount,
    hesitation_hotspots: hesitationHotspots,
    death_count: totalFails,
    death_hotspots: deathHotspots,
    blind_ab_summary: {
      total_votes: totalVotes,
      counts: blindVotes,
      winner: blindWinner,
      win_pct: blindWinPct,
    },
    exit_surveys: {
      count: exitSurveys.length,
      would_replay_rate: wouldReplayRate,
      entries: exitSurveys,
    },
    scorecard_signals: scorecardSignals,
  };
}

export function ingestPlaytestBundle(projectDir, bundleOrPath, options = {}) {
  const absDir = path.resolve(projectDir || ".");
  let bundle = bundleOrPath;
  if (typeof bundleOrPath === "string") {
    const absFile = path.resolve(bundleOrPath);
    if (!fs.existsSync(absFile)) {
      throw new Error(`Playtest bundle file not found: ${absFile}`);
    }
    bundle = JSON.parse(fs.readFileSync(absFile, "utf8"));
  }

  const analysis = analyzePlaytestBundle(bundle);
  const ludicDir = getLudicDir(absDir);
  const playtestsDir = path.join(ludicDir, "playtests");
  fs.mkdirSync(playtestsDir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const archivedPath = path.join(playtestsDir, `PT-BUNDLE-${stamp}.json`);
  fs.writeFileSync(archivedPath, JSON.stringify({ bundle, analysis }, null, 2) + "\n", "utf8");

  if (bundle.source !== "human") {
    return {
      ingested: true,
      human_eligible: false,
      warning:
        'Non-human telemetry ("bot") archived for engineering analysis only; it cannot satisfy human_only playtest gates.',
      analysis,
      record: null,
      archived_path: archivedPath,
    };
  }

  const observer =
    options.observer ||
    bundle.sessions.map((s) => s.tester).filter(Boolean).join(", ") ||
    "runtime-telemetry";

  const findingsSummary = [
    `Sessions: ${analysis.session_count} (${analysis.unique_testers} tester(s))`,
    `Attempts: ${analysis.total_attempts} (completion ${analysis.completion_rate ?? "n/a"}, voluntary replay ${(analysis.voluntary_replay_rate * 100).toFixed(0)}%)`,
    `Median retry: ${analysis.median_time_to_retry_ms ?? "n/a"} ms; Median first action: ${analysis.median_time_to_first_action_ms ?? "n/a"} ms`,
    `Hesitations: ${analysis.hesitation_count}`,
    analysis.blind_ab_summary.total_votes > 0
      ? `Blind A/B winner: ${analysis.blind_ab_summary.winner} (${analysis.blind_ab_summary.win_pct}%)`
      : null,
  ]
    .filter(Boolean)
    .join(" | ");

  let record = null;
  if (fs.existsSync(getStatePath(absDir))) {
    const res = addPlaytest(absDir, {
      observer,
      testers: analysis.unique_testers || 1,
      hypothesis: options.hypothesis || "Behavioral telemetry playtest bundle",
      findings: findingsSummary,
      contradicts_ai: Boolean(options.contradictsAi),
    });
    record = res.record;
  }

  const playtestsMdPath = path.join(ludicDir, "PLAYTESTS.md");
  if (fs.existsSync(playtestsMdPath)) {
    const section = [
      "",
      `### ${record ? record.id : `PT-BUNDLE-${stamp}`} (${new Date().toISOString().slice(0, 10)})`,
      `- **Observer / Testers:** ${observer} (${analysis.unique_testers} unique)`,
      `- **Summary:** ${findingsSummary}`,
      `- **Archived Bundle:** \`${path.relative(absDir, archivedPath)}\``,
      analysis.death_hotspots.length
        ? `- **Top Failure Hotspots:** ${analysis.death_hotspots.map((d) => `${d.hotspot} (${d.count})`).join(", ")}`
        : null,
      analysis.hesitation_hotspots.length
        ? `- **Hesitation Hotspots:** ${analysis.hesitation_hotspots.map((h) => `${h.hotspot} (${h.count})`).join(", ")}`
        : null,
    ]
      .filter((line) => line !== null)
      .join("\n");
    fs.appendFileSync(playtestsMdPath, section + "\n", "utf8");
  }

  return {
    ingested: true,
    human_eligible: true,
    analysis,
    record,
    archived_path: archivedPath,
  };
}
