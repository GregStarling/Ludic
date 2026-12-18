#!/usr/bin/env node
/**
 * Spellbook test set: how often does a plain-English request find the right
 * vocabulary entry? Reads tests/fixtures/spellbook-intents.json and asks the
 * same lookup that `ludic vocab` uses.
 *
 *   node tests/spellbook.mjs          print the score and every miss
 *   node tests/spellbook.mjs --json   print the full result as JSON
 *   node tests/spellbook.mjs --save   also save today's handled requests as the floor
 *   node tests/spellbook.mjs --heldout  score the held-out set instead (never saved,
 *                                       never tuned against: see its `about`)
 *
 * A request with `accept` is a hit when one of those entries is in the top 3
 * results (top-1 is reported too). A request with `gap` names a technique the
 * atlas does not cover: it is handled only when the lookup returns nothing or
 * labels its best match as loose (coverage "weak"), because a confident wrong
 * answer is worse than "not in the spellbook yet". Covered requests whose right
 * answer came back labeled loose are counted too, as the cost of that label.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { lookupVocabulary } from "../src/vocab.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const INTENTS_PATH = path.join(HERE, "fixtures", "spellbook-intents.json");
export const HELDOUT_PATH = path.join(HERE, "fixtures", "spellbook-heldout.json");
export const FLOOR_PATH = path.join(HERE, "results", "spellbook.json");
const TOP_K = 3;

const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : 0);

export function loadIntents(file = INTENTS_PATH) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

export function measureSpellbook(intents = loadIntents()) {
  const rows = intents.items.map((item) => {
    const result = lookupVocabulary(item.says, { limit: 5 });
    const coverage = result.coverage || (result.matches.length ? "strong" : "none");
    const found = result.matches.map((m) => ({
      id: m.id,
      term: m.term,
      score: m.score,
    }));
    const ids = found.map((m) => m.id);
    if (item.gap) {
      return { ...item, coverage, found, handled: coverage !== "strong" };
    }
    const top1 = item.accept.includes(ids[0]);
    const topK = ids.slice(0, TOP_K).some((id) => item.accept.includes(id));
    return { ...item, coverage, found, top1, topK, handled: topK };
  });

  const covered = rows.filter((r) => !r.gap);
  const gaps = rows.filter((r) => r.gap);
  const byKind = {};
  for (const kind of Object.keys(intents.kinds)) {
    const all = rows.filter((r) => r.kind === kind);
    const cov = all.filter((r) => !r.gap);
    byKind[kind] = {
      requests: all.length,
      handled_pct: pct(all.filter((r) => r.handled).length, all.length),
      top3_pct: pct(cov.filter((r) => r.topK).length, cov.length),
      gaps: all.length - cov.length,
    };
  }

  return {
    requests: rows.length,
    handled_pct: pct(rows.filter((r) => r.handled).length, rows.length),
    covered: {
      requests: covered.length,
      top1_pct: pct(covered.filter((r) => r.top1).length, covered.length),
      top3_pct: pct(covered.filter((r) => r.topK).length, covered.length),
      right_but_labeled_loose: covered.filter((r) => r.topK && r.coverage !== "strong").length,
    },
    gaps: {
      requests: gaps.length,
      said_not_covered: gaps.filter((r) => r.handled).length,
      answered_wrongly: gaps.filter((r) => !r.handled).length,
      techniques: [...new Set(gaps.map((r) => r.gap))].sort(),
    },
    by_kind: byKind,
    rows,
  };
}

function report(result) {
  const lines = [];
  lines.push(`Spellbook test set: ${result.requests} plain-English requests`);
  lines.push(`Handled overall: ${result.handled_pct}%`);
  lines.push(
    `Covered by the atlas (${result.covered.requests}): right entry first ${result.covered.top1_pct}%, in top ${TOP_K} ${result.covered.top3_pct}% (${result.covered.right_but_labeled_loose} of those labeled loose)`
  );
  lines.push(
    `Not covered yet (${result.gaps.requests}): said not covered or loose ${result.gaps.said_not_covered}, answered confidently anyway ${result.gaps.answered_wrongly}`
  );
  lines.push("");
  lines.push("By way of asking:");
  for (const [kind, k] of Object.entries(result.by_kind)) {
    lines.push(`  ${kind.padEnd(10)} ${String(k.requests).padStart(3)} requests  handled ${k.handled_pct}%  top-${TOP_K} on covered ${k.top3_pct}%  gaps ${k.gaps}`);
  }
  const misses = result.rows.filter((r) => !r.handled);
  if (misses.length) {
    lines.push("");
    lines.push("Misses:");
    for (const r of misses) {
      const got = r.found.slice(0, TOP_K).map((m) => `${m.id} ${m.term.split(" (")[0]}`).join("; ") || "nothing";
      const want = r.gap ? `not covered (${r.gap})` : r.accept.join(" or ");
      const how = r.gap ? ` (labeled ${r.coverage})` : "";
      lines.push(`  [${r.kind}] "${r.says}"`);
      lines.push(`      wanted: ${want}`);
      lines.push(`      got:    ${got}${how}`);
    }
  }
  lines.push("");
  if (result.gaps.techniques.length) lines.push(`Techniques the atlas lacks: ${result.gaps.techniques.join(", ")}`);
  return lines.join("\n");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const heldout = process.argv.includes("--heldout");
  const result = measureSpellbook(loadIntents(heldout ? HELDOUT_PATH : INTENTS_PATH));
  if (process.argv.includes("--json")) console.log(JSON.stringify(result, null, 2));
  else console.log((heldout ? "HELD-OUT SET\n" : "") + report(result));
  if (process.argv.includes("--save") && !heldout) {
    fs.mkdirSync(path.dirname(FLOOR_PATH), { recursive: true });
    // The floor is the list of requests handled today, not a percentage:
    // adding new, harder requests to the set must never fail the tests.
    const floor = {
      measured_at: new Date().toISOString().slice(0, 10),
      summary: {
        requests: result.requests,
        handled_pct: result.handled_pct,
        covered_top1_pct: result.covered.top1_pct,
        covered_top3_pct: result.covered.top3_pct,
        gaps_said_not_covered: result.gaps.said_not_covered,
      },
      handled: result.rows.filter((r) => r.handled).map((r) => r.says),
    };
    fs.writeFileSync(FLOOR_PATH, JSON.stringify(floor, null, 2) + "\n");
    console.log(`\nSaved floor to ${path.relative(process.cwd(), FLOOR_PATH)}`);
  }
}
