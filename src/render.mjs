import fs from "node:fs";
import path from "node:path";
import { getStageDefinition } from "./stages.mjs";

const GENERATED_HEADER = "<!-- Generated deterministically from ludic/STATE.json — do not edit manually; update STATE.json or run `ludic render`. -->\n\n";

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

export function renderStatusView(state) {
  const curNum = state.lifecycle.current_stage;
  const stageDef = getStageDefinition(curNum);
  const stageState = state.stages[String(curNum)];
  const total = stageState.criteria.length;
  const satisfied = stageState.criteria.filter((c) =>
    ["complete", "waived", "inapplicable"].includes(c.status)
  ).length;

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
    lines.push(`| ${c.id}: ${c.title} | ${statusLabel(c.status)} | ${ev} |`);
  }

  lines.push("");
  lines.push(`Biggest unresolved risk • ${state.handoff.riskiest_assumption}`);
  lines.push(`Recommended next action • ${state.handoff.recommended_next_action}`);

  const deferred = state.backlog.filter((b) => b.status === "deferred").map((b) => b.title);
  lines.push(`Deferred ideas • ${deferred.length ? deferred.join(", ") : "None recorded yet."}`);
  lines.push(
    `Available actions • ${(state.handoff.available_actions || []).join(", ")}.`
  );

  return lines.join("\n") + "\n";
}

export function renderProgressMarkdown(state) {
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
    const done = st.criteria.filter((c) => ["complete", "waived", "inapplicable"].includes(c.status)).length;
    lines.push(`| ${s} | ${st.name} | ${st.status} | ${done} / ${st.criteria.length} |`);
  }

  lines.push("");
  lines.push("## Active Stage Checklist");
  lines.push("");
  lines.push(renderStatusView(state).trimEnd());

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

export function renderHandoffMarkdown(state) {
  const curNum = state.lifecycle.current_stage;
  const stageDef = getStageDefinition(curNum);
  const recentExps = state.experiments.slice(-3);
  const recentDecs = state.decisions.slice(-3);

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
    "| ID | Item | Category | Target Stage | Status | Rationale |",
    "| :--- | :--- | :--- | :--- | :--- | :--- |",
  ];

  if (state.backlog.length === 0) {
    lines.push("| — | No deferred items recorded yet | — | — | — | — |");
  } else {
    for (const b of state.backlog) {
      lines.push(`| ${b.id} | ${b.title} | ${b.category} | Stage ${b.target_stage} | ${b.status} | ${b.rationale} |`);
    }
  }

  return lines.join("\n") + "\n";
}

export function renderAllViews(projectDir, state) {
  const ludicDir = path.join(path.resolve(projectDir), "ludic");
  fs.mkdirSync(ludicDir, { recursive: true });
  const files = [
    { name: "PROGRESS.md", content: renderProgressMarkdown(state) },
    { name: "HANDOFF.md", content: renderHandoffMarkdown(state) },
    { name: "BACKLOG.md", content: renderBacklogMarkdown(state) },
  ];
  const written = [];
  for (const f of files) {
    const outPath = path.join(ludicDir, f.name);
    fs.writeFileSync(outPath, f.content, "utf8");
    written.push(outPath);
  }
  return written;
}
