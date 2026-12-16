/**
 * Ludic Zero-Dependency MCP Server (Model Context Protocol over JSON-RPC 2.0 stdio).
 * Exposes structured tools for lifecycle state, probes, scope checks, scorecards,
 * playtest telemetry, bot simulation, tuning diffs, scaffolds, and handbook lookup.
 */

import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { getLudicVersion, loadState, checkDrift } from "./state.mjs";
import { checkScopeCreep, probeGameProject } from "./probe.mjs";
import { evaluateScorecard } from "./scorecard.mjs";
import { analyzePlaytestBundle, ingestPlaytestBundle } from "./telemetry.mjs";
import { runSimulation } from "./sim.mjs";
import { diffVariants, loadTuningConfig } from "./tuning.mjs";
import { scaffoldToy } from "./scaffold.mjs";
import { parseFrontmatter } from "./handbook.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

export const MCP_TOOLS = [
  {
    name: "ludic_status",
    description: "Read Ludic lifecycle stage, criteria progress, drift check, and next recommended action.",
    inputSchema: {
      type: "object",
      properties: { dir: { type: "string", description: "Project directory path" } },
    },
  },
  {
    name: "ludic_probe",
    description: "Run read-only engine detection and static game-feel/playability probes on a game directory.",
    inputSchema: {
      type: "object",
      properties: { dir: { type: "string", description: "Target game directory path" } },
      required: ["dir"],
    },
  },
  {
    name: "ludic_scope_check",
    description: "Check an early-stage (Stages 1-4) Ludic project for premature production scope creep.",
    inputSchema: {
      type: "object",
      properties: { dir: { type: "string", description: "Project directory path" } },
      required: ["dir"],
    },
  },
  {
    name: "ludic_evaluate_scorecard",
    description: "Deterministically evaluate a 10-dimension Ludic Scorecard JSON payload.",
    inputSchema: {
      type: "object",
      properties: { scorecard: { type: "object", description: "Ludic scorecard payload" } },
      required: ["scorecard"],
    },
  },
  {
    name: "ludic_analyze_playtest",
    description: "Analyze behavioral telemetry from a playtest bundle JSON object or file path.",
    inputSchema: {
      type: "object",
      properties: {
        bundle_path: { type: "string" },
        bundle: { type: "object" },
      },
    },
  },
  {
    name: "ludic_ingest_playtest",
    description: "Ingest and archive a playtest bundle (human bundles update STATE.json & PLAYTESTS.md; bot bundles remain archived only).",
    inputSchema: {
      type: "object",
      properties: {
        dir: { type: "string" },
        bundle_path: { type: "string" },
        observer: { type: "string" },
        hypothesis: { type: "string" },
      },
      required: ["dir", "bundle_path"],
    },
  },
  {
    name: "ludic_run_sim",
    description: "Run headless seeded bot personas (random, greedy, cautious, aggressive, noop) against a createGame(seed, config) module.",
    inputSchema: {
      type: "object",
      properties: {
        module_path: { type: "string" },
        runs_per_persona: { type: "number" },
        max_steps: { type: "number" },
        seed: { type: "number" },
        personas: { type: "array", items: { type: "string" } },
      },
      required: ["module_path"],
    },
  },
  {
    name: "ludic_tuning_diff",
    description: "Compare parameter differences between two variants (or default) in a ludic.tuning.json file.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string" },
        variant_a: { type: "string" },
        variant_b: { type: "string" },
      },
      required: ["path"],
    },
  },
  {
    name: "ludic_scaffold_toy",
    description: "Create a Stage 4 greybox interactive toy starter (web-canvas, godot, or unity).",
    inputSchema: {
      type: "object",
      properties: {
        dir: { type: "string" },
        template: { type: "string", enum: ["web-canvas", "godot", "unity"] },
        name: { type: "string" },
        force: { type: "boolean" },
      },
      required: ["dir"],
    },
  },
  {
    name: "ludic_handbook_lookup",
    description: "Look up Ludic Handbook entries on demand by ID (e.g. LUDIC-P08), stage number, or keyword query.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        query: { type: "string" },
        stage: { type: "number" },
      },
    },
  },
];

function indexHandbookEntries(repoRoot = REPO_ROOT) {
  const handbookDir = path.join(repoRoot, "handbook");
  const entries = [];
  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".md")) {
        const content = fs.readFileSync(full, "utf8");
        const meta = parseFrontmatter(content) || {};
        entries.push({
          id: meta.id || path.basename(entry.name, ".md"),
          title: meta.title || entry.name,
          category: meta.category || "reference",
          stages: meta.stages || "",
          summary: meta.summary || "",
          rel: path.relative(repoRoot, full),
          full,
          content,
        });
      }
    }
  }
  walk(handbookDir);
  return entries;
}

async function executeTool(name, args = {}, context = {}) {
  const repoRoot = context.repoRoot || REPO_ROOT;
  const defaultDir = context.projectDir || process.cwd();

  switch (name) {
    case "ludic_status": {
      const dir = args.dir || defaultDir;
      const state = loadState(dir);
      const drift = checkDrift(dir);
      return { state, drift };
    }
    case "ludic_probe": {
      return probeGameProject(args.dir || defaultDir);
    }
    case "ludic_scope_check": {
      return checkScopeCreep(args.dir || defaultDir);
    }
    case "ludic_evaluate_scorecard": {
      return evaluateScorecard(args.scorecard);
    }
    case "ludic_analyze_playtest": {
      let bundle = args.bundle;
      if (!bundle && args.bundle_path) {
        bundle = JSON.parse(fs.readFileSync(path.resolve(args.bundle_path), "utf8"));
      }
      return analyzePlaytestBundle(bundle);
    }
    case "ludic_ingest_playtest": {
      return ingestPlaytestBundle(args.dir || defaultDir, args.bundle_path, {
        observer: args.observer,
        hypothesis: args.hypothesis,
      });
    }
    case "ludic_run_sim": {
      return runSimulation({
        modulePath: args.module_path,
        runsPerPersona: args.runs_per_persona ?? 50,
        maxSteps: args.max_steps ?? 500,
        seed: args.seed ?? 42,
        personas: args.personas,
      });
    }
    case "ludic_tuning_diff": {
      const { config } = loadTuningConfig(args.path || defaultDir);
      return diffVariants(config, args.variant_a || "default", args.variant_b || "A");
    }
    case "ludic_scaffold_toy": {
      return scaffoldToy(args.dir || defaultDir, {
        template: args.template || "web-canvas",
        name: args.name || "Ludic Toy",
        force: Boolean(args.force),
      });
    }
    case "ludic_handbook_lookup": {
      const entries = indexHandbookEntries(repoRoot);
      if (args.id) {
        const needle = String(args.id).toUpperCase();
        const found = entries.find((e) => e.id.toUpperCase() === needle);
        if (!found) throw new Error(`Handbook entry "${args.id}" not found.`);
        return { id: found.id, title: found.title, path: found.rel, content: found.content };
      }
      let filtered = entries;
      if (typeof args.stage === "number") {
        filtered = filtered.filter((e) => String(e.stages).includes(String(args.stage)));
      }
      if (args.query) {
        const q = String(args.query).toLowerCase();
        filtered = filtered.filter(
          (e) =>
            e.title.toLowerCase().includes(q) ||
            e.summary.toLowerCase().includes(q) ||
            e.content.toLowerCase().includes(q)
        );
      }
      return {
        matches: filtered.slice(0, 10).map((e) => ({
          id: e.id,
          title: e.title,
          category: e.category,
          path: e.rel,
          summary: e.summary,
        })),
      };
    }
    default:
      throw new Error(`Unknown MCP tool: ${name}`);
  }
}

export async function handleMcpRequest(msg, context = {}) {
  const repoRoot = context.repoRoot || REPO_ROOT;
  if (!msg || typeof msg !== "object") {
    return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid JSON-RPC request" } };
  }

  // Notifications without an id do not expect a response
  if (msg.method && msg.method.startsWith("notifications/")) {
    return null;
  }

  const id = msg.id ?? null;

  try {
    switch (msg.method) {
      case "initialize": {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: msg.params?.protocolVersion || "2024-11-05",
            capabilities: {
              tools: {},
              resources: {},
            },
            serverInfo: {
              name: "ludic-workbench",
              version: getLudicVersion(),
            },
          },
        };
      }
      case "ping": {
        return { jsonrpc: "2.0", id, result: {} };
      }
      case "tools/list": {
        return { jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } };
      }
      case "tools/call": {
        const toolName = msg.params?.name;
        const toolArgs = msg.params?.arguments || {};
        try {
          const out = await executeTool(toolName, toolArgs, context);
          return {
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: JSON.stringify(out, null, 2) }],
              structuredContent: out,
            },
          };
        } catch (toolErr) {
          return {
            jsonrpc: "2.0",
            id,
            result: {
              isError: true,
              content: [{ type: "text", text: `Error: ${toolErr.message}` }],
            },
          };
        }
      }
      case "resources/list": {
        const entries = indexHandbookEntries(repoRoot);
        const resources = [
          {
            uri: "ludic://handbook/index",
            name: "Ludic Handbook Index",
            mimeType: "text/markdown",
          },
          ...entries.map((e) => ({
            uri: `ludic://handbook/${e.id}`,
            name: `${e.id}: ${e.title}`,
            description: e.summary,
            mimeType: "text/markdown",
          })),
        ];
        return { jsonrpc: "2.0", id, result: { resources } };
      }
      case "resources/read": {
        const uri = msg.params?.uri || "";
        const entries = indexHandbookEntries(repoRoot);
        if (uri === "ludic://handbook/index") {
          const idx = entries.find((e) => e.id === "LUDIC-H00") || entries[0];
          return {
            jsonrpc: "2.0",
            id,
            result: {
              contents: [{ uri, mimeType: "text/markdown", text: idx ? idx.content : "" }],
            },
          };
        }
        const m = uri.match(/^ludic:\/\/handbook\/(.+)$/);
        if (m) {
          const entry = entries.find((e) => e.id.toUpperCase() === m[1].toUpperCase());
          if (!entry) {
            return { jsonrpc: "2.0", id, error: { code: -32002, message: `Resource not found: ${uri}` } };
          }
          return {
            jsonrpc: "2.0",
            id,
            result: {
              contents: [{ uri, mimeType: "text/markdown", text: entry.content }],
            },
          };
        }
        return { jsonrpc: "2.0", id, error: { code: -32002, message: `Unknown resource URI: ${uri}` } };
      }
      default:
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32601, message: `Method not found: ${msg.method}` },
        };
    }
  } catch (err) {
    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32603, message: err.message },
    };
  }
}

export function startMcpStdioServer(context = {}) {
  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      process.stdout.write(
        JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }) + "\n"
      );
      return;
    }
    const response = await handleMcpRequest(parsed, context);
    if (response) {
      process.stdout.write(JSON.stringify(response) + "\n");
    }
  });

  return rl;
}
