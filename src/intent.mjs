/**
 * Project-level Creative Intent & Protected Commitments.
 * Keeps target player experience, core pillars, intentional departures/friction,
 * negotiable/unresolved areas, and explicit non-goals visible to downstream
 * handoffs, prompts, playtest tasks, and audits without turning them into
 * rigid rules that protect bugs or block intentional revision.
 */

import fs from "node:fs";
import path from "node:path";
import { getLudicDir, loadState, updateState } from "./state.mjs";
import { writeFileAtomic } from "./store.mjs";

export const INTENT_KINDS = ["pillar", "intentional_departure", "non_goal", "open_exploration"];
export const INTENT_STATUSES = ["protected", "negotiable", "unresolved", "revised"];
export const DECISION_PROTECTIONS = ["protected", "negotiable", "unresolved"];

const STOPWORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "been", "being", "but", "by", "can", "could",
  "do", "does", "done", "for", "from", "game", "get", "had", "has", "have", "how", "if",
  "in", "into", "is", "it", "its", "just", "keep", "like", "make", "may", "more", "most",
  "must", "never", "no", "not", "of", "on", "only", "or", "our", "out", "player", "players",
  "should", "so", "some", "such", "than", "that", "the", "their", "them", "then", "there",
  "these", "they", "this", "those", "to", "too", "up", "use", "very", "want", "was", "we",
  "were", "what", "when", "where", "which", "while", "who", "why", "will", "with", "without",
  "would", "you", "your",
]);

const REVERSAL_PAIRS = [
  ["slow", "fast"],
  ["slow", "faster"],
  ["slow", "instant"],
  ["slow", "snappy"],
  ["slow", "quick"],
  ["deliberate", "instant"],
  ["deliberate", "fast"],
  ["deliberate", "spam"],
  ["heavy", "light"],
  ["heavy", "floaty"],
  ["friction", "smooth"],
  ["friction", "streamline"],
  ["friction", "remove"],
  ["limited", "unlimited"],
  ["limited", "infinite"],
  ["scarce", "abundant"],
  ["scarce", "plentiful"],
  ["manual", "auto"],
  ["manual", "automatic"],
  ["ambiguity", "explicit"],
  ["ambiguous", "explicit"],
  ["asymmetric", "symmetric"],
  ["asymmetry", "symmetry"],
  ["vulnerable", "invincible"],
  ["punishing", "forgiving"],
  ["dark", "bright"],
  ["minimal", "cluttered"],
  ["minimal", "full"],
  ["no", "add"],
];

const BUG_OR_ACCESSIBILITY_HINT = /\b(crash|softlock|soft-lock|freeze|hang|unresponsive|dropped input|frame drop|stutter|flicker|flashing|unreadable|tiny text|colorblind|colourblind|contrast|accessibility|broken collision|clip through|memory leak)\b/i;
const REMOVING_VERB = /\b(remove|disable|eliminate|cut|drop|skip|speed up|make faster|instant|simplify|smooth out|streamline|automate|auto-|add|enable|include|turn on)\b/i;

function stem(word) {
  let w = word.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (w.length <= 3) return w;
  if (w.endsWith("ies") && w.length > 4) w = `${w.slice(0, -3)}y`;
  else if (w.endsWith("ing") && w.length > 5) w = w.slice(0, -3);
  else if (w.endsWith("ed") && w.length > 4) w = w.slice(0, -2);
  else if (w.endsWith("es") && w.length > 4) w = w.slice(0, -2);
  else if (w.endsWith("s") && !w.endsWith("ss") && w.length > 3) w = w.slice(0, -1);
  return w;
}

function tokensOf(text) {
  const raw = String(text ?? "").toLowerCase().match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) || [];
  const out = new Set();
  for (const part of raw) {
    for (const sub of part.split("-")) {
      if (sub.length >= 3 && !STOPWORDS.has(sub)) {
        out.add(sub);
        const s = stem(sub);
        if (s.length >= 3 && !STOPWORDS.has(s)) out.add(s);
      }
    }
  }
  return out;
}

function cleanList(value) {
  if (!value) return [];
  const arr = Array.isArray(value)
    ? value
    : String(value)
        .split(/[;\n]/)
        .map((s) => s.trim());
  return [...new Set(arr.map((s) => String(s ?? "").trim()).filter(Boolean))];
}

export function emptyIntent() {
  return {
    hook: "",
    player_experience: "",
    emotional_arc: "",
    anti_feelings: [],
    not_this_game: [],
    commitments: [],
    updated_at: null,
  };
}

/**
 * Best-effort read-only extraction of fallback intent hints from ludic/VISION.md
 * so existing projects that only filled out VISION.md still surface intent.
 */
export function parseVisionFallback(projectDir) {
  if (!projectDir) return null;
  try {
    const visionPath = path.join(getLudicDir(projectDir), "VISION.md");
    if (!fs.existsSync(visionPath)) return null;
    const raw = fs.readFileSync(visionPath, "utf8");
    const isPlaceholder = (line) => {
      const t = line.trim();
      return !t || /^_.*_$/.test(t) || /^\[.*\]$/.test(t) || /^\*\*.+:\*\*\s*_.*_$/.test(t);
    };
    const field = (label) => {
      const re = new RegExp(`\\*\\*${label}:\\*\\*\\s*(.+)`, "i");
      const m = raw.match(re);
      if (!m) return "";
      const val = m[1].trim();
      return isPlaceholder(val) ? "" : val;
    };
    const sectionItems = (heading) => {
      const re = new RegExp(`##\\s+${heading}[^\\n]*\\n([\\s\\S]*?)(?=\\n##\\s+|$)`, "i");
      const m = raw.match(re);
      if (!m) return [];
      return m[1]
        .split("\n")
        .map((l) => l.replace(/^\s*(?:[-*]|\d+\.)\s*/, "").trim())
        .filter((l) => l && !isPlaceholder(l) && !/^\*\*[^*]+:\*\*\s*$/.test(l));
    };
    const hook = field("One-line hook");
    const primaryFeelings = field("Primary feelings");
    const anti = field("Anti-feelings");
    const nonGoals = sectionItems("Explicit Non-Goals");
    const pillars = sectionItems("Design Pillars");
    if (!hook && !primaryFeelings && !anti && !nonGoals.length && !pillars.length) return null;
    return {
      source: "VISION.md",
      hook,
      player_experience: primaryFeelings,
      anti_feelings: anti ? cleanList(anti.split(",")) : [],
      not_this_game: nonGoals,
      pillars,
    };
  } catch {
    return null;
  }
}

/**
 * Returns the resolved creative intent view for a project, combining structured
 * STATE.json.intent with read-only fallback cues from VISION.md if unset.
 */
export function getProjectIntent(projectDir, state = null) {
  const st = state || (projectDir ? loadState(projectDir) : {});
  const stored = st?.intent && typeof st.intent === "object" ? st.intent : null;
  const vision = projectDir ? parseVisionFallback(projectDir) : null;

  const base = emptyIntent();
  const hook = String(stored?.hook ?? "").trim() || vision?.hook || "";
  const player_experience = String(stored?.player_experience ?? "").trim() || vision?.player_experience || "";
  const emotional_arc = String(stored?.emotional_arc ?? "").trim();
  const anti_feelings = stored?.anti_feelings?.length ? [...stored.anti_feelings] : (vision?.anti_feelings || []);
  const not_this_game = stored?.not_this_game?.length ? [...stored.not_this_game] : (vision?.not_this_game || []);
  const commitments = Array.isArray(stored?.commitments) ? stored.commitments : [];
  const protected_decisions = (st?.decisions || []).filter(
    (d) => d && d.status !== "superseded" && d.protection === "protected"
  );
  const rejected_decisions = (st?.decisions || []).filter(
    (d) => d && d.status === "rejected"
  );

  const hasStructured = Boolean(
    stored &&
      (stored.hook ||
        stored.player_experience ||
        stored.emotional_arc ||
        stored.anti_feelings?.length ||
        stored.not_this_game?.length ||
        commitments.length)
  );
  const hasAny = Boolean(
    hook ||
      player_experience ||
      emotional_arc ||
      anti_feelings.length ||
      not_this_game.length ||
      commitments.length ||
      protected_decisions.length ||
      vision?.pillars?.length
  );

  return {
    ...base,
    hook,
    riskiest_assumption: knownRisk(st?.handoff?.riskiest_assumption),
    player_experience,
    emotional_arc,
    anti_feelings,
    not_this_game,
    commitments,
    protected_commitments: commitments.filter((c) => c.status === "protected"),
    negotiable_commitments: commitments.filter((c) => c.status === "negotiable"),
    unresolved_commitments: commitments.filter((c) => c.status === "unresolved"),
    revised_commitments: commitments.filter((c) => c.status === "revised"),
    protected_decisions,
    rejected_decisions,
    vision_pillars: !commitments.length && vision?.pillars?.length ? vision.pillars : [],
    source: hasStructured ? "STATE.json" : vision ? "VISION.md" : "none",
    has_intent: hasAny,
    updated_at: stored?.updated_at ?? null,
  };
}

/** The placeholder that a new project starts with is not an assumption anyone named. */
const knownRisk = (text) => {
  const risk = String(text ?? "").trim();
  return /^Unidentified\b/.test(risk) ? "" : risk;
};

const HOOK_LINE = /^(\s*[-*]\s*\*\*One-line hook:\*\*)[^\n]*$/im;

/** Writes the hook into VISION.md too, where people read it, when the file has its line. */
function writeVisionHook(projectDir, hook) {
  const file = path.join(getLudicDir(projectDir), "VISION.md");
  if (!hook || !fs.existsSync(file)) return false;
  const text = fs.readFileSync(file, "utf8");
  if (!HOOK_LINE.test(text)) return false;
  const next = text.replace(HOOK_LINE, (_, label) => `${label} ${hook.replace(/\s+/g, " ")}`);
  if (next !== text) writeFileAtomic(file, next);
  return true;
}

/**
 * Updates top-level creative intent framing in STATE.json. The riskiest assumption is kept where the handoff
 * reads it (handoff.riskiest_assumption), so there is only one copy.
 */
export function setProjectIntent(
  projectDir,
  { hook, riskiest_assumption, player_experience, emotional_arc, anti_feelings, not_this_game, append = false } = {}
) {
  const risk = riskiest_assumption === undefined ? undefined : String(riskiest_assumption ?? "").trim();
  if (risk === "") throw new Error('Name the riskiest assumption in a sentence, for example --riskiest "players will race a clock without a rival".');
  const result = updateState(projectDir, (state) => {
    const cur = state.intent && typeof state.intent === "object"
      ? { ...emptyIntent(), ...state.intent }
      : emptyIntent();
    if (hook !== undefined) cur.hook = String(hook ?? "").trim();
    if (risk !== undefined) state.handoff = { ...state.handoff, riskiest_assumption: risk, updated_at: new Date().toISOString() };
    if (player_experience !== undefined) cur.player_experience = String(player_experience ?? "").trim();
    if (emotional_arc !== undefined) cur.emotional_arc = String(emotional_arc ?? "").trim();
    if (anti_feelings !== undefined) {
      const next = cleanList(anti_feelings);
      cur.anti_feelings = append ? cleanList([...cur.anti_feelings, ...next]) : next;
    }
    if (not_this_game !== undefined) {
      const next = cleanList(not_this_game);
      cur.not_this_game = append ? cleanList([...cur.not_this_game, ...next]) : next;
    }
    cur.updated_at = new Date().toISOString();
    state.intent = cur;
    return { state, intent: getProjectIntent(projectDir, state) };
  });
  if (hook && writeVisionHook(projectDir, String(hook).trim())) result.vision_updated = true;
  return result;
}

/** Adds a structured creative commitment, intentional departure, non-goal, or open exploration item. */
export function addIntentCommitment(
  projectDir,
  {
    title,
    statement,
    kind = "pillar",
    status = "protected",
    rationale = "",
    not_a_bug_note = "",
  } = {}
) {
  const cleanTitle = String(title ?? "").trim();
  const cleanStatement = String(statement ?? "").trim();
  if (!cleanTitle || !cleanStatement) {
    throw new Error('A creative commitment needs both --title and --statement, e.g. ludic intent-add --title "Slow reload" --statement "Reload takes 1.8s so players commit to cover" --kind intentional_departure --status protected.');
  }
  if (!INTENT_KINDS.includes(kind)) {
    throw new Error(`Unknown intent kind "${kind}". Use: ${INTENT_KINDS.join(", ")}.`);
  }
  if (!INTENT_STATUSES.includes(status)) {
    throw new Error(`Unknown intent status "${status}". Use: ${INTENT_STATUSES.join(", ")}.`);
  }

  let guardrailWarning = null;
  if (status === "protected" && BUG_OR_ACCESSIBILITY_HINT.test(`${cleanTitle} ${cleanStatement}`)) {
    guardrailWarning =
      "Check whether this is truly a creative choice rather than a bug, accidental limitation, or accessibility barrier. Never protect crashes, softlocks, unreadable text, or inaccessible controls as creative intent.";
  }

  const res = updateState(projectDir, (state) => {
    const cur = state.intent && typeof state.intent === "object"
      ? { ...emptyIntent(), ...state.intent }
      : emptyIntent();
    cur.commitments = Array.isArray(cur.commitments) ? cur.commitments : [];
    const id = `INT-${String(cur.commitments.length + 1).padStart(3, "0")}`;
    const today = new Date().toISOString().slice(0, 10);
    const record = {
      id,
      title: cleanTitle,
      statement: cleanStatement,
      kind,
      status,
      rationale: String(rationale ?? "").trim(),
      not_a_bug_note: String(not_a_bug_note ?? "").trim(),
      created_at: today,
      updated_at: today,
      revision_history: [],
    };
    cur.commitments.push(record);
    if (kind === "non_goal" && !cur.not_this_game.includes(cleanStatement)) {
      cur.not_this_game.push(cleanStatement);
    }
    cur.updated_at = new Date().toISOString();
    state.intent = cur;
    return { state, record };
  });

  return { ...res, ...(guardrailWarning ? { guardrail_warning: guardrailWarning } : {}) };
}

/** Updates or intentionally revises an existing creative commitment, preserving revision history. */
export function updateIntentCommitment(
  projectDir,
  id,
  { title, statement, kind, status, rationale, not_a_bug_note, reason } = {}
) {
  if (!id) throw new Error('Give a commitment ID, e.g. ludic intent-update INT-001 --status revised --reason "...".');
  if (kind !== undefined && !INTENT_KINDS.includes(kind)) {
    throw new Error(`Unknown intent kind "${kind}". Use: ${INTENT_KINDS.join(", ")}.`);
  }
  if (status !== undefined && !INTENT_STATUSES.includes(status)) {
    throw new Error(`Unknown intent status "${status}". Use: ${INTENT_STATUSES.join(", ")}.`);
  }

  return updateState(projectDir, (state) => {
    const cur = state.intent && typeof state.intent === "object" ? state.intent : null;
    const record = cur?.commitments?.find((c) => c.id === id);
    if (!record) {
      throw new Error(`There is no intent commitment "${id}". Run "ludic intent" to see recorded commitments.`);
    }
    const prevStatus = record.status;
    if (prevStatus === "protected" && status && status !== "protected" && !String(reason ?? rationale ?? "").trim()) {
      throw new Error(`Changing protected commitment ${id} to "${status}" requires --reason explaining the tradeoff.`);
    }
    const now = new Date().toISOString();
    record.revision_history = Array.isArray(record.revision_history) ? record.revision_history : [];
    record.revision_history.push({
      date: now.slice(0, 10),
      from_status: prevStatus,
      to_status: status || prevStatus,
      previous_statement: record.statement,
      reason: String(reason ?? rationale ?? "Updated commitment").trim(),
    });
    if (title !== undefined) record.title = String(title).trim();
    if (statement !== undefined) record.statement = String(statement).trim();
    if (kind !== undefined) record.kind = kind;
    if (status !== undefined) record.status = status;
    if (rationale !== undefined) record.rationale = String(rationale).trim();
    if (not_a_bug_note !== undefined) record.not_a_bug_note = String(not_a_bug_note).trim();
    record.updated_at = now.slice(0, 10);
    cur.updated_at = now;
    return { state, record };
  });
}

function hasReversalTension(proposalTokens, commitmentTokens, proposalText) {
  const pLower = String(proposalText ?? "").toLowerCase();
  for (const [a, b] of REVERSAL_PAIRS) {
    const aInC = commitmentTokens.has(a) || commitmentTokens.has(stem(a));
    const bInP = proposalTokens.has(b) || proposalTokens.has(stem(b)) || pLower.includes(b);
    const bInC = commitmentTokens.has(b) || commitmentTokens.has(stem(b));
    const aInP = proposalTokens.has(a) || proposalTokens.has(stem(a)) || pLower.includes(a);
    if ((aInC && bInP) || (bInC && aInP)) return [a, b];
  }
  return null;
}

function isNegatedInProposal(text, overlapTokens) {
  const lower = String(text ?? "").toLowerCase();
  return overlapTokens.some((tok) => {
    const escaped = tok.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`\\b(?:avoid|no|without|don't|do not|never|prevent|keep out|forbid|skip)\\s+(?:[a-z0-9-]+\\s+){0,2}${escaped}\\w*\\b`, "i").test(lower);
  });
}

/**
 * Checks a proposed change, prompt, or experiment hypothesis against the project's
 * protected commitments, intentional departures, explicit non-goals, and rejected decisions.
 * Never silently overrules—always surfaces conflicts and frames the tradeoff clearly.
 */
export function checkIntentConflicts(projectDirOrState, proposalText, { includeDecisions = true } = {}) {
  const text = String(proposalText ?? "").trim();
  if (!text) return { has_conflicts: false, conflicts: [], checked_count: 0 };

  const state = typeof projectDirOrState === "string" ? loadState(projectDirOrState) : projectDirOrState;
  const intent = getProjectIntent(typeof projectDirOrState === "string" ? projectDirOrState : null, state);
  const pTokens = tokensOf(text);
  const conflicts = [];
  let checkedCount = 0;

  const pushConflict = (entry) => {
    if (!conflicts.some((c) => c.source_id === entry.source_id && c.statement === entry.statement)) {
      conflicts.push(entry);
    }
  };

  // 1. Check explicit non-goals & anti-feelings
  for (let i = 0; i < intent.not_this_game.length; i += 1) {
    const item = intent.not_this_game[i];
    checkedCount += 1;
    const cTokens = tokensOf(item);
    const overlap = [...cTokens].filter((t) => pTokens.has(t));
    if (overlap.length >= 1 && !isNegatedInProposal(text, overlap)) {
      pushConflict({
        source_id: `NON-GOAL-${i + 1}`,
        source_kind: "non_goal",
        status: "protected",
        title: "Explicit Non-Goal",
        statement: item,
        rationale: "Listed under what this game should NOT become.",
        matched_terms: [...new Set(overlap)].slice(0, 5),
        tradeoff_prompt: `This proposal overlaps with an explicit non-goal ("${item}"). Present the tradeoff to the creator before proceeding, or revise the non-goal intentionally.`,
      });
    }
  }

  for (let i = 0; i < intent.anti_feelings.length; i += 1) {
    const item = intent.anti_feelings[i];
    checkedCount += 1;
    const cTokens = tokensOf(item);
    const overlap = [...cTokens].filter((t) => pTokens.has(t));
    if (overlap.length >= 1 && !isNegatedInProposal(text, overlap)) {
      pushConflict({
        source_id: `ANTI-FEELING-${i + 1}`,
        source_kind: "anti_feeling",
        status: "protected",
        title: "Anti-Feeling",
        statement: item,
        rationale: "Listed as an emotional response to avoid.",
        matched_terms: [...new Set(overlap)].slice(0, 5),
        tradeoff_prompt: `This proposal may push the game toward an anti-feeling ("${item}"). Confirm with the creator whether this tradeoff is acceptable.`,
      });
    }
  }

  // 2. Check protected commitments & intentional departures
  for (const c of intent.protected_commitments) {
    checkedCount += 1;
    const cTokens = tokensOf(`${c.title} ${c.statement}`);
    const overlap = [...cTokens].filter((t) => pTokens.has(t));
    const reversal = hasReversalTension(pTokens, cTokens, text);
    const hasMutatingVerb = REMOVING_VERB.test(text);

    if (c.kind === "non_goal") {
      if (overlap.length >= 1 && !isNegatedInProposal(text, overlap)) {
        pushConflict({
          source_id: c.id,
          source_kind: c.kind,
          status: c.status,
          title: c.title,
          statement: c.statement,
          rationale: c.rationale,
          matched_terms: [...new Set(overlap)].slice(0, 5),
          tradeoff_prompt: `Touches protected non-goal ${c.id} ("${c.title}"). Surface the tradeoff rather than silently overriding it; revise via "ludic intent-update ${c.id} --status revised --reason ..." if intentional.`,
        });
      }
      continue;
    }

    const strongTension =
      (overlap.length >= 1 && Boolean(reversal)) ||
      (overlap.length >= 2 && hasMutatingVerb) ||
      (c.kind === "intentional_departure" && overlap.length >= 1 && hasMutatingVerb);

    if (strongTension) {
      pushConflict({
        source_id: c.id,
        source_kind: c.kind,
        status: c.status,
        title: c.title,
        statement: c.statement,
        rationale: c.rationale,
        matched_terms: [...new Set([...overlap, ...(reversal || [])])].slice(0, 6),
        tradeoff_prompt: `May conflict with protected ${c.kind.replace("_", " ")} ${c.id} ("${c.title}": ${c.statement}). Present the tradeoff to the creator instead of smoothing it away, or update it intentionally with "ludic intent-update ${c.id}".`,
      });
    }
  }

  // 3. Check protected or rejected decisions
  if (includeDecisions) {
    for (const d of [...intent.protected_decisions, ...intent.rejected_decisions]) {
      checkedCount += 1;
      const dTokens = tokensOf(`${d.title} ${d.decision}`);
      const overlap = [...dTokens].filter((t) => pTokens.has(t));
      const reversal = hasReversalTension(pTokens, dTokens, text);
      if (d.status === "rejected" && overlap.length >= 2) {
        pushConflict({
          source_id: d.id,
          source_kind: "rejected_decision",
          status: "rejected",
          title: d.title,
          statement: d.decision,
          rationale: d.rationale || "Previously rejected decision.",
          matched_terms: [...new Set(overlap)].slice(0, 5),
          tradeoff_prompt: `Resembles previously rejected decision ${d.id} ("${d.title}"). Review why it was rejected (${d.rationale || "see DECISIONS.md"}) before reintroducing it.`,
        });
      } else if (d.protection === "protected" && overlap.length >= 1 && (reversal || REMOVING_VERB.test(text))) {
        pushConflict({
          source_id: d.id,
          source_kind: "protected_decision",
          status: "protected",
          title: d.title,
          statement: d.decision,
          rationale: d.rationale || "",
          matched_terms: [...new Set([...overlap, ...(reversal || [])])].slice(0, 5),
          tradeoff_prompt: `May conflict with protected decision ${d.id} ("${d.title}"). Confirm with the creator before changing or superseding it.`,
        });
      }
    }
  }

  return {
    has_conflicts: conflicts.length > 0,
    conflicts,
    checked_count: checkedCount,
  };
}

/** Compact summary lines for HANDOFF.md so protected intent never scrolls off. */
export function intentHandoffLines(projectDir, state) {
  const intent = getProjectIntent(projectDir, state);
  if (!intent.has_intent) return [];
  const lines = ["## Creative Intent & Protected Commitments", ""];
  if (intent.hook) lines.push(`- **Hook:** ${intent.hook}`);
  if (intent.player_experience) lines.push(`- **Target Player Experience:** ${intent.player_experience}`);
  if (intent.emotional_arc) lines.push(`- **Emotional Arc:** ${intent.emotional_arc}`);
  if (intent.anti_feelings.length) lines.push(`- **Anti-Feelings (Avoid):** ${intent.anti_feelings.join("; ")}`);
  if (intent.not_this_game.length) lines.push(`- **Not This Game (Non-Goals):** ${intent.not_this_game.join("; ")}`);
  if (intent.protected_commitments.length) {
    lines.push("- **Protected Commitments & Intentional Departures (present tradeoffs before changing; do not confuse bugs with intent):**");
    for (const c of intent.protected_commitments) {
      const tag = c.kind === "intentional_departure" ? "intentional departure" : c.kind.replace("_", " ");
      const why = c.rationale ? ` — why: ${c.rationale}` : "";
      lines.push(`  - **${c.id}** (${tag}): ${c.title} — ${c.statement}${why}`);
    }
  }
  if (intent.protected_decisions.length) {
    lines.push("- **Protected Decisions:**");
    for (const d of intent.protected_decisions) {
      lines.push(`  - **${d.id}**: ${d.title} — ${d.decision}${d.rationale ? ` (why: ${d.rationale})` : ""}`);
    }
  }
  if (intent.negotiable_commitments.length) {
    lines.push(`- **Negotiable / Tunable Areas:** ${intent.negotiable_commitments.map((c) => `${c.id} ${c.title}`).join("; ")}`);
  }
  if (intent.unresolved_commitments.length) {
    lines.push(`- **Unresolved Creative Questions:** ${intent.unresolved_commitments.map((c) => `${c.id} ${c.title}`).join("; ")}`);
  }
  if (intent.vision_pillars.length) {
    lines.push(`- **Vision Pillars (from VISION.md):** ${intent.vision_pillars.slice(0, 5).join("; ")}`);
  }
  lines.push("");
  return lines;
}
