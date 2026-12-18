#!/usr/bin/env node
/**
 * One-off experiment, not part of `npm test`: does an agent that reads the whole
 * vocabulary index (`ludic vocab --index`) pick better entries than keyword lookup?
 *
 *   node tests/spellbook-picker.mjs brief <main|heldout> <lean|outcome>
 *       Prints the brief for a fresh agent: the index, then the requests in a fixed
 *       shuffled order, numbered, with no kinds, answers or hint about which are gaps.
 *   node tests/spellbook-picker.mjs score <main|heldout> <lean|outcome> <picks.json> [--model NAME] [--save]
 *       Scores the agent's answer ({"1": ["VOC-001", ...], "2": [], ...}) by the same
 *       rules as tests/spellbook.mjs, next to the keyword baseline on the same requests
 *       and a hybrid that uses keyword results when they are strong and the agent's
 *       picks otherwise. --save appends the run to tests/results/spellbook-picker.json.
 *
 * Results depend on the model and on one run; they are evidence, not a test.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildVocabularyIndex } from "../src/vocab.mjs";
import { HELDOUT_PATH, INTENTS_PATH, loadIntents, measureSpellbook } from "./spellbook.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RESULTS_PATH = path.join(HERE, "results", "spellbook-picker.json");
const TOP_K = 3;
const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : 0);

function setPath(set) {
  if (set === "main") return INTENTS_PATH;
  if (set === "heldout") return HELDOUT_PATH;
  throw new Error(`Unknown set "${set}" (main or heldout)`);
}

// Deterministic shuffle so the brief and the scorer agree on numbering.
function shuffled(items, seed = 20261218) {
  const out = [...items];
  let s = seed;
  const rand = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function pickerBrief(set, detail) {
  const index = buildVocabularyIndex({ detail });
  const order = shuffled(loadIntents(setPath(set)).items);
  return [
    "Below is an index of game-design vocabulary entries, one per line: ID, name, [feelings it serves]" +
      (detail === "outcome" ? ", and what the player gets." : "."),
    "After it is a numbered list of requests from creators who do not know game-design terms.",
    "For each request, pick up to 3 entry IDs that best match what the creator wants or what feels wrong, best first.",
    "Judge by meaning, not shared words. If no entry fits, answer an empty list: do not force a match.",
    "Use only this message; do not read files or run tools.",
    'Reply with JSON only, keyed by request number: {"1": ["VOC-012", "VOC-030"], "2": [], ...}',
    "",
    "INDEX",
    ...index.lines,
    "",
    "REQUESTS",
    ...order.map((item, i) => `${i + 1}. ${item.says}`),
  ].join("\n");
}

function score(rows) {
  const covered = rows.filter((r) => !r.gap);
  const gaps = rows.filter((r) => r.gap);
  const kinds = [...new Set(rows.map((r) => r.kind))];
  return {
    requests: rows.length,
    covered_top1_pct: pct(covered.filter((r) => r.top1).length, covered.length),
    covered_top3: `${covered.filter((r) => r.topK).length}/${covered.length}`,
    covered_top3_pct: pct(covered.filter((r) => r.topK).length, covered.length),
    gaps_said_none: `${gaps.filter((r) => r.handled).length}/${gaps.length}`,
    by_kind: Object.fromEntries(
      kinds.map((k) => {
        const cov = covered.filter((r) => r.kind === k);
        return [k, `${cov.filter((r) => r.topK).length}/${cov.length}`];
      })
    ),
  };
}

export function scorePicks(set, detail, picks) {
  const order = shuffled(loadIntents(setPath(set)).items);
  const keyword = new Map(measureSpellbook(loadIntents(setPath(set))).rows.map((r) => [r.says, r]));
  const judge = (item, ids) => {
    if (item.gap) return { ...item, ids, handled: ids.length === 0 };
    const top1 = item.accept.includes(ids[0]);
    const topK = ids.slice(0, TOP_K).some((id) => item.accept.includes(id));
    return { ...item, ids, top1, topK, handled: topK };
  };
  const agentRows = [];
  const hybridRows = [];
  const keywordRows = [];
  order.forEach((item, i) => {
    const ids = (picks[String(i + 1)] || []).map((id) => String(id).toUpperCase());
    const kw = keyword.get(item.says);
    const kwIds = kw.found.map((f) => f.id);
    agentRows.push(judge(item, ids));
    keywordRows.push(kw);
    hybridRows.push(judge(item, kw.coverage === "strong" ? kwIds : ids));
  });
  return {
    agent: score(agentRows),
    keyword: score(keywordRows),
    hybrid_keyword_when_strong: score(hybridRows),
    picks_by_request: agentRows.map((r) => ({ says: r.says, picked: r.ids })),
    agent_misses: agentRows
      .filter((r) => !r.handled)
      .map((r) => ({ says: r.says, kind: r.kind, wanted: r.gap ? `none (${r.gap})` : r.accept, picked: r.ids })),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, set, detail = "lean", file] = process.argv.slice(2);
  if (cmd === "brief") {
    console.log(pickerBrief(set, detail));
  } else if (cmd === "score") {
    const picks = JSON.parse(fs.readFileSync(file, "utf8"));
    const result = scorePicks(set, detail, picks);
    const modelFlag = process.argv.indexOf("--model");
    const run = {
      date: new Date().toISOString().slice(0, 10),
      set,
      index_detail: detail,
      picker_model: modelFlag > 0 ? process.argv[modelFlag + 1] : "unknown",
      ...result,
    };
    const { picks_by_request, agent_misses, ...summary } = run;
    console.log(JSON.stringify({ ...summary, agent_misses }, null, 2));
    if (process.argv.includes("--save")) {
      const all = fs.existsSync(RESULTS_PATH) ? JSON.parse(fs.readFileSync(RESULTS_PATH, "utf8")) : { runs: [] };
      all.runs.push(run);
      fs.writeFileSync(RESULTS_PATH, JSON.stringify(all, null, 2) + "\n");
      console.error(`Saved run to ${path.relative(process.cwd(), RESULTS_PATH)}`);
    }
  } else {
    console.error("Usage: node tests/spellbook-picker.mjs brief|score <main|heldout> <lean|outcome> [picks.json] [--model NAME] [--save]");
    process.exit(1);
  }
}
