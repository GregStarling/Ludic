/**
 * Opt-in AI generation cost controls (LUDIC-M18).
 * Default cap is $0.00. Projects that never propose paid external generation create no files here.
 */

import fs from "node:fs";
import path from "node:path";
import { requirePerson } from "./person.mjs";
import { slashed } from "./places.mjs";
import { keepOutOfGit } from "./private-folders.mjs";
import { assertRecordsWritable, getStatePath } from "./state.mjs";
import { sha256, withProjectLock, writeJsonAtomic } from "./store.mjs";

const VERSION = "1.0.0";
const MICRO = 1_000_000;
const STAGES = new Set(["concept", "reference", "asset", "batch"]);
const SETTLE_STATUSES = new Set(["billed", "rejected", "cancelled", "timeout"]);

const SECRET_PATTERNS = [
  /\bsk-[A-Za-z0-9_-]{12,}\b/,
  /\bfal_[A-Za-z0-9_-]{10,}\b/i,
  /\bBearer\s+[A-Za-z0-9._-]{10,}/i,
  /\b(?:api[_-]?key|secret|password|token|x-amz-signature|x-goog-signature|signature)\s*[:=]\s*[^\s&"']{6,}/i,
  /[?&](?:X-Amz-Signature|X-Goog-Signature|Signature|api_key|token|key)=[A-Za-z0-9%._-]{8,}/i,
];

const ledgerPath = (projectDir) => path.join(path.resolve(projectDir), "ludic", "spend", "ledger.json");
const toMicro = (usd) => {
  const n = Number(usd);
  if (!Number.isFinite(n) || n < 0) throw new Error(`Amount in USD must be a non-negative number (got ${JSON.stringify(usd)}).`);
  return Math.round(n * MICRO);
};
const fromMicro = (micro) => Number((micro / MICRO).toFixed(6));
const formatUsd = (micro) => `$${fromMicro(micro).toFixed(micro % 10000 === 0 ? 2 : 4)}`;

function assertNoSecrets(value, where = "input") {
  const text = typeof value === "string" ? value : JSON.stringify(value ?? "");
  for (const re of SECRET_PATTERNS) {
    if (re.test(text)) {
      throw new Error(`Refused ${where}: looks like it contains an API key, token, password, or signed URL. Keep secrets out of project files and ledgers.`);
    }
  }
}

function requireProject(projectDir) {
  const root = path.resolve(projectDir);
  if (!fs.existsSync(getStatePath(root))) throw new Error(`No Ludic project in ${root}. Run "ludic init" or "ludic adopt" first.`);
  return root;
}

function defaultLedger() {
  return {
    schema_version: VERSION,
    cap_micro: 0,
    per_job_cap_micro: null,
    cap_set_by: null,
    cap_set_at: null,
    cap_reason: null,
    cap_history: [],
    jobs: [],
  };
}

function readLedger(projectDir) {
  const file = ledgerPath(projectDir);
  if (!fs.existsSync(file)) return { exists: false, ledger: defaultLedger() };
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error(`ludic/spend/ledger.json is not valid JSON (${err.message}). Nothing was changed.`);
  }
  if (data?.schema_version !== VERSION || !Array.isArray(data.jobs)) {
    throw new Error("ludic/spend/ledger.json has an unreadable format. Nothing was changed.");
  }
  return { exists: true, ledger: data };
}

function writeLedger(projectDir, ledger) {
  keepOutOfGit(projectDir, "spend");
  const file = ledgerPath(projectDir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeJsonAtomic(file, ledger);
  return file;
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((k) => [k, canonical(value[k])]));
  }
  return value;
}

function resolveInputs(projectDir, inputs) {
  const root = fs.realpathSync(path.resolve(projectDir));
  const resolved = [];
  for (const raw of inputs || []) {
    const text = String(raw ?? "").trim();
    if (!text) continue;
    assertNoSecrets(text, "input path");
    const full = path.resolve(root, text);
    if (!fs.existsSync(full)) throw new Error(`Input file not found: "${text}".`);
    const real = fs.realpathSync(full);
    if (!real.startsWith(root + path.sep)) {
      throw new Error(`Input "${text}" is outside the project. Copy approved inputs into the project first.`);
    }
    const stat = fs.statSync(real);
    if (!stat.isFile()) throw new Error(`Input "${text}" is not a file.`);
    resolved.push({ path: slashed(path.relative(root, real)), sha256: sha256(fs.readFileSync(real)) });
  }
  return resolved.sort((a, b) => a.path.localeCompare(b.path));
}

function summarize(ledger, exists) {
  let billedMicro = 0;
  let reservedMicro = 0;
  let timeoutMicro = 0;
  let cacheReuseCount = 0;
  let openJobs = 0;

  for (const job of ledger.jobs) {
    if (job.cache_hit) cacheReuseCount += 1;
    if (job.state === "reserved") {
      reservedMicro += job.reserved_micro || 0;
      openJobs += 1;
    } else if (job.state === "timeout_pending") {
      timeoutMicro += job.reserved_micro || 0;
      openJobs += 1;
    } else if (job.state === "billed" || job.state === "rejected") {
      billedMicro += job.billed_micro || 0;
    }
  }
  const committedMicro = billedMicro + reservedMicro + timeoutMicro;
  const remainingMicro = Math.max(0, ledger.cap_micro - committedMicro);
  return {
    schema_version: VERSION,
    ledger_exists: exists,
    cap_usd: fromMicro(ledger.cap_micro),
    per_job_cap_usd: ledger.per_job_cap_micro === null ? null : fromMicro(ledger.per_job_cap_micro),
    billed_usd: fromMicro(billedMicro),
    reserved_usd: fromMicro(reservedMicro),
    timeout_pending_usd: fromMicro(timeoutMicro),
    committed_usd: fromMicro(committedMicro),
    remaining_usd: fromMicro(remainingMicro),
    cap_micro: ledger.cap_micro,
    committed_micro: committedMicro,
    remaining_micro: remainingMicro,
    cap_set_by: ledger.cap_set_by,
    cap_set_at: ledger.cap_set_at,
    jobs_total: ledger.jobs.length,
    open_jobs: openJobs,
    cache_reuse_count: cacheReuseCount,
    jobs: ledger.jobs,
  };
}

/** Read-only spend summary. Creates zero files when no paid work was ever planned. */
export function spendStatus(projectDir) {
  const root = requireProject(projectDir);
  const { exists, ledger } = readLedger(root);
  return summarize(ledger, exists);
}

/**
 * Looks up non-sensitive provenance metadata for one generation job (never exposes prices or caps).
 * Returns null when no ledger exists or the ID is not found.
 */
export function findGenerationJob(projectDir, id) {
  const root = path.resolve(projectDir);
  const wanted = String(id ?? "").trim().toUpperCase();
  if (!wanted) return null;
  const { exists, ledger } = readLedger(root);
  if (!exists) return null;
  const job = ledger.jobs.find((j) => String(j.id).toUpperCase() === wanted);
  if (!job) return null;
  return {
    id: job.id,
    asset: job.asset,
    provider: job.provider,
    model: job.model,
    stage: job.stage,
    rights: job.rights,
    state: job.state,
  };
}

/** Prompt shown to a person in their own terminal before authorizing or changing a spend cap. */
export function askAboutSpendCap(projectDir, { limitUsd, perJobUsd = null, reason = "" } = {}) {
  const current = spendStatus(projectDir);
  const limitMicro = toMicro(limitUsd);
  const perJobMicro = perJobUsd === null || perJobUsd === undefined ? null : toMicro(perJobUsd);
  return [
    `Project external AI generation cap change:`,
    `  Current cap: ${formatUsd(current.cap_micro)} (committed so far: ${formatUsd(current.committed_micro)})`,
    `  New total cap: ${formatUsd(limitMicro)}${perJobMicro === null ? "" : `, per-job max: ${formatUsd(perJobMicro)}`}`,
    ...(reason ? [`  Reason: ${reason}`] : []),
    `Only a person can authorize external generation spending.`,
  ].join("\n");
}

/** Sets the project external generation spend cap. Requires terminal confirmation from a person. */
export function setSpendCap(projectDir, { limitUsd, perJobUsd = null, reason = "", confirmation }) {
  const root = requireProject(projectDir);
  const person = requirePerson(confirmation);
  assertNoSecrets(reason, "cap reason");
  const capMicro = toMicro(limitUsd);
  const perJobMicro = perJobUsd === null || perJobUsd === undefined ? null : toMicro(perJobUsd);
  if (perJobMicro !== null && perJobMicro > capMicro) {
    throw new Error(`Per-job cap (${formatUsd(perJobMicro)}) cannot exceed total cap (${formatUsd(capMicro)}).`);
  }

  return withProjectLock(root, () => {
    assertRecordsWritable(root);
    const { ledger } = readLedger(root);
    ledger.cap_micro = capMicro;
    ledger.per_job_cap_micro = perJobMicro;
    ledger.cap_set_by = person.name;
    ledger.cap_set_at = person.at;
    ledger.cap_reason = String(reason || "").trim() || null;
    ledger.cap_history.push({ cap_micro: capMicro, per_job_cap_micro: perJobMicro, by: person.name, at: person.at, reason: ledger.cap_reason });
    writeLedger(root, ledger);
    return summarize(ledger, true);
  });
}

/** Records a planned generation job, computes input fingerprint for cache/dedup, and checks headroom. */
export function planGeneration(
  projectDir,
  { asset, purpose, stage = "asset", provider, model, estimateUsd, inputs = [], settings = {}, nextTest = "", rights = "unverified" } = {}
) {
  const root = requireProject(projectDir);
  if (!String(asset || "").trim()) throw new Error("Give the planned asset a name (--asset NAME).");
  if (!String(purpose || "").trim()) throw new Error("State why this generation is needed (--purpose TEXT).");
  if (!String(provider || "").trim()) throw new Error("Name the external provider (--provider NAME).");
  if (!String(model || "").trim()) throw new Error("Name the model or endpoint (--model NAME).");
  if (!STAGES.has(stage)) throw new Error(`Unknown fidelity stage "${stage}". Use: ${[...STAGES].join(", ")}.`);
  assertNoSecrets({ asset, purpose, provider, model, settings, nextTest, rights }, "generation plan");

  const estimateMicro = toMicro(estimateUsd);
  const resolvedInputs = resolveInputs(root, inputs);
  const canonicalSettings = canonical(settings || {});
  const fingerprint = sha256(JSON.stringify({ provider: String(provider).trim(), model: String(model).trim(), settings: canonicalSettings, inputs: resolvedInputs }));

  return withProjectLock(root, () => {
    assertRecordsWritable(root);
    const { ledger } = readLedger(root);
    const summary = summarize(ledger, true);

    const cached = ledger.jobs.find((j) => j.input_fingerprint === fingerprint && ["billed", "reserved", "timeout_pending"].includes(j.state));
    const cacheHit = cached
      ? { job_id: cached.id, state: cached.state, local_file: cached.local_file, billed_usd: cached.billed_micro === null ? null : fromMicro(cached.billed_micro) }
      : null;

    const overTotal = estimateMicro > summary.remaining_micro;
    const overPerJob = ledger.per_job_cap_micro !== null && estimateMicro > ledger.per_job_cap_micro;
    const zeroCap = ledger.cap_micro === 0;
    const withinCap = !zeroCap && !overTotal && !overPerJob;

    const id = `GEN-${String(ledger.jobs.length + 1).padStart(3, "0")}`;
    const job = {
      id,
      created_at: new Date().toISOString(),
      asset: String(asset).trim(),
      purpose: String(purpose).trim(),
      stage,
      provider: String(provider).trim(),
      model: String(model).trim(),
      rights: String(rights || "unverified").trim(),
      inputs: resolvedInputs,
      settings: canonicalSettings,
      input_fingerprint: fingerprint,
      state: "planned",
      estimate_micro: estimateMicro,
      estimate_usd: fromMicro(estimateMicro),
      reserved_micro: 0,
      billed_micro: null,
      request_id: null,
      local_file: null,
      outcome: null,
      next_test: String(nextTest || "").trim() || null,
      cache_hit: cacheHit,
    };
    ledger.jobs.push(job);
    writeLedger(root, ledger);

    let advice = null;
    if (cacheHit) advice = `Identical inputs and settings already exist in ${cacheHit.job_id} (${cacheHit.state}). Reuse that output instead of paying again.`;
    else if (zeroCap) advice = `Project spend cap is $0.00. A person must run "ludic spend-cap --limit <USD>" in their terminal before reserving or submitting.`;
    else if (overPerJob) advice = `Estimate ${formatUsd(estimateMicro)} exceeds per-job cap ${formatUsd(ledger.per_job_cap_micro)}.`;
    else if (overTotal) advice = `Estimate ${formatUsd(estimateMicro)} exceeds remaining headroom ${formatUsd(summary.remaining_micro)}.`;

    return {
      job,
      within_cap: withinCap,
      approval_required: !withinCap,
      cache_hit: cacheHit,
      advice,
      summary: summarize(ledger, true),
    };
  });
}

/** Reserves budget before submitting an external paid request. Refused when cap is $0 or headroom is insufficient. */
export function reserveGeneration(projectDir, id, { requestId = null } = {}) {
  const root = requireProject(projectDir);
  if (requestId) assertNoSecrets(requestId, "request ID");

  return withProjectLock(root, () => {
    assertRecordsWritable(root);
    const { exists, ledger } = readLedger(root);
    if (!exists) throw new Error('No generation jobs planned yet. Run "ludic spend-plan" first.');
    const job = ledger.jobs.find((j) => j.id === id);
    if (!job) throw new Error(`Unknown generation job "${id}".`);
    if (job.state !== "planned") throw new Error(`Job ${id} is "${job.state}", not "planned".`);

    const summary = summarize(ledger, true);
    if (ledger.cap_micro === 0) {
      throw new Error(`Spend cap is $0.00. A person must authorize spending first with: ludic spend-cap --limit <USD>`);
    }
    if (ledger.per_job_cap_micro !== null && job.estimate_micro > ledger.per_job_cap_micro) {
      throw new Error(`Job ${id} estimate (${formatUsd(job.estimate_micro)}) exceeds per-job cap (${formatUsd(ledger.per_job_cap_micro)}).`);
    }
    if (job.estimate_micro > summary.remaining_micro) {
      throw new Error(`Job ${id} estimate (${formatUsd(job.estimate_micro)}) exceeds remaining budget (${formatUsd(summary.remaining_micro)}).`);
    }

    job.state = "reserved";
    job.reserved_micro = job.estimate_micro;
    job.reserved_at = new Date().toISOString();
    if (requestId) job.request_id = String(requestId).trim();
    writeLedger(root, ledger);
    return { job, summary: summarize(ledger, true) };
  });
}

/** Reconciles a reserved or timed-out generation job with its final outcome and actual charge. */
export function settleGeneration(projectDir, id, { status, billedUsd = null, localFile = null, outcome = "" } = {}) {
  const root = requireProject(projectDir);
  if (!SETTLE_STATUSES.has(status)) {
    throw new Error(`Unknown settle status "${status}". Use: ${[...SETTLE_STATUSES].join(", ")}.`);
  }
  assertNoSecrets({ localFile, outcome }, "settlement");

  return withProjectLock(root, () => {
    assertRecordsWritable(root);
    const { exists, ledger } = readLedger(root);
    if (!exists) throw new Error("No generation ledger exists in this project.");
    const job = ledger.jobs.find((j) => j.id === id);
    if (!job) throw new Error(`Unknown generation job "${id}".`);
    if (!["reserved", "timeout_pending", "planned"].includes(job.state)) {
      throw new Error(`Job ${id} is already settled as "${job.state}".`);
    }
    if ((status === "timeout" || status === "billed" || status === "rejected") && job.state === "planned" && billedUsd === null) {
      throw new Error(`Job ${id} was never reserved. Reserve it first or pass --billed USD explicitly.`);
    }

    if (localFile) {
      const cleanRoot = fs.realpathSync(root);
      const target = path.resolve(cleanRoot, String(localFile));
      const rel = slashed(path.relative(cleanRoot, target));
      if (rel.startsWith("..")) throw new Error(`local_file "${localFile}" must stay inside the project.`);
      job.local_file = rel;
    }
    if (outcome) job.outcome = String(outcome).trim();
    job.settled_at = new Date().toISOString();

    if (status === "timeout") {
      job.state = "timeout_pending";
      // Keep reserved_micro locked until reconciled against provider records.
      if (!job.reserved_micro) job.reserved_micro = job.estimate_micro;
    } else if (status === "cancelled") {
      job.state = "cancelled";
      job.reserved_micro = 0;
      job.billed_micro = 0;
    } else {
      const charge = billedUsd === null || billedUsd === undefined ? (job.reserved_micro || job.estimate_micro) : toMicro(billedUsd);
      job.state = status;
      job.billed_micro = charge;
      job.reserved_micro = 0;
    }
    writeLedger(root, ledger);
    return { job, summary: summarize(ledger, true) };
  });
}
