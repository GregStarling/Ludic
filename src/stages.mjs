/**
 * Canonical definitions for the 9-stage Ludic development lifecycle,
 * decision gate options, and lightweight scaling profiles.
 */

export const DECISION_GATES = [
  "advance",
  "iterate",
  "revisit",
  "experiment",
  "pivot",
  "pause",
  "abandon",
];

export const STAGE_DEFINITIONS = [
  {
    stage: 1,
    id: "LUDIC-S01",
    slug: "discovery",
    name: "Discovery",
    primary_question: "Is this idea worth exploring?",
    objective: "Clarify concept, target audience, motivations, constraints, and test the riskiest assumption cheaply.",
    handbook_ref: "handbook/lifecycle/S01-discovery.md",
    specialist_ref: "ludic-concept",
    deferred_by_default: [
      "Full narrative script or lore bible",
      "Production asset pipelines",
      "Monetization or account systems",
      "Multi-platform build pipelines",
    ],
    criteria: [
      { id: "S01-C1", title: "Concept brief defines core hook and audience", required: true, human_only: false, lightweight: true },
      { id: "S01-C2", title: "Comparable games and distinguishing identity mapped", required: true, human_only: false, lightweight: false },
      { id: "S01-C3", title: "Riskiest assumption and cheapest validation method named", required: true, human_only: false, lightweight: true },
      { id: "S01-C4", title: "Constraints and explicit non-goals agreed by creator", required: true, human_only: false, lightweight: true },
    ],
  },
  {
    stage: 2,
    id: "LUDIC-S02",
    slug: "experience-design",
    name: "Experience design",
    primary_question: "What should the player feel?",
    objective: "Define the intended emotional arc, peak moment, player fantasy, design pillars, and non-goals.",
    handbook_ref: "handbook/lifecycle/S02-experience-design.md",
    specialist_ref: "ludic-experience",
    deferred_by_default: [
      "Detailed balance spreadsheets",
      "Final UI styling and shaders",
      "Save/achievement infrastructure",
    ],
    criteria: [
      { id: "S02-C1", title: "Peak experience moment defined first", required: true, human_only: false, lightweight: true },
      { id: "S02-C2", title: "Emotional arc and intended feelings articulated", required: true, human_only: false, lightweight: true },
      { id: "S02-C3", title: "Design pillars and explicit non-goals recorded in VISION.md", required: true, human_only: false, lightweight: true },
      { id: "S02-C4", title: "Ideal session length and context established", required: false, human_only: false, lightweight: false },
    ],
  },
  {
    stage: 3,
    id: "LUDIC-S03",
    slug: "mechanics-design",
    name: "Mechanics design",
    primary_question: "What does the player actually do?",
    objective: "Specify primary/secondary actions, next-ten-seconds loop, Three Cs, interaction matrix, and smallest viable experiment.",
    handbook_ref: "handbook/lifecycle/S03-mechanics-design.md",
    specialist_ref: "ludic-mechanics",
    deferred_by_default: [
      "Extra secondary modes or meta-progression",
      "Speculative engine abstractions",
      "Final content volume",
    ],
    criteria: [
      { id: "S03-C1", title: "Next-ten-seconds loop and primary verbs specified", required: true, human_only: false, lightweight: true },
      { id: "S03-C2", title: "Controls, camera, character, and feedback defined for genre", required: true, human_only: false, lightweight: true },
      { id: "S03-C3", title: "Mechanic interaction matrix and meaningful tradeoffs mapped", required: true, human_only: false, lightweight: false },
      { id: "S03-C4", title: "Smallest viable toy experiment specified", required: true, human_only: false, lightweight: true },
    ],
  },
  {
    stage: 4,
    id: "LUDIC-S04",
    slug: "interactive-toy",
    name: "Interactive toy",
    primary_question: "Is the fundamental interaction enjoyable?",
    objective: "Build a minimal interactive prototype with inexpensive assets, tune feel, and test without unnecessary rewards.",
    handbook_ref: "handbook/lifecycle/S04-interactive-toy.md",
    specialist_ref: "ludic-prototype",
    deferred_by_default: [
      "Authentication, accounts, and cloud saves",
      "Leaderboards and achievements",
      "Monetization, cosmetics, and elaborate menus",
      "Final artwork and speculative infrastructure",
    ],
    criteria: [
      { id: "S04-C1", title: "Minimal interactive prototype runs cleanly", required: true, human_only: false, lightweight: true },
      { id: "S04-C2", title: "Key feel and physics/timing parameters exposed for tuning", required: true, human_only: false, lightweight: true },
      { id: "S04-C3", title: "Interaction models compared in Ludic Lab", required: false, human_only: false, lightweight: false },
      { id: "S04-C4", title: "Core interaction evaluated enjoyable without extrinsic rewards", required: true, human_only: true, lightweight: true },
    ],
  },
  {
    stage: 5,
    id: "LUDIC-S05",
    slug: "core-gameplay-loop",
    name: "Core gameplay loop",
    primary_question: "Does the interaction produce an enjoyable game?",
    objective: "Add objectives, constraints, instructive failure, and retry flow; complete a repeatable loop and locate the weakest moment.",
    handbook_ref: "handbook/lifecycle/S05-core-gameplay-loop.md",
    specialist_ref: "ludic-feel",
    deferred_by_default: [
      "Meta-progression economies",
      "Full campaign or content volume",
      "Storefront packaging",
    ],
    criteria: [
      { id: "S05-C1", title: "Complete playable loop with clear start, challenge, win/fail, and retry", required: true, human_only: false, lightweight: true },
      { id: "S05-C2", title: "Instructive failure clarity and low retry friction verified", required: true, human_only: false, lightweight: true },
      { id: "S05-C3", title: "Weakest ten-second segment identified and logged", required: true, human_only: false, lightweight: false },
      { id: "S05-C4", title: "Human player completes loop and shows voluntary replay", required: true, human_only: true, lightweight: true },
    ],
  },
  {
    stage: 6,
    id: "LUDIC-S06",
    slug: "depth-and-mastery",
    name: "Depth and mastery",
    primary_question: "Does the experience remain interesting?",
    objective: "Test mechanic interactions, dominant strategy pressure, emergent depth, skill progression, and difficulty curves.",
    handbook_ref: "handbook/lifecycle/S06-depth-and-mastery.md",
    specialist_ref: "ludic-depth",
    deferred_by_default: [
      "Final marketing assets",
      "Late-game cosmetic unlocks",
    ],
    criteria: [
      { id: "S06-C1", title: "Mechanic interactions and strategic diversity stress-tested", required: true, human_only: false, lightweight: true },
      { id: "S06-C2", title: "Dominant strategies or degenerate loops audited and mitigated", required: true, human_only: false, lightweight: false },
      { id: "S06-C3", title: "Skill progression changes player decisions meaningfully", required: true, human_only: false, lightweight: true },
      { id: "S06-C4", title: "Unexpected behaviors / happy accidents classified", required: false, human_only: false, lightweight: false },
    ],
  },
  {
    stage: 7,
    id: "LUDIC-S07",
    slug: "independent-validation",
    name: "Independent validation",
    primary_question: "Do intended players actually enjoy it?",
    objective: "Run hypothesis-driven silent playtests with representative testers, run Ludic Critic, and decide whether to proceed, revise, pivot, or abandon.",
    handbook_ref: "handbook/lifecycle/S07-independent-validation.md",
    specialist_ref: "ludic-playtest",
    deferred_by_default: [
      "Full production content scaling before validation clears",
    ],
    criteria: [
      { id: "S07-C1", title: "Pre-registered playtest plan and hypotheses recorded", required: true, human_only: false, lightweight: true },
      { id: "S07-C2", title: "Minimally guided human playtests observed and documented", required: true, human_only: true, lightweight: true },
      { id: "S07-C3", title: "Independent Ludic Critic review completed", required: true, human_only: false, lightweight: false },
      { id: "S07-C4", title: "Ludic Scorecard evaluated with human evidence track", required: true, human_only: true, lightweight: true },
    ],
  },
  {
    stage: 8,
    id: "LUDIC-S08",
    slug: "production",
    name: "Production",
    primary_question: "Can we deliver the complete intended experience?",
    objective: "Build production systems, content, art, audio, accessibility, persistence, performance budgets, and regression protection while protecting validated fun.",
    handbook_ref: "handbook/lifecycle/S08-production.md",
    specialist_ref: "ludic-production",
    deferred_by_default: [
      "Post-launch live-ops speculation",
    ],
    criteria: [
      { id: "S08-C1", title: "Production architecture, persistence, and performance budgets established", required: true, human_only: false, lightweight: false, requires_checks: ["performance"] },
      { id: "S08-C2", title: "Core content, art, and audio reinforce intended emotional experience", required: true, human_only: false, lightweight: true, requires_checks: ["style"], needs_person: true },
      { id: "S08-C3", title: "Baseline accessibility features implemented and verified", required: true, human_only: false, lightweight: true, requires_checks: ["accessibility"] },
      { id: "S08-C4", title: "Automated and regression checks protect validated core feel", required: true, human_only: false, lightweight: true, requires_checks: ["regression"] },
    ],
  },
  {
    stage: 9,
    id: "LUDIC-S09",
    slug: "refinement-and-release",
    name: "Refinement and release",
    primary_question: "Is the experience ready to ship?",
    objective: "Polish feel, balance, onboarding, accessibility, edge cases, release readiness, and post-release learning.",
    handbook_ref: "handbook/lifecycle/S09-refinement-and-release.md",
    specialist_ref: "ludic-polish",
    deferred_by_default: [],
    criteria: [
      { id: "S09-C1", title: "Final difficulty, balance, and edge-case checks passed", required: true, human_only: false, lightweight: true },
      { id: "S09-C2", title: "First-time user onboarding validated with fresh human testers", required: true, human_only: true, lightweight: true },
      { id: "S09-C3", title: "Accessibility, performance, and release blockers resolved", required: true, human_only: false, lightweight: true, requires_checks: ["accessibility", "performance", "assets"] },
      { id: "S09-C4", title: "Release readiness review and retrospective schedule prepared", required: true, human_only: false, lightweight: true, needs_bar: true },
    ],
  },
];

export function getStageDefinition(stageNumber) {
  const num = Number(stageNumber);
  const found = STAGE_DEFINITIONS.find((s) => s.stage === num);
  if (!found) {
    throw new Error(stageNumber === undefined || Number.isNaN(num) ? "Say which stage, as a number from 1 to 9, for example --stage 5." : `There is no Stage ${stageNumber}. Use a number from 1 to 9.`);
  }
  return found;
}

export function buildInitialStages(scale = "standard") {
  const stages = {};
  for (const def of STAGE_DEFINITIONS) {
    const criteria = def.criteria
      .filter((c) => (scale === "lightweight" ? c.lightweight : true))
      .map((c) => ({
        id: c.id,
        title: c.title,
        status: c.human_only ? "awaiting_human" : "pending",
        required: c.required,
        human_only: c.human_only,
        evidence_type: null,
        observer: null,
        date: null,
        summary: null,
        ref: null,
      }));
    stages[String(def.stage)] = {
      stage: def.stage,
      name: def.name,
      status: def.stage === 1 ? "in_progress" : "pending",
      exclusions: [],
      criteria,
    };
  }
  return stages;
}
