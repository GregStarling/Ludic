/**
 * Proof-of-playability verification (LUDIC-M09):
 * 1. Reproducible starting state across consecutive resets with identical seed.
 * 2. Intended vs. alternative/refusal input divergence (catches hardcoded/scripted facades).
 * 3. Failure & recovery without reloading the application.
 *
 * Automated verification proves technical functionality only; usability, feel, and enjoyment
 * still require human playtesting (LUDIC-P11, LUDIC-M10).
 */

import fs from "node:fs";
import path from "node:path";
import { describeBuild } from "./build-info.mjs";
import { openPlay } from "./play-host.mjs";
import { getLudicDir } from "./state.mjs";

const VOLATILE_KEYS = new Set(["time_ms", "t_ms"]);

function stripVolatile(state) {
  if (!state || typeof state !== "object") return state ?? null;
  const out = {};
  for (const [k, v] of Object.entries(state)) {
    if (!VOLATILE_KEYS.has(k)) out[k] = v;
  }
  return out;
}

function statesEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function diffStates(a, b) {
  const sA = stripVolatile(a) || {};
  const sB = stripVolatile(b) || {};
  const keys = new Set([...Object.keys(sA), ...Object.keys(sB)]);
  const changed = [];
  for (const key of [...keys].sort()) {
    if (!statesEqual(sA[key], sB[key])) changed.push(key);
  }
  return changed;
}

function loadSpec(projectDir, spec, specFile) {
  if (spec && typeof spec === "object") return { mode: "spec", data: spec };
  if (typeof spec === "string") {
    const trimmed = spec.trim();
    if (trimmed.startsWith("{")) return { mode: "spec", data: JSON.parse(trimmed) };
    const full = path.resolve(projectDir, trimmed);
    return { mode: "spec", data: JSON.parse(fs.readFileSync(full, "utf8")) };
  }
  if (specFile) {
    const full = path.resolve(projectDir, specFile);
    if (!fs.existsSync(full)) throw new Error(`Playability spec not found: ${full}`);
    return { mode: "spec", data: JSON.parse(fs.readFileSync(full, "utf8")) };
  }
  const defaultFile = path.join(getLudicDir(projectDir), "playability.json");
  if (fs.existsSync(defaultFile)) {
    return { mode: "spec", data: JSON.parse(fs.readFileSync(defaultFile, "utf8")) };
  }
  return { mode: "default_probe", data: null };
}

function buildDefaultSpec(actions) {
  const activeInputs = {};
  for (const [name, choices] of Object.entries(actions || {})) {
    if (Array.isArray(choices)) {
      const nonZero = choices.find((v) => typeof v === "number" && v !== 0);
      if (nonZero !== undefined) activeInputs[name] = nonZero;
    }
  }
  if (!Object.keys(activeInputs).length) {
    throw new Error("The game declared no active numeric inputs in actions, so a default playability probe cannot run. Supply ludic/playability.json or --spec.");
  }
  return {
    seed: 7,
    intended: { label: "active-input", steps: [{ frames: 30, inputs: activeInputs }] },
    alternative: { label: "idle-refusal", steps: [{ frames: 30, inputs: {} }] },
  };
}

function checkStateExpectations(state, expectState, prefix) {
  const problems = [];
  if (!expectState || !state) return problems;
  for (const [key, rule] of Object.entries(expectState)) {
    const actual = state[key];
    if (rule && typeof rule === "object" && !Array.isArray(rule)) {
      if ("equals" in rule && !statesEqual(actual, rule.equals)) {
        problems.push(`${prefix}: expected state.${key} === ${JSON.stringify(rule.equals)}, got ${JSON.stringify(actual)}.`);
      }
      if ("at_least" in rule && !(typeof actual === "number" && actual >= rule.at_least)) {
        problems.push(`${prefix}: expected state.${key} >= ${rule.at_least}, got ${JSON.stringify(actual)}.`);
      }
      if ("at_most" in rule && !(typeof actual === "number" && actual <= rule.at_most)) {
        problems.push(`${prefix}: expected state.${key} <= ${rule.at_most}, got ${JSON.stringify(actual)}.`);
      }
    } else if (!statesEqual(actual, rule)) {
      problems.push(`${prefix}: expected state.${key} === ${JSON.stringify(rule)}, got ${JSON.stringify(actual)}.`);
    }
  }
  return problems;
}

function checkRunExpectations(run, spec, name) {
  const problems = [];
  if (run.stopped) problems.push(`${name}: ${run.stopped}`);
  if (spec.expect_ended_by && run.ended_by !== spec.expect_ended_by) {
    problems.push(`${name}: expected ended_by "${spec.expect_ended_by}", got ${JSON.stringify(run.ended_by ?? null)}.`);
  }
  for (const ev of spec.expect_events || []) {
    if (!run.events.includes(ev)) problems.push(`${name}: expected event "${ev}" did not occur.`);
  }
  for (const ev of spec.forbid_events || []) {
    if (run.events.includes(ev)) problems.push(`${name}: forbidden event "${ev}" fired (possible scripted/hardcoded behavior).`);
  }
  problems.push(...checkStateExpectations(run.final_state, spec.expect_state, name));
  return problems;
}

async function runSequence(host, steps, labelPrefix, lookEnd = true) {
  const outSteps = [];
  const allEvents = [];
  let seen = (await host.describe()).events ?? 0;
  let stopped = null;

  for (const [i, step] of steps.entries()) {
    const played = await host.play(step);
    const evs = await host.events(seen);
    seen += evs.length;
    const evTypes = evs.map((e) => e.type);
    allEvents.push(...evTypes);
    outSteps.push({
      step: i + 1,
      ...(step.label ? { label: step.label } : {}),
      ...played,
      events: evTypes,
    });
    if (played.reached === false) {
      stopped = played.error
        ? `Error in step ${i + 1}: ${played.error.message} (${played.error.where})`
        : `Step ${i + 1} was not reached within ${played.frames} frames.`;
      break;
    }
  }

  const finalState = outSteps.at(-1)?.state ?? (await host.describe()).state ?? null;
  const endedBy = [...outSteps].reverse().find((s) => s.ended_by)?.ended_by ?? null;
  const snap = lookEnd ? await host.look(labelPrefix) : null;
  return {
    steps: outSteps,
    events: allEvents,
    final_state: finalState,
    ended_by: endedBy,
    stopped,
    picture: snap?.picture ?? null,
  };
}

function measureDivergence(runA, runB) {
  const minSteps = Math.min(runA.steps.length, runB.steps.length);
  let firstStep = null;
  const changedKeys = new Set();

  for (let i = 0; i < minSteps; i += 1) {
    const keys = diffStates(runA.steps[i].state, runB.steps[i].state);
    for (const k of keys) changedKeys.add(k);
    const evDiff = !statesEqual(runA.steps[i].events, runB.steps[i].events);
    if ((keys.length || evDiff) && firstStep === null) firstStep = i + 1;
  }
  for (const k of diffStates(runA.final_state, runB.final_state)) changedKeys.add(k);
  const eventsDiffer = !statesEqual(runA.events, runB.events);
  const diverged = changedKeys.size > 0 || eventsDiffer || runA.steps.length !== runB.steps.length;
  return {
    diverged,
    first_diverged_step: firstStep ?? (diverged ? minSteps + 1 : null),
    changed_keys: [...changedKeys].sort(),
    events_differ: eventsDiffer,
    intended_events: runA.events,
    alternative_events: runB.events,
  };
}

/**
 * Verifies reproducible start, intended vs. alternative input divergence, and optional recovery
 * on a real web game via ordinary controls.
 */
export async function verifyPlayability(projectDir, { spec, specFile, page, seed, variant, values, window: isVisible = false, serve = [] } = {}) {
  const loaded = loadSpec(projectDir, spec, specFile);
  const host = await openPlay(projectDir, { page, seed: seed ?? loaded.data?.seed ?? 7, variant, values, window: isVisible, serve });

  try {
    if (!host.canDrive) {
      const errors = host.errors();
      if (errors.length) throw new Error(`The game did not start: ${errors.join(" ")}`);
      throw new Error("The game did not call ludic.runGame(), so Ludic cannot run deterministic playability verification. Handbook: LUDIC-M09.");
    }

    const desc = await host.describe();
    const activeSeed = seed ?? loaded.data?.seed ?? 7;
    const plan = loaded.data ?? buildDefaultSpec(desc.actions);
    const problems = [];

    // 1. Reproducible starting state across two consecutive resets
    const start1 = await host.reset(activeSeed);
    const start2 = await host.reset(activeSeed);
    const startDiffKeys = diffStates(start1, start2);
    const reproducibleStart = startDiffKeys.length === 0;
    if (!reproducibleStart) {
      problems.push(`Non-reproducible starting state across resets with seed ${activeSeed}; differing keys: ${startDiffKeys.join(", ")}.`);
    }
    const startPic = await host.look("playability-start");

    // 2. Intended path
    await host.reset(activeSeed);
    const intendedRun = await runSequence(host, plan.intended.steps, "playability-intended");
    problems.push(...checkRunExpectations(intendedRun, plan.intended, "Intended run"));

    // 3. Alternative / refusal path from the exact same starting state
    await host.reset(activeSeed);
    const alternativeRun = await runSequence(host, plan.alternative.steps, "playability-alternative");
    problems.push(...checkRunExpectations(alternativeRun, plan.alternative, "Alternative run"));

    const divergence = measureDivergence(intendedRun, alternativeRun);
    if (!divergence.diverged) {
      problems.push("Intended and alternative player inputs produced identical game states and events — the game may be ignoring controls or playing a scripted sequence.");
    }

    // 4. Failure & recovery without reloading the browser
    let recovery = null;
    if (plan.recovery) {
      await host.reset(activeSeed);
      const failRun = await runSequence(host, plan.recovery.fail_steps, "playability-fail");
      const recoverRun = await runSequence(host, plan.recovery.recover_steps, "playability-recover");
      const recProblems = [];
      if (failRun.stopped) recProblems.push(`Recovery fail phase: ${failRun.stopped}`);
      for (const ev of plan.recovery.expect_fail_events || []) {
        if (!failRun.events.includes(ev)) recProblems.push(`Recovery fail phase: expected event "${ev}" did not occur.`);
      }
      if (recoverRun.stopped) recProblems.push(`Recovery phase: ${recoverRun.stopped}`);
      if (plan.recovery.expect_recover_ended_by && recoverRun.ended_by !== plan.recovery.expect_recover_ended_by) {
        recProblems.push(`Recovery phase: expected ended_by "${plan.recovery.expect_recover_ended_by}", got ${JSON.stringify(recoverRun.ended_by ?? null)}.`);
      }
      for (const ev of plan.recovery.expect_recover_events || []) {
        if (!recoverRun.events.includes(ev)) recProblems.push(`Recovery phase: expected event "${ev}" did not occur.`);
      }
      problems.push(...recProblems);
      recovery = {
        passed: recProblems.length === 0,
        fail: failRun,
        recover: recoverRun,
      };
    }

    await host.settle();
    const errors = host.errors();
    for (const err of errors) problems.push(err);
    const passed = problems.length === 0;

    return {
      schema_version: "1.0.0",
      kind: "ludic-playability",
      status: passed ? "passed" : "failed",
      passed,
      mode: loaded.mode,
      seed: activeSeed,
      evidence_kind: "scripted_capture",
      source: "bot",
      human_enjoyment_verified: false,
      build: describeBuild(projectDir, { variant: desc.variant, values: desc.values }),
      reproducible_start: { passed: reproducibleStart, differing_keys: startDiffKeys, state: start1 },
      intended: intendedRun,
      alternative: alternativeRun,
      divergence,
      recovery,
      pictures: {
        start: startPic.picture,
        intended: intendedRun.picture,
        alternative: alternativeRun.picture,
        ...(recovery ? { recovery_fail: recovery.fail.picture, recovery_ok: recovery.recover.picture } : {}),
      },
      errors,
      problems,
      limitations: [
        "Automated scripted capture verifies technical responsiveness, input divergence, and recovery only.",
        "Usability, game feel, and human enjoyment require unguided human playtesting (LUDIC-P11, LUDIC-M10).",
      ],
    };
  } finally {
    await host.close();
  }
}
