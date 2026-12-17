/**
 * Compares a measured run of a release build with the project's budget, or with an older run.
 */

import fs from "node:fs";
import path from "node:path";
import { describeBuild } from "./build-info.mjs";
import { slashed } from "./places.mjs";
import { listGameFiles } from "./probe.mjs";

const LIMITS = {
  p95_ms: { name: "frame time (95 of 100 frames)", unit: "ms" },
  p99_ms: { name: "frame time (99 of 100 frames)", unit: "ms" },
  memory_mb: { name: "memory", unit: "MB" },
  load_ms: { name: "loading time", unit: "ms" },
  build_mb: { name: "size of the build", unit: "MB" },
};
/** How much worse than an older run counts as worse: a share, and at least this much, because no two runs are equal. */
const SLACK = { p95_ms: [1.1, 1], p99_ms: [1.15, 2], memory_mb: [1.1, 5], load_ms: [1.2, 200], build_mb: [1.05, 1] };
const MIN_SECONDS = 1;

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isNumber = (v) => typeof v === "number" && Number.isFinite(v);
export const capturesDir = (projectDir) => path.join(path.resolve(projectDir), "ludic", "captures");

function readJson(file, what) {
  if (!fs.existsSync(file)) throw new Error(`${what} not found: ${file}`);
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error(`${file} is not valid JSON: ${err.message}`);
  }
}

/** The newest capture of a release. Captures of other builds are for comparing by hand. */
function newestCapture(projectDir) {
  const dir = capturesDir(projectDir);
  const all = (fs.existsSync(dir) ? fs.readdirSync(dir) : [])
    .filter((name) => name.endsWith(".json") && !name.startsWith("."))
    .map((name) => path.join(dir, name))
    .map((file) => {
      try {
        const { captured_at: at, build } = JSON.parse(fs.readFileSync(file, "utf8"));
        return { file, at: String(at ?? ""), release: build?.release === true };
      } catch {
        return { file, at: "", release: false };
      }
    })
    .sort((a, b) => a.release - b.release || a.at.localeCompare(b.at));
  if (!all.length) throw new Error('Nothing was measured yet. Run "ludic build --release --capture" first.');
  return all.at(-1).file;
}

/** The limits for one platform. Throws when the file has a mistake, because a limit that is never read protects nobody. */
export function loadBudget(projectDir, platform) {
  const file = path.join(path.resolve(projectDir), "ludic", "BUDGET.json");
  if (!fs.existsSync(file)) return { file, limits: Object.fromEntries(Object.keys(LIMITS).map((key) => [key, null])) };
  const budget = readJson(file, "The budget");
  if (budget?.schema_version !== "1.0.0" || !isObject(budget.platforms)) throw new Error('ludic/BUDGET.json needs "schema_version": "1.0.0" and an object named platforms.');
  for (const [name, limits] of Object.entries(budget.platforms)) {
    if (!isObject(limits)) throw new Error(`ludic/BUDGET.json: ${name} must be an object.`);
    for (const [key, value] of Object.entries(limits)) {
      if (!(key in LIMITS)) throw new Error(`ludic/BUDGET.json: ${name} has an unknown limit "${key}". Use ${Object.keys(LIMITS).join(", ")}.`);
      if (!(value === null || value === "any" || (isNumber(value) && value > 0))) throw new Error(`ludic/BUDGET.json: ${name}.${key} must be a number above 0, "any" for no limit, or null when nobody decided yet.`);
    }
  }
  const all = budget.platforms.all ?? {};
  const own = budget.platforms[Object.keys(budget.platforms).find((name) => name.toLowerCase() === String(platform).toLowerCase())] ?? {};
  const others = Object.entries(budget.platforms)
    .filter(([name, limits]) => name !== "all" && name.toLowerCase() !== String(platform).toLowerCase() && Object.values(limits).some(isNumber))
    .map(([name]) => name);
  return { file, limits: Object.fromEntries(Object.keys(LIMITS).map((key) => [key, own[key] ?? all[key] ?? null])), others };
}

/** Reasons why a capture says nothing about what players get. */
function captureProblems(capture) {
  if (!isObject(capture) || !isObject(capture.performance) || !isObject(capture.build)) return ["it is not a capture that Ludic wrote"];
  const { performance: p, build } = capture;
  return [
    capture.schema_version !== "1.0.0" && 'its schema_version is not "1.0.0"',
    build.release !== true && "it is not from a release build",
    capture.played !== true && "no drive file played the game. Write ludic/drive.json, so that the run goes where most is happening",
    capture.pace !== "normal" && "it did not run at normal speed",
    capture.passed !== true && "the run itself failed",
    !(isNumber(p.seconds) && p.seconds >= MIN_SECONDS) && `it measured only ${p.seconds ?? 0} seconds, and at least ${MIN_SECONDS} is needed`,
    !(isNumber(p.p95_ms) && isNumber(p.p99_ms)) && "it has no frame times",
    !(isObject(capture.device) && capture.device.name) && "it does not name the device",
  ].filter(Boolean);
}

const worstMoment = ({ worst }) => {
  const [w] = Array.isArray(worst) ? worst : [];
  if (!w) return null;
  return { ...w, text: `one frame took ${w.ms} ms, ${(w.at_ms / 1000).toFixed(1)} s into the run${w.step ? `, in step ${w.step} of the drive file` : ""}` };
};

const settingsOf = ({ platform, device = {}, settings = {} }) => ({ platform, ...device, ...settings });

/**
 * Says whether a run keeps to the budget, or with `baseline`, whether it is worse than an older run.
 * With `current`, a run of an older version of the game is refused. Without it, only a note says so.
 */
export function checkPerformance(projectDir, { capture: file, baseline, current = false } = {}) {
  const root = path.resolve(projectDir || ".");
  const shown = (f) => (path.relative(root, f).startsWith("..") ? path.basename(f) : slashed(path.relative(root, f)));
  let captureFile;
  try {
    captureFile = file ? path.resolve(file) : newestCapture(root);
  } catch (err) {
    if (!current) throw err;
    return { status: "failed", checked: 0, problems: [err.message], findings: [], undecided: [], unchecked: [] };
  }
  const capture = readJson(captureFile, "The capture");
  const problems = captureProblems(capture);
  const result = { status: "failed", checked: 1, capture: shown(captureFile), problems, findings: [], undecided: [], unchecked: [], notes: [] };
  if (problems.length) return result;

  const { performance: measured, build } = capture;
  Object.assign(result, {
    platform: capture.platform,
    device: capture.device,
    settings: capture.settings,
    build: { number: build.number, commit: build.commit },
    measured: Object.fromEntries(Object.keys(LIMITS).map((key) => [key, isNumber(measured[key]) ? measured[key] : null])),
    worst_moment: worstMoment(measured),
  });
  const now = describeBuild(root);
  // Without Git there are only the dates of the files to go by.
  const hasChanged = now.source_tree || build.source_tree ? build.source_tree !== now.source_tree : listGameFiles(root).some((f) => fs.statSync(path.join(root, f)).mtimeMs > Date.parse(capture.captured_at));
  const changed = hasChanged ? "game" : build.tuning?.sha256 !== now.tuning?.sha256 ? "tuning" : null;
  if (changed) (current ? problems : result.notes).push(`the ${changed} has changed since this was measured. Run "ludic build --release --capture" again`);

  const breach = (key, text) => result.findings.push({ limit: key, measured: measured[key], problem: `${LIMITS[key].name} ${text}${/^p9/.test(key) && result.worst_moment ? `. Worst moment: ${result.worst_moment.text}` : ""}` });
  if (baseline) {
    const older = readJson(path.resolve(baseline), "The baseline");
    const olderProblems = captureProblems(older);
    if (olderProblems.length) problems.push(`the baseline cannot be used: ${olderProblems.join("; ")}`);
    else {
      const [here, before] = [settingsOf(capture), settingsOf(older)];
      const different = Object.keys({ ...here, ...before }).filter((key) => key !== "browser" && JSON.stringify(here[key]) !== JSON.stringify(before[key]));
      if (different.length) problems.push(`the baseline was measured under other conditions (${different.join(", ")}), so the two cannot be compared`);
      else {
        result.baseline = shown(path.resolve(baseline));
        for (const [key, [share, least]] of Object.entries(SLACK)) {
          const [value, old] = [measured[key], older.performance[key]];
          if (!isNumber(value) || !isNumber(old)) result.unchecked.push(`${LIMITS[key].name}: not measured`);
          else if (value > old * share && value > old + least) breach(key, `went from ${old} to ${value} ${LIMITS[key].unit}`);
        }
      }
    }
  } else {
    const { limits, others } = loadBudget(root, capture.platform);
    for (const name of others) result.unchecked.push(`the limits for "${name}": this run was on ${capture.platform}. "ludic build" measures on Web, macOS, Windows and Linux, and the names have to be spelled like that`);
    result.budget = limits;
    for (const [key, limit] of Object.entries(limits)) {
      const { name, unit } = LIMITS[key];
      if (limit === null) result.undecided.push(`${key} (${name}) for ${capture.platform}: not decided in ludic/BUDGET.json`);
      else if (!isNumber(measured[key])) result.unchecked.push(`${name}: not measured`);
      else if (limit !== "any" && measured[key] > limit) breach(key, `is ${measured[key]} ${unit}, above the limit of ${limit} ${unit}`);
    }
  }
  result.status = problems.length || result.findings.length ? "failed" : result.undecided.length ? "undecided" : "passed";
  return result;
}
