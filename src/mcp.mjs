/**
 * Ludic Zero-Dependency MCP Server (Model Context Protocol over JSON-RPC 2.0 stdio).
 * Exposes structured tools for lifecycle state, probes, scope checks, scorecards,
 * playtest telemetry, bot simulation, tuning diffs, scaffolds, and handbook lookup.
 */

import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { describeBuild, describePlayedNow, findOlderEvidence } from "./build-info.mjs";
import { listCheckpoints, restoreCheckpoint, saveCheckpoint } from "./checkpoint.mjs";
import {
  addExperiment,
  addPlaytest,
  checkDrift,
  concludeExperiment,
  getLudicVersion,
  getStatePath,
  loadState,
  recordExperimentAttempt,
} from "./state.mjs";
import { addIntentCommitment, checkIntentConflicts, getProjectIntent, setProjectIntent, updateIntentCommitment } from "./intent.mjs";
import { buildPlaytestTask } from "./playtest-loop.mjs";
import { checkScopeCreep, probeGameProject } from "./probe.mjs";
import { scoreProject } from "./score-project.mjs";
import { analyzePlaytestBundle, ingestPlaytestBundle } from "./telemetry.mjs";
import { runProjectSimulation } from "./project-sim.mjs";
import { diffVariants, loadTuningConfig } from "./tuning.mjs";
import { SCAFFOLD_TEMPLATES, scaffoldToy } from "./scaffold.mjs";
import { parseFrontmatter } from "./handbook.mjs";
import { findMomentPicture, listMoments } from "./moments.mjs";
import { barLines } from "./bar.mjs";
import { openPlay } from "./play-host.mjs";
import { checkFeel, playBotsInGame } from "./play-checks.mjs";
import { verifyPlayability } from "./playability.mjs";
import { compareImagePairs, compareRuns, compareSequences } from "./compare.mjs";
import { diagnoseSymptom } from "./diagnose.mjs";
import { lookupVocabulary, composeVocabPrompt, buildVocabularyIndex } from "./vocab.mjs";
import { planGeneration, spendStatus } from "./spend.mjs";
import { setVerticalSlice, verticalSliceSummary } from "./vertical-slice.mjs";
import { describeTaste } from "./taste.mjs";
import { addGap, listGaps } from "./gaps.mjs";
import { addRule, checkRules, linkCheck, listRules, rulesSummary } from "./rules.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const NUMBERS = { type: "object", additionalProperties: { type: "number" } };
const PLAY_STEP = {
  type: "object",
  description:
    'One step: { "frames": 30, "inputs": { "move": 1 } }, or { "until": "end" | "win" | "fail" | { "state": "x", "at_least": 240 }, "max_frames": 600, "inputs": {...} }, or real keys { "keys": ["ArrowRight"], "ms": 500 }. One frame is 1/60 s. The game stands still between steps.',
  properties: {
    frames: { type: "integer" },
    until: { description: "\"end\" (a win or a failure, whichever comes first), \"win\", \"fail\", the name of an event, or { state, equals | at_least | at_most }" },
    max_frames: { type: "integer" },
    inputs: NUMBERS,
    keys: { type: "array", items: { type: "string" } },
    ms: { type: "number" },
  },
};

const PLAY_TOOLS = [
  {
    name: "ludic_play_start",
    description: "Open the project's real web game in a browser that Ludic controls, paused at the start of the level. Returns the actions it knows, its state and a picture. Play by a program always counts as a bot's.",
    inputSchema: {
      type: "object",
      properties: {
        dir: { type: "string", description: "Project directory path" },
        page: { type: "string", description: "The page to open, if it is not index.html, such as dist/index.html" },
        seed: { type: "integer" },
        variant: { type: "string" },
        set: { ...NUMBERS, description: "Values to try, by parameter name" },
        window: { type: "boolean", description: "Show the browser to the user" },
      },
    },
  },
  {
    name: "ludic_play",
    description: "Play steps in the game that ludic_play_start opened. Returns for each step whether it was reached, the state after it and the events that happened, and one picture of the end.",
    inputSchema: {
      type: "object",
      properties: { steps: { type: "array", items: PLAY_STEP }, look: { type: "boolean", description: "Return a picture after the last step. Default true." } },
      required: ["steps"],
    },
  },
  { name: "ludic_play_look", description: "See the game as it is now: a picture and its state.", inputSchema: { type: "object", properties: {} } },
  {
    name: "ludic_play_change",
    description: "Change values or the variant in the open game without losing its state, or start the level again. Nothing is saved in the tuning file.",
    inputSchema: {
      type: "object",
      properties: { set: { ...NUMBERS, description: "Values by parameter name" }, variant: { type: "string" }, restart: { type: "boolean" }, seed: { type: "integer" } },
    },
  },
  { name: "ludic_play_events", description: "Read the play data of the open game: attempts, wins, failures, errors, frame times.", inputSchema: { type: "object", properties: { from: { type: "integer", description: "Leave out this many of the first events" } } } },
  {
    name: "ludic_moments",
    description: "List the pictures and states that were saved at wins, failures and hesitations, newest first, from play by people and by programs. Returns the picture of the one you name, or of the newest.",
    inputSchema: { type: "object", properties: { dir: { type: "string" }, file: { type: "string", description: "The file of a moment from an earlier list" }, limit: { type: "integer", description: "Default 10" } } },
  },
  { name: "ludic_play_stop", description: "Close the game that ludic_play_start opened.", inputSchema: { type: "object", properties: {} } },
  {
    name: "ludic_play_bots",
    description: "Let bots play the real web game. Tells whether it can be won, how, and which inputs crash it.",
    inputSchema: {
      type: "object",
      properties: { dir: { type: "string" }, page: { type: "string" }, variant: { type: "string" }, set: NUMBERS, runs: { type: "integer" }, seconds: { type: "number", description: "How long the searching bot may look for a way to win" }, run_seconds: { type: "number", description: "How long one try may last in the game. 60 unless you say otherwise" }, seed: { type: "integer" }, policies: { type: "array", items: { type: "string" }, description: "random, search, or the names of bots the game gives runGame(). All of them unless you say otherwise" } },
    },
  },
  {
    name: "ludic_feel",
    description: "Measure how the real web game answers to inputs (frames to motion, jump height and time, stopping distance, retry time) and compare that with the saved numbers.",
    inputSchema: { type: "object", properties: { dir: { type: "string" }, page: { type: "string" }, variant: { type: "string" }, set: NUMBERS, save: { type: "boolean", description: "Keep these numbers as the ones to compare with" } } },
  },
  {
    name: "ludic_verify_play",
    description: "Verify proof of playability on the real web game: reproducible starting state, intended vs. alternative input divergence (detecting scripted/hardcoded behavior), and optional failure recovery.",
    inputSchema: {
      type: "object",
      properties: {
        dir: { type: "string" },
        page: { type: "string" },
        seed: { type: "integer" },
        variant: { type: "string" },
        set: NUMBERS,
        spec: { type: "object", description: "Optional playability spec with intended, alternative, and recovery step sequences" },
        spec_file: { type: "string", description: "Optional path to a playability JSON spec" },
      },
    },
  },
  {
    name: "ludic_compare",
    description: "Run controlled 2..N matched captures on a live web game, compare two static images, or compare multi-frame motion sketch sequences from any engine/tool with synchronized playback, pixel/state diffs, and an HTML viewer (LUDIC-M17, LUDIC-M19).",
    inputSchema: {
      type: "object",
      properties: {
        dir: { type: "string" },
        page: { type: "string" },
        seed: { type: "integer" },
        steps: { type: "array", items: PLAY_STEP },
        takes: {
          type: "array",
          description: "2..N takes: either live run specs ({ label, variant, set, notes }) when paired with steps, or frame sequence specs ({ label, frames: [...], dir, conditions, notes }) for engine-agnostic motion sketches.",
          items: { type: "object" },
        },
        fps: { type: "number", description: "Playback frames per second for multi-frame viewers" },
        frame_labels: { type: "array", items: { type: "string" }, description: "Optional labels per frame in sequence comparisons" },
        variant_a: { type: "string" },
        variant_b: { type: "string" },
        set_a: NUMBERS,
        set_b: NUMBERS,
        before: { type: "string", description: "Path to before image when comparing two static images" },
        after: { type: "string", description: "Path to after image when comparing two static images" },
        title: { type: "string" },
        evidence_kind: { type: "string", description: "Provenance label: concept_art, motion_sketch, motion_reference, offline_render, scripted_capture, live_gameplay_capture, or playable_build" },
        establishes: { type: "string", description: "Explicit statement of what this comparison establishes" },
        does_not_establish: { type: "string", description: "Explicit statement of what remains unvalidated" },
      },
    },
  },
];

const SCENE_PROMPT_OPTIONS = {
  platform: { type: "string", description: "Target platform, for example browser" },
  scene: { type: "string", description: "For prompt composition, infer from the brief (auto), specify a recipe such as world, use list for available recipes and targets, or off for vocabulary only" },
  target: { type: "string", description: "One or two visual target keys, for example harbor,street. Use none to omit atlas references." },
  minutes: { type: "integer", minimum: 1, description: "Optional work budget in minutes, independent of shot duration" },
};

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
    name: "ludic_taste",
    description: "Read what the owner likes and dislikes in games, in their own words, and whether you may decide small taste questions. Read it before you propose or judge anything. Only the owner can confirm entries, in their terminal.",
    inputSchema: {
      type: "object",
      properties: { about: { type: "string", description: "Only this topic, such as feel, look, sound" }, all: { type: "boolean" } },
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
    description: "Find scope creep: production work that is too early (Stages 1-4), and features or files that are not on the content list (Stages 5-9), with finished and remaining content.",
    inputSchema: {
      type: "object",
      properties: { dir: { type: "string", description: "Project directory path" } },
      required: ["dir"],
    },
  },
  {
    name: "ludic_evaluate_scorecard",
    description: "Evaluate a 10-dimension Ludic Scorecard, and save the result in the project records when dir is a Ludic project.",
    inputSchema: {
      type: "object",
      properties: {
        scorecard: { type: "object", description: "Ludic scorecard payload" },
        dir: { type: "string", description: "Project directory path, so the result names the game version" },
        save: { type: "boolean", description: "False only shows the score, as an audit should. Default: true" },
      },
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
        dir: { type: "string", description: "Project whose tuning file to use. Default: the one the module is in." },
        variant: { type: "string", description: "Tuning variant to play. Default: the active one." },
        set: { type: "object", description: "Tuning values to change for this run only, such as {\"jumpVelocity\": 400}." },
        timeout_seconds: { type: "number", description: "Stop the simulation after this long. Default 60." },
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
    description: "Create a Stage 4 greybox interactive toy starter. web-racing, web-platformer and web-top-down-3d are 3D browser starters on three.js and Rapier (LUDIC-M20). The Unreal ones are 3D and need Unreal Engine 5 on this computer.",
    inputSchema: {
      type: "object",
      properties: {
        dir: { type: "string" },
        template: { type: "string", enum: SCAFFOLD_TEMPLATES },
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
  {
    name: "ludic_diagnose",
    description: "Search the Ludic Diagnostic Field Guide (LUDIC-M13) by plain-English symptom description, craft discipline, or symptom ID (SYM-XX).",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Plain-English description of what feels or looks wrong" },
        discipline: { type: "string", description: "Optional discipline filter (e.g. Movement, Camera, Audio)" },
        id: { type: "string", description: "Exact symptom ID such as SYM-04" },
        limit: { type: "integer", description: "Maximum results (default 5)" },
      },
    },
  },
  {
    name: "ludic_vocab",
    description: "Translate plain-English intent or craft terms into decision-oriented Ludic vocabulary (LUDIC-V00..V07), explore unknown possibilities by feeling/genre/dimension/stage, inspect related concept graphs, and surface context-specific misfit warnings without loading the full handbook.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Plain-English description of desired experience, mechanic, or technical term/alias" },
        id: { type: "string", description: "Exact vocabulary ID such as VOC-001 or VOC-031" },
        domain: { type: "string", description: "Optional domain filter (e.g. Controls, Combat, Decisions, Progression, AI, Feel, Visual)" },
        genre: { type: "string", description: "Optional genre context (e.g. puzzle, platformer, cozy, tactics, roguelite, stealth, narrative)" },
        dimension: { type: "string", enum: ["2d", "3d"], description: "Optional game dimension context to filter possibilities and flag 2D/3D misfits" },
        feeling: { type: "string", description: "Optional target feeling (e.g. clever, tense, relaxed, powerful, curious, strategic, precise, creative, connected, delighted)" },
        stage: { type: "integer", description: "Optional Ludic lifecycle stage (1..9) to flag premature techniques" },
        related: { type: "string", description: "Explore directly connected concepts around a VOC-XXX ID" },
        explore: { type: "boolean", description: "Explore tailored possibilities and inapplicable guardrails for the given profile" },
        index: { type: "boolean", description: "Return a one-line-per-entry index of the whole vocabulary to choose from by meaning (best for feelings and complaints); then open picks by id" },
        as_prompt: { type: "boolean", description: "When true, compose a concise copy-ready AI prompt with matched terms as leads" },
        ...SCENE_PROMPT_OPTIONS,
        mode: { type: "string", enum: ["auto", "build", "diagnose", "audit", "learn"], description: "Prompt framing mode when as_prompt is true (default auto)" },
        engine: { type: "string", description: "Optional engine name (auto-pulled from ludic/STATE.json when dir is provided)" },
        dir: { type: "string", description: "Optional project directory for read-only genre/engine/stage auto-pull when as_prompt is true" },
        limit: { type: "integer", description: "Maximum results (default 5 for search, 6 for explore, 3 for prompt)" },
      },
    },
  },
  {
    name: "ludic_gap_add",
    description: "Note something the creator asked for that Ludic's proven-tools catalog (LUDIC-M20) or its spellbook could not answer. Write a short generic need such as 'jetpack flight physics', never the creator's words or details of their game. It stays on the creator's computer; only the person can send it to Ludic, with 'ludic gap-send' in their own terminal, so tell them that command.",
    inputSchema: {
      type: "object",
      properties: {
        need: { type: "string", description: "What is missing, in general terms, under 100 characters" },
        platform: { type: "string", enum: ["browser", "phone", "computer", "console", "vr", "any"], description: "Where people will play the game" },
        kind: { type: "string", enum: ["tool", "spell"], description: "tool: no proven library in the catalog; spell: no spellbook entry" },
        found_name: { type: "string", description: "A candidate tool found while helping, if any" },
        found_url: { type: "string", description: "Its address" },
        found_license: { type: "string", description: "Its license, as read from its LICENSE file" },
      },
      required: ["need"],
    },
  },
  {
    name: "ludic_gaps",
    description: "List the gaps noted on this computer (things the catalog or spellbook could not answer), read-only.",
    inputSchema: { type: "object", properties: { all: { type: "boolean", description: "Include gaps already sent" } } },
  },
  {
    name: "ludic_rules",
    description: "List the creator's rules for this game (ludic/RULES.json, LUDIC-M23): each sentence they said about how the game must behave, in their words, whether they confirmed it, its check and the last check result. Read-only; runs nothing.",
    inputSchema: { type: "object", properties: { dir: { type: "string" }, all: { type: "boolean", description: "Include rules the creator removed" } } },
  },
  {
    name: "ludic_rule_add",
    description: "Record one rule the creator just stated about how their game must behave, copied verbatim from what they said: never summarise, tidy, merge or invent words, and never record your own idea as a rule. One sentence per rule. It waits until the creator confirms it in their own terminal, so tell them right away to run the 'ludic rule-confirm' command this returns. Then write a node test against the game's rules code and link it with ludic_rule_link.",
    inputSchema: {
      type: "object",
      properties: {
        dir: { type: "string" },
        words: { type: "string", description: "The creator's exact words for this one rule" },
        check: { type: "string", description: "Optional: the test that checks it, as path/to/file.test.mjs#test name or just the file, inside the game folder" },
      },
      required: ["words"],
    },
  },
  {
    name: "ludic_rule_link",
    description: "Tie a creator's rule to the node test that checks it (path/to/file.test.mjs#test name, or just the file). The earlier check stays in the rule's history. Never link a weaker test to make a failing rule pass: fix the game instead.",
    inputSchema: {
      type: "object",
      properties: { dir: { type: "string" }, id: { type: "string", description: "RULE-001" }, check: { type: "string" } },
      required: ["id", "check"],
    },
  },
  {
    name: "ludic_rules_check",
    description: "Run every creator rule's check with node --test in the game and report each as passed, failed, missing, skipped, timed out or unchecked. ok is false when a confirmed rule is not kept. Run it after every change to the game's rules or physics, and before a blind round.",
    inputSchema: {
      type: "object",
      properties: {
        dir: { type: "string" },
        ids: { type: "array", items: { type: "string" }, description: "Only these rules" },
        timeout_seconds: { type: "number", description: "Per check (default 120)" },
      },
    },
  },
  {
    name: "ludic_prompt",
    description: "Draft a read-only game prompt from plain English and project context. World briefs include visual targets, an original playable route and checks. Use scene=list to browse the catalog.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Plain-English description of what the creator wants or what feels wrong" },
        ...SCENE_PROMPT_OPTIONS,
        dir: { type: "string", description: "Optional project directory for read-only genre/engine/stage auto-pull" },
        genre: { type: "string", description: "Optional genre override" },
        dimension: { type: "string", enum: ["2d", "3d"], description: "Optional 2D/3D context" },
        feeling: { type: "string", description: "Optional target feeling" },
        stage: { type: "integer", description: "Optional Ludic lifecycle stage (1..9) override" },
        engine: { type: "string", description: "Optional engine override" },
        mode: { type: "string", enum: ["auto", "build", "diagnose", "audit", "learn"], description: "Prompt framing mode (default auto)" },
        limit: { type: "integer", description: "Maximum matched craft terms to include (default 3)" },
      },
      anyOf: [{ required: ["query"] }, { properties: { scene: { const: "list" } }, required: ["scene"] }],
    },
  },
  {
    name: "ludic_spend_status",
    description: "Read the project's external AI generation spend cap ($0 default), billed total, reserved headroom, and cache reuse summary (creates no files if unused).",
    inputSchema: {
      type: "object",
      properties: { dir: { type: "string", description: "Project directory path" } },
    },
  },
  {
    name: "ludic_spend_plan",
    description: "Plan and estimate a proposed AI asset generation job, check SHA-256 input cache reuse, and verify spend cap headroom without reserving or spending.",
    inputSchema: {
      type: "object",
      properties: {
        dir: { type: "string" },
        asset: { type: "string" },
        purpose: { type: "string" },
        stage: { type: "string", enum: ["concept", "reference", "asset", "batch"] },
        provider: { type: "string" },
        model: { type: "string" },
        estimate_usd: { type: "number" },
        inputs: { type: "array", items: { type: "string" } },
        settings: { type: "object" },
        next_test: { type: "string" },
        rights: { type: "string" },
      },
      required: ["asset", "purpose", "provider", "model", "estimate_usd"],
    },
  },
  {
    name: "ludic_intent",
    description: "Read, update, or check conflicts against the project's creative intent: hook, riskiest assumption, target player experience, protected commitments, intentional departures/friction, negotiable areas, and explicit non-goals.",
    inputSchema: {
      type: "object",
      properties: {
        dir: { type: "string" },
        action: { type: "string", enum: ["get", "set", "add", "update", "check"], description: "Default 'get'" },
        id: { type: "string", description: "Commitment ID (INT-XXX) for action='update'" },
        hook: { type: "string", description: "One line: what makes the game worth trying. Also written into VISION.md" },
        riskiest_assumption: { type: "string", description: "The assumption most likely to sink the game, saved in the handoff" },
        player_experience: { type: "string" },
        emotional_arc: { type: "string" },
        anti_feelings: { type: "array", items: { type: "string" } },
        not_this_game: { type: "array", items: { type: "string" } },
        title: { type: "string" },
        statement: { type: "string" },
        kind: { type: "string", enum: ["pillar", "intentional_departure", "non_goal", "open_exploration"] },
        status: { type: "string", enum: ["protected", "negotiable", "unresolved", "revised"] },
        rationale: { type: "string" },
        not_a_bug_note: { type: "string" },
        reason: { type: "string" },
        proposal: { type: "string", description: "Proposed change text for action='check'" },
        append: { type: "boolean" },
      },
    },
  },
  {
    name: "ludic_slice",
    description: "Read or define the project's living exemplar / vertical slice (LUDIC-M16): 4-axis readiness, experiential & technical criteria, invariants, meaningful variation axes, and rejected alternatives.",
    inputSchema: {
      type: "object",
      properties: {
        dir: { type: "string" },
        name: { type: "string" },
        kind: { type: "string" },
        notes: { type: "string" },
        experiential_criteria: { type: "array", items: { type: "string" } },
        technical_criteria: { type: "array", items: { type: "string" } },
        invariants: { type: "array", items: { type: "string" } },
        variation_axes: { type: "array", items: { type: "string" } },
        rejected_alternatives: { type: "array", items: { type: "object" } },
        reference_paths: { type: "array", items: { type: "string" } },
        append: { type: "boolean" },
      },
    },
  },
  {
    name: "ludic_playtest_note",
    description: "Record a structured playtest observation with reproducible context and separated layers (direct observations, possible diagnoses, subjective preferences, proposed changes). Still requires human confirmation via ludic playtest-confirm before scorecards count it.",
    inputSchema: {
      type: "object",
      properties: {
        dir: { type: "string" },
        observer: { type: "string" },
        testers: { type: "integer" },
        hypothesis: { type: "string" },
        findings: { type: "string" },
        observations: { type: "array", items: { type: "string" } },
        diagnoses: { type: "array", items: { type: "string" } },
        preferences: { type: "array", items: { type: "string" } },
        proposed_changes: { type: "array", items: { type: "string" } },
        scene: { type: "string" },
        state_summary: { type: "string" },
        inputs: { type: "string" },
        moment_ref: { type: "string" },
        expected_experience: { type: "string" },
        contradicts_ai: { type: "boolean" },
      },
      required: ["observer"],
    },
  },
  {
    name: "ludic_playtest_task",
    description: "Turn a logged playtest (PT-XXX) or plain-English playtest observation into a concrete, scoped, bounded AI task brief with diagnostic leads, creative-intent conflict checks, exemplar invariants, attempt caps, and regression gates.",
    inputSchema: {
      type: "object",
      properties: {
        dir: { type: "string" },
        playtest_id: { type: "string", description: "Existing playtest ID such as PT-001" },
        findings: { type: "string", description: "Ad-hoc plain-English observation if playtest_id is omitted" },
        observations: { type: "array", items: { type: "string" } },
        diagnoses: { type: "array", items: { type: "string" } },
        preferences: { type: "array", items: { type: "string" } },
        proposed_changes: { type: "array", items: { type: "string" } },
        scene: { type: "string" },
        state_summary: { type: "string" },
        inputs: { type: "string" },
        moment_ref: { type: "string" },
        expected_experience: { type: "string" },
        max_attempts: { type: "integer" },
        isolated_variable: { type: "string" },
        extra_context: { type: "string" },
      },
    },
  },
  {
    name: "ludic_experiment",
    description: "Create a bounded Ludic Lab experiment, log an attempt (enforcing max_attempts), or conclude it (keep, revert, or reject_proxy_mismatch when metrics improve while feel worsens).",
    inputSchema: {
      type: "object",
      properties: {
        dir: { type: "string" },
        action: { type: "string", enum: ["create", "attempt", "conclude"], description: "Default 'create'" },
        id: { type: "string", description: "Experiment ID (EXP-XXX) for attempt/conclude" },
        hypothesis: { type: "string" },
        assumption: { type: "string" },
        variants: { type: "array", items: { type: "string" } },
        success_criteria: { type: "string" },
        playtest_ref: { type: "string" },
        baseline_checkpoint: { type: "string" },
        isolated_variable: { type: "string" },
        max_attempts: { type: "integer" },
        stop_condition: { type: "string" },
        regression_checks: { type: "array", items: { type: "string" } },
        summary: { type: "string" },
        changes: { type: "string" },
        metrics: { type: "string" },
        side_effects: { type: "string" },
        feel_judgment: { type: "string" },
        checkpoint: { type: "string" },
        outcome: { type: "string" },
        decision: { type: "string", enum: ["keep", "revert", "reject_proxy_mismatch", "iterate", "pivot"] },
        learning: { type: "string" },
        proxy_vs_feel: { type: "string", enum: ["aligned", "proxy_up_feel_down", "feel_up_proxy_flat"] },
        verified_outcome: { type: "string" },
      },
    },
  },
  {
    name: "ludic_checkpoint",
    description: "Save, list, or restore reversible Git checkpoints before and after bounded game changes.",
    inputSchema: {
      type: "object",
      properties: {
        dir: { type: "string" },
        action: { type: "string", enum: ["save", "list", "restore"], description: "Default 'list'" },
        label: { type: "string" },
        id: { type: "string" },
      },
    },
  },
  ...PLAY_TOOLS,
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

/** The game that an agent is playing. One at a time, and closed when nobody used it for a while. */
const IDLE_MS = 15 * 60_000;
let open = null;

async function closePlay() {
  const host = open?.host;
  clearTimeout(open?.timer);
  open = null;
  await host?.close();
}

function inPlay() {
  if (!open) throw new Error("No game is open. Call ludic_play_start first.");
  clearTimeout(open.timer);
  open.timer = setTimeout(closePlay, IDLE_MS);
  open.timer.unref();
  return open.host;
}

/** A result with a picture, which the agent sees as an image and not as text. */
const withPicture = (data, seen) => ({ data: seen ? { ...data, picture: seen.picture } : data, image: seen ? { type: "image", data: seen.data, mimeType: seen.mimeType } : null });

let playQueue = Promise.resolve();
/** One after another, because all of them use the same game. */
function inTurn(work) {
  const done = playQueue.then(work);
  playQueue = done.catch(() => {});
  return done;
}

const playTool = (name, args, dir) => inTurn(() => runPlayTool(name, args, dir));

async function runPlayTool(name, args, dir) {
  if (name === "ludic_play_start") {
    await closePlay();
    const host = await openPlay(dir, { page: args.page, seed: args.seed, variant: args.variant, values: args.set, window: args.window === true });
    open = { host, timer: null };
    inPlay();
    return withPicture({ ...(await host.describe()), errors: host.errors() }, await host.look("start"));
  }
  if (name === "ludic_play_stop") {
    let lost = null;
    try {
      await open?.host.settle();
    } catch (err) {
      lost = `The last play data may be missing: ${err.message}`;
    } finally {
      await closePlay();
    }
    return withPicture({ closed: true, ...(lost ? { note: lost } : {}) });
  }
  if (name === "ludic_play_bots") return withPicture(await playBotsInGame(dir, { ...args, values: args.set }));
  if (name === "ludic_feel") return withPicture(await checkFeel(dir, { page: args.page, variant: args.variant, values: args.set, save: args.save === true }));
  if (name === "ludic_verify_play") {
    return withPicture(await verifyPlayability(dir, { page: args.page, seed: args.seed, variant: args.variant, values: args.set, spec: args.spec, specFile: args.spec_file }));
  }
  if (name === "ludic_compare") {
    if (args.before || args.after) {
      return withPicture(await compareImagePairs(dir, {
        before: args.before,
        after: args.after,
        title: args.title,
        evidenceKind: args.evidence_kind || "concept_art",
        establishes: args.establishes ?? null,
        doesNotEstablish: args.does_not_establish ?? null,
      }));
    }
    if (Array.isArray(args.takes) && !args.steps) {
      return withPicture(await compareSequences(dir, {
        takes: args.takes,
        fps: args.fps ?? 12,
        frameLabels: args.frame_labels ?? null,
        title: args.title || "Motion Sketch Comparison",
        evidenceKind: args.evidence_kind || "motion_sketch",
        establishes: args.establishes ?? null,
        doesNotEstablish: args.does_not_establish ?? null,
      }));
    }
    return withPicture(await compareRuns(dir, {
      page: args.page,
      seed: args.seed,
      steps: args.steps,
      takes: args.takes ?? null,
      fps: args.fps ?? 6,
      variantA: args.variant_a ?? null,
      variantB: args.variant_b ?? null,
      setA: args.set_a ?? null,
      setB: args.set_b ?? null,
      title: args.title,
      evidenceKind: args.evidence_kind || "scripted_capture",
      establishes: args.establishes ?? null,
      doesNotEstablish: args.does_not_establish ?? null,
    }));
  }
  if (name === "ludic_moments") {
    const all = listMoments(dir);
    const chosen = args.file ? all.find((m) => m.file === args.file) : all[0];
    if (args.file && !chosen) throw new Error(`There is no moment ${args.file}. Call ludic_moments without a file to see them.`);
    const picture = chosen?.picture ? findMomentPicture(dir, chosen.picture.replace(/^ludic\/moments\//, "")) : null;
    const kind = { ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" };
    return withPicture(
      { shown: chosen ?? null, moments: all.slice(0, Math.max(1, args.limit ?? 10)).map(({ file, source, t_ms, label, variant }) => ({ file, source, t_ms, label, variant })), total: all.length },
      picture ? { data: fs.readFileSync(picture).toString("base64"), mimeType: kind[path.extname(picture)], picture: chosen.picture } : null,
    );
  }
  const host = inPlay();
  if (name === "ludic_play_look") {
    const seen = await host.look();
    return withPicture({ state: seen.state, errors: host.errors() }, seen);
  }
  if (name === "ludic_play_events") return withPicture({ events: await host.events(args.from ?? 0) });
  if (name === "ludic_play_change") {
    const changed = await host.change({ variant: args.variant, values: args.set });
    if (args.restart) await host.reset(args.seed);
    return withPicture({ ...changed, state: (await host.describe()).state });
  }
  if (!Array.isArray(args.steps) || !args.steps.length) throw new Error("steps must be a list with at least one step.");
  const from = (await host.describe()).events ?? 0;
  const lostBefore = await host.picturesLost();
  const steps = [];
  for (const step of args.steps) {
    steps.push(await host.play(step));
    if (steps.at(-1).reached === false) break;
  }
  await host.settle();
  const lost = (await host.picturesLost()) - lostBefore;
  return withPicture({ steps, events: await host.events(from), errors: host.errors(), ...(lost ? { pictures_lost: lost } : {}) }, args.look === false ? null : await host.look("play"));
}

const PLAY_NAMES = new Set(PLAY_TOOLS.map((t) => t.name));

async function executeTool(name, args = {}, context = {}) {
  const repoRoot = context.repoRoot || REPO_ROOT;
  const defaultDir = context.projectDir || process.cwd();

  switch (name) {
    case "ludic_status": {
      const dir = args.dir || defaultDir;
      const state = loadState(dir);
      const drift = checkDrift(dir);
      const slice = verticalSliceSummary(dir, state);
      const intent = getProjectIntent(dir, state);
      const rules = rulesSummary(dir);
      return {
        state,
        drift,
        older_evidence: findOlderEvidence(dir, state),
        bar: barLines(dir, state),
        ...(slice ? { vertical_slice: slice } : {}),
        ...(intent.has_intent ? { intent } : {}),
        ...(rules ? { creator_rules: rules } : {}),
      };
    }
    case "ludic_taste": {
      return describeTaste({ about: args.about, all: args.all === true });
    }
    case "ludic_probe": {
      return probeGameProject(args.dir || defaultDir);
    }
    case "ludic_scope_check": {
      return checkScopeCreep(args.dir || defaultDir);
    }
    case "ludic_evaluate_scorecard": {
      return scoreProject(args.dir || defaultDir, args.scorecard, { save: args.save !== false });
    }
    case "ludic_analyze_playtest": {
      let bundle = args.bundle;
      if (!bundle && args.bundle_path) {
        bundle = JSON.parse(fs.readFileSync(path.resolve(args.bundle_path), "utf8"));
      }
      const dir = args.dir || defaultDir;
      const genre = args.genre || (fs.existsSync(getStatePath(dir)) ? loadState(dir).project?.genre : undefined);
      return analyzePlaytestBundle(bundle, { genre });
    }
    case "ludic_ingest_playtest": {
      return ingestPlaytestBundle(args.dir || defaultDir, args.bundle_path, {
        observer: args.observer,
        hypothesis: args.hypothesis,
      });
    }
    case "ludic_run_sim": {
      return runProjectSimulation(args.module_path, {
        projectDir: args.dir,
        variant: args.variant,
        set: args.set,
        runsPerPersona: args.runs_per_persona ?? 50,
        maxSteps: args.max_steps ?? 500,
        seed: args.seed ?? 42,
        personas: args.personas,
        timeoutMs: args.timeout_seconds === undefined ? undefined : args.timeout_seconds * 1000,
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
        const q = String(args.query).toLowerCase().trim();
        const terms = q.replace(/[^a-z0-9+]+/g, " ").trim().split(/\s+/).filter((w) => w.length >= 2);
        filtered = filtered
          .map((e) => {
            const titleL = e.title.toLowerCase();
            const sumL = e.summary.toLowerCase();
            const bodyL = e.content.toLowerCase();
            let score = 0;
            if (titleL.includes(q)) score += 20;
            if (sumL.includes(q)) score += 12;
            if (bodyL.includes(q)) score += 6;
            for (const t of terms) {
              if (titleL.includes(t)) score += 5;
              if (sumL.includes(t)) score += 3;
              if (bodyL.includes(t)) score += 1;
            }
            return { ...e, _score: score };
          })
          .filter((e) => e._score > 0)
          .sort((a, b) => b._score - a._score || a.id.localeCompare(b.id));
      }
      const vocabHits = args.query
        ? lookupVocabulary(args.query, { limit: 3, includeSymptoms: false, repoRoot }).matches.map((m) => ({
            id: m.id,
            term: m.term,
            handbook_id: m.handbook_id,
            meaning: m.meaning,
          }))
        : [];
      return {
        matches: filtered.slice(0, 10).map((e) => ({
          id: e.id,
          title: e.title,
          category: e.category,
          path: e.rel,
          summary: e.summary,
        })),
        ...(vocabHits.length ? { vocabulary_matches: vocabHits } : {}),
      };
    }
    case "ludic_diagnose": {
      return diagnoseSymptom(args.query || "", {
        discipline: args.discipline,
        id: args.id,
        limit: args.limit,
        repoRoot,
      });
    }
    case "ludic_gap_add": {
      const { gap, repeated } = addGap({
        need: args.need, platform: args.platform || "any", kind: args.kind || "tool",
        found: args.found_name ? { name: args.found_name, url: args.found_url, license: args.found_license } : null,
      });
      return { gap, repeated, next: `Only the person can share this with Ludic. Tell them they can run "ludic gap-send ${gap.id}" in their own terminal; it shows exactly what would be sent and asks first.` };
    }
    case "ludic_gaps":
      return { gaps: listGaps({ all: Boolean(args.all) }) };
    case "ludic_rules":
      return { rules: listRules(args.dir || defaultDir, { all: Boolean(args.all) }) };
    case "ludic_rule_add": {
      // Over MCP nobody can confirm: the rule always waits for the creator.
      const rule = addRule(args.dir || defaultDir, { words: args.words, check: args.check });
      return { rule, next: `Tell the creator now: the rule counts only after they confirm these are their words, by running "ludic rule-confirm ${rule.id}" in their own terminal.${rule.check ? "" : ` Then write a test for it and link it with ludic_rule_link.`}` };
    }
    case "ludic_rule_link":
      return { rule: linkCheck(args.dir || defaultDir, args.id, args.check) };
    case "ludic_rules_check":
      return checkRules(args.dir || defaultDir, {
        ids: Array.isArray(args.ids) ? args.ids : [],
        ...(args.timeout_seconds > 0 ? { timeoutMs: args.timeout_seconds * 1000 } : {}),
      });
    case "ludic_prompt":
    case "ludic_vocab": {
      if (name === "ludic_vocab" && args.index) return buildVocabularyIndex({ repoRoot });
      if (name === "ludic_prompt" || args.as_prompt) {
        return composeVocabPrompt(args.query || "", {
          dir: args.dir || defaultDir,
          genre: args.genre,
          dimension: args.dimension,
          feeling: args.feeling,
          stage: args.stage,
          engine: args.engine,
          platform: args.platform,
          scene: args.scene,
          target: args.target,
          minutes: args.minutes,
          mode: args.mode || "auto",
          limit: args.limit,
          repoRoot,
        });
      }
      return lookupVocabulary(args.query || "", {
        id: args.id,
        domain: args.domain,
        genre: args.genre,
        dimension: args.dimension,
        feeling: args.feeling,
        stage: args.stage,
        related: args.related,
        explore: Boolean(args.explore),
        limit: args.limit,
        repoRoot,
      });
    }
    case "ludic_spend_status": {
      return spendStatus(args.dir || defaultDir);
    }
    case "ludic_intent": {
      const dir = args.dir || defaultDir;
      const action = args.action || "get";
      if (action === "get") return getProjectIntent(dir);
      if (action === "set") {
        return setProjectIntent(dir, {
          hook: args.hook,
          riskiest_assumption: args.riskiest_assumption,
          player_experience: args.player_experience,
          emotional_arc: args.emotional_arc,
          anti_feelings: args.anti_feelings,
          not_this_game: args.not_this_game,
          append: Boolean(args.append),
        }).intent;
      }
      if (action === "add") {
        const res = addIntentCommitment(dir, {
          title: args.title,
          statement: args.statement,
          kind: args.kind || "pillar",
          status: args.status || "protected",
          rationale: args.rationale || "",
          not_a_bug_note: args.not_a_bug_note || "",
        });
        return { record: res.record, ...(res.guardrail_warning ? { guardrail_warning: res.guardrail_warning } : {}) };
      }
      if (action === "update") {
        return updateIntentCommitment(dir, args.id, {
          title: args.title,
          statement: args.statement,
          kind: args.kind,
          status: args.status,
          rationale: args.rationale,
          not_a_bug_note: args.not_a_bug_note,
          reason: args.reason,
        }).record;
      }
      if (action === "check") {
        return checkIntentConflicts(dir, args.proposal || "");
      }
      throw new Error(`Unknown ludic_intent action "${action}".`);
    }
    case "ludic_slice": {
      const dir = args.dir || defaultDir;
      const updating = [
        args.name,
        args.kind,
        args.notes,
        args.experiential_criteria,
        args.technical_criteria,
        args.invariants,
        args.variation_axes,
        args.rejected_alternatives,
        args.reference_paths,
      ].some((v) => v !== undefined);
      return updating
        ? setVerticalSlice(dir, {
            name: args.name,
            kind: args.kind,
            notes: args.notes,
            experiential_criteria: args.experiential_criteria,
            technical_criteria: args.technical_criteria,
            invariants: args.invariants,
            variation_axes: args.variation_axes,
            rejected_alternatives: args.rejected_alternatives,
            reference_paths: args.reference_paths,
            append: Boolean(args.append),
          })
        : verticalSliceSummary(dir, loadState(dir), { force: true });
    }
    case "ludic_playtest_note": {
      const dir = args.dir || defaultDir;
      const { record } = addPlaytest(dir, {
        observer: args.observer,
        testers: args.testers ?? 1,
        hypothesis: args.hypothesis,
        findings: args.findings,
        observations: args.observations,
        diagnoses: args.diagnoses,
        preferences: args.preferences,
        proposed_changes: args.proposed_changes,
        scene: args.scene,
        state_summary: args.state_summary,
        inputs: args.inputs,
        moment_ref: args.moment_ref,
        expected_experience: args.expected_experience,
        contradicts_ai: Boolean(args.contradicts_ai),
        played: describePlayedNow(dir),
      });
      return {
        record,
        confirmation_note: `Scorecards do not count ${record.id} as human evidence until a person confirms it in a terminal with "ludic playtest-confirm ${record.id}".`,
      };
    }
    case "ludic_playtest_task": {
      const dir = args.dir || defaultDir;
      const target = args.playtest_id
        ? args.playtest_id
        : {
            findings: args.findings || "",
            observations: args.observations,
            diagnoses: args.diagnoses,
            preferences: args.preferences,
            proposed_changes: args.proposed_changes,
            scene: args.scene,
            state_summary: args.state_summary,
            inputs: args.inputs,
            moment_ref: args.moment_ref,
            expected_experience: args.expected_experience,
          };
      return buildPlaytestTask(fs.existsSync(getStatePath(dir)) ? dir : null, target, {
        maxAttempts: args.max_attempts ?? 3,
        isolatedVariable: args.isolated_variable || "",
        extraContext: args.extra_context || "",
        repoRoot,
      });
    }
    case "ludic_experiment": {
      const dir = args.dir || defaultDir;
      const action = args.action || "create";
      if (action === "create") {
        return addExperiment(dir, {
          hypothesis: args.hypothesis,
          assumption: args.assumption,
          variants: args.variants,
          success_criteria: args.success_criteria,
          playtest_ref: args.playtest_ref,
          baseline_checkpoint: args.baseline_checkpoint,
          isolated_variable: args.isolated_variable,
          max_attempts: args.max_attempts,
          stop_condition: args.stop_condition,
          regression_checks: args.regression_checks,
          outcome: args.outcome,
          decision: args.decision,
          learning: args.learning,
        }).record;
      }
      if (action === "attempt") {
        const res = recordExperimentAttempt(dir, args.id, {
          summary: args.summary,
          changes: args.changes,
          metrics: args.metrics,
          side_effects: args.side_effects,
          feel_judgment: args.feel_judgment,
          checkpoint: args.checkpoint,
        });
        return { id: res.record.id, attempt: res.attempt, remaining_attempts: res.remaining_attempts, budget_reached: res.budget_reached };
      }
      if (action === "conclude") {
        const { record, updated_playtest } = concludeExperiment(dir, args.id, {
          outcome: args.outcome,
          decision: args.decision,
          learning: args.learning,
          proxy_vs_feel: args.proxy_vs_feel,
          verified_outcome: args.verified_outcome,
        });
        return { experiment: record, ...(updated_playtest ? { updated_playtest_id: updated_playtest.id } : {}) };
      }
      throw new Error(`Unknown ludic_experiment action "${action}".`);
    }
    case "ludic_checkpoint": {
      const dir = args.dir || defaultDir;
      const action = args.action || "list";
      if (action === "save") return saveCheckpoint(dir, args.label);
      if (action === "list") return listCheckpoints(dir);
      if (action === "restore") return restoreCheckpoint(dir, args.id);
      throw new Error(`Unknown ludic_checkpoint action "${action}".`);
    }
    case "ludic_spend_plan": {
      return planGeneration(args.dir || defaultDir, {
        asset: args.asset,
        purpose: args.purpose,
        stage: args.stage || "asset",
        provider: args.provider,
        model: args.model,
        estimateUsd: args.estimate_usd,
        inputs: args.inputs || [],
        settings: args.settings || {},
        nextTest: args.next_test || "",
        rights: args.rights || "unverified",
      });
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
          if (PLAY_NAMES.has(toolName)) {
            const { data, image } = await playTool(toolName, toolArgs, toolArgs.dir || context.projectDir || process.cwd());
            return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(data, null, 2) }, ...(image ? [image] : [])], structuredContent: data } };
          }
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

  rl.on("close", () => inTurn(closePlay));
  return rl;
}
