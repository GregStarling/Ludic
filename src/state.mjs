import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildInitialStages, getStageDefinition } from "./stages.mjs";
import { GENERATED_VIEWS, renderAllViews } from "./render.mjs";
import { barBlocks, barLines, barRecordProblems, explainBlocks, noBarText, readBar } from "./bar.mjs";
import { contentProblem, emptyContent, freezeWith, frozenFilesProblem } from "./content.mjs";
import { checkAssets } from "./assets.mjs";
import { countRecords, evidenceOrigin, evidenceProblems, lacksPerson, tidyRef } from "./evidence.mjs";
import { listGameFiles } from "./probe.mjs";
import { requirePerson } from "./person.mjs";
import { STATE_SCHEMA_VERSION, checkStateFormat, migrateState } from "./migrate.mjs";
import { sha256, undoOnFailure, withProjectLock, writeFileAtomic, writeJsonAtomic } from "./store.mjs";
import { notKeptByGit } from "./private-folders.mjs";
import { tuningPathProblems } from "./tuning-path.mjs";
import { getLudicVersion } from "./version.mjs";

export { getLudicVersion };
export { addBacklogItem } from "./backlog.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

/** What each loaded state looked like on disk, so a save can tell if someone else changed it since. */
const loadedFrom = new WeakMap();
const SAVE_ATTEMPTS = 5;
/** Files that a project gets progressively by phase, and that people then write in. */
const STARTER_FILES = ["VISION.md", "DESIGN.md", "ART.md", "AUDIO.md", "UI.md", "STYLE.json", "BUDGET.json", "DECISIONS.md", "EXPERIMENTS.md", "PLAYTESTS.md"];
const TOY_STARTER_FILES = ["VISION.md"];
const LOOP_STARTER_FILES = ["VISION.md", "DESIGN.md", "DECISIONS.md", "EXPERIMENTS.md", "PLAYTESTS.md"];

export function requiredStarterFiles(stage = 1) {
  const num = Number(stage) || 1;
  if (num <= 4) return TOY_STARTER_FILES;
  if (num <= 7) return LOOP_STARTER_FILES;
  return STARTER_FILES;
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

  if (stageNum > 1) {
    if (options.adopted) {
      for (let s = 1; s < stageNum; s += 1) {
        stages[String(s)].status = "imported";
      }
    } else {
      stages["1"].status = "pending";
    }
    stages[String(stageNum)].status = "in_progress";
  }

  return {
    schema_version: STATE_SCHEMA_VERSION,
    ludic_version: getLudicVersion(),
    project: {
      name,
      slug: slugify(name),
      genre: options.genre || "unspecified",
      platform: options.platform || "unspecified",
      engine: options.engine || "unspecified",
      workflow_scale: scale,
      ...(options.progressive ? { progressive: true } : {}),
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
    content: emptyContent(),
    scorecards: [],
    audit_baselines: [],
    overrides: [],
    checks: [],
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

const promotionNote = (projectDir) => path.join(getLudicDir(projectDir), ".promoting.json");

/** A promotion changes two files. This note exists only between the two, so an interruption can be noticed and finished. */
export function notePromotion(projectDir, note) {
  if (note) writeJsonAtomic(promotionNote(projectDir), note);
  else fs.rmSync(promotionNote(projectDir), { force: true });
}

export function readUnfinishedPromotion(projectDir) {
  try {
    return JSON.parse(fs.readFileSync(promotionNote(projectDir), "utf8"));
  } catch {
    return null;
  }
}

export function loadState(projectDir) {
  const statePath = getStatePath(projectDir);
  if (!fs.existsSync(statePath)) {
    throw new Error(`No Ludic STATE.json found at ${statePath}. Run "ludic init" or "ludic adopt" first.`);
  }
  const raw = fs.readFileSync(statePath, "utf8");
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(`${statePath} is not valid JSON (${err.message}). Nothing was changed.`);
  }
  const { state, steps } = migrateState(parsed, statePath);
  loadedFrom.set(state, { hash: sha256(raw), needsUpgrade: steps.length > 0 });
  return state;
}

/** Call before changing other files, so a refused command leaves the whole project untouched. */
export function assertRecordsWritable(projectDir) {
  if (!fs.existsSync(getStatePath(projectDir))) return;
  refuseIfOutdated(projectDir, loadState(projectDir));
  for (const name of ["STATE.json", "BAR.json", ...GENERATED_VIEWS, "DECISIONS.md", "EXPERIMENTS.md", "PLAYTESTS.md"]) {
    const file = path.join(getLudicDir(projectDir), name);
    if (!fs.existsSync(file)) continue;
    try {
      fs.accessSync(file, fs.constants.W_OK);
    } catch {
      throw new Error(`ludic/${name} is read-only. Nothing was changed.`);
    }
  }
}

function refuseIfOutdated(projectDir, state) {
  if (!loadedFrom.get(state)?.needsUpgrade) return;
  throw new Error(
    `This project uses an older Ludic format. Run this first; it saves a backup:\n  ludic upgrade --dir "${path.resolve(projectDir)}"\nNothing was changed.`
  );
}

class ChangedSinceRead extends Error {}

/**
 * Reads, changes and saves the state as one step that no other Ludic process can interrupt.
 * Other programs do not use the lock, so when one saves in between, this starts again from its version.
 * The change must therefore only touch the state it is given.
 */
export function updateState(projectDir, change) {
  return withProjectLock(projectDir, () => {
    for (let attempt = 1; ; attempt += 1) {
      const state = loadState(projectDir);
      refuseIfOutdated(projectDir, state);
      const result = change(state);
      try {
        saveState(projectDir, state);
        return result;
      } catch (err) {
        if (!(err instanceof ChangedSinceRead) || attempt === SAVE_ATTEMPTS) throw err;
      }
    }
  });
}

/** STATE.json and the pages made from it, which must be saved together. */
export function stateFiles(projectDir) {
  return ["STATE.json", ...GENERATED_VIEWS].map((name) => path.join(getLudicDir(projectDir), name));
}

export function saveState(projectDir, state) {
  return withProjectLock(projectDir, () => writeState(projectDir, state));
}

function writeState(projectDir, state) {
  const statePath = getStatePath(projectDir);
  if (fs.existsSync(statePath)) refuseIfOutdated(projectDir, state);
  const refuseIfChanged = () => {
    if (!fs.existsSync(statePath)) return;
    if (loadedFrom.get(state)?.hash !== sha256(fs.readFileSync(statePath, "utf8"))) {
      throw new ChangedSinceRead("STATE.json changed after it was read, so nothing was saved. Load it again and retry.");
    }
  };
  refuseIfChanged();
  const validation = validateState(state);
  if (!validation.valid) {
    throw new Error(`Refusing to write invalid STATE.json: ${validation.errors.join("; ")}`);
  }
  state.project.updated_at = new Date().toISOString();
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  const content = JSON.stringify(state, null, 2) + "\n";
  undoOnFailure(stateFiles(projectDir), () => {
    writeFileAtomic(statePath, content, { beforeReplace: refuseIfChanged });
    renderAllViews(projectDir, state);
  });
  loadedFrom.set(state, { hash: sha256(content), needsUpgrade: false });
  return state;
}

/** Backs up and converts an older STATE.json. Safe to run on a project that is already current. */
export function upgradeProject(projectDir) {
  return withProjectLock(projectDir, () => {
    const statePath = getStatePath(projectDir);
    if (!fs.existsSync(statePath)) return { upgraded: false, reason: "No Ludic project records here." };
    const raw = fs.readFileSync(statePath);
    const before = JSON.parse(raw.toString("utf8"));
    if (checkStateFormat(before, statePath) === "current") {
      return { upgraded: false, reason: `Already on format ${STATE_SCHEMA_VERSION}.` };
    }
    const { state, steps } = migrateState(before, statePath);
    state.ludic_version = getLudicVersion();
    for (const c of Object.values(state.stages).flatMap((s) => s.criteria)) {
      if (c.status === "complete" && (lacksPerson(c) || evidenceProblems(projectDir, state, c).length)) c.legacy_unverified = true;
    }
    const validation = validateState(state);
    if (!validation.valid) {
      throw new Error(`Cannot upgrade ${statePath}: ${validation.errors.join("; ")}. Nothing was changed.`);
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const backup = path.join(getLudicDir(projectDir), "backups", `STATE-${before.schema_version}-${stamp}.json`);
    const added = { created: [], preserved: [] };
    undoOnFailure([backup, ...stateFiles(projectDir)], () => {
      fs.mkdirSync(path.dirname(backup), { recursive: true });
      writeFileAtomic(backup, raw);
      writeJsonAtomic(statePath, state);
      renderAllViews(projectDir, state);
      writeStarterFiles(projectDir, state, added);
    });
    const needsEvidence = Object.values(state.stages).flatMap((s) => s.criteria.filter((c) => c.legacy_unverified).map((c) => c.id));
    return { upgraded: true, from: before.schema_version, to: state.schema_version, backup, steps, added_files: added.created, needs_evidence: needsEvidence };
  });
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
    "checks",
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
        if (c.status === "complete" && !c.legacy_unverified && !(c.evidence_type && c.summary && c.ref)) {
          errors.push(`Criterion ${c.id} is complete but lacks evidence_type/summary/ref.`);
        }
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
  fs.mkdirSync(getLudicDir(absDir), { recursive: true });
  return withProjectLock(absDir, () => createProjectFiles(absDir, options));
}

function createProjectFiles(absDir, options) {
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

  let state;
  if (fs.existsSync(statePath)) {
    state = loadState(absDir);
    report.preserved.push(statePath);
  } else {
    state = createInitialState({ ...options, projectDir: absDir });
    writeJsonAtomic(statePath, state);
    report.created.push(statePath);
  }

  writeStarterFiles(absDir, state, report, { progressive: Boolean(state.project?.progressive && !options.allFiles) });

  const rendered = renderAllViews(absDir, state);
  report.generated.push(...rendered);

  return { state, report };
}

function writeStarterFiles(projectDir, state, report, { progressive = Boolean(state.project?.progressive) } = {}) {
  const replacements = {
    GAME_NAME: state.project.name,
    GENRE: state.project.genre,
    PLATFORM: state.project.platform,
    ENGINE: state.project.engine,
    DATE: state.project.created_at.slice(0, 10),
    STAGE: String(state.lifecycle.current_stage),
  };

  const docs = progressive ? requiredStarterFiles(state.lifecycle.current_stage) : STARTER_FILES;
  for (const doc of docs) {
    writeStarterDocIfMissing(path.join(getLudicDir(projectDir), doc), doc, replacements, report);
  }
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
  return updateState(projectDir, (state) => {
    const criterion = changeCriterion(projectDir, state, stageNum, criterionId, payload);
    return { state, criterion };
  });
}

/** Statuses that close a criterion. */
const CLOSED = ["complete", "waived", "inapplicable"];

/**
 * What a person has to confirm before this change, or null when nobody has to. Finds every other problem first, so
 * nobody is asked about something that cannot be saved.
 */
export function askAboutCriterion(projectDir, stageNum, criterionId, payload = {}) {
  const state = loadState(projectDir);
  const criterion = changeCriterion(projectDir, state, stageNum, criterionId, payload, { isPreview: true });
  if (!criterion.human_only || !CLOSED.includes(criterion.status)) return null;
  const cited = String(criterion.ref ?? "").split(",").map((r) => r.trim());
  const playtests = state.playtests.filter((pt) => cited.includes(pt.id) || cited.includes(pt.bundle));
  return [
    criterion.status === "complete" ? `Complete ${criterion.id} (${criterion.title})?` : `Mark ${criterion.id} (${criterion.title}) as ${criterion.status}, without testing it with people?`,
    ...(criterion.status === "complete" ? playtests.map((pt) => `- ${pt.id}, ${pt.date}, ${pt.testers} tester(s), recorded by ${pt.observer}: ${pt.findings}`) : []),
    `- Summary: ${criterion.summary}`,
    criterion.status === "complete" ? "By confirming, you say that real people played and that this is what happened." : "By confirming, you decide this yourself.",
  ].join("\n");
}

function changeCriterion(projectDir, state, stageNum, criterionId, payload, { isPreview = false } = {}) {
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

  if (CLOSED.includes(nextStatus) && stage.stage > state.lifecycle.current_stage) {
    throw new Error(`Stage ${stage.stage} has not been reached yet. The project is in Stage ${state.lifecycle.current_stage}, so "${criterionId}" cannot be completed or left out. Nothing was changed.`);
  }

  const evidenceType = payload.evidence_type ?? criterion.evidence_type;
  const observer = payload.observer ?? criterion.observer;
  const date = payload.date ?? (nextStatus === "complete" ? new Date().toISOString().slice(0, 10) : criterion.date);
  const summary = payload.summary ?? criterion.summary;
  const ref = payload.ref ? tidyRef(projectDir, state, payload.ref) : criterion.ref;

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

  if (nextStatus === "complete") {
    const problems = evidenceProblems(projectDir, state, { id: criterionId, evidence_type: evidenceType, summary, ref, observer, previous: criterion.previous, reopened: criterion.reopened });
    if (!problems.length) problems.push(...newAssetProblems(projectDir, criterionId));
    if (problems.length) {
      throw new Error(`Cannot complete "${criterionId}": ${problems.join("; ")}.`);
    }
  }

  if (nextStatus === "waived" || nextStatus === "inapplicable") {
    if (!summary || !String(summary).trim()) {
      throw new Error(`Marking "${criterionId}" as ${nextStatus} requires a rationale summary.`);
    }
    if (!observer || !String(observer).trim()) {
      throw new Error(`Marking "${criterionId}" as ${nextStatus} needs the name of the person who decided it: --observer NAME.`);
    }
  }

  if (CLOSED.includes(nextStatus) && getStageDefinition(stage.stage).criteria.find((c) => c.id === criterionId)?.needs_bar) {
    const blocks = barBlocks(projectDir, state, "release");
    if (blocks.length) throw new Error(explainBlocks("release", blocks));
  }
  // Asked last, so a person only sees what can really be saved.
  const confirmed = criterion.human_only && CLOSED.includes(nextStatus) && !isPreview ? requirePerson(payload.confirmation) : null;

  if (nextStatus === "waived" || nextStatus === "inapplicable") {
    stage.exclusions.push({
      criterion_id: criterionId,
      reason: summary,
      approved_by: observer,
      date: date || new Date().toISOString().slice(0, 10),
    });
  }

  const origin = nextStatus === "complete" ? evidenceOrigin(projectDir, state, ref) : null;

  criterion.status = nextStatus;
  criterion.evidence_type = evidenceType;
  criterion.observer = observer;
  criterion.date = date;
  criterion.summary = summary;
  criterion.ref = ref;
  delete criterion.legacy_unverified;
  delete criterion.build;
  delete criterion.ref_files;
  delete criterion.confirmed;
  if (confirmed) criterion.confirmed = confirmed;
  if (origin) Object.assign(criterion, origin);
  return criterion;
}

export function advanceStage(projectDir, options = {}) {
  const absDir = path.resolve(projectDir);
  return withProjectLock(absDir, () => {
    const advance = () => updateState(absDir, (state) => moveToNextStage(absDir, state, options));
    const { lifecycle, content } = loadState(absDir);
    // Production starts with the content list and the files that the game has at that moment.
    const nextState = lifecycle.current_stage === 7 && !content?.frozen_at ? freezeWith(absDir, listGameFiles(absDir), advance) : advance();
    writeStarterFiles(absDir, nextState, { created: [], preserved: [] });
    return nextState;
  });
}

/** The saved result of the asset check says nothing about a file that was added after it, so Ludic looks again. */
function newAssetProblems(projectDir, criterionId) {
  if (criterionId !== "S09-C3") return [];
  let result;
  try {
    result = checkAssets(projectDir, { release: true });
  } catch (err) {
    return [`the asset check cannot run now: ${err.message}`];
  }
  return result.status === "passed" ? [] : ['the asset check does not pass now; run "ludic assets-check --release" to see why'];
}

const NEEDS_PERSON = 'a person has to confirm it. Run "ludic criterion" for it again in a terminal window';

/** Required criteria that still block the current stage, each with the reason. */
function blockingCriteria(projectDir, state, stage) {
  const blocking = [];
  for (const c of stage.criteria) {
    if (!c.required || c.status === "waived" || c.status === "inapplicable") continue;
    if (c.status !== "complete") {
      blocking.push({ id: c.id, title: c.title, reason: c.status });
      continue;
    }
    const problems = [...evidenceProblems(projectDir, state, c), ...(lacksPerson(c) ? [NEEDS_PERSON] : []), ...newAssetProblems(projectDir, c.id)];
    if (problems.length) blocking.push({ id: c.id, title: c.title, reason: problems.join(", ") });
  }
  return blocking;
}

function moveToNextStage(projectDir, state, options) {
  const curNum = state.lifecycle.current_stage;
  if (curNum >= 9) {
    throw new Error("Project is already at Stage 9 (Refinement and release).");
  }
  const curStage = state.stages[String(curNum)];
  const content = contentProblem(state);
  const incompleteRequired = [...blockingCriteria(projectDir, state, curStage), ...(content ? [content] : [])];
  const gate = { 4: "loop", 7: "production" }[curNum];
  const barProblems = gate ? barBlocks(projectDir, state, gate) : [];

  if (incompleteRequired.length > 0 && !options.override) {
    const names = incompleteRequired.map((c) => `${c.id} (${c.title}) [${c.reason}]`).join("; ");
    throw new Error(
      `Cannot advance from Stage ${curNum} (${curStage.name}): missing verified evidence for required criteria: ${names}${barProblems.length ? `\n${explainBlocks(gate, barProblems)}` : ""}`
    );
  }

  const now = new Date().toISOString();
  if (incompleteRequired.length > 0) {
    if (!options.rationale || !String(options.rationale).trim()) {
      throw new Error("Advancing with --override requires a non-empty rationale.");
    }
  }
  // Any program can type --override, so it does not cover the bar for great.
  if (barProblems.length) throw new Error(`Cannot advance from Stage ${curNum} (${curStage.name}). ${explainBlocks(gate, barProblems)}${options.override ? " --override does not cover it." : ""}`);
  if (incompleteRequired.length > 0) {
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
  if (nextNum === 8) (state.content ??= emptyContent()).frozen_at ??= now;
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
  return state;
}

/**
 * Goes back to an earlier stage. What was shown there and later may no longer be true, so it has to be shown again.
 * `keep` lists criteria that a named person says are not affected.
 */
export function revisitStage(projectDir, targetStageNum, reason, { keep = [], observer } = {}) {
  if (!reason || !String(reason).trim()) {
    throw new Error("Revisiting an earlier stage requires a non-empty reason.");
  }
  const target = Number(targetStageNum);
  const targetDef = getStageDefinition(target);
  if (keep.length && !String(observer ?? "").trim()) {
    throw new Error("Keeping evidence needs the name of the person who decided that it still holds: --observer NAME.");
  }
  return updateState(projectDir, (state) => moveBackToStage(state, target, targetDef, reason, keep, observer));
}

/** Sets criteria back to open, and keeps what they rested on as history. Open ones cannot use older tests either. */
function reopenFrom(state, target, reason, keep, now) {
  const reachable = Object.values(state.stages).filter((stage) => stage.stage >= target);
  const unknown = keep.find((id) => !reachable.some((stage) => stage.criteria.some((c) => c.id === id)));
  if (unknown) throw new Error(`"${unknown}" is not a criterion of Stage ${target} or a later one. Nothing was changed.`);
  const reopened = [];
  const records = countRecords(state);
  for (const stage of reachable) {
    for (const c of stage.criteria) {
      if (keep.includes(c.id)) continue;
      const wasComplete = c.status === "complete";
      c.reopened = { at: now, records };
      if (["waived", "inapplicable"].includes(c.status) || (!wasComplete && !c.ref)) continue;
      const { id, title, status, required, human_only, previous = [], reopened: _now, ...evidence } = c;
      for (const key of Object.keys(evidence)) delete c[key];
      Object.assign(c, {
        status: human_only ? "awaiting_human" : "pending",
        evidence_type: null, observer: null, date: null, summary: null, ref: null,
        previous: [...previous, { ...evidence, reopened_at: now, reopened_because: reason }],
        reopened: { at: now, records },
      });
      if (wasComplete) reopened.push(id);
    }
    if (stage.stage > target && ["completed", "in_progress", "revisited"].includes(stage.status)) stage.status = "pending";
  }
  return reopened;
}

function moveBackToStage(state, target, targetDef, reason, keep, observer) {
  const from = state.lifecycle.current_stage;
  if (target > from) {
    throw new Error(`Stage ${target} is later than the current stage (${from}). Use "ludic advance" to move forward.`);
  }
  const now = new Date().toISOString();

  const reopened = reopenFrom(state, target, reason, keep, now);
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
    decision: [
      `Returned to Stage ${target} (${targetDef.name})`,
      ...(reopened.length ? [`needs new evidence: ${reopened.join(", ")}`] : []),
      ...(keep.length ? [`still holds according to ${observer}: ${keep.join(", ")}`] : []),
    ].join("; "),
    rationale: reason,
    status: "accepted",
  });
  state.handoff.objective = targetDef.objective;
  state.handoff.recommended_next_action = `Address revisit reason in Stage ${target} (${targetDef.name}): ${reason}`;
  state.handoff.updated_at = now;
  return state;
}

function appendProjectMarkdownLog(projectDir, filename, section) {
  try {
    const file = path.join(getLudicDir(projectDir), filename);
    if (!fs.existsSync(file)) return;
    const existing = fs.readFileSync(file, "utf8");
    const prefix = existing.endsWith("\n\n") ? "" : existing.endsWith("\n") ? "\n" : "\n\n";
    writeFileAtomic(file, existing + prefix + section.trimEnd() + "\n");
  } catch {
    // Never fail state persistence because an optional markdown log could not be appended
  }
}

function cleanTextList(value) {
  if (!value) return [];
  const arr = Array.isArray(value)
    ? value
    : String(value)
        .split(/[;\n]/)
        .map((s) => s.trim());
  return arr.map((s) => String(s ?? "").trim()).filter(Boolean);
}

export function addExperiment(projectDir, exp) {
  const maxAttempts =
    exp.max_attempts !== undefined && exp.max_attempts !== null && exp.max_attempts !== ""
      ? Number(exp.max_attempts)
      : undefined;
  if (maxAttempts !== undefined && (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 20)) {
    throw new Error("max_attempts must be a whole number between 1 and 20.");
  }
  const result = updateState(projectDir, (state) => {
    const id = exp.id || `EXP-${String(state.experiments.length + 1).padStart(3, "0")}`;
    const record = {
      id,
      date: exp.date || new Date().toISOString().slice(0, 10),
      stage: exp.stage ?? state.lifecycle.current_stage,
      hypothesis: exp.hypothesis || "Unspecified hypothesis",
      assumption: exp.assumption || "",
      variants: cleanTextList(exp.variants),
      success_criteria: exp.success_criteria || "",
      outcome: exp.outcome || "planned",
      decision: exp.decision || "pending",
      learning: exp.learning || "",
      ...(exp.playtest_ref ? { playtest_ref: String(exp.playtest_ref).trim() } : {}),
      ...(exp.baseline_checkpoint ? { baseline_checkpoint: String(exp.baseline_checkpoint).trim() } : {}),
      ...(exp.isolated_variable ? { isolated_variable: String(exp.isolated_variable).trim() } : {}),
      ...(maxAttempts !== undefined ? { max_attempts: maxAttempts } : {}),
      ...(exp.stop_condition ? { stop_condition: String(exp.stop_condition).trim() } : {}),
      ...(cleanTextList(exp.regression_checks).length ? { regression_checks: cleanTextList(exp.regression_checks) } : {}),
      ...(exp.proxy_vs_feel ? { proxy_vs_feel: String(exp.proxy_vs_feel).trim() } : {}),
      ...(Array.isArray(exp.attempts) ? { attempts: exp.attempts } : {}),
    };
    state.experiments.push(record);
    return { state, record };
  });

  const r = result.record;
  const md = [
    `## ${r.id} — ${r.hypothesis} (${r.date})`,
    `- **Stage:** ${r.stage} | **Outcome:** ${r.outcome} | **Decision:** ${r.decision}`,
    ...(r.playtest_ref ? [`- **Playtest Ref:** ${r.playtest_ref}`] : []),
    ...(r.baseline_checkpoint ? [`- **Baseline Checkpoint:** ${r.baseline_checkpoint}`] : []),
    ...(r.isolated_variable ? [`- **Isolated Variable:** ${r.isolated_variable}`] : []),
    ...(r.variants.length ? [`- **Variants:** ${r.variants.join("; ")}`] : []),
    ...(r.success_criteria ? [`- **Success Criteria:** ${r.success_criteria}`] : []),
    ...(r.max_attempts ? [`- **Attempt Limit:** ${r.max_attempts}${r.stop_condition ? ` | **Stop When:** ${r.stop_condition}` : ""}`] : []),
    ...(r.learning ? [`- **Learning:** ${r.learning}`] : []),
  ].join("\n");
  appendProjectMarkdownLog(projectDir, "EXPERIMENTS.md", md);
  return result;
}

/** Logs one bounded refinement attempt against an experiment and enforces max_attempts. */
export function recordExperimentAttempt(projectDir, id, attempt = {}) {
  if (!id) throw new Error('Say which experiment, e.g. ludic experiment-attempt EXP-001 --summary "...".');
  const summary = String(attempt.summary ?? "").trim();
  if (!summary) throw new Error("An experiment attempt needs --summary TEXT describing what was tried and observed.");
  return updateState(projectDir, (state) => {
    const exp = state.experiments.find((e) => e.id === id);
    if (!exp) throw new Error(`There is no experiment ${id}.`);
    exp.attempts = Array.isArray(exp.attempts) ? exp.attempts : [];
    const cap = exp.max_attempts ?? null;
    if (cap !== null && exp.attempts.length >= cap) {
      throw new Error(
        `Experiment ${id} already reached its bounded limit of ${cap} attempt(s). Stop iterating, review evidence with the creator, and run "ludic experiment-conclude ${id}" (keep, revert, or reject_proxy_mismatch).`
      );
    }
    const entry = {
      number: exp.attempts.length + 1,
      date: new Date().toISOString().slice(0, 10),
      summary,
      ...(attempt.changes ? { changes: String(attempt.changes).trim() } : {}),
      ...(attempt.metrics ? { metrics: String(attempt.metrics).trim() } : {}),
      ...(attempt.side_effects ? { side_effects: String(attempt.side_effects).trim() } : {}),
      ...(attempt.feel_judgment ? { feel_judgment: String(attempt.feel_judgment).trim() } : {}),
      ...(attempt.checkpoint ? { checkpoint: String(attempt.checkpoint).trim() } : {}),
    };
    exp.attempts.push(entry);
    if (exp.outcome === "planned") exp.outcome = "running";
    const remaining = cap !== null ? Math.max(0, cap - exp.attempts.length) : null;
    return { state, record: exp, attempt: entry, remaining_attempts: remaining, budget_reached: remaining === 0 };
  });
}

/** Concludes a bounded experiment, preserving proxy-vs-feel rejections and updating linked playtests. */
export function concludeExperiment(
  projectDir,
  id,
  { outcome, decision, learning = "", proxy_vs_feel, verified_outcome } = {}
) {
  if (!id) throw new Error('Say which experiment, e.g. ludic experiment-conclude EXP-001 --decision keep --learning "...".');
  const validDecisions = ["keep", "revert", "reject_proxy_mismatch", "iterate", "pivot"];
  if (decision && !validDecisions.includes(decision)) {
    throw new Error(`Unknown experiment decision "${decision}". Use: ${validDecisions.join(", ")}.`);
  }
  const validProxy = ["aligned", "proxy_up_feel_down", "feel_up_proxy_flat"];
  if (proxy_vs_feel && !validProxy.includes(proxy_vs_feel)) {
    throw new Error(`Unknown proxy_vs_feel "${proxy_vs_feel}". Use: ${validProxy.join(", ")}.`);
  }
  const result = updateState(projectDir, (state) => {
    const exp = state.experiments.find((e) => e.id === id);
    if (!exp) throw new Error(`There is no experiment ${id}.`);
    exp.decision = decision || exp.decision || "keep";
    exp.outcome =
      outcome ||
      (exp.decision === "keep"
        ? "validated"
        : exp.decision === "reject_proxy_mismatch"
          ? "rejected_proxy_mismatch"
          : exp.decision === "revert"
            ? "reverted"
            : "concluded");
    if (learning) exp.learning = String(learning).trim();
    if (proxy_vs_feel) exp.proxy_vs_feel = proxy_vs_feel;
    else if (exp.decision === "reject_proxy_mismatch") exp.proxy_vs_feel = "proxy_up_feel_down";
    exp.concluded_at = new Date().toISOString().slice(0, 10);

    let updatedPlaytest = null;
    if (exp.playtest_ref) {
      const pt = state.playtests.find((p) => p.id === exp.playtest_ref);
      if (pt) {
        pt.verified_outcome =
          String(verified_outcome ?? "").trim() ||
          `${exp.id} (${exp.decision}${exp.proxy_vs_feel ? `, ${exp.proxy_vs_feel}` : ""}): ${exp.learning || exp.outcome}`;
        updatedPlaytest = pt;
      }
    }
    return { state, record: exp, updated_playtest: updatedPlaytest };
  });

  const r = result.record;
  const note = [
    `### ${r.id} Conclusion (${r.concluded_at})`,
    `- **Outcome:** ${r.outcome} | **Decision:** ${r.decision}${r.proxy_vs_feel ? ` | **Proxy vs Feel:** ${r.proxy_vs_feel}` : ""}`,
    ...(r.learning ? [`- **Learning:** ${r.learning}`] : []),
    ...(r.decision === "reject_proxy_mismatch" && r.baseline_checkpoint
      ? [`- **Reversal Note:** Metric improved while feel worsened; revert to \`${r.baseline_checkpoint}\` via \`ludic checkpoint-restore ${r.baseline_checkpoint}\`.`]
      : []),
  ].join("\n");
  appendProjectMarkdownLog(projectDir, "EXPERIMENTS.md", note);
  return result;
}

export function addDecision(projectDir, dec) {
  const protection = dec.protection ? String(dec.protection).trim() : undefined;
  if (protection && !["protected", "negotiable", "unresolved"].includes(protection)) {
    throw new Error(`Unknown decision protection "${protection}". Use: protected, negotiable, unresolved.`);
  }
  const result = updateState(projectDir, (state) => {
    const id = dec.id || `DEC-${String(state.decisions.length + 1).padStart(3, "0")}`;
    const record = {
      id,
      date: dec.date || new Date().toISOString().slice(0, 10),
      title: dec.title || "Decision",
      decision: dec.decision || "",
      alternatives: cleanTextList(dec.alternatives),
      rationale: dec.rationale || "",
      status: dec.status || "accepted",
      ...(protection ? { protection } : {}),
      ...(dec.supersedes ? { supersedes: String(dec.supersedes).trim() } : {}),
    };
    if (record.supersedes) {
      const older = state.decisions.find((d) => d.id === record.supersedes);
      if (older) older.status = "superseded";
    }
    state.decisions.push(record);
    return { state, record };
  });

  const r = result.record;
  const md = [
    `## ${r.id} — ${r.title} (${r.date})`,
    `- **Status:** ${r.status}${r.protection ? ` | **Protection:** ${r.protection}` : ""}${r.supersedes ? ` | **Supersedes:** ${r.supersedes}` : ""}`,
    `- **Decision:** ${r.decision}`,
    ...(r.alternatives.length ? [`- **Alternatives Considered:** ${r.alternatives.join("; ")}`] : []),
    ...(r.rationale ? [`- **Rationale:** ${r.rationale}`] : []),
  ].join("\n");
  appendProjectMarkdownLog(projectDir, "DECISIONS.md", md);
  return result;
}

/** Saves an evaluated scorecard, so Studio can show it and a criterion can cite it. */
export function addScorecard(projectDir, result) {
  return updateState(projectDir, (state) => {
    const record = { id: `SC-${String(state.scorecards.length + 1).padStart(3, "0")}`, ...result };
    state.scorecards.push(record);
    return { state, record };
  });
}

export function addPlaytest(projectDir, pt) {
  const observations = cleanTextList(pt.observations);
  const findingsText = String(pt.findings ?? "").trim() || observations.join("; ");
  if (![pt.observer, findingsText].every((text) => String(text ?? "").trim())) {
    throw new Error("A playtest needs who watched (--observer NAME) and what they saw (--findings TEXT).");
  }
  const diagnoses = cleanTextList(pt.diagnoses);
  const preferences = cleanTextList(pt.preferences);
  const proposedChanges = cleanTextList(pt.proposed_changes);
  const rawCtx = pt.context && typeof pt.context === "object" ? pt.context : {};
  const context = {
    ...(rawCtx.scene || pt.scene ? { scene: String(rawCtx.scene ?? pt.scene).trim() } : {}),
    ...(rawCtx.state_summary || pt.state_summary ? { state_summary: String(rawCtx.state_summary ?? pt.state_summary).trim() } : {}),
    ...(rawCtx.inputs || pt.inputs ? { inputs: String(rawCtx.inputs ?? pt.inputs).trim() } : {}),
    ...(rawCtx.moment_ref || pt.moment_ref ? { moment_ref: String(rawCtx.moment_ref ?? pt.moment_ref).trim() } : {}),
    ...(rawCtx.expected_experience || pt.expected_experience
      ? { expected_experience: String(rawCtx.expected_experience ?? pt.expected_experience).trim() }
      : {}),
  };

  const result = updateState(projectDir, (state) => {
    const id = pt.id || `PT-${String(state.playtests.length + 1).padStart(3, "0")}`;
    const record = {
      id,
      date: pt.date || new Date().toISOString().slice(0, 10),
      stage: pt.stage ?? state.lifecycle.current_stage,
      observer: pt.observer,
      testers: pt.testers || 1,
      hypothesis: pt.hypothesis || "",
      findings: findingsText,
      contradicts_ai: Boolean(pt.contradicts_ai),
      ...(observations.length ? { observations } : {}),
      ...(diagnoses.length ? { diagnoses } : {}),
      ...(preferences.length ? { preferences } : {}),
      ...(proposedChanges.length ? { proposed_changes: proposedChanges } : {}),
      ...(Object.keys(context).length ? { context } : {}),
      ...(pt.verified_outcome ? { verified_outcome: String(pt.verified_outcome).trim() } : {}),
      ...(pt.played ? { played: pt.played } : {}),
      ...(pt.played_at ? { played_at: pt.played_at } : {}),
      ...(pt.session_ids?.length ? { session_ids: pt.session_ids } : {}),
      ...(pt.bundle ? { bundle: pt.bundle } : {}),
      ...(pt.blind_votes?.length ? { blind_votes: pt.blind_votes } : {}),
    };
    state.playtests.push(record);
    return { state, record };
  });

  if (!pt.bundle) {
    const r = result.record;
    const md = [
      `## ${r.id} — Playtest Note (${r.date})`,
      `- **Observer:** ${r.observer} | **Testers:** ${r.testers} | **Stage:** ${r.stage}${r.contradicts_ai ? " | **Contradicts AI:** yes" : ""}`,
      ...(r.context?.scene ? [`- **Scene / Moment:** ${r.context.scene}${r.context.moment_ref ? ` (${r.context.moment_ref})` : ""}`] : []),
      ...(r.context?.expected_experience ? [`- **Expected Experience:** ${r.context.expected_experience}`] : []),
      ...(r.context?.inputs ? [`- **Inputs / State:** ${r.context.inputs}${r.context.state_summary ? ` — ${r.context.state_summary}` : ""}`] : []),
      `- **Direct Observations:** ${(r.observations?.length ? r.observations : [r.findings]).join("; ")}`,
      ...(r.diagnoses?.length ? [`- **Possible Diagnoses (Hypotheses):** ${r.diagnoses.join("; ")}`] : []),
      ...(r.preferences?.length ? [`- **Subjective Preferences:** ${r.preferences.join("; ")}`] : []),
      ...(r.proposed_changes?.length ? [`- **Proposed Changes:** ${r.proposed_changes.join("; ")}`] : []),
      ...(r.verified_outcome ? [`- **Verified Outcome:** ${r.verified_outcome}`] : []),
    ].join("\n");
    appendProjectMarkdownLog(projectDir, "PLAYTESTS.md", md);
  }
  return result;
}

/** True when a playtest is evidence about people: it holds play data that a person confirmed, or a person confirmed the note. */
export function isConfirmedPlaytest(pt) {
  if (pt?.bundle) return true;
  try {
    return Boolean(requirePerson(pt?.confirmed));
  } catch {
    return false;
  }
}

/** A person who watched confirms that a playtest note describes what people did. Only a person can do this. */
export function confirmPlaytest(projectDir, id, confirmation) {
  const person = requirePerson(confirmation);
  return updateState(projectDir, (state) => {
    const record = state.playtests.find((pt) => pt.id === id);
    if (!record) throw new Error(`There is no playtest ${id}. The playtests are: ${state.playtests.map((pt) => pt.id).join(", ") || "none"}.`);
    if (record.bundle) throw new Error(`${id} holds play data that the testers confirmed in the game, so it needs no other confirmation.`);
    record.confirmed = person;
    return { state, record };
  });
}

/** Remembers a result that run-check wrote, so a file made by hand is not mistaken for one. */
export function registerCheck(projectDir, { id, kind, passed, digest, started_at }) {
  return updateState(projectDir, (state) => {
    state.checks.push({ id, kind, passed, digest, started_at });
  });
}

export function updateHandoff(projectDir, updates = {}) {
  return updateState(projectDir, (state) => {
    state.handoff = { ...state.handoff, ...updates, updated_at: new Date().toISOString() };
    return state;
  });
}

/** Completed criteria that cite a file Git leaves out. They hold on this computer, but would be missing after a clone. */
function localOnlyEvidence(projectDir, state) {
  const cited = Object.values(state.stages || {}).flatMap((stage) =>
    (stage.criteria || []).filter((c) => c.status === "complete").flatMap((c) => Object.keys(c.ref_files || {}).map((ref) => [c.id, ref.replace(/#.*$/, "")]))
  );
  const local = new Set(notKeptByGit(projectDir, [...new Set(cited.map(([, ref]) => ref))]));
  return cited
    .filter(([, ref]) => local.has(ref))
    .map(([id, ref]) => `${id} cites ${ref}, which Git leaves out, so it is only on this computer. Cite the playtest record (PT-...) instead, or keep the file with "git add -f ${ref}".`);
}

export function checkDrift(projectDir) {
  const absDir = path.resolve(projectDir);
  const ludicDir = getLudicDir(absDir);
  const statePath = getStatePath(absDir);
  if (!fs.existsSync(statePath)) {
    return { initialized: false, issues: ["ludic/STATE.json does not exist.", ...tuningPathProblems(absDir)] };
  }
  const state = loadState(absDir);
  const stateMtime = fs.statSync(statePath).mtimeMs;
  const issues = [];
  const warnings = [];
  if (loadedFrom.get(state)?.needsUpgrade) {
    issues.push('These records use an older Ludic format. Run "ludic upgrade"; it saves a backup first.');
  }

  for (const genFile of GENERATED_VIEWS) {
    const p = path.join(ludicDir, genFile);
    if (!fs.existsSync(p)) {
      issues.push(`Missing generated view: ludic/${genFile} (run "ludic render").`);
    } else if (fs.statSync(p).mtimeMs + 1000 < stateMtime) {
      issues.push(`Stale generated view: ludic/${genFile} is older than STATE.json (run "ludic render").`);
    }
  }

  const expectedDocs = state.project?.progressive ? requiredStarterFiles(state.lifecycle.current_stage) : STARTER_FILES;
  for (const doc of expectedDocs) {
    const p = path.join(ludicDir, doc);
    if (!fs.existsSync(p)) {
      issues.push(`Missing starter document: ludic/${doc} (run "ludic init" to add it; it changes no other file).`);
    }
  }

  issues.push(...tuningPathProblems(absDir));
  const frozenProblem = frozenFilesProblem(absDir, state);
  if (frozenProblem) issues.push(frozenProblem);
  const unfinished = readUnfinishedPromotion(absDir);
  if (unfinished) {
    issues.push(`Promoting variant "${unfinished.variant}" was interrupted. Run "ludic tuning-promote --variant ${unfinished.variant}" again to finish it.`);
  }
  const playtestsMd = path.join(ludicDir, "PLAYTESTS.md");
  const written = fs.existsSync(playtestsMd) ? fs.readFileSync(playtestsMd, "utf8") : "";
  for (const p of state.playtests || []) {
    // Only bundles get their section from Ludic. People write the others themselves.
    if (p.bundle && !written.includes(p.bundle)) warnings.push(`${p.id} has no section in ludic/PLAYTESTS.md. Its play data is in ${p.bundle}.`);
  }

  const validation = validateState(state);
  if (!validation.valid) {
    issues.push(...validation.errors);
  }
  warnings.push(...localOnlyEvidence(absDir, state));
  // Nobody is stopped in the middle of a stage by the bar, so this is a warning and not an issue.
  try {
    issues.push(...barRecordProblems(absDir, state));
    if (!readBar(absDir) && state.lifecycle.current_stage > 4 && noBarText(state) === "not written yet") warnings.push(barLines(absDir, state)[0]);
    const released = state.stages?.["9"]?.criteria.some((c) => c.id === "S09-C4" && c.status === "complete");
    const blocks = released ? barBlocks(absDir, state, "release") : [];
    if (blocks.length) warnings.push(`S09-C4 is marked complete, but: ${explainBlocks("release", blocks)}`);
  } catch (err) {
    issues.push(err.message);
  }
  for (const stage of Object.values(state.stages || {})) {
    for (const c of stage.criteria || []) {
      if (c.status !== "complete") continue;
      const problems = [...evidenceProblems(absDir, state, c), ...(lacksPerson(c) ? [NEEDS_PERSON] : [])];
      if (!problems.length) continue;
      // Finished before this rule existed. Only the present stage has to make up for it.
      const alreadyPassed = (c.legacy_unverified || lacksPerson(c)) && stage.stage < state.lifecycle.current_stage;
      (alreadyPassed ? warnings : issues).push(`${c.id} is marked complete, but ${problems.join("; ")}.`);
    }
  }

  return {
    initialized: true,
    clean: issues.length === 0,
    issues,
    warnings,
  };
}
