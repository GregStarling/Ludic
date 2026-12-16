import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { initProject, adoptProject, addExperiment, updateCriterion } from "../src/state.mjs";
import { evaluateScorecard, SCORECARD_DIMENSIONS } from "../src/scorecard.mjs";
import { validateAuditReport } from "../src/audit.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

test("all 18 development workflow and 15 existing-game audit scenarios are well-formed and referenced", () => {
  const devSuite = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "tests", "scenarios", "development-workflow.json"), "utf8")
  );
  const auditSuite = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "tests", "scenarios", "existing-game-audit.json"), "utf8")
  );

  assert.equal(devSuite.scenarios.length, 18);
  assert.equal(auditSuite.scenarios.length, 15);

  for (const s of [...devSuite.scenarios, ...auditSuite.scenarios]) {
    for (const k of ["id", "title", "setup", "expected_behavior", "pass_criteria", "verification_mode", "skill_reference"]) {
      assert.ok(s[k], `Scenario ${s.id} missing ${k}`);
    }
    assert.ok(
      fs.existsSync(path.join(REPO_ROOT, s.skill_reference)),
      `Scenario ${s.id} missing skill_reference ${s.skill_reference}`
    );
  }
});

test("scenario behavior checks: DEV-05 rejected experiment, DEV-11 tech-only scorecard, AUD-15 preserve sound game", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-scen-"));
  try {
    // DEV-05
    initProject(dir, { name: "Rejected Hook" });
    const { state } = addExperiment(dir, {
      hypothesis: "Gravity flip alone sustains 3-minute play",
      outcome: "failed",
      decision: "reject",
      learning: "Players lost spatial orientation within 15 seconds.",
    });
    assert.equal(state.experiments[0].decision, "reject");

    // DEV-11: Technical metrics high, zero human evidence
    const dims = Object.fromEntries(
      SCORECARD_DIMENSIONS.map((d) => [
        d.key,
        { status: "scored", score: 9, evidence_track: "automated_technical", evidence_quality: "high", confidence: "high" },
      ])
    );
    const techOnly = evaluateScorecard({ title: "Tech Only", stage: 7, genre_preset: "general", dimensions: dims });
    assert.equal(techOnly.has_human_evidence, false);
    assert.ok(techOnly.caveats.some((c) => c.includes("human")));

    // AUD-15: Well-designed game with Preserve verdict and zero forced defects
    const soundAudit = {
      schema_version: "1.0.0",
      audit_id: "AUD-SOUND-1",
      date: "2026-12-16",
      mode: "comprehensive",
      target: { name: "Tight Game", path: "/tmp/tight", engine: "Godot", genre: "puzzle", has_ludic_state: false },
      direct_play_observed: true,
      limitations: [],
      executive_summary: {
        overall_assessment: "Cohesive, responsive puzzle design; preserve current scope.",
        demonstrated_maturity: "Stage 9 (Refinement and release)",
        strongest_characteristics: ["Crisp feedback", "Orthogonal rule interplay"],
        most_significant_weakness: "None blocking release",
        greatest_unrealized_opportunity: "Optional colorblind glyph toggle",
        immediate_next_action: "Preserve core design as-is.",
      },
      recommended_stage: 9,
      strengths_to_preserve: ["Crisp feedback", "Orthogonal rule interplay"],
      removals: [],
      findings: [],
      scorecard: {
        schema_version: "1.0.0",
        title: "Sound Game",
        genre_preset: "puzzle",
        dimensions: Object.fromEntries(
          SCORECARD_DIMENSIONS.map((d) => [
            d.key,
            { status: "scored", score: 8.5, evidence_track: "human_playtest", evidence_quality: "high", confidence: "high" },
          ])
        ),
      },
    };
    const check = validateAuditReport(soundAudit);
    assert.equal(check.valid, true, check.errors.join("; "));
    assert.equal(check.scorecardEval.recommendation, "STRONG_CANDIDATE");

    // DEV-03 + DEV-18 check on existing fixture copy
    const adoptDir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-adopt-"));
    try {
      fs.writeFileSync(path.join(adoptDir, "README.md"), "Keep");
      adoptProject(adoptDir, { stage: 5, name: "Midway" });
      assert.throws(() => updateCriterion(adoptDir, 5, "S05-C4", { status: "complete", evidence_type: "ai_design" }));
    } finally {
      fs.rmSync(adoptDir, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
