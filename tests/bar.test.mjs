import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { askAboutBar, barBlocks, correctAnswer, describeBar, overrideBar, readBar, recordPlayer, recordResult, renderBar, startTests, writeBar } from "../src/bar.mjs";
import { classifyAnswer, countComparison, countMoments, countReturns } from "../src/bar-results.mjs";
import { findOlderEvidence } from "../src/build-info.mjs";
import { addContentItem } from "../src/content.mjs";
import { renderAllViews } from "../src/render.mjs";
import { evaluateScorecard, SCORECARD_DIMENSIONS } from "../src/scorecard.mjs";
import { scoreProject } from "../src/score-project.mjs";
import { addPlaytest, adoptProject, advanceStage, askAboutCriterion, checkDrift, initProject, loadState, revisitStage, saveState, updateCriterion, upgradeProject } from "../src/state.mjs";
import { sha256 } from "../src/store.mjs";
import { prepareStore } from "../src/stores.mjs";
import { ingestPlaytestBundle } from "../src/telemetry.mjs";
import { BAR, goAgainstBar, maya, watched, writeTestBar } from "./people.mjs";

const CLI = path.resolve("bin", "ludic.mjs");
const DAY = 86_400_000;

function project(t, stage = 7, scale = "standard") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-bar-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  if (stage > 1) adoptProject(dir, { stage, scale, name: "Ripple" });
  else initProject(dir, { scale, name: "Ripple" });
  return dir;
}
const cli = (dir, ...args) => spawnSync(process.execPath, [CLI, ...args, "--dir", dir], { encoding: "utf8", input: "yes\nGreg\n" });
const page = (dir, name) => fs.readFileSync(path.join(dir, "ludic", name), "utf8");
const confirmed = () => ({ confirmation: maya() });

/** One day of play of one player. `visit` is [day number, days since last, answer]. */
function play(dir, tester, { visit = [1, null, null], said, at = Date.now() } = {}) {
  const [number, gap, prompted] = visit;
  const events = [{ type: "visit", t_ms: 1, visit: number, days_since_last: gap, prompted }, { type: "attempt_start", t_ms: 2 }];
  if (said !== undefined) events.push({ type: "exit_survey", t_ms: 9, stood_out: said });
  const when = new Date(at).toISOString();
  return ingestPlaytestBundle(dir, { schema_version: "1.2.0", source: "human", game: "Ripple", sessions: [{ session_id: `S-${tester}-${at}`, tester, tester_confirmed_at: when, started_at: when, events }] });
}

/** Runs the comparison with the planned players. `ours` of them keep the maker's game. A person agrees to test the same game again. */
function compare(dir, ours) {
  const [test] = startTests(dir, "comparison", { reason: "Same game, other players", ...confirmed() }).started;
  test.players.forEach((p, i) => recordPlayer(dir, p.id, { keeps: i < ours ? "ours" : "theirs", why: `Reason ${i}`, knew: i % 2 ? "yes" : "no", knows_maker: "no", minutes: "15" }));
  return recordResult(dir, "comparison", confirmed());
}

/** Changes the start of a running test, to stand for days that have passed since. It signs the test as Ludic does. */
function startedEarlier(dir, part, days) {
  const file = path.join(dir, "ludic", "BAR.json");
  const bar = JSON.parse(fs.readFileSync(file, "utf8"));
  const test = bar.tests.findLast((x) => x.part === part);
  test.started_at = new Date(Date.now() - days * DAY).toISOString();
  const { digest: _old, ...rest } = test;
  test.digest = sha256(JSON.stringify(rest));
  fs.writeFileSync(file, JSON.stringify(bar));
}

const finishStage = (dir, stage) => {
  for (const c of loadState(dir).stages[stage].criteria) {
    updateCriterion(dir, stage, c.id, { status: "complete", evidence_type: c.human_only ? "human_playtest" : "document", observer: "Maya", summary: "Done", ref: c.human_only ? watched(dir) : "ludic/VISION.md", ...confirmed() });
  }
};

// ---------------------------------------------------------------- C-096

test("Stage 4 opens without a bar, while Stage 5 stays closed without a bar (also with --override) and opens with one", (t) => {
  for (const scale of ["standard", "lightweight"]) {
    const dir = project(t, 1, scale);
    for (const stage of [1, 2, 3]) {
      finishStage(dir, stage);
      advanceStage(dir);
    }
    assert.equal(loadState(dir).lifecycle.current_stage, 4);
    finishStage(dir, 4);
    assert.throws(() => advanceStage(dir), /Entering Stage 5 needs a written bar for great.*ludic bar/);
    const res = cli(dir, "advance", "--override", "--rationale", "just go", "--authorized-by", "Greg");
    assert.match(res.stderr, /--override does not cover it/);
    assert.equal(loadState(dir).lifecycle.current_stage, 4);
    writeTestBar(dir, scale === "lightweight" ? { returns: undefined } : {});
    assert.equal(advanceStage(dir).lifecycle.current_stage, 5);
  }
});

test("a bar that lacks something or cannot show anything is refused, and the message says what to write", (t) => {
  const dir = project(t, 1);
  const { stderr } = cli(dir, "bar-set", "--audience", "Evening players");
  for (const part of ["--peak", "--words", "--against", "--rewards", "--comparison", "--returns", "--moment", "ludic bar-set --audience"]) assert.ok(stderr.includes(part), part);
  assert.doesNotMatch(stderr, /- --audience/);
  assert.throws(() => writeTestBar(dir, { comparison: "5 players, 15 minutes, pass 4, stop 1" }), /at least 8 players/);
  assert.throws(() => writeTestBar(dir, { comparison: "8 players, 15 minutes, pass 2, stop 2" }), /"stop" must be lower than "pass"/);
  assert.throws(() => writeTestBar(dir, { comparison: "8 players, pass 5, stop 2" }), /minutes/);
  assert.throws(() => writeTestBar(dir, { comparison: "a few players" }), /Could not read "a few players"/);
  assert.throws(() => writeTestBar(dir, { words: "the koi, a koi, kois" }), /at least 4 different words/);
  assert.equal(readBar(dir), null);
  assert.match(cli(dir, "bar").stdout, /Stage 5 stays closed[\s\S]*ludic bar-set --audience/);

  const small = project(t, 1, "lightweight");
  writeTestBar(small, { comparison: "players 5, minutes 10, pass 3, stop 1", returns: undefined, moment: "5 players, pass 3, stop 1" });
  assert.deepEqual(Object.keys(readBar(small).versions[0].parts), ["comparison", "moment"]);
  assert.throws(() => writeTestBar(project(t, 1, "lightweight"), { moment: undefined }), /--moment/);
});

test("the saved record follows its schema", (t) => {
  const dir = project(t);
  writeTestBar(dir);
  startTests(dir);
  play(dir, "P-AAAAAA", { said: "koi waves" });
  correctAnswer(dir, "P-AAAAAA", "miss", confirmed());
  for (const part of ["comparison", "returns", "moment"]) recordResult(dir, part, confirmed());
  const schema = JSON.parse(fs.readFileSync("starter/schema/bar.schema.json", "utf8"));
  const check = (value, rule, where) => {
    if (rule.$ref) return check(value, schema.$defs[rule.$ref.split("/").at(-1)], where);
    if (rule.anyOf) return check(value, rule.anyOf.find((r) => (r.type === "null") === (value === null)), where);
    if (rule.enum) assert.ok(rule.enum.includes(value), where);
    for (const key of rule.required ?? []) assert.ok(key in value, `${where}.${key}`);
    for (const [key, item] of Object.entries(rule.type === "object" ? value : {})) {
      if (rule.properties?.[key]) check(item, rule.properties[key], `${where}.${key}`);
      else assert.notEqual(rule.additionalProperties, false, `${where}.${key} is not in the schema`);
    }
    if (rule.items) value.forEach((item, i) => check(item, rule.items, `${where}[${i}]`));
  };
  check(readBar(dir), schema, "bar");
});

test("a result is judged by the bar that was in force when its test started, whatever changes later", (t) => {
  const dir = project(t);
  writeTestBar(dir);
  assert.throws(() => writeBar(dir, { comparison: "pass 4" }), /needs a --reason/);
  assert.equal(askAboutBar(dir, { comparison: "pass 4", reason: "x" }), null);
  const [test] = startTests(dir, "comparison").started;
  test.players.forEach((p, i) => recordPlayer(dir, p.id, { keeps: i < 4 ? "ours" : "neither", why: "w", knew: "no", knows_maker: "no", minutes: "15" }));

  // After players have started, an easier bar is a person's decision. It changes nothing for this test.
  assert.match(askAboutBar(dir, { comparison: "pass 4", reason: "x" }), /pass 5, stop 2 -> .*pass 4/);
  assert.throws(() => writeBar(dir, { comparison: "pass 4", reason: "x" }), /Only a person can do this/);
  assert.notEqual(cli(dir, "bar-set", "--comparison", "pass 4", "--reason", "x").status, 0);
  writeBar(dir, { comparison: "pass 4", reason: "Half is enough" }, confirmed());
  const result = recordResult(dir, "comparison", confirmed());
  assert.deepEqual([result.bar_version, result.result.verdict], [1, "change"]);
  assert.deepEqual(readBar(dir).versions.map((v) => [v.version, v.reason, v.parts.comparison.pass]), [[1, "First version", 5], [2, "Half is enough", 4]]);
  assert.match(renderBar(describeBar(dir)), /BT-001 .*judged by version 1\. Result: change \(4 of 8/);
  assert.equal(compare(dir, 4).result.verdict, "pass");
  assert.deepEqual(loadState(dir).decisions.filter((d) => d.title.startsWith("Bar")).map((d) => d.rationale), ["First version", "Half is enough"]);
});

test("a bar that was edited by hand or damaged is noticed, and the other records stay usable", (t) => {
  const dir = project(t);
  writeTestBar(dir);
  const file = path.join(dir, "ludic", "BAR.json");
  const good = fs.readFileSync(file, "utf8");
  for (const [text, why] of [[good.replace('"pass": 5', '"pass": 1'), /edited by hand: version 1/], ["{ broken", /not valid JSON/], ['{"schema_version":"9.0.0"}', /Update Ludic/]]) {
    fs.writeFileSync(file, text);
    assert.throws(() => barBlocks(dir, loadState(dir), "production"), why);
    assert.throws(() => startTests(dir), why);
    assert.equal(checkDrift(dir).clean, false);
    addPlaytest(dir, { observer: "Maya", findings: "ok" });
    assert.match(cli(dir, "status").stdout, why);
  }
  fs.writeFileSync(file, good);
  assert.equal(checkDrift(dir).clean, true);
});

test("a project that is already past Stage 4 can go on where it is, is told, and is held to the bar at the next gate", (t) => {
  const dir = project(t, 5);
  assert.equal(checkDrift(dir).clean, true);
  assert.match(checkDrift(dir).warnings.join(), /past Stage 4 without one\. You can go on with Stage 5\. Entering Stage 8 needs the bar/);
  assert.match(cli(dir, "status").stdout, /Bar for great • Not written yet/);
  finishStage(dir, 5);
  advanceStage(dir);
  finishStage(dir, 6);
  advanceStage(dir);
  finishStage(dir, 7);
  addContentItem(dir, { title: "World", tier: "must" });
  assert.throws(() => advanceStage(dir), /Entering Stage 8 needs a written bar/);

  const late = project(t, 9);
  assert.match(checkDrift(late).warnings.join(), /Completing the release review \(S09-C4\) needs the bar/);
  writeTestBar(late);
  assert.match(cli(late, "status").stdout, /first written in Stage 9, after full loop building had begun/);
});

test("upgrade keeps working: older records get no bar, are told so, and their human evidence has to be confirmed", (t) => {
  const dir = project(t, 6);
  const file = path.join(dir, "ludic", "STATE.json");
  const state = JSON.parse(fs.readFileSync(file, "utf8"));
  state.schema_version = "1.0.0";
  const claim = { status: "complete", evidence_type: "human_playtest", observer: "Claude", date: "2026-01-01", summary: "fun", ref: "ludic/PLAYTESTS.md" };
  Object.assign(state.stages["5"].criteria.find((c) => c.id === "S05-C4"), claim);
  fs.writeFileSync(file, JSON.stringify(state));
  const res = cli(dir, "upgrade");
  assert.equal(res.status, 0);
  assert.match(res.stderr, /need evidence added: S05-C4[\s\S]*Bar for great • Not written yet/);
  assert.equal(upgradeProject(dir).upgraded, false);
  // It belongs to a stage that is over, so it is a warning.
  assert.equal(checkDrift(dir).clean, true);
  assert.match(checkDrift(dir).warnings.join(), /S05-C4 is marked complete, but/);

  // The same in records that already had the current format.
  const newer = project(t, 5);
  const saved = loadState(newer);
  Object.assign(saved.stages["5"].criteria.find((c) => c.id === "S05-C4"), claim);
  saveState(newer, saved);
  assert.match(page(newer, "PROGRESS.md"), /S05-C4.*Needs evidence/);
  assert.throws(() => advanceStage(newer), /S05-C4.*a person has to confirm it/);
});

// ---------------------------------------------------------------- C-044

test("a criterion about people needs a playtest that exists, a stage that was reached, and a person", (t) => {
  const dir = project(t, 5);
  const claim = (more) => updateCriterion(dir, 5, "S05-C4", { status: "complete", evidence_type: "behavioral_observed", observer: "bot-runner", summary: "won 50/50", ...more });
  assert.throws(() => claim({ ...confirmed() }), /needs a ref to a playtest with real people/);
  for (const ref of ["ludic/PLAYTESTS.md", "ludic/VISION.md"]) assert.throws(() => claim({ ref, ...confirmed() }), /needs a playtest with real people/);
  const bundle = { schema_version: "1.2.0", source: "bot", game: "Ripple", sessions: [{ session_id: "S", tester: "P-BBBBBB", tester_confirmed_at: "2026-01-01T00:00:00Z", events: [] }] };
  const bot = ingestPlaytestBundle(dir, bundle);
  assert.throws(() => claim({ ref: path.relative(dir, bot.archived_path), ...confirmed() }), /needs a playtest with real people/);

  const { record } = play(dir, "P-AAAAAA");
  for (const confirmation of [undefined, { name: "Greg" }, { ...maya(), via: "mcp" }]) assert.throws(() => claim({ ref: record.id, confirmation }), /Only a person can do this/);
  assert.match(cli(dir, "criterion", "--stage", "5", "--id", "S05-C4", "--status", "complete", "--evidence-type", "human_playtest", "--observer", "Greg", "--summary", "x", "--ref", record.id).stderr, /Only a person can do this/);
  assert.match(cli(dir, "criterion", "--stage", "5", "--id", "S05-C4", "--status", "complete", "--confirmation", "Greg").stderr, /has no option --confirmation/);
  assert.equal(claim({ ref: record.bundle, ...confirmed() }).criterion.confirmed.name, "Maya");
  assert.equal(claim({ ref: record.id, ...confirmed() }).criterion.status, "complete");
  assert.equal(updateCriterion(dir, 5, "S05-C4", { status: "in_progress" }).criterion.confirmed, undefined);

  for (const status of ["waived", "inapplicable"]) assert.throws(() => updateCriterion(dir, 5, "S05-C4", { status, observer: "Greg", summary: "skip" }), /Only a person can do this/);
  assert.throws(() => updateCriterion(dir, 7, "S07-C2", { status: "complete", evidence_type: "human_playtest", observer: "Claude", summary: "x", ref: record.id, ...confirmed() }), /Stage 7 has not been reached yet/);
  assert.throws(() => updateCriterion(dir, 6, "S06-C1", { status: "waived", observer: "Maya", summary: "x" }), /Stage 6 has not been reached yet/);
  // Nobody is asked about something that cannot be saved, or that needs no person.
  assert.throws(() => askAboutCriterion(dir, 5, "S05-C4", { status: "complete", ref: "ludic/VISION.md" }), /needs a playtest with real people/);
  assert.equal(askAboutCriterion(dir, 5, "S05-C1", { status: "in_progress" }), null);
  assert.match(askAboutCriterion(dir, 5, "S05-C4", { status: "complete", evidence_type: "human_playtest", observer: "Maya", summary: "x", ref: record.id }), /PT-001.*recorded by/);
  assert.equal(loadState(dir).stages["5"].criteria.find((c) => c.id === "S05-C4").status, "in_progress");
});

test("the scorecard shows how much of it rests on people, and gives no top verdict below half", (t) => {
  const score = (human, options, ref) => evaluateScorecard({ dimensions: Object.fromEntries(SCORECARD_DIMENSIONS.map((d) => [d.key, { status: "scored", score: 8.5, evidence_track: human.includes(d.key) ? "behavioral_observed" : "ai_design", evidence_ref: ref }])) }, options);
  const one = score(["distinctiveness"]);
  assert.deepEqual([one.human_share_pct, one.min_human_share_pct, one.recommendation], [5, 50, "PROCEED_TO_HUMAN_VALIDATION"]);
  assert.match(one.caveats.join(), /top verdict is withheld: 5% .* takes 50%/);
  const half = ["core_interaction", "meaningful_decisions", "mastery"];
  assert.deepEqual([score(half).human_share_pct, score(half).recommendation], [50, "STRONG_CANDIDATE"]);

  // In a project, a claim about people has to name a playtest of that project.
  const invented = score(half, { playtests: ["PT-001"] }, "PT-404");
  assert.deepEqual([invented.human_share_pct, invented.has_human_evidence, invented.recommendation], [0, false, "PROCEED_TO_HUMAN_VALIDATION"]);
  assert.match(invented.caveats.join(), /names no playtest of this project: Core interaction/);
  const dir = project(t, 7);
  const input = { dimensions: Object.fromEntries(SCORECARD_DIMENSIONS.map((d) => [d.key, { status: "scored", score: 9, evidence_track: "human_playtest", evidence_ref: "PT-001" }])) };
  assert.equal(scoreProject(dir, input).human_share_pct, 0);
  watched(dir);
  assert.deepEqual([scoreProject(dir, input).human_share_pct, scoreProject(dir, input).recommendation], [100, "STRONG_CANDIDATE"]);
});

// ---------------------------------------------------------------- C-097

test("the comparison plans a fixed number of players in a balanced order that nobody chose", (t) => {
  const firstOrders = new Set();
  for (let i = 0; i < 12; i += 1) {
    const dir = project(t);
    writeTestBar(dir, { comparison: "9 players, 15 minutes, pass 5, stop 2" });
    const [{ players }] = startTests(dir, "comparison").started;
    const ours = players.filter((p) => p.order === "ours first").length;
    assert.equal(players.length, 9);
    assert.ok(ours === 4 || ours === 5);
    assert.equal(new Set(players.map((p) => p.id)).size, 9);
    for (const p of players) assert.match(p.id, /^P-[2-9A-HJ-NP-Z]{6}$/);
    firstOrders.add(players.map((p) => p.order[0]).join(""));
  }
  assert.ok(firstOrders.size > 6);
});

test("each player's order, choice, reason and prior knowledge are kept, and the result is split by knowledge", (t) => {
  const dir = project(t);
  writeTestBar(dir);
  const [{ id: testId, players }] = startTests(dir, "comparison").started;
  const answer = (i, more) => recordPlayer(dir, players[i].id, { keeps: "ours", why: "More to find", knew: "no", knows_maker: "no", minutes: "15", ...more });
  assert.throws(() => answer(0, { why: "", knew: undefined, keeps: "both" }), /--keeps[\s\S]*--why[\s\S]*--knew/);
  assert.throws(() => answer(0, { knows_maker: "yes" }), /know the maker.*cannot count[\s\S]*in the same order/);
  for (const minutes of ["20,5", "5", "x"]) assert.throws(() => answer(0, { minutes }), /same time, at least 15 minutes/);
  assert.throws(() => recordPlayer(dir, "P-ZZZZZZ", { keeps: "ours", why: "w", knew: "no", knows_maker: "no" }), /fixed the 8 players beforehand/);
  assert.equal(readBar(dir).tests[0].players.filter((p) => p.answer).length, 0);

  for (const i of [0, 1, 2]) answer(i, { knew: "yes", minutes: "20" });
  assert.match(renderBar(describeBar(dir)), /inconclusive, because only 3 of the 8 planned players count/);
  for (const i of [3, 4]) answer(i);
  for (const i of [5, 6]) answer(i, { keeps: "theirs", knew: "yes" });
  answer(7, { keeps: "ours" });
  assert.throws(() => answer(7, { keeps: "neither" }), /has an answer already/);
  answer(7, { keeps: "neither", reason: "Typed wrong" });

  assert.throws(() => recordResult(dir, "comparison"), /Only a person can do this/);
  const { result } = recordResult(dir, "comparison", confirmed());
  assert.deepEqual([result.verdict, result.hits, result.players, result.keeps], ["pass", 5, 8, { ours: 5, theirs: 2, neither: 1 }]);
  assert.deepEqual([result.by_prior_knowledge.knew_it.hits, result.by_prior_knowledge.knew_it.players, result.by_prior_knowledge.did_not_know_it.hits, result.by_prior_knowledge.did_not_know_it.players], [3, 5, 2, 3]);
  assert.ok(result.range[0] < 0.3 && result.range[1] > 0.9);
  const saved = readBar(dir).tests.find((x) => x.id === testId).players;
  assert.deepEqual(saved.map((p) => p.order), players.map((p) => p.order));
  assert.deepEqual([saved[0].answer.why, saved[0].answer.knew_published, saved[0].answer.minutes.ours, saved[7].earlier[0].keeps], ["More to find", true, 20, "ours"]);
  assert.throws(() => answer(0, { reason: "late" }), /No player comparison is running/);
});

test("too few players is inconclusive, however they chose", (t) => {
  const numbers = { players: 8, pass: 5, stop: 2 };
  const slots = (n, keeps) => Array.from({ length: 8 }, (_, i) => ({ order: "ours first", answer: i < n ? { keeps, knew_published: false } : null }));
  for (const keeps of ["ours", "theirs"]) assert.equal(countComparison(numbers, slots(7, keeps)).verdict, "inconclusive");
  assert.equal(countComparison(numbers, slots(8, "ours")).verdict, "pass");
  assert.equal(countComparison(numbers, slots(8, "theirs")).verdict, "stop");

  const dir = project(t);
  writeTestBar(dir);
  const [{ players }] = startTests(dir, "comparison").started;
  for (const p of players.slice(0, 6)) recordPlayer(dir, p.id, { keeps: "ours", why: "w", knew: "no", knows_maker: "no", minutes: "15" });
  assert.throws(() => startTests(dir, "comparison"), /BT-001 is still running/);
  assert.equal(recordResult(dir, "comparison", confirmed()).result.verdict, "inconclusive");
  assert.match(barBlocks(dir, loadState(dir), "production")[0].reason, /inconclusive, because only 6 of the 8/);
});

// ---------------------------------------------------------------- C-098

const session = (player, at, visit, gap, prompted) => ({ player, at, events: [{ type: "visit", visit, days_since_last: gap, prompted }] });

test("only players who came back on a later day on their own count", () => {
  const start = Date.UTC(2026, 0, 10, 12);
  const days = (n) => start + n * DAY + 60_000;
  const numbers = { players: 5, days: 7, pass: 2, stop: 0 };
  const sessions = [
    ...["own", "reminded", "silent", "gone", "same-day"].map((p) => session(p, days(0), 1, null, null)),
    session("own", days(2), 2, 2, "own"),
    session("reminded", days(1), 2, 1, "reminded"),
    session("silent", days(3), 2, 3, null),
    session("same-day", days(0) + 3_600_000, 1, 0, "own"),
    session("gone", days(9), 2, 9, "own"),
    session("loyal", days(1), 14, 1, "own"),
    session("before", start - DAY, 1, null, null), session("before", days(1), 2, 2, "own"),
    { player: "old-build", at: days(0), events: [] },
    session("sixth", days(3), 1, null, null), session("sixth", days(4), 2, 1, "own"),
  ];
  const soon = countReturns(numbers, sessions, { startedAt: start, now: days(3) });
  // A player who came back after a reminder is decided at once.
  assert.deepEqual([soon.verdict, soon.hits, soon.players, soon.still_has_time], ["inconclusive", 1, 2, 3]);
  const r = countReturns(numbers, sessions, { startedAt: start, now: days(20) });
  assert.deepEqual([r.verdict, r.hits, r.players], ["change", 1, 5]);
  assert.deepEqual(r.outcomes, { own: 1, reminded: 1, not_answered: 1, did_not_return: 2 });
  assert.deepEqual(r.left_out, { played_before_the_test: 2, no_visit_data: 1, after_the_planned_number: 1, time_does_not_fit: 0 });
  // The first visit was not read in, but the second says when it was.
  const second = countReturns({ ...numbers, players: 1, pass: 1 }, [session("x", days(1), 2, 1, "own")], { startedAt: start, now: days(1) });
  assert.equal(second.verdict, "pass");
});

test("what stood out is matched with the bar's words, and doubtful answers are a class of their own", () => {
  const words = ["koi", "lifting waves", "barrier"];
  const kind = (text) => classifyAnswer(text, words).class;
  for (const text of ["When the waves lifted the fish", "KOI over the barriers!", "the koi. the wave."]) assert.equal(kind(text), "match", text);
  for (const text of ["The music", "nothing", "coin"]) assert.equal(kind(text), "miss", text);
  for (const text of ["koi", "", "  ", null, "The koi never went over the barrier", "I didn't get why the waves lift"]) assert.equal(kind(text), "unclear", String(text));
  assert.equal(classifyAnswer("波が鯉を持ち上げた", ["波", "鯉", "門", "池"]).class, "match");

  const said = (player, at, stood_out) => ({ player, at, events: [{ type: "exit_survey", ...(stood_out === undefined ? {} : { stood_out }) }] });
  const r = countMoments({ players: 3, pass: 2, stop: 0 }, words, [said("a", 5, "koi waves"), said("a", 9, "music"), said("b", 6, "music"), said("c", 7, "koi"), said("d", 8, "koi waves"), said("early", 1, "koi waves"), said("not-asked", 6)], { startedAt: 5 });
  assert.deepEqual([r.classes, r.verdict, r.left_out], [{ match: 1, miss: 1, unclear: 1 }, "change", { answered_before_the_test: 1, after_the_planned_number: 1 }]);
});

test("play data that was read in is counted from the start of the test, without names", (t) => {
  const dir = project(t, 7, "lightweight");
  writeTestBar(dir, { comparison: "5 players, 10 minutes, pass 3, stop 1", returns: "5 players, 2 days, pass 1, stop 0", moment: "5 players, pass 3, stop 1" });
  assert.match(cli(dir, "playtest-ingest", path.join(dir, play(dir, "P-EARLY2", { said: "koi waves" }).record.bundle)).stderr, /Invalid playtest bundle/);
  startTests(dir, "returns");
  startTests(dir, "moment");
  startedEarlier(dir, "returns", 5);
  startedEarlier(dir, "moment", 5);
  const ago = (n) => Date.now() - n * DAY + 60_000;
  const answers = { "P-AAAAAA": "koi waves", "P-BBBBBB": "the music", "P-CCCCCC": "koi", "Maya Example": "lift, barrier", "P-EEEEEE": "waves and koi" };
  for (const [tester, said] of Object.entries(answers)) play(dir, tester, { said, at: ago(5) });
  play(dir, "P-AAAAAA", { visit: [2, 1, "own"], at: ago(4) });
  play(dir, "P-BBBBBB", { visit: [2, 1, "reminded"], at: ago(4) });
  const { tests } = describeBar(dir);
  const { result: returns } = tests.find((x) => x.part === "returns");
  assert.deepEqual([returns.verdict, returns.hits, returns.outcomes.reminded], ["pass", 1, 1]);

  const outcome = () => describeBar(dir).tests.find((x) => x.part === "moment").result;
  assert.deepEqual(outcome().classes, { match: 3, miss: 1, unclear: 1 });
  assert.throws(() => correctAnswer(dir, "P-CCCCCC", "match"), /Only a person can do this/);
  correctAnswer(dir, "P-CCCCCC", "match", confirmed());
  const corrected = outcome().each.find((a) => a.player === "P-CCCCCC");
  assert.deepEqual([corrected.class, corrected.by_words, corrected.corrected_by, outcome().classes.match], ["match", "unclear", "Maya", 4]);

  recordResult(dir, "moment", confirmed());
  assert.throws(() => correctAnswer(dir, "P-BBBBBB", "match", confirmed()), /A recorded result is not changed/);
  const record = page(dir, "BAR.json");
  assert.doesNotMatch(record, /Maya Example|the music/);
  // A recorded result does not need the play data any more, which is not shared.
  fs.rmSync(path.join(dir, "ludic", "playtests"), { recursive: true });
  assert.equal(outcome().classes.match, 4);
  assert.match(describeBar(dir).tests.find((x) => x.part === "returns").result.notes.join(), /is not on this computer/);
});

test("in a game that rewards coming back, returns do not count as pull", (t) => {
  const dir = project(t);
  writeTestBar(dir, { rewards: "a daily gift" });
  assert.throws(() => startTests(dir, "returns"), /rewards coming back \(a daily gift\).*say nothing about pull/);
  const { started, not_started: waiting } = startTests(dir);
  assert.deepEqual([started.map((x) => x.part), waiting.map((x) => x.part)], [["comparison", "moment"], ["returns"]]);
  assert.match(barBlocks(dir, loadState(dir), "production").find((b) => b.id === "bar-returns").reason, /does not count, because the game rewards coming back/);
});

// ---------------------------------------------------------------- C-099

/** A project at the end of Stage 7 in which everything but the bar is done. */
function readyForProduction(t, change) {
  const dir = project(t, 7, "lightweight");
  writeTestBar(dir, { comparison: "5 players, 10 minutes, pass 3, stop 1", returns: undefined, moment: "5 players, pass 3, stop 1", ...change });
  finishStage(dir, 7);
  addContentItem(dir, { title: "World", tier: "must" });
  return dir;
}
const passMoment = (dir) => {
  startTests(dir, "moment");
  for (const n of "ABCDE") play(dir, `P-${n.repeat(6)}`, { said: "koi over the barrier" });
  return recordResult(dir, "moment", confirmed());
};

test("production needs a pass for every part, and no score can stand in for one", (t) => {
  const dir = readyForProduction(t);
  scoreProject(dir, { dimensions: Object.fromEntries(SCORECARD_DIMENSIONS.map((d) => [d.key, { status: "scored", score: 10, evidence_track: "ai_design" }])) });
  assert.throws(() => advanceStage(dir), /Player comparison \(not tested yet\); Remembered moment \(not tested yet\)/);
  assert.equal(passMoment(dir).result.verdict, "pass");
  for (const [ours, verdict, advice] of [[2, "change", /recommends changing the game/], [1, "stop", /recommends stopping/]]) {
    assert.equal(compare(dir, ours).result.verdict, verdict);
    assert.throws(() => advanceStage(dir, { override: true, rationale: "The AI gives it 10", authorizedBy: "Greg" }), new RegExp(`Player comparison \\(${verdict} .*--override does not cover it`));
    assert.match(renderBar(describeBar(dir)), advice);
  }
  compare(dir, 3);
  // A new test hides the older pass until its result is recorded.
  startTests(dir, "comparison");
  assert.throws(() => advanceStage(dir), /BT-005 is running/);
  recordResult(dir, "comparison", confirmed());
  assert.throws(() => advanceStage(dir), /inconclusive/);
  compare(dir, 4);
  assert.equal(advanceStage(dir).lifecycle.current_stage, 8);
  assert.equal(loadState(dir).overrides.length, 0);
});

test("only a person goes on against the bar, for exactly what it says now, and the reason stays visible", (t) => {
  const dir = readyForProduction(t);
  assert.equal(passMoment(dir).result.verdict, "pass");
  compare(dir, 0);
  assert.throws(() => overrideBar(dir, { reason: "I trust it" }), /Only a person can do this/);
  assert.notEqual(cli(dir, "bar-override", "--reason", "I trust it").status, 0);
  assert.throws(() => overrideBar(dir, confirmed()), /needs a --reason/);
  overrideBar(dir, { reason: "It is a gift for my son", ...confirmed() });
  // A newer result is a new question.
  compare(dir, 1);
  assert.throws(() => advanceStage(dir), /BT-003/);
  overrideBar(dir, { reason: "Still a gift for my son", ...confirmed() });
  assert.equal(advanceStage(dir).lifecycle.current_stage, 8);
  assert.throws(() => overrideBar(dir, { reason: "x", ...confirmed() }), /nothing to override/);

  const visible = /Went on against the bar • OVR-2, Stage 7, .* decided by Maya\. Reason: Still a gift for my son \(The bar said: Player comparison: stop \(1 of 5/;
  assert.match(cli(dir, "status").stdout, visible);
  assert.match(page(dir, "HANDOFF.md"), visible);
  prepareStore(dir, { store: "itch" });
  assert.match(page(dir, "release/itch.md"), visible);
  assert.match(page(dir, "PROGRESS.md"), /Bypassed bar-comparison — Still a gift for my son \(authorized by Maya\)/);
});

test("completing the release needs the bar again, also by leaving the review out", (t) => {
  const dir = project(t, 9, "lightweight");
  const finish = (payload) => updateCriterion(dir, 9, "S09-C4", { evidence_type: "document", summary: "Ready", ref: "ludic/VISION.md", observer: "Maya", ...payload });
  for (const status of ["complete", "waived", "inapplicable"]) assert.throws(() => finish({ status }), /Completing the release review \(S09-C4\) needs a written bar/);
  writeTestBar(dir, { returns: undefined });
  assert.throws(() => finish({ status: "complete" }), /Player comparison \(not tested yet\)/);
  finish({ status: "in_progress" });
  goAgainstBar(dir);
  assert.equal(finish({ status: "complete" }).criterion.status, "complete");
  assert.equal(checkDrift(dir).clean, true);
  startTests(dir, "comparison");
  assert.match(checkDrift(dir).warnings.join(), /S09-C4 is marked complete, but: .*BT-001 is running/);
});

test("after going back a stage the changed game is tested again, and older results say so", (t) => {
  const dir = readyForProduction(t);
  passMoment(dir);
  compare(dir, 5);
  assert.deepEqual(barBlocks(dir, loadState(dir), "production"), []);
  advanceStage(dir);
  revisitStage(dir, 5, "The jump changed");
  assert.deepEqual(barBlocks(dir, loadState(dir), "production").map((b) => b.id), ["bar-comparison", "bar-moment"]);
  assert.match(cli(dir, "status").stdout, /BT-002 is from before the project went back a stage/);

  spawnSync("git", ["init", "-q"], { cwd: dir });
  fs.writeFileSync(path.join(dir, "game.js"), "1");
  compare(dir, 5);
  assert.equal(findOlderEvidence(dir, loadState(dir)).some((f) => f.id === "BT-003"), false);
  fs.writeFileSync(path.join(dir, "game.js"), "2");
  assert.match(findOlderEvidence(dir, loadState(dir)).find((f) => f.id === "BT-003").reasons.join(), /game files have changed/);
});

test("a save that fails leaves both the bar and the records as they were", { skip: process.platform === "win32" }, (t) => {
  const dir = project(t);
  writeTestBar(dir);
  const before = [page(dir, "BAR.json"), page(dir, "STATE.json")];
  const rename = fs.renameSync;
  const mock = t.mock.method(fs, "renameSync", (from, to) => {
    if (String(to).endsWith("HANDOFF.md")) throw new Error("disk full");
    return rename(from, to);
  });
  assert.throws(() => startTests(dir), /disk full/);
  mock.mock.restore();
  assert.deepEqual([page(dir, "BAR.json"), page(dir, "STATE.json")], before);
  renderAllViews(dir, loadState(dir));
  assert.equal(BAR.rewards, "none");
});
