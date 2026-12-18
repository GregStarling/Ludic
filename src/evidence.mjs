/**
 * Evidence rules for stage criteria: what counts, and whether it can be found.
 */

import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describeBuild, describeRefs } from "./build-info.mjs";
import { GROUP_OPTIONS, watchGroup } from "./child-group.mjs";
import { listProjectFiles } from "./git.mjs";
import { PRIVATE_FOLDERS } from "./private-folders.mjs";
import { getLudicVersion } from "./version.mjs";
import { GENERATED_VIEWS } from "./render.mjs";
import { STAGE_DEFINITIONS } from "./stages.mjs";
import { assertRecordsWritable, getStatePath, registerCheck } from "./state.mjs";
import { sha256, undoOnFailure, withProjectLock, writeJsonAtomic } from "./store.mjs";

export const EVIDENCE_TYPES = ["ai_design", "designer_judgment", "automated_technical", "human_playtest", "behavioral_observed", "document"];
/** Checks that Ludic does itself. Imported when they run, because they need the project records too. */
const BUILT_IN = {
  performance: { name: "perf-check", reads: ["BUDGET.json"], run: async (root) => (await import("./perf.mjs")).checkPerformance(root, { current: true }) },
  style: { name: "style-check", reads: ["STYLE.json", "ART.md", "AUDIO.md", "UI.md"], run: async (root) => (await import("./style.mjs")).checkStyle(root) },
  assets: { name: "assets-check --release", reads: ["ASSETS.json"], run: async (root) => (await import("./assets.mjs")).checkAssets(root, { release: true }) },
  playability: { name: "verify-play", reads: ["playability.json"], allowsCommand: true, run: async (root) => (await import("./playability.mjs")).verifyPlayability(root) },
};
export const CHECK_KINDS = ["accessibility", "regression", ...Object.keys(BUILT_IN)];

const DEFINITIONS = new Map(STAGE_DEFINITIONS.flatMap((s) => s.criteria.map((c) => [c.id, c])));

const MAX_TIMEOUT_MS = 2_147_483_647;
const OUTPUT_GRACE_MS = 1_000;

/** Ludic's own bookkeeping. A criterion cannot cite the file that records it. */
const isBookkeeping = (rel) => /^ludic\/(STATE\.json|content-files\.json|backups\/.*|\..*)$/i.test(rel) || GENERATED_VIEWS.some((name) => rel.toLowerCase() === `ludic/${name.toLowerCase()}`);

const filled = (value) => typeof value === "string" && value.trim() !== "";

function digestOf(record) {
  const { digest: _ignored, ...rest } = record;
  return sha256(JSON.stringify(rest));
}

/** Records that a criterion can cite by ID. */
const RECORD_LISTS = ["decisions", "experiments", "playtests", "scorecards", "audit_baselines"];

/** How many records there are now, so that later ones can be told from earlier ones. */
export const countRecords = (state) => Object.fromEntries(RECORD_LISTS.map((list) => [list, (state[list] || []).length]));

/** What Ludic's own check read from the project records. */
const hashInputs = (root, kind) =>
  sha256(BUILT_IN[kind].reads.map((name) => {
    const file = path.join(root, "ludic", name);
    return fs.existsSync(file) ? sha256(fs.readFileSync(file)) : "none";
  }).join(" "));

function resolveRef(projectDir, state, ref) {
  for (const list of RECORD_LISTS) {
    const index = (state[list] || []).findIndex((record) => record && record.id === ref);
    if (index >= 0) return { type: "record", list, index };
  }
  const root = fs.realpathSync(path.resolve(projectDir));
  for (const candidate of [ref, ref.replace(/#.*$/, "")]) {
    const target = path.resolve(root, candidate);
    if (!fs.existsSync(target)) continue;
    const real = fs.realpathSync(target);
    // The ludic folder itself may be a link, for example when several checkouts share one set of records.
    const records = fs.existsSync(path.join(root, "ludic")) ? fs.realpathSync(path.join(root, "ludic")) : null;
    const inRecords = records && real.startsWith(records + path.sep);
    const rel = (inRecords ? path.join("ludic", path.relative(records, real)) : path.relative(root, real)).split(path.sep).join("/");
    const stat = fs.statSync(real);
    if (!(inRecords || real.startsWith(root + path.sep)) || !stat.isFile() || stat.size === 0 || isBookkeeping(rel)) continue;
    return { type: "file", path: real, rel };
  }
  return null;
}

/** A ref is one path or ID, or several separated by commas. File names may contain commas themselves. */
function resolveRefs(projectDir, state, text) {
  const whole = resolveRef(projectDir, state, text);
  if (whole) return [{ ref: text, hit: whole }];
  return text.split(",").map((r) => r.trim()).filter(Boolean).map((ref) => ({ ref, hit: resolveRef(projectDir, state, ref) }));
}

/** Writes file refs as paths from the project folder, so they still work on another computer. The file may not exist yet. */
export function tidyRef(projectDir, state, text) {
  const root = path.resolve(projectDir);
  const tidy = ({ ref, hit }) => {
    if (!path.isAbsolute(ref) && !/(^|[\\/])\.{1,2}[\\/]/.test(ref)) return ref;
    if (hit?.type === "file") return hit.rel + (ref.match(/#.*$/)?.[0] ?? "");
    const inside = [root, fs.realpathSync(root)].map((from) => path.relative(from, path.resolve(root, ref))).find((rel) => rel && !rel.startsWith("..") && !path.isAbsolute(rel));
    if (!inside) throw new Error(`"${ref}" is outside the project, so it would be missing on another computer. Copy the file into the project first.`);
    return inside.split(path.sep).join("/");
  };
  const refs = resolveRefs(projectDir, state, String(text).trim());
  return refs.map(tidy).join(", ");
}

/** Reads a result only if run-check wrote it: right place, unedited, and listed in the project's records. */
function readCheck(state, hit) {
  try {
    const record = JSON.parse(fs.readFileSync(hit.path, "utf8"));
    const known = (state.checks || []).find((c) => c.id === record.id);
    return hit.rel === `ludic/checks/${record.id}.json` && known?.digest === record.digest && record.digest === digestOf(record)
      ? record
      : null;
  } catch {
    return null;
  }
}

/** The build and the exact cited files behind a criterion that is being completed. */
export function evidenceOrigin(projectDir, state, ref) {
  return { build: describeBuild(projectDir), ref_files: describeRefs(projectDir, resolveRefs(projectDir, state, String(ref).trim())) };
}

const isTested = (type) => !["ai_design", "document"].includes(type);

const NEEDS_NEW_PLAY = 'needs play from after this stage was reopened. Save it with "ludic playtest" or "ludic playtest-ingest", then cite its ID';
const PEOPLE = ["human_playtest", "behavioral_observed"];
/** Which records show that something was tested. A decision does not, and neither does a file: its date says nothing after a copy or a checkout. */
const testRecords = (type) => ({ human_playtest: ["playtests"], behavioral_observed: ["playtests", "experiments"] })[type] || RECORD_LISTS.filter((list) => list !== "decisions");

/** Whether something cited is a test that was done after the criterion was last reopened. */
function isNewTest(criterion, state, { hit }) {
  const { at, records } = criterion.reopened;
  if (hit.type === "file") {
    const check = !PEOPLE.includes(criterion.evidence_type) && readCheck(state, hit);
    return Boolean(check?.passed) && check.started_at > at;
  }
  if (!testRecords(criterion.evidence_type).includes(hit.list) || hit.index < (records[hit.list] ?? 0)) return false;
  // Old play that is read in once more gets a new record, but nobody played again.
  const { played_at, session_ids } = state[hit.list][hit.index];
  const earlier = new Set(state.playtests.slice(0, records.playtests ?? 0).flatMap((pt) => pt.session_ids || []));
  return !(played_at && played_at <= at) && !(session_ids?.length && session_ids.every((id) => earlier.has(id)));
}

/** The playtest record behind something cited: the record itself, or the one that an archived bundle was read in as. */
function findPlaytest(state, hit) {
  if (hit.type === "record") return hit.list === "playtests" ? hit : null;
  const index = state.playtests.findIndex((pt) => pt.bundle && pt.bundle === hit.rel);
  return index >= 0 ? { type: "record", list: "playtests", index } : null;
}

/**
 * After going back a stage, a test or a playtest has to happen again. A design or document may turn out to be still
 * right when someone reads it again. What a criterion rested on before decides too, so a playtest cannot be cited
 * again as a "document".
 */
function needsNewTest(criterion) {
  return Boolean(criterion.reopened) && (isTested(criterion.evidence_type) || (criterion.previous || []).some((p) => isTested(p.evidence_type)));
}

/** Whether a person confirmed a criterion about people. Without this, whoever types the command could be a program. */
export const lacksPerson = (criterion) => Boolean(DEFINITIONS.get(criterion.id)?.human_only) && criterion.status === "complete" && !criterion.confirmed;

/** Lists every reason this criterion's evidence is not acceptable. Empty means it is. */
export function evidenceProblems(projectDir, state, criterion) {
  const problems = [];
  if (!EVIDENCE_TYPES.includes(criterion.evidence_type)) {
    problems.push(`needs an evidence type (${EVIDENCE_TYPES.join(", ")})`);
  }
  if (!filled(criterion.summary)) problems.push("needs a summary of what was found");

  const found = filled(criterion.ref) ? resolveRefs(projectDir, state, criterion.ref.trim()) : [];
  const { requires_checks: required, needs_person: needsPerson, human_only: aboutPeople } = DEFINITIONS.get(criterion.id) || {};
  if (!found.length) problems.push(aboutPeople ? "needs a ref to a playtest with real people, such as PT-001" : "needs a ref: a file in the project or a record ID such as DEC-001");
  for (const { ref, hit } of found) {
    if (!hit) problems.push(`ref "${ref}" does not match a non-empty project file or a saved record${PRIVATE_FOLDERS.some((name) => ref.startsWith(`ludic/${name}/`)) ? `. Git leaves ludic/${ref.split("/")[1]}/ out, so the file is only on the computer that saved it; cite the playtest record (PT-...) instead` : ""}`);
  }

  if (aboutPeople && found.length && found.every((f) => f.hit)) {
    const playtests = found.map((f) => findPlaytest(state, f.hit)).filter(Boolean);
    if (criterion.reopened && !playtests.some((hit) => isNewTest(criterion, state, { hit }))) problems.push(NEEDS_NEW_PLAY);
    else if (!playtests.length) problems.push('needs a playtest with real people as its ref, such as PT-001. Read in play data with "ludic playtest-ingest", or write down what you watched with "ludic playtest"');
  }

  // Criteria with checks of their own ask for a new result of exactly those, further down.
  if (!required && !aboutPeople && needsNewTest(criterion) && found.length && found.every((f) => f.hit) && !found.some((f) => isNewTest(criterion, state, f))) {
    problems.push(PEOPLE.includes(criterion.evidence_type)
      ? NEEDS_NEW_PLAY
      : 'needs a test from after this stage was reopened. Run it with "ludic run-check --kind regression -- <command>" and cite that result, or cite a new playtest or experiment');
  }

  if (needsPerson) {
    if (!filled(criterion.observer)) problems.push("needs the name of the person who judged it (--observer NAME), with their reason as the summary");
    if (criterion.evidence_type === "ai_design") problems.push("needs a person's judgement, not an AI's");
  }
  if (required) {
    if (!needsPerson && criterion.evidence_type !== "automated_technical") {
      problems.push('needs evidence type "automated_technical"');
    }
    const reopened = criterion.reopened?.at;
    const results = found.filter((f) => f.hit?.type === "file").map((f) => readCheck(state, f.hit)).filter((c) => c?.passed);
    const passed = results.filter((c) => !reopened || c.started_at > reopened);
    for (const kind of required) {
      if (!passed.some((c) => c.kind === kind) && results.some((c) => c.kind === kind)) {
        problems.push(`its ${kind} result is from before this stage was reopened; run it again`);
      } else if (kind in BUILT_IN && passed.some((c) => c.kind === kind)) {
        // Ludic does these itself in a moment, so an old pass has no excuse when something has changed since.
        const cited = passed.filter((c) => c.kind === kind).sort((x, y) => (x.started_at < y.started_at ? 1 : -1))[0];
        const latest = state.checks.filter((c) => c.kind === kind).at(-1);
        if (latest.id !== cited.id && !latest.passed) problems.push(`a later ${kind} check did not pass; fix what it found, then run "ludic run-check --kind ${kind}" again`);
        else if (cited.inputs !== undefined && cited.inputs !== hashInputs(projectDir, kind)) problems.push(`${BUILT_IN[kind].reads.map((n) => `ludic/${n}`).join(", ")} changed after its ${kind} check; run "ludic run-check --kind ${kind}" again`);
      } else if (!passed.some((c) => c.kind === kind)) {
        problems.push(`needs a passing ${kind} result written by "ludic run-check --kind ${kind}${kind in BUILT_IN ? "" : " -- <command>"}"`);
      }
    }
  }
  return problems;
}

export function checkTimeLimit(ms) {
  if (!(ms > 0 && ms <= MAX_TIMEOUT_MS)) throw new Error("The time limit must be a number of seconds above 0 and below 2147484.");
}

async function runCommand(root, command, timeoutMs) {
  const hash = crypto.createHash("sha256");
  let outputBytes = 0;
  const outcome = await new Promise((resolve, reject) => {
    const child = spawn(command[0], command.slice(1), { cwd: root, stdio: ["ignore", "pipe", "pipe"], ...GROUP_OPTIONS });
    const group = watchGroup(child, { guarded: true });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      group.stop();
    }, timeoutMs);
    const settle = () => {
      clearTimeout(timer);
      group.release();
    };
    const collect = (chunk) => {
      hash.update(chunk);
      outputBytes += chunk.length;
      process.stderr.write(chunk);
    };
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    child.on("error", (err) => {
      settle();
      reject(new Error(`Could not run "${command[0]}": ${err.message}`));
    });
    // A helper the command left running can hold its output open, so do not wait for it forever.
    child.on("exit", () => {
      setTimeout(() => {
        group.stop();
        child.stdout.destroy();
        child.stderr.destroy();
      }, OUTPUT_GRACE_MS).unref();
    });
    child.on("close", (code, signal) => {
      settle();
      resolve({ exit_code: code, signal, timed_out: timedOut });
    });
  });
  return { ...outcome, passed: outcome.exit_code === 0 && !outcome.timed_out, output_bytes: outputBytes, output_sha256: hash.digest("hex") };
}

async function runBuiltIn(root, kind) {
  const inputs = hashInputs(root, kind);
  const report = await BUILT_IN[kind].run(root);
  // People read the whole report on the screen. The record keeps what it covered.
  process.stderr.write(`${JSON.stringify(report, null, 2)}\n`);
  const count = (list) => (list || []).length;
  return {
    passed: report.status === "passed",
    inputs,
    report: { checked: report.checked, readers: report.readers, problems: count(report.findings) + count(report.problems) + count(report.undecided), not_measured: count(report.unchecked), excepted: count(report.excepted) },
  };
}

/** Runs a project's own test command, or one of Ludic's checks, and saves what happened as a result Ludic wrote itself. */
export async function runCheck(projectDir, { kind, command, timeoutMs = 600_000 } = {}) {
  const root = path.resolve(projectDir);
  const ludicDir = path.join(root, "ludic");
  if (!kind) throw new Error(`Say what to check with --kind: ${CHECK_KINDS.join(", ")}.`);
  if (!CHECK_KINDS.includes(kind)) throw new Error(`Unknown check kind "${kind}". Use ${CHECK_KINDS.join(", ")}.`);
  if (kind in BUILT_IN && command?.length && !BUILT_IN[kind].allowsCommand) throw new Error(`Ludic does the ${kind} check itself, so leave out the command: ludic run-check --kind ${kind}`);
  if (!(kind in BUILT_IN) && (!Array.isArray(command) || !command.length)) throw new Error("Add the command to run after --, for example: -- npm test");
  checkTimeLimit(timeoutMs);
  if (!fs.existsSync(getStatePath(root))) {
    throw new Error(`No Ludic project in ${root}. Run "ludic init" or "ludic adopt" first.`);
  }
  assertRecordsWritable(root);

  // Taken before the command runs, because that is the game it tests.
  const before = describeBuild(root);
  const fileNames = () => (before.source_tree ? listProjectFiles(root).files.map((f) => f.name) : []);
  const had = new Set(fileNames());
  const started = new Date();
  const isBuiltInRun = kind in BUILT_IN && !command?.length;
  const outcome = isBuiltInRun ? await runBuiltIn(root, kind) : await runCommand(root, command, timeoutMs);

  // A report that the command wrote into the project does not change the game it tested.
  const leaveOut = fileNames().filter((name) => !had.has(name));
  const sameGame = leaveOut.length && describeBuild(root, { leaveOut }).source_tree === before.source_tree;
  const build = sameGame ? describeBuild(root) : before;

  const id = `CHK-${started.toISOString().replace(/[:.]/g, "-")}-${crypto.randomBytes(3).toString("hex")}`;
  const record = {
    schema_version: "1.0.0",
    id,
    kind,
    // The record is shared, so it names files from the project folder.
    command: isBuiltInRun ? ["ludic", ...BUILT_IN[kind].name.split(" ")] : command.map((part) => [root, fs.realpathSync(root)].reduce((text, dir) => text.replaceAll(dir + path.sep, ""), part)),
    ...outcome,
    started_at: started.toISOString(),
    duration_ms: Date.now() - started.getTime(),
    ludic_version: getLudicVersion(),
    build,
  };
  record.digest = digestOf(record);
  const file = path.join(ludicDir, "checks", `${id}.json`);
  withProjectLock(root, () =>
    undoOnFailure([file], () => {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      writeJsonAtomic(file, record);
      registerCheck(root, record);
    })
  );
  return { ref: path.relative(root, file).split(path.sep).join("/"), record };
}
