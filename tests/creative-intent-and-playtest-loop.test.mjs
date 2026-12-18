import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { diffAudits } from "../src/audit.mjs";
import { diagnoseSymptom } from "../src/diagnose.mjs";
import { addIntentCommitment, checkIntentConflicts, getProjectIntent, setProjectIntent, updateIntentCommitment } from "../src/intent.mjs";
import { handleMcpRequest } from "../src/mcp.mjs";
import { checkModel } from "../src/models.mjs";
import { buildPlaytestTask } from "../src/playtest-loop.mjs";
import { checkScopeCreep } from "../src/probe.mjs";
import { evaluateScorecard } from "../src/scorecard.mjs";
import { addDecision, addExperiment, addPlaytest, concludeExperiment, initProject, isConfirmedPlaytest, loadState, recordExperimentAttempt } from "../src/state.mjs";
import { analyzePlaytestBundle } from "../src/telemetry.mjs";
import { setVerticalSlice } from "../src/vertical-slice.mjs";
import { composeVocabPrompt } from "../src/vocab.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(REPO, "bin", "ludic.mjs");

function runCli(args) {
  return spawnSync(process.execPath, [CLI, ...args], { cwd: REPO, encoding: "utf8" });
}

test("End-to-end scenario (Wick & Watch): creative intent, living exemplar, playtest-to-task, and bounded refinement", async (t) => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-wick-watch-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  // 1. Initialize an original small 2D stealth-puzzle game
  initProject(dir, {
    name: "Wick & Watch",
    genre: "stealth puzzle",
    platform: "Web",
    engine: "HTML5 Canvas",
    scale: "standard",
  });

  // 2. Establish structured Creative Intent (player experience, non-goals, protected departure, negotiable item)
  setProjectIntent(dir, {
    player_experience: "Tense, methodical dread with brief moments of fragile relief",
    emotional_arc: "Curiosity -> escalating dread -> narrow escape",
    anti_feelings: ["twitchy arcade spam", "effortless power fantasy"],
    not_this_game: ["No minimap or glowing GPS trail", "No loot rarity tiers"],
  });

  const dep = addIntentCommitment(dir, {
    title: "Deliberate lantern refill",
    statement: "Refilling the lantern takes 1.8s and forces the player to lower their light in cover.",
    kind: "intentional_departure",
    status: "protected",
    rationale: "Creates vulnerability and makes route planning matter.",
    not_a_bug_note: "Intentional friction; input still cancels cleanly on dodge.",
  });
  assert.equal(dep.record.id, "INT-001");
  assert.equal(dep.guardrail_warning, undefined);

  // Guardrail warns if someone tries to protect an accessibility defect or bug
  const badGuard = addIntentCommitment(dir, {
    title: "Tiny unreadable text",
    statement: "Keep tiny text unreadable for mystery.",
    kind: "intentional_departure",
    status: "protected",
  });
  assert.ok(badGuard.guardrail_warning, "Should warn against protecting bugs/inaccessibility");
  // Cleanly revise it out of protected status (requires --reason!)
  assert.throws(
    () => updateIntentCommitment(dir, badGuard.record.id, { status: "revised" }),
    /requires --reason/i
  );
  const revised = updateIntentCommitment(dir, badGuard.record.id, {
    status: "revised",
    reason: "Readability is an accessibility requirement, not deliberate mystery.",
  });
  assert.equal(revised.record.status, "revised");
  assert.equal(revised.record.revision_history.length, 1);

  addIntentCommitment(dir, {
    title: "Guard patrol cadence",
    statement: "Patrol loop timing can flex based on playtest rhythm.",
    kind: "open_exploration",
    status: "negotiable",
  });

  // Add a protected decision + 4 more decisions so older protected choices stay visible in HANDOFF.md
  addDecision(dir, {
    title: "Sound-driven awareness",
    decision: "Footsteps alert guards only on stone tiles, not carpets.",
    alternatives: ["Universal noise radius", "No stealth sound"],
    rationale: "Rewards reading floor materials without cluttering HUD.",
    status: "accepted",
    protection: "protected",
  });
  for (let i = 1; i <= 4; i += 1) {
    addDecision(dir, {
      title: `Minor layout tweak ${i}`,
      decision: `Adjusted lamp spacing ${i}`,
      rationale: "Readability tuning",
      status: "accepted",
    });
  }
  const decisionsMd = fs.readFileSync(path.join(dir, "ludic", "DECISIONS.md"), "utf8");
  assert.ok(decisionsMd.includes("DEC-001"));
  assert.ok(decisionsMd.includes("Universal noise radius"));

  const handoff = fs.readFileSync(path.join(dir, "ludic", "HANDOFF.md"), "utf8");
  assert.ok(handoff.includes("## Creative Intent & Protected Commitments"));
  assert.ok(handoff.includes("INT-001"));
  assert.ok(handoff.includes("No minimap or glowing GPS trail"));
  assert.ok(handoff.includes("DEC-001"), "Protected decision must not scroll off HANDOFF.md after 4 newer decisions");

  // 3. Conflict detection & prompt integration: proposing changes that clash with protected intent surfaces tradeoffs
  const conflict = checkIntentConflicts(dir, "Make the lantern refill instant and add a minimap so players never get lost");
  assert.equal(conflict.has_conflicts, true);
  assert.ok(conflict.conflicts.some((c) => c.source_id === "INT-001"));
  assert.ok(conflict.conflicts.some((c) => c.source_kind === "non_goal"));

  const promptWithConflict = composeVocabPrompt(
    "make the lantern refill instant and add a minimap",
    { dir, mode: "build" }
  );
  assert.ok(promptWithConflict.intent_conflicts?.length >= 1);
  assert.ok(promptWithConflict.prompt_text.includes("Tradeoff check"));
  assert.ok(promptWithConflict.context.feeling.includes("dread"));

  // 4. Establish a Living Exemplar before multiplying content
  const exemplar = setVerticalSlice(dir, {
    name: "Bell Tower Hall",
    kind: "level",
    notes: "First complete stealth-puzzle corridor with 1 guard and 2 oil sconces",
    experiential_criteria: ["Player pauses behind pillar to time refill", "Audio cues telegraph guard turn cleanly"],
    technical_criteria: ["60fps with dynamic lantern shadow cone", "Deterministic seed replay passes"],
    invariants: ["Stone vs carpet audio contrast", "Clear 2-tile stealth alcove silhouettes"],
    variation_axes: ["Introduce vertical sightlines or water puddles that amplify sound"],
    rejected_alternatives: ["Auto-refill stations => removes route planning tension"],
    reference_paths: ["levels/bell-tower.json"],
  });
  assert.equal(exemplar.kind, "level");
  assert.equal(exemplar.invariants.length, 2);
  assert.equal(exemplar.rejected_alternatives[0].idea, "Auto-refill stations");

  const handoffAfterSlice = fs.readFileSync(path.join(dir, "ludic", "HANDOFF.md"), "utf8");
  assert.ok(handoffAfterSlice.includes("Bell Tower Hall (level)"));
  assert.ok(handoffAfterSlice.includes("Keep consistent (invariants)"));
  assert.ok(handoffAfterSlice.includes("Vary intentionally (avoid reskins)"));

  const buildPrompt = composeVocabPrompt("build a second flooded cellar level with patrolling guards", { dir, mode: "build" });
  assert.ok(buildPrompt.prompt_text.includes('living exemplar "Bell Tower Hall"'));
  assert.ok(buildPrompt.prompt_text.includes("avoid cosmetic reskins"));
  assert.ok(buildPrompt.prompt_text.includes("Auto-refill stations"));

  // Content list variation check
  for (const [title, variation] of [
    ["Bell Tower Hall", "Baseline exemplar"],
    ["Flooded Cellar", ""],
    ["Clockwork Loft", ""],
  ]) {
    const args = ["content", "--title", title, "--tier", "must", "--dir", dir];
    if (variation) args.push("--variation", variation);
    const res = runCli(args);
    assert.equal(res.status, 0, res.stderr);
  }
  const scope = checkScopeCreep(dir);
  assert.ok(
    scope.notes.some((n) => n.includes("do not note how they meaningfully vary")),
    "Should advise adding variation notes when scaling content against exemplar variation axes"
  );

  // 5. Capture Playtest Note (with separated layers) -> Generate Scoped Bounded Agent Task
  const { record: pt } = addPlaytest(dir, {
    observer: "Greg",
    testers: 2,
    scene: "Bell Tower Hall - east doorway",
    inputs: "Hold R to refill lantern, then Space to dodge when guard turns",
    state_summary: "Lantern at 10% oil, guard 4 tiles away",
    expected_experience: "Tense escape if player cancels early, not getting stuck in doorway",
    observations: ["Both testers got clipped on the east doorway corner while trying to dodge out of a lantern refill"],
    diagnoses: ["Doorway collision box is tighter than visual arch, or dodge cancel has extra startup frames"],
    preferences: ["Tester 2 wished refill was instant"],
    proposed_changes: ["Test forgiving doorway corner nudge; consider whether refill should stay 1.8s or be made instant"],
  });
  assert.equal(pt.id, "PT-001");
  assert.equal(isConfirmedPlaytest(pt), false, "Playtest notes remain unconfirmed until terminal playtest-confirm");
  const playtestsMd = fs.readFileSync(path.join(dir, "ludic", "PLAYTESTS.md"), "utf8");
  assert.ok(playtestsMd.includes("PT-001"));
  assert.ok(playtestsMd.includes("Direct Observations"));
  assert.ok(playtestsMd.includes("Subjective Preferences"));

  const task = buildPlaytestTask(dir, "PT-001", { maxAttempts: 2, isolatedVariable: "doorway corner forgiveness" });
  assert.equal(task.context.scene, "Bell Tower Hall - east doorway");
  assert.equal(task.bounded_contract.max_attempts, 2);
  assert.ok(task.intent_conflicts.some((c) => c.source_id === "INT-001"), "Task flags conflict with protected slow refill");
  assert.ok(task.task_prompt.includes("CONFLICT / TRADEOFF DETECTED"));
  assert.ok(task.task_prompt.includes("Living Exemplar Reference (Bell Tower Hall)"));
  assert.ok(task.task_prompt.includes("Maximum **2** attempts"));

  // CLI playtest-task works identically
  const cliTask = runCli(["playtest-task", "PT-001", "--max-attempts", "2", "--dir", dir, "--json"]);
  assert.equal(cliTask.status, 0, cliTask.stderr);
  assert.equal(JSON.parse(cliTask.stdout).bounded_contract.max_attempts, 2);

  // 6. Bounded Experiment loop: enforces max_attempts and preserves proxy-vs-feel rejection
  const { record: exp } = addExperiment(dir, {
    hypothesis: "Adding a 6px doorway corner nudge eliminates snags without altering protected 1.8s refill",
    variants: ["A: baseline 0px nudge", "B: 6px corner nudge"],
    success_criteria: "Zero doorway snags in replay AND creator confirms movement still feels weighty",
    playtest_ref: "PT-001",
    baseline_checkpoint: "CP-baseline-pt001",
    isolated_variable: "doorway corner nudge (px)",
    max_attempts: 2,
    stop_condition: "Stop when snags drop to 0 with preserved feel, or after 2 attempts",
    regression_checks: ["ludic verify-play", "ludic feel"],
  });
  assert.equal(exp.id, "EXP-001");

  const a1 = recordExperimentAttempt(dir, "EXP-001", {
    summary: "Tried 16px magnetic slide around corners",
    metrics: "0 snags in bot sim",
    feel_judgment: "Feels slippery and arcade-like; broke methodical weight",
  });
  assert.equal(a1.remaining_attempts, 1);
  assert.equal(a1.budget_reached, false);

  const a2 = recordExperimentAttempt(dir, "EXP-001", {
    summary: "Tried 6px subtle bevel on arch collider",
    metrics: "0 snags in bot sim",
    feel_judgment: "Still feels slightly magnet-pulled on slow stealth creep",
  });
  assert.equal(a2.remaining_attempts, 0);
  assert.equal(a2.budget_reached, true);

  // 3rd attempt must be blocked by the bounded cap!
  assert.throws(
    () => recordExperimentAttempt(dir, "EXP-001", { summary: "Endless tweak #3" }),
    /reached its bounded limit of 2 attempt/i
  );

  // Creator rejects proxy-up / feel-down change and links outcome back to PT-001
  const concluded = concludeExperiment(dir, "EXP-001", {
    decision: "reject_proxy_mismatch",
    learning: "Bot snag metric hit 0, but corner-slide felt slippery; keep baseline and widen visual doorway by 8px instead.",
  });
  assert.equal(concluded.record.proxy_vs_feel, "proxy_up_feel_down");
  assert.equal(concluded.updated_playtest.id, "PT-001");
  assert.ok(concluded.updated_playtest.verified_outcome.includes("reject_proxy_mismatch"));
  const expMd = fs.readFileSync(path.join(dir, "ludic", "EXPERIMENTS.md"), "utf8");
  assert.ok(expMd.includes("CP-baseline-pt001"));
  assert.ok(expMd.includes("reject_proxy_mismatch"));

  // 7. MCP tools expose intent, slice, playtest_task, and experiment cleanly
  const mcpIntent = await handleMcpRequest({
    jsonrpc: "2.0",
    id: 10,
    method: "tools/call",
    params: { name: "ludic_intent", arguments: { dir, action: "check", proposal: "remove slow refill delay" } },
  });
  assert.equal(mcpIntent.result.structuredContent.has_conflicts, true);

  const mcpSlice = await handleMcpRequest({
    jsonrpc: "2.0",
    id: 11,
    method: "tools/call",
    params: { name: "ludic_slice", arguments: { dir } },
  });
  assert.equal(mcpSlice.result.structuredContent.name, "Bell Tower Hall");

  const mcpTask = await handleMcpRequest({
    jsonrpc: "2.0",
    id: 12,
    method: "tools/call",
    params: { name: "ludic_playtest_task", arguments: { dir, playtest_id: "PT-001" } },
  });
  assert.ok(mcpTask.result.structuredContent.task_prompt.includes("Bell Tower Hall"));
  assert.equal(getProjectIntent(dir, loadState(dir)).protected_commitments.length, 1);
});

test("Scorecard separates automated technical checks, AI design, designer judgment, and human player experience", () => {
  const result = evaluateScorecard({
    title: "Layer Separation Check",
    genre_preset: "action",
    dimensions: {
      core_interaction: { status: "scored", score: 8, evidence_track: "designer_judgment" },
      meaningful_decisions: { status: "scored", score: 7, evidence_track: "ai_design" },
      mastery: { status: "untested" },
      game_feel: { status: "scored", score: 8.5, evidence_track: "automated_technical" },
      clarity: { status: "scored", score: 7.5, evidence_track: "designer_judgment" },
      replayability: { status: "untested" },
      emergent_depth: { status: "untested" },
      emotional_pacing: { status: "untested" },
      failure_quality: { status: "scored", score: 8, evidence_track: "automated_technical" },
      distinctiveness: { status: "scored", score: 9, evidence_track: "designer_judgment" },
    },
  });

  assert.equal(result.has_human_evidence, false, "designer_judgment must NOT count as independent human playtest evidence");
  assert.equal(result.human_share_pct, 0);
  assert.equal(result.recommendation, "PROCEED_TO_HUMAN_VALIDATION");
  assert.equal(result.quality_layers.functional_and_technical.status, "measured");
  assert.equal(result.quality_layers.design_coherence.ai_average, 7);
  assert.ok(result.quality_layers.design_coherence.designer_average > 7.5);
  assert.equal(result.quality_layers.player_experience.validated, false);
  assert.equal(result.quality_layers.player_experience.status, "unvalidated");
});

test("Telemetry signals are genre-aware diagnostic evidence, not universal definitions of fun", () => {
  const bundle = {
    schema_version: "1.0.0",
    game: "Test Game",
    source: "human",
    sessions: [
      {
        session_id: "s1",
        tester: "T-01",
        tester_confirmed_at: "2026-12-18T00:00:00Z",
        events: [
          { t_ms: 0, type: "session_start" },
          { t_ms: 100, type: "attempt_start", reason: "first" },
          { t_ms: 400, type: "first_action" },
          { t_ms: 4000, type: "hesitation", zone: "door-puzzle" },
          { t_ms: 8000, type: "hesitation", zone: "gear-room" },
          { t_ms: 10000, type: "attempt_fail", cause: "trap" },
          { t_ms: 14500, type: "attempt_start", reason: "player" },
          { t_ms: 15000, type: "first_action" },
          { t_ms: 18000, type: "attempt_win" },
        ],
      },
    ],
  };

  const action = analyzePlaytestBundle(bundle, { genre: "action" });
  const puzzle = analyzePlaytestBundle(bundle, { genre: "puzzle" });

  assert.equal(action.scorecard_signals.find((s) => s.dimension === "failure_quality").signal, "warning");
  assert.equal(action.scorecard_signals.find((s) => s.dimension === "clarity").signal, "warning");
  assert.equal(puzzle.scorecard_signals.find((s) => s.dimension === "failure_quality").signal, "info");
  assert.equal(puzzle.scorecard_signals.find((s) => s.dimension === "clarity").signal, "info");
  assert.ok(puzzle.scorecard_signals.every((s) => s.diagnostic_only === true));
  assert.ok(puzzle.diagnostic_note.includes("diagnostic evidence"));
});

test("Audit diff rolls up cross-system findings, diagnose catches SYM-39 false affordances, and checkModel reports readiness", () => {
  const baseline = JSON.parse(
    fs.readFileSync(path.join(REPO, "tests", "fixtures", "audit-snapshots", "baseline.json"), "utf8")
  );
  const current = JSON.parse(
    fs.readFileSync(path.join(REPO, "tests", "fixtures", "audit-snapshots", "after-fix.json"), "utf8")
  );
  current.findings[0].affected_systems = ["camera", "level_geometry", "movement"];
  const diff = diffAudits(baseline, current);
  assert.ok(diff.cross_system_findings.length >= 1);
  assert.deepEqual(diff.cross_system_findings[0].affected_systems, ["camera", "level_geometry", "movement"]);

  const diag = diagnoseSymptom("players keep clicking decorative doors that won't open");
  assert.ok(diag.matches.some((m) => m.id === "SYM-39"), "Diagnostic Field Guide should match SYM-39 for false affordances");

  const glbFixture = path.join(REPO, "tests", "fixtures", "models", "good.glb");
  if (fs.existsSync(glbFixture)) {
    const modelRes = checkModel(glbFixture);
    assert.ok(modelRes.readiness);
    assert.equal(typeof modelRes.readiness.material_count, "number");
    assert.equal(typeof modelRes.readiness.has_collision_mesh, "boolean");
    assert.ok(modelRes.readiness.production_ready_note.includes("production-ready"));
  }
});
