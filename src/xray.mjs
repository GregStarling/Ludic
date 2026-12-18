/**
 * Strictly read-only Game X-Ray (Door B — Existing Game Audit & Tier-0 Playtable).
 * Inspects any game folder without creating ludic/ or modifying a single file inside the target directory.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { probeGameProject } from "./probe.mjs";
import { getStatePath, loadState } from "./state.mjs";
import { resolveTuningPath } from "./tuning-path.mjs";
import { readBar } from "./bar.mjs";

const PHASE_FOR_STAGE = (stage) => {
  if (!stage || stage <= 4) return { id: "toy", label: "Spark → Toy" };
  if (stage <= 6) return { id: "loop", label: "Toy → Loop" };
  if (stage === 7) return { id: "prove", label: "Prove" };
  return { id: "ship", label: "Ship" };
};

/**
 * Produces a read-only X-Ray summary for any directory:
 * - Never writes to targetDir.
 * - Detects Door A (empty), Door B Tier 0 (existing game, zero-touch), or Tier 1 (live Ludic Playtable).
 */
export function runXray(targetDir, { live = false } = {}) {
  const absDir = path.resolve(targetDir || ".");
  if (!fs.existsSync(absDir)) {
    throw new Error(`Directory not found: ${absDir}`);
  }
  const probe = probeGameProject(absDir);
  const initialized = fs.existsSync(getStatePath(absDir));
  const state = initialized ? loadState(absDir) : null;
  const tuningPath = resolveTuningPath(absDir);
  const hasTuning = fs.existsSync(tuningPath);
  const hasWebEntry = fs.existsSync(path.join(absDir, "index.html"));
  const hasGameFiles =
    probe.detected.engine !== "unknown" ||
    probe.detected.script_count > 0 ||
    probe.detected.asset_count > 0 ||
    hasWebEntry;

  const mode = initialized ? "active_project" : hasGameFiles ? "existing_audit" : "empty_spark";
  const tier = hasTuning ? 1 : 0;
  const phase = state ? PHASE_FOR_STAGE(state.lifecycle.current_stage) : { id: mode === "existing_audit" ? "audit" : "toy", label: mode === "existing_audit" ? "Read-Only X-Ray" : "Spark → Toy" };

  const playtests = Array.isArray(state?.playtests) ? state.playtests : [];
  const confirmedHumanPlaytests = playtests.filter((p) => p.confirmed || p.bundle).length;
  let bar = null;
  try {
    bar = initialized ? readBar(absDir) : null;
  } catch {
    bar = null;
  }

  const priorityOrder = { P0: 0, P1: 1, P2: 2, P3: 3 };
  const topFindings = [...probe.findings]
    .sort((a, b) => (priorityOrder[a.priority] ?? 9) - (priorityOrder[b.priority] ?? 9))
    .slice(0, 6);

  const recommendedNext =
    mode === "empty_spark"
      ? "Pick one of the 4 curated starter kits to launch a 3-variant Blind Tasting Flight in Play."
      : mode === "existing_audit"
        ? topFindings.length
          ? `Review the top ${topFindings[0].priority} finding (${topFindings[0].title}) in Judge — your repo stays untouched until you choose Adopt.`
          : "Play the build in Play, inspect captured moments in Watch, or click Adopt in Judge when you want ongoing tracking."
        : state.handoff?.recommended_next_action || "Play and compare variants in Play.";

  return {
    target: absDir,
    read_only: true,
    mode,
    tier,
    initialized,
    has_tuning: hasTuning,
    has_web_entry: hasWebEntry,
    phase,
    detected: probe.detected,
    machine_proof: {
      engine: probe.detected.engine,
      framework: probe.detected.framework,
      entrypoints: probe.detected.entrypoints,
      script_count: probe.detected.script_count,
      asset_count: probe.detected.asset_count,
      static_findings: probe.summary.total_findings,
      scope_warnings: probe.summary.scope_warnings,
      live_requested: Boolean(live),
      live_note: live ? "Live capture uses OS temp storage so the target repo stays byte-for-byte untouched." : null,
    },
    human_proof: {
      confirmed_playtests: confirmedHumanPlaytests,
      has_bar: Boolean(bar),
      validated: confirmedHumanPlaytests > 0,
      note: confirmedHumanPlaytests > 0 ? `${confirmedHumanPlaytests} human playtest record(s) on file.` : "No human playtests recorded yet — machine checks alone never prove fun.",
    },
    top_findings: topFindings,
    findings: probe.findings,
    scope_guardrail: probe.scope_guardrail,
    recommended_next: recommendedNext,
    temp_root_hint: os.tmpdir(),
  };
}
