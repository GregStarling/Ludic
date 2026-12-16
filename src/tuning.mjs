/**
 * Ludic Tuning Config & Variant Lab Engine.
 * Manages declarative ludic.tuning.json files, bounds validation, A/B diffs, and winner promotion.
 */

import fs from "node:fs";
import path from "node:path";
import { addDecision, getStatePath } from "./state.mjs";

export const TUNING_GENRE_PRESETS = {
  action: {
    schema_version: "1.0.0",
    game: "Action Toy",
    active_variant: "A",
    params: {
      moveSpeed: { label: "Move Speed", group: "Movement", min: 80, max: 700, step: 10, default: 320, unit: "px/s" },
      acceleration: { label: "Acceleration", group: "Movement", min: 200, max: 4000, step: 50, default: 2200, unit: "px/s^2" },
      deceleration: { label: "Deceleration", group: "Movement", min: 200, max: 4000, step: 50, default: 2600, unit: "px/s^2" },
      jumpVelocity: { label: "Jump Velocity", group: "Jump", min: 200, max: 900, step: 10, default: 520, unit: "px/s" },
      gravity: { label: "Gravity", group: "Jump", min: 400, max: 3000, step: 25, default: 1450, unit: "px/s^2" },
      coyoteTimeMs: { label: "Coyote Time", group: "Responsiveness", min: 0, max: 250, step: 5, default: 110, unit: "ms" },
      jumpBufferMs: { label: "Jump Buffer", group: "Responsiveness", min: 0, max: 250, step: 5, default: 120, unit: "ms" },
      hitstopMs: { label: "Hitstop", group: "Impact", min: 0, max: 160, step: 5, default: 45, unit: "ms" },
      screenShakeScale: { label: "Screen Shake", group: "Impact", min: 0, max: 2, step: 0.1, default: 0.6, unit: "x" },
      retryDelayMs: { label: "Retry Delay", group: "Loop", min: 0, max: 2000, step: 50, default: 250, unit: "ms" },
    },
    variants: {
      A: { moveSpeed: 340, acceleration: 2600, deceleration: 3000, jumpVelocity: 540, gravity: 1600, coyoteTimeMs: 120, jumpBufferMs: 130 },
      B: { moveSpeed: 290, acceleration: 1500, deceleration: 1700, jumpVelocity: 560, gravity: 1350, hitstopMs: 70, screenShakeScale: 0.9 },
      C: { moveSpeed: 360, acceleration: 1200, deceleration: 950, jumpVelocity: 490, gravity: 1050, coyoteTimeMs: 160, jumpBufferMs: 160 },
    },
  },
  general: {
    schema_version: "1.0.0",
    game: "Ludic Toy",
    active_variant: "A",
    params: {
      moveSpeed: { label: "Primary Speed", group: "Core", min: 50, max: 800, step: 10, default: 280, unit: "px/s" },
      acceleration: { label: "Responsiveness", group: "Core", min: 200, max: 4000, step: 50, default: 1800, unit: "px/s^2" },
      actionCooldownMs: { label: "Action Cooldown", group: "Timing", min: 0, max: 1500, step: 25, default: 225, unit: "ms" },
      hitstopMs: { label: "Impact Pause", group: "Impact", min: 0, max: 160, step: 5, default: 40, unit: "ms" },
      screenShakeScale: { label: "Screen Shake", group: "Impact", min: 0, max: 2, step: 0.1, default: 0.5, unit: "x" },
      retryDelayMs: { label: "Retry Delay", group: "Loop", min: 0, max: 2000, step: 50, default: 200, unit: "ms" },
    },
    variants: {
      A: { moveSpeed: 300, acceleration: 2200, actionCooldownMs: 175 },
      B: { moveSpeed: 250, acceleration: 1400, actionCooldownMs: 275, hitstopMs: 65 },
      C: { moveSpeed: 340, acceleration: 1100, actionCooldownMs: 125, hitstopMs: 20 },
    },
  },
  puzzle: {
    schema_version: "1.0.0",
    game: "Puzzle Toy",
    active_variant: "A",
    params: {
      stepDurationMs: { label: "Step Transition", group: "Feel", min: 40, max: 450, step: 10, default: 140, unit: "ms" },
      inputBufferMs: { label: "Input Queue", group: "Responsiveness", min: 0, max: 300, step: 10, default: 120, unit: "ms" },
      undoSpeedMs: { label: "Undo Speed", group: "Loop", min: 20, max: 300, step: 10, default: 80, unit: "ms" },
      hintDelayMs: { label: "Nudge Delay", group: "Clarity", min: 0, max: 20000, step: 500, default: 6000, unit: "ms" },
      retryDelayMs: { label: "Reset Delay", group: "Loop", min: 0, max: 1500, step: 50, default: 150, unit: "ms" },
    },
    variants: {
      A: { stepDurationMs: 110, inputBufferMs: 140, undoSpeedMs: 60 },
      B: { stepDurationMs: 180, inputBufferMs: 100, undoSpeedMs: 110 },
      C: { stepDurationMs: 80, inputBufferMs: 180, undoSpeedMs: 40 },
    },
  },
  strategy: {
    schema_version: "1.0.0",
    game: "Strategy Prototype",
    active_variant: "A",
    params: {
      startingResources: { label: "Starting Resources", group: "Economy", min: 1, max: 100, step: 1, default: 12, unit: "units" },
      actionCost: { label: "Primary Action Cost", group: "Economy", min: 1, max: 25, step: 1, default: 3, unit: "units" },
      turnLimit: { label: "Turn Limit", group: "Pacing", min: 3, max: 50, step: 1, default: 12, unit: "turns" },
      enemyAggression: { label: "Enemy Pressure", group: "Difficulty", min: 0.2, max: 3, step: 0.1, default: 1.0, unit: "x" },
      animationSpeed: { label: "Turn Anim Speed", group: "Feel", min: 0.5, max: 4, step: 0.25, default: 1.5, unit: "x" },
    },
    variants: {
      A: { startingResources: 12, actionCost: 3, enemyAggression: 1.0 },
      B: { startingResources: 8, actionCost: 2, enemyAggression: 1.3 },
      C: { startingResources: 16, actionCost: 4, enemyAggression: 0.8 },
    },
  },
};

export function validateTuningConfig(config) {
  const errors = [];
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    return { valid: false, errors: ["Tuning config must be a JSON object."] };
  }
  for (const field of ["schema_version", "game", "active_variant", "params", "variants"]) {
    if (!(field in config)) {
      errors.push(`Missing required tuning field "${field}".`);
    }
  }
  if (config.schema_version && config.schema_version !== "1.0.0") {
    errors.push(`Unsupported tuning schema_version "${config.schema_version}" (expected "1.0.0").`);
  }
  if (typeof config.game !== "string" || !config.game.trim()) {
    errors.push("game must be a non-empty string.");
  }

  const params = config.params;
  if (!params || typeof params !== "object" || Array.isArray(params)) {
    errors.push("params must be an object map.");
  } else {
    for (const [key, def] of Object.entries(params)) {
      if (!def || typeof def !== "object") {
        errors.push(`Param "${key}" must be an object.`);
        continue;
      }
      for (const req of ["label", "group", "min", "max", "step", "default"]) {
        if (def[req] === undefined || def[req] === null || def[req] === "") {
          errors.push(`Param "${key}" missing required field "${req}".`);
        }
      }
      for (const numKey of ["min", "max", "step", "default"]) {
        if (typeof def[numKey] !== "number" || Number.isNaN(def[numKey]) || !Number.isFinite(def[numKey])) {
          errors.push(`Param "${key}.${numKey}" must be a finite number.`);
        }
      }
      if (typeof def.step === "number" && def.step <= 0) {
        errors.push(`Param "${key}.step" must be > 0 (got ${def.step}).`);
      }
      if (typeof def.min === "number" && typeof def.max === "number" && def.min > def.max) {
        errors.push(`Param "${key}" has min (${def.min}) > max (${def.max}).`);
      }
      if (
        typeof def.default === "number" &&
        typeof def.min === "number" &&
        typeof def.max === "number" &&
        (def.default < def.min || def.default > def.max)
      ) {
        errors.push(`Param "${key}.default" (${def.default}) is outside [${def.min}, ${def.max}].`);
      }
    }
  }

  const variants = config.variants;
  if (!variants || typeof variants !== "object" || Array.isArray(variants)) {
    errors.push("variants must be an object map.");
  } else if (params && typeof params === "object") {
    for (const [variantName, overrides] of Object.entries(variants)) {
      if (!overrides || typeof overrides !== "object" || Array.isArray(overrides)) {
        errors.push(`Variant "${variantName}" must be an object.`);
        continue;
      }
      for (const [paramKey, val] of Object.entries(overrides)) {
        if (!(paramKey in params)) {
          errors.push(`Variant "${variantName}" references undeclared param "${paramKey}".`);
          continue;
        }
        if (typeof val !== "number" || Number.isNaN(val) || !Number.isFinite(val)) {
          errors.push(`Variant "${variantName}.${paramKey}" must be a finite number.`);
          continue;
        }
        const def = params[paramKey];
        if (val < def.min || val > def.max) {
          errors.push(
            `Variant "${variantName}.${paramKey}" value ${val} is outside [${def.min}, ${def.max}].`
          );
        }
      }
    }
    if (
      typeof config.active_variant === "string" &&
      config.active_variant !== "default" &&
      !(config.active_variant in variants)
    ) {
      errors.push(`active_variant "${config.active_variant}" does not exist in variants (or "default").`);
    }
  }

  return { valid: errors.length === 0, errors };
}

export function resolveTuningPath(fileOrProjectDir) {
  const abs = path.resolve(fileOrProjectDir || ".");
  if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
    return abs;
  }
  const inLudic = path.join(abs, "ludic", "ludic.tuning.json");
  if (fs.existsSync(inLudic)) return inLudic;
  const inRoot = path.join(abs, "ludic.tuning.json");
  if (fs.existsSync(inRoot)) return inRoot;
  return inLudic;
}

export function loadTuningConfig(fileOrProjectDir) {
  const filePath = resolveTuningPath(fileOrProjectDir);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Tuning config not found at ${filePath}. Run "ludic tuning-init" first.`);
  }
  const config = JSON.parse(fs.readFileSync(filePath, "utf8"));
  const check = validateTuningConfig(config);
  if (!check.valid) {
    throw new Error(`Invalid tuning config at ${filePath}: ${check.errors.join("; ")}`);
  }
  return { path: filePath, config };
}

export function initTuningConfig(projectDir, { genre = "action", game, overwrite = false } = {}) {
  const absDir = path.resolve(projectDir || ".");
  const destPath = path.join(absDir, "ludic", "ludic.tuning.json");
  if (fs.existsSync(destPath) && !overwrite) {
    const existing = loadTuningConfig(destPath);
    return { path: destPath, config: existing.config, created: false, preserved: true };
  }
  const base = TUNING_GENRE_PRESETS[genre] || TUNING_GENRE_PRESETS.general;
  const cloned = JSON.parse(JSON.stringify(base));
  if (game && String(game).trim()) {
    cloned.game = String(game).trim();
  } else {
    cloned.game = path.basename(absDir) || cloned.game;
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, JSON.stringify(cloned, null, 2) + "\n", "utf8");
  return { path: destPath, config: cloned, created: true, preserved: false };
}

export function resolveVariantValues(config, variantName) {
  const check = validateTuningConfig(config);
  if (!check.valid) {
    throw new Error(`Invalid tuning config: ${check.errors.join("; ")}`);
  }
  if (variantName !== "default" && !(variantName in config.variants)) {
    throw new Error(`Unknown variant "${variantName}". Available: default, ${Object.keys(config.variants).join(", ")}`);
  }
  const overrides = variantName === "default" ? {} : config.variants[variantName];
  const resolved = {};
  for (const [key, def] of Object.entries(config.params)) {
    resolved[key] = key in overrides ? overrides[key] : def.default;
  }
  return resolved;
}

export function diffVariants(config, variantA = "default", variantB = "A") {
  const valsA = resolveVariantValues(config, variantA);
  const valsB = resolveVariantValues(config, variantB);
  const changes = [];
  for (const [key, def] of Object.entries(config.params)) {
    const from = valsA[key];
    const to = valsB[key];
    if (from !== to) {
      const delta = Number((to - from).toFixed(4));
      const pctChange = from !== 0 ? Number((((to - from) / Math.abs(from)) * 100).toFixed(1)) : null;
      changes.push({
        key,
        label: def.label,
        group: def.group,
        unit: def.unit || "",
        from,
        to,
        delta,
        pct_change: pctChange,
      });
    }
  }
  return {
    variantA,
    variantB,
    changed_count: changes.length,
    changes,
  };
}

export function promoteVariant(fileOrProjectDir, variantName, { rationale = "", experimentId = "" } = {}) {
  const { path: filePath, config } = loadTuningConfig(fileOrProjectDir);
  if (!variantName || !(variantName in config.variants)) {
    throw new Error(
      `Cannot promote unknown variant "${variantName}". Available variants: ${Object.keys(config.variants).join(", ")}`
    );
  }
  const diff = diffVariants(config, "default", variantName);
  const overrides = config.variants[variantName];
  for (const [key, val] of Object.entries(overrides)) {
    if (config.params[key]) {
      config.params[key].default = val;
    }
  }
  config.active_variant = "default";

  const check = validateTuningConfig(config);
  if (!check.valid) {
    throw new Error(`Promoted config invalid: ${check.errors.join("; ")}`);
  }
  fs.writeFileSync(filePath, JSON.stringify(config, null, 2) + "\n", "utf8");

  // Infer project root from ludic/ludic.tuning.json or direct dir
  const parentDir = path.dirname(filePath);
  const projectDir = path.basename(parentDir) === "ludic" ? path.dirname(parentDir) : parentDir;
  let decisionRecord = null;
  if (fs.existsSync(getStatePath(projectDir))) {
    const summaryChanges = diff.changes.map((c) => `${c.key}: ${c.from} -> ${c.to}`).join(", ") || "no parameter deltas";
    const { record } = addDecision(projectDir, {
      title: `Promote tuning variant "${variantName}" to defaults`,
      decision: `Promoted variant "${variantName}" (${summaryChanges}).`,
      rationale:
        rationale ||
        (experimentId
          ? `Winner of Ludic Lab experiment ${experimentId}.`
          : `Promoted from ludic.tuning.json variant "${variantName}".`),
      status: "accepted",
    });
    decisionRecord = record;
  }

  return {
    path: filePath,
    promoted_variant: variantName,
    diff,
    decision_record: decisionRecord,
    config,
  };
}
