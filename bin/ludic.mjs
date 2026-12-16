#!/usr/bin/env node
/**
 * Ludic CLI — Deterministic state, scorecard, audit, handbook verification, and installer tooling.
 * Usage: ludic <command> [options]
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  initProject,
  adoptProject,
  loadState,
  updateCriterion,
  advanceStage,
  revisitStage,
  addExperiment,
  addDecision,
  addPlaytest,
  addBacklogItem,
  updateHandoff,
  checkDrift,
  getLudicVersion,
} from "../src/state.mjs";
import { renderStatusView, renderAllViews } from "../src/render.mjs";
import { evaluateScorecard } from "../src/scorecard.mjs";
import { validateAuditReport, diffAudits } from "../src/audit.mjs";
import { verifyHandbookRepo } from "../src/handbook.mjs";
import { installLudic, uninstallLudic } from "../src/install.mjs";
import { measureContextCosts } from "../src/context-cost.mjs";
import { checkScopeCreep, probeGameProject } from "../src/probe.mjs";
import { scaffoldToy } from "../src/scaffold.mjs";
import {
  diffVariants,
  initTuningConfig,
  loadTuningConfig,
  promoteVariant,
  validateTuningConfig,
} from "../src/tuning.mjs";
import { compareSimBaseline, runSimulation } from "../src/sim.mjs";
import { analyzePlaytestBundle, ingestPlaytestBundle } from "../src/telemetry.mjs";
import { createStudioServer } from "../src/studio.mjs";
import { startMcpStdioServer } from "../src/mcp.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i += 1;
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function printHelp() {
  console.log(`Ludic v${getLudicVersion()} (https://ludic.design)

Usage: ludic <command> [options]

Project Lifecycle & State:
  init [--dir .] [--name "..."] [--genre ...] [--scale lightweight|standard|full]
  adopt [--dir .] [--stage 1..9] [--name "..."] [--genre ...]
  status [--dir .] [--json]
  render [--dir .]
  check [--dir .]
  criterion --stage N --id ID --status STATUS [--evidence-type TYPE] [--observer NAME] [--summary TEXT] [--dir .]
  advance [--dir .] [--reason TEXT] [--override --rationale TEXT --authorized-by NAME]
  revisit --stage N --reason TEXT [--dir .]
  experiment --hypothesis TEXT [--assumption TEXT] [--outcome TEXT] [--decision TEXT] [--dir .]
  decision --title TEXT --decision TEXT [--rationale TEXT] [--dir .]
  playtest --observer NAME --findings TEXT [--testers N] [--contradicts-ai] [--dir .]
  backlog --title TEXT [--category CAT] [--target-stage N] [--rationale TEXT] [--dir .]
  handoff [--risk TEXT] [--hypothesis TEXT] [--next TEXT] [--dir .]

Evaluation & Audits:
  scorecard <scorecard.json> [--json]
  audit-validate <audit.json>
  audit-diff <baseline.json> <current.json> [--json]
  probe [--dir .] [--json]
  scope-check [--dir .] [--json]

Workbench (Runtime, Lab, Sim, Telemetry & Studio):
  scaffold [--template web-canvas|godot|unity] [--name "..."] [--dir .] [--force]
  tuning-init [--genre action|general|puzzle|strategy] [--name "..."] [--dir .] [--force]
  tuning-validate [<ludic.tuning.json>] [--dir .]
  tuning-diff --a <variantA> --b <variantB> [<ludic.tuning.json>] [--dir .]
  tuning-promote --variant <name> [--rationale TEXT] [--experiment ID] [--dir .]
  sim <sim-module.mjs> [--runs 50] [--max-steps 500] [--seed 42] [--baseline <file.json>] [--out <file.json>] [--json]
  playtest-analyze <bundle.json> [--json]
  playtest-ingest <bundle.json> [--observer NAME] [--hypothesis TEXT] [--contradicts-ai] [--dir .]
  studio [--dir .] [--port 4173] [--host 127.0.0.1]
  mcp [--dir .]

Repository & Installation:
  verify-handbook [--json]
  measure-context [--json]
  install [--target antigravity|claude|codex|cursor|copilot|all] [--scope project|user] [--dir .]
  upgrade [--target ...] [--scope ...] [--dir .]
  uninstall [--target ...] [--scope ...] [--dir .]
  --version | --help
`);
}

function readJsonFile(filePath) {
  const abs = path.resolve(filePath);
  if (!fs.existsSync(abs)) {
    throw new Error(`File not found: ${abs}`);
  }
  return JSON.parse(fs.readFileSync(abs, "utf8"));
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const cmd = positional[0];

  if (flags.version || cmd === "version") {
    console.log(getLudicVersion());
    return;
  }
  if (!cmd || flags.help || cmd === "help") {
    printHelp();
    return;
  }

  const dir = flags.dir || process.cwd();

  switch (cmd) {
    case "init": {
      const { report } = initProject(dir, {
        name: flags.name,
        genre: flags.genre,
        platform: flags.platform,
        engine: flags.engine,
        scale: flags.scale || "standard",
      });
      console.log(JSON.stringify(report, null, 2));
      break;
    }
    case "adopt": {
      const { report } = adoptProject(dir, {
        stage: Number(flags.stage || 1),
        name: flags.name,
        genre: flags.genre,
        platform: flags.platform,
        engine: flags.engine,
        scale: flags.scale || "standard",
        reason: flags.reason,
      });
      console.log(JSON.stringify(report, null, 2));
      break;
    }
    case "status": {
      const state = loadState(dir);
      if (flags.json) {
        console.log(JSON.stringify(state, null, 2));
      } else {
        process.stdout.write(renderStatusView(state));
      }
      break;
    }
    case "render": {
      const state = loadState(dir);
      const written = renderAllViews(dir, state);
      console.log(`Rendered ${written.length} files:\n${written.map((p) => `- ${p}`).join("\n")}`);
      break;
    }
    case "check":
    case "validate": {
      const result = checkDrift(dir);
      console.log(JSON.stringify(result, null, 2));
      if (!result.initialized || !result.clean) process.exitCode = 1;
      break;
    }
    case "criterion": {
      const { criterion } = updateCriterion(dir, flags.stage, flags.id, {
        status: flags.status,
        evidence_type: flags["evidence-type"],
        observer: flags.observer,
        date: flags.date,
        summary: flags.summary,
        ref: flags.ref,
      });
      console.log(JSON.stringify(criterion, null, 2));
      break;
    }
    case "advance": {
      const state = advanceStage(dir, {
        reason: flags.reason,
        override: Boolean(flags.override),
        rationale: flags.rationale,
        authorizedBy: flags["authorized-by"] || "user",
      });
      console.log(`Advanced to Stage ${state.lifecycle.current_stage}.`);
      break;
    }
    case "revisit": {
      const state = revisitStage(dir, flags.stage, flags.reason);
      console.log(`Revisited Stage ${state.lifecycle.current_stage}.`);
      break;
    }
    case "experiment": {
      const { record } = addExperiment(dir, {
        hypothesis: flags.hypothesis,
        assumption: flags.assumption,
        outcome: flags.outcome,
        decision: flags.decision,
        learning: flags.learning,
      });
      console.log(JSON.stringify(record, null, 2));
      break;
    }
    case "decision": {
      const { record } = addDecision(dir, {
        title: flags.title,
        decision: flags.decision,
        rationale: flags.rationale,
        status: flags.status,
      });
      console.log(JSON.stringify(record, null, 2));
      break;
    }
    case "playtest": {
      const { record } = addPlaytest(dir, {
        observer: flags.observer,
        testers: flags.testers ? Number(flags.testers) : 1,
        hypothesis: flags.hypothesis,
        findings: flags.findings,
        contradicts_ai: Boolean(flags["contradicts-ai"]),
      });
      console.log(JSON.stringify(record, null, 2));
      break;
    }
    case "backlog": {
      const { record } = addBacklogItem(dir, {
        title: flags.title,
        category: flags.category,
        target_stage: flags["target-stage"] ? Number(flags["target-stage"]) : 8,
        rationale: flags.rationale,
      });
      console.log(JSON.stringify(record, null, 2));
      break;
    }
    case "handoff": {
      const updates = {};
      if (flags.objective) updates.objective = flags.objective;
      if (flags.risk) updates.riskiest_assumption = flags.risk;
      if (flags.hypothesis) updates.current_hypothesis = flags.hypothesis;
      if (flags.next) updates.recommended_next_action = flags.next;
      const state = updateHandoff(dir, updates);
      console.log(JSON.stringify(state.handoff, null, 2));
      break;
    }
    case "scorecard": {
      const input = readJsonFile(positional[1]);
      const result = evaluateScorecard(input);
      console.log(JSON.stringify(result, null, 2));
      break;
    }
    case "audit-validate": {
      const report = readJsonFile(positional[1]);
      const result = validateAuditReport(report);
      console.log(JSON.stringify(result, null, 2));
      if (!result.valid) process.exitCode = 1;
      break;
    }
    case "audit-diff": {
      const baseline = readJsonFile(positional[1]);
      const current = readJsonFile(positional[2]);
      const diff = diffAudits(baseline, current);
      console.log(JSON.stringify(diff, null, 2));
      break;
    }
    case "verify-handbook": {
      const res = verifyHandbookRepo(REPO_ROOT);
      console.log(JSON.stringify(res, null, 2));
      if (!res.valid) process.exitCode = 1;
      break;
    }
    case "measure-context": {
      const res = measureContextCosts(REPO_ROOT);
      if (flags.json) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(`Methodology: ${res.methodology}\n`);
        for (const w of res.workflows) {
          console.log(
            `- ${w.label}\n  files=${w.stats.file_count} bytes=${w.stats.bytes} words=${w.stats.words} lines=${w.stats.lines} est_tokens(chars/4)=${w.stats.est_tokens_chars4} est_tokens(words*1.3)=${w.stats.est_tokens_words13}`
          );
          if (w.stats.missing.length) console.log(`  missing: ${w.stats.missing.join(", ")}`);
        }
      }
      break;
    }
    case "install":
    case "upgrade": {
      const res = installLudic({
        target: flags.target || "antigravity",
        scope: flags.scope || "project",
        projectDir: dir,
      });
      console.log(JSON.stringify(res, null, 2));
      break;
    }
    case "uninstall": {
      const res = uninstallLudic({
        target: flags.target || "antigravity",
        scope: flags.scope || "project",
        projectDir: dir,
      });
      console.log(JSON.stringify(res, null, 2));
      break;
    }
    case "probe": {
      const res = probeGameProject(dir);
      console.log(JSON.stringify(res, null, 2));
      break;
    }
    case "scope-check": {
      const res = checkScopeCreep(dir);
      console.log(JSON.stringify(res, null, 2));
      break;
    }
    case "scaffold": {
      const res = scaffoldToy(dir, {
        template: flags.template || "web-canvas",
        name: flags.name || "Ludic Toy",
        force: Boolean(flags.force),
      });
      console.log(JSON.stringify(res, null, 2));
      break;
    }
    case "tuning-init": {
      const res = initTuningConfig(dir, {
        genre: flags.genre || "action",
        game: flags.name,
        overwrite: Boolean(flags.force),
      });
      console.log(JSON.stringify(res, null, 2));
      break;
    }
    case "tuning-validate": {
      const target = positional[1] || dir;
      const { path: filePath, config } = loadTuningConfig(target);
      const res = validateTuningConfig(config);
      console.log(JSON.stringify({ path: filePath, ...res }, null, 2));
      if (!res.valid) process.exitCode = 1;
      break;
    }
    case "tuning-diff": {
      const target = positional[1] || dir;
      const { config } = loadTuningConfig(target);
      const diff = diffVariants(config, flags.a || "default", flags.b || "A");
      console.log(JSON.stringify(diff, null, 2));
      break;
    }
    case "tuning-promote": {
      const res = promoteVariant(positional[1] || dir, flags.variant, {
        rationale: flags.rationale,
        experimentId: flags.experiment,
      });
      console.log(JSON.stringify(res, null, 2));
      break;
    }
    case "sim": {
      const simRes = await runSimulation({
        modulePath: positional[1],
        runsPerPersona: flags.runs ? Number(flags.runs) : 50,
        maxSteps: flags["max-steps"] ? Number(flags["max-steps"]) : 500,
        seed: flags.seed ? Number(flags.seed) : 42,
      });
      let regression = null;
      if (flags.baseline) {
        const baseline = readJsonFile(flags.baseline);
        regression = compareSimBaseline(baseline, simRes);
      }
      const payload = regression ? { ...simRes, regression } : simRes;
      if (flags.out) {
        fs.writeFileSync(path.resolve(flags.out), JSON.stringify(payload, null, 2) + "\n", "utf8");
      }
      console.log(JSON.stringify(payload, null, 2));
      if (!simRes.passed || (regression && !regression.passed)) {
        process.exitCode = 1;
      }
      break;
    }
    case "playtest-analyze": {
      const bundle = readJsonFile(positional[1]);
      const analysis = analyzePlaytestBundle(bundle);
      console.log(JSON.stringify(analysis, null, 2));
      break;
    }
    case "playtest-ingest": {
      const res = ingestPlaytestBundle(dir, positional[1], {
        observer: flags.observer,
        hypothesis: flags.hypothesis,
        contradictsAi: Boolean(flags["contradicts-ai"]),
      });
      console.log(JSON.stringify(res, null, 2));
      break;
    }
    case "studio": {
      const srv = createStudioServer({
        projectDir: dir,
        port: flags.port !== undefined ? Number(flags.port) : 4173,
        host: flags.host || "127.0.0.1",
      });
      const started = await srv.start();
      console.log(`Ludic Studio running at ${started.url} (project: ${path.resolve(dir)})`);
      console.log("Press Ctrl+C to stop.");
      process.on("SIGINT", async () => {
        await srv.stop();
        process.exit(0);
      });
      break;
    }
    case "mcp": {
      startMcpStdioServer({ projectDir: dir });
      break;
    }
    default:
      console.error(`Unknown command "${cmd}". Run "ludic --help" for usage.`);
      process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exitCode = 1;
});
