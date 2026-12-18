/**
 * Ludic Audit validation, regression diffing, and standalone read-only snapshot checks.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { evaluateScorecard } from "./scorecard.mjs";

export const AUDIT_MODES = ["quick", "comprehensive", "focused", "comparative", "regression"];

export const AUDIT_CLASSIFICATIONS = [
  "Missing",
  "Underdeveloped",
  "Misaligned",
  "Excessive",
  "Broken",
  "Inconsistent",
  "Unvalidated",
  "Opportunity",
  "Preserve",
];

export const AUDIT_PRIORITIES = ["P0", "P1", "P2", "P3", "Experimental"];

export const DIAGNOSTIC_AREAS = [
  "concept_and_identity",
  "core_gameplay",
  "game_feel",
  "character_camera_controls",
  "depth_and_emergence",
  "learning_and_mastery",
  "difficulty_and_balance",
  "emotional_experience",
  "progression_and_replayability",
  "visual_design_and_communication",
  "audio_design",
  "accessibility_and_usability",
  "technical_experience",
  "missing_opportunities",
];

const SEVERITY_RANK = { critical: 4, high: 3, medium: 2, low: 1, info: 0 };

const REQUIRED_FINDING_FIELDS = [
  "id",
  "title",
  "category",
  "classification",
  "severity",
  "priority",
  "confidence",
  "evidence",
  "observed",
  "expected",
  "player_impact",
  "root_cause",
  "handbook_ref",
  "affected_systems",
  "intervention",
  "alternatives",
  "effort",
  "unintended_consequences",
  "validation_method",
  "acceptance_criteria",
];

export function validateAuditReport(report) {
  const errors = [];
  if (!report || typeof report !== "object") {
    return { valid: false, errors: ["Audit report must be a JSON object."] };
  }
  const requiredTop = [
    "schema_version",
    "audit_id",
    "date",
    "mode",
    "target",
    "direct_play_observed",
    "limitations",
    "executive_summary",
    "recommended_stage",
    "strengths_to_preserve",
    "findings",
    "removals",
    "scorecard",
  ];
  for (const key of requiredTop) {
    if (!(key in report)) errors.push(`Missing required audit field "${key}".`);
  }

  if (!AUDIT_MODES.includes(report.mode)) {
    errors.push(`Invalid audit mode "${report.mode}".`);
  }

  if (typeof report.direct_play_observed === "boolean" && !report.direct_play_observed) {
    if (!Array.isArray(report.limitations) || report.limitations.length === 0) {
      errors.push("When direct_play_observed is false, limitations must explain why.");
    }
  }

  if (Array.isArray(report.findings)) {
    const ids = new Set();
    for (const f of report.findings) {
      for (const field of REQUIRED_FINDING_FIELDS) {
        if (f[field] === undefined || f[field] === null || f[field] === "") {
          errors.push(`Finding "${f.id || "unknown"}" missing required field "${field}".`);
        }
      }
      if (f.id) {
        if (ids.has(f.id)) errors.push(`Duplicate finding ID "${f.id}".`);
        ids.add(f.id);
      }
      if (!DIAGNOSTIC_AREAS.includes(f.category)) {
        errors.push(`Finding "${f.id}" has invalid category "${f.category}".`);
      }
      if (!AUDIT_CLASSIFICATIONS.includes(f.classification)) {
        errors.push(`Finding "${f.id}" has invalid classification "${f.classification}".`);
      }
      if (!AUDIT_PRIORITIES.includes(f.priority)) {
        errors.push(`Finding "${f.id}" has invalid priority "${f.priority}".`);
      }
    }
  } else {
    errors.push("findings must be an array.");
  }

  let scorecardEval = null;
  if (report.scorecard) {
    try {
      scorecardEval = evaluateScorecard(report.scorecard);
    } catch (err) {
      errors.push(`Invalid embedded scorecard: ${err.message}`);
    }
  }

  return { valid: errors.length === 0, errors, scorecardEval };
}

export function diffAudits(baseline, current) {
  const bCheck = validateAuditReport(baseline);
  const cCheck = validateAuditReport(current);
  if (!bCheck.valid) {
    throw new Error(`Invalid baseline audit: ${bCheck.errors.join("; ")}`);
  }
  if (!cCheck.valid) {
    throw new Error(`Invalid current audit: ${cCheck.errors.join("; ")}`);
  }

  const baseMap = new Map(baseline.findings.map((f) => [f.id, f]));
  const curMap = new Map(current.findings.map((f) => [f.id, f]));

  const resolved = [];
  const persisting = [];
  const regressedSeverity = [];
  const newFindings = [];

  for (const [id, bf] of baseMap.entries()) {
    if (!curMap.has(id)) {
      resolved.push({ id, title: bf.title, previous_priority: bf.priority });
    } else {
      const cf = curMap.get(id);
      const bRank = SEVERITY_RANK[bf.severity] ?? 0;
      const cRank = SEVERITY_RANK[cf.severity] ?? 0;
      if (cRank > bRank) {
        regressedSeverity.push({
          id,
          title: cf.title,
          from_severity: bf.severity,
          to_severity: cf.severity,
        });
      } else {
        persisting.push({ id, title: cf.title, severity: cf.severity, priority: cf.priority });
      }
    }
  }

  for (const [id, cf] of curMap.entries()) {
    if (!baseMap.has(id)) {
      newFindings.push({ id, title: cf.title, severity: cf.severity, priority: cf.priority });
    }
  }

  const baseScore = bCheck.scorecardEval?.normalized_score ?? null;
  const curScore = cCheck.scorecardEval?.normalized_score ?? null;
  const scoreDelta =
    baseScore !== null && curScore !== null ? Number((curScore - baseScore).toFixed(2)) : null;

  const baseStrengths = new Set(baseline.strengths_to_preserve || []);
  const curStrengths = new Set(current.strengths_to_preserve || []);
  const preservedStrengths = [...baseStrengths].filter((s) => curStrengths.has(s));
  const lostStrengths = [...baseStrengths].filter((s) => !curStrengths.has(s));

  const crossSystemFindings = (current.findings || [])
    .filter((f) => Array.isArray(f.affected_systems) && f.affected_systems.length >= 2)
    .map((f) => ({
      id: f.id,
      title: f.title,
      severity: f.severity,
      priority: f.priority,
      affected_systems: f.affected_systems,
      status: !baseMap.has(f.id) ? "new" : regressedSeverity.some((r) => r.id === f.id) ? "regressed" : "persisting",
    }));

  return {
    baseline_audit_id: baseline.audit_id,
    current_audit_id: current.audit_id,
    baseline_score: baseScore,
    current_score: curScore,
    score_delta: scoreDelta,
    resolved,
    persisting,
    regressed_severity: regressedSeverity,
    new_findings: newFindings,
    cross_system_findings: crossSystemFindings,
    preserved_strengths: preservedStrengths,
    lost_strengths: lostStrengths,
  };
}

export function snapshotDirectoryHashes(dirPath) {
  const absRoot = path.resolve(dirPath);
  const hashes = {};
  function walk(cur) {
    const entries = fs.readdirSync(cur, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name === ".git") continue;
      const full = path.join(cur, entry.name);
      const rel = path.relative(absRoot, full);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        const buf = fs.readFileSync(full);
        hashes[rel] = crypto.createHash("sha256").update(buf).digest("hex");
      }
    }
  }
  walk(absRoot);
  return hashes;
}
