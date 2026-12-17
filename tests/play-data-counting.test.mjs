import test from "node:test";
import assert from "node:assert/strict";
import { analyzePlaytestBundle, isConfirmed } from "../src/telemetry.mjs";

const session = (events, more = {}) => ({ session_id: `S-${Math.random()}`, tester: "P-AAAAAA", tester_confirmed_at: "2026-01-01T00:00:00Z", events, ...more });
const bundleOf = (sessions, source = "human") => ({ schema_version: "1.1.0", source, game: "Toy", sessions });
const at = (type, t_ms, more = {}) => ({ type, t_ms, ...more });
const vote = (t_ms, chosen) => at("blind_ab_vote", t_ms, { chosen_variant: chosen, slot1_variant: "A", slot2_variant: "B", order_source: "crypto" });

test("a last attempt without an outcome is left out of the completion rate, but still shows that the player played again", () => {
  const a = analyzePlaytestBundle(bundleOf([session([
    at("attempt_start", 0, { reason: "first" }),
    at("first_action", 100),
    at("attempt_win", 2000),
    at("attempt_start", 3000, { reason: "player" }),
    at("first_action", 3100),
  ])]));
  assert.equal(a.total_attempts, 2);
  assert.equal(a.completion_rate, 1);
  assert.equal(a.voluntary_replay_rate, 1);

  const open = analyzePlaytestBundle(bundleOf([session([at("attempt_start", 0, { reason: "first" }), at("first_action", 100)])]));
  assert.equal(open.completion_rate, null, "nothing ended, so there is nothing to divide");

  const quit = analyzePlaytestBundle(bundleOf([session([
    at("attempt_start", 0, { reason: "first" }),
    at("first_action", 100),
    at("attempt_start", 900, { reason: "player" }),
    at("first_action", 1000),
    at("attempt_fail", 2000),
  ])]));
  assert.equal(quit.completion_rate, 0, "an attempt left open before another one started counts as not completed");
});

test("only confirmed people's votes can name a winner, and a confirmation must be a time", () => {
  const sessions = Array.from({ length: 6 }, (_, i) => session([vote(5, "A")], { tester: `P-00000${i}` }));
  assert.equal(analyzePlaytestBundle(bundleOf(sessions)).blind_ab_summary.winner, "A");
  for (const source of ["bot", "unverified"]) {
    const a = analyzePlaytestBundle(bundleOf(sessions, source));
    assert.equal(a.blind_ab_summary.winner, null, source);
    assert.equal(a.blind_ab_summary.pairs[0].winner, null, source);
    assert.equal(a.blind_ab_summary.pairs[0].more_votes_needed, null, source);
    assert.match(a.blind_ab_summary.pairs[0].note, /Nobody confirmed/, source);
  }

  for (const when of ["no, I refuse", "1", "2026", "yes"]) assert.equal(isConfirmed({ tester: "P-AAAAAA", tester_confirmed_at: when }), false, when);
  for (const when of ["2026-12-17T10:00:00.0000000Z", "2026-12-17T10:00:00Z", "2026-12-17T10:00:00.000Z"]) assert.equal(isConfirmed({ tester: "P-AAAAAA", tester_confirmed_at: when }), true, when);
  const refused = analyzePlaytestBundle(bundleOf(sessions.map((s) => ({ ...s, tester_confirmed_at: "no, I refuse" }))));
  assert.equal(refused.source, "unverified");
  assert.equal(refused.blind_ab_summary.winner, null);
});
