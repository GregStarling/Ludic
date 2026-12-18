import fs from "node:fs";
import path from "node:path";
import { writeFileAtomic } from "./store.mjs";
import { barLines } from "./bar.mjs";
import { dueBacklog, sortBacklog, titleOf } from "./backlog.mjs";
import { getStageDefinition } from "./stages.mjs";
import { intentHandoffLines } from "./intent.mjs";
import { verticalSliceLine, verticalSliceSummary } from "./vertical-slice.mjs";

/** Pages made from STATE.json, which people read but do not edit. */
export const GENERATED_VIEWS = ["PROGRESS.md", "HANDOFF.md", "BACKLOG.md", "CONTENT.md"];

const GENERATED_HEADER = "<!-- Generated deterministically from ludic/STATE.json — do not edit manually; update STATE.json or run `ludic render`. -->\n\n";

/** Text for one table cell. */
const cell = (text) => String(text ?? "").replace(/\s+/g, " ").replace(/\|/g, "\\|").trim() || "—";

function statusLabel(status) {
  const map = {
    complete: "Complete",
    in_progress: "In progress",
    awaiting_human: "Awaiting human evaluation",
    pending: "Pending",
    waived: "Waived",
    inapplicable: "Inapplicable",
  };
  return map[status] || status;
}

/** Criteria finished before evidence was required do not count until evidence is added. Nor do those about people until a person confirms them. */
const needsEvidence = (c) => c.legacy_unverified || (c.human_only && c.status === "complete" && !c.confirmed);
const isSatisfied = (c) => !needsEvidence(c) && ["complete", "waived", "inapplicable"].includes(c.status);

/** `bar` holds the lines about the bar for great, from barLines(). */
export function renderStatusView(state, bar = [], slice = null) {
  const curNum = state.lifecycle.current_stage;
  const stageDef = getStageDefinition(curNum);
  const stageState = state.stages[String(curNum)];
  const total = stageState.criteria.length;
  const satisfied = stageState.criteria.filter(isSatisfied).length;

  const lines = [
    `${state.project.name} | Development review`,
    `Stage ${curNum} of 9 • ${stageDef.name} (scale: ${state.project.workflow_scale})`,
    `Objective • ${state.handoff.objective || stageDef.objective}`,
    `Progress • ${satisfied} of ${total} criteria satisfied.`,
    "",
    "| Criterion | Status | Evidence |",
    "| :--- | :--- | :--- |",
  ];

  for (const c of stageState.criteria) {
    const ev = c.evidence_type ? `${c.evidence_type}${c.observer ? ` (${c.observer})` : ""}` : "—";
    lines.push(`| ${c.id}: ${c.title} | ${needsEvidence(c) ? "Needs evidence" : statusLabel(c.status)} | ${ev} |`);
  }

  lines.push("");
  if (bar.length) lines.push(...bar, "");
  if (slice) lines.push(verticalSliceLine(slice), "");
  lines.push(`Biggest unresolved risk • ${state.handoff.riskiest_assumption}`);
  lines.push(`Recommended next action • ${state.handoff.recommended_next_action}`);

  const due = dueBacklog(state);
  const later = sortBacklog(state.backlog).filter((b) => b.status === "deferred" && !due.includes(b)).map(titleOf);
  if (due.length) lines.push(`Set aside until now • ${due.map((b) => `${b.id} ${titleOf(b)}`).join(", ")}`);
  lines.push(`Deferred ideas • ${later.length ? later.join(", ") : "None recorded yet."}`);
  lines.push(
    `Available actions • ${(state.handoff.available_actions || []).join(", ")}.`
  );

  return lines.join("\n") + "\n";
}

export function renderProgressMarkdown(state, bar, slice = null) {
  const lines = [
    GENERATED_HEADER + `# ${state.project.name} — Progress`,
    "",
    `- **Current Stage:** ${state.lifecycle.current_stage} of 9 (${getStageDefinition(state.lifecycle.current_stage).name})`,
    `- **Workflow Scale:** ${state.project.workflow_scale}`,
    `- **Status:** ${state.project.status}`,
    `- **Updated:** ${state.project.updated_at}`,
    "",
    "## Stage Overview",
    "",
    "| Stage | Name | Status | Criteria Satisfied |",
    "| :--- | :--- | :--- | :--- |",
  ];

  for (let s = 1; s <= 9; s += 1) {
    const st = state.stages[String(s)];
    const done = st.criteria.filter(isSatisfied).length;
    lines.push(`| ${s} | ${st.name} | ${st.status} | ${done} / ${st.criteria.length} |`);
  }

  lines.push("");
  lines.push("## Active Stage Checklist");
  lines.push("");
  lines.push(renderStatusView(state, bar, slice).trimEnd());

  if (state.overrides.length > 0) {
    lines.push("");
    lines.push("## Recorded Overrides");
    lines.push("");
    for (const o of state.overrides) {
      lines.push(`- **${o.id}** (Stage ${o.stage}, ${o.date.slice(0, 10)}): Bypassed ${o.bypassed_criteria.join(", ")} — ${o.rationale} (authorized by ${o.authorized_by})`);
    }
  }

  return lines.join("\n") + "\n";
}

export function renderHandoffMarkdown(state, bar = [], slice = null, intentLines = null) {
  const curNum = state.lifecycle.current_stage;
  const stageDef = getStageDefinition(curNum);
  const recentExps = state.experiments.slice(-3);
  const recentDecs = state.decisions.slice(-3);
  const resolvedIntentLines = Array.isArray(intentLines) ? intentLines : intentHandoffLines(null, state);

  const lines = [
    GENERATED_HEADER + `# ${state.project.name} — Session Handoff`,
    "",
    `- **Stage:** ${curNum} of 9 (${stageDef.name})`,
    `- **Scale:** ${state.project.workflow_scale}`,
    `- **Updated:** ${state.handoff.updated_at}`,
    "",
    "## Current Focus",
    "",
    `- **Objective:** ${state.handoff.objective}`,
    `- **Riskiest Assumption:** ${state.handoff.riskiest_assumption}`,
    `- **Current Hypothesis:** ${state.handoff.current_hypothesis}`,
    `- **Recommended Next Action:** ${state.handoff.recommended_next_action}`,
    "",
    ...resolvedIntentLines,
    ...(bar.length ? ["## Bar for Great", "", ...bar.map((line) => `- ${line}`), ""] : []),
    ...(slice
      ? [
          "## Vertical Slice",
          "",
          `- **Slice:** ${slice.name || "Not named yet (`ludic slice --name ...`)"}${slice.kind && slice.kind !== "vertical_slice" ? ` (${slice.kind})` : ""}`,
          `- **Playability:** ${slice.axes.playability}`,
          `- **Feel Baseline:** ${slice.axes.feel.replace("_", " ")}`,
          `- **Style:** ${slice.axes.style.replace("_", " ")}`,
          `- **Performance:** ${slice.axes.performance.replace("_", " ")}`,
          `- **Ready to scale:** ${slice.ready ? "yes" : "no"}`,
          ...(slice.experiential_criteria?.length ? [`- **Experiential criteria:** ${slice.experiential_criteria.join("; ")}`] : []),
          ...(slice.technical_criteria?.length ? [`- **Technical criteria:** ${slice.technical_criteria.join("; ")}`] : []),
          ...(slice.invariants?.length ? [`- **Keep consistent (invariants):** ${slice.invariants.join("; ")}`] : []),
          ...(slice.variation_axes?.length ? [`- **Vary intentionally (avoid reskins):** ${slice.variation_axes.join("; ")}`] : []),
          ...(slice.rejected_alternatives?.length
            ? [`- **Rejected alternatives:** ${slice.rejected_alternatives.map((r) => `${r.idea} (${r.why_rejected})`).join("; ")}`]
            : []),
          ...(slice.reference_paths?.length ? [`- **Reference files:** ${slice.reference_paths.join(", ")}`] : []),
          ...(slice.invariants?.length || slice.variation_axes?.length || slice.experiential_criteria?.length
            ? [`- **Scaling note:** ${slice.scaling_advice}`]
            : []),
          "",
        ]
      : []),
    "## Open Questions",
    "",
  ];

  if (state.handoff.open_questions && state.handoff.open_questions.length > 0) {
    for (const q of state.handoff.open_questions) {
      lines.push(`- ${q}`);
    }
  } else {
    lines.push("- None recorded.");
  }

  lines.push("");
  const due = dueBacklog(state);
  if (due.length) {
    lines.push("## Set Aside Until This Stage", "", "Promote, cut or defer each of these again.", "");
    lines.push(...due.map((b) => `- **${b.id}** (${b.priority || "normal"}): ${titleOf(b)} — ${b.rationale}`), "");
  }
  lines.push("## Recent Experiments & Decisions");
  lines.push("");
  if (recentExps.length === 0 && recentDecs.length === 0) {
    lines.push("- None recorded yet.");
  } else {
    for (const e of recentExps) {
      lines.push(`- **${e.id}** (${e.outcome} / ${e.decision}): ${e.hypothesis}`);
    }
    for (const d of recentDecs) {
      lines.push(`- **${d.id}** (${d.status}): ${d.title} — ${d.decision}`);
    }
  }

  return lines.join("\n") + "\n";
}

export function renderBacklogMarkdown(state) {
  const lines = [
    GENERATED_HEADER + `# ${state.project.name} — Backlog`,
    "",
    "Deferred ideas and features saved to protect active stage focus.",
    "",
    "| ID | Item | Priority | Category | Target Stage | Status | Rationale |",
    "| :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
  ];

  if (state.backlog.length === 0) {
    lines.push("| — | No deferred items recorded yet | — | — | — | — | — |");
  } else {
    for (const b of sortBacklog(state.backlog)) {
      const why = b.status_reason ? `${b.rationale} ${b.status}: ${b.status_reason}` : b.rationale;
      lines.push(`| ${b.id} | ${cell(titleOf(b))} | ${b.priority || "normal"} | ${cell(b.category)} | Stage ${b.target_stage} | ${b.status} | ${cell(why)} |`);
    }
  }

  return lines.join("\n") + "\n";
}

export function renderContentMarkdown(state) {
  const { frozen_at, items } = state.content || { frozen_at: null, items: [] };
  const lines = [
    GENERATED_HEADER + `# ${state.project.name} — Content List`,
    "",
    frozen_at ? `Frozen on ${frozen_at.slice(0, 10)}. Every change of scope since then is in the decisions, with its reason.` : "Not frozen yet. Entering Stage 8 freezes it.",
    "",
    "| ID | Item | Tier | Status | Files |",
    "| :--- | :--- | :--- | :--- | :--- |",
    ...["must", "should", "cut"].flatMap((tier) => items.filter((item) => item.tier === tier))
      .map((item) => {
        const titleWithVar = item.variation ? `${item.title} (variation: ${item.variation})` : item.title;
        return `| ${item.id} | ${cell(titleWithVar)} | ${item.tier} | ${item.tier === "cut" ? "—" : item.status.replace("_", " ")} | ${cell((item.paths || []).join(", "))} |`;
      }),
  ];
  if (!items.length) lines.push("| — | Nothing listed yet | — | — | — |");
  return lines.join("\n") + "\n";
}

export function renderAllViews(projectDir, state) {
  const ludicDir = path.join(path.resolve(projectDir), "ludic");
  fs.mkdirSync(ludicDir, { recursive: true });
  const render = [renderProgressMarkdown, renderHandoffMarkdown, renderBacklogMarkdown, renderContentMarkdown];
  const bar = barLines(projectDir, state);
  const slice = verticalSliceSummary(projectDir, state);
  const intentLines = intentHandoffLines(projectDir, state);
  return GENERATED_VIEWS.map((name, i) => {
    const outPath = path.join(ludicDir, name);
    writeFileAtomic(outPath, render[i](state, bar, slice, intentLines));
    return outPath;
  });
}
