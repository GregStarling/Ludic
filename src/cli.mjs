/**
 * Ludic CLI — Deterministic state, scorecard, audit, handbook verification, and installer tooling.
 * Usage: ludic <command> [options]
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describePlayedNow, findOlderEvidence, renderOlderEvidence, writeStamp } from "./build-info.mjs";
import { listCheckpoints, restoreCheckpoint, saveCheckpoint } from "./checkpoint.mjs";
import {
  initProject,
  adoptProject,
  loadState,
  saveState,
  getStatePath,
  askAboutCriterion,
  updateCriterion,
  advanceStage,
  revisitStage,
  addExperiment,
  recordExperimentAttempt,
  concludeExperiment,
  addDecision,
  addPlaytest,
  confirmPlaytest,
  updateHandoff,
  checkDrift,
  getLudicVersion,
  upgradeProject,
} from "./state.mjs";
import { withProjectLock } from "./store.mjs";
import { runCheck } from "./evidence.mjs";
import { buildGame } from "./build.mjs";
import { checkPerformance } from "./perf.mjs";
import { checkRelease } from "./release-check.mjs";
import { askPerson } from "./person.mjs";
import { checkPrivacyAnswers, declarePrivacy, privacyQuestion } from "./privacy.mjs";
import { addBacklogItem, dueBacklog, titleOf, updateBacklogItem } from "./backlog.mjs";
import { RECORD_FIELDS, approveAsset, checkAssets, recordAsset, scanAssets, writeCredits } from "./assets.mjs";
import { addContentItem, freezeContent, updateContentItem } from "./content.mjs";
import { renderStatusView, renderAllViews } from "./render.mjs";
import { scoreProject } from "./score-project.mjs";
import {
  askAboutAnswer,
  askAboutBar,
  askAboutOverride,
  askAboutResult,
  askAboutTests,
  barLines,
  changedLine,
  correctAnswer,
  describeBar,
  explainNumbers,
  mentionUncounted,
  overrideBar,
  readBar,
  recordPlayer,
  recordResult,
  forgetPlayer,
  renderBar,
  renderNext,
  startTests,
  writeBar,
} from "./bar.mjs";
import { validateAuditReport, diffAudits } from "./audit.mjs";
import { verifyHandbookRepo } from "./handbook.mjs";
import { checkInstallOptions, findInstalledTargets, installLudic, uninstallLudic } from "./install.mjs";
import { measureContextCosts } from "./context-cost.mjs";
import { checkScopeCreep, listGameFiles, probeGameProject } from "./probe.mjs";
import { scaffoldToy } from "./scaffold.mjs";
import {
  diffVariants,
  initTuningConfig,
  loadTuningConfig,
  promoteVariant,
  validateTuningConfig,
} from "./tuning.mjs";
import { checkBlend, exportModel } from "./blender.mjs";
import { checkModel } from "./models.mjs";
import { runProjectSimulation } from "./project-sim.mjs";
import { compareSimBaseline } from "./sim.mjs";
import { analyzePlaytestBundle, ingestPlaytestBundle } from "./telemetry.mjs";
import { createStudioServer } from "./studio.mjs";
import { playSteps } from "./play-host.mjs";
import { checkFeel, playBotsInGame, replayInGame } from "./play-checks.mjs";
import { startMcpStdioServer } from "./mcp.mjs";
import { diagnoseSymptom, formatDiagnosis } from "./diagnose.mjs";
import { lookupVocabulary, formatVocabulary, composeVocabPrompt, buildVocabularyIndex, formatVocabularyIndex } from "./vocab.mjs";
import { verifyPlayability } from "./playability.mjs";
import { compareImagePairs, compareRuns, compareSequences } from "./compare.mjs";
import { askAboutSpendCap, planGeneration, reserveGeneration, setSpendCap, settleGeneration, spendStatus } from "./spend.mjs";
import { setVerticalSlice, verticalSliceLine, verticalSliceSummary } from "./vertical-slice.mjs";
import { addIntentCommitment, checkIntentConflicts, getProjectIntent, setProjectIntent, updateIntentCommitment } from "./intent.mjs";
import { buildPlaytestTask } from "./playtest-loop.mjs";
import { TASTE_COMMANDS, runTasteCommand } from "./taste-cli.mjs";
import { RULES_COMMANDS, runRulesCommand } from "./rules-cli.mjs";
import { checkRules, hasRules, rulesStatusLine, rulesSummary } from "./rules.mjs";
import { PITCH_QUESTIONS, pitchReadiness } from "./taste.mjs";

const PLAYED_ON = ["browser", "phone", "computer", "console", "vr"];

/** "ludic new" makes browser starters, so it asks where people will play first and says what to do for anything else. */
function checkNewPlatform(platform) {
  const where = String(platform ?? "").trim().toLowerCase();
  if (!PLAYED_ON.includes(where) && where !== "web") {
    throw new Error(`Ask the creator where people will play the game, then pass --platform ${PLAYED_ON.join("|")}. It decides the engine and its tools (LUDIC-M20).`);
  }
  if (where === "browser" || where === "web") return "browser";
  throw new Error([
    `"ludic new" makes browser starters, and the creator chose ${where}.`,
    where === "phone" ? "A browser game also plays on phones with nothing to install; if that is what they want, use --platform browser." : "",
    `For a ${where} game, pick the engine from handbook/methods/proven-tools.md (LUDIC-M20), then run "ludic init --platform ${where} --engine NAME".`,
  ].filter(Boolean).join("\n"));
}
import { addGap, listGaps, describeGap, askAboutSending, sendGap, dropGap, gapsFile } from "./gaps.mjs";
import { STORES, prepareStore } from "./stores.mjs";
import { runLiveXray, runXray } from "./xray.mjs";
import { runPlayableCritic } from "./playable-critic.mjs";
import { checkpointReadyNote, makeCheckpointReady } from "./new-project-git.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const SWITCHES = new Set(["all", "all-files", "allow-remote", "append", "capture", "compare", "contradicts-ai", "explore", "force", "give-up", "help", "index", "json", "live", "mcp", "no-open", "no-save", "override", "progressive", "prompt", "reject", "release", "save", "shared-state", "studio", "version", "window"]);
const REPEATABLE = new Set(["anti-feeling", "diagnosis", "experiential", "game-origin", "input", "keep-consistent", "not-this-game", "observation", "path", "preference", "proposed-change", "regression-check", "rejected", "serve", "technical", "vary"]);

/** One line per MCP config on stderr, so the JSON on stdout stays the same for scripts. */
function reportMcp(results) {
  const shown = new Set();
  for (const { target, mcp, mcp_hint: hint } of results) {
    if (hint) console.error(hint);
    if (!mcp) continue;
    if (mcp.add_yourself) {
      if (!shown.has("user")) {
        shown.add("user");
        console.error(mcp.check.ok ? `MCP: the server answered and offers ${mcp.check.tools} tools.` : `MCP: the server did not answer. ${mcp.check.reason}`);
      }
      console.error(`MCP for ${target}: Ludic does not edit files in your home folder. ${mcp.add_yourself}`);
      continue;
    }
    if (!shown.has(mcp.file)) {
      shown.add(mcp.file);
      if (mcp.status === "left_alone") console.error(`MCP: ${mcp.reason}`);
      else if (mcp.check.ok) console.error(`MCP: ${mcp.status} ${mcp.file}. The server answered and offers ${mcp.check.tools} tools.`);
      else console.error(`MCP: ${mcp.status} ${mcp.file}, but the server did not answer. ${mcp.check.reason}`);
    }
    console.error(`  ${target}: ${mcp.next_step}${mcp.unconfirmed ? ` ${mcp.unconfirmed}` : ""}`);
  }
}

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--") {
      return { positional, flags, rest: argv.slice(i + 1) };
    }
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (SWITCHES.has(key)) {
        flags[key] = next !== "false";
        if (next === "true" || next === "false") i += 1;
        continue;
      }
      if (!next || next.startsWith("--")) {
        throw new Error(`--${key} needs a value.`);
      }
      if (REPEATABLE.has(key)) {
        (flags[key] ??= []).push(next);
        i += 1;
        continue;
      }
      if (key in flags) throw new Error(`--${key} was given twice. ${key === "set" ? "Put all values in one, for example --set a=1,b=2." : "Give it once."}`);
      flags[key] = next;
      i += 1;
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags, rest: [] };
}

function readValues(text) {
  const set = {};
  for (const pair of text ? text.split(",") : []) {
    const [key, value] = pair.split("=");
    if (!value || !Number.isFinite(Number(value))) throw new Error(`--set needs name=number, for example --set jumpVelocity=400,gravity=1200. "${pair}" is not that.`);
    set[key.trim()] = Number(value);
  }
  return set;
}

const playOptions = (flags) => ({
  page: flags.page,
  variant: flags.variant,
  values: flags.set ? readValues(flags.set) : undefined,
  window: Boolean(flags.window),
  serve: flags.serve,
});

/** Prints a result and ends with an error code when it did not pass. */
function finish(result, out) {
  const text = JSON.stringify(result, null, 2);
  if (out) fs.writeFileSync(path.resolve(out), `${text}\n`, "utf8");
  console.log(text);
  if (!result.passed) process.exitCode = 1;
}

const HELP = `Ludic v${getLudicVersion()} (https://ludic.design)

Usage: ludic <command> [options]

Playtable Quick Start (Porcelain):
  new --platform browser [--dir .] [--name "..."] [--taste-declined "their reason"] [--template web-3d|web-canvas|web-top-down|web-physics-toy|web-tactical-grid|web-racing|web-platformer|web-top-down-3d] [--genre ...] [--scale lightweight|standard|full] [--force] [--studio] [--port 4173]
      Toy-first setup: progressive init + curated 3-variant starter kit ready for a Blind Tasting Flight.
  xray [--dir .] [--live] [--studio] [--port 4173] [--json]
      Strictly read-only X-Ray of any existing game folder (writes zero files to the game).
  critic [--dir .] [--live] [--json]
      Runs the read-only Bored-Stranger Playable Critic (LUDIC-M03): bot stress, intent alignment, and Visual Cut List.
  open [--dir .] [--port 4173] [--game-port N] [--game-origin URL] [--serve .ext] [--serve path] [--shared-state] [--host 127.0.0.1 [--allow-remote]]
      Opens Ludic Studio (The Playtable) in Daylight Studio mode for either a new toy or an existing-game X-Ray.
  share [--dir .] [--from FOLDER] [--json]
      Prepares a tester build for human playtesting without release stripping.
  ship [--dir .] [--store steam|itch|ios|android|web] [--from FOLDER] [--json]
      Builds a release, runs release/perf/asset checks, and prepares optional store checklists.

Project Lifecycle & State:
  init [--dir .] [--name "..."] [--genre ...] [--platform ...] [--engine ...] [--scale lightweight|standard|full] [--progressive] [--all-files]
  adopt [--dir .] [--stage 1..9] [--reason TEXT] [--name "..."] [--genre ...] [--platform ...] [--engine ...] [--scale ...]
  status [--dir .] [--json]
  slice [--name TEXT] [--kind KIND] [--notes TEXT] [--experiential TEXT]... [--technical TEXT]... [--keep-consistent TEXT]... [--vary TEXT]... [--rejected "idea => why"]... [--ref PATH] [--append] [--dir .] [--json]
      Shows or defines the 4-axis vertical slice / living exemplar reference (playability, feel, style, performance, invariants, variation axes, anti-examples; LUDIC-M16).
  render [--dir .]
  check [--dir .]
      Also runs the creator's rules when ludic/RULES.json exists, and fails when a confirmed rule is not kept.
  criterion --stage N --id ID --status STATUS [--evidence-type TYPE] [--observer NAME] [--summary TEXT] [--ref FILE|ID] [--date YYYY-MM-DD] [--dir .]
      Completing one needs --evidence-type, --summary and a --ref to a project file or record ID.
      One about people needs a playtest such as PT-001 as its --ref, and a person who confirms it in a terminal window.
  run-check --kind accessibility|regression|playability [--timeout SECONDS] [--dir .] -- <command>
      Runs your test command and saves a result that production criteria can cite.
  run-check --kind performance|style|assets|playability [--dir .]
      Runs Ludic's own check and saves the result. S08-C1 needs performance, S08-C2 style, and S09-C3 performance and assets.
  advance [--dir .] [--reason TEXT] [--override --rationale TEXT --authorized-by NAME]
  revisit --stage N --reason TEXT [--keep ID,ID --observer NAME] [--dir .]
  experiment --hypothesis TEXT [--assumption TEXT] [--variants TEXT] [--success-criteria TEXT] [--playtest PT-ID] [--baseline-checkpoint ID] [--variable TEXT] [--max-attempts N] [--stop-when TEXT] [--regression-check CMD]... [--proxy-vs-feel MODE] [--outcome TEXT] [--decision TEXT] [--learning TEXT] [--dir .]
  decision --title TEXT --decision TEXT [--alternatives TEXT] [--rationale TEXT] [--status TEXT] [--protection protected|negotiable|unresolved] [--supersedes DEC-ID] [--dir .]
  playtest --observer NAME --findings TEXT [--hypothesis TEXT] [--testers N] [--scene TEXT] [--state TEXT] [--inputs TEXT] [--moment FILE] [--expected TEXT] [--observation TEXT]... [--diagnosis TEXT]... [--preference TEXT]... [--proposed-change TEXT]... [--verified-outcome TEXT] [--contradicts-ai] [--dir .]
  backlog --title TEXT [--priority high|normal|low] [--category CAT] [--target-stage N] [--rationale TEXT] [--dir .]
  backlog-update <ID> [--status promoted|done|cut|deferred] [--reason TEXT] [--priority P] [--title TEXT] [--target-stage N] [--category CAT] [--rationale TEXT] [--dir .]
  content --title TEXT [--tier must|should] [--status planned|in_progress|done] [--path FILE_OR_FOLDER]... [--exemplar TEXT] [--variation TEXT] [--reason TEXT] [--dir .]
  content-update <ID> [--status planned|in_progress|done] [--tier must|should|cut] [--title TEXT] [--path FILE_OR_FOLDER]... [--exemplar TEXT] [--variation TEXT] [--reason TEXT] [--dir .]
  content-freeze [--reason TEXT] [--dir .]
  playtest-confirm <PT-ID> [--dir .]
      A person who watched confirms a note made with "ludic playtest". Only then does a scorecard count it as human evidence.

The Creator's Rules (their sentences about how this game must behave, each checked by a test; LUDIC-M23):
  rule-add --words TEXT [--check FILE[#TEST NAME]] [--json] [--dir .]
      Records one rule in the creator's exact words. Without the creator at a terminal it waits for "ludic rule-confirm".
  rule-confirm [<RULE-ID>] [--json] [--dir .]
  rule-change <RULE-ID> --words TEXT [--json] [--dir .]
  rule-remove <RULE-ID> [--dir .]
      Only the creator confirms, changes and removes rules, in their own terminal. Old words stay in the history.
  rule-link <RULE-ID> --check FILE[#TEST NAME] [--json] [--dir .]
      Ties a rule to a node test in the game. The earlier check stays in the history.
  rules [--all] [--json] [--dir .]
  rules-check [<RULE-ID>...] [--timeout SECONDS] [--json] [--dir .]
      Runs each linked check with Node's test runner. Fails when a confirmed rule's test fails, is skipped or no longer exists.

Bar for Great (what players must do for this game to count as great):
  bar [--json] [--dir .]
      Shows the bar, the tests and the next step. Start here.
  bar-set --audience TEXT --peak TEXT --words "a, b, c, d" --against GAME --rewards none|TEXT --comparison NUMBERS
      [--returns NUMBERS] --moment NUMBERS [--reason TEXT] [--dir .]
      Writes it before Stage 5 (Toy -> Loop graduation). NUMBERS look like "12 players, 15 minutes, pass 7, stop 3". To change it, give what is new and a --reason.
  bar-test [comparison|returns|moment] [--reason TEXT] [--dir .]
      Starts the tests with players. From then on, their numbers are fixed. Testing the same game again
      after a change or stop needs a --reason, and a person confirms it.
  bar-player <ID> --keeps ours|theirs|neither --why TEXT --knew yes|no --knows-maker yes|no --minutes N [--reason TEXT] [--dir .]
  bar-player <ID> --class match|miss|unclear [--dir .]
      Saves what a player said after the comparison, or lets a person correct how an answer about the moment was read.
  bar-result comparison|returns|moment [--dir .]
  bar-forget <TESTER-CODE> [--dir .]
      Ends a test and records pass, change, stop or inconclusive. A person confirms it.
  bar-override --reason TEXT [--dir .]
      A person decides to go on against the bar. The reason stays visible.

Art, Audio & Asset Records:
  style-check [<file or folder>...] [--dir .]
      Compare images, sounds and text sizes with ludic/STYLE.json. Lists what a person has to look at as "unchecked".
  assets-scan [--dir .]
  asset-record <file, folder/ or pattern>... [--source made|generated|bought|downloaded|commissioned] [--author NAME] [--license TEXT]
      [--license-file FILE] [--proof TEXT] [--tool NAME --model NAME --prompt TEXT --seed N] [--gen-id GEN-ID] [--human-edits TEXT] [--notes TEXT] [--dir .]
      A folder with / at the end becomes one record. Changing the file or its origin, license or proof removes the approval.
  asset-approve <file or pattern>... --observer NAME [--reason TEXT] [--reject] [--dir .]
  assets-check [--release] [--dir .]
  credits [--dir .]
  handoff [--objective TEXT] [--risk TEXT] [--hypothesis TEXT] [--next TEXT] [--dir .]

Evaluation & Audits:
  scorecard <scorecard.json> [--no-save] [--dir .]
      Scores it, and saves the result in the project records so that Studio shows it.
  audit-validate <audit.json>
  audit-diff <baseline.json> <current.json> [--json]
  probe [--dir .] [--json]
  scope-check [--dir .] [--json]

Workbench (Runtime, Lab, Sim, Telemetry & Studio):
  scaffold [--template web-canvas|web-top-down|web-physics-toy|web-tactical-grid|web-3d|web-racing|web-platformer|web-top-down-3d|godot|unity|unreal-third-person|unreal-first-person] [--name "..."] [--dir .] [--force] [--unreal ENGINE_FOLDER]
  build-stamp [--dir .]
      Only for builds that "ludic build" cannot make. Run it right before, so their play data names the game version.
  checkpoint --label TEXT [--dir .]
  checkpoint-list [--dir .]
  checkpoint-restore <ID> [--dir .]
  export-model <file.blend> --target unity|unreal|godot|web --out <folder|file> [--blender PATH]
  check-model <file.fbx|.glb|.gltf|.blend> [--target unity] [--max-triangles N] [--max-size METRES] [--max-texture PIXELS] [--blender PATH]
  tuning-init [--genre action|general|puzzle|strategy|third-person|first-person] [--name "..."] [--dir .] [--force]
  tuning-validate [<ludic.tuning.json>] [--dir .]
  tuning-diff --a <variantA> --b <variantB> [<ludic.tuning.json>] [--dir .]
  tuning-promote --variant <name> [--rationale TEXT] [--experiment ID] [--dir .]
  sim <sim-module.mjs> [--variant NAME] [--set name=number,...] [--runs 50] [--max-steps 500] [--seed 42] [--timeout 60] [--baseline <file.json>] [--out <file.json>] [--dir .] [--json]
  playtest-analyze <bundle.json> [--genre TEXT] [--json]
  playtest-ingest <bundle.json> [--observer NAME] [--hypothesis TEXT] [--contradicts-ai] [--dir .]
  playtest-task [<PT-ID>] [--findings TEXT] [--observation TEXT]... [--diagnosis TEXT]... [--preference TEXT]... [--proposed-change TEXT]... [--scene TEXT] [--state TEXT] [--inputs TEXT] [--moment FILE] [--expected TEXT] [--max-attempts N] [--variable TEXT] [--context TEXT] [--dir .] [--json]
  intent [--dir .] [--json]
  intent-set [--hook TEXT] [--riskiest TEXT] [--experience TEXT] [--arc TEXT] [--anti-feeling TEXT]... [--not-this-game TEXT]... [--append] [--dir .]
  intent-add --title TEXT --statement TEXT [--kind pillar|intentional_departure|non_goal|open_exploration] [--status protected|negotiable|unresolved] [--rationale TEXT] [--not-a-bug TEXT] [--dir .]
  intent-update <INT-ID> [--status protected|negotiable|unresolved|revised] [--kind KIND] [--title TEXT] [--statement TEXT] [--rationale TEXT] [--not-a-bug TEXT] [--reason TEXT] [--dir .]
  intent-check [<proposed change text>] [--proposal TEXT] [--dir .] [--json]
  experiment-attempt <EXP-ID> --summary TEXT [--changes TEXT] [--metrics TEXT] [--side-effects TEXT] [--feel TEXT] [--checkpoint ID] [--dir .]
  experiment-conclude <EXP-ID> [--outcome TEXT] --decision keep|revert|reject_proxy_mismatch|iterate|pivot [--learning TEXT] [--proxy-vs-feel aligned|proxy_up_feel_down|feel_up_proxy_flat] [--verified-outcome TEXT] [--dir .]
  studio [--dir .] [--port 4173] [--game-port N] [--game-origin URL] [--serve .ext] [--serve path] [--shared-state] [--host 127.0.0.1 [--allow-remote]]
  mcp [--dir .]

Playing the Real Web Game (needs Chrome, Edge, Brave or Chromium; always counts as play by a bot):
  play [--steps FILE|'[...]'] [--look each|last|none] [--seed N] [--variant NAME] [--set name=number,...] [--page FILE] [--window] [--serve .ext] [--out FILE] [--dir .]
      Plays steps like those in ludic/drive.json and saves a picture and the state after each. Without steps it only looks.
  play-bots [--policies random,search,<game's own bots>] [--runs 30] [--seconds 20] [--run-seconds 60] [--seed N] [--variant NAME] [--set name=number,...] [--page FILE] [--window] [--serve .ext] [--out FILE] [--dir .]
      Bots play the game itself. Fails when none can win or the game reports an error.
  feel [--save] [--variant NAME] [--set name=number,...] [--page FILE] [--window] [--serve .ext] [--out FILE] [--dir .]
      Measures how the game answers to inputs. Fails when that changed since the last --save.
  replay <recording.json> [--variant NAME] [--page FILE] [--window] [--serve .ext] [--out FILE] [--dir .]
      Plays a recording again. With --variant it says when and how the run would differ.
  diagnose [<query>] [--discipline TEXT] [--id SYM-XX] [--limit N] [--json]
      Searches the Diagnostic Field Guide (LUDIC-M13) by plain-English symptom, craft discipline, or symptom ID.
  vocab [<query>] [--id VOC-XXX] [--domain TEXT] [--genre TEXT] [--dimension 2d|3d] [--feeling TEXT] [--stage N] [--related VOC-XXX] [--explore] [--index] [--prompt] [--mode auto|build|diagnose|audit|learn] [--engine TEXT] [--dir .] [--limit N] [--json]
      Translates plain-English intent or craft terms into decision-oriented vocabulary (LUDIC-V00..V07), explores unknown possibilities, flags inapplicable techniques, prints a one-line-per-entry index for an agent to choose from by meaning (--index), or composes a copy-ready AI prompt (--prompt).
  prompt <plain-English description> [--genre TEXT] [--dimension 2d|3d] [--feeling TEXT] [--stage N] [--engine TEXT] [--mode auto|build|diagnose|audit|learn] [--dir .] [--limit N] [--json]
      Shorthand for "ludic vocab --prompt": turns plain-English intent into a concise, copy-ready prompt with practitioner terms as leads, auto-pulling genre/engine/stage from ludic/STATE.json when present.
  verify-play [--spec FILE|JSON] [--seed N] [--variant NAME] [--set name=number,...] [--page FILE] [--window] [--serve .ext] [--out FILE] [--dir .]
      Verifies reproducible start, intended vs. alternative input divergence, and failure recovery (LUDIC-M09).
  compare [--steps FILE|JSON] [--seed N] [--takes FILE|JSON] [--variant-a NAME] [--variant-b NAME] [--set-a name=number,...] [--set-b name=number,...] [--label-a TEXT] [--label-b TEXT] [--before IMG --after IMG] [--fps N] [--title TEXT] [--evidence-kind KIND] [--establishes TEXT] [--does-not-establish TEXT] [--page FILE] [--window] [--serve .ext] [--out FILE] [--dir .]
      Runs 2..N matched captures, compares two images, or compares multi-frame motion sketches into ludic/comparisons/<ID>/compare.html (LUDIC-M17, LUDIC-M19).

AI Generation Cost Controls (default cap is $0.00; creates no files until paid work is planned):
  spend [--dir .] [--json]
      Shows current external generation cap ($0 default), billed, reserved, timeout-pending, and remaining headroom.
  spend-cap --limit USD [--per-job USD] [--reason TEXT] [--dir .]
      Only a person can raise or change the external generation cap, in their own terminal.
  spend-plan --asset NAME --purpose TEXT --provider NAME --model NAME --estimate USD [--stage concept|reference|asset|batch] [--input FILE]... [--settings JSON] [--next-test TEXT] [--rights TEXT] [--dir .]
      Estimates one generation job, checks SHA-256 input cache reuse, and checks cap headroom without spending.
  spend-reserve <GEN-ID> [--request-id ID] [--dir .]
      Reserves estimated budget before submitting an external paid request (refused at $0 cap or over budget).
  spend-settle <GEN-ID> --status billed|rejected|cancelled|timeout [--billed USD] [--local-file FILE] [--outcome TEXT] [--dir .]
      Reconciles actual charge, releases cancelled jobs, or locks timed-out jobs pending reconciliation.
Taste & Options (your taste file is ~/.ludic/taste.json, or the file that LUDIC_TASTE names):
  taste [--about TOPIC] [--budget TOKENS] [--all] [--json]
      What the person likes and dislikes, and whether the agent may decide small taste questions. Read it first.
  taste-add --kind liked|disliked|rejected-build|overruled --about TOPIC --words TEXT [--more QUALITY,...] [--less QUALITY,...] [--game TITLE]
      [--like QUALITY,...] [--dislike QUALITY,...] [--strength strong|normal|slight] [--when TEXT] [--offered TEXT --chosen TEXT]
      [--build NAME] [--chosen-variant NAME --other-variant NAME] [--against ID,...] [--holds new|each] [--old-when TEXT] [--dir .]
      The words are the person's own. It counts only after they confirm it. A contradiction stops it until they say which holds.
  taste-confirm [<ID>] [--holds new|each] [--when TEXT] [--old-when TEXT] [--against ID,...]
  taste-edit <ID> [--words TEXT] [--about TOPIC] [--strength S] [--when TEXT|always] [--more Q] [--less Q] [--like Q] [--dislike Q] [--holds new|each] [--old-when TEXT] [--against ID,...]
  taste-remove <ID>
      Only the person can confirm, edit, remove and pick, in their own terminal.
  taste-votes [<bundle.json>] [--me PLAYER_ID] [--about TOPIC] [--holds new|each] [--when TEXT] [--old-when TEXT] [--dir .]
  taste-test [--pairs N --agent NAME [--compare]] [--give-up]
      Fixes the number of pairs and the hits needed. Add all pairs before the person picks. Without options it shows the open test and all results so far.
  taste-pair --about TOPIC --a TEXT --b TEXT [--variant-a NAME --variant-b NAME] [--drop PAIR] [--dir .]
  taste-guess <PAIR> --choice 1|2 [--run with|without] [--agent NAME]
  taste-pick <PAIR> --choice 1|2
  options [<OPT-ID>] [--all] [--json] [--dir .]
  options-new --question TEXT --about TOPIC [--at-least 3] [--dir .]
  options-add <OPT-ID> --name TEXT --idea TEXT [--variant NAME] [--set name=number,...] [--path FILE]... [--dir .]
  options-look <OPT-ID> <VERSION> --saw TEXT --ref PICTURE|CAPTURE|PLAYTEST|BUILD [--dir .]
  options-reject <OPT-ID> <VERSION> --reason TEXT --because TASTE_ID|HANDBOOK_ID|PICTURE|PLAY_RESULT|REFERENCE [--dir .]
  options-recommend <OPT-ID> <VERSION>|none --why SENTENCE [--dir .]
      Prints the short answer for the person: pass it on as it is.
  options-choose <OPT-ID> <VERSION> [--words TEXT --more Q|--less Q|--like Q|--dislike Q] [--strength S] [--when TEXT] [--holds new|each|both|both,new|both,each] [--old-when TEXT] [--against ID,...] [--dir .]
      Only the person. Another choice than the recommended one also goes into their taste file.
  gap-add --need TEXT [--platform browser|phone|computer|console|vr|any] [--kind tool|spell] [--found NAME] [--found-url URL] [--found-license TEXT]
      Notes something the catalog (LUDIC-M20) or the spellbook could not answer, as a short generic need, never the creator's words. Kept on this computer.
  gaps [--all] [--json]
      Lists the open gaps (--all includes sent ones).
  gap-send <GAP-ID> [--no-open]
      Shows exactly what would be sent and asks the person in their own terminal, every time. On a yes, opens a pre-filled request on Ludic's GitHub that they submit themselves.
  gap-drop <GAP-ID>

Builds, Speed & Release:
  build [--release] [--capture] [--number N] [--from FOLDER] [--device NAME] [--window] [--serve .ext] [--unreal ENGINE_FOLDER] [--dir .]
      Makes a numbered build in ludic-builds/, starts it and lets it play ludic/drive.json. Without --release it is for testers.
      --capture also measures it and saves the result in ludic/captures/.
  perf-check [<capture.json>] [--baseline <older capture.json>] [--dir .]
      Compares the newest capture with ludic/BUDGET.json, or with an older capture.
  release-check <folder>
      Looks in a finished build for tuning controls, other variants and addresses on your computer.
  store-ready --store steam|itch|ios|android|web [--dir .]
      Writes what the store asks for into ludic/release/, with the official page behind each entry. A person submits.
  privacy-declare --collects TEXT --sent-to TEXT --delete TEXT [--dir .]
      A person records what the released game collects about players, where it goes and how to delete it.

Repository & Installation:
  verify-handbook [--json]
  measure-context [--json]
  install [--target antigravity|claude|codex|cursor|copilot|all] [--scope project|user] [--mcp] [--dir .]
      --mcp adds Ludic's MCP server to each tool's project config and checks that it answers.
  upgrade [--target ...] [--scope ...] [--mcp] [--dir .]   (also updates project records, with a backup)
  uninstall [--target ...] [--scope ...] [--dir .]
  --version | --help
`;

/** The options that the help lists for a command. --dir and --json work everywhere. */
function optionsOf(command) {
  let current = null;
  const found = new Set(["dir", "json", "help", "version"]);
  let isKnown = false;
  for (const line of HELP.split("\n")) {
    const start = line.match(/^ {2}([a-z][a-z-]*)(?= |$)/);
    if (start) current = start[1];
    if (current !== command) continue;
    isKnown = true;
    for (const [, name] of line.matchAll(/--([a-z][a-z-]*)/g)) found.add(name);
  }
  return isKnown ? found : null;
}

function differences(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length];
}

/** A mistyped option would otherwise be ignored without a word. */
function refuseUnknownOptions(command, flags) {
  const known = optionsOf(command);
  const wrong = known && Object.keys(flags).find((name) => !known.has(name));
  if (!wrong) return;
  const [closest] = [...known].sort((a, b) => differences(wrong, a) - differences(wrong, b));
  const hint = differences(wrong, closest) <= 2 ? `Did you mean --${closest}?` : `It knows ${[...known].filter((n) => !["help", "version"].includes(n)).map((n) => `--${n}`).join(", ")}.`;
  throw new Error(`"ludic ${command}" has no option --${wrong}. ${hint} Nothing was done.`);
}

function readJsonFile(filePath) {
  if (!filePath) throw new Error("Say which JSON file to read. See \"ludic help\".");
  const abs = path.resolve(filePath);
  if (!fs.existsSync(abs)) {
    throw new Error(`File not found: ${abs}`);
  }
  return JSON.parse(fs.readFileSync(abs, "utf8"));
}

/** The gap commands (see src/gaps.mjs). Sending always asks the person in their own terminal. */
async function runGapCommand(cmd, { positional, flags }) {
  const id = positional[1];
  if (cmd === "gap-add") {
    const { gap, repeated } = addGap({
      need: flags.need, platform: flags.platform || "any", kind: flags.kind || "tool",
      found: flags.found ? { name: flags.found, url: flags["found-url"], license: flags["found-license"] } : null,
    });
    if (flags.json) return JSON.stringify({ gap, repeated }, null, 2);
    return [
      `${repeated ? "Counted again" : "Noted"}: ${describeGap(gap)}`,
      `It stays on this computer (${gapsFile()}). To share it with Ludic so it gets added for everyone, the person runs, in their own terminal:`,
      `  ludic gap-send ${gap.id}`,
    ].join("\n");
  }
  if (cmd === "gaps") {
    const gaps = listGaps({ all: Boolean(flags.all) });
    if (flags.json) return JSON.stringify({ file: gapsFile(), gaps }, null, 2);
    return gaps.length ? gaps.map((g) => `- ${describeGap(g)}`).join("\n") : "No gaps noted.";
  }
  if (cmd === "gap-drop") return `${dropGap(id).id} was dropped. Nothing was sent.`;
  if (!id) throw new Error('Say which gap to send: "ludic gap-send GAP-ID". See "ludic gaps".');
  const { gap, url } = sendGap(id, await askPerson(askAboutSending(id)));
  if (!flags["no-open"]) {
    const opener = process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
    try { spawn(opener[0], opener[1], { detached: true, stdio: "ignore" }).unref(); } catch {}
  }
  return [`${gap.id} is ready to send. Your browser should open the request; submit it there. If it didn't open, use this address:`, url].join("\n");
}

/** Asks the person at the terminal, when there is something that only a person may decide. */
const confirm = async (question) => (question ? askPerson(question) : undefined);

/** Says what an existing project still lacks, when it is already past the stage where the bar is written. */
function mentionMissingBar(dir) {
  const state = loadState(dir);
  if (state.lifecycle.current_stage > 4 && !readBar(dir)) console.error(barLines(dir, state)[0]);
}

async function main() {
  const { positional, flags, rest } = parseArgs(process.argv.slice(2));
  const cmd = positional[0];

  if (flags.version || cmd === "version") {
    console.log(getLudicVersion());
    return;
  }
  if (!cmd || flags.help || cmd === "help") {
    console.log(HELP);
    return;
  }

  refuseUnknownOptions(cmd === "validate" ? "check" : cmd, flags);
  const dir = flags.dir || process.cwd();

  if (["gap-add", "gaps", "gap-send", "gap-drop"].includes(cmd)) {
    console.log(await runGapCommand(cmd, { positional, flags }));
    return;
  }

  if (RULES_COMMANDS.includes(cmd)) {
    console.log(await runRulesCommand(cmd, { positional, flags, dir, ask: askPerson, hasTerminal: Boolean(process.stdin.isTTY && process.stderr.isTTY) }));
    return;
  }

  if (TASTE_COMMANDS.includes(cmd)) {
    console.log(await runTasteCommand(cmd, { positional, flags, dir, ask: askPerson, hasTerminal: Boolean(process.stdin.isTTY && process.stderr.isTTY) }));
    return;
  }

  const launchStudio = async (targetDir, opts = {}) => {
    const srv = createStudioServer({
      projectDir: targetDir,
      port: flags.port !== undefined ? Number(flags.port) : 4173,
      host: flags.host || "127.0.0.1",
      allowRemote: Boolean(flags["allow-remote"]),
      gamePort: flags["game-port"] !== undefined ? Number(flags["game-port"]) : undefined,
      gameOrigins: (flags["game-origin"] || []).flatMap((v) => v.split(",")),
      serve: flags.serve || [],
      sharedState: Boolean(flags["shared-state"]),
      onRefusedGame: (origin) =>
        console.log(`A page at ${origin} tried to send play data and was refused. If it is your game, restart Studio with --game-origin ${origin}`),
      ...opts,
    });
    const started = await srv.start();
    console.log(`Ludic Studio running at ${started.openUrls.join(" or ")} (project: ${path.resolve(targetDir)})`);
    if (srv.remote) console.log("Anyone with a full address can view and change this project. Traffic is not encrypted, so use a network you trust.");
    console.log("Press Ctrl+C to stop.");
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, async () => {
      await srv.stop();
      process.exit(0);
    });
  };

  switch (cmd) {
    case "new": {
      const platform = checkNewPlatform(flags.platform);
      const declined = typeof flags["taste-declined"] === "string" && flags["taste-declined"].trim() ? flags["taste-declined"].trim() : null;
      const pitch = pitchReadiness();
      if (!pitch.ready && !declined) {
        throw new Error([
          `Not ready to start a game: Ludic does not know ${pitch.missing.join(" or ")} yet.`,
          "Ask the creator, and save each answer in their own words with --game:",
          ...PITCH_QUESTIONS.map((q) => `  ${q}`),
          '  ludic taste-add --kind liked --game TITLE --about other --words "their words" --more QUALITY',
          'If they would rather not answer, run "ludic new" again with --taste-declined "their reason". It is saved as their decision.',
        ].join("\n"));
      }
      // Browser games start on three.js and Rapier (LUDIC-M20). The canvas starters stay for flat 2D toys.
      const template = flags.template || "web-3d";
      const name = flags.name || path.basename(path.resolve(dir)) || "Ludic Toy";
      const genreMap = { "web-3d": "platformer", "web-canvas": "platformer", "web-top-down": "action", "web-physics-toy": "puzzle", "web-tactical-grid": "strategy", "web-racing": "racing", "web-platformer": "platformer", "web-top-down-3d": "action" };
      const { report } = initProject(dir, {
        name,
        genre: flags.genre || genreMap[template] || "unspecified",
        platform,
        engine: "web",
        scale: flags.scale || "standard",
        stage: 4,
        progressive: true,
      });
      const scaffold = scaffoldToy(dir, { template, name, force: Boolean(flags.force) });
      if (declined) {
        const state = loadState(dir);
        const date = new Date().toISOString();
        state.overrides.push({ id: `OVR-${state.overrides.length + 1}`, date, stage: 1, bypassed_criteria: [], rationale: `Started without a game they love and one they dislike: ${declined}`, authorized_by: "user" });
        state.decisions.push({ id: `DEC-${state.decisions.length + 1}`, date: date.slice(0, 10), title: "Start without naming games they love and dislike", decision: "The creator chose to start before saying one game they love and one they dislike.", rationale: declined, status: "accepted" });
        saveState(dir, state);
      }
      console.log(JSON.stringify({ mode: "toy_first", init: report, scaffold, next: `Run "ludic open --dir ${path.resolve(dir)}" to open the Blind Tasting Flight in Playtable Studio.` }, null, 2));
      console.error(checkpointReadyNote(makeCheckpointReady(dir)));
      if (flags.studio) await launchStudio(dir);
      break;
    }
    case "xray": {
      const report = flags.live ? await runLiveXray(dir) : runXray(dir, { live: false });
      console.log(JSON.stringify(report, null, 2));
      if (flags.studio) await launchStudio(dir, { readOnly: true, keepLive: false });
      break;
    }
    case "critic": {
      const report = await runPlayableCritic(dir, { live: Boolean(flags.live) });
      try {
        console.log(JSON.stringify({ ...report, ...(report.live_capture ? { live_capture: { ...report.live_capture, temp_dir: undefined } } : {}) }, null, 2));
      } finally {
        if (report.live_capture?.temp_dir) fs.rmSync(report.live_capture.temp_dir, { recursive: true, force: true });
      }
      break;
    }
    case "share": {
      const result = await buildGame(dir, { release: false, from: flags.from });
      console.log(JSON.stringify({ mode: "tester_share", ...result }, null, 2));
      if (!result.passed) process.exitCode = 1;
      break;
    }
    case "ship": {
      const result = await buildGame(dir, { release: true, capture: true, from: flags.from });
      const releaseDir = result.folder ? path.join(path.resolve(dir), result.folder, "game") : null;
      const releaseCheck = releaseDir && fs.existsSync(releaseDir) ? checkRelease(releaseDir) : null;
      const store = flags.store ? prepareStore(dir, { store: flags.store }) : null;
      console.log(JSON.stringify({ build: result, release_check: releaseCheck, ...(store ? { store } : {}) }, null, 2));
      if (!result.passed || (releaseCheck && releaseCheck.status !== "passed")) process.exitCode = 1;
      break;
    }
    case "open": {
      await launchStudio(dir);
      break;
    }
    case "init": {
      const { report } = initProject(dir, {
        name: flags.name,
        genre: flags.genre,
        platform: flags.platform,
        engine: flags.engine,
        scale: flags.scale || "standard",
        progressive: Boolean(flags.progressive),
        allFiles: Boolean(flags["all-files"]),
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
      mentionMissingBar(dir);
      break;
    }
    case "status": {
      const state = loadState(dir);
      const slice = verticalSliceSummary(dir, state);
      if (flags.json) {
        const rules = rulesSummary(dir);
        console.log(JSON.stringify({ ...state, ...(slice ? { vertical_slice_summary: slice } : {}), older_evidence: findOlderEvidence(dir, state), ...(rules ? { creator_rules: rules } : {}) }, null, 2));
      } else {
        process.stdout.write(renderStatusView(state, barLines(dir, state), slice) + renderOlderEvidence(findOlderEvidence(dir, state)));
        const rulesLine = rulesStatusLine(dir);
        if (rulesLine) console.log(rulesLine);
      }
      break;
    }
    case "slice": {
      const updating = [
        flags.name,
        flags.kind,
        flags.notes,
        flags.experiential,
        flags.technical,
        flags["keep-consistent"],
        flags.vary,
        flags.rejected,
        flags.ref,
      ].some((v) => v !== undefined);
      const res = updating
        ? setVerticalSlice(dir, {
            name: flags.name,
            kind: flags.kind,
            notes: flags.notes,
            experiential_criteria: flags.experiential,
            technical_criteria: flags.technical,
            invariants: flags["keep-consistent"],
            variation_axes: flags.vary,
            rejected_alternatives: flags.rejected,
            reference_paths: flags.ref,
            append: Boolean(flags.append),
          })
        : verticalSliceSummary(dir, loadState(dir), { force: true });
      if (flags.json) console.log(JSON.stringify(res, null, 2));
      else console.log(verticalSliceLine(res));
      break;
    }
    case "intent": {
      const res = getProjectIntent(dir);
      console.log(JSON.stringify(res, null, 2));
      break;
    }
    case "intent-set": {
      const { intent } = setProjectIntent(dir, {
        hook: flags.hook,
        riskiest_assumption: flags.riskiest,
        player_experience: flags.experience,
        emotional_arc: flags.arc,
        anti_feelings: flags["anti-feeling"],
        not_this_game: flags["not-this-game"],
        append: Boolean(flags.append),
      });
      console.log(JSON.stringify(intent, null, 2));
      break;
    }
    case "intent-add": {
      const res = addIntentCommitment(dir, {
        title: flags.title,
        statement: flags.statement,
        kind: flags.kind || "pillar",
        status: flags.status || "protected",
        rationale: flags.rationale || "",
        not_a_bug_note: flags["not-a-bug"] || "",
      });
      console.log(JSON.stringify(res.record, null, 2));
      if (res.guardrail_warning) console.error(`Note: ${res.guardrail_warning}`);
      break;
    }
    case "intent-update": {
      const { record } = updateIntentCommitment(dir, positional[1], {
        title: flags.title,
        statement: flags.statement,
        kind: flags.kind,
        status: flags.status,
        rationale: flags.rationale,
        not_a_bug_note: flags["not-a-bug"],
        reason: flags.reason,
      });
      console.log(JSON.stringify(record, null, 2));
      break;
    }
    case "intent-check": {
      const proposal = positional.slice(1).join(" ") || flags.proposal || "";
      const res = checkIntentConflicts(dir, proposal);
      console.log(JSON.stringify(res, null, 2));
      break;
    }
    case "render": {
      const written = withProjectLock(dir, () => renderAllViews(dir, loadState(dir)));
      console.log(`Rendered ${written.length} files:\n${written.map((p) => `- ${p}`).join("\n")}`);
      break;
    }
    case "check":
    case "validate": {
      const result = checkDrift(dir);
      const rules = hasRules(dir) ? await checkRules(dir) : null;
      console.log(JSON.stringify(rules ? { ...result, creator_rules: rules } : result, null, 2));
      if (!result.initialized || !result.clean || (rules && !rules.ok)) process.exitCode = 1;
      break;
    }
    case "criterion": {
      if (!flags.stage || !flags.id) throw new Error("Say which criterion, for example: --stage 8 --id S08-C1.");
      const payload = {
        status: flags.status,
        evidence_type: flags["evidence-type"],
        observer: flags.observer,
        date: flags.date,
        summary: flags.summary,
        ref: flags.ref,
      };
      payload.confirmation = await confirm(askAboutCriterion(dir, flags.stage, flags.id, payload));
      const { criterion } = updateCriterion(dir, flags.stage, flags.id, payload);
      console.log(JSON.stringify(criterion, null, 2));
      break;
    }
    case "run-check": {
      const { ref, record } = await runCheck(dir, {
        kind: flags.kind,
        command: rest,
        timeoutMs: flags.timeout === undefined ? undefined : Number(flags.timeout) * 1000,
      });
      console.log(JSON.stringify({ ref, ...record }, null, 2));
      if (!record.passed) process.exitCode = 1;
      break;
    }
    case "build": {
      const result = await buildGame(dir, {
        release: Boolean(flags.release),
        capture: Boolean(flags.capture),
        from: flags.from,
        device: flags.device,
        window: Boolean(flags.window),
        serve: flags.serve,
        unreal: flags.unreal,
        number: flags.number === undefined ? undefined : Number(flags.number),
        say: (text) => process.stderr.write(`${text}\n`),
      });
      console.log(JSON.stringify(result, null, 2));
      if (!result.passed) process.exitCode = 1;
      break;
    }
    case "perf-check": {
      const result = checkPerformance(dir, { capture: positional[1], baseline: flags.baseline });
      console.log(JSON.stringify(result, null, 2));
      if (result.status !== "passed") process.exitCode = 1;
      break;
    }
    case "release-check": {
      if (!positional[1]) throw new Error("Name the folder of the finished build, such as ludic-builds/12-ab34cd5/game.");
      const result = checkRelease(positional[1]);
      console.log(JSON.stringify(result, null, 2));
      if (result.status !== "passed") process.exitCode = 1;
      break;
    }
    case "store-ready": {
      if (!flags.store) throw new Error(`Say which store, for example --store steam. Ludic knows ${STORES.join(", ")}.`);
      console.log(JSON.stringify(prepareStore(dir, { store: flags.store }), null, 2));
      break;
    }
    case "privacy-declare": {
      const answers = { collects: flags.collects, sent_to: flags["sent-to"], how_to_delete: flags.delete };
      checkPrivacyAnswers(answers);
      const confirmation = await askPerson(privacyQuestion(answers));
      console.log(JSON.stringify(declarePrivacy(dir, answers, confirmation), null, 2));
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
      const due = dueBacklog(state);
      if (due.length) console.log(`Set aside until this stage:\n${due.map((b) => `- ${b.id} (${b.priority || "normal"}) ${titleOf(b)}`).join("\n")}\nDecide about each one with "ludic backlog-update ID": --status promoted, --status cut --reason TEXT, or --target-stage N to set it aside for longer.`);
      break;
    }
    case "revisit": {
      const keep = (flags.keep || "").split(",").map((id) => id.trim()).filter(Boolean);
      const state = revisitStage(dir, flags.stage, flags.reason, { keep, observer: flags.observer });
      console.log(`Revisited Stage ${state.lifecycle.current_stage}.`);
      console.log(`${state.decisions.at(-1).decision}.`);
      console.log("Tests and playtests have to happen again. A design or document may be cited again after somebody has read it again.");
      break;
    }
    case "experiment": {
      const { record } = addExperiment(dir, {
        hypothesis: flags.hypothesis,
        assumption: flags.assumption,
        variants: flags.variants,
        success_criteria: flags["success-criteria"],
        outcome: flags.outcome,
        decision: flags.decision,
        learning: flags.learning,
        playtest_ref: flags.playtest,
        baseline_checkpoint: flags["baseline-checkpoint"],
        isolated_variable: flags.variable,
        max_attempts: flags["max-attempts"],
        stop_condition: flags["stop-when"],
        regression_checks: flags["regression-check"],
        proxy_vs_feel: flags["proxy-vs-feel"],
      });
      console.log(JSON.stringify(record, null, 2));
      break;
    }
    case "experiment-attempt": {
      const res = recordExperimentAttempt(dir, positional[1], {
        summary: flags.summary,
        changes: flags.changes,
        metrics: flags.metrics,
        side_effects: flags["side-effects"],
        feel_judgment: flags.feel,
        checkpoint: flags.checkpoint,
      });
      console.log(JSON.stringify({ id: res.record.id, attempt: res.attempt, remaining_attempts: res.remaining_attempts, budget_reached: res.budget_reached }, null, 2));
      if (res.budget_reached) {
        console.error(`Attempt limit reached for ${res.record.id}. Stop iterating and review evidence with the creator before concluding with "ludic experiment-conclude ${res.record.id}".`);
      }
      break;
    }
    case "experiment-conclude": {
      const { record, updated_playtest } = concludeExperiment(dir, positional[1], {
        outcome: flags.outcome,
        decision: flags.decision,
        learning: flags.learning,
        proxy_vs_feel: flags["proxy-vs-feel"],
        verified_outcome: flags["verified-outcome"],
      });
      console.log(JSON.stringify({ experiment: record, ...(updated_playtest ? { updated_playtest_id: updated_playtest.id } : {}) }, null, 2));
      break;
    }
    case "decision": {
      const { record } = addDecision(dir, {
        title: flags.title,
        decision: flags.decision,
        alternatives: flags.alternatives,
        rationale: flags.rationale,
        status: flags.status,
        protection: flags.protection,
        supersedes: flags.supersedes,
      });
      console.log(JSON.stringify(record, null, 2));
      break;
    }
    case "build-stamp": {
      console.log(JSON.stringify(writeStamp(dir), null, 2));
      break;
    }
    case "checkpoint": {
      console.log(JSON.stringify(saveCheckpoint(dir, flags.label), null, 2));
      break;
    }
    case "checkpoint-list": {
      console.log(JSON.stringify(listCheckpoints(dir), null, 2));
      break;
    }
    case "checkpoint-restore": {
      if (!positional[1]) throw new Error('checkpoint-restore needs a checkpoint ID. Run "ludic checkpoint-list" to see them.');
      console.log(JSON.stringify(restoreCheckpoint(dir, positional[1]), null, 2));
      break;
    }
    case "playtest": {
      const { record } = addPlaytest(dir, {
        observer: flags.observer,
        testers: flags.testers ? Number(flags.testers) : 1,
        hypothesis: flags.hypothesis,
        findings: flags.findings,
        observations: flags.observation,
        diagnoses: flags.diagnosis,
        preferences: flags.preference,
        proposed_changes: flags["proposed-change"],
        scene: flags.scene,
        state_summary: flags.state,
        inputs: flags.inputs,
        moment_ref: flags.moment,
        expected_experience: flags.expected,
        verified_outcome: flags["verified-outcome"],
        contradicts_ai: Boolean(flags["contradicts-ai"]),
        played: describePlayedNow(dir),
      });
      console.log(JSON.stringify(record, null, 2));
      console.error(`Nobody has confirmed ${record.id} yet, so scorecards do not count it as human evidence. A person who watched confirms it in a terminal with "ludic playtest-confirm ${record.id}".`);
      break;
    }
    case "playtest-task": {
      const target = positional[1]
        ? positional[1]
        : {
            findings: flags.findings || "",
            observations: flags.observation,
            diagnoses: flags.diagnosis,
            preferences: flags.preference,
            proposed_changes: flags["proposed-change"],
            scene: flags.scene,
            state_summary: flags.state,
            inputs: flags.inputs,
            moment_ref: flags.moment,
            expected_experience: flags.expected,
          };
      const task = buildPlaytestTask(fs.existsSync(getStatePath(dir)) ? dir : null, target, {
        maxAttempts: flags["max-attempts"] ? Number(flags["max-attempts"]) : 3,
        isolatedVariable: flags.variable || "",
        extraContext: flags.context || "",
      });
      if (flags.json) console.log(JSON.stringify(task, null, 2));
      else console.log(task.task_prompt);
      break;
    }
    case "playtest-confirm": {
      const id = positional[1];
      if (!id) throw new Error('Say which playtest, for example "ludic playtest-confirm PT-001".');
      const pt = loadState(dir).playtests.find((p) => p.id === id);
      if (!pt) throw new Error(`There is no playtest ${id}.`);
      const question = [`${id}, watched by ${pt.observer}: ${pt.findings}`, "You confirm that people played and that this note says what they did. Scorecards then count it as human evidence."].join("\n");
      const { record } = confirmPlaytest(dir, id, await askPerson(question));
      console.log(JSON.stringify(record, null, 2));
      break;
    }
    case "backlog": {
      const { record } = addBacklogItem(dir, {
        title: flags.title,
        category: flags.category,
        priority: flags.priority,
        target_stage: flags["target-stage"] ? Number(flags["target-stage"]) : 8,
        rationale: flags.rationale,
      });
      console.log(JSON.stringify(record, null, 2));
      break;
    }
    case "backlog-update": {
      const { state, record } = updateBacklogItem(dir, positional[1], {
        title: flags.title,
        category: flags.category,
        priority: flags.priority,
        status: flags.status,
        target_stage: flags["target-stage"] ? Number(flags["target-stage"]) : undefined,
        rationale: flags.rationale,
        reason: flags.reason,
      });
      console.log(JSON.stringify(record, null, 2));
      if (flags.status === "promoted" && state.content?.frozen_at) console.error('The content list is frozen. Add this to it with "ludic content --title TEXT --reason TEXT".');
      break;
    }
    case "content": {
      const { record } = addContentItem(dir, {
        title: flags.title,
        tier: flags.tier,
        status: flags.status,
        paths: flags.path,
        reason: flags.reason,
        exemplar_ref: flags.exemplar,
        variation: flags.variation,
      });
      console.log(JSON.stringify(record, null, 2));
      break;
    }
    case "content-update": {
      const { record } = updateContentItem(dir, positional[1], {
        title: flags.title,
        tier: flags.tier,
        status: flags.status,
        paths: flags.path,
        reason: flags.reason,
        exemplar_ref: flags.exemplar,
        variation: flags.variation,
      });
      console.log(JSON.stringify(record, null, 2));
      break;
    }
    case "bar": {
      const view = describeBar(dir);
      process.stdout.write(flags.json ? `${JSON.stringify(view, null, 2)}\n` : renderBar(view));
      break;
    }
    case "bar-set": {
      const input = Object.fromEntries(["audience", "peak", "words", "against", "rewards", "comparison", "returns", "moment", "reason"].map((key) => [key, flags[key]]));
      const version = writeBar(dir, input, { confirmation: await confirm(askAboutBar(dir, input)) });
      console.log(flags.json ? JSON.stringify(version, null, 2) : [`Saved version ${version.version} of the bar in ludic/BAR.json.`, "", ...explainNumbers(version), "", '"ludic bar" shows the bar and the next step.'].join("\n"));
      break;
    }
    case "bar-test": {
      const confirmation = await confirm(askAboutTests(dir, positional[1], flags.reason));
      const { version, started, not_started: waiting } = startTests(dir, positional[1], { reason: flags.reason, confirmation });
      if (flags.json) console.log(JSON.stringify({ started, not_started: waiting }, null, 2));
      else {
        console.log(`Started ${started.map((t) => `${t.id} (${t.part})`).join(", ")}. Version ${version.version} of the bar judges ${started.length > 1 ? "them" : "it"}, whatever changes later.`);
        for (const t of started.filter((s) => s.changed_since)) console.log(changedLine(t.changed_since));
        for (const w of waiting) console.log(`Not started: ${w.part}. ${w.because}`);
        process.stdout.write(`\n${renderNext(describeBar(dir))}`);
      }
      break;
    }
    case "bar-player": {
      const id = positional[1];
      if (flags.class) {
        const confirmation = await confirm(askAboutAnswer(dir, id, flags.class));
        console.log(JSON.stringify(correctAnswer(dir, id, flags.class, { confirmation }), null, 2));
        break;
      }
      const res = recordPlayer(dir, id, { keeps: flags.keeps, why: flags.why, knew: flags.knew, knows_maker: flags["knows-maker"], minutes: flags.minutes, reason: flags.reason });
      console.log(JSON.stringify(res, null, 2));
      console.error(res.entered < res.planned ? `${res.entered} of ${res.planned} players have answered.` : "All players have answered. A person records the result with: ludic bar-result comparison");
      break;
    }
    case "bar-forget": {
      const { code, removed } = forgetPlayer(dir, positional[1]);
      console.log(removed ? `Took ${code} out of ${removed} place${removed === 1 ? "" : "s"} in ludic/BAR.json. The results keep their numbers.` : `ludic/BAR.json does not hold ${code}.`);
      break;
    }
    case "bar-result": {
      if (!positional[1]) throw new Error("Say which result: ludic bar-result comparison, returns or moment.");
      const test = recordResult(dir, positional[1], { confirmation: await confirm(askAboutResult(dir, positional[1])) });
      console.log(flags.json ? JSON.stringify(test, null, 2) : `Recorded ${test.id}: ${test.summary}.\n"ludic bar" shows the next step.`);
      break;
    }
    case "bar-override": {
      const record = overrideBar(dir, { reason: flags.reason, confirmation: await confirm(askAboutOverride(dir, flags.reason)) });
      console.log(JSON.stringify(record, null, 2));
      break;
    }
    case "style-check": {
      const { checkStyle } = await import("./style.mjs");
      const res = await checkStyle(dir, positional.slice(1));
      console.log(JSON.stringify(res, null, 2));
      if (res.status !== "passed") process.exitCode = 1;
      break;
    }
    case "assets-scan": {
      console.log(JSON.stringify(scanAssets(dir), null, 2));
      break;
    }
    case "asset-record": {
      const fields = Object.fromEntries(RECORD_FIELDS.map((key) => [key, flags[key.replace("_", "-")]]));
      const res = recordAsset(dir, positional.slice(1), fields);
      console.log(JSON.stringify(res, null, 2));
      if (res.approvals_cleared.length) console.error(`The approval was removed, because the file or the recorded facts changed: ${res.approvals_cleared.join(", ")}. A person has to approve again.`);
      if (res.rejections_kept.length) console.error(`Still rejected, because the files did not change: ${res.rejections_kept.join(", ")}. Replace them, or let a person approve them.`);
      if (res.records_kept_inside.length) console.error(`These keep their own records and are not part of the folder's record: ${res.records_kept_inside.join(", ")}.`);
      if (res.records_still_empty.length) console.error(`Of these, nobody has said yet where they came from: ${res.records_still_empty.join(", ")}. Use "ludic asset-record" with their names.`);
      break;
    }
    case "asset-approve": {
      const { observer, reason, reject } = flags;
      console.log(JSON.stringify(approveAsset(dir, positional.slice(1), { observer, reason, reject }), null, 2));
      break;
    }
    case "assets-check": {
      const res = checkAssets(dir, { release: Boolean(flags.release) });
      console.log(JSON.stringify(res, null, 2));
      if (res.status !== "passed") process.exitCode = 1;
      break;
    }
    case "credits": {
      const res = writeCredits(dir, loadState(dir).project.name);
      console.log(JSON.stringify(res, null, 2));
      const files = res.license_files_not_copied.map((f) => f.license_file);
      if (files.length) console.error(`Not copied into the notices, because it is not plain text: ${files.join(", ")}. Save the license as a .txt file and record that one with --license-file.`);
      break;
    }
    case "content-freeze": {
      const content = freezeContent(dir, listGameFiles(dir), flags.reason);
      console.log(`Frozen with ${content.items.length} items. "ludic scope-check" now reports files that none of them covers.`);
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
      const result = scoreProject(dir, input, { save: !flags["no-save"] });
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
    case "install": {
      const res = installLudic({
        target: flags.target || "antigravity",
        scope: flags.scope || "project",
        projectDir: dir,
        mcp: flags.mcp,
      });
      reportMcp(res);
      console.log(JSON.stringify(res, null, 2));
      break;
    }
    case "upgrade": {
      if (!fs.existsSync(dir)) throw new Error(`Folder not found: ${path.resolve(dir)}`);
      const scope = flags.scope || "project";
      checkInstallOptions({ target: flags.target, scope });
      const project = upgradeProject(dir);
      if (project.upgraded) {
        console.error(`Project records upgraded ${project.from} -> ${project.to}. Backup: ${project.backup}`);
        for (const step of project.steps) console.error(`- ${step.note}`);
        if (project.needs_evidence.length) console.error(`- These need evidence added: ${project.needs_evidence.join(", ")}`);
      } else {
        console.error(`Project records: ${project.reason}`);
      }
      if (fs.existsSync(getStatePath(dir))) mentionMissingBar(dir);
      const target = flags.target || findInstalledTargets({ scope, projectDir: dir });
      if (!target.length) console.error('No installed Ludic skill found here. Add one with "ludic install --target <tool>".');
      const res = target.length ? installLudic({ target, scope, projectDir: dir, mcp: flags.mcp }) : [];
      reportMcp(res);
      console.log(JSON.stringify(res, null, 2));
      break;
    }
    case "uninstall": {
      const res = uninstallLudic({ target: flags.target, scope: flags.scope || "project", projectDir: dir });
      if (!res.length) console.error("No installed Ludic found here, so nothing was removed.");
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
        unreal: flags.unreal,
      });
      console.log(JSON.stringify(res, null, 2));
      break;
    }
    case "export-model": {
      if (!positional[1]) throw new Error("export-model needs a .blend file.");
      const res = await exportModel(positional[1], { target: flags.target, out: flags.out, blender: flags.blender });
      console.log(JSON.stringify(res, null, 2));
      break;
    }
    case "check-model": {
      const file = positional[1];
      if (!file || !fs.existsSync(file)) throw new Error("check-model needs a model file that exists.");
      const limit = (name) => {
        if (flags[name] === undefined) return undefined;
        const value = Number(flags[name]);
        if (!(value > 0)) throw new Error(`--${name} must be a number above 0.`);
        return value;
      };
      const limits = {
        target: flags.target,
        maxTriangles: limit("max-triangles"),
        maxSize: limit("max-size"),
        maxTexture: limit("max-texture"),
      };
      const res = /\.blend$/i.test(file) ? await checkBlend(file, { blender: flags.blender, limits }) : checkModel(file, limits);
      console.log(JSON.stringify(res, null, 2));
      if (res.status !== "passed") process.exitCode = 1;
      break;
    }
    case "tuning-init": {
      const res = initTuningConfig(dir, {
        genre: flags.genre,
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
      const set = readValues(flags.set);
      if (!positional[1]) throw new Error("sim needs the path of a simulation file, for example sim.mjs");
      const simRes = await runProjectSimulation(positional[1], {
        projectDir: flags.dir,
        variant: flags.variant,
        set,
        runsPerPersona: flags.runs ? Number(flags.runs) : 50,
        maxSteps: flags["max-steps"] ? Number(flags["max-steps"]) : 500,
        seed: flags.seed ? Number(flags.seed) : 42,
        timeoutMs: flags.timeout === undefined ? undefined : Number(flags.timeout) * 1000,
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
    case "play": {
      const given = flags.steps;
      const steps = given === undefined ? [] : given.trim().startsWith("[") ? JSON.parse(given) : readJsonFile(given);
      const result = await playSteps(dir, {
        ...playOptions(flags),
        steps: Array.isArray(steps) ? steps : steps.steps,
        seed: flags.seed === undefined ? steps.seed : Number(flags.seed),
        look: flags.look,
      });
      finish(result, flags.out);
      break;
    }
    case "play-bots": {
      const result = await playBotsInGame(dir, {
        ...playOptions(flags),
        runs: flags.runs === undefined ? undefined : Number(flags.runs),
        seconds: flags.seconds === undefined ? undefined : Number(flags.seconds),
        run_seconds: flags["run-seconds"] === undefined ? undefined : Number(flags["run-seconds"]),
        seed: flags.seed === undefined ? undefined : Number(flags.seed),
        policies: flags.policies?.split(","),
      });
      finish(result, flags.out);
      break;
    }
    case "feel": {
      finish(await checkFeel(dir, { ...playOptions(flags), save: Boolean(flags.save) }), flags.out);
      break;
    }
    case "replay": {
      if (!positional[1]) throw new Error("replay needs the file of a recording, which you download in the game's overlay (F9).");
      finish(await replayInGame(dir, positional[1], { ...playOptions(flags), variant: undefined, against: flags.variant }), flags.out);
      break;
    }
    case "diagnose": {
      const query = positional.slice(1).join(" ");
      const res = diagnoseSymptom(query, {
        discipline: flags.discipline,
        id: flags.id,
        limit: flags.limit === undefined ? undefined : Number(flags.limit),
      });
      if (flags.json) console.log(JSON.stringify(res, null, 2));
      else console.log(formatDiagnosis(res));
      break;
    }
    case "vocab": {
      const query = positional.slice(1).join(" ");
      if (flags.index) {
        const res = buildVocabularyIndex();
        if (flags.json) console.log(JSON.stringify(res, null, 2));
        else console.log(formatVocabularyIndex(res));
        break;
      }
      if (flags.prompt) {
        const res = composeVocabPrompt(query, {
          dir,
          genre: flags.genre,
          dimension: flags.dimension,
          feeling: flags.feeling,
          stage: flags.stage === undefined ? undefined : Number(flags.stage),
          engine: flags.engine,
          platform: flags.platform,
          mode: flags.mode || "auto",
          limit: flags.limit === undefined ? undefined : Number(flags.limit),
        });
        if (flags.json) console.log(JSON.stringify(res, null, 2));
        else console.log(res.prompt_text);
        break;
      }
      const res = lookupVocabulary(query, {
        id: flags.id,
        domain: flags.domain,
        genre: flags.genre,
        dimension: flags.dimension,
        feeling: flags.feeling,
        stage: flags.stage === undefined ? undefined : Number(flags.stage),
        related: flags.related,
        explore: Boolean(flags.explore),
        limit: flags.limit === undefined ? undefined : Number(flags.limit),
      });
      if (flags.json) console.log(JSON.stringify(res, null, 2));
      else console.log(formatVocabulary(res));
      break;
    }
    case "prompt": {
      const query = positional.slice(1).join(" ");
      const res = composeVocabPrompt(query, {
        dir,
        genre: flags.genre,
        dimension: flags.dimension,
        feeling: flags.feeling,
        stage: flags.stage === undefined ? undefined : Number(flags.stage),
        engine: flags.engine,
        platform: flags.platform,
        mode: flags.mode || "auto",
        limit: flags.limit === undefined ? undefined : Number(flags.limit),
      });
      if (flags.json) console.log(JSON.stringify(res, null, 2));
      else console.log(res.prompt_text);
      break;
    }
    case "verify-play": {
      const result = await verifyPlayability(dir, {
        ...playOptions(flags),
        spec: flags.spec,
        seed: flags.seed === undefined ? undefined : Number(flags.seed),
      });
      finish(result, flags.out);
      break;
    }
    case "compare": {
      let result;
      const parseMaybeJson = (raw) => (raw.trim().startsWith("[") || raw.trim().startsWith("{") ? JSON.parse(raw) : readJsonFile(raw));
      if (flags.before || flags.after) {
        if (!flags.before || !flags.after) throw new Error("Image comparison requires both --before and --after.");
        result = await compareImagePairs(dir, {
          before: flags.before,
          after: flags.after,
          labelA: flags["label-a"] || "Before",
          labelB: flags["label-b"] || "After",
          title: flags.title || "Visual Image Comparison",
          evidenceKind: flags["evidence-kind"] || "concept_art",
          establishes: flags.establishes ?? null,
          doesNotEstablish: flags["does-not-establish"] ?? null,
        });
      } else if (flags.takes && !flags.steps) {
        const parsedTakes = parseMaybeJson(flags.takes);
        const takesList = Array.isArray(parsedTakes) ? parsedTakes : parsedTakes.takes;
        result = await compareSequences(dir, {
          takes: takesList,
          fps: flags.fps === undefined ? (parsedTakes.fps ?? 12) : Number(flags.fps),
          frameLabels: Array.isArray(parsedTakes?.frame_labels) ? parsedTakes.frame_labels : null,
          title: flags.title || parsedTakes?.title || "Motion Sketch Comparison",
          evidenceKind: flags["evidence-kind"] || parsedTakes?.evidence_kind || "motion_sketch",
          establishes: flags.establishes ?? parsedTakes?.establishes ?? null,
          doesNotEstablish: flags["does-not-establish"] ?? parsedTakes?.does_not_establish ?? null,
        });
      } else {
        const given = flags.steps;
        if (!given) throw new Error("compare needs --steps FILE|JSON, --takes FILE|JSON (for frame sequences), or --before IMG --after IMG.");
        const parsed = parseMaybeJson(given);
        const steps = Array.isArray(parsed) ? parsed : parsed.steps;
        let takesList = null;
        if (flags.takes) {
          const parsedTakes = parseMaybeJson(flags.takes);
          takesList = Array.isArray(parsedTakes) ? parsedTakes : parsedTakes.takes;
        }
        result = await compareRuns(dir, {
          page: flags.page,
          window: Boolean(flags.window),
          serve: flags.serve,
          steps,
          takes: takesList,
          seed: flags.seed === undefined ? (parsed.seed ?? 7) : Number(flags.seed),
          fps: flags.fps === undefined ? 6 : Number(flags.fps),
          variantA: flags["variant-a"] ?? null,
          variantB: flags["variant-b"] ?? null,
          setA: flags["set-a"] ? readValues(flags["set-a"]) : null,
          setB: flags["set-b"] ? readValues(flags["set-b"]) : null,
          labelA: flags["label-a"] ?? null,
          labelB: flags["label-b"] ?? null,
          title: flags.title || "Controlled Before/After Comparison",
          evidenceKind: flags["evidence-kind"] || "scripted_capture",
          establishes: flags.establishes ?? null,
          doesNotEstablish: flags["does-not-establish"] ?? null,
        });
      }
      const outJson = JSON.stringify(result, null, 2);
      if (flags.out) fs.writeFileSync(path.resolve(flags.out), `${outJson}\n`, "utf8");
      console.log(outJson);
      break;
    }
    case "spend": {
      console.log(JSON.stringify(spendStatus(dir), null, 2));
      break;
    }
    case "spend-cap": {
      if (flags.limit === undefined) throw new Error("spend-cap requires --limit USD.");
      const confirmation = await confirm(askAboutSpendCap(dir, {
        limitUsd: flags.limit,
        perJobUsd: flags["per-job"],
        reason: flags.reason,
      }));
      console.log(JSON.stringify(setSpendCap(dir, {
        limitUsd: flags.limit,
        perJobUsd: flags["per-job"] ?? null,
        reason: flags.reason || "",
        confirmation,
      }), null, 2));
      break;
    }
    case "spend-plan": {
      if (flags.estimate === undefined) throw new Error("spend-plan requires --estimate USD.");
      const settings = flags.settings ? (flags.settings.trim().startsWith("{") ? JSON.parse(flags.settings) : readJsonFile(flags.settings)) : {};
      console.log(JSON.stringify(planGeneration(dir, {
        asset: flags.asset,
        purpose: flags.purpose,
        stage: flags.stage || "asset",
        provider: flags.provider,
        model: flags.model,
        estimateUsd: flags.estimate,
        inputs: flags.input || [],
        settings,
        nextTest: flags["next-test"] || "",
        rights: flags.rights || "unverified",
      }), null, 2));
      break;
    }
    case "spend-reserve": {
      if (!positional[1]) throw new Error("spend-reserve requires a job ID (e.g. GEN-001).");
      console.log(JSON.stringify(reserveGeneration(dir, positional[1], { requestId: flags["request-id"] ?? null }), null, 2));
      break;
    }
    case "spend-settle": {
      if (!positional[1]) throw new Error("spend-settle requires a job ID (e.g. GEN-001).");
      console.log(JSON.stringify(settleGeneration(dir, positional[1], {
        status: flags.status,
        billedUsd: flags.billed ?? null,
        localFile: flags["local-file"] ?? null,
        outcome: flags.outcome || "",
      }), null, 2));
      break;
    }
    case "playtest-analyze": {
      const bundle = readJsonFile(positional[1]);
      const genre = flags.genre || (fs.existsSync(getStatePath(dir)) ? loadState(dir).project?.genre : undefined);
      const analysis = analyzePlaytestBundle(bundle, { genre });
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
      const hint = res.record && mentionUncounted(dir);
      if (hint) console.error(hint);
      break;
    }
    case "studio": {
      const srv = createStudioServer({
        projectDir: dir,
        port: flags.port !== undefined ? Number(flags.port) : 4173,
        host: flags.host || "127.0.0.1",
        allowRemote: Boolean(flags["allow-remote"]),
        gamePort: flags["game-port"] !== undefined ? Number(flags["game-port"]) : undefined,
        gameOrigins: (flags["game-origin"] || []).flatMap((v) => v.split(",")),
        serve: flags.serve || [],
        sharedState: Boolean(flags["shared-state"]),
        onRefusedGame: (origin) =>
          console.log(`A page at ${origin} tried to send play data and was refused. If it is your game, restart Studio with --game-origin ${origin}`),
      });
      const started = await srv.start();
      console.log(`Ludic Studio running at ${started.openUrls.join(" or ")} (project: ${path.resolve(dir)})`);
      if (srv.remote) console.log("Anyone with a full address can view and change this project. Traffic is not encrypted, so use a network you trust.");
      console.log("Press Ctrl+C to stop.");
      for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, async () => {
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
