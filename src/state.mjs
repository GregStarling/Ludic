import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildInitialStages, getStageDefinition } from "./stages.mjs";
import { renderAllViews } from "./render.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

export function getLudicVersion() {
  const versionPath = path.join(REPO_ROOT, "VERSION");
  return fs.existsSync(versionPath) ? fs.readFileSync(versionPath, "utf8").trim() : "1.0.0";
}

export function slugify(text) {
  return String(text || "untitled-game")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "untitled-game";
}

export function getLudicDir(projectDir) {
  return path.join(path.resolve(projectDir), "ludic");
}

export function getStatePath(projectDir) {
  return path.join(getLudicDir(projectDir), "STATE.json");
}

export function createInitialState(options = {}) {
  const now = options.now || new Date().toISOString();
  const name = options.name || path.basename(path.resolve(options.projectDir || ".")) || "Untitled Game";
  const scale = options.scale || "standard";
  if (!["lightweight", "standard", "full"].includes(scale)) {
    throw new Error(`Invalid workflow_scale "${scale}". Expected lightweight, standard, or full.`);
  }
  const stageNum = options.stage ? Number(options.stage) : 1;
  const stageDef = getStageDefinition(stageNum);
  const stages = buildInitialStages(scale);

  if (options.adopted && stageNum > 1) {
    for (let s = 1; s < stageNum; s += 1) {
      stages[String(s)].status = "imported";
    }
    stages[String(stageNum)].status = "in_progress";
  }

  return {
    schema_version: "1.0.0",
    ludic_version: getLudicVersion(),
    project: {
      name,
      slug: slugify(name),
      genre: options.genre || "unspecified",
      platform: options.platform || "unspecified",
      engine: options.engine || "unspecified",
      workflow_scale: scale,
      adopted: Boolean(options.adopted),
      adopted_at_stage: options.adopted ? stageNum : null,
      status: "active",
      created_at: now,
      updated_at: now,
    },
    lifecycle: {
      current_stage: stageNum,
      history: [
        {
          action: options.adopted ? "adopt" : "init",
          from_stage: null,
          to_stage: stageNum,
          date: now,
          reason: options.reason || (options.adopted ? `Adopted existing project at Stage ${stageNum} (${stageDef.name}).` : "Initialized new Ludic project."),
          override: false,
        },
      ],
    },
    stages,
    experiments: [],
    playtests: [],
    decisions: [],
    backlog: [],
    scorecards: [],
    audit_baselines: [],
    overrides: [],
    handoff: {
      objective: stageDef.objective,
      riskiest_assumption: options.riskiest_assumption || "Unidentified — define the riskiest assumption before building.",
      current_hypothesis: options.current_hypothesis || "None active yet.",
      recommended_next_action: `Complete Stage ${stageNum} (${stageDef.name}) discovery and record core assumptions.`,
      available_actions: ["review checklist", "log experiment", "record decision", "run critique", "update handoff"],
      open_questions: [],
      updated_at: now,
    },
  };
}

export function loadState(projectDir) {
  const statePath = getStatePath(projectDir);
  if (!fs.existsSync(statePath)) {
    throw new Error(`No Ludic STATE.json found at ${statePath}. Run "ludic init" or "ludic adopt" first.`);
  }
  const raw = fs.readFileSync(statePath, "utf8");
  return JSON.parse(raw);
}

export function saveState(projectDir, state) {
  const validation = validateState(state);
  if (!validation.valid) {
    throw new Error(`Refusing to write invalid STATE.json: ${validation.errors.join("; ")}`);
  }
  state.project.updated_at = new Date().toISOString();
  const statePath = getStatePath(projectDir);
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + "\n", "utf8");
  renderAllViews(projectDir, state);
  return state;
}

export function validateState(state) {
  const errors = [];
  if (!state || typeof state !== "object") {
    return { valid: false, errors: ["State must be a JSON object."] };
  }
  const requiredTop = [
    "schema_version",
    "ludic_version",
    "project",
    "lifecycle",
    "stages",
    "experiments",
    "playtests",
    "decisions",
    "backlog",
    "scorecards",
    "audit_baselines",
    "overrides",
    "handoff",
  ];
  for (const key of requiredTop) {
    if (!(key in state)) errors.push(`Missing top-level key "${key}".`);
  }
  if (state.project) {
    if (!state.project.name) errors.push("project.name is required.");
    if (!["lightweight", "standard", "full"].includes(state.project.workflow_scale)) {
      errors.push(`Invalid project.workflow_scale "${state.project.workflow_scale}".`);
    }
  }
  if (state.lifecycle) {
    const cur = state.lifecycle.current_stage;
    if (!Number.isInteger(cur) || cur < 1 || cur > 9) {
      errors.push(`Invalid lifecycle.current_stage "${cur}".`);
    }
  }
  if (state.stages) {
    for (let s = 1; s <= 9; s += 1) {
      const st = state.stages[String(s)];
      if (!st) {
        errors.push(`Missing stage "${s}".`);
        continue;
      }
      for (const c of st.criteria || []) {
        if (c.human_only && c.status === "complete") {
          if (!["human_playtest", "behavioral_observed"].includes(c.evidence_type)) {
            errors.push(`Criterion ${c.id} is human_only but completed with evidence_type="${c.evidence_type}".`);
          }
          if (!c.observer || !c.date || !c.summary) {
            errors.push(`Criterion ${c.id} is human_only and complete but lacks observer/date/summary.`);
          }
        }
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

function writeStarterDocIfMissing(destPath, templateFile, replacements, report) {
  if (fs.existsSync(destPath)) {
    report.preserved.push(destPath);
    return;
  }
  const srcPath = path.join(REPO_ROOT, "starter", "project", templateFile);
  let content = fs.readFileSync(srcPath, "utf8");
  for (const [k, v] of Object.entries(replacements)) {
    content = content.replaceAll(`{{${k}}}`, String(v));
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, content, "utf8");
  report.created.push(destPath);
}

export function initProject(projectDir, options = {}) {
  const absDir = path.resolve(projectDir);
  const ludicDir = getLudicDir(absDir);
  const statePath = getStatePath(absDir);

  const report = {
    projectDir: absDir,
    ludicDir,
    created: [],
    preserved: [],
    generated: [],
    alreadyInitialized: fs.existsSync(statePath),
  };

  fs.mkdirSync(ludicDir, { recursive: true });

  let state;
  if (fs.existsSync(statePath)) {
    state = loadState(absDir);
    report.preserved.push(statePath);
  } else {
    state = createInitialState({ ...options, projectDir: absDir });
    fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + "\n", "utf8");
    report.created.push(statePath);
  }

  const replacements = {
    GAME_NAME: state.project.name,
    GENRE: state.project.genre,
    PLATFORM: state.project.platform,
    ENGINE: state.project.engine,
    DATE: state.project.created_at.slice(0, 10),
    STAGE: String(state.lifecycle.current_stage),
  };

  for (const doc of ["VISION.md", "DESIGN.md", "DECISIONS.md", "EXPERIMENTS.md", "PLAYTESTS.md"]) {
    writeStarterDocIfMissing(path.join(ludicDir, doc), doc, replacements, report);
  }

  const rendered = renderAllViews(absDir, state);
  report.generated.push(...rendered);

  return { state, report };
}

export function adoptProject(projectDir, options = {}) {
  const stageNum = Number(options.stage || 1);
  getStageDefinition(stageNum);
  return initProject(projectDir, {
    ...options,
    stage: stageNum,
    adopted: true,
    reason: options.reason || `Adopted existing project at Stage ${stageNum}.`,
  });
}

export function updateCriterion(projectDir, stageNum, criterionId, payload = {}) {
  const state = loadState(projectDir);
  const stage = state.stages[String(Number(stageNum))];
  if (!stage) {
    throw new Error(`Stage "${stageNum}" not found in STATE.json.`);
  }
  const criterion = stage.criteria.find((c) => c.id === criterionId);
  if (!criterion) {
    throw new Error(`Criterion "${criterionId}" not found in Stage ${stageNum}.`);
  }

  const nextStatus = payload.status || criterion.status;
  const validStatuses = ["pending", "in_progress", "awaiting_human", "complete", "waived", "inapplicable"];
  if (!validStatuses.includes(nextStatus)) {
    throw new Error(`Invalid criterion status "${nextStatus}".`);
  }

  const evidenceType = payload.evidence_type ?? criterion.evidence_type;
  const observer = payload.observer ?? criterion.observer;
  const date = payload.date ?? (nextStatus === "complete" ? new Date().toISOString().slice(0, 10) : criterion.date);
  const summary = payload.summary ?? criterion.summary;
  const ref = payload.ref ?? criterion.ref;

  if (criterion.human_only && nextStatus === "complete") {
    if (!["human_playtest", "behavioral_observed"].includes(evidenceType)) {
      throw new Error(
        `Cannot mark human_only criterion "${criterionId}" complete with evidence_type="${evidenceType}". Requires "human_playtest" or "behavioral_observed".`
      );
    }
    if (!observer || !String(observer).trim() || !summary || !String(summary).trim()) {
      throw new Error(
        `Cannot mark human_only criterion "${criterionId}" complete without non-empty observer and summary.`
      );
    }
  }

  if (nextStatus === "waived" || nextStatus === "inapplicable") {
    if (!summary || !String(summary).trim()) {
      throw new Error(`Marking "${criterionId}" as ${nextStatus} requires a rationale summary.`);
    }
    stage.exclusions.push({
      criterion_id: criterionId,
      reason: summary,
      approved_by: observer || "user",
      date: date || new Date().toISOString().slice(0, 10),
    });
  }

  criterion.status = nextStatus;
  criterion.evidence_type = evidenceType;
  criterion.observer = observer;
  criterion.date = date;
  criterion.summary = summary;
  criterion.ref = ref;

  saveState(projectDir, state);
  return { state, criterion };
}

export function advanceStage(projectDir, options = {}) {
  const state = loadState(projectDir);
  const curNum = state.lifecycle.current_stage;
  if (curNum >= 9) {
    throw new Error("Project is already at Stage 9 (Refinement and release).");
  }
  const curStage = state.stages[String(curNum)];
  const incompleteRequired = curStage.criteria.filter(
    (c) => c.required && !["complete", "waived", "inapplicable"].includes(c.status)
  );

  if (incompleteRequired.length > 0 && !options.override) {
    const names = incompleteRequired.map((c) => `${c.id} (${c.title}) [${c.status}]`).join("; ");
    throw new Error(
      `Cannot advance from Stage ${curNum} (${curStage.name}): missing verified evidence for required criteria: ${names}`
    );
  }

  const now = new Date().toISOString();
  if (incompleteRequired.length > 0 && options.override) {
    if (!options.rationale || !String(options.rationale).trim()) {
      throw new Error("Advancing with --override requires a non-empty rationale.");
    }
    state.overrides.push({
      id: `OVR-${state.overrides.length + 1}`,
      date: now,
      stage: curNum,
      bypassed_criteria: incompleteRequired.map((c) => c.id),
      rationale: options.rationale,
      authorized_by: options.authorizedBy || "user",
    });
    state.decisions.push({
      id: `DEC-${state.decisions.length + 1}`,
      date: now.slice(0, 10),
      title: `Override advance from Stage ${curNum} to Stage ${curNum + 1}`,
      decision: `User authorized advancing past incomplete criteria: ${incompleteRequired.map((c) => c.id).join(", ")}`,
      rationale: options.rationale,
      status: "accepted",
    });
  }

  curStage.status = "completed";
  const nextNum = curNum + 1;
  const nextDef = getStageDefinition(nextNum);
  state.stages[String(nextNum)].status = "in_progress";
  state.lifecycle.current_stage = nextNum;
  state.lifecycle.history.push({
    action: "advance",
    from_stage: curNum,
    to_stage: nextNum,
    date: now,
    reason: options.reason || `Advanced to Stage ${nextNum} (${nextDef.name}).`,
    override: Boolean(options.override && incompleteRequired.length > 0),
  });
  state.handoff.objective = nextDef.objective;
  state.handoff.recommended_next_action = `Begin Stage ${nextNum} (${nextDef.name}): ${nextDef.primary_question}`;
  state.handoff.updated_at = now;

  saveState(projectDir, state);
  return state;
}

export function revisitStage(projectDir, targetStageNum, reason) {
  if (!reason || !String(reason).trim()) {
    throw new Error("Revisiting an earlier stage requires a non-empty reason.");
  }
  const target = Number(targetStageNum);
  const targetDef = getStageDefinition(target);
  const state = loadState(projectDir);
  const from = state.lifecycle.current_stage;
  const now = new Date().toISOString();

  state.stages[String(target)].status = "revisited";
  state.lifecycle.current_stage = target;
  state.lifecycle.history.push({
    action: "revisit",
    from_stage: from,
    to_stage: target,
    date: now,
    reason,
    override: false,
  });
  state.decisions.push({
    id: `DEC-${state.decisions.length + 1}`,
    date: now.slice(0, 10),
    title: `Revisit Stage ${target} (${targetDef.name}) from Stage ${from}`,
    decision: `Returned to Stage ${target} (${targetDef.name})`,
    rationale: reason,
    status: "accepted",
  });
  state.handoff.objective = targetDef.objective;
  state.handoff.recommended_next_action = `Address revisit reason in Stage ${target} (${targetDef.name}): ${reason}`;
  state.handoff.updated_at = now;

  saveState(projectDir, state);
  return state;
}

export function addExperiment(projectDir, exp) {
  const state = loadState(projectDir);
  const id = exp.id || `EXP-${String(state.experiments.length + 1).padStart(3, "0")}`;
  const record = {
    id,
    date: exp.date || new Date().toISOString().slice(0, 10),
    stage: exp.stage ?? state.lifecycle.current_stage,
    hypothesis: exp.hypothesis || "Unspecified hypothesis",
    assumption: exp.assumption || "",
    variants: exp.variants || [],
    success_criteria: exp.success_criteria || "",
    outcome: exp.outcome || "planned",
    decision: exp.decision || "pending",
    learning: exp.learning || "",
  };
  state.experiments.push(record);
  saveState(projectDir, state);
  return { state, record };
}

export function addDecision(projectDir, dec) {
  const state = loadState(projectDir);
  const id = dec.id || `DEC-${String(state.decisions.length + 1).padStart(3, "0")}`;
  const record = {
    id,
    date: dec.date || new Date().toISOString().slice(0, 10),
    title: dec.title || "Decision",
    decision: dec.decision || "",
    alternatives: dec.alternatives || [],
    rationale: dec.rationale || "",
    status: dec.status || "accepted",
  };
  state.decisions.push(record);
  saveState(projectDir, state);
  return { state, record };
}

export function addPlaytest(projectDir, pt) {
  const state = loadState(projectDir);
  const id = pt.id || `PT-${String(state.playtests.length + 1).padStart(3, "0")}`;
  const record = {
    id,
    date: pt.date || new Date().toISOString().slice(0, 10),
    stage: pt.stage ?? state.lifecycle.current_stage,
    observer: pt.observer || "unknown",
    testers: pt.testers || 1,
    hypothesis: pt.hypothesis || "",
    findings: pt.findings || "",
    contradicts_ai: Boolean(pt.contradicts_ai),
  };
  state.playtests.push(record);
  saveState(projectDir, state);
  return { state, record };
}

export function addBacklogItem(projectDir, item) {
  const state = loadState(projectDir);
  const id = item.id || `BL-${String(state.backlog.length + 1).padStart(3, "0")}`;
  const record = {
    id,
    title: item.title,
    category: item.category || "deferred_feature",
    target_stage: item.target_stage ?? 8,
    rationale: item.rationale || "Deferred to protect current stage scope.",
    status: item.status || "deferred",
  };
  state.backlog.push(record);
  saveState(projectDir, state);
  return { state, record };
}

export function updateHandoff(projectDir, updates = {}) {
  const state = loadState(projectDir);
  state.handoff = {
    ...state.handoff,
    ...updates,
    updated_at: new Date().toISOString(),
  };
  saveState(projectDir, state);
  return state;
}

export function checkDrift(projectDir) {
  const absDir = path.resolve(projectDir);
  const ludicDir = getLudicDir(absDir);
  const statePath = getStatePath(absDir);
  if (!fs.existsSync(statePath)) {
    return { initialized: false, issues: ["ludic/STATE.json does not exist."] };
  }
  const state = loadState(absDir);
  const stateMtime = fs.statSync(statePath).mtimeMs;
  const issues = [];

  for (const genFile of ["PROGRESS.md", "HANDOFF.md", "BACKLOG.md"]) {
    const p = path.join(ludicDir, genFile);
    if (!fs.existsSync(p)) {
      issues.push(`Missing generated view: ludic/${genFile} (run "ludic render").`);
    } else if (fs.statSync(p).mtimeMs + 1000 < stateMtime) {
      issues.push(`Stale generated view: ludic/${genFile} is older than STATE.json (run "ludic render").`);
    }
  }

  for (const doc of ["VISION.md", "DESIGN.md", "DECISIONS.md", "EXPERIMENTS.md", "PLAYTESTS.md"]) {
    const p = path.join(ludicDir, doc);
    if (!fs.existsSync(p)) {
      issues.push(`Missing starter document: ludic/${doc}.`);
    }
  }

  const validation = validateState(state);
  if (!validation.valid) {
    issues.push(...validation.errors);
  }

  return {
    initialized: true,
    clean: issues.length === 0,
    issues,
  };
}
