/**
 * First-class Playtest-to-Agent-Task & Bounded Refinement Bridge.
 * Turns a captured playtest observation (from CLI, MCP, Studio, or manual notes)
 * into a concrete, scoped, reversible task for an AI coding agent—separating
 * observations, diagnoses, preferences, and proposed changes while checking
 * protected creative intent and living exemplar invariants.
 */

import { diagnoseSymptom } from "./diagnose.mjs";
import { checkIntentConflicts, getProjectIntent } from "./intent.mjs";
import { loadState } from "./state.mjs";
import { verticalSliceSummary } from "./vertical-slice.mjs";
import { composeVocabPrompt } from "./vocab.mjs";

function cleanList(value) {
  if (!value) return [];
  const arr = Array.isArray(value)
    ? value
    : String(value)
        .split(/[;\n]/)
        .map((s) => s.trim());
  return arr.map((s) => String(s ?? "").trim()).filter(Boolean);
}

/**
 * Builds a concrete, scoped, bounded AI task brief from a logged playtest (`PT-XXX`)
 * or an ad-hoc manual observation object. Works with or without telemetry instrumentation.
 */
export function buildPlaytestTask(
  projectDir,
  playtestIdOrNote,
  { maxAttempts = 3, isolatedVariable = "", extraContext = "", repoRoot } = {}
) {
  const state = projectDir ? loadState(projectDir) : null;
  let pt = null;
  if (typeof playtestIdOrNote === "string") {
    const id = playtestIdOrNote.trim();
    if (!state) throw new Error("A project directory with ludic/STATE.json is required when looking up a playtest ID.");
    pt = (state.playtests || []).find((p) => p.id === id);
    if (!pt) {
      const existing = (state.playtests || []).map((p) => p.id).join(", ") || "none";
      throw new Error(`There is no playtest "${id}". Available playtests: ${existing}.`);
    }
  } else if (playtestIdOrNote && typeof playtestIdOrNote === "object") {
    pt = playtestIdOrNote;
  } else {
    throw new Error('Pass a playtest ID (e.g. "PT-001") or an observation object with { findings }.');
  }

  const observations = cleanList(pt.observations?.length ? pt.observations : [pt.findings]);
  const diagnoses = cleanList(pt.diagnoses);
  const preferences = cleanList(pt.preferences);
  const proposedChanges = cleanList(pt.proposed_changes);
  const queryText = [...observations, ...diagnoses, ...proposedChanges].filter(Boolean).join(". ");
  if (!queryText) {
    throw new Error("Playtest note needs at least one observation or finding before building an agent task.");
  }

  const ctx = pt.context && typeof pt.context === "object" ? pt.context : {};
  const reproducibleContext = {
    playtest_id: pt.id || null,
    date: pt.date || new Date().toISOString().slice(0, 10),
    stage: pt.stage ?? state?.lifecycle?.current_stage ?? null,
    build: pt.played?.build ?? null,
    tuning_variant: pt.played?.variant ?? null,
    scene: ctx.scene || pt.scene || null,
    state_summary: ctx.state_summary || pt.state_summary || null,
    inputs: ctx.inputs || pt.inputs || null,
    moment_ref: ctx.moment_ref || pt.moment_ref || null,
    expected_experience: ctx.expected_experience || pt.expected_experience || null,
    bundle: pt.bundle || null,
  };

  // Pull diagnostic leads & craft terms without requiring the creator to know jargon
  let diagnosticLeads = [];
  try {
    const diag = diagnoseSymptom(queryText, { limit: 3, ...(repoRoot ? { repoRoot } : {}) });
    diagnosticLeads = (diag.matches || []).map((m) => ({
      id: m.id,
      symptom: m.symptom,
      discipline: m.discipline,
      first_experiment: m.experiments?.[0] || "",
    }));
  } catch {
    diagnosticLeads = [];
  }

  let vocabPrompt = null;
  try {
    vocabPrompt = composeVocabPrompt(queryText, {
      dir: projectDir || undefined,
      mode: "diagnose",
      limit: 3,
      ...(repoRoot ? { repoRoot } : {}),
    });
  } catch {
    vocabPrompt = null;
  }

  // Check creative intent & living exemplar
  const intent = state ? getProjectIntent(projectDir, state) : null;
  const conflictCheck = state
    ? checkIntentConflicts(state, [...proposedChanges, ...observations, extraContext].filter(Boolean).join(". "))
    : { has_conflicts: false, conflicts: [] };
  const slice = state && projectDir ? verticalSliceSummary(projectDir, state) : null;

  const cap = Math.max(1, Math.min(10, Number(maxAttempts) || 3));
  const labelSlug = (pt.id || "playtest").toLowerCase().replace(/[^a-z0-9-]+/g, "-");
  const checkpointCmd = `ludic checkpoint --label "before-${labelSlug}"`;
  const regressionChecks = ["ludic verify-play", "ludic feel"];
  if (state?.lifecycle?.current_stage >= 6) regressionChecks.push("ludic sim --baseline <baseline.json>");

  const boundedContract = {
    baseline_step: checkpointCmd,
    isolated_variable: isolatedVariable || "Isolate one primary lever or mechanic interaction per attempt.",
    max_attempts: cap,
    regression_checks: regressionChecks,
    stop_conditions: [
      "Stop once the creator confirms the experience feels better and regression checks pass.",
      `Stop after ${cap} attempt(s) and escalate findings/tradeoffs to the creator rather than endlessly tweaking.`,
      "Stop immediately and revert if a regression or conflict with protected creative intent appears.",
      "If an automated metric improves while human feel worsens, reject the change (ludic experiment-conclude --decision reject_proxy_mismatch) and restore the baseline checkpoint.",
    ],
    creator_feel_gate:
      "Passing automated checks only proves technical behavior and non-regression; the creator must play the build to judge whether it actually feels better.",
  };

  // Assemble concise, actionable prompt for any AI coding agent
  const lines = [
    `# Scoped Playtest Iteration Task${pt.id ? ` (${pt.id})` : ""}`,
    "",
    "## Reproducible Context",
    ...(reproducibleContext.scene ? [`- **Scene / Area:** ${reproducibleContext.scene}`] : []),
    ...(reproducibleContext.build ? [`- **Build:** ${JSON.stringify(reproducibleContext.build)}`] : []),
    ...(reproducibleContext.tuning_variant ? [`- **Active Variant:** ${reproducibleContext.tuning_variant}`] : []),
    ...(reproducibleContext.inputs ? [`- **Inputs:** ${reproducibleContext.inputs}`] : []),
    ...(reproducibleContext.state_summary ? [`- **Game State:** ${reproducibleContext.state_summary}`] : []),
    ...(reproducibleContext.moment_ref ? [`- **Captured Moment:** ${reproducibleContext.moment_ref}`] : []),
    ...(reproducibleContext.expected_experience
      ? [`- **Expected Player Experience:** ${reproducibleContext.expected_experience}`]
      : []),
    ...(extraContext ? [`- **Additional Context:** ${extraContext}`] : []),
    "",
    "## Separated Playtest Evidence (Do Not Conflate Observation With Guess)",
    `- **Direct Observations:** ${observations.join("; ")}`,
    ...(diagnoses.length ? [`- **Possible Diagnoses (Unverified Hypotheses):** ${diagnoses.join("; ")}`] : []),
    ...(preferences.length ? [`- **Subjective Preferences:** ${preferences.join("; ")}`] : []),
    ...(proposedChanges.length ? [`- **Proposed Changes to Evaluate:** ${proposedChanges.join("; ")}`] : []),
  ];

  if (diagnosticLeads.length || vocabPrompt?.matched_terms?.length) {
    lines.push("", "## Craft & Diagnostic Leads (Inspect Code First, Do Not Guess)");
    for (const d of diagnosticLeads.slice(0, 2)) {
      lines.push(`- **${d.id}** (${d.discipline}): ${d.symptom}${d.first_experiment ? ` — cheap check: ${d.first_experiment}` : ""}`);
    }
    for (const t of (vocabPrompt?.matched_terms || []).slice(0, 3)) {
      lines.push(`- **${t.term}** (${t.id}): ${t.meaning}`);
    }
  }

  if (intent?.has_intent) {
    lines.push("", "## Creative Intent Guardrails");
    if (intent.player_experience) lines.push(`- **Target Experience:** ${intent.player_experience}`);
    if (intent.protected_commitments.length) {
      lines.push(
        `- **Protected Commitments:** ${intent.protected_commitments
          .slice(0, 4)
          .map((c) => `${c.id} ${c.title} (${c.statement})`)
          .join("; ")}`
      );
    }
    if (intent.not_this_game.length) lines.push(`- **Explicit Non-Goals:** ${intent.not_this_game.slice(0, 4).join("; ")}`);
    if (conflictCheck.has_conflicts) {
      lines.push("- **CONFLICT / TRADEOFF DETECTED — DO NOT SILENTLY OVERRULE:**");
      for (const c of conflictCheck.conflicts) {
        lines.push(`  - ${c.source_id} (${c.title}): ${c.tradeoff_prompt}`);
      }
    }
  }

  if (slice?.name && (slice.invariants?.length || slice.variation_axes?.length)) {
    lines.push("", `## Living Exemplar Reference (${slice.name})`);
    if (slice.invariants?.length) lines.push(`- **Keep Consistent:** ${slice.invariants.join("; ")}`);
    if (slice.variation_axes?.length) lines.push(`- **Allowed / Desired Variation:** ${slice.variation_axes.join("; ")}`);
  }

  lines.push(
    "",
    "## Bounded Refinement Protocol",
    `1. **Save reversible baseline first:** \`${boundedContract.baseline_step}\``,
    `2. **Isolate one variable:** ${boundedContract.isolated_variable}`,
    `3. **Attempt limit:** Maximum **${cap}** attempts. Log each with \`ludic experiment-attempt\`; stop and escalate if the cap is reached.`,
    `4. **Verify side effects & non-regression:** Run ${regressionChecks.map((c) => `\`${c}\``).join(", ")} (plus any project tests) after each change.`,
    `5. **Creator feel gate:** ${boundedContract.creator_feel_gate}`,
    "6. **Conclude cleanly:** Keep, revert (`ludic checkpoint-restore`), or reject a metric-vs-feel mismatch (`ludic experiment-conclude --decision reject_proxy_mismatch`)."
  );

  return {
    schema_version: "1.0.0",
    context: reproducibleContext,
    evidence_layers: {
      observations,
      diagnoses,
      preferences,
      proposed_changes: proposedChanges,
      verified_outcome: pt.verified_outcome || null,
    },
    diagnostic_leads: diagnosticLeads,
    matched_terms: vocabPrompt?.matched_terms || [],
    intent_conflicts: conflictCheck.conflicts,
    exemplar: slice?.name
      ? { name: slice.name, ready: slice.ready, invariants: slice.invariants || [], variation_axes: slice.variation_axes || [] }
      : null,
    bounded_contract: boundedContract,
    task_prompt: lines.join("\n"),
  };
}
