/**
 * Ludic Studio — Zero-dependency local HTTP bridge & visual workbench server.
 * Default binds strictly to 127.0.0.1 with path-traversal protection on static routes.
 */

import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { checkDrift, getLudicDir, getStatePath, loadState } from "./state.mjs";
import { probeGameProject } from "./probe.mjs";
import {
  diffVariants,
  initTuningConfig,
  loadTuningConfig,
  promoteVariant,
  resolveTuningPath,
  validateTuningConfig,
} from "./tuning.mjs";
import { analyzePlaytestBundle, ingestPlaytestBundle } from "./telemetry.mjs";
import { evaluateScorecard } from "./scorecard.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".md": "text/markdown; charset=utf-8",
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data, null, 2);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function readBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("Request body too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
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

function safeServeFromRoot(res, rootDir, rawRelPath, defaultFile = null) {
  const absRoot = path.resolve(rootDir);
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
  const ext = path.extname(resolved).toLowerCase();
  res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
  fs.createReadStream(resolved).pipe(res);
}

export function createStudioServer({ projectDir = ".", port = 4173, host = "127.0.0.1" } = {}) {
  const absProjectDir = path.resolve(projectDir);
  const liveSessions = new Map();
  const liveSnapshots = [];

  function buildLiveBundle() {
    return {
      schema_version: "1.0.0",
      source: "human",
      game: path.basename(absProjectDir) || "Ludic Project",
      sessions: [...liveSessions.values()],
    };
  }

  function loadArchivedPlaytests() {
    const dir = path.join(getLudicDir(absProjectDir), "playtests");
    if (!fs.existsSync(dir)) return [];
    const out = [];
    for (const name of fs.readdirSync(dir).sort().reverse()) {
      if (!name.endsWith(".json")) continue;
      try {
        const data = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));
        out.push({ file: name, analysis: data.analysis || null });
      } catch {
        // ignore malformed archive
      }
    }
    return out;
  }

  const server = http.createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (origin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    }
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const rawUrl = (req.url || "/").split("?")[0];

    try {
      // Static routes
      if (req.method === "GET" && (rawUrl === "/" || rawUrl === "/index.html")) {
        safeServeFromRoot(res, path.join(REPO_ROOT, "studio"), "index.html");
        return;
      }
      if (req.method === "GET" && rawUrl.startsWith("/runtime/")) {
        safeServeFromRoot(res, path.join(REPO_ROOT, "runtime", "web"), rawUrl.slice("/runtime/".length));
        return;
      }
      if (req.method === "GET" && rawUrl.startsWith("/game/")) {
        safeServeFromRoot(res, absProjectDir, rawUrl.slice("/game/".length), "index.html");
        return;
      }

      // API routes
      if (req.method === "GET" && rawUrl === "/api/state") {
        const initialized = fs.existsSync(getStatePath(absProjectDir));
        const state = initialized ? loadState(absProjectDir) : null;
        const drift = initialized ? checkDrift(absProjectDir) : { initialized: false, clean: false, issues: [] };
        const latestScorecard =
          state?.scorecards?.length ? state.scorecards[state.scorecards.length - 1] : null;
        let scorecardEval = null;
        if (latestScorecard && latestScorecard.dimensions) {
          try {
            scorecardEval = evaluateScorecard(latestScorecard);
          } catch {
            scorecardEval = latestScorecard;
          }
        } else if (latestScorecard) {
          scorecardEval = latestScorecard;
        }
        sendJson(res, 200, {
          project_dir: absProjectDir,
          initialized,
          state,
          drift,
          scorecard: scorecardEval,
          has_web_entry: fs.existsSync(path.join(absProjectDir, "index.html")),
        });
        return;
      }

      if (req.method === "GET" && rawUrl === "/api/probe") {
        sendJson(res, 200, probeGameProject(absProjectDir));
        return;
      }

      if (req.method === "GET" && rawUrl === "/api/tuning") {
        const tuningPath = resolveTuningPath(absProjectDir);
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
          const resInit = initTuningConfig(absProjectDir, { genre: body.genre || "action" });
          sendJson(res, 200, resInit);
          return;
        }
        const check = validateTuningConfig(body);
        if (!check.valid) {
          sendJson(res, 400, { error: "Invalid tuning config", details: check.errors });
          return;
        }
        const tuningPath = resolveTuningPath(absProjectDir);
        fs.mkdirSync(path.dirname(tuningPath), { recursive: true });
        fs.writeFileSync(tuningPath, JSON.stringify(body, null, 2) + "\n", "utf8");
        sendJson(res, 200, { saved: true, path: tuningPath, config: body });
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/tuning/promote") {
        const body = await readBody(req);
        const result = promoteVariant(absProjectDir, body.variant, {
          rationale: body.rationale,
          experimentId: body.experimentId,
        });
        sendJson(res, 200, result);
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/telemetry") {
        const body = await readBody(req);
        const sessionId = body.session_id || "SES-LIVE";
        if (!liveSessions.has(sessionId)) {
          liveSessions.set(sessionId, {
            session_id: sessionId,
            tester: body.tester || "live-player",
            events: [],
          });
        }
        const session = liveSessions.get(sessionId);
        if (body.event) {
          session.events.push(body.event);
        }
        if (Array.isArray(body.events)) {
          session.events.push(...body.events);
        }
        if (body.snapshot) {
          liveSnapshots.push(body.snapshot);
          if (liveSnapshots.length > 30) liveSnapshots.shift();
        }
        sendJson(res, 200, {
          ok: true,
          session_count: liveSessions.size,
          buffered_events: [...liveSessions.values()].reduce((s, x) => s + x.events.length, 0),
        });
        return;
      }

      if (req.method === "GET" && rawUrl === "/api/telemetry") {
        const liveBundle = buildLiveBundle();
        const liveAnalysis =
          liveBundle.sessions.length > 0 ? analyzePlaytestBundle(liveBundle) : null;
        sendJson(res, 200, {
          live_bundle: liveBundle,
          live_analysis: liveAnalysis,
          snapshots: liveSnapshots,
          archived: loadArchivedPlaytests(),
        });
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/playtests/ingest") {
        const body = await readBody(req);
        const bundle = body.bundle || body;
        const result = ingestPlaytestBundle(absProjectDir, bundle, {
          observer: body.observer,
          hypothesis: body.hypothesis,
          contradictsAi: body.contradicts_ai,
        });
        sendJson(res, 200, result);
        return;
      }

      if (req.method === "GET" && rawUrl === "/api/matrix") {
        const matrixPath = path.join(getLudicDir(absProjectDir), "interaction-matrix.json");
        if (!fs.existsSync(matrixPath)) {
          sendJson(res, 200, {
            mechanics: ["Move", "Jump", "Dash", "Hazard"],
            cells: {},
          });
          return;
        }
        sendJson(res, 200, JSON.parse(fs.readFileSync(matrixPath, "utf8")));
        return;
      }

      if (req.method === "POST" && rawUrl === "/api/matrix") {
        const body = await readBody(req);
        const matrixPath = path.join(getLudicDir(absProjectDir), "interaction-matrix.json");
        fs.mkdirSync(path.dirname(matrixPath), { recursive: true });
        fs.writeFileSync(matrixPath, JSON.stringify(body, null, 2) + "\n", "utf8");
        sendJson(res, 200, { saved: true, path: matrixPath });
        return;
      }

      sendJson(res, 404, { error: `Unknown endpoint: ${req.method} ${rawUrl}` });
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
  });

  let activeUrl = null;

  return {
    server,
    get url() {
      return activeUrl;
    },
    start() {
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => {
          server.removeListener("error", reject);
          const addr = server.address();
          const boundPort = typeof addr === "object" && addr ? addr.port : port;
          activeUrl = `http://${host}:${boundPort}`;
          resolve({ port: boundPort, host, url: activeUrl });
        });
      });
    },
    stop() {
      return new Promise((resolve) => {
        if (!server.listening) {
          resolve();
          return;
        }
        server.close(() => resolve());
        if (typeof server.closeAllConnections === "function") {
          server.closeAllConnections();
        }
      });
    },
  };
}
