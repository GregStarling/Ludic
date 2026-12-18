/**
 * Slim 4-axis Vertical Slice quality-floor rollup (LUDIC-M16).
 * Reads existing Ludic checks and feel baseline without duplicating records,
 * and stays invisible in lightweight mode or early stages unless explicitly set.
 */

import fs from "node:fs";
import path from "node:path";
import { getLudicDir, loadState, updateState } from "./state.mjs";

function latestCheckStatus(state, kind) {
  const match = (state.checks || []).filter((c) => c && c.kind === kind).at(-1);
  if (!match) return "not_run";
  return match.passed ? "passed" : "failed";
}

/**
 * Computes the 4-axis vertical slice summary (playability, feel, style, performance).
 * Returns null in lightweight projects or before Stage 7 unless a slice was explicitly named
 * or `force` is true (e.g. `ludic slice`).
 */
export function verticalSliceSummary(projectDir, state, { force = false } = {}) {
  const hasExplicit = Boolean(state.vertical_slice?.name);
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

  return {
    name: state.vertical_slice?.name ?? null,
    notes: state.vertical_slice?.notes ?? null,
    set_at: state.vertical_slice?.set_at ?? null,
    axes,
    ready,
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

/** Names or updates the representative vertical slice in STATE.json and re-renders views. */
export function setVerticalSlice(projectDir, { name, notes = "" } = {}) {
  const cleanName = String(name ?? "").trim();
  if (!cleanName) throw new Error('Give the vertical slice a name, for example: ludic slice --name "Block A".');
  updateState(projectDir, (state) => {
    state.vertical_slice = {
      name: cleanName,
      notes: String(notes ?? "").trim() || null,
      set_at: new Date().toISOString(),
    };
  });
  return verticalSliceSummary(projectDir, loadState(projectDir), { force: true });
}
