/**
 * Ludic Headless Bot Simulation & Regression Harness.
 * Runs seeded bot personas against any JS/ESM game simulation exposing createGame(seed, config)
 * to surface crashes, soft-locks, impossible states, and dominant strategies before human playtests.
 */

import path from "node:path";
import { pathToFileURL } from "node:url";

export const BOT_PERSONAS = ["random", "greedy", "cautious", "aggressive", "noop"];

function createRng(seed = 42) {
  let state = (Number(seed) >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function actionLabel(action) {
  if (action && typeof action === "object") {
    return String(action.id ?? action.name ?? action.type ?? JSON.stringify(action));
  }
  return String(action ?? "noop");
}

function chooseAction(persona, legalActions, rng) {
  if (!Array.isArray(legalActions) || legalActions.length === 0) return null;

  if (persona === "noop") {
    const idle = legalActions.find((a) => /^(noop|wait|idle|pass)$/i.test(actionLabel(a)));
    return idle ?? null;
  }

  if (persona === "random") {
    return legalActions[Math.floor(rng() * legalActions.length)];
  }

  const scoreFor = (action) => {
    const label = actionLabel(action).toLowerCase();
    if (action && typeof action === "object") {
      if (persona === "greedy" && typeof action.scoreHint === "number") return action.scoreHint;
      if (persona === "greedy" && typeof action.reward === "number") return action.reward;
      if (persona === "cautious" && typeof action.riskHint === "number") return -action.riskHint;
      if (persona === "aggressive" && typeof action.aggressionHint === "number") return action.aggressionHint;
    }

    if (persona === "greedy") {
      if (/collect|score|goal|coin|gold|capture|jump_right|dash_right|move_right|right/.test(label)) return 10;
      if (/attack|jump|dash|boost|action/.test(label)) return 6;
      if (/wait|noop/.test(label)) return -5;
      return 1;
    }
    if (persona === "cautious") {
      if (/defend|shield|block|heal|retreat|wait|safe|move_left|left/.test(label)) return 10;
      if (/dash|rush|reckless/.test(label)) return -5;
      return 2;
    }
    if (persona === "aggressive") {
      if (/attack|strike|dash|rush|boost|fire|shoot|jump_right|move_right/.test(label)) return 10;
      if (/wait|defend|retreat|noop/.test(label)) return -5;
      return 2;
    }
    return 0;
  };

  let bestScore = -Infinity;
  let tied = [];
  for (const act of legalActions) {
    const s = scoreFor(act);
    if (s > bestScore) {
      bestScore = s;
      tied = [act];
    } else if (s === bestScore) {
      tied.push(act);
    }
  }
  return tied[Math.floor(rng() * tied.length)];
}

function percentile(values, pct) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((pct / 100) * sorted.length) - 1));
  return sorted[idx];
}

function computeShannonEntropy(countsMap, total) {
  if (!total) return 0;
  let h = 0;
  for (const count of countsMap.values()) {
    const p = count / total;
    if (p > 0) h -= p * Math.log2(p);
  }
  return Number(h.toFixed(3));
}

export async function runSimulation({
  modulePath,
  createGameFn,
  runsPerPersona = 50,
  maxSteps = 500,
  seed = 42,
  personas = BOT_PERSONAS,
  config = {},
} = {}) {
  let factory = createGameFn;
  if (!factory) {
    if (!modulePath) {
      throw new Error('runSimulation requires either "modulePath" or "createGameFn".');
    }
    const abs = path.resolve(modulePath);
    const mod = await import(`${pathToFileURL(abs).href}?t=${Date.now()}`);
    factory = mod.createGame || mod.default?.createGame;
    if (typeof factory !== "function") {
      throw new Error(`Simulation module ${abs} must export createGame(seed, config).`);
    }
  }

  const personaReports = {};
  let anyOutcomeWon = false;

  for (let pIdx = 0; pIdx < personas.length; pIdx += 1) {
    const persona = personas[pIdx];
    let wins = 0;
    let losses = 0;
    let timeouts = 0;
    let crashes = 0;
    const stepCounts = [];
    const scores = [];
    const actionFreq = new Map();
    let totalActions = 0;
    let firstCrashError = null;

    for (let r = 0; r < runsPerPersona; r += 1) {
      const runSeed = Number(seed) + pIdx * 10000 + r;
      const rng = createRng(runSeed ^ 0x9e3779b9);
      let steps = 0;
      try {
        const game = factory(runSeed, config);
        while (!game.isDone() && steps < maxSteps) {
          const legal = typeof game.getLegalActions === "function" ? game.getLegalActions() : ["noop"];
          const action = chooseAction(persona, legal, rng);
          const lbl = actionLabel(action);
          actionFreq.set(lbl, (actionFreq.get(lbl) || 0) + 1);
          totalActions += 1;
          game.step(action);
          steps += 1;
        }
        stepCounts.push(steps);
        const result = typeof game.getResult === "function" ? game.getResult() : { won: false, score: 0 };
        scores.push(typeof result?.score === "number" ? result.score : 0);

        if (!game.isDone()) {
          timeouts += 1;
        } else if (result?.won) {
          wins += 1;
          anyOutcomeWon = true;
        } else {
          losses += 1;
        }
      } catch (err) {
        crashes += 1;
        if (!firstCrashError) firstCrashError = err.message;
        stepCounts.push(steps);
        scores.push(0);
      }
    }

    let topAction = null;
    let topCount = 0;
    for (const [act, cnt] of actionFreq.entries()) {
      if (cnt > topCount) {
        topCount = cnt;
        topAction = act;
      }
    }
    const topActionShare = totalActions > 0 ? Number((topCount / totalActions).toFixed(3)) : 0;
    const meanSteps =
      stepCounts.length > 0
        ? Number((stepCounts.reduce((a, b) => a + b, 0) / stepCounts.length).toFixed(1))
        : 0;

    personaReports[persona] = {
      runs: runsPerPersona,
      wins,
      losses,
      timeouts,
      crashes,
      first_crash_error: firstCrashError,
      win_rate: Number((wins / runsPerPersona).toFixed(3)),
      loss_rate: Number((losses / runsPerPersona).toFixed(3)),
      timeout_rate: Number((timeouts / runsPerPersona).toFixed(3)),
      crash_count: crashes,
      mean_steps: meanSteps,
      score_p50: percentile(scores, 50),
      score_p90: percentile(scores, 90),
      action_entropy: computeShannonEntropy(actionFreq, totalActions),
      top_action: topAction,
      top_action_share: topActionShare,
    };
  }

  const redFlags = [];
  for (const [persona, stats] of Object.entries(personaReports)) {
    if (stats.crash_count > 0) {
      redFlags.push({
        code: "CRASH_DETECTED",
        severity: "P0",
        persona,
        summary: `Persona "${persona}" crashed in ${stats.crash_count}/${stats.runs} run(s): ${stats.first_crash_error}`,
        handbook_ref: "LUDIC-S08",
      });
    }
    if (persona !== "noop" && stats.timeout_rate >= 0.5) {
      redFlags.push({
        code: "SOFT_LOCK_DETECTED",
        severity: "P0",
        persona,
        summary: `Persona "${persona}" timed out without terminating in ${(stats.timeout_rate * 100).toFixed(0)}% of runs (maxSteps=${maxSteps}).`,
        handbook_ref: "LUDIC-P05",
      });
    }
  }

  const activeReports = Object.entries(personaReports).filter(([p]) => p !== "noop");
  if (!anyOutcomeWon && activeReports.length > 0) {
    redFlags.push({
      code: "IMPOSSIBLE_OR_UNSOLVABLE",
      severity: "P1",
      persona: "all",
      summary: "0% win rate across all simulated personas; check progression blockers or win condition reachability.",
      handbook_ref: "LUDIC-S06",
    });
  }

  if (personaReports.noop && personaReports.noop.win_rate >= 0.5) {
    redFlags.push({
      code: "NOOP_WINS_GAME",
      severity: "P1",
      persona: "noop",
      summary: `Inactive "noop" bot won ${(personaReports.noop.win_rate * 100).toFixed(0)}% of runs; game does not require player agency.`,
      handbook_ref: "LUDIC-P03",
    });
  }

  for (const [persona, stats] of activeReports) {
    if (stats.win_rate >= 0.85 && stats.top_action_share >= 0.85) {
      redFlags.push({
        code: "DOMINANT_STRATEGY_RISK",
        severity: "P1",
        persona,
        summary: `Persona "${persona}" achieved ${(stats.win_rate * 100).toFixed(0)}% win rate using "${stats.top_action}" for ${(stats.top_action_share * 100).toFixed(0)}% of actions.`,
        handbook_ref: "LUDIC-S06",
      });
    }
  }

  return {
    schema_version: "1.0.0",
    seed,
    runs_per_persona: runsPerPersona,
    max_steps: maxSteps,
    personas: personaReports,
    red_flags: redFlags,
    passed: !redFlags.some((f) => f.severity === "P0"),
  };
}

export function compareSimBaseline(
  baseline,
  current,
  tolerances = { maxWinRateDelta: 0.15, maxMeanStepsPctDelta: 0.25, allowNewCrashes: false }
) {
  const regressions = [];
  const improvements = [];
  const maxWinDelta = tolerances.maxWinRateDelta ?? 0.15;
  const maxStepsPct = tolerances.maxMeanStepsPctDelta ?? 0.25;

  for (const [persona, baseStats] of Object.entries(baseline.personas || {})) {
    const curStats = current.personas?.[persona];
    if (!curStats) continue;

    if (!tolerances.allowNewCrashes && curStats.crash_count > (baseStats.crash_count || 0)) {
      regressions.push({
        persona,
        metric: "crash_count",
        baseline: baseStats.crash_count,
        current: curStats.crash_count,
        detail: `New crashes detected for "${persona}".`,
      });
    }

    const winDelta = Number((curStats.win_rate - baseStats.win_rate).toFixed(3));
    if (persona !== "noop" && winDelta < -maxWinDelta) {
      regressions.push({
        persona,
        metric: "win_rate",
        baseline: baseStats.win_rate,
        current: curStats.win_rate,
        detail: `Win rate dropped by ${Math.abs(winDelta * 100).toFixed(1)}% (tolerance ${(maxWinDelta * 100).toFixed(0)}%).`,
      });
    } else if (persona !== "noop" && winDelta > maxWinDelta) {
      improvements.push({
        persona,
        metric: "win_rate",
        baseline: baseStats.win_rate,
        current: curStats.win_rate,
      });
    }

    if (baseStats.mean_steps > 0) {
      const pctDelta = Math.abs(curStats.mean_steps - baseStats.mean_steps) / baseStats.mean_steps;
      if (pctDelta > maxStepsPct) {
        regressions.push({
          persona,
          metric: "mean_steps",
          baseline: baseStats.mean_steps,
          current: curStats.mean_steps,
          detail: `Mean steps shifted ${(pctDelta * 100).toFixed(1)}% (tolerance ${(maxStepsPct * 100).toFixed(0)}%).`,
        });
      }
    }
  }

  const baseCodes = new Set((baseline.red_flags || []).map((f) => `${f.code}:${f.persona}`));
  for (const flag of current.red_flags || []) {
    if (!baseCodes.has(`${flag.code}:${flag.persona}`) && (flag.severity === "P0" || flag.severity === "P1")) {
      regressions.push({
        persona: flag.persona,
        metric: "red_flag",
        baseline: "none",
        current: flag.code,
        detail: flag.summary,
      });
    }
  }

  return {
    passed: regressions.length === 0,
    regressions,
    improvements,
    summary:
      regressions.length === 0
        ? "Simulation regression check passed within tolerances."
        : `${regressions.length} regression(s) detected against baseline.`,
  };
}
