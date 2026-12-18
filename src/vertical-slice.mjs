/**
 * Living Exemplar & 4-axis Vertical Slice quality-floor rollup (LUDIC-M16).
 * Reads existing Ludic checks and feel baseline without duplicating records,
 * carries forward experiential/technical criteria, invariants, variation axes,
 * and rejected alternatives as a living reference for subsequent content,
 * and stays invisible in lightweight mode or early stages unless explicitly set.
 */

import fs from "node:fs";
import path from "node:path";
import { getLudicDir, loadState, updateState } from "./state.mjs";

export const EXEMPLAR_KINDS = [
  "vertical_slice",
  "core_loop",
  "level",
  "encounter",
  "puzzle",
  "environment",
  "mission",
  "interaction",
  "animation",
  "ui",
];

function cleanList(value) {
  if (!value) return [];
  const arr = Array.isArray(value)
    ? value
    : String(value)
        .split(/[;\n]/)
        .map((s) => s.trim());
  return [...new Set(arr.map((s) => String(s ?? "").trim()).filter(Boolean))];
}

function normalizeRejected(value) {
  if (!value) return [];
  const items = Array.isArray(value) ? value : [value];
  const out = [];
  for (const item of items) {
    if (!item) continue;
    if (typeof item === "string") {
      const [idea, ...rest] = item.split(/\s*(?:=>|::|\|)\s*/);
      if (idea && idea.trim()) {
        out.push({ idea: idea.trim(), why_rejected: rest.join(" — ").trim() || "Did not meet the exemplar bar" });
      }
    } else if (typeof item === "object" && String(item.idea ?? "").trim()) {
      out.push({
        idea: String(item.idea).trim(),
        why_rejected: String(item.why_rejected ?? item.reason ?? "").trim() || "Did not meet the exemplar bar",
      });
    }
  }
  return out;
}

function latestCheckStatus(state, kind) {
  const match = (state.checks || []).filter((c) => c && c.kind === kind).at(-1);
  if (!match) return "not_run";
  return match.passed ? "passed" : "failed";
}

/**
 * Computes the 4-axis vertical slice & living exemplar summary.
 * Returns null in lightweight projects or before Stage 7 unless a slice was explicitly named
 * or `force` is true (e.g. `ludic slice`).
 */
export function verticalSliceSummary(projectDir, state, { force = false } = {}) {
  const vs = state.vertical_slice || null;
  const hasExplicit = Boolean(vs?.name);
  if (!force && !hasExplicit) {
    if (state.project?.workflow_scale === "lightweight") return null;
    if ((state.lifecycle?.current_stage ?? 1) < 7) return null;
  }

  const feelLocked = fs.existsSync(path.join(getLudicDir(projectDir), "feel-baseline.json"));
  const axes = {
    playability: latestCheckStatus(state, "playability"),
    feel: feelLocked ? "locked" : "not_saved",
    style: latestCheckStatus(state, "style"),
    performance: latestCheckStatus(state, "performance"),
  };
  const ready =
    axes.playability === "passed" &&
    axes.feel === "locked" &&
    axes.style === "passed" &&
    axes.performance === "passed";

  const experiential_criteria = Array.isArray(vs?.experiential_criteria) ? vs.experiential_criteria : [];
  const technical_criteria = Array.isArray(vs?.technical_criteria) ? vs.technical_criteria : [];
  const invariants = Array.isArray(vs?.invariants) ? vs.invariants : [];
  const variation_axes = Array.isArray(vs?.variation_axes) ? vs.variation_axes : [];
  const rejected_alternatives = Array.isArray(vs?.rejected_alternatives) ? vs.rejected_alternatives : [];
  const reference_paths = Array.isArray(vs?.reference_paths) ? vs.reference_paths : [];

  const scaling_advice = ready
    ? "Exemplar verified as a living reference. Keep invariants consistent, vary along defined variation axes rather than reskinning, and validate each derivative and its cross-system interactions individually."
    : "Do not multiply content yet. Validate this representative exemplar first; producing more content will not fix an unenjoyable core mechanic.";

  return {
    name: vs?.name ?? null,
    kind: vs?.kind ?? "vertical_slice",
    notes: vs?.notes ?? null,
    set_at: vs?.set_at ?? null,
    axes,
    ready,
    experiential_criteria,
    technical_criteria,
    invariants,
    variation_axes,
    rejected_alternatives,
    reference_paths,
    scaling_advice,
  };
}

/** Formats a single compact line for `ludic status`. */
export function verticalSliceLine(summary) {
  if (!summary) return "";
  const label = (v) => String(v).replace("_", " ");
  const title = summary.name ? ` (${summary.name})` : "";
  const status = summary.ready ? " [ready]" : "";
  return `Vertical slice${title}${status} • playability: ${label(summary.axes.playability)}, feel: ${label(summary.axes.feel)}, style: ${label(summary.axes.style)}, performance: ${label(summary.axes.performance)}`;
}

/**
 * Names or updates the representative vertical slice / living exemplar in STATE.json
 * and re-renders views. Omitted optional fields preserve existing values.
 */
export function setVerticalSlice(
  projectDir,
  {
    name,
    kind,
    notes,
    experiential_criteria,
    technical_criteria,
    invariants,
    variation_axes,
    rejected_alternatives,
    reference_paths,
    append = false,
  } = {}
) {
  const existing = loadState(projectDir).vertical_slice || {};
  const cleanName = String(name ?? existing.name ?? "").trim();
  if (!cleanName) throw new Error('Give the vertical slice a name, for example: ludic slice --name "Block A".');
  if (kind !== undefined && !EXEMPLAR_KINDS.includes(kind)) {
    throw new Error(`Unknown exemplar kind "${kind}". Use: ${EXEMPLAR_KINDS.join(", ")}.`);
  }

  const mergeList = (prev, next) => {
    if (next === undefined) return prev || [];
    const cleaned = cleanList(next);
    return append ? cleanList([...(prev || []), ...cleaned]) : cleaned;
  };
  const mergeRejected = (prev, next) => {
    if (next === undefined) return prev || [];
    const cleaned = normalizeRejected(next);
    if (!append) return cleaned;
    const seen = new Set((prev || []).map((r) => r.idea));
    return [...(prev || []), ...cleaned.filter((r) => !seen.has(r.idea))];
  };

  updateState(projectDir, (state) => {
    const prev = state.vertical_slice || {};
    state.vertical_slice = {
      name: cleanName,
      kind: kind ?? prev.kind ?? "vertical_slice",
      notes: notes !== undefined ? (String(notes ?? "").trim() || null) : (prev.notes ?? null),
      set_at: new Date().toISOString(),
      experiential_criteria: mergeList(prev.experiential_criteria, experiential_criteria),
      technical_criteria: mergeList(prev.technical_criteria, technical_criteria),
      invariants: mergeList(prev.invariants, invariants),
      variation_axes: mergeList(prev.variation_axes, variation_axes),
      rejected_alternatives: mergeRejected(prev.rejected_alternatives, rejected_alternatives),
      reference_paths: mergeList(prev.reference_paths, reference_paths),
    };
  });
  return verticalSliceSummary(projectDir, loadState(projectDir), { force: true });
}
