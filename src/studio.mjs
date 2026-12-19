/**
 * Ludic Studio — Zero-dependency local HTTP bridge & visual workbench server.
 * See src/studio-guard.mjs for who may connect and which files are served.
 */

import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { isTesterId, testerIdFor } from "./privacy.mjs";
import {
  addPlaytest,
  adoptProject,
  assertRecordsWritable,
  checkDrift,
  confirmPlaytest,
  getLudicDir,
  getStatePath,
  initProject,
  loadState,
  updateCriterion,
  validateState,
} from "./state.mjs";
import { probeGameProject } from "./probe.mjs";
import {
  diffVariants,
  initTuningConfig,
  loadTuningConfig,
  promoteVariant,
  resolveTuningPath,
  validateTuningConfig,
} from "./tuning.mjs";
import { cleanPlayedBuild, cleanPlayedTuning, createStamp, describePlayedNow, stampPath } from "./build-info.mjs";
import { buildPlaytestTask } from "./playtest-loop.mjs";
import { PLAY_SOURCES, analyzePlaytestBundle, ingestPlaytestBundle, isConfirmed } from "./telemetry.mjs";
import { listPlaytests } from "./score-project.mjs";
import { evaluateScorecard } from "./scorecard.mjs";
import { sha256, withProjectLock, writeJsonAtomic } from "./store.mjs";
import {
  askAboutBar,
  barLines,
  correctAnswer,
  describeBar,
  overrideBar,
  recordPlayer,
  recordResult,
  startTests,
  writeBar,
} from "./bar.mjs";
import { createLiveStore, liveDir } from "./live-store.mjs";
import { findMomentPicture, forgetMoments, listMoments, nameTester, saveMoment } from "./moments.mjs";
import { createLiveLink } from "./live-link.mjs";
import { composeVocabPrompt } from "./vocab.mjs";
import { contentRefusal, createGuard, gameFileRefusal, headersFor, parseServeOptions } from "./studio-guard.mjs";
import { createStudioConfirmation } from "./person.mjs";
import { addIntentCommitment, getProjectIntent, setProjectIntent } from "./intent.mjs";
import { setSpendCap, spendStatus } from "./spend.mjs";
import { addEntry as addTasteEntry, confirmEntry as confirmTasteEntry, describeTaste, listWaiting as listWaitingTaste, projectName as tasteProjectName } from "./taste.mjs";
import { chooseVersion, listOptions } from "./options.mjs";
import { saveCheckpoint } from "./checkpoint.mjs";
import { scaffoldToy } from "./scaffold.mjs";
import { runLiveXray, runXray } from "./xray.mjs";
import { computeGhostReplay } from "./ghost-replay.mjs";
import { commitFlightPrediction, resolveFlightPrediction, summarizeCalibration } from "./calibration.mjs";
import { runPlayableCritic } from "./playable-critic.mjs";
import { buildGame } from "./build.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const MAX_LIVE_BYTES = 32 * 1024 * 1024;
const MAX_LIVE_SESSIONS = 1_000;
const MAX_NAME = 200;
const MAX_TEXT = 10_000;
const MAX_DEPTH = 50;
const MAX_SNAPSHOT_BYTES = 4 * 1024 * 1024;
/** Small objects take far more memory than their text, so each part of the play data counts as at least this much. */
const PART_BYTES = 64;
/** Live play data is a little larger as a file, so an upload may be too. */
const MAX_UPLOAD_BYTES = 2 * MAX_LIVE_BYTES;
/** Games can set many cookies for this computer's address, and the browser sends all of them to Studio. Chrome keeps about 180 of 4 KB. */
const MAX_HEADER_BYTES = 1024 * 1024;
const MAX_REFUSED_FILES = 20;
/** The same project gets the same game address each time, so the game keeps its saves. */
const FIRST_GAME_PORT = 20_000;
const GAME_PORTS = 10_000;

function listen(server, port, host) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.removeListener("error", reject);
      resolve(server.address().port);
    });
  });
}

function close(server) {
  return new Promise((resolve) => {
    if (!server.listening) return resolve();
    server.close(() => resolve());
    server.closeAllConnections?.();
  });
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data, null, 2);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

/** Identifies the exact version of a file that a page loaded. */
function fileVersion(filePath) {
  return fs.existsSync(filePath) ? `"${sha256(fs.readFileSync(filePath)).slice(0, 32)}"` : '"none"';
}

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

/** Stops a page from replacing changes that were made after it loaded the file. */
function requireCurrent(req, filePath) {
  if (req.headers["if-match"] !== fileVersion(filePath)) {
    throw httpError(409, "This changed somewhere else after the page loaded it, so nothing was saved. Reload to get the latest version.");
  }
}

function saveIfCurrent(req, res, filePath, data) {
  requireCurrent(req, filePath);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  writeJsonAtomic(filePath, data);
  res.setHeader("ETag", fileVersion(filePath));
}

function readBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      // Keep reading a little past the limit, so the page gets an answer and not a dropped connection.
      if (total > maxBytes * 4) req.destroy(httpError(413, "That is far too large."));
      else if (total <= maxBytes) chunks.push(chunk);
    });
    req.on("end", () => {
      if (total > maxBytes) {
        reject(httpError(413, `That is larger than the limit of ${maxBytes / 1024 / 1024} MB, so nothing was saved.`));
        return;
      }
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(new Error(`Invalid JSON body: ${err.message}`));
      }
    });
    req.on("error", reject);
  });
}

/** The room that play data takes in memory. Refuses texts that are longer than any real game needs. */
function sizeOf(value, maxText = MAX_TEXT, depth = 0) {
  if (depth > MAX_DEPTH) throw httpError(400, "Play data has too many lists or objects inside each other, so it was not saved.");
  if (typeof value === "string" && value.length > maxText) {
    throw httpError(400, `Play data holds a text of ${value.length} characters. The limit is ${maxText}, so it was not saved.`);
  }
  if (value === null || typeof value !== "object") return PART_BYTES / 4 + Buffer.byteLength(JSON.stringify(value) ?? "");
  return Object.entries(value).reduce((sum, [key, part]) => sum + (Array.isArray(value) ? 0 : sizeOf(key, maxText)) + sizeOf(part, maxText, depth + 1), PART_BYTES);
}

function safeServeFromRoot(res, rootDir, rawRelPath, { defaultFile = null, refusalFor = () => null, contentRefusalFor = () => null, onRefused = () => {} } = {}) {
  const absRoot = fs.realpathSync(rootDir);
  let rel = rawRelPath || "";
  try {
    rel = decodeURIComponent(rel);
  } catch {
    sendJson(res, 400, { error: "Malformed URL path." });
    return;
  }
  if (rel.includes("\0")) {
    sendJson(res, 403, { error: "Forbidden path." });
    return;
  }
  const trimmed = rel.replace(/^\/+/, "");
  const targetRel = trimmed || defaultFile || "";
  if (!targetRel) {
    sendJson(res, 404, { error: "Not found." });
    return;
  }

  const resolved = path.resolve(absRoot, targetRel);
  if (resolved !== absRoot && !resolved.startsWith(absRoot + path.sep)) {
    sendJson(res, 403, { error: "Path traversal forbidden." });
    return;
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    sendJson(res, 404, { error: `File not found: ${targetRel}` });
    return;
  }
  const refuse = (error) => {
    onRefused(targetRel, error);
    sendJson(res, 403, { error });
  };
  const real = fs.realpathSync.native(resolved);
  const realRel = path.relative(fs.realpathSync.native(absRoot), real);
  if (realRel === ".." || realRel.startsWith(".." + path.sep) || path.isAbsolute(realRel)) {
    refuse("That file is a link to something outside this project.");
    return;
  }
  const refusal = refusalFor(realRel) || refusalFor(path.relative(absRoot, resolved)) || contentRefusalFor(real, realRel);
  if (refusal) {
    refuse(refusal);
    return;
  }
  res.writeHead(200, headersFor(real));
  fs.createReadStream(real).on("error", () => res.destroy()).pipe(res);
}

export function createStudioServer({
  projectDir = ".",
  port = 4173,
  gamePort,
  host = "127.0.0.1",
  allowRemote = false,
  gameOrigins = [],
  serve = [],
  sharedState = false,
  keepLive = true,
  readOnly = false,
  onRefusedGame,
} = {}) {
  const listenHost = host === "localhost" ? "127.0.0.1" : host;
  const guard = createGuard({ host, allowRemote, gameOrigins, onRefusedGame });
  const absProjectDir = path.resolve(projectDir);
  const projectId = sha256(absProjectDir).slice(0, 16);
  const isReadOnlyAudit = () =>
    Boolean(readOnly) ||
    (!fs.existsSync(getLudicDir(absProjectDir)) &&
      !fs.existsSync(resolveTuningPath(absProjectDir)) &&
      fs.readdirSync(absProjectDir).some((name) => !name.startsWith(".")));
  const COMPARISON_IMAGE_EXT = /\.(png|jpe?g|webp|gif)$/i;
  let lastLiveXray = null;
  let lastRecordedRun = null;
  let lastFailRun = null;
  const cleanupLiveXrayTemp = () => {
    if (lastLiveXray?.temp_dir) {
      fs.rmSync(lastLiveXray.temp_dir, { recursive: true, force: true });
    }
  };
  const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);
  const sanitizeRecentInputs = (raw, sessionId) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw) || !Array.isArray(raw.steps) || !raw.steps.length) return null;
    const kind = raw.kind === "attempt_fail" ? "attempt_fail" : raw.kind === "attempt_win" ? "attempt_win" : "run";
    const variant = String(raw.variant || "default").slice(0, 60);
    const steps = [];
    let totalFrames = 0;
    for (const step of raw.steps.slice(0, 80)) {
      if (!step || typeof step !== "object" || Array.isArray(step)) continue;
      const remaining = 420 - totalFrames;
      if (remaining <= 0) break;
      const frames = Math.max(1, Math.min(remaining, 200, Math.floor(Number(step.frames) || 1)));
      const src = step.inputs && typeof step.inputs === "object" && !Array.isArray(step.inputs)
        ? step.inputs
        : step.input && typeof step.input === "object" && !Array.isArray(step.input)
          ? step.input
          : {};
      const cleanInputs = Object.create(null);
      for (const [k, v] of Object.entries(src).slice(0, 16)) {
        const key = String(k).slice(0, 40);
        if (!key || UNSAFE_KEYS.has(key)) continue;
        if (typeof v === "boolean") cleanInputs[key] = v;
        else if (typeof v === "number" && Number.isFinite(v)) cleanInputs[key] = v;
      }
      steps.push({ frames, inputs: { ...cleanInputs } });
      totalFrames += frames;
    }
    return steps.length ? { session_id: String(sessionId || ""), kind, variant, frames: totalFrames, steps } : null;
  };
  // Studio answers one request at a time, so it must not wait long for another process to finish saving.
  const locked = (fn) =>
    withProjectLock(absProjectDir, () => {
      assertRecordsWritable(absProjectDir);
      return fn();
    }, { timeoutMs: 1_000 });
  const alsoServe = parseServeOptions(serve);

  /** A downloaded project could use links to reach your other files, so Studio will not follow them out. */
  function refuseOutsideLinks() {
    const root = fs.realpathSync(absProjectDir);
    const records = getLudicDir(absProjectDir);
    const used = [records, resolveTuningPath(absProjectDir)];
    if (fs.existsSync(records)) used.push(...fs.readdirSync(records).map((name) => path.join(records, name)));
    const archive = path.join(records, "playtests");
    for (const dir of [archive, liveDir(absProjectDir)]) if (fs.existsSync(dir)) used.push(...fs.readdirSync(dir).map((name) => path.join(dir, name)));
    for (const file of used) {
      // Editors leave hidden lock files here, which Studio never opens.
      if (path.basename(file).startsWith(".")) continue;
      // A file that does not exist yet would be created wherever its folder really is.
      let place = file;
      while (!fs.lstatSync(place, { throwIfNoEntry: false })) place = path.dirname(place);
      const real = fs.existsSync(place) ? fs.realpathSync(place) : null;
      if (real && (real === root || real.startsWith(root + path.sep))) continue;
      if (file === getStatePath(absProjectDir) && real && path.basename(real) === "STATE.json") {
        if (sharedState) continue;
        throw new Error(`ludic/STATE.json is a link to ${real}. If you share one record between folders on purpose, restart Studio with --shared-state.`);
      }
      throw new Error(`${path.relative(absProjectDir, file)} links outside this project, so Studio will not use it.`);
    }
  }

  /** The tuning file for a game that is running. Null when there is none, or while it holds a mistake. */
  let tuningCache = { version: null, file: null };
  function readTuning() {
    try {
      const file = resolveTuningPath(absProjectDir);
      if (!fs.existsSync(file)) return null;
      refuseOutsideLinks();
      const version = fileVersion(file);
      if (version !== tuningCache.version) {
        const { config } = loadTuningConfig(file);
        tuningCache = { version, file: validateTuningConfig(config).valid ? { version, config } : null };
      }
      return tuningCache.file;
    } catch {
      return null;
    }
  }
  const link = createLiveLink({ readTuning });

  const liveSessions = new Map();
  let liveBytes = 0;
  const liveSnapshots = [];
  /** One session can have parts: what a program played, and what nobody confirmed beside a confirmed person. */
  const SESSION_KINDS = ["bot", "player", "unconfirmed"];
  /** Sessions whose player did not want to be recorded. A message that was still on its way must not bring them back. */
  const forgotten = new Set();
  let saveProblem = null;
  /** Sessions whose player refused after the maker had read them into a playtest record. The record keeps them. */
  const keptAfterRefusal = [];
  const store = keepLive ? createLiveStore(absProjectDir, {
    game: path.basename(absProjectDir) || "Ludic Project",
    check: refuseOutsideLinks,
    onProblem: (reason) => (saveProblem = reason),
  }) : null;

  /**
   * Takes over what an earlier Studio saved: the newest sessions, and at most half of what fits, so there is room for new ones.
   * They are shown apart, until their game goes on. What is in a playtest record already is not needed here again.
   */
  function loadLiveSessions() {
    if (!store) return;
    const readIn = readInCounts();
    try {
      for (const [key, entry] of store.load(MAX_LIVE_SESSIONS / 2)) {
        // A record without its archived play data does not say how much it holds, so it holds all that was saved.
        entry.readIn = Math.min(readIn.get(entry.session.session_id) ?? 0, entry.session.events.length);
        entry.isEarlier = true;
        const size = sizeOf(entry.session);
        if (!PLAY_SOURCES.includes(entry.source) || liveBytes + size > MAX_LIVE_BYTES / 2) continue;
        if (entry.source === "human" && !isConfirmed(entry.session)) continue;
        liveBytes += size;
        liveSessions.set(key, entry);
      }
    } catch (err) {
      saveProblem = err.message;
    }
  }

  /** The archived play data in ludic/playtests/, with the record that names each file, if any. */
  function archivedFiles() {
    const dir = path.join(getLudicDir(absProjectDir), "playtests");
    let records = [];
    try {
      if (fs.existsSync(getStatePath(absProjectDir))) records = loadState(absProjectDir).playtests;
    } catch {
      // Damaged records are reported elsewhere.
    }
    const found = [];
    for (const name of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
      if (!name.endsWith(".json") || name.startsWith(".")) continue;
      const file = path.join(dir, name);
      try {
        const data = JSON.parse(fs.readFileSync(file, "utf8"));
        const record = records.find((pt) => pt.bundle && path.resolve(absProjectDir, pt.bundle) === file);
        if (Array.isArray(data?.bundle?.sessions)) found.push({ file, data, record });
      } catch {
        // Shown as unreadable on the Playtests tab.
      }
    }
    return { found, records };
  }

  /** How many events of each session were read in already. */
  function readInCounts() {
    const counts = new Map();
    const { found, records } = archivedFiles();
    for (const { data } of found) {
      for (const s of data.bundle.sessions) if (typeof s?.session_id === "string" && Array.isArray(s.events)) counts.set(s.session_id, Math.max(counts.get(s.session_id) ?? 0, s.events.length));
    }
    for (const id of records.flatMap((pt) => pt.session_ids ?? [])) if (!counts.has(id)) counts.set(id, Infinity);
    return counts;
  }

  /** Play that was read in is no longer offered as earlier play that waits to be read in. */
  function markReadIn(bundle) {
    for (const s of Array.isArray(bundle?.sessions) ? bundle.sessions : []) {
      if (typeof s?.session_id !== "string" || !Array.isArray(s.events)) continue;
      for (const kind of SESSION_KINDS) {
        const entry = liveSessions.get(`${kind}:${s.session_id}`);
        if (entry) entry.readIn = Math.max(entry.readIn ?? 0, Math.min(s.events.length, entry.session.events.length));
      }
    }
  }

  /**
   * A refusal also reaches play data that was archived without a record. A record keeps what it counted, and
   * Studio says so, because only the maker can decide to change a record.
   */
  function forgetArchived(sessionId) {
    const { found } = archivedFiles();
    for (const { file, data, record } of found) {
      const sessions = data.bundle.sessions.filter((s) => s?.session_id !== sessionId);
      if (sessions.length === data.bundle.sessions.length) continue;
      if (record) {
        if (!keptAfterRefusal.some((k) => k.session_id === sessionId && k.playtest === record.id)) keptAfterRefusal.push({ session_id: sessionId, playtest: record.id });
        continue;
      }
      refuseOutsideLinks();
      if (!sessions.length) fs.rmSync(file, { force: true });
      else {
        const bundle = { ...data.bundle, sessions };
        writeJsonAtomic(file, { ...data, bundle, analysis: analyzePlaytestBundle(bundle) });
      }
    }
  }

  function forgetSession(sessionId) {
    forgotten.add(sessionId);
    if (lastRecordedRun?.session_id === sessionId) lastRecordedRun = null;
    if (lastFailRun?.session_id === sessionId) lastFailRun = null;
    if (!isReadOnlyAudit()) refuseOutsideLinks();
    for (const kind of SESSION_KINDS) {
      const key = `${kind}:${sessionId}`;
      const entry = liveSessions.get(key);
      if (entry) liveBytes = Math.max(0, liveBytes - sizeOf(entry.session));
      liveSessions.delete(key);
      if (!isReadOnlyAudit()) store?.forget(key);
    }
    if (!isReadOnlyAudit()) {
      locked(() => forgetMoments(absProjectDir, sessionId));
      locked(() => forgetArchived(sessionId));
    }
    for (let i = liveSnapshots.length - 1; i >= 0; i -= 1) if (liveSnapshots[i].session_id === sessionId) liveSnapshots.splice(i, 1);
  }

  /** Kinds of play are never mixed. Confirmed people are shown first, then unconfirmed play, then bots. */
  const bundleOf = (source, isEarlier = false) => ({
    schema_version: "1.2.0",
    source,
    game: path.basename(absProjectDir) || "Ludic Project",
    sessions: [...liveSessions.values()]
      // Earlier play that was read in completely waits for nothing.
      .filter((s) => s.source === source && Boolean(s.isEarlier) === isEarlier && (!isEarlier || s.session.events.length > (s.readIn ?? 0)))
      .map((s) => s.session),
  });

  const buildLiveBundle = () => PLAY_SOURCES.map((source) => bundleOf(source)).find((b) => b.sessions.length) ?? bundleOf("unverified");

  /** Play from before Studio was started, by source. */
  const earlierBundles = () => PLAY_SOURCES.map((source) => bundleOf(source, true)).filter((b) => b.sessions.length);

  /** Games with an older Ludic bridge send a name. It is replaced before anything is kept. */
  const knownIds = new Map();
  function testerOf(name) {
    if (!name || isTesterId(name)) return name;
    if (!knownIds.has(name)) {
      if (isReadOnlyAudit()) {
        knownIds.set(name, `P-${sha256(String(name)).slice(0, 6).toUpperCase()}`);
      } else {
        refuseOutsideLinks();
        knownIds.set(name, testerIdFor(absProjectDir, name));
      }
    }
    return knownIds.get(name);
  }

  async function receivePlayData(req, res) {
    const body = await readBody(req);
    const incoming = [...(body.event === undefined ? [] : [body.event]), ...(Array.isArray(body.events) ? body.events : [])];
    const isPlain = (v) => v === undefined || v === null || typeof v !== "object";
    const usable = (e) =>
      e && typeof e === "object" && !Array.isArray(e) && ["type", "cause", "zone", "state", "chosen_variant"].every((k) => isPlain(e[k]));
    if (!incoming.every(usable) || !isPlain(body.session_id) || !isPlain(body.tester)) {
      sendJson(res, 400, { error: "Each event must be an object with plain text or numbers for type, cause, zone, state and chosen_variant." });
      return;
    }
    if ([body.session_id, body.tester, body.tester_confirmed_at].some((v) => String(v ?? "").length > MAX_NAME)) {
      sendJson(res, 400, { error: `session_id, tester and tester_confirmed_at may have at most ${MAX_NAME} characters, so this play data was not saved.` });
      return;
    }

    const sessionId = String(body.session_id || "SES-LIVE");
    if (body.forget === true) forgetSession(sessionId);
    if (forgotten.has(sessionId)) {
      sendJson(res, 200, { ok: true, forgotten: true });
      return;
    }
    // A bot cannot join a person's session.
    const isBot = body.source === "bot";
    const isPerson = body.source === "human" && isConfirmed(body);
    // A name counts only together with a confirmation. Any other is left out.
    body.tester = isPerson ? testerOf(String(body.tester ?? "")) : isTesterId(body.tester) ? body.tester : undefined;
    for (const event of incoming) if ("tester" in event) event.tester = isPlain(event.tester) ? testerOf(event.tester && String(event.tester)) : null;
    let key = `${isBot ? "bot" : "player"}:${sessionId}`;
    // Once a person is confirmed, play without that confirmation comes from another game.
    if (!isBot && !isPerson && liveSessions.get(key)?.source === "human") key = `unconfirmed:${sessionId}`;
    const isNew = !liveSessions.has(key);
    const from = Number.isInteger(body.from) && body.from >= 0 ? body.from : null;
    const isKnownAsOther = isNew && SESSION_KINDS.some((kind) => liveSessions.has(`${kind}:${sessionId}`));
    const entry = liveSessions.get(key) || {
      source: isBot ? "bot" : "unverified",
      // What happened before a program took over stays with the player's part of the session.
      first: isKnownAsOther ? from ?? 0 : 0,
      session: { session_id: sessionId, tester: body.tester || "live-player", tester_confirmed_at: null, build: null, tuning: [], events: [] },
    };
    const { session } = entry;
    const have = entry.first + session.events.length;
    // After a restart of Studio, the game sends everything again from the beginning.
    if (from !== null && from > have) {
      sendJson(res, 200, { ok: true, have, link: true, snapshot_saved: false, recent_inputs_saved: false });
      return;
    }
    if (from !== null) incoming.splice(0, have - from);
    const tuning = cleanPlayedTuning([body.tuning].flat());
    // A game run from its project folder is the one Studio has open, so Studio knows its version.
    const build = body.build ? cleanPlayedBuild({ ...body.build, stamp: body.build.live === true ? createStamp(absProjectDir) : body.build.stamp }) : session.build;

    // Only the last 30 snapshots are kept, so they do not count toward the total. They hold pictures, which are long texts.
    if (body.snapshot && sizeOf(body.snapshot, Infinity) > MAX_SNAPSHOT_BYTES) {
      sendJson(res, 413, { error: "That snapshot is too large, so it was not saved." });
      return;
    }
    const added = (isNew ? sizeOf(session) : 0) + sizeOf(incoming) + sizeOf(tuning) + sizeOf(build) - sizeOf(session.build);
    if (liveBytes + added > MAX_LIVE_BYTES || (isNew && liveSessions.size >= MAX_LIVE_SESSIONS)) {
      sendJson(res, 413, { error: "Studio is holding as much live play data as it can. Download it on the Playtests tab, read it in with \"ludic playtest-ingest\", then restart Studio." });
      return;
    }
    liveBytes += added;
    // A game that only says it is still open does not make earlier play today's.
    if (incoming.length) delete entry.isEarlier;
    liveSessions.set(key, entry);
    if (isPerson) {
      if (entry.source !== "human" && !isReadOnlyAudit()) locked(() => nameTester(absProjectDir, sessionId, body.tester));
      entry.source = "human";
      Object.assign(session, { tester: body.tester, tester_confirmed_at: body.tester_confirmed_at });
    }
    // A game that is still running after Studio was restarted has to say again which version it is.
    const sendDetails = !build && !session.events.length;
    session.build = build;
    session.tuning.push(...tuning);
    for (const event of incoming) session.events.push(event);
    if (!isReadOnlyAudit()) store?.save(key, entry);
    if (body.recent_inputs) {
      const cleanedRun = sanitizeRecentInputs(body.recent_inputs, sessionId);
      if (cleanedRun) {
        lastRecordedRun = cleanedRun;
        if (cleanedRun.kind === "attempt_fail") lastFailRun = cleanedRun;
      }
    }
    if (body.snapshot && typeof body.snapshot === "object") {
      const { screenshot_data_url, ...shown } = body.snapshot;
      if (isReadOnlyAudit()) {
        shown.not_saved = "Read-only X-Ray mode keeps snapshots in memory without writing to the project folder.";
      } else {
        try {
          refuseOutsideLinks();
          Object.assign(shown, locked(() => saveMoment(absProjectDir, { session_id: sessionId, source: entry.source, tester: isPerson ? body.tester : null }, body.snapshot)));
        } catch (err) {
          shown.not_saved = err.message;
        }
      }
      liveSnapshots.push(shown);
      if (liveSnapshots.length > 30) liveSnapshots.shift();
    }
    sendJson(res, 200, {
      ok: true,
      have: entry.first + session.events.length,
      link: true,
      ...(sendDetails ? { send_details: true } : {}),
      ...(body.snapshot ? { snapshot_saved: true } : {}),
      session_count: liveSessions.size,
      buffered_events: [...liveSessions.values()].reduce((s, x) => s + x.session.events.length, 0),
    });
  }

  const checkSession = (body) => {
    if (typeof body.session_id !== "string" || !body.session_id || body.session_id.length > MAX_NAME) throw httpError(400, "session_id must be a text.");
  };

  /** Keeps a game's question open until Studio has something for it. */
  async function receiveQuestion(req, res) {
    const body = await readBody(req);
    checkSession(body);
    sizeOf(body);
    const forget = link.ask(body, (reply) => sendJson(res, 200, reply));
    res.on("close", forget);
  }

  /**
   * Saves values that somebody found with the sliders inside the game. A game's code can do this too, so it can only
   * give numbers to parameters that exist, within their limits, in a variant that exists.
   */
  async function receiveValues(req, res) {
    if (readOnly) throw httpError(403, "Studio is open in read-only X-Ray mode, so tuning values were not saved.");
    const { variant, values } = await readBody(req);
    refuseOutsideLinks();
    const saved = locked(() => {
      const { config, path: filePath } = loadTuningConfig(resolveTuningPath(absProjectDir));
      if (variant !== "default" && !Object.hasOwn(config.variants ?? {}, String(variant))) throw httpError(400, `There is no variant ${variant}.`);
      const entries = Object.entries(values && typeof values === "object" ? values : {});
      if (!entries.length) throw httpError(400, "There are no changed values to save.");
      for (const [key, value] of entries) {
        const def = Object.hasOwn(config.params, key) ? config.params[key] : null;
        if (!def) throw httpError(400, `The tuning file has no parameter ${key}.`);
        if (!Number.isFinite(value) || value < def.min || value > def.max) throw httpError(400, `${key} must be a number from ${def.min} to ${def.max}.`);
        if (variant === "default") def.default = value;
        else config.variants[variant][key] = value;
      }
      writeJsonAtomic(filePath, config);
      return Object.fromEntries(entries);
    });
    sendJson(res, 200, { ok: true, variant, saved });
  }

  /** The three things that a game may send, at its own address and at Studio's. */
  const fromGame = { "/api/telemetry": receivePlayData, "/api/link": receiveQuestion, "/api/tuning-values": receiveValues };

  function loadArchivedPlaytests() {
    const dir = path.join(getLudicDir(absProjectDir), "playtests");
    if (!fs.existsSync(dir)) return [];
    const out = [];
    for (const name of fs.readdirSync(dir).sort().reverse()) {
      // refuseOutsideLinks does not check hidden files, so they are not read here either.
      if (!name.endsWith(".json") || name.startsWith(".")) continue;
      try {
        const data = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));
        out.push({ file: name, analysis: data.analysis || null });
      } catch (err) {
        out.push({ file: name, analysis: null, error: err.message });
      }
    }
    return out;
  }

  /** What the bar for great says now, or nothing for a folder without Ludic's records. */
  function readBarLines() {
    try {
      return barLines(absProjectDir, loadState(absProjectDir));
    } catch {
      return [];
    }
  }

  /** Reads the records for the Overview tab, or says in plain words what is wrong with them. */
  function readOverview() {
    const initialized = fs.existsSync(getStatePath(absProjectDir));
    const records = getLudicDir(absProjectDir);
    if (!initialized && ["PROGRESS.md", "HANDOFF.md", "DECISIONS.md"].some((name) => fs.existsSync(path.join(records, name)))) {
      throw new Error("ludic/STATE.json is missing, but the other project records are there. Restore it from Git or a backup. Running \"ludic init\" would start the records again from stage 1.");
    }
    if (!initialized) return { initialized, state: null, drift: { initialized: false, clean: false, issues: [] }, scorecard: null };
    const state = loadState(absProjectDir);
    const { valid, errors } = validateState(state);
    if (!valid) throw new Error(`ludic/STATE.json is damaged: ${errors.join(" ")} Restore it from Git or a backup.`);
    let scorecard = state.scorecards[state.scorecards.length - 1] || null;
    try {
      if (scorecard?.dimensions) scorecard = evaluateScorecard(scorecard, listPlaytests(absProjectDir));
    } catch {
      // Show the saved scorecard as it is.
    }
    return { initialized, state, drift: checkDrift(absProjectDir), scorecard };
  }

  function readMatrix(file) {
    let matrix;
    try {
      matrix = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (err) {
      throw new Error(`ludic/interaction-matrix.json is not valid JSON: ${err.message}`);
    }
    return checkMatrix(matrix);
  }

  function checkMatrix(matrix) {
    const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
    if (!isObject(matrix) || !Array.isArray(matrix.mechanics) || !isObject(matrix.cells)) {
      throw new Error("ludic/interaction-matrix.json must hold a list named mechanics and an object named cells.");
    }
    return matrix;
  }

  /** Verifies a real browser click in Studio and returns a valid `via: "studio"` confirmation. */
  function requireHumanConfirm(req, body, opts = {}) {
    const refusal = guard.verifyHumanConfirm(req, body, opts);
    if (refusal) throw httpError(refusal.status, refusal.error);
    return createStudioConfirmation(body.confirm_name ?? body.observer);
  }

  function listComparisons() {
    const root = path.join(getLudicDir(absProjectDir), "comparisons");
    if (!fs.existsSync(root)) return [];
    const realProject = fs.realpathSync.native(absProjectDir);
    const items = [];
    for (const name of fs.readdirSync(root)) {
      if (!/^CMP-[A-Za-z0-9-]+$/.test(name)) continue;
      const cmpDir = path.join(root, name);
      try {
        const realCmp = fs.realpathSync.native(cmpDir);
        if (realCmp !== realProject && !realCmp.startsWith(realProject + path.sep)) continue;
      } catch {
        continue;
      }
      const manifestPath = path.join(cmpDir, "manifest.json");
      if (!fs.existsSync(manifestPath)) continue;
      try {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
        items.push({ id: name, ...manifest });
      } catch {
        // skip unreadable manifest
      }
    }
    return items.sort((a, b) => String(b.created_at || b.id).localeCompare(String(a.created_at || a.id))).slice(0, 20);
  }

  function buildPlaytablePayload() {
    const xray = runXray(absProjectDir);
    const overview = readOverview();
    const state = overview.state;
    let barDetail = null;
    if (overview.initialized) {
      try {
        barDetail = describeBar(absProjectDir);
      } catch (err) {
        barDetail = { error: err.message };
      }
    }
    let intent = null;
    if (overview.initialized) {
      try {
        intent = getProjectIntent(absProjectDir, state);
      } catch {
        intent = null;
      }
    }
    let spend = null;
    try {
      spend = spendStatus(absProjectDir);
    } catch {
      spend = null;
    }
    let taste = { summary: null, waiting: [], entries: [] };
    try {
      taste = { ...describeTaste({ all: false }), waiting: listWaitingTaste() };
    } catch {
      taste = { summary: null, waiting: [], entries: [] };
    }
    let options = [];
    if (overview.initialized) {
      try {
        options = listOptions(absProjectDir);
      } catch {
        options = [];
      }
    }
    let calibration = null;
    try {
      calibration = summarizeCalibration();
    } catch {
      calibration = null;
    }
    const comparisons = listComparisons();

    const pending = [];
    for (const w of taste.waiting || []) {
      pending.push({ kind: "taste", id: w.id, title: `Confirm taste (${w.about}): "${w.words}"`, detail: w });
    }
    if (state) {
      const curStage = state.stages?.[String(state.lifecycle.current_stage)];
      for (const c of curStage?.criteria || []) {
        if (c.human_only && c.status !== "complete" && c.status !== "waived" && c.status !== "inapplicable") {
          pending.push({ kind: "criterion", id: c.id, stage: state.lifecycle.current_stage, title: `${c.id}: ${c.title}`, detail: c });
        }
      }
      for (const pt of state.playtests || []) {
        if (!pt.bundle && !pt.confirmed) {
          pending.push({ kind: "playtest", id: pt.id, title: `Confirm playtest ${pt.id} (${pt.observer})`, detail: pt });
        }
      }
      if (state.lifecycle.current_stage >= 4 && !barDetail?.bar && !barDetail?.error) {
        pending.push({ kind: "bar_missing", id: "BAR", title: "Write Bar for Great before graduating Toy → Loop (Stage 5)", detail: barDetail });
      }
      for (const t of barDetail?.tests || []) {
        if (t.status === "running" && t.result?.players >= t.result?.planned) {
          pending.push({ kind: "bar_result", id: t.part, title: `Record Bar result: ${t.part} (${t.summary})`, detail: t });
        }
      }
    }
    for (const opt of options) {
      if (!opt.choice && opt.result?.kind === "recommended" && opt.result?.version) {
        pending.push({
          kind: "option",
          id: opt.id,
          version: opt.result.version,
          title: `Pick option for "${opt.question}" (recommended: ${opt.result.version})`,
          detail: opt,
        });
      }
    }

    return {
      project_dir: absProjectDir,
      project_id: projectId,
      game_port: guard.ports.game,
      has_web_entry: fs.existsSync(path.join(absProjectDir, "index.html")),
      xray,
      overview: { ...overview, bar: readBarLines() },
      bar_detail: barDetail,
      intent,
      spend,
      taste,
      calibration,
      live_xray: lastLiveXray ? { ...lastLiveXray, temp_dir: undefined } : null,
      last_recorded_run: lastFailRun || lastRecordedRun
        ? {
            has_fail: Boolean(lastFailRun),
            has_run: Boolean(lastRecordedRun),
            kind: (lastFailRun || lastRecordedRun).kind,
            frames: (lastFailRun || lastRecordedRun).frames,
            variant: (lastFailRun || lastRecordedRun).variant,
          }
        : null,
      options,
      comparisons,
      pending_decisions: pending,
    };
  }

  /** Sends the refusal, if there is one. */
  function isRefused(refusal, res) {
    if (!refusal) return false;
    if (refusal.headers) {
      res.writeHead(refusal.status, refusal.headers);
      res.end(refusal.body);
    } else {
      sendJson(res, refusal.status, { error: refusal.error });
    }
    return true;
  }

  const stampUrl = `/game/${path.relative(absProjectDir, stampPath(absProjectDir)).split(path.sep).join("/")}`;
  const serveRuntime = (res, rawUrl) => safeServeFromRoot(res, path.join(REPO_ROOT, "runtime", "web"), rawUrl.slice("/runtime/".length));

  /** Files that the game asked for and did not get, to show in Studio. A game can ask for anything, so this is kept short. */
  const refusedFiles = new Map();
  const noteRefused = (file, reason) => {
    if (refusedFiles.size < MAX_REFUSED_FILES) refusedFiles.set(file.slice(0, MAX_NAME), reason.slice(0, 1_000));
  };

  const gameServer = http.createServer({ maxHeaderSize: MAX_HEADER_BYTES }, async (req, res) => {
    if (isRefused(guard.checkGame(req, res), res)) return;
    const rawUrl = req.url.split("?")[0];
    try {
      if (req.method === "POST") await fromGame[rawUrl](req, res);
      else if (rawUrl === stampUrl) sendJson(res, 200, createStamp(absProjectDir));
      else if (rawUrl.startsWith("/runtime/")) serveRuntime(res, rawUrl);
      else {
        safeServeFromRoot(res, absProjectDir, rawUrl.slice("/game/".length), {
          defaultFile: "index.html",
          refusalFor: (rel) => gameFileRefusal(rel, alsoServe),
          contentRefusalFor: (file, rel) => contentRefusal(file, rel.split(path.sep).join("/"), alsoServe),
          onRefused: noteRefused,
        });
      }
    } catch (err) {
      sendJson(res, err.status || 400, { error: err.message });
    }
  });

  const server = http.createServer({ maxHeaderSize: MAX_HEADER_BYTES }, async (req, res) => {
    if (isRefused(guard.check(req, res), res)) return;
    const rawUrl = (req.url || "/").split("?")[0];

    try {
      const knownAs = req.headers["x-ludic-project"];
      if (knownAs && knownAs !== projectId) {
        throw httpError(409, "Studio now shows another project, so nothing was saved. Reload this page.");
      }
      // Static routes
      if (req.method === "GET" && (rawUrl === "/" || rawUrl === "/index.html")) {
        const htmlPath = path.join(REPO_ROOT, "studio", "index.html");
        const html = fs
          .readFileSync(htmlPath, "utf8")
          .replace('<meta name="ludic-human-proof" content="" />', `<meta name="ludic-human-proof" content="${guard.humanProof}" />`);
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
        res.end(html);
        return;
      }
      if (req.method === "GET" && rawUrl.startsWith("/runtime/")) {
        serveRuntime(res, rawUrl);
        return;
      }
      if (req.method === "GET" && rawUrl.startsWith("/game/")) {
        const { hostname } = new URL(`http://${req.headers.host}`);
        res.writeHead(307, { Location: `http://${hostname}:${guard.ports.game}${req.url}`, "Cache-Control": "no-store" });
        res.end();
        return;
      }

      // API routes
      if (req.method === "GET" && rawUrl === "/api/refused-files") {
        sendJson(res, 200, [...refusedFiles].map(([file, reason]) => ({ file, reason })));
        return;
      }
      if (rawUrl.startsWith("/api/")) refuseOutsideLinks();
      if (req.method === "GET" && rawUrl === "/api/playtable") {
        sendJson(res, 200, buildPlaytablePayload());
        return;
      }

      if (req.method === "GET" && rawUrl === "/api/xray") {
        sendJson(res, 200, runXray(absProjectDir));
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/xray/live") {
        const resLive = await runLiveXray(absProjectDir);
        cleanupLiveXrayTemp();
        lastLiveXray = resLive.live_capture || null;
        sendJson(res, 200, { ...resLive, live_capture: lastLiveXray ? { ...lastLiveXray, temp_dir: undefined } : null });
        return;
      }

      if (req.method === "GET" && rawUrl.startsWith("/api/xray/frame/")) {
        const name = rawUrl.slice("/api/xray/frame/".length);
        if (!/^[0-9]{2}-[a-z]+\.png$/.test(name) || !lastLiveXray?.temp_dir) {
          throw httpError(404, "Live X-Ray frame not found.");
        }
        safeServeFromRoot(res, lastLiveXray.temp_dir, name);
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/ghost-replay") {
        const body = await readBody(req, 64 * 1024);
        let steps = body.steps;
        let source = body.source || null;
        if (body.mode === "last_fail" && !steps) {
          const rec = lastFailRun || lastRecordedRun;
          if (!rec?.steps?.length) {
            sendJson(res, 200, {
              supported: false,
              source: "last_fail",
              reason: "No live failed/completed run captured yet — play a quick round in the Play room first, or click Ghost Replay for the benchmark sequence.",
            });
            return;
          }
          steps = rec.steps;
          source = rec.kind === "attempt_fail" ? "last_fail" : "last_run";
        }
        const result = await computeGhostReplay(absProjectDir, { steps, variants: body.variants, source });
        sendJson(res, 200, result);
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/critic/run") {
        const body = await readBody(req, 32 * 1024);
        const criticRes = await runPlayableCritic(absProjectDir, { live: Boolean(body.live) });
        if (criticRes.live_capture?.temp_dir) {
          cleanupLiveXrayTemp();
          lastLiveXray = criticRes.live_capture;
        }
        sendJson(res, 200, {
          ...criticRes,
          ...(criticRes.live_capture ? { live_capture: { ...criticRes.live_capture, temp_dir: undefined } } : {}),
        });
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/share/build") {
        if (readOnly || isReadOnlyAudit()) {
          throw httpError(403, "Adopt this game into Ludic before building a shareable playtest kit.");
        }
        const result = await buildGame(absProjectDir, { release: false });
        sendJson(res, 200, { ok: Boolean(result.passed), ...result });
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/calibration/commit") {
        const body = await readBody(req, 32 * 1024);
        const committed = commitFlightPrediction({
          about: body.about || "feel",
          variants: body.variants || [],
          predictedVariant: body.predicted_variant,
          agent: body.agent || "ludic-director",
          project: tasteProjectName(absProjectDir),
        });
        sendJson(res, 200, committed);
        return;
      }

      if (req.method === "GET" && rawUrl === "/api/comparisons") {
        sendJson(res, 200, listComparisons());
        return;
      }

      if (req.method === "GET" && rawUrl.startsWith("/api/comparisons/")) {
        const restPath = rawUrl.slice("/api/comparisons/".length);
        const slash = restPath.indexOf("/");
        const cmpId = slash > 0 ? restPath.slice(0, slash) : "";
        const fileRel = slash > 0 ? restPath.slice(slash + 1) : "";
        if (!/^CMP-[A-Za-z0-9-]+$/.test(cmpId) || !fileRel) throw httpError(404, "Comparison asset not found.");
        const decodedRel = (() => {
          try { return decodeURIComponent(fileRel); } catch { return ""; }
        })();
        if (!decodedRel || /(^|[\\/])\./.test(decodedRel) || !COMPARISON_IMAGE_EXT.test(decodedRel)) {
          throw httpError(403, "Only raster comparison images (.png, .jpg, .webp, .gif) are served here.");
        }
        const cmpDir = path.join(getLudicDir(absProjectDir), "comparisons", cmpId);
        if (!fs.existsSync(cmpDir)) throw httpError(404, "Comparison not found.");
        const realProject = fs.realpathSync.native(absProjectDir);
        const realCmpDir = fs.realpathSync.native(cmpDir);
        if (realCmpDir !== realProject && !realCmpDir.startsWith(realProject + path.sep)) {
          throw httpError(403, "Comparison folder links outside this project.");
        }
        safeServeFromRoot(res, realCmpDir, fileRel, {
          refusalFor: (rel) => (/(^|[\\/])\./.test(rel) || !COMPARISON_IMAGE_EXT.test(rel) ? "Only raster comparison images are served here." : null),
        });
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/project/start-toy") {
        const body = await readBody(req, 64 * 1024);
        const template = String(body.template || "web-canvas");
        const name = String(body.name || path.basename(absProjectDir) || "Ludic Toy").trim().slice(0, 120);
        const genreMap = { "web-3d": "platformer", "web-canvas": "platformer", "web-top-down": "action", "web-physics-toy": "puzzle", "web-tactical-grid": "strategy", "web-racing": "racing", "web-platformer": "platformer", "web-top-down-3d": "action" };
        const initRes = initProject(absProjectDir, {
          name,
          genre: body.genre || genreMap[template] || "unspecified",
          platform: "web",
          engine: "web",
          scale: body.scale || "standard",
          stage: 4,
          progressive: true,
        });
        const scaffoldRes = scaffoldToy(absProjectDir, { template, name, force: Boolean(body.force) });
        sendJson(res, 200, { initialized: true, init: initRes.report, scaffold: scaffoldRes });
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/project/adopt") {
        const body = await readBody(req, 64 * 1024);
        const stage = Number(body.stage || 4);
        const name = String(body.name || path.basename(absProjectDir) || "Adopted Game").trim().slice(0, 120);
        const resAdopt = adoptProject(absProjectDir, {
          stage,
          name,
          genre: body.genre || "unspecified",
          engine: body.engine || "unspecified",
          scale: body.scale || "standard",
          reason: body.reason || `Adopted into Ludic from Playtable X-Ray at Stage ${stage}.`,
          progressive: true,
        });
        sendJson(res, 200, { adopted: true, report: resAdopt.report, state: resAdopt.state });
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/tasting/pick") {
        const body = await readBody(req, 64 * 1024);
        const confirmation = requireHumanConfirm(req, body);
        const variant = String(body.variant || "").trim();
        if (!variant) throw httpError(400, "Choose a variant to promote.");
        let checkpoint = null;
        try {
          checkpoint = saveCheckpoint(absProjectDir, `before-tasting-pick-${variant}`);
        } catch {
          checkpoint = null;
        }
        const promoted = locked(() => {
          const tuningPath = resolveTuningPath(absProjectDir);
          if (req.headers["if-match"]) requireCurrent(req, tuningPath);
          return promoteVariant(absProjectDir, variant, {
            rationale: body.reason || `Picked variant ${variant} in Playtable Blind Tasting Flight.`,
          });
        });
        let tasteResult = null;
        let tasteConflict = null;
        const words = String(body.reason || "").trim();
        if (words) {
          try {
            const quality = String(body.quality || `${variant}-feel`).trim().slice(0, 60);
            tasteResult = addTasteEntry(
              {
                kind: "liked",
                about: body.about || "feel",
                words,
                traits: [{ stance: "more", quality }],
                strength: body.strength || "normal",
                project: tasteProjectName(absProjectDir),
              },
              confirmation
            );
          } catch (err) {
            tasteConflict = err.message;
          }
        }
        let optionResult = null;
        if (body.option_id && body.version_id) {
          optionResult = chooseVersion(absProjectDir, body.option_id, body.version_id, { words }, confirmation);
        }
        let calibrationResult = null;
        if (body.flight_id) {
          try {
            calibrationResult = resolveFlightPrediction(String(body.flight_id), variant);
          } catch {
            calibrationResult = null;
          }
        }
        sendJson(res, 200, {
          promoted,
          checkpoint,
          taste: tasteResult,
          taste_conflict: tasteConflict,
          option: optionResult,
          calibration: calibrationResult,
          confirmed: confirmation,
        });
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/taste/confirm") {
        const body = await readBody(req, 64 * 1024);
        const confirmation = requireHumanConfirm(req, body);
        const entry = confirmTasteEntry(String(body.id || ""), confirmation, {
          holds: body.holds,
          when: body.when,
          oldWhen: body.old_when,
          against: body.against,
        });
        sendJson(res, 200, { confirmed: true, entry });
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/taste/add") {
        const body = await readBody(req, 64 * 1024);
        const confirmation = requireHumanConfirm(req, body);
        const traits = Array.isArray(body.traits) && body.traits.length
          ? body.traits
          : [{ stance: body.stance || "more", quality: String(body.quality || "").trim() }];
        const entry = addTasteEntry(
          {
            kind: body.kind || "liked",
            about: body.about || "feel",
            words: String(body.words || "").trim(),
            traits,
            strength: body.strength || "normal",
            when: body.when || undefined,
            project: tasteProjectName(absProjectDir),
          },
          confirmation,
          { holds: body.holds, oldWhen: body.old_when, against: body.against }
        );
        sendJson(res, 200, { saved: true, entry });
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/playtests/confirm") {
        const body = await readBody(req, 64 * 1024);
        const confirmation = requireHumanConfirm(req, body);
        const result = confirmPlaytest(absProjectDir, String(body.playtest_id || ""), confirmation);
        sendJson(res, 200, { confirmed: true, record: result.record });
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/criteria/confirm") {
        const body = await readBody(req, 64 * 1024);
        const confirmation = requireHumanConfirm(req, body, { requiredPhrase: "confirm" });
        const result = updateCriterion(absProjectDir, Number(body.stage), String(body.criterion_id || ""), {
          status: body.status || "complete",
          evidence_type: body.evidence_type || "human_playtest",
          observer: confirmation.name,
          summary: String(body.summary || "").trim(),
          ref: String(body.ref || "").trim(),
          confirmation,
        });
        sendJson(res, 200, { confirmed: true, criterion: result.criterion });
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/bar/set") {
        const body = await readBody(req, 64 * 1024);
        const input = {
          audience: body.audience,
          peak: body.peak,
          words: body.words,
          against: body.against,
          rewards: body.rewards || "none",
          comparison: body.comparison,
          returns: body.returns || undefined,
          moment: body.moment,
          reason: body.reason,
        };
        const needsConfirm = askAboutBar(absProjectDir, input);
        const confirmation = needsConfirm ? requireHumanConfirm(req, body, { requiredPhrase: "confirm" }) : undefined;
        const result = writeBar(absProjectDir, input, { confirmation });
        sendJson(res, 200, { saved: true, result });
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/bar/test") {
        const body = await readBody(req, 64 * 1024);
        const confirmation = body.reason ? requireHumanConfirm(req, body) : undefined;
        const result = startTests(absProjectDir, body.part || undefined, { reason: body.reason, confirmation });
        sendJson(res, 200, { started: result.started });
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/bar/player") {
        const body = await readBody(req, 64 * 1024);
        if (body.class) {
          const confirmation = requireHumanConfirm(req, body);
          const result = correctAnswer(absProjectDir, String(body.player_id || ""), String(body.class), { confirmation });
          sendJson(res, 200, { updated: true, result });
        } else {
          const result = recordPlayer(absProjectDir, String(body.player_id || ""), {
            keeps: body.keeps,
            why: body.why,
            knew: body.knew,
            knows_maker: body.knows_maker,
            minutes: body.minutes,
            reason: body.reason,
          });
          sendJson(res, 200, { saved: true, result });
        }
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/bar/result") {
        const body = await readBody(req, 64 * 1024);
        const confirmation = requireHumanConfirm(req, body, { requiredPhrase: "confirm" });
        const result = recordResult(absProjectDir, String(body.part || ""), { confirmation });
        sendJson(res, 200, { recorded: true, result });
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/bar/override") {
        const body = await readBody(req, 64 * 1024);
        const confirmation = requireHumanConfirm(req, body, { requiredPhrase: "override" });
        const result = overrideBar(absProjectDir, { reason: String(body.reason || ""), confirmation });
        sendJson(res, 200, { overridden: true, result });
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/options/choose") {
        const body = await readBody(req, 64 * 1024);
        const confirmation = requireHumanConfirm(req, body);
        const result = chooseVersion(
          absProjectDir,
          String(body.option_id || ""),
          String(body.version_id || ""),
          {
            words: body.words ? String(body.words).trim() : undefined,
            traits: Array.isArray(body.traits) ? body.traits : undefined,
            strength: body.strength || undefined,
            when: body.when || undefined,
          },
          confirmation,
          { holds: body.holds, oldWhen: body.old_when, against: body.against }
        );
        sendJson(res, 200, { chosen: true, result, confirmed: confirmation });
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/spend/cap") {
        const body = await readBody(req, 64 * 1024);
        if (body.limit_usd === undefined || body.limit_usd === null || String(body.limit_usd).trim() === "") {
          throw httpError(400, "Enter a valid numeric USD spend cap.");
        }
        const limit = Number(body.limit_usd);
        if (!Number.isFinite(limit) || limit < 0) {
          throw httpError(400, "Spend cap must be a non-negative USD amount.");
        }
        const confirmation = requireHumanConfirm(req, body, { requiredPhrase: `$${limit.toFixed(2)}` });
        const result = setSpendCap(absProjectDir, {
          limitUsd: limit,
          perJobUsd: body.per_job_usd === undefined || body.per_job_usd === null || String(body.per_job_usd).trim() === "" ? null : Number(body.per_job_usd),
          reason: String(body.reason || ""),
          confirmation,
        });
        sendJson(res, 200, { updated: true, status: result });
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/intent") {
        const body = await readBody(req, 64 * 1024);
        if (body.commitment) {
          const result = addIntentCommitment(absProjectDir, body.commitment);
          sendJson(res, 200, result);
        } else {
          const result = setProjectIntent(absProjectDir, {
            player_experience: body.player_experience,
            emotional_arc: body.emotional_arc,
            anti_feelings: body.anti_feelings,
            not_this_game: body.not_this_game,
            append: Boolean(body.append),
          });
          sendJson(res, 200, result);
        }
        return;
      }

      if (req.method === "GET" && rawUrl === "/api/state") {
        sendJson(res, 200, {
          project_dir: absProjectDir,
          project_id: projectId,
          ...readOverview(),
          bar: readBarLines(),
          game_port: guard.ports.game,
          has_web_entry: fs.existsSync(path.join(absProjectDir, "index.html")),
        });
        return;
      }

      if (req.method === "GET" && rawUrl === "/api/probe") {
        sendJson(res, 200, probeGameProject(absProjectDir));
        return;
      }

      if ((req.method === "GET" || req.method === "POST") && rawUrl === "/api/prompt") {
        let params;
        if (req.method === "GET") {
          const qs = new URL(req.url || "/api/prompt", "http://127.0.0.1").searchParams;
          params = {
            query: qs.get("q") || qs.get("query") || "",
            genre: qs.get("genre") || undefined,
            dimension: qs.get("dimension") || undefined,
            feeling: qs.get("feeling") || undefined,
            stage: qs.get("stage") || undefined,
            engine: qs.get("engine") || undefined,
            mode: qs.get("mode") || "auto",
            limit: qs.get("limit") || undefined,
          };
        } else {
          const body = await readBody(req, 64 * 1024);
          params = {
            query: body.query ?? body.q ?? "",
            genre: body.genre || undefined,
            dimension: body.dimension || undefined,
            feeling: body.feeling || undefined,
            stage: body.stage !== undefined && body.stage !== "" ? body.stage : undefined,
            engine: body.engine || undefined,
            mode: body.mode || "auto",
            limit: body.limit || undefined,
          };
        }
        if (String(params.query).length > MAX_TEXT) {
          throw httpError(400, `Description is too long (limit ${MAX_TEXT} characters).`);
        }
        sendJson(
          res,
          200,
          composeVocabPrompt(params.query, {
            dir: absProjectDir,
            genre: params.genre,
            dimension: params.dimension,
            feeling: params.feeling,
            stage: params.stage === undefined ? undefined : Number(params.stage),
            engine: params.engine,
            mode: params.mode,
            limit: params.limit === undefined ? undefined : Number(params.limit),
          })
        );
        return;
      }

      if (req.method === "GET" && rawUrl === "/api/tuning") {
        const tuningPath = resolveTuningPath(absProjectDir);
        res.setHeader("ETag", fileVersion(tuningPath));
        if (!fs.existsSync(tuningPath)) {
          sendJson(res, 200, { exists: false, path: tuningPath, config: null });
          return;
        }
        const { config } = loadTuningConfig(tuningPath);
        const variants = Object.keys(config.variants || {});
        const diffs = {};
        for (const v of variants) {
          diffs[v] = diffVariants(config, "default", v);
        }
        sendJson(res, 200, { exists: true, path: tuningPath, config, diffs });
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/tuning") {
        const body = await readBody(req);
        if (body.init) {
          const resInit = locked(() => initTuningConfig(absProjectDir, { genre: body.genre }));
          sendJson(res, 200, resInit);
          return;
        }
        const check = validateTuningConfig(body);
        if (!check.valid) {
          sendJson(res, 400, { error: "Invalid tuning config", details: check.errors });
          return;
        }
        const tuningPath = resolveTuningPath(absProjectDir);
        locked(() => saveIfCurrent(req, res, tuningPath, body));
        sendJson(res, 200, { saved: true, path: tuningPath, config: body });
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/tuning/promote") {
        const body = await readBody(req);
        const result = locked(() => {
          requireCurrent(req, resolveTuningPath(absProjectDir));
          return promoteVariant(absProjectDir, body.variant, { rationale: body.rationale, experimentId: body.experimentId });
        });
        sendJson(res, 200, result);
        return;
      }

      if (req.method === "POST" && Object.hasOwn(fromGame, rawUrl)) {
        await fromGame[rawUrl](req, res);
        return;
      }

      if (req.method === "GET" && rawUrl === "/api/games") {
        sendJson(res, 200, link.games());
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/order") {
        const { session_id, order } = await readBody(req);
        sendJson(res, 200, await link.order(session_id, order));
        return;
      }

      if (req.method === "GET" && rawUrl === "/api/moments") {
        sendJson(res, 200, listMoments(absProjectDir).slice(0, 60));
        return;
      }

      if (req.method === "GET" && rawUrl.startsWith("/api/moments/")) {
        const file = findMomentPicture(absProjectDir, rawUrl.slice("/api/moments/".length));
        if (!file) throw httpError(404, "There is no such picture.");
        res.writeHead(200, { ...headersFor(file), "Cache-Control": "no-store" });
        fs.createReadStream(file).on("error", () => res.destroy()).pipe(res);
        return;
      }

      if (req.method === "GET" && rawUrl === "/api/telemetry") {
        const liveBundle = buildLiveBundle();
        const projectGenre = fs.existsSync(getStatePath(absProjectDir)) ? loadState(absProjectDir).project?.genre : undefined;
        const liveAnalysis =
          liveBundle.sessions.length > 0 ? analyzePlaytestBundle(liveBundle, { genre: projectGenre }) : null;
        sendJson(res, 200, {
          live_bundle: liveBundle,
          live_analysis: liveAnalysis,
          earlier_bundles: earlierBundles(),
          snapshots: liveSnapshots,
          save_problem: saveProblem,
          kept_after_refusal: keptAfterRefusal,
          refused_games: [...guard.refusedGames],
          archived: loadArchivedPlaytests(),
          max_upload_bytes: MAX_UPLOAD_BYTES,
        });
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/playtests/note") {
        const body = await readBody(req, 64 * 1024);
        const result = locked(() =>
          addPlaytest(absProjectDir, {
            observer: body.observer || "creator",
            testers: body.testers ? Number(body.testers) : 1,
            hypothesis: body.hypothesis || "",
            findings: body.findings || "",
            observations: body.observations,
            diagnoses: body.diagnoses,
            preferences: body.preferences,
            proposed_changes: body.proposed_changes,
            scene: body.scene,
            state_summary: body.state_summary,
            inputs: body.inputs,
            moment_ref: body.moment_ref,
            expected_experience: body.expected_experience,
            contradicts_ai: Boolean(body.contradicts_ai),
            played: describePlayedNow(absProjectDir),
          })
        );
        sendJson(res, 200, {
          record: result.record,
          confirmation_note: `Saved ${result.record.id}. Confirm it right here in Studio (Judge → Pending Your Call) or via terminal: ludic playtest-confirm ${result.record.id}`,
        });
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/playtests/task") {
        const body = await readBody(req, 64 * 1024);
        const hasState = fs.existsSync(getStatePath(absProjectDir));
        const target = body.playtest_id
          ? String(body.playtest_id)
          : {
              findings: body.findings || "",
              observations: body.observations,
              diagnoses: body.diagnoses,
              preferences: body.preferences,
              proposed_changes: body.proposed_changes,
              scene: body.scene,
              state_summary: body.state_summary,
              inputs: body.inputs,
              moment_ref: body.moment_ref,
              expected_experience: body.expected_experience,
            };
        const task = buildPlaytestTask(hasState ? absProjectDir : null, target, {
          maxAttempts: body.max_attempts ? Number(body.max_attempts) : 3,
          isolatedVariable: body.isolated_variable || "",
          extraContext: body.extra_context || "",
        });
        sendJson(res, 200, task);
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/playtests/ingest") {
        if (isReadOnlyAudit()) {
          throw httpError(403, "This project is open in read-only X-Ray mode. Click Adopt into Ludic in Judge before archiving playtest bundles.");
        }
        const body = await readBody(req, MAX_UPLOAD_BYTES);
        const bundle = body.bundle || body;
        const result = locked(() =>
          ingestPlaytestBundle(absProjectDir, bundle, {
            observer: body.observer,
            hypothesis: body.hypothesis,
            contradictsAi: body.contradicts_ai,
          })
        );
        markReadIn(bundle);
        sendJson(res, 200, result);
        return;
      }

      if (req.method === "GET" && rawUrl === "/api/matrix") {
        const matrixPath = path.join(getLudicDir(absProjectDir), "interaction-matrix.json");
        res.setHeader("ETag", fileVersion(matrixPath));
        if (!fs.existsSync(matrixPath)) {
          sendJson(res, 200, {
            mechanics: ["Move", "Jump", "Dash", "Hazard"],
            cells: {},
          });
          return;
        }
        sendJson(res, 200, readMatrix(matrixPath));
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/matrix") {
        const body = checkMatrix(await readBody(req));
        const matrixPath = path.join(getLudicDir(absProjectDir), "interaction-matrix.json");
        locked(() => saveIfCurrent(req, res, matrixPath, body));
        sendJson(res, 200, { saved: true, path: matrixPath });
        return;
      }

      sendJson(res, 404, { error: `Unknown endpoint: ${req.method} ${rawUrl}` });
    } catch (err) {
      sendJson(res, err.status || 400, { error: err.message });
    }
  });

  let activeUrl = null;

  /** Addresses to give people. 0.0.0.0 means "every network", which is not an address anyone can open. */
  function openUrls(boundPort) {
    if (!["0.0.0.0", "::"].includes(listenHost)) return [guard.openUrl(activeUrl)];
    const addresses = Object.values(os.networkInterfaces()).flat().filter((a) => a.family === "IPv4").map((a) => a.address);
    return addresses.map((a) => guard.openUrl(`http://${a}:${boundPort}`));
  }

  return {
    server,
    remote: guard.remote,
    get url() {
      return activeUrl;
    },
    async start() {
      loadLiveSessions();
      const boundPort = await listen(server, port, listenHost);
      guard.ports.studio = boundPort;
      const usual = FIRST_GAME_PORT + (parseInt(projectId.slice(0, 8), 16) % GAME_PORTS);
      try {
        guard.ports.game = await listen(gameServer, gamePort ?? usual, listenHost).catch((err) => {
          if (gamePort !== undefined || !["EADDRINUSE", "EACCES"].includes(err.code)) throw err;
          return listen(gameServer, 0, listenHost);
        });
      } catch (err) {
        await close(server);
        throw err;
      }
      const name = listenHost.includes(":") ? `[${listenHost}]` : listenHost;
      activeUrl = `http://${name}:${boundPort}`;
      return { port: boundPort, host, url: activeUrl, gameUrl: `http://${name}:${guard.ports.game}/game/`, openUrls: openUrls(boundPort) };
    },
    /** For Ludic itself, when it plays a game in a browser of its own. */
    games: link.games,
    order: link.order,
    liveBundle: buildLiveBundle,
    earlierBundles,
    async stop() {
      cleanupLiveXrayTemp();
      link.close();
      store?.flush();
      await Promise.all([close(server), close(gameServer)]);
    },
  };
}
