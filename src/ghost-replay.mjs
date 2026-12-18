/**
 * Time-Travel Ghost Replays (Phase 2 Playtable).
 * Deterministically replays identical input sequences through rules.mjs across all variants
 * in ludic.tuning.json (default, A, B, C) to visualize counterfactual trajectories side by side.
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadTuningConfig, resolveVariantValues } from "./tuning.mjs";
import { resolveTuningPath } from "./tuning-path.mjs";

const MAX_FRAMES = 420;
const num = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
const cleanRect = (r) => (r && typeof r === "object" ? { x: num(r.x), y: num(r.y), w: Math.max(0, num(r.w)), h: Math.max(0, num(r.h)) } : null);

/** Strips arbitrary strings/fields from rules.mjs LEVEL so Studio SVG rendering only ever sees finite numbers. */
function sanitizeLevel(raw) {
  const width = Math.max(100, Math.min(4000, num(raw?.width, 800)));
  const height = Math.max(100, Math.min(4000, num(raw?.height, 420)));
  const cols = Number.isInteger(raw?.cols) && raw.cols > 0 ? raw.cols : null;
  const rows = Number.isInteger(raw?.rows) && raw.rows > 0 ? raw.rows : null;
  const out = { width, height, ...(cols && rows ? { cols, rows } : {}) };
  if (Array.isArray(raw?.platforms)) out.platforms = raw.platforms.map(cleanRect).filter(Boolean);
  if (Array.isArray(raw?.hazards)) out.hazards = raw.hazards.map(cleanRect).filter(Boolean);
  if (raw?.barrier) out.barrier = cleanRect(raw.barrier);
  if (raw?.goal && typeof raw.goal === "object") {
    const g = raw.goal;
    out.goal = g.r !== undefined
      ? { x: num(g.x), y: num(g.y), r: Math.max(1, num(g.r, 20)) }
      : { x: num(g.x), y: num(g.y), w: Math.max(1, num(g.w, 32)), h: Math.max(1, num(g.h, 56)) };
  }
  return out;
}

/** Extracts normalized 2D coordinates (x, y) from any Ludic rules.mjs world object. */
function readActorPos(world, level) {
  const actor = world.player || world.orb || world.actor || null;
  if (!actor || typeof actor.x !== "number" || typeof actor.y !== "number") return null;
  // Grid-based games (small integer tile coords like tactical-grid) scale cleanly into canvas pixel space
  if (level?.cols && level?.rows) {
    const cell = 64;
    const ox = 208;
    const oy = 50;
    return { x: ox + actor.x * cell + cell / 2, y: oy + actor.y * cell + cell / 2 };
  }
  const w = Number(actor.w || 0);
  const h = Number(actor.h || 0);
  return { x: Number((actor.x + w / 2).toFixed(1)), y: Number((actor.y + h / 2).toFixed(1)) };
}

/** Builds a representative input sequence tailored to the detected rules.mjs shape when no recording is supplied. */
function defaultSequenceFor(world, level) {
  if (level?.platforms) {
    // Platformer: run right to edge, jump late (tests coyote time / jump velocity / gravity!)
    return [
      { frames: 42, input: { direction: 1, jump: false } },
      { frames: 1, input: { direction: 1, jump: true } },
      { frames: 95, input: { direction: 1, jump: false } },
    ];
  }
  if (level?.hazards) {
    // Top-down arena: move right toward hazard, dash through, continue to beacon
    return [
      { frames: 52, input: { dx: 1, dy: 0, dash: false } },
      { frames: 1, input: { dx: 1, dy: 0, dash: true } },
      { frames: 55, input: { dx: 1, dy: -0.25, dash: false } },
      { frames: 1, input: { dx: 1, dy: 0, dash: true } },
      { frames: 70, input: { dx: 1, dy: 0.2, dash: false } },
    ];
  }
  if (level?.barrier) {
    // Physics ripple sandbox: pulse diagonally up-right around barrier, then right toward goal
    return [
      { frames: 1, input: { nudgeX: 0.75, nudgeY: -0.65 } },
      { frames: 35, input: {} },
      { frames: 1, input: { nudgeX: 0.95, nudgeY: -0.2 } },
      { frames: 40, input: {} },
      { frames: 1, input: { nudgeX: 0.9, nudgeY: 0.45 } },
      { frames: 80, input: {} },
    ];
  }
  if (level?.cols && level?.rows) {
    // Tactical grid: step right, sidestep up, advance across sentinel lane, step down to goal
    return [
      { frames: 1, input: { dx: 1, dy: 0 } },
      { frames: 14, input: {} },
      { frames: 1, input: { dx: 0, dy: -1 } },
      { frames: 14, input: {} },
      { frames: 1, input: { dx: 1, dy: 0 } },
      { frames: 14, input: {} },
      { frames: 1, input: { dx: 1, dy: 0 } },
      { frames: 14, input: {} },
      { frames: 1, input: { dx: 1, dy: 0 } },
      { frames: 14, input: {} },
      { frames: 1, input: { dx: 1, dy: 0 } },
      { frames: 14, input: {} },
      { frames: 1, input: { dx: 0, dy: 1 } },
      { frames: 14, input: {} },
    ];
  }
  return [
    { frames: 45, input: { direction: 1, dx: 1, nudgeX: 1 } },
    { frames: 1, input: { direction: 1, jump: true, dash: true } },
    { frames: 80, input: { direction: 1, dx: 1 } },
  ];
}

function normalizeStepInput(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out = { ...raw };
  if ("move" in raw && !("direction" in raw)) out.direction = Number(raw.move) || 0;
  if ("move_x" in raw && !("dx" in raw)) out.dx = Number(raw.move_x) || 0;
  if ("move_y" in raw && !("dy" in raw)) out.dy = Number(raw.move_y) || 0;
  if ("nudge_x" in raw && !("nudgeX" in raw)) out.nudgeX = Number(raw.nudge_x) || 0;
  if ("nudge_y" in raw && !("nudgeY" in raw)) out.nudgeY = Number(raw.nudge_y) || 0;
  if ("pulse_x" in raw && "pulse_y" in raw && Number(raw.pulse_x) >= 0 && Number(raw.pulse_y) >= 0) {
    if (!("pulseX" in raw)) out.pulseX = Number(raw.pulse_x);
    if (!("pulseY" in raw)) out.pulseY = Number(raw.pulse_y);
  }
  if ("jump" in out) out.jump = Boolean(out.jump);
  if ("dash" in out) out.dash = Boolean(out.dash);
  return out;
}

function expandSteps(steps, { edgeTrigger = false } = {}) {
  const frames = [];
  let prevJump = false;
  let prevDash = false;
  for (const s of steps || []) {
    if (!s || typeof s !== "object") continue;
    const count = Math.max(1, Math.min(200, Math.floor(Number(s.frames) || 1)));
    const inp = normalizeStepInput(s.input || s.inputs || {});
    for (let i = 0; i < count && frames.length < MAX_FRAMES; i += 1) {
      if (edgeTrigger) {
        const frameInp = { ...inp };
        const curJump = Boolean(inp.jump);
        const curDash = Boolean(inp.dash);
        if ("jump" in frameInp) frameInp.jump = curJump && !prevJump;
        if ("dash" in frameInp) frameInp.dash = curDash && !prevDash;
        prevJump = curJump;
        prevDash = curDash;
        frames.push(frameInp);
      } else {
        frames.push(inp);
      }
    }
  }
  return frames;
}

/**
 * Computes counterfactual ghost trajectories across tuning variants for a Ludic web toy.
 * Never mutates project files.
 */
export async function computeGhostReplay(projectDir, { steps = null, variants = null, source = null } = {}) {
  const absDir = path.resolve(projectDir || ".");
  const rulesPath = path.join(absDir, "rules.mjs");
  const tuningPath = resolveTuningPath(absDir);
  if (!fs.existsSync(rulesPath)) {
    return { supported: false, reason: "Ghost Replay requires a pure rules.mjs module (included in all Ludic web starter toys)." };
  }
  if (!fs.existsSync(tuningPath)) {
    return { supported: false, reason: "No ludic.tuning.json found to compare variants." };
  }
  const realRoot = fs.realpathSync.native(absDir);
  const realRules = fs.realpathSync.native(rulesPath);
  if (realRules !== realRoot && !realRules.startsWith(realRoot + path.sep)) {
    throw new Error("rules.mjs links outside this project, so Ghost Replay refused to load it.");
  }
  const realTuning = fs.realpathSync.native(tuningPath);
  if (realTuning !== realRoot && !realTuning.startsWith(realRoot + path.sep)) {
    throw new Error("ludic.tuning.json links outside this project, so Ghost Replay refused to load it.");
  }

  const { config } = loadTuningConfig(realTuning);
  const requestedVariants = Array.isArray(variants) ? [...new Set(variants.map((v) => String(v || "").trim()).filter(Boolean))].slice(0, 8) : [];
  const variantNames = requestedVariants.length
    ? requestedVariants
    : Object.keys(config.variants || {}).length
      ? Object.keys(config.variants).slice(0, 8)
      : ["default"];

  // Cache-busting query ensures live edits to rules.mjs are picked up immediately
  const stat = fs.statSync(realRules);
  const mod = await import(`${pathToFileURL(realRules).href}?t=${stat.mtimeMs}`);
  if (typeof mod.createWorld !== "function") {
    return { supported: false, reason: "rules.mjs does not export createWorld(getParam)." };
  }

  const level = sanitizeLevel(mod.LEVEL);
  const probeWorld = mod.createWorld((k, f) => config.params?.[k]?.default ?? f);
  const usingCustomSteps = Array.isArray(steps) && steps.length > 0;
  const rawSteps = usingCustomSteps ? steps : defaultSequenceFor(probeWorld, level);
  const resolvedSource = source || (usingCustomSteps ? "recorded" : "benchmark");
  const frameInputs = expandSteps(rawSteps, { edgeTrigger: usingCustomSteps });

  const runs = [];
  for (const vName of variantNames) {
    const values = resolveVariantValues(config, vName);
    const world = mod.createWorld((k, f) => values[k] ?? f);
    const points = [];
    const milestones = [];
    let outcome = "in_progress";
    let endFrame = frameInputs.length;

    const startPos = readActorPos(world, level);
    if (startPos) points.push({ f: 0, ...startPos });

    for (let f = 1; f <= frameInputs.length; f += 1) {
      const events = world.step(frameInputs[f - 1]) || [];
      const pos = readActorPos(world, level);
      if (pos && (f % 2 === 0 || events.length > 0 || f === frameInputs.length)) {
        points.push({ f, ...pos });
      }
      for (const ev of events) {
        if (pos) milestones.push({ f, event: ev, ...pos });
      }
      if (events.includes("win")) {
        outcome = "win";
        endFrame = f;
        break;
      }
      if (events.includes("fail")) {
        outcome = "fail";
        endFrame = f;
        break;
      }
    }

    const summary =
      outcome === "win"
        ? `Reached goal in ${(endFrame / 60).toFixed(2)}s (${endFrame} frames)`
        : outcome === "fail"
          ? `Failed at ${(endFrame / 60).toFixed(2)}s (frame ${endFrame})`
          : `Still alive after ${(endFrame / 60).toFixed(2)}s`;

    runs.push({
      variant: vName,
      outcome,
      end_frame: endFrame,
      summary,
      points,
      milestones,
    });
  }

  const winners = runs.filter((r) => r.outcome === "win").map((r) => r.variant);
  const headline =
    winners.length === runs.length
      ? `All ${runs.length} variants cleared the sequence — compare arc speed & shape below.`
      : winners.length > 0
        ? `Exact same inputs succeeded in ${winners.map((w) => `Variant ${w}`).join(", ")} and missed in ${runs.filter((r) => r.outcome !== "win").map((r) => `Variant ${r.variant}`).join(", ")}.`
        : "None of the variants reached the goal on this input sequence — tweak parameters or record a closer attempt.";

  return {
    supported: true,
    source: resolvedSource,
    width: level.width || 800,
    height: level.height || 420,
    level,
    total_frames: frameInputs.length,
    headline,
    runs,
  };
}
