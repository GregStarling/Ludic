/**
 * Zero-Homework Continuous Taste Calibration (Phase 2 Playtable).
 * Silently commits a SHA-256 hashed AI prediction BEFORE each Blind Tasting Flight pick,
 * then reveals and scores it on the human's trusted pick using exact binomial odds (src/odds.mjs).
 * Stored privately beside ~/.ludic/taste.json (mode 0600, never inside any game project).
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { chanceOfAtLeast, hitsNeeded } from "./odds.mjs";
import { sha256, withFileLock, writeFileAtomic } from "./store.mjs";
import { tasteFile } from "./taste-file.mjs";

const VERSION = "1.0.0";
const MIN_TRIALS_FOR_AUTONOMY = 5;
const STALE_DAYS = 90;
const DAY_MS = 86_400_000;

export function calibrationFile() {
  return path.join(path.dirname(tasteFile()), "calibration.json");
}

function emptyCalibration() {
  return { schema_version: VERSION, pending: [], trials: [] };
}

function loadRaw() {
  const file = calibrationFile();
  if (!fs.existsSync(file)) return emptyCalibration();
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    return {
      schema_version: VERSION,
      pending: Array.isArray(parsed.pending) ? parsed.pending : [],
      trials: Array.isArray(parsed.trials) ? parsed.trials : [],
    };
  } catch {
    return emptyCalibration();
  }
}

function saveRaw(data) {
  const file = calibrationFile();
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  writeFileAtomic(file, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
}

function updateCalibration(change) {
  const file = calibrationFile();
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  return withFileLock(path.join(path.dirname(file), `.${path.basename(file)}.lock`), "the calibration file", () => {
    const data = loadRaw();
    const res = change(data);
    saveRaw(data);
    return res;
  });
}

/**
 * Commits an immutable pre-pick prediction for a Blind Tasting Flight.
 * Returns only the public commitment metadata (flight_id + prediction_hash) so the prediction
 * stays hidden until the human makes their blind choice.
 */
export function commitFlightPrediction({
  about = "feel",
  variants = [],
  predictedVariant,
  agent = "ludic-director",
  project = "",
  now = new Date().toISOString(),
} = {}) {
  const cleanVariants = [...new Set((variants || []).map((v) => String(v).trim()).filter(Boolean))];
  if (cleanVariants.length < 2) throw new Error("Calibration commit requires at least 2 variants.");
  const guess = String(predictedVariant || cleanVariants[0]).trim();
  if (!cleanVariants.includes(guess)) {
    throw new Error(`Predicted variant "${guess}" is not in flight variants (${cleanVariants.join(", ")}).`);
  }
  const flightId = `FLT-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`;
  const nonce = crypto.randomBytes(12).toString("hex");
  const predictionHash = sha256(`${flightId}:${guess}:${nonce}`);

  return updateCalibration((data) => {
    // Keep at most 40 recent uncommitted flights so abandoned tabs never bloat the file.
    data.pending = data.pending.slice(-39);
    const entry = {
      flight_id: flightId,
      about: String(about || "feel").trim().toLowerCase(),
      variants: cleanVariants,
      predicted_variant: guess,
      nonce,
      prediction_hash: predictionHash,
      agent: String(agent || "ludic-director").trim(),
      project: String(project || "").trim(),
      committed_at: now,
    };
    data.pending.push(entry);
    return {
      flight_id: entry.flight_id,
      about: entry.about,
      variants: entry.variants,
      prediction_hash: entry.prediction_hash,
      committed_at: entry.committed_at,
    };
  });
}

/**
 * Reveals and scores a previously committed flight prediction after a trusted human pick.
 * Returns null if no matching flight was committed beforehand.
 */
export function resolveFlightPrediction(flightId, chosenVariant, { now = new Date().toISOString() } = {}) {
  if (!flightId) return null;
  const chosen = String(chosenVariant || "").trim();
  if (!chosen) return null;

  return updateCalibration((data) => {
    const idx = data.pending.findIndex((p) => p.flight_id === flightId);
    if (idx < 0) return null;
    const [pending] = data.pending.splice(idx, 1);
    const recomputed = sha256(`${pending.flight_id}:${pending.predicted_variant}:${pending.nonce}`);
    const hashValid = recomputed === pending.prediction_hash;
    const hit = hashValid && pending.predicted_variant === chosen;
    const trial = {
      flight_id: pending.flight_id,
      about: pending.about,
      variants: pending.variants,
      chance_p: Number((1 / pending.variants.length).toFixed(4)),
      predicted_variant: pending.predicted_variant,
      chosen_variant: chosen,
      hit,
      hash_valid: hashValid,
      prediction_hash: pending.prediction_hash,
      agent: pending.agent,
      project: pending.project,
      committed_at: pending.committed_at,
      resolved_at: now,
    };
    data.trials.push(trial);
    return trial;
  });
}

/** Summarizes continuous calibration accuracy & binomial significance per topic (last 90 days). */
export function summarizeCalibration({ now = new Date().toISOString() } = {}) {
  const data = loadRaw();
  const cutoff = Date.parse(now) - STALE_DAYS * DAY_MS;
  const recent = data.trials.filter((t) => t.hash_valid !== false && Date.parse(t.resolved_at || t.committed_at) >= cutoff);

  const byTopic = {};
  for (const t of recent) {
    const topic = t.about || "feel";
    (byTopic[topic] ??= []).push(t);
  }

  const topics = {};
  for (const [topic, list] of Object.entries(byTopic)) {
    const n = list.length;
    const hits = list.filter((t) => t.hit).length;
    const avgP = list.reduce((acc, t) => acc + (Number(t.chance_p) || 0.5), 0) / n;
    const pValue = Number(chanceOfAtLeast(hits, n, avgP).toFixed(4));
    const needed = hitsNeeded(Math.max(n, MIN_TRIALS_FOR_AUTONOMY), { alpha: 0.05, p: avgP });
    const calibrated = n >= MIN_TRIALS_FOR_AUTONOMY && pValue <= 0.05;
    topics[topic] = {
      trials: n,
      hits,
      accuracy_pct: Math.round((hits / n) * 100),
      baseline_chance_pct: Math.round(avgP * 100),
      p_value: pValue,
      min_trials: MIN_TRIALS_FOR_AUTONOMY,
      hits_needed_at_current_n: needed,
      calibrated,
      status: calibrated ? "calibrated" : n < MIN_TRIALS_FOR_AUTONOMY ? "collecting" : "not_yet_calibrated",
    };
  }

  const totalTrials = recent.length;
  const totalHits = recent.filter((t) => t.hit).length;
  return {
    total_trials: totalTrials,
    total_hits: totalHits,
    accuracy_pct: totalTrials ? Math.round((totalHits / totalTrials) * 100) : null,
    pending_flights: data.pending.length,
    topics,
    recent_trials: recent.slice(-8).reverse(),
  };
}
