/**
 * The creator's rules (handbook/methods/creator-rules.md, LUDIC-M23).
 *
 * A rule is one sentence the creator said about how their game must behave, in their exact words, kept in
 * ludic/RULES.json with the game. An agent may write the words down, but the rule waits until the creator
 * confirms in their own terminal that the words are theirs, like taste (LUDIC-M11). Each rule is tied to a
 * node test against the game's own rules code, and "ludic rules-check" runs them all. Changing the words or
 * removing a confirmed rule needs the creator too; linking a check is the agent's work, and every change is
 * kept in the rule's history so nothing is weakened silently.
 */
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { GROUP_OPTIONS, watchGroup } from "./child-group.mjs";
import { requirePerson } from "./person.mjs";
import { withProjectLock, writeFileAtomic, writeJsonAtomic } from "./store.mjs";

export const RULES_FILE = path.join("ludic", "RULES.json");
/** The last results on this computer. Git leaves the folder out, so a check run never changes the project. */
const RESULTS_DIR = path.join("ludic", "rules-check");
const RESULTS_FILE = path.join(RESULTS_DIR, "last.json");
const RESULTS_IGNORE = "# The last \"ludic rules-check\" results on this computer. Rerun it instead of sharing them (LUDIC-M23).\n*\n";
const REPORTER = new URL("./rules-reporter.mjs", import.meta.url).href;
const WORDS_MAX = 1000;
const DEFAULT_TIMEOUT_MS = 120_000;
/** Results that mean the game does not keep a rule, or that Ludic could not show it does. */
export const FAILING = new Set(["failed", "missing", "skipped", "timed out"]);

const NOT_A_PERSON =
  "Only the creator can do this, in their own terminal: an agent has no terminal to answer in. Ask them to run the same command themselves.";

const sha = (text) => crypto.createHash("sha256").update(text).digest("hex");
const rulesPath = (dir) => path.join(path.resolve(dir), RULES_FILE);
const resultsPath = (dir) => path.join(path.resolve(dir), RESULTS_FILE);

export const hasRules = (dir) => fs.existsSync(rulesPath(dir));

export function loadRules(dir) {
  const file = rulesPath(dir);
  if (!fs.existsSync(file)) return { version: "1.0.0", rules: [] };
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!Array.isArray(data.rules)) throw new Error(`${file} is not a Ludic rules file.`);
  return data;
}

function updateRules(dir, change) {
  fs.mkdirSync(path.join(path.resolve(dir), "ludic"), { recursive: true });
  return withProjectLock(dir, () => {
    const data = loadRules(dir);
    const result = change(data);
    writeJsonAtomic(rulesPath(dir), data);
    return result;
  });
}

function loadResults(dir) {
  try {
    return JSON.parse(fs.readFileSync(resultsPath(dir), "utf8")).results ?? {};
  } catch {
    return {};
  }
}

/** The creator's words, as they said them. Only the ends are trimmed. */
function checkWords(words) {
  const text = String(words ?? "").trim();
  if (!text) throw new Error('Write the creator\'s words with --words "...", exactly as they said them.');
  if (text.length > WORDS_MAX) throw new Error(`Keep one rule under ${WORDS_MAX} characters. When the creator said several things, record each as its own rule.`);
  return text;
}

/**
 * "tests/collision.test.mjs#120 into 80 ends at 80", or just a file. The file must be inside the project.
 * Returns { file, test } with the file relative to the project, in forward slashes.
 */
export function parseCheck(dir, text) {
  const raw = String(text ?? "").trim();
  if (!raw) throw new Error('Name the check: --check path/to/file.test.mjs#test name, or just the file.');
  const cut = raw.indexOf("#");
  const file = (cut < 0 ? raw : raw.slice(0, cut)).trim();
  const test = cut < 0 ? null : raw.slice(cut + 1).trim() || null;
  const root = fs.realpathSync(path.resolve(dir));
  const target = path.resolve(root, file);
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) throw new Error(`There is no test file ${file} in ${root}. Write the test first, then link it.`);
  const real = fs.realpathSync(target);
  if (!real.startsWith(root + path.sep)) throw new Error(`The check ${file} is outside the game folder. A rule is checked by the game's own tests.`);
  return { file: path.relative(root, real).split(path.sep).join("/"), test };
}

export const describeCheck = (check) => (check ? `${check.file}${check.test ? `#${check.test}` : ""}` : "none yet");

function findRule(data, id) {
  const rule = data.rules.find((r) => r.id === String(id ?? "").toUpperCase());
  if (!rule) throw new Error(`There is no rule ${id ?? ""}. "ludic rules" lists them.`);
  return rule;
}

const nextId = (data) => `RULE-${String(data.rules.reduce((n, r) => Math.max(n, Number(r.id.slice(5)) || 0), 0) + 1).padStart(3, "0")}`;

function who(confirmation, words) {
  const { name, at, via } = requirePerson(confirmation);
  return { name, at, via, words_sha256: sha(words) };
}

/** Whether the words are still the ones the creator confirmed. */
export function ruleStanding(rule) {
  if (rule.status === "retired") return "retired";
  if (rule.status !== "confirmed" || !rule.confirmed) return "waiting";
  return rule.confirmed.words_sha256 === sha(rule.words) ? "confirmed" : "changed";
}

/** The question the creator answers before a rule is saved in their name. */
export function askAboutRule(words, { check = null, id = null, old = null } = {}) {
  const text = checkWords(words);
  return [
    old ? `${id} will say, instead of "${old}":` : `This will be saved as a rule of this game${id ? ` (${id})` : ""}:`,
    `  "${text}"`,
    check ? `Checked by: ${describeCheck(check)}` : "No check is linked yet. The agent should write one.",
    "Rules are checked after every change, and only you can change or remove them.",
    "Are these your own words?",
  ].join("\n");
}

/**
 * Records a rule. With a person's confirmation it counts at once; without one it waits until the creator
 * confirms it with "ludic rule-confirm".
 */
export function addRule(dir, { words, check = null }, confirmation = null, { now = new Date().toISOString() } = {}) {
  const text = checkWords(words);
  const linked = check ? parseCheck(dir, check) : null;
  const person = confirmation ? who(confirmation, text) : null;
  return updateRules(dir, (data) => {
    const same = data.rules.find((r) => r.status !== "retired" && r.words === text);
    if (same) throw new Error(`${same.id} already has these words.`);
    const rule = {
      id: nextId(data),
      words: text,
      said_at: now,
      recorded_by: person ? "person" : "agent",
      status: person ? "confirmed" : "waiting",
      confirmed: person,
      check: linked,
      history: [{ at: now, change: "added", ...(person ? { by: person.name } : { by: "agent" }) }],
    };
    data.rules.push(rule);
    return rule;
  });
}

export function confirmRule(dir, id, confirmation, { now = new Date().toISOString() } = {}) {
  return updateRules(dir, (data) => {
    const rule = findRule(data, id);
    const standing = ruleStanding(rule);
    if (standing === "confirmed") throw new Error(`${rule.id} is confirmed already.`);
    if (standing === "retired") throw new Error(`${rule.id} was removed. Add it again if it holds.`);
    rule.confirmed = who(confirmation, rule.words);
    rule.status = "confirmed";
    rule.history.push({ at: now, change: "confirmed", by: rule.confirmed.name });
    return rule;
  });
}

/** Links or replaces a rule's check. The old one stays in the history. */
export function linkCheck(dir, id, check, { now = new Date().toISOString() } = {}) {
  const linked = parseCheck(dir, check);
  return updateRules(dir, (data) => {
    const rule = findRule(data, id);
    if (rule.status === "retired") throw new Error(`${rule.id} was removed, so it needs no check.`);
    rule.history.push({ at: now, change: "check", from: describeCheck(rule.check), to: describeCheck(linked) });
    rule.check = linked;
    return rule;
  });
}

/** Only the creator changes their words. The old words stay in the history. */
export function changeRule(dir, id, words, confirmation, { now = new Date().toISOString() } = {}) {
  const text = checkWords(words);
  const person = who(confirmation, text);
  return updateRules(dir, (data) => {
    const rule = findRule(data, id);
    if (rule.status === "retired") throw new Error(`${rule.id} was removed. Add a new rule instead.`);
    rule.history.push({ at: now, change: "words", from: rule.words, to: text, by: person.name });
    Object.assign(rule, { words: text, status: "confirmed", confirmed: person });
    return rule;
  });
}

export const getRule = (dir, id) => findRule(loadRules(dir), id);

/**
 * A rule still waiting never counted, so it is dropped without asking. A confirmed rule needs the creator,
 * and is kept as removed, with its words, so the history shows it.
 */
export function removeRule(dir, id, confirmation = null, { now = new Date().toISOString() } = {}) {
  return updateRules(dir, (data) => {
    const rule = findRule(data, id);
    if (rule.status === "retired") throw new Error(`${rule.id} was removed already.`);
    if (rule.status !== "confirmed") {
      data.rules = data.rules.filter((r) => r !== rule);
      return { rule, dropped: true };
    }
    if (!confirmation) throw new Error(NOT_A_PERSON);
    const { name } = requirePerson(confirmation);
    rule.status = "retired";
    rule.history.push({ at: now, change: "removed", by: name });
    return { rule, dropped: false };
  });
}

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/** Runs one check with node --test in the project and reads which tests ran. */
function runOne(dir, check, timeoutMs) {
  const root = path.resolve(dir);
  const args = ["--test", `--test-reporter=${REPORTER}`, "--test-reporter-destination=stdout"];
  if (check.test) args.push(`--test-name-pattern=^${escapeRegex(check.test)}$`);
  args.push(check.file);
  // A check run from inside another node --test run would otherwise run nothing and report success.
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { cwd: root, env, stdio: ["ignore", "pipe", "pipe"], ...GROUP_OPTIONS });
    const group = watchGroup(child);
    let out = "";
    let err = "";
    let timedOut = false;
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { err += d; });
    const timer = setTimeout(() => { timedOut = true; group.stop(); }, timeoutMs);
    const finish = (code) => {
      clearTimeout(timer);
      group.release();
      resolve({ code, out, err, timedOut });
    };
    child.on("error", (e) => { err += e.message; finish(null); });
    child.on("close", finish);
  });
}

/**
 * What one run says about one rule: passed, failed, missing, skipped or timed out. `code` is node --test's exit
 * code when known; a run that exits with an error never passes.
 */
export function judgeRun(check, { out, err = "", timedOut = false, code = null }) {
  if (timedOut) return { status: "timed out", message: "The check did not finish in time." };
  const lines = out.split("\n").flatMap((line) => {
    try {
      const event = JSON.parse(line);
      return event?.ludic_rule_event ? [event] : [];
    } catch {
      return [];
    }
  });
  const events = lines.filter((e) => !e.started);
  // node --test reports the file itself as a test, named as it was given, which passes when nothing in it matched.
  const named = new Set([check.file, check.file.split("/").join(path.sep), path.basename(check.file)]);
  const isFile = (e) => e.nesting === 0 && named.has(e.name) && path.basename(e.file ?? "") === path.basename(check.file);
  const broken = events.find((e) => isFile(e) && !e.passed);
  const tests = events.filter((e) => !e.suite && !isFile(e));
  const ran = tests.filter((e) => !e.skip && !e.todo);
  const failed = ran.filter((e) => !e.passed);
  if (failed.length) return { status: "failed", message: failed.map((e) => `${e.name}: ${e.message || "failed"}`).join("; ") };
  // The file itself failed: it threw or set an error exit after its tests, so it does not show the rule holds.
  if (broken) return { status: "failed", message: `The test file ${ran.length ? "failed after its tests" : "did not run"}: ${broken.message || err.trim().split("\n").at(-1) || "it failed to load"}` };
  // A test that began but never reported was cut short, for example by the file exiting early.
  const finished = new Map();
  const key = (e) => `${e.file}\u0000${e.nesting}\u0000${e.name}`;
  for (const e of events) finished.set(key(e), (finished.get(key(e)) ?? 0) + 1);
  const cut = lines.filter((e) => e.started && !isFile(e)).filter((e) => {
    const left = finished.get(key(e)) ?? 0;
    if (left > 0) finished.set(key(e), left - 1);
    return left === 0;
  });
  if (cut.length) return { status: "failed", message: `${cut.map((e) => e.name).join("; ")} started but never finished: the test file stopped early.` };
  const skippedHere = tests.filter((e) => (e.skip || e.todo) && (!check.test || e.name === check.test));
  if (!check.test && skippedHere.length) return { status: "skipped", message: `${skippedHere.map((e) => e.name).join("; ")} ${skippedHere.length === 1 ? "is" : "are"} marked skip or todo, so the file does not check the whole rule.` };
  if (!ran.length) {
    if (skippedHere.length) return { status: "skipped", message: "The test is marked skip or todo, so it does not check the rule." };
    return { status: "missing", message: check.test ? `No test named "${check.test}" ran in ${check.file}.` : `No test ran in ${check.file}.` };
  }
  if (typeof code === "number" && code !== 0) return { status: "failed", message: `The test run ended with exit code ${code}: ${err.trim().split("\n").at(-1) || "see node --test for why"}.` };
  return { status: "passed", message: `${ran.length} test${ran.length === 1 ? "" : "s"} passed.` };
}

/**
 * Runs every linked check (or the rules named in `ids`) and saves the result. Rules without a check are
 * "unchecked". `ok` is false when a confirmed rule fails or its words changed since the creator confirmed them.
 */
export async function checkRules(dir, { ids = [], timeoutMs = DEFAULT_TIMEOUT_MS, now = () => new Date().toISOString() } = {}) {
  const data = loadRules(dir);
  const wanted = ids.map((id) => findRule(data, id).id);
  const rules = data.rules.filter((r) => r.status !== "retired" && (!wanted.length || wanted.includes(r.id)));
  const results = [];
  for (const rule of rules) {
    const standing = ruleStanding(rule);
    let outcome;
    if (!rule.check) outcome = { status: "unchecked", message: "No check is linked yet." };
    else if (!fs.existsSync(path.join(path.resolve(dir), rule.check.file))) outcome = { status: "missing", message: `${rule.check.file} does not exist any more.` };
    else outcome = judgeRun(rule.check, await runOne(dir, rule.check, timeoutMs));
    results.push({ id: rule.id, words: rule.words, standing, check: describeCheck(rule.check), ...outcome, at: now() });
  }
  const counts = (s) => results.filter((r) => r.standing !== "waiting" && (typeof s === "function" ? s(r) : r.status === s)).length;
  const summary = {
    rules: results.length,
    passed: counts("passed"),
    failing: counts((r) => FAILING.has(r.status)),
    unchecked: counts("unchecked"),
    changed: results.filter((r) => r.standing === "changed").length,
    waiting: results.filter((r) => r.standing === "waiting").length,
  };
  summary.ok = summary.failing === 0 && summary.changed === 0;
  saveResults(dir, results);
  return { ...summary, results };
}

function saveResults(dir, results) {
  if (!fs.existsSync(path.join(path.resolve(dir), "ludic"))) return;
  withProjectLock(dir, () => {
    const folder = path.join(path.resolve(dir), RESULTS_DIR);
    fs.mkdirSync(folder, { recursive: true });
    if (!fs.existsSync(path.join(folder, ".gitignore"))) writeFileAtomic(path.join(folder, ".gitignore"), RESULTS_IGNORE);
    const saved = loadResults(dir);
    for (const r of results) saved[r.id] = { status: r.status, message: r.message, check: r.check, at: r.at };
    writeJsonAtomic(resultsPath(dir), { results: saved });
  });
}

/** Every rule with its standing and the last saved check result. Runs nothing. */
export function listRules(dir, { all = false } = {}) {
  const last = loadResults(dir);
  return loadRules(dir).rules
    .filter((r) => all || r.status !== "retired")
    // A result counts only for the check that produced it: after a relink, the new check has not run yet.
    .map((r) => ({ ...r, standing: ruleStanding(r), last_check: r.check && last[r.id]?.check === describeCheck(r.check) ? last[r.id] : null }));
}

const STANDING_NOTE = {
  waiting: "waiting for the creator to confirm these are their words; does not count yet",
  changed: "its words changed since the creator confirmed them; ask them to confirm again",
  retired: "removed by the creator",
};

export function describeRule(rule, result = rule.last_check) {
  const outcome = !rule.check ? "unchecked" : result ? `${result.status}${result.at ? ` (${result.at.slice(0, 10)})` : ""}` : "not run yet";
  const head = `${rule.id} · ${STANDING_NOTE[rule.standing] ?? `confirmed by ${rule.confirmed?.name ?? "the creator"}`} · ${outcome}`;
  const relinks = (rule.history ?? []).filter((h) => h.change === "check" && h.from !== "none yet").length;
  return [
    head,
    `  "${rule.words}"`,
    `  check: ${describeCheck(rule.check)}${relinks ? ` (relinked ${relinks} time${relinks === 1 ? "" : "s"}; see the history)` : ""}`,
    ...(result && FAILING.has(result.status) ? [`  ${result.message}`] : []),
  ].join("\n");
}

/** One line for "ludic status", from the last saved results. Runs nothing. Null when there are no rules. */
export function rulesStatusLine(dir) {
  if (!hasRules(dir)) return null;
  const rules = listRules(dir);
  if (!rules.length) return null;
  const counted = rules.filter((r) => r.standing !== "waiting");
  const failing = counted.filter((r) => r.last_check && FAILING.has(r.last_check.status)).length;
  const unchecked = counted.filter((r) => !r.check).length;
  const notRun = counted.filter((r) => r.check && !r.last_check).length;
  const changed = counted.filter((r) => r.standing === "changed").length;
  const waiting = rules.length - counted.length;
  const parts = [
    `${counted.length} confirmed`,
    ...(failing ? [`${failing} failing at the last check`] : []),
    ...(changed ? [`${changed} with words changed since confirmed`] : []),
    ...(unchecked ? [`${unchecked} without a check`] : []),
    ...(notRun ? [`${notRun} not checked yet`] : []),
    ...(waiting ? [`${waiting} waiting for the creator`] : []),
  ];
  return `Creator's rules: ${parts.join(", ")}. Run "ludic rules-check" after every change (LUDIC-M23).`;
}

/** A short summary for status output, from the last saved results. */
export function rulesSummary(dir) {
  if (!hasRules(dir)) return null;
  const rules = listRules(dir);
  return {
    rules: rules.length,
    waiting: rules.filter((r) => r.standing === "waiting").length,
    changed: rules.filter((r) => r.standing === "changed").length,
    unchecked: rules.filter((r) => r.standing !== "waiting" && !r.check).length,
    failing_at_last_check: rules.filter((r) => r.standing !== "waiting" && r.last_check && FAILING.has(r.last_check.status)).map((r) => r.id),
    line: rulesStatusLine(dir),
  };
}
