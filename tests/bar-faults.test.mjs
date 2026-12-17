import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as barModule from "../src/bar.mjs";
import { classifyAnswer, countReturns } from "../src/bar-results.mjs";
import { addContentItem } from "../src/content.mjs";
import { adoptProject, advanceStage, checkDrift, loadState, saveState, updateCriterion } from "../src/state.mjs";
import { prepareStore } from "../src/stores.mjs";
import { ingestPlaytestBundle } from "../src/telemetry.mjs";
import { BAR, maya, watched, writeTestBar } from "./people.mjs";

const { askAboutResult, barBlocks, describeBar, overrideBar, readBar, recordPlayer, recordResult, renderBar, startTests, writeBar } = barModule;
const CLI = path.resolve("bin", "ludic.mjs");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const confirmed = () => ({ confirmation: maya() });
const page = (dir, name) => fs.readFileSync(path.join(dir, "ludic", name), "utf8");
const cli = (dir, ...args) => spawnSync(process.execPath, [CLI, ...args, "--dir", dir], { encoding: "utf8", input: "yes\nGreg\n" });
const barFile = (dir) => path.join(dir, "ludic", "BAR.json");
const editBar = (dir, change) => {
  const bar = JSON.parse(fs.readFileSync(barFile(dir), "utf8"));
  change(bar);
  fs.writeFileSync(barFile(dir), JSON.stringify(bar, null, 2));
};

function project(t, { stage = 7, scale = "lightweight", git = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-bar-faults-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  adoptProject(dir, { stage, scale, name: "Ripple" });
  if (git) {
    spawnSync("git", ["init", "-q"], { cwd: dir });
    fs.writeFileSync(path.join(dir, "game.js"), "1");
  }
  return dir;
}

/** A lightweight project at the end of Stage 7 in which everything but the bar is done. */
function readyForProduction(t, options) {
  const dir = project(t, options);
  writeTestBar(dir, { comparison: "5 players, 10 minutes, pass 3, stop 1", returns: undefined, moment: "5 players, pass 3, stop 1" });
  for (const c of loadState(dir).stages[7].criteria) {
    updateCriterion(dir, 7, c.id, { status: "complete", evidence_type: c.human_only ? "human_playtest" : "document", observer: "Maya", summary: "Done", ref: c.human_only ? watched(dir) : "ludic/VISION.md", ...confirmed() });
  }
  addContentItem(dir, { title: "World", tier: "must" });
  startTests(dir, "moment");
  for (const n of "ABCDE") say(dir, `P-${n.repeat(6)}`, "koi over the barrier");
  recordResult(dir, "moment", confirmed());
  return dir;
}

function say(dir, tester, stoodOut) {
  const when = new Date().toISOString();
  const events = [{ type: "exit_survey", t_ms: 9, stood_out: stoodOut }];
  ingestPlaytestBundle(dir, { schema_version: "1.2.0", source: "human", game: "Ripple", sessions: [{ session_id: `S-${tester}-${when}`, tester, tester_confirmed_at: when, started_at: when, events }] });
}

/** Saves the answers of a running comparison and records its result. */
function answerAll(dir, ours) {
  const test = readBar(dir).tests.findLast((x) => x.part === "comparison");
  test.players.forEach((p, i) => recordPlayer(dir, p.id, { keeps: i < ours ? "ours" : "theirs", why: `Reason ${i}`, knew: "no", knows_maker: "no", minutes: "10" }));
  return recordResult(dir, "comparison", confirmed());
}

// ---------------------------------------------------------------- bar1

test("after a change or stop, testing the same game again needs a person and a reason, and the earlier results stay visible", (t) => {
  const dir = readyForProduction(t);
  startTests(dir, "comparison");
  assert.equal(answerAll(dir, 0).result.verdict, "stop");

  assert.throws(() => startTests(dir, "comparison"), /Nothing was started\. BT-002 said stop, and the game has not changed as far as Ludic can tell since/);
  assert.throws(() => startTests(dir), /BT-002 said stop/);
  assert.throws(() => startTests(dir, "comparison", { reason: "Other players" }), /Only a person can do this/);
  assert.match(cli(dir, "bar-test", "comparison").stderr, /--reason TEXT/);
  assert.match(cli(dir, "bar-test", "comparison", "--reason", "Other players").stderr, /Only a person can do this/);
  assert.equal(readBar(dir).tests.length, 2);

  const [again] = startTests(dir, "comparison", { reason: "Other players", ...confirmed() }).started;
  assert.deepEqual([again.same_game_as.test, again.same_game_as.compared, again.same_game_as.reason, again.same_game_as.confirmed.name], ["BT-002", false, "Other players", "Maya"]);
  answerAll(dir, 2);
  // An inconclusive test in between says nothing about the game, so the rule still holds.
  startTests(dir, "comparison", { reason: "Third try", ...confirmed() });
  recordResult(dir, "comparison", confirmed());
  assert.throws(() => startTests(dir, "comparison"), /BT-003 said change/);
  startTests(dir, "comparison", { reason: "Fourth try", ...confirmed() });
  assert.equal(answerAll(dir, 3).result.verdict, "pass");
  assert.equal(advanceStage(dir).lifecycle.current_stage, 8);

  const seen = /Player comparison • pass \(3 of 5 .*BT-005\. 4th test of this part; earlier: stop \(BT-002\), change \(BT-003\), inconclusive \(BT-004\)\. Ludic could not compare the game with BT-003\. Maya decided to test it again: Fourth try\./;
  assert.match(cli(dir, "status").stdout, seen);
  assert.match(page(dir, "HANDOFF.md"), seen);
  assert.match(page(dir, "PROGRESS.md"), seen);
  prepareStore(dir, { store: "itch" });
  assert.match(page(dir, "release/itch.md"), seen);
  assert.match(renderBar(describeBar(dir)), /BT-005 [\s\S]*Ludic could not compare the game with BT-003\. Maya decided to test it again: Fourth try/);
});

test("a changed game is tested again without a person, and a bar that was changed after a miss says so", (t) => {
  const dir = readyForProduction(t, { git: true });
  startTests(dir, "comparison");
  answerAll(dir, 1);
  assert.throws(() => startTests(dir, "comparison"), /BT-002 said stop, and the game has not changed since/);
  assert.equal(startTests(dir, "comparison", { reason: "Other players", ...confirmed() }).started[0].same_game_as.compared, true);
  answerAll(dir, 0);
  assert.match(renderBar(describeBar(dir)), /BT-003 [\s\S]*The game did not change after BT-002\. Maya decided to test it again: Other players/);
  writeBar(dir, { comparison: "5 players, 10 minutes, pass 1, stop 0", reason: "One is enough" }, confirmed());
  fs.writeFileSync(path.join(dir, "game.js"), "2");
  const [changed] = startTests(dir, "comparison").started;
  assert.equal(changed.same_game_as, undefined);
  answerAll(dir, 1);
  const status = cli(dir, "status").stdout;
  assert.match(status, /pass \(1 of 5 .*BT-004\. 3rd test of this part; earlier: stop \(BT-002\), stop \(BT-003\)\. The bar was changed after a miss: 5 players, 10 minutes, pass 3, stop 1, against Quiet Pond for BT-002, 5 players, 10 minutes, pass 1, stop 0, against Quiet Pond for BT-004\./);
});

// ---------------------------------------------------------------- bar2

test("ordinary answers about the moment match, and only real negations and questions are doubtful", () => {
  const words = ["koi", "waves", "lift", "barrier"];
  const kind = (text) => classifyAnswer(text, words).class;
  const matches = [
    "The moment when the waves lifted the koi",
    "The koi went over the barrier",
    "The waves crashed in front of the koi",
    "I want to see the waves lift the koi again",
    "A different koi crossed the barrier",
    "When the two waves met and lifted the sleeping koi",
    "That giant wave that lifted my koi",
    "The point where the koi jumped the barrier",
    "Watching the koi get lifted by the waves was beautiful",
    "The koi flying over the barrier on a wave",
    "The instant the barrier broke and the koi swam through",
    "Getting the koi over the barrier in one try",
    "The waves! The koi! That lift!",
    "The pleasant sound when the koi lands past the barrier",
    "Lifting the koi with two waves at once",
    "The koi finally made it past the barrier",
  ];
  const doubtful = [
    "The koi never went over the barrier",
    "I didn't get why the waves lift",
    "I didnt understand the waves or the koi",
    "The waves don’t lift the koi",
    "Why do the waves lift the koi?",
    "The koi wasnt lifted by the waves",
    "I can't get the koi over the barrier",
    "Not the koi or the waves, the music",
    "The waves and the koi were boring",
    "Nothing about the koi or the barrier",
    "I couldnt see the koi behind the barrier",
    "The barrier confused me, and the koi too",
  ];
  assert.ok(matches.length + doubtful.length >= 25);
  for (const text of matches) assert.equal(kind(text), "match", text);
  for (const text of doubtful) assert.equal(kind(text), "unclear", text);
});

// ---------------------------------------------------------------- bar3

test("a test or result edited by hand, or one that no person confirmed, makes the bar unusable and check says so", (t) => {
  const dir = readyForProduction(t);
  startTests(dir, "comparison");
  const good = fs.readFileSync(barFile(dir), "utf8");
  const cases = [
    (bar) => Object.assign(bar.tests[1], { status: "recorded", result: { verdict: "pass", hits: 5, players: 5, planned: 5, range: [0.5, 1] } }),
    (bar) => (bar.tests[1].bar_version = 9),
    (bar) => delete bar.tests[0].digest,
  ];
  for (const change of cases) {
    fs.writeFileSync(barFile(dir), good);
    editBar(dir, change);
    assert.throws(() => readBar(dir), /edited by hand: BT-00\d is not what Ludic recorded/);
    assert.throws(() => advanceStage(dir), /edited by hand/);
    assert.match(checkDrift(dir).issues.join(), /edited by hand/);
    assert.match(cli(dir, "status").stdout, /Bar for great • ludic\/BAR\.json was edited by hand/);
  }
  // Signed again by somebody who knows how, but without a person: still refused.
  fs.writeFileSync(barFile(dir), good);
  editBar(dir, (bar) => Object.assign(bar.tests[0].result, { confirmed: { name: "Claude", at: "x", via: "mcp" } }));
  assert.throws(() => readBar(dir), /BT-001/);
  fs.writeFileSync(barFile(dir), good);
  assert.equal(checkDrift(dir).issues.length, 0);
});

test("an override of the bar counts only when a person confirmed it and nobody edited it", (t) => {
  const dir = readyForProduction(t);
  startTests(dir, "comparison");
  answerAll(dir, 0);
  const forged = { id: "OVR-9", date: new Date().toISOString(), stage: 7, bypassed_criteria: ["bar-comparison"], rationale: "q", authorized_by: "Greg", gate: "production", bar_problems: barBlocks(dir, loadState(dir), "production").map((b) => b.key), against: "x" };
  const state = loadState(dir);
  state.overrides.push(forged);
  saveState(dir, state);
  assert.throws(() => advanceStage(dir), /Player comparison \(stop/);
  assert.match(checkDrift(dir).issues.join(), /OVR-9 in ludic\/STATE\.json does not count, because no person confirmed it/);
  assert.match(cli(dir, "status").stdout, /Override that does not count • OVR-9/);
  assert.doesNotMatch(cli(dir, "status").stdout, /decided by Greg/);

  const later = loadState(dir);
  later.overrides = [];
  saveState(dir, later);
  overrideBar(dir, { reason: "A gift", ...confirmed() });
  const edited = loadState(dir);
  edited.overrides[0].bar_problems.push("comparison:BT-999:stop");
  saveState(dir, edited);
  assert.throws(() => advanceStage(dir), /Player comparison/);
  assert.match(checkDrift(dir).issues.join(), /OVR-1 .* because it was edited by hand/);
});

test("records written before tests had a digest still open, count, and are signed at the next save", (t) => {
  const dir = project(t, { scale: "standard" });
  const fixture = path.resolve("tests", "fixtures", "bar-1.0");
  fs.copyFileSync(path.join(fixture, "BAR.json"), barFile(dir));
  const state = loadState(dir);
  state.overrides.push(...JSON.parse(fs.readFileSync(path.join(fixture, "overrides.json"), "utf8")));
  saveState(dir, state);

  assert.equal(readBar(dir).schema_version, "1.0.0");
  assert.deepEqual(barBlocks(dir, loadState(dir), "production"), []);
  assert.deepEqual(checkDrift(dir).issues, []);
  assert.match(cli(dir, "status").stdout, /Went on against the bar • OVR-1, .*decided by Maya/);

  writeBar(dir, { comparison: "pass 6", reason: "Stricter" }, confirmed());
  const saved = readBar(dir);
  assert.equal(saved.schema_version, "1.1.0");
  assert.ok(saved.tests.every((x) => x.digest));
  editBar(dir, (bar) => delete bar.tests[0].digest);
  assert.throws(() => readBar(dir), /edited by hand: BT-001/);
});

// ---------------------------------------------------------------- bar4

test("a lost BAR.json is reported, and a new bar then needs a reason and a person", (t) => {
  const dir = readyForProduction(t);
  startTests(dir, "comparison");
  answerAll(dir, 0);
  fs.rmSync(barFile(dir));
  const lost = /ludic\/BAR\.json is missing, but the decisions show that version 1 of the bar was written\. Restore the file from Git or a backup/;
  assert.match(cli(dir, "status").stdout, lost);
  assert.match(checkDrift(dir).issues.join(), lost);
  assert.match(cli(dir, "bar").stdout, lost);
  assert.throws(() => advanceStage(dir), lost);

  const easy = { ...BAR, comparison: "5 players, 10 minutes, pass 1, stop 0", returns: undefined, moment: "5 players, pass 1, stop 0" };
  assert.throws(() => writeBar(dir, easy), lost);
  assert.throws(() => writeBar(dir, { ...easy, reason: "Lost it" }), /Only a person can do this/);
  assert.notEqual(cli(dir, "bar-set", "--audience", BAR.audience, "--peak", BAR.peak, "--words", BAR.words.join(", "), "--against", BAR.against, "--rewards", "none", "--comparison", "5 players, 10 minutes, pass 1, stop 0", "--moment", "5 players, pass 1, stop 0", "--reason", "x").status, 0);
  assert.equal(writeBar(dir, { ...easy, reason: "Lost it" }, confirmed()).version, 2);
  assert.deepEqual(checkDrift(dir).issues, []);
});

// ---------------------------------------------------------------- bar5

test("the example that ludic bar prints is refused until it is changed", { skip: process.platform === "win32" }, (t) => {
  const dir = project(t, { stage: 3 });
  const shown = cli(dir, "bar").stdout;
  const command = shown.slice(shown.indexOf("ludic bar-set")).split("\n\n")[0].replace(/\\\n\s*/g, "");
  const res = spawnSync("sh", ["-c", `${command.replace(/^ludic/, `"${process.execPath}" "${CLI}"`)} --dir "${dir}"`], { encoding: "utf8" });
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /--audience, --peak, --words, --against still hold the text of the example/);
  assert.equal(readBar(dir), null);
  assert.throws(() => writeTestBar(dir, { against: "The published game your players would play instead" }), /--against still holds the text of the example/);
  assert.throws(() => writeTestBar(dir, { words: "koi, waves, word3, barrier" }), /--words still holds/);
});

// ---------------------------------------------------------------- bar6

test("the person who records a comparison sees each answer, its reason and every replaced answer", (t) => {
  const dir = readyForProduction(t);
  const [{ players }] = startTests(dir, "comparison").started;
  players.forEach((p, i) => recordPlayer(dir, p.id, { keeps: i < 2 ? "ours" : "theirs", why: "More to find", knew: "no", knows_maker: "no", minutes: "12" }));
  for (const p of players.slice(2)) recordPlayer(dir, p.id, { keeps: "ours", why: "fun", knew: "no", knows_maker: "no", minutes: "10", reason: "typo" });
  const question = askAboutResult(dir, "comparison");
  const [third] = players.slice(2);
  assert.match(question, new RegExp(`${third.id} \\(${third.order}, 10 and 10 minutes, had played Quiet Pond before: no\\): keeps yours\\. "fun" Replaced an answer: was Quiet Pond, because: typo\\.`));
  assert.match(question, new RegExp(`${players[0].id} \\(${players[0].order}, 12 and 12 minutes.*keeps yours\\. "More to find"`));
  assert.match(question, /Replaced answers: 3\./);
  assert.match(question, /The same reason from 3 players: "fun"/);
  assert.match(renderBar(describeBar(dir)), /Replaced an answer: was Quiet Pond, because: typo/);
});

// ---------------------------------------------------------------- bar7, bar8, bar9

const visit = (player, at, number, gap, prompted) => ({ player, at, events: [{ type: "visit", visit: number, days_since_last: gap, prompted }] });
const one = { players: 1, days: 1, pass: 1, stop: 0 };
const outcome = (numbers, sessions, startedAt) => {
  const r = countReturns(numbers, sessions, { startedAt, now: startedAt + 30 * DAY });
  return [r.each[0].outcome, r.verdict, r.left_out.time_does_not_fit];
};

test("a player who was reminded before coming back on their own counts as reminded", () => {
  const start = Date.UTC(2026, 0, 10, 12);
  const sessions = [visit("p", start, 1, null, null), visit("p", start + 2 * DAY, 2, 2, "reminded"), visit("p", start + 3 * DAY, 3, 1, "own")];
  assert.deepEqual(outcome({ ...one, days: 5 }, sessions, start), ["reminded", "stop", 0]);
  const own = [visit("p", start, 1, null, null), visit("p", start + 2 * DAY, 2, 2, "own"), visit("p", start + 3 * DAY, 3, 1, "reminded")];
  assert.deepEqual(outcome({ ...one, days: 5 }, own, start), ["own", "pass", 0]);
});

test("a return has to fit the days that the game counted, and evening players in any time zone get their last day", () => {
  const start = Date.UTC(2026, 0, 10, 0);
  const at = (iso) => Date.parse(iso);
  // Half a second later, or one day later when the game says three: left out.
  assert.deepEqual(outcome(one, [visit("p", start + HOUR, 1, null, null), visit("p", start + HOUR + 500, 2, 1, "own")], start), ["did_not_return", "stop", 1]);
  assert.deepEqual(outcome({ ...one, days: 7 }, [visit("p", start + HOUR, 1, null, null), visit("p", start + HOUR + DAY, 2, 3, "own")], start), ["did_not_return", "stop", 1]);
  // Los Angeles: 10:00 on the first day and 20:00 on the next, which is two UTC dates later.
  assert.deepEqual(outcome(one, [visit("p", at("2026-01-10T18:00:00Z"), 1, null, null), visit("p", at("2026-01-12T04:00:00Z"), 2, 1, "own")], start), ["own", "pass", 0]);
  // Sydney: 20:00, then 09:00 the next morning, which is the same UTC date.
  assert.deepEqual(outcome(one, [visit("p", at("2026-01-10T09:00:00Z"), 1, null, null), visit("p", at("2026-01-10T22:00:00Z"), 2, 1, "own")], start), ["own", "pass", 0]);
  // UTC: the evening of the next day.
  assert.deepEqual(outcome(one, [visit("p", at("2026-01-10T10:00:00Z"), 1, null, null), visit("p", at("2026-01-11T23:00:00Z"), 2, 1, "own")], start), ["own", "pass", 0]);
  // A second session on the return day repeats the gap that the game counted for that day.
  const twice = [visit("p", start + HOUR, 1, null, null), visit("p", start + HOUR + DAY, 2, 1, null), visit("p", start + 2 * HOUR + DAY, 2, 1, "own")];
  assert.deepEqual(outcome({ ...one, days: 3 }, twice, start), ["own", "pass", 0]);
  // Seven days: the evening of the last day counts, the morning after does not.
  const first = at("2026-01-10T18:00:00Z");
  assert.deepEqual(outcome({ ...one, days: 7 }, [visit("p", first, 1, null, null), visit("p", first + 7 * DAY + 10 * HOUR, 2, 7, "own")], start), ["own", "pass", 0]);
  assert.deepEqual(outcome({ ...one, days: 7 }, [visit("p", first, 1, null, null), visit("p", first + 8 * DAY, 2, 8, "own")], start), ["did_not_return", "stop", 0]);
  // The clocks went forward: 23:50 to 00:10 two days later is 23 hours and 20 minutes.
  assert.deepEqual(outcome({ ...one, days: 3 }, [visit("p", first, 1, null, null), visit("p", first + 23 * HOUR + 20 * 60_000, 2, 2, "own")], start), ["own", "pass", 0]);
});

// ---------------------------------------------------------------- bar10

test("the time that each player played is asked for, not assumed", (t) => {
  const dir = readyForProduction(t);
  const [{ players }] = startTests(dir, "comparison").started;
  assert.throws(() => recordPlayer(dir, players[0].id, { keeps: "ours", why: "w", knew: "no", knows_maker: "no" }), /--minutes N: how many minutes they played each game \(planned: 10\)/);
  assert.match(renderBar(describeBar(dir)), /ludic bar-player P-\w+ --keeps ours\|theirs\|neither --why "their words" --knew yes\|no --knows-maker no --minutes 10/);
  assert.match(cli(dir, "help").stdout, /bar-player <ID> .*--minutes N /);
});

// ---------------------------------------------------------------- Second review

test("a pass by an older bar with another opponent, moment or stricter numbers counts as open again", (t) => {
  const dir = readyForProduction(t);
  startTests(dir, "comparison");
  answerAll(dir, 3);
  writeBar(dir, { comparison: "5 players, 10 minutes, pass 2, stop 1", reason: "Easier" }, confirmed());
  assert.deepEqual(barBlocks(dir, loadState(dir), "production"), [], "an easier bar keeps the pass");
  assert.match(cli(dir, "status").stdout, /Player comparison • pass \(3 of 5 [^\n]*BT-002, judged by version 1 of the bar, against Quiet Pond\./);

  const harder = { against: "Monument Valley", comparison: "5 players, 10 minutes, pass 5, stop 2", reason: "We aim higher" };
  assert.match(barModule.askAboutBar(dir, harder), /Open again: Player comparison, because the opponent is now Monument Valley \(BT-002 passed by version 1\)\./);
  writeBar(dir, harder, confirmed());
  const open = /Player comparison • not tested against version 3 of the bar, because the opponent is now Monument Valley\. BT-002 was judged by version 1, against Quiet Pond: pass \(3 of 5 /;
  assert.match(cli(dir, "status").stdout, open);
  assert.match(page(dir, "HANDOFF.md"), open);
  assert.match(page(dir, "PROGRESS.md"), open);
  prepareStore(dir, { store: "itch" });
  assert.match(page(dir, "release/itch.md"), open);
  assert.match(cli(dir, "status").stdout, /Remembered moment • pass \(5 of 5/, "the moment did not change");
  assert.throws(() => advanceStage(dir), /Player comparison/);
  assert.match(renderBar(describeBar(dir)), /Entering Stage 8 waits for:\n- Player comparison: not tested against version 3/);
  assert.deepEqual(startTests(dir).started.map((s) => s.part), ["comparison"]);

  // Fewer players, but a higher share of them: 5 of 8 is no pass for 4 of 5.
  const share = readyForProduction(t);
  writeBar(share, { comparison: "8 players, 10 minutes, pass 5, stop 2", reason: "More players" }, confirmed());
  startTests(share, "comparison");
  answerAll(share, 5);
  writeBar(share, { comparison: "5 players, 10 minutes, pass 4, stop 1", reason: "Fewer players" }, confirmed());
  assert.match(cli(share, "status").stdout, /Player comparison • not tested against version 3 of the bar, because its numbers are stricter\./);

  const words = readyForProduction(t);
  writeBar(words, { comparison: "5 players, 10 minutes, pass 4, stop 1", reason: "Stricter" }, confirmed());
  writeBar(words, { words: "koi, waves, lift, wall", reason: "Players say wall" }, confirmed());
  assert.match(cli(words, "status").stdout, /Remembered moment • not tested against version 3 of the bar, because the moment or its words changed\. BT-001 was judged by version 1, for "Two waves meet and lift the sleeping koi over the barrier": pass/);
});

test("an inconclusive test that could no longer pass counts as a miss before the same game is tested again", (t) => {
  let dir = readyForProduction(t);
  const answer = (count, ours) => {
    const test = readBar(dir).tests.findLast((x) => x.part === "comparison");
    test.players.slice(0, count).forEach((p, i) => recordPlayer(dir, p.id, { keeps: i < ours ? "ours" : "theirs", why: `Reason ${i}`, knew: "no", knows_maker: "no", minutes: "10" }));
    return recordResult(dir, "comparison", confirmed());
  };
  startTests(dir, "comparison");
  assert.equal(answer(4, 0).result.verdict, "inconclusive");
  assert.throws(() => startTests(dir, "comparison"), /Nothing was started\. BT-002 could no longer pass \(0 of 4\), and the game has not changed as far as Ludic can tell since/);
  assert.match(barModule.askAboutTests(dir, "comparison", "Other players"), /BT-002 could no longer pass \(0 of 4\)\./);
  startTests(dir, "comparison", { reason: "Other players", ...confirmed() });
  assert.match(cli(dir, "status").stdout, /earlier: inconclusive, 0 of 4 \(BT-002\)/);
  // Two of four could still reach three of five, so that test is free to repeat.
  dir = readyForProduction(t);
  startTests(dir, "comparison");
  answer(4, 2);
  assert.equal(startTests(dir, "comparison").started.length, 1);
});

test("a loose note is no change of the game, and the files that changed are named", (t) => {
  const dir = readyForProduction(t, { git: true });
  const git = (...args) => spawnSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], { cwd: dir });
  fs.writeFileSync(path.join(dir, "game.js"), 'load("credits.txt")');
  fs.writeFileSync(path.join(dir, "credits.txt"), "Made by us");
  git("add", "-A");
  git("commit", "-qm", "game");
  startTests(dir, "comparison");
  answerAll(dir, 0);
  fs.writeFileSync(path.join(dir, "notes.txt"), "call someone");
  assert.throws(() => startTests(dir, "comparison"), /BT-002 said stop, and the game has not changed since/);
  fs.writeFileSync(path.join(dir, "credits.txt"), "Made by us and friends");
  const [again] = startTests(dir, "comparison").started;
  assert.deepEqual(again.changed_since, { test: "BT-002", files: ["credits.txt"] });
  assert.match(askAboutResult(dir, "comparison"), /The game changed after BT-002: credits\.txt\./);
  answerAll(dir, 0);
  fs.writeFileSync(path.join(dir, "game.js"), 'load("credits.txt") // faster');
  assert.match(cli(dir, "bar-test", "comparison").stdout, /The game changed after BT-003: credits\.txt, game\.js\./);
});

test("a reminder that came too soon to count as a return still marks the player as reminded", () => {
  const start = Date.parse("2026-01-10T23:30:00Z");
  const sessions = [visit("p", start, 1, null, null), visit("p", start + HOUR, 2, 1, "reminded"), visit("p", start + 20 * HOUR, 3, 1, "own")];
  assert.deepEqual(outcome({ ...one, days: 3 }, sessions, start), ["reminded", "stop", 1]);
});
