/**
 * Searches, explores, and formats the Ludic Game Design & Craft Vocabulary (LUDIC-V00..V07)
 * directly from handbook/vocabulary/. Zero external dependencies; handbook/ remains the single source of truth.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseFrontmatter } from "./handbook.mjs";
import { diagnoseSymptom } from "./diagnose.mjs";
import { checkIntentConflicts, getProjectIntent } from "./intent.mjs";
import { resolveScene, sceneIndex, sceneMode, sceneParagraphs } from "./scene-prompt.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VOCAB_DIR_REL = path.join("handbook", "vocabulary");
const VALID_PROMPT_MODES = new Set(["auto", "build", "diagnose", "audit", "learn"]);

const FIELD_MAP = {
  layer: "layer",
  aliases: "aliases_raw",
  "sounds like": "sounds_like_raw",
  "plain-english meaning": "meaning",
  "player outcome": "player_outcome",
  "fits best": "fits_best",
  "avoid / counterproductive when": "avoid_when",
  "tradeoffs & risks": "tradeoffs",
  "related & alternatives": "related_text",
  "applies to": "applies_to_raw",
  "epistemic tier": "epistemic_tier",
  "how to evaluate": "how_to_evaluate",
};

// Spell sections (handbook/vocabulary entries in the fuller format, e.g. VOC-082).
// Each may hold inline text, indented sub-bullets, or both; all are optional.
const SPELL_FIELD_MAP = {
  "decisions to make": "decisions",
  "settings to tune": "settings",
  "versions to try": "versions",
  "common mistakes": "mistakes",
  "seen in": "seen_in",
};

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "but", "by", "can", "do", "does", "for",
  "from", "get", "give", "gives", "had", "has", "have", "how", "i", "if", "in", "into",
  "is", "it", "its", "just", "like", "make", "making", "me", "more", "my", "no", "not",
  "of", "on", "or", "our", "out", "player", "players", "really", "should", "so", "some",
  "something", "that", "the", "their", "them", "then", "there", "they", "thing", "things",
  "this", "to", "too", "up", "us", "want", "way", "we", "what", "when", "where", "which",
  "who", "why", "will", "with", "without", "would", "you", "your", "game", "games", "feel",
  "feels", "feeling", "about", "happen", "bad",
]);

const SYNONYMS = {
  coyote: ["ledge", "edge", "forgiving", "grace", "late", "jump", "platform"],
  buffer: ["buffering", "early", "landing", "queue", "eaten", "dropped", "ignored"],
  jump: ["jumping", "hop", "floaty", "gravity", "fall", "leap"],
  movement: ["move", "moving", "locomotion", "slide", "sliding", "ice", "momentum", "friction", "inertia", "acceleration", "turn"],
  weight: ["heavy", "heavier", "heft", "weighty", "weightless", "inertia", "momentum", "follow-through"],
  camera: ["view", "framing", "look", "ahead", "dizzy", "nausea", "occlude", "occlusion", "wall", "clip", "perspective", "fov", "zoom", "damped", "rigid", "intense"],
  telegraph: ["windup", "wind-up", "warning", "warn", "anticipate", "anticipation", "recognize", "boss", "incoming", "tell"],
  orthogonal: ["differentiation", "different", "situational", "weapon", "weapons", "upgrade", "upgrades", "distinct", "niche", "stat"],
  dominant: ["repetitive", "same", "optimal", "boring", "spam", "degenerate", "tactic", "depth"],
  random: ["rng", "luck", "chance", "coin", "flip", "uncertainty", "procgen", "procedural", "seed", "seeded"],
  puzzle: ["puzzles", "clever", "aha", "insight", "spatial", "logic", "constraint", "solve", "solvable", "guessing", "tile", "connect", "rotate"],
  economy: ["money", "gold", "currency", "price", "prices", "inflation", "sink", "faucet", "scarcity", "shop", "spend", "save"],
  progression: ["level", "leveling", "xp", "unlock", "unlocks", "grind", "grinding", "horizontal", "vertical", "meta", "run", "roguelite", "roguelike"],
  stealth: ["guard", "guards", "suspicious", "suspicion", "hear", "see", "perception", "patrol", "investigate", "hide", "omniscient", "cheat"],
  npc: ["enemy", "enemies", "ai", "clump", "stuck", "pathfinding", "navmesh", "crowd", "flank", "schedule", "routine", "fsm", "goap"],
  narrative: ["story", "dialogue", "conversation", "promise", "remember", "branch", "branching", "ending", "flag", "relationship", "hollow"],
  combat: ["attack", "hit", "hits", "parry", "block", "dodge", "iframe", "stagger", "knockback", "poise", "telegraph", "combo", "sponge", "boss", "heavy"],
  impact: ["hitstop", "weight", "weightless", "mushy", "pillowy", "juice", "shake", "feedback", "haptics"],
  rhythm: ["beat", "music", "sync", "synchronization", "timing", "calibration", "latency"],
  cozy: ["relaxed", "calm", "garden", "chore", "chores", "sandbox", "creative", "toy", "undo", "rewind"],
  multiplayer: ["coop", "friends", "together", "online", "network", "netcode", "lag", "jitter", "jumpy", "prediction", "interpolation"],
  accessibility: ["colorblind", "color", "caption", "captions", "subtitle", "remap", "remapping", "assist", "reduced", "motion", "hold", "toggle"],
  lighting: ["light", "lights", "gi", "illumination", "bounce", "baked", "lightmap", "probe", "lumen", "flat", "dark", "interior"],
  shadow: ["shadows", "ao", "ssao", "gtao", "contact", "floating", "hover", "detached", "grounded"],
  reflection: ["reflections", "ssr", "mirror", "cubemap", "ray", "tracing", "pathtracing", "fresnel", "glossy", "shiny"],
  material: ["materials", "pbr", "roughness", "metallic", "plastic", "texture", "tiling", "decal", "weathering", "sss", "normal"],
  geometry: ["lod", "hlod", "pop", "impostor", "nanite", "meshlet", "culling", "instancing", "modular", "silhouette", "streaming"],
  atmosphere: ["fog", "sky", "cloud", "clouds", "water", "ocean", "wave", "waves", "foliage", "grass", "wind", "rain", "weather"],
  postprocess: ["bloom", "hdr", "tonemap", "aces", "agx", "lut", "dof", "blur", "taa", "dlss", "fsr", "xess", "msaa", "fxaa", "jagged", "shimmer"],
  animation: ["rig", "ik", "foot", "feet", "skate", "blend", "cloth", "hair", "particle", "particles", "vfx", "ragdoll", "destruction"],
  performance: ["fps", "stutter", "hitch", "budget", "profile", "profiling", "pso", "shader", "overdraw", "batch", "batching"],
  explore: ["exploration", "lost", "landmark", "landmarks", "signpost", "wayfinding", "shortcut", "backtrack", "gate", "hub"],
  vehicle: ["car", "driving", "drift", "drifting", "traction", "grip", "slip", "racing", "tire", "suspension"],
};

const SYNONYM_LOOKUP = new Map();
for (const [root, variants] of Object.entries(SYNONYMS)) {
  const family = [...new Set([root, ...variants])];
  for (const word of family) {
    // Key each word by its stem too, so "friend" finds the family of "friends".
    for (const key of new Set([word, stem(word)])) {
      const existing = SYNONYM_LOOKUP.get(key) || [];
      SYNONYM_LOOKUP.set(key, [...new Set([...existing, ...family])]);
    }
  }
}

function stem(word) {
  let w = word;
  if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 5 && w.endsWith("iest")) w = w.slice(0, -4) + "y";
  else if (w.length > 4 && w.endsWith("ier")) w = w.slice(0, -3) + "y";
  else if (w.length > 4 && w.endsWith("ies")) w = w.slice(0, -3) + "y";
  else if (w.length > 4 && w.endsWith("es") && /(s|x|z|ch|sh)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 4 && w.endsWith("ed")) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us")) w = w.slice(0, -1);
  return w;
}

function tokenize(text, keepStop = false) {
  const raw = String(text ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9+]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  if (keepStop) return raw;
  const filtered = raw.filter((w) => !STOP_WORDS.has(w));
  return filtered.length ? filtered : raw;
}

function splitList(text) {
  return String(text ?? "")
    .split(",")
    .map((s) => s.trim().replace(/^["']|["']$/g, ""))
    .filter(Boolean);
}

function parseQuotedList(text) {
  const quoted = [...String(text ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1].trim());
  return quoted.length ? quoted : splitList(text);
}

function parseAppliesTo(raw) {
  const out = { dimensions: [], genres: [], feelings: [], stages: [] };
  for (const segment of String(raw ?? "").split("|")) {
    const cleaned = segment.replace(/`/g, "").trim();
    const m = /^(dimension|dimensions|genres|genre|feelings|feeling|stages|stage):\s*(.+)$/i.exec(cleaned);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const vals = splitList(m[2]).map((v) => v.toLowerCase());
    if (key.startsWith("dimension")) out.dimensions = vals;
    else if (key.startsWith("genre")) out.genres = vals;
    else if (key.startsWith("feeling")) out.feelings = vals;
    else if (key.startsWith("stage")) out.stages = vals.map(Number).filter(Number.isFinite);
  }
  return out;
}

function parseFeelingMap(indexContent) {
  const map = {};
  const lines = indexContent.split(/\r?\n/);
  let inTable = false;
  for (const line of lines) {
    if (/^##\s+4\.\s+Choose the Feeling First/i.test(line)) {
      inTable = true;
      continue;
    }
    if (inTable && /^##\s+/.test(line)) break;
    if (!inTable || !line.startsWith("|")) continue;
    const cols = line.split("|").map((c) => c.trim()).filter(Boolean);
    if (cols.length < 3 || cols[0].startsWith("---") || /^Intended feeling/i.test(cols[0])) continue;
    const label = cols[0].replace(/\*\*/g, "").trim();
    const keys = label.toLowerCase().split(/[\/,]+/).map((s) => s.trim()).filter(Boolean);
    const vocIds = [...cols[2].matchAll(/\bVOC-\d{3}\b/g)].map((m) => m[0]);
    const entry = { label, questions: cols[1], concepts: vocIds };
    for (const k of keys) map[k] = entry;
  }
  return map;
}

/** Turns parsed spell sections into concept fields: lists for decisions and versions, text for the rest. */
function spellSections(spell = {}) {
  const out = {};
  for (const [key, { text, items }] of Object.entries(spell)) {
    if (key === "decisions" || key === "versions") {
      const list = items.length ? items : text ? [text] : [];
      if (list.length) out[key] = list;
    } else {
      const joined = [text, ...items].filter(Boolean).join(" ");
      if (joined) out[key] = joined;
    }
  }
  return out;
}

/** The questions a spell entry asks the creator: the italic lead of each decision. */
export function decisionQuestions(concept) {
  return (concept?.decisions || [])
    .map((d) => /^\*([^*]+)\*/.exec(d)?.[1]?.trim())
    .filter(Boolean);
}

/**
 * A compact index of every vocabulary entry, one line each, small enough for an agent to read
 * whole and pick entries by meaning rather than by shared words. Built from the entries' own text.
 * detail: "lean" (ID, name, feelings) or "outcome" (adds the first sentence of the player outcome).
 */
export function buildVocabularyIndex({ detail = "lean", repoRoot = REPO_ROOT } = {}) {
  const catalog = loadVocabularyCatalog(repoRoot);
  const plain = (s) => String(s || "").replace(/\*\*|`|\*/g, "").replace(/\s+/g, " ").trim();
  const firstSentence = (s) => {
    const t = plain(s);
    const m = /^(.+?[.!?])(\s|$)/.exec(t);
    const out = m ? m[1] : t;
    return out.length > 140 ? `${out.slice(0, 137).trimEnd()}…` : out;
  };
  const concepts = [...catalog.concepts].sort((a, b) => a.id.localeCompare(b.id));
  const lines = concepts.map((c) => {
    let line = `${c.id} ${plain(c.term)}`;
    if (c.feelings.length) line += ` [${c.feelings.join(", ")}]`;
    if (detail === "outcome" && c.player_outcome) line += ` — ${firstSentence(c.player_outcome)}`;
    return line;
  });
  return {
    handbook_id: catalog.handbook_id,
    mode: "index",
    detail,
    total_concepts: concepts.length,
    lines,
    how_to_use:
      "Read every line, pick the 1-3 entries that best match what the creator wants or what feels wrong (by meaning, not shared words), then open each with `ludic vocab --id VOC-XXX`. If none fits, say plainly that Ludic's vocabulary does not cover it yet.",
  };
}

/** Text form of buildVocabularyIndex for the CLI. */
export function formatVocabularyIndex(index) {
  return [
    `Ludic vocabulary index (${index.handbook_id} • ${index.total_concepts} entries, one per line)`,
    index.how_to_use,
    "",
    ...index.lines,
  ].join("\n");
}

/** Loads and parses handbook/vocabulary/*.md directly from disk. */
export function loadVocabularyCatalog(repoRoot = REPO_ROOT) {
  const vocabDir = path.join(repoRoot, VOCAB_DIR_REL);
  if (!fs.existsSync(vocabDir)) {
    throw new Error(`Vocabulary directory missing at ${vocabDir}.`);
  }

  const files = fs
    .readdirSync(vocabDir)
    .filter((f) => f.endsWith(".md"))
    .sort();

  const domains = [];
  const concepts = [];
  let feelingMap = {};

  for (const file of files) {
    const full = path.join(vocabDir, file);
    const rel = path.join(VOCAB_DIR_REL, file).split(path.sep).join("/");
    const text = fs.readFileSync(full, "utf8");
    const meta = parseFrontmatter(text) || {};

    if (file === "INDEX.md") {
      feelingMap = parseFeelingMap(text);
      continue;
    }

    const domainTitle = String(meta.title || file).replace(/^Vocabulary\s+[—-]\s*/i, "").trim();
    const handbookId = meta.id || path.basename(file, ".md");
    domains.push({
      handbook_id: handbookId,
      domain: domainTitle,
      source: rel,
      summary: meta.summary || "",
    });

    const lines = text.split(/\r?\n/);
    let current = null;
    let spellKey = null;

    const flush = () => {
      if (!current) return;
      const applies = parseAppliesTo(current.applies_to_raw);
      const relatedIds = [...new Set([...current.related_text.matchAll(/\bVOC-\d{3}\b/g)].map((m) => m[0]))];
      const symptomIds = [...new Set([...current.related_text.matchAll(/\bSYM-\d{2}\b/g)].map((m) => m[0]))];
      const handbookRefs = [...new Set([
        ...`${current.related_text} ${current.meaning} ${current.avoid_when} ${current.epistemic_tier}`.matchAll(/\bLUDIC-[A-Z]\d{2}\b/g),
      ].map((m) => m[0]))];

      concepts.push({
        id: current.id,
        term: current.term,
        handbook_id: handbookId,
        domain: domainTitle,
        source: rel,
        layer: current.layer,
        aliases: splitList(current.aliases_raw),
        sounds_like: parseQuotedList(current.sounds_like_raw),
        meaning: current.meaning,
        player_outcome: current.player_outcome,
        fits_best: current.fits_best,
        avoid_when: current.avoid_when,
        tradeoffs: current.tradeoffs,
        related_text: current.related_text,
        related_ids: relatedIds,
        symptom_ids: symptomIds,
        handbook_refs: handbookRefs,
        dimensions: applies.dimensions,
        genres: applies.genres,
        feelings: applies.feelings,
        stages: applies.stages,
        epistemic_tier: current.epistemic_tier,
        how_to_evaluate: current.how_to_evaluate,
        ...spellSections(current.spell),
      });
      current = null;
    };

    for (const line of lines) {
      const h3 = /^###\s+(VOC-\d{3}):\s+(.+)$/.exec(line);
      if (h3) {
        flush();
        current = {
          id: h3[1].trim(),
          term: h3[2].trim(),
          layer: "",
          aliases_raw: "",
          sounds_like_raw: "",
          meaning: "",
          player_outcome: "",
          fits_best: "",
          avoid_when: "",
          tradeoffs: "",
          related_text: "",
          applies_to_raw: "",
          epistemic_tier: "",
          how_to_evaluate: "",
          spell: {},
        };
        spellKey = null;
        continue;
      }
      if (!current) continue;
      const bullet = /^-\s+\*\*([^:*]+):\*\*\s*(.*)$/.exec(line);
      if (bullet) {
        const label = bullet[1].trim().toLowerCase();
        const text = bullet[2].trim();
        const key = FIELD_MAP[label];
        if (key && text) current[key] = text;
        spellKey = SPELL_FIELD_MAP[label] || null;
        if (spellKey) current.spell[spellKey] = { text, items: [] };
        continue;
      }
      const sub = /^\s{2,}-\s+(.+)$/.exec(line);
      if (sub && spellKey) current.spell[spellKey].items.push(sub[1].trim());
      else if (line.trim()) spellKey = null;
    }
    flush();
  }

  return {
    handbook_id: "LUDIC-V00",
    source: `${VOCAB_DIR_REL.split(path.sep).join("/")}/INDEX.md`,
    domains,
    concepts,
    feeling_map: feelingMap,
  };
}

function genreMatches(concept, wantedGenre) {
  if (!wantedGenre) return true;
  const g = wantedGenre.toLowerCase().trim();
  if (concept.genres.includes("all")) return true;
  return concept.genres.some((cg) => cg === g || cg.includes(g) || g.includes(cg));
}

function dimensionMatches(concept, wantedDim) {
  if (!wantedDim) return true;
  const d = wantedDim.toLowerCase().trim();
  return !concept.dimensions.length || concept.dimensions.includes(d);
}

function feelingMatches(concept, wantedFeeling) {
  if (!wantedFeeling) return false;
  const f = wantedFeeling.toLowerCase().trim();
  return concept.feelings.some((cf) => cf === f || cf.includes(f) || f.includes(cf));
}

function stageMatches(concept, wantedStage) {
  if (!Number.isFinite(wantedStage)) return true;
  return !concept.stages.length || concept.stages.includes(wantedStage);
}

function buildContextWarning(concept, { genre, dimension, stage }) {
  const warnings = [];
  if (dimension && !dimensionMatches(concept, dimension)) {
    warnings.push(`Typically applies to ${concept.dimensions.join("/").toUpperCase()} games, not ${dimension.toUpperCase()}.`);
  }
  if (genre && !genreMatches(concept, genre)) {
    warnings.push(`Not a default fit for "${genre}" (fits best: ${concept.fits_best}).`);
  }
  if (Number.isFinite(stage) && !stageMatches(concept, stage)) {
    const earliest = Math.min(...concept.stages);
    if (stage < earliest) {
      warnings.push(`Usually deferred until Stage ${earliest}+ (currently Stage ${stage}); check if premature.`);
    }
  }
  if (!warnings.length) return null;
  return `${warnings.join(" ")} Caution: ${concept.avoid_when}`;
}

const WORD_START_CACHE = new Map();

/**
 * True when `needle` begins a word in `haystack`: "lock" finds "locks" and
 * "lockpicking" but not "block" or "unlocks"; "sell" does not find "cells".
 */
function startsWord(haystack, needle) {
  if (!needle) return false;
  let re = WORD_START_CACHE.get(needle);
  if (!re) {
    re = new RegExp(`(?:^|[^a-z0-9])${needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i");
    WORD_START_CACHE.set(needle, re);
  }
  return re.test(haystack);
}

/**
 * Whether the request's own words show up in an entry's name, aliases or
 * "sounds like" lines. A keyword score cannot tell "covered" from "nearest
 * thing we have", so a top match is only "strong" when the whole query is a
 * name or alias, or when at least two of the request's words (all of them for
 * a one-word request) begin a word there. Otherwise it is "weak": still shown,
 * but labeled as possibly not covered so a person or agent judges it.
 */
function matchStrength(concept, tokens, rawQuery) {
  const names = [concept.term, ...concept.aliases].map((n) => n.toLowerCase());
  if (rawQuery && names.some((n) => n === rawQuery || n.replace(/\s*\([^)]*\)/g, "").trim() === rawQuery)) {
    return { strength: "strong", evidence: [rawQuery] };
  }
  const words = [...new Set(tokens.filter((t) => t.length >= 3).map(stem))];
  // Naming the technique itself is enough on its own: the first word of the
  // entry's title when that title leads with a one-word name ("Disarm (...)").
  const head = /^([a-z0-9-]{5,})(?:\s*\(|$)/.exec(concept.term.toLowerCase());
  if (head && words.includes(stem(head[1]))) return { strength: "strong", evidence: [head[1]] };
  const hay = [...names, ...concept.sounds_like.map((x) => x.toLowerCase())].join(" | ");
  const evidence = words.filter((w) => startsWord(hay, w));
  const needed = Math.min(2, words.length);
  return { strength: needed > 0 && evidence.length >= needed ? "strong" : "weak", evidence };
}

function scoreConcept(concept, tokens, rawQuery, ctx) {
  const termL = concept.term.toLowerCase();
  const aliasesL = concept.aliases.map((a) => a.toLowerCase());
  const aliasesJoined = aliasesL.join(" | ");
  const soundsL = concept.sounds_like.join(" | ").toLowerCase();
  const meaningL = `${concept.meaning} ${concept.player_outcome}`.toLowerCase();
  const fitsL = `${concept.fits_best} ${concept.domain} ${concept.layer}`.toLowerCase();
  const avoidL = `${concept.avoid_when} ${concept.tradeoffs}`.toLowerCase();

  let score = 0;

  if (rawQuery) {
    if (concept.id.toLowerCase() === rawQuery) return 100;
    if (termL === rawQuery) score += 60;
    else if (startsWord(termL, rawQuery)) score += 32;

    if (aliasesL.some((a) => a === rawQuery)) score += 55;
    else if (aliasesL.some((a) => startsWord(a, rawQuery) && rawQuery.length >= 3)) score += 28;
    else if (startsWord(aliasesJoined, rawQuery) && rawQuery.length >= 3) score += 22;
    else {
      const bareTerm = termL.replace(/\s*\([^)]*\)/g, "").trim();
      const bareAliases = aliasesL.map((a) => a.replace(/\s*\([^)]*\)/g, "").trim());
      const phraseHits = [...new Set([bareTerm, ...bareAliases])].filter(
        (a) => a.includes(" ") && a.length >= 6 && startsWord(rawQuery, a)
      );
      if (phraseHits.length) {
        score += Math.min(40, 28 + phraseHits.length * 4);
      } else {
        const singleHits = [...new Set([bareTerm, ...bareAliases])].filter(
          (a) => !a.includes(" ") && a.length >= 6 && new RegExp(`\\b${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(rawQuery)
        );
        if (singleHits.length) score += Math.min(20, 12 + singleHits.length * 3);
      }
    }

    if (startsWord(soundsL, rawQuery) && rawQuery.length >= 4) score += 26;
    else if (concept.sounds_like.some((s) => {
      const sl = s.toLowerCase();
      return sl.length >= 12 && startsWord(rawQuery, sl);
    })) score += 26;
    if (startsWord(meaningL, rawQuery) && rawQuery.length >= 4) score += 16;
  }

  for (const token of tokens) {
    const stemmed = stem(token);
    const family = new Set([token, stemmed, ...(SYNONYM_LOOKUP.get(token) || []), ...(SYNONYM_LOOKUP.get(stemmed) || [])]);
    let best = 0;
    for (const candidate of family) {
      if (candidate.length < 2) continue;
      const isDirect = candidate === token || candidate === stemmed;
      const weight = isDirect ? 1.2 : 0.72;
      const wordRe = candidate.length <= 3 ? new RegExp(`\\b${candidate.replace(/[+]/g, "\\+")}\\b`, "i") : null;
      const has = (haystack) => (wordRe ? wordRe.test(haystack) : startsWord(haystack, candidate));

      if (has(termL)) best = Math.max(best, 10 * weight);
      if (has(aliasesJoined)) best = Math.max(best, 9 * weight);
      if (has(soundsL)) best = Math.max(best, 8 * weight);
      if (has(meaningL)) best = Math.max(best, 5.5 * weight);
      if (has(fitsL)) best = Math.max(best, 3.5 * weight);
      if (has(avoidL)) best = Math.max(best, 2 * weight);
    }
    score += best;
  }

  // Context adjustments
  if (score > 0 || !rawQuery) {
    if (ctx.feeling && feelingMatches(concept, ctx.feeling)) score += rawQuery ? 5 : 18;
    if (ctx.genre) {
      if (concept.genres.some((g) => g === ctx.genre || g.includes(ctx.genre))) score += rawQuery ? 4 : 12;
      else if (concept.genres.includes("all")) score += rawQuery ? 1 : 4;
      else score -= rawQuery ? 3 : 10;
    }
    if (ctx.dimension) {
      if (dimensionMatches(concept, ctx.dimension)) score += rawQuery ? 1 : 4;
      else score -= rawQuery ? 6 : 20;
    }
    if (Number.isFinite(ctx.stage)) {
      if (stageMatches(concept, ctx.stage)) score += rawQuery ? 1 : 3;
      else score -= rawQuery ? 2 : 6;
    }
  }

  return Number(score.toFixed(2));
}

function collectInapplicableExamples(catalog, { genre, dimension, stage }) {
  if (!genre && !dimension && !Number.isFinite(stage)) return [];
  const misfits = [];
  for (const c of catalog.concepts) {
    const dimBad = dimension && !dimensionMatches(c, dimension);
    const genreBad = genre && !genreMatches(c, genre) && !c.genres.includes("all");
    const stageEarly = Number.isFinite(stage) && c.stages.length && stage < Math.min(...c.stages);
    if (dimBad || (genreBad && c.handbook_id !== "LUDIC-V06") || stageEarly) {
      const reasons = [];
      if (dimBad) reasons.push(`targets ${c.dimensions.join("/").toUpperCase()} (your game is ${dimension.toUpperCase()})`);
      if (genreBad) reasons.push(`outside "${genre}" profile`);
      if (stageEarly) reasons.push(`typically Stage ${Math.min(...c.stages)}+ (currently Stage ${stage})`);
      misfits.push({
        id: c.id,
        term: c.term,
        domain: c.domain,
        reason: reasons.join("; "),
        avoid_when: c.avoid_when,
        priority: (dimBad ? 3 : 0) + (genreBad ? 2 : 0) + (stageEarly ? 1 : 0),
      });
    }
  }
  // Pick a diverse set across domains so guardrails are illustrative, not repetitive
  misfits.sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  const picked = [];
  const seenDomains = new Set();
  for (const item of misfits) {
    if (picked.length >= 4) break;
    if (!seenDomains.has(item.domain) || picked.length < 2) {
      seenDomains.add(item.domain);
      picked.push({ id: item.id, term: item.term, domain: item.domain, reason: item.reason, avoid_when: item.avoid_when });
    }
  }
  return picked;
}

function summarizeNeighbor(c) {
  return { id: c.id, term: c.term, domain: c.domain, meaning: c.meaning };
}

/**
 * Searches or explores Ludic's vocabulary catalog.
 * Supports plain-English intent lookup, term/alias lookup, exact ID, concept graph (--related),
 * and profile-based unknown-possibility discovery (--explore / --feeling / --genre / --dimension / --stage).
 */
export function lookupVocabulary(
  query = "",
  {
    id,
    domain,
    genre,
    dimension,
    feeling,
    stage,
    related,
    explore = false,
    limit,
    includeSymptoms = true,
    repoRoot = REPO_ROOT,
  } = {}
) {
  const catalog = loadVocabularyCatalog(repoRoot);
  const byId = new Map(catalog.concepts.map((c) => [c.id, c]));
  const parsedStage = stage === undefined || stage === null || stage === "" ? NaN : Number(stage);
  const ctx = {
    genre: genre ? String(genre).trim().toLowerCase() : "",
    dimension: dimension ? String(dimension).trim().toLowerCase() : "",
    feeling: feeling ? String(feeling).trim().toLowerCase() : "",
    stage: parsedStage,
  };

  const maxLimit = Math.max(1, Math.min(20, Number(limit) || (explore ? 6 : 5)));

  // 1. Exact ID lookup (or query is VOC-XXX)
  const wantedId = id
    ? String(id).trim().toUpperCase()
    : /^VOC-\d{3}$/i.test(String(query ?? "").trim())
      ? String(query).trim().toUpperCase()
      : null;

  if (wantedId) {
    const hit = byId.get(wantedId);
    if (!hit) {
      throw new Error(`Unknown vocabulary ID "${wantedId}". Valid range: ${catalog.concepts[0]?.id}..${catalog.concepts.at(-1)?.id}.`);
    }
    const warning = buildContextWarning(hit, ctx);
    const neighbors = hit.related_ids.map((rid) => byId.get(rid)).filter(Boolean).map(summarizeNeighbor);
    return {
      schema_version: "1.0.0",
      mode: "lookup",
      handbook_id: hit.handbook_id,
      source: hit.source,
      query: wantedId,
      matches: [{ ...hit, score: 100, ...(warning ? { context_warning: warning } : {}) }],
      related_concepts: neighbors,
      total_concepts: catalog.concepts.length,
    };
  }

  // 2. Concept neighborhood exploration (--related VOC-XXX)
  if (related) {
    const seedId = String(related).trim().toUpperCase();
    const seed = byId.get(seedId);
    if (!seed) {
      throw new Error(`Unknown vocabulary ID for --related: "${related}".`);
    }
    const directIds = new Set(seed.related_ids);
    const neighborIds = new Set(seed.related_ids);
    for (const c of catalog.concepts) {
      if (c.related_ids.includes(seedId)) neighborIds.add(c.id);
    }
    neighborIds.delete(seedId);
    const neighbors = [...neighborIds]
      .map((nid) => byId.get(nid))
      .filter(Boolean)
      .map((c) => {
        const warning = buildContextWarning(c, ctx);
        const directBoost = directIds.has(c.id) ? 10 : 0;
        return { ...c, score: Number((scoreConcept(c, [], "", ctx) + directBoost).toFixed(2)), ...(warning ? { context_warning: warning } : {}) };
      })
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
      .slice(0, maxLimit);

    return {
      schema_version: "1.0.0",
      mode: "related",
      handbook_id: seed.handbook_id,
      source: seed.source,
      seed: summarizeNeighbor(seed),
      matches: neighbors,
      total_concepts: catalog.concepts.length,
    };
  }

  let pool = catalog.concepts;
  if (domain) {
    const needle = String(domain).trim().toLowerCase();
    pool = pool.filter(
      (c) => c.domain.toLowerCase().includes(needle) || c.handbook_id.toLowerCase() === needle
    );
    if (!pool.length) {
      throw new Error(`No vocabulary domain matching "${domain}". Available: ${catalog.domains.map((d) => d.domain).join(", ")}.`);
    }
  }

  const rawQuery = String(query ?? "").trim().toLowerCase();
  const hasProfile = Boolean(explore || ctx.genre || ctx.dimension || ctx.feeling || Number.isFinite(ctx.stage));

  // 3. Directory mode (no query, no profile, no domain)
  if (!rawQuery && !hasProfile && !domain) {
    return {
      schema_version: "1.0.0",
      mode: "directory",
      handbook_id: catalog.handbook_id,
      source: catalog.source,
      domains: catalog.domains.map((d) => ({
        ...d,
        concept_count: catalog.concepts.filter((c) => c.handbook_id === d.handbook_id).length,
      })),
      feelings: [...new Set(Object.values(catalog.feeling_map).map((f) => f.label))],
      total_concepts: catalog.concepts.length,
    };
  }

  // 4. Explore / Profile Discovery mode (no text query)
  if (!rawQuery) {
    const feelingGuide = ctx.feeling ? catalog.feeling_map[ctx.feeling] || null : null;
    const feelingBoostSet = new Set(feelingGuide?.concepts || []);

    const ranked = pool
      .filter((c) => dimensionMatches(c, ctx.dimension))
      .filter((c) => !ctx.genre || genreMatches(c, ctx.genre))
      .map((c) => {
        let score = scoreConcept(c, [], "", ctx);
        if (feelingBoostSet.has(c.id)) score += 14;
        return { ...c, score: Number(score.toFixed(2)) };
      })
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
      .slice(0, maxLimit);

    const inapplicable = collectInapplicableExamples(catalog, ctx);

    return {
      schema_version: "1.0.0",
      mode: "explore",
      handbook_id: catalog.handbook_id,
      source: catalog.source,
      profile: {
        ...(domain ? { domain } : {}),
        ...(ctx.genre ? { genre: ctx.genre } : {}),
        ...(ctx.dimension ? { dimension: ctx.dimension } : {}),
        ...(ctx.feeling ? { feeling: ctx.feeling } : {}),
        ...(Number.isFinite(ctx.stage) ? { stage: ctx.stage } : {}),
      },
      ...(feelingGuide ? { feeling_guidance: feelingGuide } : {}),
      matches: ranked,
      inapplicable_guardrails: inapplicable,
      total_concepts: catalog.concepts.length,
    };
  }

  // 5. Plain-English Intent / Term Search mode
  const tokens = tokenize(rawQuery);
  const ranked = pool
    .map((c) => {
      const score = scoreConcept(c, tokens, rawQuery, ctx);
      const warning = buildContextWarning(c, ctx);
      return { ...c, score, ...(warning ? { context_warning: warning } : {}) };
    })
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, maxLimit);

  const coverage = ranked[0] ? matchStrength(ranked[0], tokens, rawQuery).strength : "none";

  // Suggest adjacent concepts from top match to help discover unknown possibilities
  const topIds = new Set(ranked.map((r) => r.id));
  const adjacent = [];
  if (ranked[0]) {
    for (const rid of ranked[0].related_ids) {
      if (topIds.has(rid)) continue;
      const n = byId.get(rid);
      if (n && dimensionMatches(n, ctx.dimension)) {
        adjacent.push(summarizeNeighbor(n));
      }
      if (adjacent.length >= 3) break;
    }
  }

  // Optionally cross-reference relevant symptoms from Diagnostic Field Guide (LUDIC-M13)
  let relatedSymptoms = [];
  if (includeSymptoms) {
    try {
      const seenSym = new Set();
      // Prefer explicit curated symptom links on top matched concepts first
      for (const hit of ranked.slice(0, 2)) {
        for (const symId of hit.symptom_ids || []) {
          if (seenSym.has(symId) || relatedSymptoms.length >= 2) continue;
          const exact = diagnoseSymptom("", { id: symId, repoRoot });
          if (exact.matches[0]) {
            seenSym.add(symId);
            relatedSymptoms.push({
              id: exact.matches[0].id,
              symptom: exact.matches[0].symptom,
              discipline: exact.matches[0].discipline,
            });
          }
        }
      }
      if (relatedSymptoms.length < 2) {
        const diag = diagnoseSymptom(rawQuery, { limit: 2, repoRoot });
        for (const m of diag.matches) {
          if (m.score < 16 || seenSym.has(m.id) || relatedSymptoms.length >= 2) continue;
          seenSym.add(m.id);
          relatedSymptoms.push({ id: m.id, symptom: m.symptom, discipline: m.discipline });
        }
      }
    } catch {
      relatedSymptoms = [];
    }
  }

  return {
    schema_version: "1.0.0",
    mode: "search",
    handbook_id: catalog.handbook_id,
    source: catalog.source,
    query: String(query).trim(),
    ...(hasProfile
      ? {
          profile: {
            ...(ctx.genre ? { genre: ctx.genre } : {}),
            ...(ctx.dimension ? { dimension: ctx.dimension } : {}),
            ...(ctx.feeling ? { feeling: ctx.feeling } : {}),
            ...(Number.isFinite(ctx.stage) ? { stage: ctx.stage } : {}),
          },
        }
      : {}),
    matches: ranked,
    coverage,
    ...(coverage === "weak"
      ? { coverage_note: "Loose match: none of these entries uses enough of your words, so the spellbook may not cover this yet. Treat them as leads, not answers; an agent can read the whole index (ludic vocab --index) and choose by meaning. If nothing fits, note it with ludic gap-add --kind spell so it can be added." }
      : {}),
    ...(adjacent.length ? { explore_next: adjacent } : {}),
    ...(relatedSymptoms.length ? { related_symptoms: relatedSymptoms } : {}),
    total_concepts: catalog.concepts.length,
  };
}

/** Formats vocabulary lookup / exploration cleanly in plain English. */
export function formatVocabulary(result) {
  const lines = [`Ludic Game Design & Craft Vocabulary (${result.handbook_id} • ${result.source})`];

  if (result.mode === "directory") {
    lines.push("", `Domains (${result.domains.length}, ${result.total_concepts} consolidated concepts):`);
    for (const d of result.domains) {
      lines.push(`- ${d.handbook_id}: ${d.domain} (${d.concept_count} concepts) — ${d.summary}`);
    }
    if (result.feelings?.length) {
      lines.push("", `Feelings: ${result.feelings.join(", ")}`);
    }
    lines.push(
      "",
      'Search by plain English or term: ludic vocab "jumping off a ledge feels unfair"',
      'Explore unknown possibilities:   ludic vocab --explore --genre puzzle --dimension 2d --feeling clever'
    );
    return lines.join("\n");
  }

  if (result.mode === "related" && result.seed) {
    lines.push("", `Related concepts around ${result.seed.id}: ${result.seed.term}`);
  }

  if (result.feeling_guidance) {
    lines.push(
      "",
      `Target feeling — ${result.feeling_guidance.label}: ${result.feeling_guidance.questions}`
    );
  }

  if (!result.matches.length) {
    lines.push(
      "",
      `No direct match for "${result.query || ""}". Run "ludic vocab" to browse domains, or describe what the player does or feels in plain English.`
    );
    return lines.join("\n");
  }

  if (result.coverage_note) {
    lines.push("", `Note: ${result.coverage_note}`);
  }

  for (const m of result.matches) {
    lines.push(
      "",
      `=== ${m.id}: ${m.term} (${m.domain} • ${m.handbook_id}) ===`,
      `Layer: ${m.layer}`,
      `Player outcome: ${m.player_outcome}`,
      `Plain-English meaning: ${m.meaning}`,
      `Fits best: ${m.fits_best}`,
      `Avoid / counterproductive when: ${m.avoid_when}`,
      `Tradeoffs & risks: ${m.tradeoffs}`,
      `Related & alternatives: ${m.related_text}`,
      `Epistemic tier: ${m.epistemic_tier}`,
      `How to evaluate: ${m.how_to_evaluate}`
    );
    // Spell sections are long: print them in full for the top match only, and point to the rest.
    if (m === result.matches[0]) {
      if (m.decisions?.length) lines.push("Decisions to make:", ...m.decisions.map((d) => `  - ${d}`));
      if (m.settings) lines.push(`Settings to tune: ${m.settings}`);
      if (m.versions?.length) lines.push("Versions to try:", ...m.versions.map((v) => `  - ${v}`));
      if (m.mistakes) lines.push(`Common mistakes: ${m.mistakes}`);
      if (m.seen_in) lines.push(`Seen in: ${m.seen_in}`);
    } else if (m.decisions?.length || m.versions?.length) {
      lines.push(`Spell sections (decisions, versions to try, seen in): ludic vocab --id ${m.id}`);
    }
    if (m.context_warning) {
      lines.push(`Context caution: ${m.context_warning}`);
    }
  }

  if (result.explore_next?.length) {
    lines.push("", "Adjacent possibilities worth knowing:");
    for (const n of result.explore_next) {
      lines.push(`- ${n.id}: ${n.term} — ${n.meaning}`);
    }
  }

  if (result.related_symptoms?.length) {
    lines.push("", "Related troubleshooting symptoms (ludic diagnose --id <ID>):");
    for (const s of result.related_symptoms) {
      lines.push(`- ${s.id} [${s.discipline}]: "${s.symptom}"`);
    }
  }

  if (result.inapplicable_guardrails?.length) {
    lines.push("", "Often suggested, likely inapplicable for this profile (skip unless your vision demands it):");
    for (const g of result.inapplicable_guardrails) {
      lines.push(`- ${g.id}: ${g.term} (${g.reason}) — ${g.avoid_when}`);
    }
  }

  return lines.join("\n");
}

/**
 * Safely reads optional project metadata from <dir>/ludic/STATE.json without modifying disk.
 * Explicit user flags always override values pulled from STATE.json.
 */
export function readProjectContext(projectDir) {
  if (!projectDir) return null;
  try {
    const stateFile = path.join(path.resolve(projectDir), "ludic", "STATE.json");
    if (!fs.existsSync(stateFile) || !fs.statSync(stateFile).isFile()) return null;
    const raw = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    const clean = (val) => {
      const s = String(val ?? "").trim();
      return !s || s.toLowerCase() === "unspecified" ? "" : s;
    };
    const stageNum = Number(raw?.lifecycle?.current_stage);
    const intent = getProjectIntent(projectDir, raw);
    const vs = raw?.vertical_slice && raw.vertical_slice.name ? raw.vertical_slice : null;
    return {
      name: clean(raw?.project?.name),
      genre: clean(raw?.project?.genre),
      engine: clean(raw?.project?.engine),
      platform: clean(raw?.project?.platform),
      stage: Number.isInteger(stageNum) && stageNum >= 1 && stageNum <= 9 ? stageNum : undefined,
      intent: intent.has_intent ? intent : null,
      exemplar: vs,
      raw_state: raw,
      source_file: stateFile,
    };
  } catch {
    return null;
  }
}

function shortGloss(meaning) {
  const text = String(meaning ?? "")
    .replace(/\*\*/g, "")
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  const firstSentence = text.split(/[—;]|(?:\.\s)/)[0].trim().replace(/\.$/, "");
  let cleaned = firstSentence;
  if (cleaned.length > 140) {
    const firstComma = cleaned.split(",")[0].trim();
    if (firstComma.length >= 24 && firstComma.length <= 140) {
      cleaned = firstComma;
    } else {
      cleaned = cleaned
        .slice(0, 135)
        .replace(/\s+\S*$/, "")
        .replace(/\b(a|an|and|as|at|by|for|from|in|into|is|of|on|or|so|that|the|to|via|whether|which|while|with)$/i, "")
        .replace(/[,:;—-]+$/, "")
        .trim();
    }
  }
  return cleaned ? cleaned.charAt(0).toLowerCase() + cleaned.slice(1) : "";
}

function detectPromptMode(query, requestedMode, symptomHit) {
  const mode = String(requestedMode || "auto").trim().toLowerCase();
  if (!VALID_PROMPT_MODES.has(mode)) {
    throw new Error(`Unknown prompt mode "${requestedMode}". Expected: auto, build, diagnose, audit, or learn.`);
  }
  if (mode !== "auto") return mode;
  const q = String(query ?? "").trim().toLowerCase();
  if (/\b(audit|review this|what am i missing|what's missing|critique)\b/.test(q)) return "audit";
  if (/\b(teach me|explain|what is |what does .* mean|what is this .* called)\b/.test(q)) return "learn";
  if (
    (symptomHit && symptomHit.score >= 22) ||
    /\b(feels wrong|feels off|feels floaty|feels mushy|feels flat|looks flat|looks like plastic|stop mattering|blind guessing|keeps? (missing|clipping|sliding|hitching|stuttering|dying|quitting)|nothing happens|doesn't work|not working|too much money|omniscient|jumpy|pop in|detached)\b/.test(q)
  ) {
    return "diagnose";
  }
  return "build";
}

function cleanTermName(term) {
  return String(term ?? "").replace(/\s*\([^)]*\)/g, "").replace(/\s{2,}/g, " ").trim();
}

function formatLead(concept) {
  const baseName = cleanTermName(concept.term);
  const gloss = shortGloss(concept.meaning);
  return gloss ? `**${baseName}** (${gloss})` : `**${baseName}**`;
}

function joinNatural(items) {
  if (items.length <= 1) return items[0] || "";
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items.at(-1)}`;
}

/**
 * Translates a creator's plain-English description into a concise, copy-ready prompt
 * with practitioner vocabulary as leads, context guardrails, and clear verification splits.
 */
export function composeVocabPrompt(
  query = "",
  {
    dir,
    genre,
    dimension,
    feeling,
    stage,
    engine,
    platform,
    mode = "auto",
    scene,
    target,
    minutes,
    limit = 3,
    repoRoot = REPO_ROOT,
  } = {}
) {
  const trimmedQuery = String(query ?? "").trim();
  if (scene === "list") return sceneIndex(repoRoot);
  if (!trimmedQuery) {
    throw new Error('Describe what you want or what feels wrong in plain English, e.g. ludic prompt "jumping near ledges feels unfair".');
  }

  const projectCtx = readProjectContext(dir);
  const resolved = {
    genre: String(genre ?? "").trim() || projectCtx?.genre || "",
    dimension: String(dimension ?? "").trim().toLowerCase() || "",
    feeling: String(feeling ?? "").trim() || projectCtx?.intent?.player_experience || "",
    stage: stage !== undefined && stage !== null && stage !== "" ? Number(stage) : projectCtx?.stage,
    engine: String(engine ?? "").trim() || projectCtx?.engine || "",
    platform: String(platform ?? "").trim() || projectCtx?.platform || "",
    project_name: projectCtx?.name || "",
  };

  // Visual briefs use the scene atlas. Loose vocabulary hits can misread a location as a symptom.
  const plan = resolveScene(trimmedQuery, resolved, { scene, target, minutes, repoRoot });
  const cap = Math.max(1, Math.min(5, Number(limit) || 3));
  const lookup = plan ? { matches: [] } : lookupVocabulary(trimmedQuery, {
    genre: resolved.genre || undefined,
    dimension: resolved.dimension || undefined,
    feeling: resolved.feeling || undefined,
    stage: Number.isFinite(resolved.stage) ? resolved.stage : undefined,
    limit: cap,
    includeSymptoms: true,
    repoRoot,
  });

  // Check raw diagnostic hit score for smart mode inference
  let topSymptom = null;
  if (!plan) {
    try {
      const diag = diagnoseSymptom(trimmedQuery, { limit: 1, repoRoot });
      topSymptom = diag.matches[0] || null;
    } catch {
      topSymptom = null;
    }
  }

  const effectiveMode = plan && String(mode || "auto").trim().toLowerCase() === "auto"
    ? sceneMode(trimmedQuery, plan)
    : detectPromptMode(trimmedQuery, mode, topSymptom);

  // Keep only strong leads (or direct curated companions of the #1 match) so short prompts stay tight
  const topHit = lookup.matches[0];
  const topScore = topHit?.score || 0;
  const topRel = new Set(topHit?.related_ids || []);
  const selected = lookup.matches.filter(
    (m, idx) =>
      idx === 0 ||
      (topScore > 0 && m.score >= topScore * 0.58 && m.score >= 10) ||
      (topRel.has(m.id) && m.score >= 8 && (!m.context_warning || Boolean(topHit?.context_warning)))
  );

  const contextParts = [];
  if (resolved.dimension || resolved.genre) {
    contextParts.push([resolved.dimension ? resolved.dimension.toUpperCase() : "", resolved.genre].filter(Boolean).join(" "));
  }
  if (resolved.engine) contextParts.push(resolved.engine);
  if (resolved.platform) contextParts.push(resolved.platform);
  if (Number.isFinite(resolved.stage)) contextParts.push(`Stage ${resolved.stage}`);
  if (resolved.feeling) contextParts.push(`target feeling: ${resolved.feeling}`);
  const contextLine = contextParts.length ? `Context: ${contextParts.join(" · ")}.` : "";

  const guardrails = [];
  const misfitMatch = selected.find((m) => m.context_warning);
  if (misfitMatch) {
    const altNames = (lookup.explore_next || []).slice(0, 2).map((n) => cleanTermName(n.term));
    const altNote = altNames.length ? ` Consider simpler fitting alternatives first (such as ${joinNatural(altNames)}).` : "";
    guardrails.push(`${cleanTermName(misfitMatch.term)}: ${misfitMatch.context_warning}${altNote}`);
  }

  const intentCheck =
    projectCtx?.intent?.has_intent && projectCtx?.raw_state
      ? checkIntentConflicts(projectCtx.raw_state, trimmedQuery)
      : { has_conflicts: false, conflicts: [] };
  for (const conflict of intentCheck.conflicts) {
    guardrails.push(`Intent tradeoff (${conflict.source_id}): ${conflict.tradeoff_prompt}`);
  }

  const sentences = [];
  const goalSentence = /[.!?]$/.test(trimmedQuery) ? trimmedQuery : `${trimmedQuery}.`;
  sentences.push(contextLine ? `${goalSentence} ${contextLine}` : goalSentence);

  if (plan) {
    if (resolved.dimension === "2d") {
      const caution = "Preserve the 2D format. Adapt depth, light and staging to the existing view without introducing a 3D renderer.";
      guardrails.push(caution);
      sentences.push(caution);
    }
    sentences.push(...sceneParagraphs(trimmedQuery, plan, effectiveMode, resolved));
  } else if (!selected.length) {
    sentences.push(
      "Inspect the current project and engine facilities first without editing files yet. Unpack what the player should do, see, and decide in the next ten seconds, suggest 2–3 relevant game design terms or approaches with tradeoffs, and ask only the key clarifying question(s) needed before building the smallest testable version."
    );
  } else {
    const leads = joinNatural(selected.map(formatLead));
    if (misfitMatch) {
      const altNames = (lookup.explore_next || []).slice(0, 2).map((n) => cleanTermName(n.term));
      const altText = altNames.length
        ? `Check simpler alternatives first (such as ${joinNatural(altNames)}).`
        : "Check simpler, context-appropriate alternatives first before adding heavy systems.";
      const shortWarning = misfitMatch.context_warning
        .split(" Caution:")[0]
        .replace(/\s*\(fits best:.*?\)\./g, ".")
        .replace(/\.+$/, "")
        .trim();
      sentences.push(
        `Caution: ${cleanTermName(misfitMatch.term)} may be a poor fit here (${shortWarning}). ${altText}`
      );
    }

    if (effectiveMode === "diagnose") {
      const sym = lookup.related_symptoms?.[0] || (topSymptom && topSymptom.score >= 16 ? topSymptom : null);
      const symFocus = sym ? ` (also check diagnostic pattern ${sym.id}: "${sym.symptom}")` : "";
      sentences.push(
        `Inspect the existing implementation first instead of guessing the cause. Investigate competing explanations using ${leads} as leads${symFocus}.`
      );
      sentences.push(
        "Propose and compare one small, reversible experiment against the current baseline without unrelated refactors, expose key tuning values as configurable hypotheses, verify behavior technically, and note what still requires hands-on human playtesting."
      );
    } else if (effectiveMode === "audit") {
      sentences.push(
        `Review the game read-only against its intended genre, feel, and maturity—do not edit files. Preserve existing strengths, ignore inapplicable techniques, and evaluate ${leads} only if they genuinely serve the player experience.`
      );
      sentences.push(
        "Separate observed behavior from code inferences, run a removal check before suggesting new mechanics, and recommend one highest-value reversible experiment."
      );
    } else if (effectiveMode === "learn") {
      sentences.push(
        `Explain this in plain English without editing code, focusing on ${leads}. For each, cover what changes for the player, one small original example, when it makes a game worse, and commonly confused terms—then ask me to describe my own version as a testable behavior.`
      );
    } else {
      sentences.push(
        `Inspect the existing code and engine facilities first, reusing what works and avoiding unrelated refactors. As leads to consider, look at ${leads}.`
      );
      const questions = lookup.coverage === "strong" ? decisionQuestions(topHit) : [];
      if (questions.length) {
        sentences.push(
          `If ${cleanTermName(topHit.term)} (Ludic's ${topHit.id}) is really what I mean—check it against the whole index (\`ludic vocab --index\`) first—then before building, settle these choices with me in plain words (the entry also lists versions to try): ${questions.join(" ")}`
        );
      }
      sentences.push(
        "Build or propose the smallest testable version first (or demonstrate 2–3 controlled alternatives via a quick motion sketch or tunable variants) with key timing/feel values exposed as tunable hypotheses rather than hardcoded guesses, verify behavior and edge cases technically, and report what still needs hands-on human playtesting."
      );
    }

    if (lookup.coverage === "weak") {
      sentences.push(
        "Those leads are loose matches from Ludic's vocabulary, which may not cover this yet: read the whole index (`ludic vocab --index`) and choose by meaning; if no entry fits, name the technique you would use instead, say plainly that it is not in Ludic's vocabulary, and note it with `ludic gap-add --kind spell --need \"<the technique, in general terms>\"`."
      );
    }
  }

  if (intentCheck.has_conflicts) {
    const summary = intentCheck.conflicts
      .slice(0, 2)
      .map((c) => `${c.source_id} ("${c.title}": ${c.statement})`)
      .join("; ");
    sentences.push(
      `Tradeoff check: this request overlaps with protected project intent — ${summary}. Surface the tradeoff to the creator instead of silently overruling it, or confirm an intentional revision before proceeding.`
    );
  }

  if (projectCtx?.intent?.has_intent && effectiveMode !== "learn") {
    const preserve = projectCtx.intent.protected_commitments
      .filter((c) => c.kind !== "non_goal")
      .slice(0, 3)
      .map((c) => c.title);
    const avoid = [...projectCtx.intent.not_this_game, ...projectCtx.intent.anti_feelings].slice(0, 3);
    const parts = [];
    if (preserve.length) parts.push(`preserve ${joinNatural(preserve)}`);
    if (avoid.length) parts.push(`avoid ${joinNatural(avoid)}`);
    if (parts.length) {
      sentences.push(`Honor creative intent (${parts.join("; ")}), without treating bugs or accessibility barriers as protected choices.`);
    }
  }

  if (
    projectCtx?.exemplar &&
    effectiveMode === "build" &&
    (projectCtx.exemplar.invariants?.length || projectCtx.exemplar.variation_axes?.length)
  ) {
    const ex = projectCtx.exemplar;
    const exParts = [];
    if (ex.invariants?.length) exParts.push(`keep consistent: ${ex.invariants.slice(0, 3).join("; ")}`);
    if (ex.variation_axes?.length) exParts.push(`vary meaningfully (avoid cosmetic reskins): ${ex.variation_axes.slice(0, 2).join("; ")}`);
    if (ex.rejected_alternatives?.length) {
      exParts.push(`avoid rejected approaches like ${ex.rejected_alternatives.slice(0, 2).map((r) => r.idea).join("; ")}`);
    }
    sentences.push(`Guide work against living exemplar "${ex.name}" (${exParts.join("; ")}), and validate the new output individually.`);
  }

  if (plan?.work_minutes) {
    sentences.push(`Work within ${plan.work_minutes} ${plan.work_minutes === 1 ? "minute" : "minutes"}, including review. Report any unfinished work.`);
  }
  const promptText = sentences.join(plan ? "\n\n" : " ");

  return {
    schema_version: "1.0.0",
    mode: effectiveMode,
    query: trimmedQuery,
    context: {
      ...(resolved.project_name ? { project_name: resolved.project_name } : {}),
      ...(resolved.genre ? { genre: resolved.genre } : {}),
      ...(resolved.dimension ? { dimension: resolved.dimension } : {}),
      ...(resolved.engine ? { engine: resolved.engine } : {}),
      ...(resolved.platform ? { platform: resolved.platform } : {}),
      ...(Number.isFinite(resolved.stage) ? { stage: resolved.stage } : {}),
      ...(resolved.feeling ? { feeling: resolved.feeling } : {}),
      pulled_from_state: Boolean(projectCtx),
    },
    prompt_text: promptText,
    ...(plan ? { scene: plan } : {}),
    matched_terms: selected.map((m) => ({
      id: m.id,
      term: m.term,
      handbook_id: m.handbook_id,
      layer: m.layer,
      meaning: m.meaning,
      avoid_when: m.avoid_when,
      ...(m.context_warning ? { context_warning: m.context_warning } : {}),
    })),
    ...(lookup.explore_next?.length ? { adjacent_terms: lookup.explore_next } : {}),
    ...(lookup.related_symptoms?.length ? { related_symptoms: lookup.related_symptoms } : {}),
    ...(intentCheck.has_conflicts ? { intent_conflicts: intentCheck.conflicts } : {}),
    ...(projectCtx?.exemplar?.name ? { exemplar: { name: projectCtx.exemplar.name, invariants: projectCtx.exemplar.invariants || [], variation_axes: projectCtx.exemplar.variation_axes || [] } } : {}),
    guardrails,
  };
}
