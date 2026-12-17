import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { analyzePlaytestBundle, ingestPlaytestBundle } from "../src/telemetry.mjs";
import { adoptProject, loadState } from "../src/state.mjs";

function makeTempDir(prefix = "ludic-tel-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeSampleBundle(source = "human") {
  return {
    schema_version: "1.0.0",
    source,
    game: "Dasher",
    sessions: [
      {
        session_id: "SES-1",
        tester: "Maya",
        tester_confirmed_at: "2026-01-01T00:00:00Z",
        events: [
          { type: "session_start", t_ms: 0 },
          { type: "attempt_start", t_ms: 100, reason: "first" },
          { type: "first_action", t_ms: 450 },
          { type: "hesitation", t_ms: 5000, zone: "bridge-gap" },
          { type: "attempt_fail", t_ms: 7000, cause: "pit", x: 310, y: 400 },
          { type: "attempt_start", t_ms: 7300, reason: "player" },
          { type: "first_action", t_ms: 7500 },
          { type: "attempt_win", t_ms: 12000 },
          { type: "blind_ab_vote", t_ms: 12500, chosen_variant: "A", slot1_variant: "A", slot2_variant: "B", order_source: "crypto" },
          { type: "exit_survey", t_ms: 13000, confusedBy: "none", wouldReplay: true },
        ],
      },
      {
        session_id: "SES-2",
        tester: "Leo",
        tester_confirmed_at: "2026-01-01T00:05:00Z",
        events: [
          { type: "session_start", t_ms: 0 },
          { type: "attempt_start", t_ms: 200, reason: "first" },
          { type: "first_action", t_ms: 800 },
          { type: "attempt_fail", t_ms: 4000, cause: "pit", x: 305, y: 410 },
          { type: "blind_ab_vote", t_ms: 4500, chosen_variant: "A", slot1_variant: "B", slot2_variant: "A", order_source: "crypto" },
        ],
      },
    ],
  };
}

test("analyzePlaytestBundle computes timing, hotspots, replay rate, and blind A/B tally", () => {
  const analysis = analyzePlaytestBundle(makeSampleBundle("human"));
  assert.equal(analysis.source, "human");
  assert.equal(analysis.human_eligible, true);
  assert.equal(analysis.session_count, 2);
  assert.equal(analysis.unique_testers, 2);
  assert.equal(analysis.total_attempts, 3);
  assert.equal(analysis.total_wins, 1);
  assert.equal(analysis.total_fails, 2);
  assert.equal(analysis.voluntary_replay_rate, 0.5);
  assert.equal(analysis.median_time_to_retry_ms, 300);
  assert.equal(analysis.median_time_to_first_action_ms, 350);
  assert.equal(analysis.hesitation_hotspots[0].hotspot, "bridge-gap");
  assert.equal(analysis.death_hotspots[0].count, 2);
  // Two votes for A cannot show that A is preferred.
  assert.equal(analysis.blind_ab_summary.winner, null);
  assert.equal(analysis.blind_ab_summary.pairs[0].more_votes_needed, 4);
});

test("ingestPlaytestBundle records human bundles and blocks bot bundles from STATE playtests & human_only gates", () => {
  const dir = makeTempDir();
  try {
    adoptProject(dir, { stage: 5, name: "Dasher" });

    // Bot bundle must be archived only, never added to STATE.json playtests
    const botRes = ingestPlaytestBundle(dir, makeSampleBundle("bot"));
    assert.equal(botRes.ingested, true);
    assert.equal(botRes.human_eligible, false);
    assert.equal(botRes.record, null);
    assert.ok(fs.existsSync(botRes.archived_path));
    assert.equal(loadState(dir).playtests.length, 0);

    // Human bundle updates STATE.json playtests and PLAYTESTS.md
    const humanRes = ingestPlaytestBundle(dir, makeSampleBundle("human"), {
      observer: "Greg",
      hypothesis: "Tight jump buffer makes gap clearable",
    });
    assert.equal(humanRes.human_eligible, true);
    assert.ok(humanRes.record.id.startsWith("PT-"));
    const state = loadState(dir);
    assert.equal(state.playtests.length, 1);
    const ptMd = fs.readFileSync(path.join(dir, "ludic", "PLAYTESTS.md"), "utf8");
    assert.ok(ptMd.includes("PT-001"));
    // human_only criteria remain awaiting_human until explicitly verified by observer
    const s5c4 = state.stages["5"].criteria.find((c) => c.id === "S05-C4");
    assert.equal(s5c4.status, "awaiting_human");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
