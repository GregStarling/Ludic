/**
 * Ludic Scorecard deterministic evaluator.
 * - Preserves 10 canonical dimensions and general weights (sum = 100).
 * - Supports genre-specific weighting and justified exclusions.
 * - Separates evidence tracks and confidence from numeric scores.
 * - Never counts "untested" as 0; distinguishes "untested" from "inapplicable".
 * - Enforces critical weakness overrides on top-line recommendations.
 * - Says how much of the score rests on people, and gives no top verdict when that is too little.
 */

/** The share of the scored weight that must rest on human evidence before a game can be called a strong candidate. */
export const MIN_HUMAN_SHARE_PCT = 50;
const HUMAN_TRACKS = ["human_playtest", "behavioral_observed"];

export const SCORECARD_DIMENSIONS = [
  { key: "core_interaction", label: "Core interaction", defaultWeight: 20 },
  { key: "meaningful_decisions", label: "Meaningful decisions", defaultWeight: 15 },
  { key: "mastery", label: "Mastery", defaultWeight: 15 },
  { key: "game_feel", label: "Game feel", defaultWeight: 10 },
  { key: "clarity", label: "Clarity", defaultWeight: 10 },
  { key: "replayability", label: "Replayability", defaultWeight: 10 },
  { key: "emergent_depth", label: "Emergent depth", defaultWeight: 5 },
  { key: "emotional_pacing", label: "Emotional pacing", defaultWeight: 5 },
  { key: "failure_quality", label: "Failure quality", defaultWeight: 5 },
  { key: "distinctiveness", label: "Distinctiveness", defaultWeight: 5 },
];

export const GENRE_WEIGHT_PRESETS = {
  general: {
    core_interaction: 20,
    meaningful_decisions: 15,
    mastery: 15,
    game_feel: 10,
    clarity: 10,
    replayability: 10,
    emergent_depth: 5,
    emotional_pacing: 5,
    failure_quality: 5,
    distinctiveness: 5,
  },
  action: {
    core_interaction: 20,
    meaningful_decisions: 10,
    mastery: 15,
    game_feel: 20,
    clarity: 10,
    replayability: 5,
    emergent_depth: 5,
    emotional_pacing: 5,
    failure_quality: 5,
    distinctiveness: 5,
  },
  strategy: {
    core_interaction: 15,
    meaningful_decisions: 25,
    mastery: 15,
    game_feel: 5,
    clarity: 10,
    replayability: 10,
    emergent_depth: 10,
    emotional_pacing: 0,
    failure_quality: 5,
    distinctiveness: 5,
  },
  puzzle: {
    core_interaction: 20,
    meaningful_decisions: 20,
    mastery: 15,
    game_feel: 5,
    clarity: 15,
    replayability: 5,
    emergent_depth: 5,
    emotional_pacing: 5,
    failure_quality: 5,
    distinctiveness: 5,
  },
  narrative: {
    core_interaction: 15,
    meaningful_decisions: 20,
    mastery: 0,
    game_feel: 5,
    clarity: 15,
    replayability: 5,
    emergent_depth: 0,
    emotional_pacing: 25,
    failure_quality: 5,
    distinctiveness: 10,
  },
  simulation: {
    core_interaction: 15,
    meaningful_decisions: 20,
    mastery: 15,
    game_feel: 5,
    clarity: 10,
    replayability: 10,
    emergent_depth: 15,
    emotional_pacing: 0,
    failure_quality: 5,
    distinctiveness: 5,
  },
  cozy: {
    core_interaction: 25,
    meaningful_decisions: 10,
    mastery: 5,
    game_feel: 15,
    clarity: 10,
    replayability: 10,
    emergent_depth: 5,
    emotional_pacing: 10,
    failure_quality: 0,
    distinctiveness: 10,
  },
};

export const EVIDENCE_TRACKS = [
  "ai_design",
  "designer_judgment",
  "automated_technical",
  "human_playtest",
  "behavioral_observed",
];

function validateWeights(weights) {
  let sum = 0;
  for (const dim of SCORECARD_DIMENSIONS) {
    const val = weights[dim.key];
    if (typeof val !== "number" || Number.isNaN(val) || val < 0) {
      throw new Error(`Invalid weight for dimension "${dim.key}": ${val}`);
    }
    sum += val;
  }
  if (Math.abs(sum - 100) > 0.001) {
    throw new Error(`Scorecard weights must sum to 100 (got ${sum}).`);
  }
}

export function resolveWeights(genrePreset = "general", customWeights = null) {
  if (customWeights) {
    const merged = { ...GENRE_WEIGHT_PRESETS.general, ...customWeights };
    validateWeights(merged);
    return merged;
  }
  const preset = GENRE_WEIGHT_PRESETS[genrePreset];
  if (!preset) {
    throw new Error(
      `Unknown genre_preset "${genrePreset}". Valid presets: ${Object.keys(GENRE_WEIGHT_PRESETS).join(", ")}`
    );
  }
  validateWeights(preset);
  return { ...preset };
}

/**
 * `playtests` lists what may be cited as evidence about people: the IDs and bundles of the project's confirmed playtests.
 * With it, a dimension that claims human evidence counts as such only when its evidence_ref names one. Without it nobody
 * checked. `unconfirmed` lists the playtest notes that no person confirmed, so the result can name them.
 */
export function evaluateScorecard(input, { playtests, unconfirmed = [] } = {}) {
  if (!input || typeof input !== "object") {
    throw new Error("Scorecard input must be an object.");
  }
  const genrePreset = input.genre_preset || "general";
  const weights = resolveWeights(genrePreset, input.custom_weights || null);
  const dimensionsInput = input.dimensions || {};

  let applicableWeight = 0;
  let evaluatedWeight = 0;
  let weightedSum = 0;
  let untestedWeight = 0;
  let inapplicableWeight = 0;

  const untestedDimensions = [];
  const inapplicableDimensions = [];
  const scoredDimensions = [];
  const contradictions = [];
  const unbacked = [];
  const notConfirmed = [];
  let humanWeight = 0;

  const trackStats = Object.fromEntries(
    EVIDENCE_TRACKS.map((t) => [t, { count: 0, weight: 0, weightedSum: 0, average: null }])
  );

  for (const dim of SCORECARD_DIMENSIONS) {
    const entry = dimensionsInput[dim.key];
    if (!entry || typeof entry !== "object") {
      throw new Error(`Missing scorecard dimension "${dim.key}".`);
    }
    const weight = weights[dim.key];
    const status = entry.status;

    if (!["scored", "untested", "inapplicable"].includes(status)) {
      throw new Error(`Invalid status "${status}" on dimension "${dim.key}".`);
    }

    if (status === "inapplicable" || weight === 0) {
      inapplicableWeight += weight;
      inapplicableDimensions.push({
        key: dim.key,
        label: dim.label,
        weight,
        rationale: entry.rationale || "Marked inapplicable",
      });
      continue;
    }

    applicableWeight += weight;

    if (status === "untested") {
      untestedWeight += weight;
      untestedDimensions.push({
        key: dim.key,
        label: dim.label,
        weight,
        rationale: entry.rationale || "Not yet evaluated",
      });
      continue;
    }

    if (typeof entry.score !== "number" || entry.score < 0 || entry.score > 10) {
      throw new Error(`Scored dimension "${dim.key}" requires numeric score 0..10 (got ${entry.score}).`);
    }
    if (!EVIDENCE_TRACKS.includes(entry.evidence_track)) {
      throw new Error(
        `Scored dimension "${dim.key}" requires valid evidence_track (${EVIDENCE_TRACKS.join(", ")}).`
      );
    }

    evaluatedWeight += weight;
    weightedSum += entry.score * weight;

    if (HUMAN_TRACKS.includes(entry.evidence_track)) {
      const cited = String(entry.evidence_ref ?? "").split(",").map((ref) => ref.trim());
      if (!playtests || cited.some((ref) => playtests.includes(ref))) humanWeight += weight;
      else if (cited.some((ref) => unconfirmed.includes(ref))) notConfirmed.push(...cited.filter((ref) => unconfirmed.includes(ref)));
      else unbacked.push(dim.label);
    }

    const track = trackStats[entry.evidence_track];
    track.count += 1;
    track.weight += weight;
    track.weightedSum += entry.score * weight;

    if (
      typeof entry.ai_score === "number" &&
      typeof entry.human_score === "number" &&
      Math.abs(entry.ai_score - entry.human_score) >= 3
    ) {
      contradictions.push({
        dimension: dim.key,
        label: dim.label,
        ai_score: entry.ai_score,
        human_score: entry.human_score,
        delta: Number((entry.human_score - entry.ai_score).toFixed(2)),
      });
    }

    scoredDimensions.push({
      key: dim.key,
      label: dim.label,
      weight,
      score: entry.score,
      evidence_track: entry.evidence_track,
      evidence_quality: entry.evidence_quality || "medium",
      confidence: entry.confidence || "medium",
      rationale: entry.rationale || "",
    });
  }

  for (const t of EVIDENCE_TRACKS) {
    if (trackStats[t].weight > 0) {
      trackStats[t].average = Number((trackStats[t].weightedSum / trackStats[t].weight).toFixed(2));
    }
    delete trackStats[t].weightedSum;
  }

  const normalizedScore = evaluatedWeight > 0 ? Number((weightedSum / evaluatedWeight).toFixed(2)) : null;
  const coveragePct =
    applicableWeight > 0 ? Number(((evaluatedWeight / applicableWeight) * 100).toFixed(1)) : 0;

  const criticalWeaknesses = Array.isArray(input.critical_weaknesses) ? [...input.critical_weaknesses] : [];
  const coreEntry = scoredDimensions.find((d) => d.key === "core_interaction");
  if (coreEntry && coreEntry.score < 4 && !criticalWeaknesses.some((c) => c.dimension === "core_interaction")) {
    criticalWeaknesses.push({
      id: "AUTO-CW-CORE",
      severity: "P0",
      dimension: "core_interaction",
      summary: `Core interaction scored ${coreEntry.score}/10 (< 4.0); weak core interaction overrides aggregate score.`,
    });
  }

  const hasHumanEvidence = humanWeight > 0;
  const humanSharePct = evaluatedWeight > 0 ? Number(((humanWeight / evaluatedWeight) * 100).toFixed(1)) : 0;

  const overrideReasons = [];
  if (criticalWeaknesses.some((w) => w.severity === "P0")) {
    overrideReasons.push("P0 critical weakness present");
  }
  if (coreEntry && coreEntry.score < 4) {
    overrideReasons.push(`Core interaction below threshold (${coreEntry.score}/10)`);
  }
  if (contradictions.length > 0) {
    overrideReasons.push(
      `Human-vs-AI score contradiction >= 3 points on: ${contradictions.map((c) => c.label).join(", ")}`
    );
  }

  const overrideTriggered = overrideReasons.length > 0;
  const caveats = [];
  if (coveragePct < 60) {
    caveats.push(`Low coverage (${coveragePct}% of applicable weight scored).`);
  }
  if (!hasHumanEvidence) {
    caveats.push("No human_playtest or behavioral_observed evidence recorded; enjoyment remains unvalidated.");
  }
  if (typeof input.stage === "number" && input.stage >= 7 && !hasHumanEvidence) {
    caveats.push("Stage 7+ requires human playtest evidence before advancing.");
  }

  if (notConfirmed.length) {
    const ids = [...new Set(notConfirmed)];
    caveats.push(`Not counted as human evidence, because nobody confirmed ${ids.join(", ")}. A person who watched confirms a note in a terminal with "ludic playtest-confirm ${ids[0]}".`);
  }
  if (unbacked.length) {
    caveats.push(`Not counted as human evidence, because evidence_ref names no playtest of this project: ${unbacked.join(", ")}.`);
  } else if (hasHumanEvidence && !playtests) {
    caveats.push("Nobody checked that the human evidence exists, because this was scored without project records.");
  }
  const wouldBeTop = normalizedScore >= 7.5 && coveragePct >= 75;
  const tooFewPeople = humanSharePct < MIN_HUMAN_SHARE_PCT;
  if (wouldBeTop && hasHumanEvidence && tooFewPeople) {
    caveats.push(`The top verdict is withheld: ${humanSharePct}% of the scored weight rests on human evidence, and it takes ${MIN_HUMAN_SHARE_PCT}%.`);
  }

  let recommendation = "INSUFFICIENT_EVIDENCE";
  if (overrideTriggered) {
    recommendation = "REVISE_OR_HOLD";
  } else if (normalizedScore === null || coveragePct < 50) {
    recommendation = "INSUFFICIENT_EVIDENCE";
  } else if (!hasHumanEvidence) {
    recommendation = normalizedScore >= 6.5 ? "PROCEED_TO_HUMAN_VALIDATION" : "ITERATE_BEFORE_VALIDATION";
  } else if (wouldBeTop) {
    recommendation = tooFewPeople ? "PROCEED_TO_HUMAN_VALIDATION" : "STRONG_CANDIDATE";
  } else if (normalizedScore >= 5.5) {
    recommendation = "ITERATE_TARGETED_GAPS";
  } else {
    recommendation = "REVISIT_OR_PIVOT";
  }

  const combineTracks = (keys) => {
    let w = 0;
    let sum = 0;
    let count = 0;
    for (const k of keys) {
      const s = trackStats[k];
      if (s && s.weight > 0 && s.average !== null) {
        w += s.weight;
        sum += s.average * s.weight;
        count += s.count;
      }
    }
    return { count, weight: w, average: w > 0 ? Number((sum / w).toFixed(2)) : null };
  };

  const qualityLayers = {
    functional_and_technical: {
      ...combineTracks(["automated_technical"]),
      status: trackStats.automated_technical.count > 0 ? "measured" : "not_scored",
    },
    design_coherence: {
      ...combineTracks(["ai_design", "designer_judgment"]),
      ai_average: trackStats.ai_design.average,
      designer_average: trackStats.designer_judgment.average,
      status: trackStats.ai_design.count + trackStats.designer_judgment.count > 0 ? "assessed" : "not_scored",
    },
    player_experience: {
      ...combineTracks(["human_playtest", "behavioral_observed"]),
      validated: hasHumanEvidence,
      human_share_pct: humanSharePct,
      status: hasHumanEvidence ? "observed" : "unvalidated",
    },
    authority_note:
      "Automated checks measure functional/technical behavior, AI and designer reviews evaluate design coherence, and only real human play validates player enjoyment. Final creative authority stays with the creator.",
  };

  return {
    title: input.title || "Untitled Scorecard",
    date: input.date || new Date().toISOString().slice(0, 10),
    genre_preset: genrePreset,
    weights,
    normalized_score: normalizedScore,
    scale_max: 10,
    applicable_weight: applicableWeight,
    evaluated_weight: evaluatedWeight,
    untested_weight: untestedWeight,
    inapplicable_weight: inapplicableWeight,
    coverage_pct: coveragePct,
    has_human_evidence: hasHumanEvidence,
    human_share_pct: humanSharePct,
    min_human_share_pct: MIN_HUMAN_SHARE_PCT,
    evidence_tracks: trackStats,
    quality_layers: qualityLayers,
    contradictions,
    critical_weaknesses: criticalWeaknesses,
    override_triggered: overrideTriggered,
    override_reasons: overrideReasons,
    caveats,
    recommendation,
    scored_dimensions: scoredDimensions,
    untested_dimensions: untestedDimensions,
    inapplicable_dimensions: inapplicableDimensions,
  };
}
