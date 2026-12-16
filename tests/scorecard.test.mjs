import test from "node:test";
import assert from "node:assert/strict";
import { evaluateScorecard, SCORECARD_DIMENSIONS, GENRE_WEIGHT_PRESETS } from "../src/scorecard.mjs";

function makeBaseDimensions(overrides = {}) {
  const dims = {};
  for (const d of SCORECARD_DIMENSIONS) {
    dims[d.key] = {
      status: "scored",
      score: 8,
      evidence_track: "human_playtest",
      evidence_quality: "medium",
      confidence: "high",
    };
  }
  return { ...dims, ...overrides };
}

test("general and preset weights sum to 100", () => {
  for (const [preset, weights] of Object.entries(GENRE_WEIGHT_PRESETS)) {
    const sum = Object.values(weights).reduce((a, b) => a + b, 0);
    assert.equal(sum, 100, `Preset ${preset} weights sum to ${sum}`);
  }
});

test("high aggregate score with weak core_interaction triggers critical weakness override", () => {
  const result = evaluateScorecard({
    title: "Shiny Weak Loop",
    genre_preset: "general",
    dimensions: makeBaseDimensions({
      core_interaction: {
        status: "scored",
        score: 2.5,
        evidence_track: "human_playtest",
        evidence_quality: "high",
        confidence: "high",
      },
    }),
  });
  assert.ok(result.normalized_score > 6.5);
  assert.equal(result.override_triggered, true);
  assert.equal(result.recommendation, "REVISE_OR_HOLD");
});

test("untested dimensions are excluded from denominator and never scored as zero", () => {
  const dims = makeBaseDimensions({
    mastery: { status: "untested" },
    emergent_depth: { status: "untested" },
  });
  const result = evaluateScorecard({
    title: "Partial Test",
    genre_preset: "general",
    dimensions: dims,
  });
  assert.equal(result.applicable_weight, 100);
  assert.equal(result.evaluated_weight, 80);
  assert.equal(result.coverage_pct, 80);
  assert.equal(result.normalized_score, 8);
  assert.equal(result.untested_dimensions.length, 2);
});

test("narrative preset separates inapplicable from untested and flags human-vs-AI contradiction", () => {
  const dims = makeBaseDimensions({
    mastery: { status: "inapplicable", rationale: "Single-branch story experience" },
    emergent_depth: { status: "inapplicable", rationale: "Authorial narrative structure" },
    clarity: {
      status: "scored",
      score: 3.5,
      evidence_track: "human_playtest",
      ai_score: 8.5,
      human_score: 3.5,
      evidence_quality: "high",
      confidence: "high",
    },
  });
  const result = evaluateScorecard({
    title: "Ashfall Narrative",
    genre_preset: "narrative",
    dimensions: dims,
  });
  assert.equal(result.inapplicable_dimensions.length, 2);
  assert.equal(result.contradictions.length, 1);
  assert.equal(result.override_triggered, true);
  assert.equal(result.recommendation, "REVISE_OR_HOLD");
});
