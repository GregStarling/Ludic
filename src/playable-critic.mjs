/**
 * The Bored-Stranger Playable Critic (LUDIC-M03, Phase 3 Playtable).
 * Runs a strictly read-only automated critique combining:
 * 1. Bot playability & triviality stress (idle-noop vs active play on rules.mjs, plus optional live browser capture)
 * 2. Creative Intent & Promise Alignment (comparing LUDIC-M07 intent against observed probe/tuning findings)
 * 3. Complexity-Without-Depth Cut List (isolated Interaction Matrix verbs, variant/param bloat, premature scope)
 * 4. Honest Machine Proof vs. Human Proof separation (never claims human fun).
 */

import fs from "node:fs";
import path from "node:path";
import { computeGhostReplay } from "./ghost-replay.mjs";
import { getProjectIntent } from "./intent.mjs";
import { getLudicDir, getStatePath, loadState } from "./state.mjs";
import { loadTuningConfig, resolveVariantValues } from "./tuning.mjs";
import { resolveTuningPath } from "./tuning-path.mjs";
import { runLiveXray, runXray } from "./xray.mjs";

function safeReadJsonInside(rootDir, filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    const realRoot = fs.realpathSync.native(rootDir);
    const realFile = fs.realpathSync.native(filePath);
    if (realFile !== realRoot && !realFile.startsWith(realRoot + path.sep)) return null;
    return JSON.parse(fs.readFileSync(realFile, "utf8"));
  } catch {
    return null;
  }
}

function analyzeInteractionMatrix(absDir) {
  const matrixPath = path.join(getLudicDir(absDir), "interaction-matrix.json");
  const matrix = safeReadJsonInside(absDir, matrixPath);
  if (!matrix || !Array.isArray(matrix.mechanics) || !matrix.cells || typeof matrix.cells !== "object") {
    return { present: false, isolated: [], total_mechanics: 0, filled_cells: 0 };
  }
  const mechs = matrix.mechanics.map((m) => String(m || "").trim()).filter(Boolean);
  const isolated = [];
  let filled = 0;
  for (const row of mechs) {
    let crossLinks = 0;
    for (const col of mechs) {
      const val = String(matrix.cells[`${row}::${col}`] || "").trim();
      if (val) {
        filled += 1;
        if (row !== col) crossLinks += 1;
      }
      if (row !== col) {
        const rev = String(matrix.cells[`${col}::${row}`] || "").trim();
        if (rev) crossLinks += 1;
      }
    }
    if (mechs.length >= 2 && crossLinks === 0) isolated.push(row);
  }
  return { present: true, isolated, total_mechanics: mechs.length, filled_cells: filled };
}

function analyzeTuningSprawl(absDir, stage) {
  const tuningPath = resolveTuningPath(absDir);
  if (!fs.existsSync(tuningPath)) return { present: false, param_count: 0, duplicate_variants: [] };
  try {
    const realRoot = fs.realpathSync.native(absDir);
    const realTuning = fs.realpathSync.native(tuningPath);
    if (realTuning !== realRoot && !realTuning.startsWith(realRoot + path.sep)) {
      return { present: false, param_count: 0, duplicate_variants: [] };
    }
    const { config } = loadTuningConfig(realTuning);
    const params = Object.keys(config.params || {});
    const variants = Object.keys(config.variants || {});
    const defVals = JSON.stringify(resolveVariantValues(config, "default"));
    const duplicateVariants = [];
    const seen = new Map([["default", defVals]]);
    for (const v of variants) {
      const sig = JSON.stringify(resolveVariantValues(config, v));
      for (const [other, otherSig] of seen.entries()) {
        if (sig === otherSig) {
          duplicateVariants.push({ variant: v, identical_to: other });
          break;
        }
      }
      seen.set(v, sig);
    }
    return {
      present: true,
      param_count: params.length,
      variant_count: variants.length,
      duplicate_variants: duplicateVariants,
      bloated_for_stage: stage <= 5 && params.length > 14,
    };
  } catch {
    return { present: false, param_count: 0, duplicate_variants: [] };
  }
}

async function runBotStress(absDir) {
  const rulesPath = path.join(absDir, "rules.mjs");
  const tuningPath = resolveTuningPath(absDir);
  if (!fs.existsSync(rulesPath) || !fs.existsSync(tuningPath)) {
    return {
      supported: false,
      idle_won: false,
      idle_died_fast: false,
      active_progressed: null,
      active_won: null,
      notes: ["No pure rules.mjs + ludic.tuning.json pair found for deterministic bot stress."],
    };
  }
  try {
    const [idleRes, activeRes] = await Promise.all([
      computeGhostReplay(absDir, { steps: [{ frames: 180, input: {} }], source: "critic_idle" }),
      computeGhostReplay(absDir, { source: "critic_active" }),
    ]);
    if (!idleRes.supported || !activeRes.supported) {
      return {
        supported: false,
        idle_won: false,
        idle_died_fast: false,
        active_progressed: null,
        active_won: null,
        notes: [idleRes.reason || activeRes.reason || "rules.mjs could not be simulated."],
      };
    }
    const idleWon = idleRes.runs.some((r) => r.outcome === "win");
    const idleDiedFast = idleRes.runs.some((r) => r.outcome === "fail" && r.end_frame <= 30);
    const activeWon = activeRes.runs.some((r) => r.outcome === "win");
    const activeProgressed = activeRes.runs.some((r) => {
      const first = r.points?.[0];
      const last = r.points?.at(-1);
      if (!first || !last) return false;
      return Math.hypot(last.x - first.x, last.y - first.y) >= 20;
    });
    const notes = [];
    if (idleWon) notes.push("Triviality alert: an idle bot pressing zero keys won the level.");
    if (idleDiedFast) notes.push("Early-death alert: doing nothing for 0.5 seconds kills the player before they can orient.");
    if (!activeProgressed) notes.push("Unresponsive loop alert: active test inputs moved the actor less than 20px.");
    if (!notes.length) {
      notes.push(
        activeWon
          ? "Active inputs move the player and can reach the goal; idle inputs do not accidentally win."
          : "Active inputs move the player and idle inputs do not accidentally win (goal not reached on default script)."
      );
    }
    return {
      supported: true,
      idle_won: idleWon,
      idle_died_fast: idleDiedFast,
      active_progressed: activeProgressed,
      active_won: activeWon,
      notes,
    };
  } catch (err) {
    return {
      supported: false,
      idle_won: false,
      idle_died_fast: false,
      active_progressed: null,
      active_won: null,
      notes: [`Bot stress refused: ${err.message}`],
    };
  }
}

/**
 * Runs the Bored-Stranger Playable Critic on any project (Door A or Door B read-only).
 * Never writes files inside projectDir.
 */
export async function runPlayableCritic(projectDir, { live = false } = {}) {
  const absDir = path.resolve(projectDir || ".");
  const xray = live ? await runLiveXray(absDir) : runXray(absDir, { live: false });
  try {
  const initialized = fs.existsSync(getStatePath(absDir));
  const state = initialized ? loadState(absDir) : null;
  const stage = state?.lifecycle?.current_stage ?? 4;
  const intent = initialized ? getProjectIntent(absDir, state) : null;
  const matrix = analyzeInteractionMatrix(absDir);
  const tuning = analyzeTuningSprawl(absDir, stage);
  const botStress = await runBotStress(absDir);

  const cutList = [];
  const promiseChecks = [];
  const blockers = [];

  // 1. Live & Bot Stress findings
  const liveErrors = xray.live_capture?.errors || [];
  if (liveErrors.length) {
    blockers.push(`${liveErrors.length} runtime error(s) observed during live play.`);
    cutList.push({
      priority: "P0",
      category: "stability",
      target: "Live browser runtime",
      reason: `A stranger hit ${liveErrors.length} console/runtime error(s) immediately: ${liveErrors[0]}`,
      action: "Fix the startup/input runtime error before testing feel or adding features.",
      handbook_ref: "LUDIC-M09",
    });
  }
  if (xray.live_capture?.supported && xray.live_capture.state_changed === false) {
    blockers.push("Live test keys produced zero state change.");
    cutList.push({
      priority: "P1",
      category: "responsiveness",
      target: "Core input loop",
      reason: "Pressing movement/action keys left game state completely unchanged.",
      action: "Verify the canvas/game receives keyboard focus immediately without an obstructing start overlay.",
      handbook_ref: "LUDIC-P02",
    });
  }
  if (xray.live_capture?.feel?.input_to_motion_frames > 3) {
    cutList.push({
      priority: "P1",
      category: "feel",
      target: "Input-to-motion latency",
      reason: `Measured ${xray.live_capture.feel.input_to_motion_frames} frames between input and motion (target <= 3f).`,
      action: "Trigger visible motion or anticipation on frame 1 of input.",
      handbook_ref: "LUDIC-P02",
    });
  }
  if (botStress.idle_won) {
    blockers.push("Idle/noop bot won without player input.");
    cutList.push({
      priority: "P0",
      category: "triviality",
      target: "Win condition",
      reason: "A bored stranger who presses nothing wins automatically.",
      action: "Require deliberate player action or timing before the goal can trigger.",
      handbook_ref: "LUDIC-M09",
    });
  }
  if (botStress.idle_died_fast) {
    cutList.push({
      priority: "P1",
      category: "onboarding",
      target: "Opening 0.5 seconds",
      reason: "Doing nothing kills the player within 30 frames (0.5s), causing cheap first-second frustration.",
      action: "Give the player a safe opening moment or readable telegraph before hazards strike.",
      handbook_ref: "LUDIC-P03",
    });
  }
  if (botStress.supported && botStress.active_progressed === false) {
    cutList.push({
      priority: "P1",
      category: "playability",
      target: "Core movement/verb",
      reason: "Active bot inputs barely moved the actor (< 20px).",
      action: "Check whether inputs are blocked, inverted, or immediately colliding with a wall.",
      handbook_ref: "LUDIC-M09",
    });
  }

  // 2. Complexity-Without-Depth Cut List
  for (const verb of matrix.isolated) {
    cutList.push({
      priority: "P2",
      category: "cut_candidate",
      target: `Mechanic: ${verb}`,
      reason: `"${verb}" has 0 cross-interactions with other mechanics in ludic/interaction-matrix.json.`,
      action: `Either give "${verb}" a meaningful interaction with another core verb, or cut it to keep depth per rule high.`,
      handbook_ref: "LUDIC-P04",
    });
  }
  if (tuning.bloated_for_stage) {
    cutList.push({
      priority: "P2",
      category: "cut_candidate",
      target: `ludic.tuning.json (${tuning.param_count} parameters)`,
      reason: `${tuning.param_count} tuning knobs in Stage ${stage} dilutes blind A/B testing.`,
      action: "Trim or freeze secondary knobs down to the 4–8 levers that actually change core feel.",
      handbook_ref: "LUDIC-M06",
    });
  }
  for (const dup of tuning.duplicate_variants) {
    cutList.push({
      priority: "P2",
      category: "cut_candidate",
      target: `Variant ${dup.variant}`,
      reason: `Variant ${dup.variant} resolves to the exact same values as "${dup.identical_to}" — wasting a tasting slot.`,
      action: `Make Variant ${dup.variant} a bold contrasting hypothesis or remove it.`,
      handbook_ref: "LUDIC-M11",
    });
  }
  for (const f of (xray.findings || []).filter((x) => x.priority === "P1").slice(0, 3)) {
    cutList.push({
      priority: "P1",
      category: "probe_finding",
      target: `${f.title} (${f.file})`,
      reason: f.recommendation,
      action: f.recommendation,
      handbook_ref: f.handbook_ref || "LUDIC-M04",
    });
  }
  if (xray.machine_proof.scope_warnings > 0) {
    cutList.push({
      priority: "P2",
      category: "scope_cut",
      target: `${xray.machine_proof.scope_warnings} premature/unscoped artifact(s)`,
      reason: "Production assets or scope creep detected ahead of current stage validation.",
      action: "Pause extra assets/content until the core loop proves voluntary human replay.",
      handbook_ref: "LUDIC-P06",
    });
  }

  // 3. Creative Intent & Promise Alignment
  const hasIntent = Boolean(intent?.player_experience || intent?.anti_feelings?.length || intent?.not_this_game?.length);
  if (!hasIntent) {
    promiseChecks.push({
      status: "missing",
      promise: "Creative Intent Compass (LUDIC-M07)",
      observation: "No intended feeling or anti-feelings recorded yet. Without a compass, polish passes tend to flatten unique tone into generic averages.",
      handbook_ref: "LUDIC-M07",
    });
  } else {
    if (intent.player_experience) {
      promiseChecks.push({
        status: blockers.length ? "tension" : "aligned",
        promise: `Intended feeling: "${intent.player_experience}"`,
        observation: blockers.length
          ? `Blocked by machine issues first (${blockers[0]}). Fix those before evaluating emotional resonance with real players.`
          : "Machine checks show no technical blockers against this feeling — verify emotional resonance with real human playtesters.",
        handbook_ref: "LUDIC-M07",
      });
    }
    const findingText = (xray.findings || []).map((f) => `${f.title} ${f.recommendation}`.toLowerCase()).join(" ");
    for (const anti of intent.anti_feelings || []) {
      const lower = String(anti).toLowerCase();
      const hitsRetry = /(punish|wait|slow|tedious|retry|friction)/.test(lower) && /(retry|delay|timer|reload)/.test(findingText);
      const hitsCheap = /(cheap|unfair|random|confus)/.test(lower) && (botStress.idle_died_fast || /(telegraph|coyote|snap)/.test(findingText));
      promiseChecks.push({
        status: hitsRetry || hitsCheap ? "tension" : "aligned",
        promise: `Anti-feeling: avoid "${anti}"`,
        observation: hitsRetry
          ? "Static probe flagged retry/delay friction that directly threatens this anti-feeling."
          : hitsCheap
            ? "Opening-second death or missing anticipation/forgiveness directly risks feeling cheap."
            : "No static machine contradiction detected — watch real players for subtle violations.",
        handbook_ref: "LUDIC-M07",
      });
    }
  }

  // 4. Verdict & Eight Mandatory Critic Questions (honestly separating machine vs human proof)
  const verdict = blockers.length
    ? "fix_blockers_first"
    : cutList.length > 0
      ? "cut_and_tighten"
      : "ready_for_human_playtest";

  const headline = blockers.length
    ? `Fix ${blockers.length} critical playability blocker(s) before inviting humans.`
    : cutList.length
      ? `Playable, with ${cutList.length} concrete cut/tightening opportunity(s) before your next human playtest.`
      : "Clean machine bill of health — put this build in front of real strangers next.";

  const eightQuestions = [
    { q: "1. Weakest part / why a player might quit", a: cutList[0] ? `${cutList[0].target}: ${cutList[0].reason}` : "No automated blockers spotted — observe real strangers' first 60 seconds." },
    { q: "2. Unsupported assumptions", a: xray.human_proof.validated ? `${xray.human_proof.confirmed_playtests} human playtest(s) recorded; keep checking voluntary replay.` : "Zero confirmed human playtests yet — fun, clarity, and voluntary replay remain unverified." },
    { q: "3. What to remove (complexity vs. depth)", a: cutList.filter((c) => c.category === "cut_candidate" || c.category === "scope_cut").map((c) => c.target).join(", ") || "No isolated mechanics or redundant variants detected." },
    { q: "4. Rewards masking weak gameplay?", a: "Requires human observation: strip score/juice briefly and verify the core verb still feels good." },
    { q: "5. Confirmation bias check", a: "Automated checks prove technical function only — never treat green bot checks as proof players enjoy it." },
    { q: "6. Conflicts with intended emotion", a: promiseChecks.find((p) => p.status === "tension")?.observation || (hasIntent ? "No static conflict with recorded Creative Intent." : "Creative Intent Compass is still blank.") },
    { q: "7. Cheapest falsification test", a: "Run a 5-minute silent observation session with 3 strangers who have never seen the controls." },
    { q: "8. Worth continuing?", a: blockers.length ? "Fix critical playability blockers first, then re-evaluate." : "Yes — advance to real human playtesting and measure against your Bar for Great." },
  ];

  return {
    mode: "playable_critic",
    read_only: true,
    evidence_boundary: "machine_proof_only",
    verdict,
    headline,
    cut_list: cutList,
    promise_checks: promiseChecks,
    bot_stress: botStress,
    matrix_summary: matrix,
    tuning_summary: tuning,
    human_proof: xray.human_proof,
    eight_questions: eightQuestions,
    ...(xray.live_capture ? { live_capture: xray.live_capture } : {}),
  };
  } catch (err) {
    if (xray.live_capture?.temp_dir) {
      fs.rmSync(xray.live_capture.temp_dir, { recursive: true, force: true });
    }
    throw err;
  }
}
