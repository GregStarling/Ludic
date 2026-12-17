import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { analyzePlaytestBundle, ingestPlaytestBundle } from "../src/telemetry.mjs";
import { adoptProject, checkDrift, loadState, updateCriterion } from "../src/state.mjs";
import { findOlderEvidence } from "../src/build-info.mjs";
import { restoreCheckpoint, saveCheckpoint } from "../src/checkpoint.mjs";
import { checkRelease } from "../src/release-check.mjs";
import { declarePrivacy, isTesterId } from "../src/privacy.mjs";
import { keepOutOfGit } from "../src/private-folders.mjs";
import { maya } from "./people.mjs";
import { initTuningConfig, promoteVariant } from "../src/tuning.mjs";

function tempDir(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ludic-play-")));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const git = (dir, ...args) => spawnSync("git", args, { cwd: dir, encoding: "utf8" });

const session = (events, more = {}) => ({ session_id: `S-${Math.random()}`, tester: "P-AAAAAA", tester_confirmed_at: "2026-01-01T00:00:00Z", events, ...more });
const bundleOf = (...sessions) => ({ schema_version: "1.1.0", source: "human", game: "Toy", sessions });
const at = (type, t_ms, more = {}) => ({ type, t_ms, ...more });

test("a death and an automatic restart without input is no replay and no positive signal", () => {
  const a = analyzePlaytestBundle(bundleOf(session([
    at("session_start", 0),
    at("attempt_start", 10, { reason: "first" }),
    at("first_action", 200),
    at("attempt_fail", 3000, { cause: "pit" }),
    at("attempt_start", 3250, { reason: "auto" }),
  ])));
  assert.equal(a.voluntary_replay_rate, 0);
  assert.equal(a.attempts_started, 2);
  assert.equal(a.total_attempts, 1, "the trailing attempt was never played");
  assert.equal(a.completion_rate, 0);
  assert.equal(a.median_time_to_retry_ms, null, "the game's own 250 ms restart is not a retry");
  assert.ok(!a.scorecard_signals.some((s) => s.signal === "positive"), JSON.stringify(a.scorecard_signals));
});

test("a restart that the player chose counts as voluntary replay", () => {
  const a = analyzePlaytestBundle(bundleOf(session([
    at("attempt_start", 10, { reason: "first" }),
    at("first_action", 200),
    at("attempt_fail", 3000),
    at("attempt_start", 3900, { reason: "player" }),
    at("first_action", 4000),
  ])));
  assert.equal(a.voluntary_replay_rate, 1);
  assert.equal(a.retry.after_player_restart.median_ms, 900);
  assert.ok(a.scorecard_signals.some((s) => s.dimension === "core_interaction" && s.signal === "positive"));
});

test("restarts without a reason give unknown, never a positive signal", () => {
  const a = analyzePlaytestBundle(bundleOf(session([
    at("attempt_start", 10),
    at("first_action", 200),
    at("attempt_fail", 3000),
    at("attempt_start", 3300),
    at("first_action", 3500),
  ])));
  assert.equal(a.voluntary_replay_rate, null);
  assert.equal(a.voluntary_replay.answer, "unknown");
  assert.equal(a.voluntary_replay.sessions_unknown, 1);
  assert.ok(!a.scorecard_signals.some((s) => s.dimension === "core_interaction"));
});

test("retry time leaves out wins and the game's restart delay, and completion counts played attempts", () => {
  const a = analyzePlaytestBundle(bundleOf(session([
    at("attempt_start", 0, { reason: "first" }),
    at("first_action", 100),
    at("attempt_fail", 1000),
    // The game waits two seconds before it restarts. The player acts 200 ms after they can.
    at("attempt_start", 3000, { reason: "auto" }),
    at("first_action", 3200),
    at("attempt_win", 5000),
    // A long pause after a win is no retry friction.
    at("attempt_start", 15000, { reason: "player" }),
    at("first_action", 15100),
    at("attempt_fail", 16000),
    at("attempt_start", 16500, { reason: "auto" }),
  ])));
  assert.equal(a.median_time_to_retry_ms, 200);
  assert.equal(a.retry.after_automatic_restart.count, 1);
  assert.equal(a.retry.after_player_restart.count, 0);
  assert.equal(a.total_attempts, 3);
  assert.equal(a.completion_rate, 0.33);
  assert.equal(a.voluntary_replay_rate, 1);
});

const vote = (t_ms, chosen, slot1, slot2, more = {}) => at("blind_ab_vote", t_ms, { chosen_variant: chosen, slot1_variant: slot1, slot2_variant: slot2, preferred_slot: chosen === slot1 ? 1 : 2, order_source: "crypto", ...more });

test("blind votes: one per tester and pair, and a winner only when the votes show one", () => {
  const twice = analyzePlaytestBundle(bundleOf(session([vote(1, "A", "A", "B"), vote(2, "B", "B", "A")])));
  assert.equal(twice.blind_ab_summary.total_votes, 1);
  assert.equal(twice.blind_ab_summary.replaced_votes, 1);
  assert.deepEqual(twice.blind_ab_summary.pairs[0].counts, { A: 0, B: 1 }, "the latest vote counts");
  assert.equal(twice.blind_ab_summary.winner, null);
  assert.equal(twice.blind_ab_summary.pairs[0].more_votes_needed, 5);

  const testers = Array.from({ length: 10 }, (_, i) => session([vote(5, i < 9 ? "A" : "B", i % 2 ? "A" : "B", i % 2 ? "B" : "A")], { tester: `P-0000${String(i).padStart(2, "0")}` }));
  const many = analyzePlaytestBundle(bundleOf(...testers));
  const pair = many.blind_ab_summary.pairs[0];
  assert.equal(pair.winner, "A");
  assert.equal(many.blind_ab_summary.winner, "A");
  assert.deepEqual(pair.shown_first, { A: 5, B: 5 });
  assert.ok(pair.share_range[0] > 0.5 && pair.share_range[1] <= 1);
  assert.equal(pair.more_votes_needed, 0);

  const fixedOrder = analyzePlaytestBundle(bundleOf(...testers.map((s) => ({ ...s, events: s.events.map((e) => ({ ...e, order_source: undefined })) }))));
  assert.equal(fixedOrder.blind_ab_summary.winner, null, "an order that was not random names no winner");

  const old = analyzePlaytestBundle(bundleOf(session([at("blind_ab_vote", 3, { chosen_variant: "A" })])));
  assert.equal(old.blind_ab_summary.winner, null);
  assert.equal(old.blind_ab_summary.unpaired_votes, 1);
});

function gitProject(t) {
  const dir = tempDir(t);
  git(dir, "init", "-q");
  fs.writeFileSync(path.join(dir, "game.js"), "console.log('game');\n");
  adoptProject(dir, { stage: 5, name: "Toy" });
  return dir;
}

const NAMED = () =>
  bundleOf(
    session([at("attempt_start", 1, { reason: "first" }), at("first_action", 5), at("attempt_win", 9), at("exit_survey", 10, { stood_out: "the jump", notes: "I am Maya from Leeds" })], { tester: "Maya Jones", session_id: "S1", started_at: "2026-01-01T10:00:00Z" }),
    session([at("attempt_start", 1, { reason: "first" }), at("first_action", 5), at("attempt_fail", 9), vote(12, "B", "A", "B")], { tester: "Leo", session_id: "S2", started_at: "2026-01-01T11:00:00Z" })
  );

test("ingest replaces tester names with stable IDs everywhere it saves them, and says so", (t) => {
  const dir = gitProject(t);
  const file = path.join(dir, "..", `${path.basename(dir)}-bundle.json`);
  fs.writeFileSync(file, JSON.stringify(NAMED()));
  t.after(() => fs.rmSync(file, { force: true }));

  const first = ingestPlaytestBundle(dir, file, { observer: "Greg" });
  assert.equal(first.privacy.names_replaced, 2);
  assert.match(first.privacy.notes.join(" "), /still holds the names/);
  assert.match(first.privacy.notes.join(" "), /may contain names or other personal details/);
  const archived = fs.readFileSync(first.archived_path, "utf8");
  const saved = [archived, fs.readFileSync(path.join(dir, "ludic", "STATE.json"), "utf8"), fs.readFileSync(path.join(dir, "ludic", "PLAYTESTS.md"), "utf8")];
  for (const text of saved) assert.doesNotMatch(text, /Maya Jones|"Leo"|Leo,/);
  // What the tester typed stays as written.
  assert.match(archived, /I am Maya from Leeds/);
  const ids = JSON.parse(archived).bundle.sessions.map((s) => s.tester);
  assert.ok(ids.every(isTesterId), ids.join());

  const second = ingestPlaytestBundle(dir, NAMED());
  assert.deepEqual(JSON.parse(fs.readFileSync(second.archived_path, "utf8")).bundle.sessions.map((s) => s.tester), ids, "the same name gets the same ID");
});

test("archived play data and pictures are ignored by Git, and evidence that rests on them still works", (t) => {
  const dir = gitProject(t);
  const res = ingestPlaytestBundle(dir, NAMED(), { observer: "Greg" });
  keepOutOfGit(dir, "moments");
  const archived = path.relative(dir, res.archived_path).split(path.sep).join("/");
  fs.writeFileSync(path.join(dir, "ludic", "moments", "1-abc.json"), "{}\n");

  assert.ok(!fs.existsSync(path.join(dir, ".gitignore")), "the project's own .gitignore is not changed");
  assert.equal(git(dir, "check-ignore", "-q", archived).status, 0);
  assert.equal(git(dir, "check-ignore", "-q", "ludic/moments/1-abc.json").status, 0);
  assert.equal(git(dir, "check-ignore", "-q", "ludic/STATE.json").status, 1);
  assert.match(fs.readFileSync(path.join(dir, "ludic", "PLAYTESTS.md"), "utf8"), /only on this computer/);

  // A playtest record stands on its own.
  updateCriterion(dir, 5, "S05-C4", { status: "complete", evidence_type: "human_playtest", observer: "Greg", summary: "replayed", ref: res.record.id, confirmation: maya() });
  // A cited archive works on this computer, and the check says that it is only here.
  updateCriterion(dir, 5, "S05-C2", { status: "complete", evidence_type: "behavioral_observed", summary: "quick retry", ref: archived });
  const drift = checkDrift(dir);
  assert.ok(!drift.issues.some((i) => /S05-C[24]/.test(i)), drift.issues.join("\n"));
  assert.ok(drift.warnings.some((w) => w.startsWith(`S05-C2 cites ${archived}, which Git leaves out`)), drift.warnings.join("\n"));

  // Going back to a checkpoint keeps the archive.
  const checkpoint = saveCheckpoint(dir, "before");
  const later = ingestPlaytestBundle(dir, NAMED());
  fs.writeFileSync(path.join(dir, "game.js"), "console.log('changed');\n");
  restoreCheckpoint(dir, checkpoint.id);
  assert.ok(fs.existsSync(res.archived_path) && fs.existsSync(later.archived_path));

  // On another computer the archive is missing, and Ludic says why.
  fs.rmSync(res.archived_path);
  const older = findOlderEvidence(dir, loadState(dir)).find((f) => f.id === "S05-C2");
  assert.match(older.reasons.join(" "), /Git leaves ludic\/playtests\/ out/);
});

function webRelease(t, files) {
  const root = tempDir(t);
  adoptProject(root, { stage: 9, name: "Toy" });
  const game = path.join(root, "ludic-builds", "1-abc", "game");
  fs.mkdirSync(game, { recursive: true });
  const stamp = { schema_version: "1.0.0", commit: "abc", uncommitted_changes: false, source_tree: "x", number: 1, release: true, capture: false };
  for (const [name, text] of Object.entries({ "index.html": "<p>game</p>", "ludic.build.json": JSON.stringify(stamp), ...files })) fs.writeFileSync(path.join(game, name), typeof text === "function" ? text(stamp) : text);
  return { root, game };
}

test("a release that can send player data needs a person's privacy declaration", (t) => {
  const plain = webRelease(t, {});
  const clean = checkRelease(plain.game);
  assert.equal(clean.status, "passed");
  assert.deepEqual(clean.open, []);

  const { root, game } = webRelease(t, { "index.html": '<script src="https://www.googletagmanager.com/gtag/js"></script>' });
  const before = checkRelease(game);
  assert.equal(before.status, "open");
  assert.equal(before.open[0].item, "privacy declaration");
  assert.match(before.open[0].why, /googletagmanager\.com/);

  const answers = { collects: "page views", sent_to: "Google Analytics", how_to_delete: "mail us" };
  assert.throws(() => declarePrivacy(root, answers), /Only a person/);
  assert.throws(() => declarePrivacy(root, { collects: "x" }, { name: "Greg", at: new Date().toISOString(), via: "terminal" }), /needs/);
  declarePrivacy(root, answers, { name: "Greg", at: new Date().toISOString(), via: "terminal" });
  const after = checkRelease(game);
  assert.equal(after.status, "passed");
  assert.match(after.notes.join(" "), /Greg declared/);

  const stamped = webRelease(t, { "ludic.build.json": (stamp) => JSON.stringify({ ...stamp, play_data: true }) });
  assert.equal(checkRelease(stamped.game).status, "open");
});

test("tuning-promote says when the blind test it cites showed no winner", (t) => {
  const dir = gitProject(t);
  initTuningConfig(dir, { genre: "action", game: "Toy" });
  const res = ingestPlaytestBundle(dir, NAMED(), { observer: "Greg" });
  assert.deepEqual(res.record.blind_votes.map((v) => [v.pair, v.chosen]), [[["A", "B"], "B"]]);
  const promo = promoteVariant(dir, "B", { experimentId: "EXP-001" });
  assert.equal(promo.blind_test.winner, null);
  const decision = loadState(dir).decisions.at(-1);
  assert.match(decision.rationale, new RegExp(`The votes of the blind test in ${res.record.id} showed no winner: A vs B: 1 vote\\(s\\)`));
  assert.doesNotMatch(decision.rationale, /Winner of/);
});
