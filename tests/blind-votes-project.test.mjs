import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ingestPlaytestBundle } from "../src/telemetry.mjs";
import { adoptProject, loadState } from "../src/state.mjs";
import { initTuningConfig, promoteVariant } from "../src/tuning.mjs";

function project(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ludic-votes-")));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  process.env.LUDIC_TASTE = path.join(dir, "taste.json");
  spawnSync("git", ["init", "-q"], { cwd: dir });
  fs.writeFileSync(path.join(dir, "game.js"), "console.log('game');\n");
  adoptProject(dir, { stage: 5, name: "Toy" });
  initTuningConfig(dir, { genre: "action", game: "Toy" });
  return dir;
}

/** One tester's file with one vote. `jump` is the value variant A had when they played. */
const fileOf = (tester, chosen, { jump = 400, day = 1 } = {}) => ({
  schema_version: "1.1.0",
  source: "human",
  game: "Toy",
  sessions: [{
    session_id: `S-${tester}-${day}`,
    tester,
    tester_confirmed_at: `2026-02-0${day}T10:00:00Z`,
    started_at: `2026-02-0${day}T10:00:00Z`,
    tuning: [{ t_ms: 0, variant: "A", values: { jump } }, { t_ms: 50, variant: "B", values: { jump: 450 } }],
    events: [
      { type: "attempt_start", t_ms: 1, reason: "first" },
      { type: "first_action", t_ms: 5 },
      { type: "blind_ab_vote", t_ms: 100, chosen_variant: chosen, slot1_variant: "A", slot2_variant: "B", order_source: "crypto" },
    ],
  }],
});

const testers = Array.from({ length: 8 }, (_, i) => `P-TESTR${i}`);

test("blind votes from separate files of separate testers are added up", (t) => {
  const dir = project(t);
  let res;
  for (const tester of testers) res = ingestPlaytestBundle(dir, fileOf(tester, "B"));
  assert.match(res.record.findings, /Blind A\/B in this file: A vs B: 1 vote\(s\)/);
  assert.equal(res.blind_tests_in_project.playtests, 8);
  assert.match(res.blind_tests_in_project.pairs[0], /^A vs B: 8 vote\(s\), A 0 and B 8; B won/);

  const promo = promoteVariant(dir, "B");
  assert.equal(promo.blind_test.winner, "B");
  assert.equal(promo.blind_test.playtests.length, 8);
  assert.match(loadState(dir).decisions.at(-1).rationale, /Votes of the blind tests in PT-001, .*PT-008: A vs B: 8 vote\(s\), A 0 and B 8; B won/);
});

test("one vote per tester counts over all playtests: the latest", (t) => {
  const dir = project(t);
  for (const tester of testers.slice(0, 4)) ingestPlaytestBundle(dir, fileOf(tester, "A"));
  // The same four testers come back a day later and change their minds.
  let res;
  for (const tester of testers.slice(0, 4)) res = ingestPlaytestBundle(dir, fileOf(tester, "B", { day: 2 }));
  assert.match(res.blind_tests_in_project.pairs[0], /^A vs B: 4 vote\(s\), A 0 and B 4; no winner/);
});

test("votes made with other values of a variant are not added together, and the result says so", (t) => {
  const dir = project(t);
  for (const tester of testers.slice(0, 5)) ingestPlaytestBundle(dir, fileOf(tester, "B", { jump: 300 }));
  let res;
  for (const tester of testers.slice(5)) res = ingestPlaytestBundle(dir, fileOf(tester, "B", { jump: 420, day: 2 }));
  assert.match(res.blind_tests_in_project.pairs[0], /^A vs B: 3 vote\(s\) \(5 more left out, made with other values\), A 0 and B 3; no winner/);
  const promo = promoteVariant(dir, "B");
  assert.equal(promo.blind_test.winner, null);
  assert.match(promo.blind_test.text, /5 more left out, made with other values/);
});

test("votes of an older record whose play data is not on this computer are left out, and the result names it", (t) => {
  const dir = project(t);
  for (const tester of testers.slice(0, 2)) ingestPlaytestBundle(dir, fileOf(tester, "B"));
  const file = path.join(dir, "ludic", "STATE.json");
  const state = JSON.parse(fs.readFileSync(file, "utf8"));
  // Records made before Ludic kept each vote hold only the totals.
  delete state.playtests[0].blind_votes;
  state.playtests[0].blind_tests = [{ variants: ["A", "B"], votes: 1, counts: { A: 0, B: 1 } }];
  fs.rmSync(path.join(dir, state.playtests[0].bundle));
  fs.writeFileSync(file, JSON.stringify(state, null, 2));
  const promo = promoteVariant(dir, "B");
  assert.match(promo.blind_test.text, /A vs B: 1 vote\(s\).*The votes of PT-001 were left out, because their play data is not on this computer\./);
});
