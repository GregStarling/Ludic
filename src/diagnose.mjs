/**
 * Searches and formats the Ludic Diagnostic Field Guide (LUDIC-M13) directly from handbook/.
 * Keeps handbook/methods/diagnostic-field-guide.md as the single source of truth.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GUIDE_REL = path.join("handbook", "methods", "diagnostic-field-guide.md");

const FIELD_MAP = {
  "also sounds like": "also_sounds_like",
  "craft vocabulary": "craft_vocabulary",
  "competing root causes": "competing_root_causes",
  "diagnostic questions": "diagnostic_questions",
  "cheapest experiment ($0)": "cheapest_experiment",
  "remedies & tradeoffs": "remedies_and_tradeoffs",
  "how to verify": "how_to_verify",
};

const SYNONYMS = {
  floaty: ["float", "moon", "gravity", "hang", "light"],
  sliding: ["slide", "skate", "skating", "ice", "slippery", "traction"],
  stutter: ["stuttering", "hitch", "hitches", "lag", "choppy", "freeze", "fps"],
  miniature: ["tiny", "dollhouse", "toy", "scale", "proportions"],
  unresponsive: ["laggy", "eaten", "dropped", "ignored", "delayed", "sticky", "sluggish"],
  fake: ["scripted", "hardcoded", "railroaded", "movie", "demo", "unplayable"],
  mushy: ["pillowy", "impactless", "weightless", "hollow", "soft"],
  blurry: ["mixels", "shimmer", "pixel", "fuzzy"],
  lost: ["exit", "miss", "missing", "confused", "wandering", "unclear"],
  plastic: ["shiny", "flat", "pasted", "tiling", "roughness"],
  dead: ["empty", "copied", "sterile", "artificial", "silent"],
  unfair: ["cheap", "instant", "unavoidable", "telegraph"],
  clipped: ["clipping", "tunneling", "wall", "stuck", "snag"],
  puzzle: ["guessing", "unsolvable", "aha", "clue", "stuck", "hint", "undo"],
  money: ["gold", "currency", "inflation", "prices", "sink", "faucet", "resources", "oversupply"],
  grind: ["grinding", "farming", "chore", "rewards", "progression", "checklist"],
  story: ["choices", "hollow", "dialogue", "promise", "branching", "cosmetic", "forgotten"],
  ai: ["omniscient", "guards", "clump", "pathfinding", "navmesh", "stealth", "npc"],
  multiplayer: ["online", "jumpy", "jitter", "rubber", "banding", "netcode", "desync", "latency"],
  rhythm: ["beat", "sync", "calibration", "timing", "early", "late", "bluetooth"],
  colorblind: ["colors", "muted", "captions", "assist", "remap", "fatigue", "accessibility"],
  lighting: ["flat", "interior", "interiors", "detached", "floating", "contact", "shadows", "ao"],
  popin: ["pop", "pops", "lod", "tiling", "repeating", "terrain", "distant", "impostor"],
};

const SYNONYM_LOOKUP = new Map();
for (const [root, variants] of Object.entries(SYNONYMS)) {
  SYNONYM_LOOKUP.set(root, [root, ...variants]);
  for (const v of variants) SYNONYM_LOOKUP.set(v, [root, ...variants]);
}

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "but", "by", "can", "do", "does", "for",
  "from", "get", "has", "have", "how", "if", "in", "into", "is", "it", "its", "just",
  "like", "make", "making", "me", "my", "of", "on", "or", "our", "out", "player",
  "players", "really", "should", "so", "some", "something", "that", "the", "their",
  "them", "then", "there", "they", "this", "to", "too", "want", "way", "we", "what",
  "when", "where", "which", "who", "why", "will", "with", "without", "would", "you",
  "your", "game", "games", "feel", "feels", "feeling",
]);

function tokenize(text) {
  const raw = String(text ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  const filtered = raw.filter((w) => !STOP_WORDS.has(w));
  return filtered.length ? filtered : raw;
}

/** Parses handbook/methods/diagnostic-field-guide.md into disciplines and symptom records. */
export function loadDiagnosticGuide(repoRoot = REPO_ROOT) {
  const file = path.join(repoRoot, GUIDE_REL);
  if (!fs.existsSync(file)) {
    throw new Error(`Diagnostic field guide missing at ${file}.`);
  }
  const text = fs.readFileSync(file, "utf8");
  const lines = text.split(/\r?\n/);
  const disciplines = [];
  const symptoms = [];
  let currentDiscipline = null;
  let current = null;

  const flush = () => {
    if (current) {
      symptoms.push(current);
      current = null;
    }
  };

  for (const line of lines) {
    const h2 = /^##\s+(.+)$/.exec(line);
    if (h2) {
      flush();
      currentDiscipline = h2[1].trim();
      if (!disciplines.includes(currentDiscipline)) disciplines.push(currentDiscipline);
      continue;
    }
    const h3 = /^###\s+(SYM-\d+):\s+"?([^"]+)"?\s*$/.exec(line);
    if (h3) {
      flush();
      current = {
        id: h3[1].trim(),
        symptom: h3[2].trim(),
        discipline: currentDiscipline || "General",
        also_sounds_like: "",
        craft_vocabulary: "",
        competing_root_causes: "",
        diagnostic_questions: "",
        cheapest_experiment: "",
        remedies_and_tradeoffs: "",
        how_to_verify: "",
      };
      continue;
    }
    if (!current) continue;
    const bullet = /^-\s+\*\*([^:*]+):\*\*\s*(.+)$/.exec(line);
    if (bullet) {
      const key = FIELD_MAP[bullet[1].trim().toLowerCase()];
      if (key) current[key] = bullet[2].trim();
    }
  }
  flush();

  return {
    handbook_id: "LUDIC-M13",
    source: GUIDE_REL.split(path.sep).join("/"),
    disciplines,
    symptoms,
  };
}

function scoreEntry(entry, tokens, rawQuery) {
  const symptomL = entry.symptom.toLowerCase();
  const aliasL = entry.also_sounds_like.toLowerCase();
  const vocabL = entry.craft_vocabulary.toLowerCase();
  const causesL = entry.competing_root_causes.toLowerCase();
  const discL = entry.discipline.toLowerCase();
  const restL = `${entry.diagnostic_questions} ${entry.cheapest_experiment} ${entry.remedies_and_tradeoffs}`.toLowerCase();

  let score = 0;
  if (rawQuery && symptomL.includes(rawQuery)) score += 20;
  if (rawQuery && aliasL.includes(rawQuery)) score += 16;

  for (const token of tokens) {
    const family = SYNONYM_LOOKUP.get(token) || [token];
    let best = 0;
    for (const term of family) {
      const exactBonus = term === token ? 1.2 : 0.8;
      if (symptomL.includes(term)) best = Math.max(best, 8 * exactBonus);
      if (aliasL.includes(term)) best = Math.max(best, 7 * exactBonus);
      if (vocabL.includes(term)) best = Math.max(best, 5 * exactBonus);
      if (causesL.includes(term)) best = Math.max(best, 4 * exactBonus);
      if (discL.includes(term)) best = Math.max(best, 3 * exactBonus);
      if (restL.includes(term)) best = Math.max(best, 2 * exactBonus);
    }
    score += best;
  }
  return Number(score.toFixed(2));
}

/** Matches a plain-English symptom description, discipline filter, or SYM-XX ID. */
export function diagnoseSymptom(query = "", { discipline, id, limit = 5, repoRoot = REPO_ROOT } = {}) {
  const guide = loadDiagnosticGuide(repoRoot);
  if (id) {
    const wanted = String(id).trim().toUpperCase();
    const hit = guide.symptoms.find((s) => s.id === wanted);
    if (!hit) {
      throw new Error(`Unknown symptom ID "${id}". Valid IDs: ${guide.symptoms.map((s) => s.id).join(", ")}.`);
    }
    return {
      schema_version: "1.0.0",
      handbook_id: guide.handbook_id,
      source: guide.source,
      query: wanted,
      matches: [{ ...hit, score: 100 }],
      total_symptoms: guide.symptoms.length,
    };
  }

  let pool = guide.symptoms;
  if (discipline) {
    const needle = String(discipline).trim().toLowerCase();
    pool = pool.filter((s) => s.discipline.toLowerCase().includes(needle));
    if (!pool.length) {
      throw new Error(`No discipline matching "${discipline}". Available: ${guide.disciplines.join(", ")}.`);
    }
  }

  const rawQuery = String(query ?? "").trim().toLowerCase();
  if (!rawQuery) {
    return {
      schema_version: "1.0.0",
      handbook_id: guide.handbook_id,
      source: guide.source,
      query: "",
      disciplines: guide.disciplines,
      matches: pool.slice(0, discipline ? pool.length : limit).map((s) => ({ ...s, score: null })),
      directory: guide.symptoms.map((s) => ({ id: s.id, discipline: s.discipline, symptom: s.symptom })),
      total_symptoms: guide.symptoms.length,
    };
  }

  const tokens = tokenize(rawQuery);
  const ranked = pool
    .map((entry) => ({ ...entry, score: scoreEntry(entry, tokens, rawQuery) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, Math.max(1, Math.min(20, Number(limit) || 5)));

  return {
    schema_version: "1.0.0",
    handbook_id: guide.handbook_id,
    source: guide.source,
    query: String(query).trim(),
    matches: ranked,
    total_symptoms: guide.symptoms.length,
  };
}

/** Formats diagnosis output cleanly for novice and experienced developers. */
export function formatDiagnosis(result) {
  const lines = [`Ludic Diagnostic Field Guide (${result.handbook_id} • ${result.source})`];
  if (!result.query && result.directory) {
    lines.push("", `Disciplines (${result.disciplines.length}): ${result.disciplines.join(", ")}`, "");
    for (const item of result.directory) lines.push(`- ${item.id} [${item.discipline}]: "${item.symptom}"`);
    lines.push("", 'Search by symptom: ludic diagnose "the jump feels floaty"');
    return lines.join("\n");
  }
  if (!result.matches.length) {
    lines.push("", `No direct match for "${result.query}". Run "ludic diagnose" to list all ${result.total_symptoms} symptoms, or describe what the player sees/feels.`);
    return lines.join("\n");
  }
  for (const m of result.matches) {
    lines.push(
      "",
      `=== ${m.id}: "${m.symptom}" (${m.discipline}) ===`,
      `Craft vocabulary: ${m.craft_vocabulary}`,
      `Competing root causes: ${m.competing_root_causes}`,
      `Diagnostic questions: ${m.diagnostic_questions}`,
      `Cheapest experiment ($0): ${m.cheapest_experiment}`,
      `Remedies & tradeoffs: ${m.remedies_and_tradeoffs}`,
      `How to verify: ${m.how_to_verify}`
    );
  }
  return lines.join("\n");
}
