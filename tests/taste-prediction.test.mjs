import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hitsNeeded } from "../src/odds.mjs";
import { loadTaste } from "../src/taste-file.mjs";
import { addPair, describeOpenTest, dropPair, giveUpTest, lockGuess, pickByPerson, pickQuestion, startTest, tasteDecision, testHistory } from "../src/taste-test.mjs";
import { addEntry, describeTaste, editEntry, linkPlayer, readVotes } from "../src/taste.mjs";

const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "bin", "ludic.mjs");
const PERSON = { name: "Sam", at: "2026-12-01T10:00:00.000Z", via: "terminal" };
const SAID = { kind: "disliked", about: "feel", traits: [{ trait: "floaty jumps", stance: "less" }], words: "I hate it when I hang in the air." };
const START = "2026-12-01T00:00:00.000Z";
const daysLater = (n) => new Date(Date.parse(START) + n * 86_400_000).toISOString();

function setUp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-predict-"));
  process.env.LUDIC_TASTE = path.join(dir, "taste.json");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

let used = 0;
const newPair = (about = "feel", more = {}) => {
  used += 1;
  return addPair({ a: { text: `Jump number ${used} with a short rise` }, b: { text: `Jump number ${used} with a long rise` }, about, now: START, ...more }).pair;
};

/** Plays a whole test. `hits` of its guesses are right, and `blindHits` of those without the taste file. */
function playTest({ pairs = 12, hits, blindHits, about = () => "feel", at = START, agent = "Agent One" }) {
  startTest({ pairs, agent, compare: blindHits !== undefined, now: at });
  const ids = Array.from({ length: pairs }, (_, i) => newPair(about(i)).id);
  ids.forEach((id, i) => {
    lockGuess(id, { choice: i < hits ? 1 : 2, now: at });
    if (blindHits !== undefined) lockGuess(id, { choice: i < blindHits ? 1 : 2, run: "without", now: at });
  });
  for (const id of ids) pickByPerson(id, 1, PERSON, { now: at });
  return testHistory(loadTaste()).at(-1);
}

test("the number of pairs and the bar are fixed first, and too few pairs are refused", (t) => {
  setUp(t);
  for (const pairs of [1, 3, 4]) assert.throws(() => startTest({ pairs, agent: "Agent One" }), /too few[\s\S]*at least 5/);
  assert.throws(() => startTest({ pairs: 12 }), /which agent/);
  assert.equal(fs.existsSync(process.env.LUDIC_TASTE), false);
  const started = startTest({ pairs: 5, agent: "Agent One", now: START });
  assert.equal(started.hits_needed, hitsNeeded(5));
  assert.throws(() => startTest({ pairs: 20, agent: "Agent One" }), /still open/);
  for (let i = 0; i < 5; i += 1) newPair();
  assert.throws(() => newPair(), /fixed at 5 pairs/);
});

test("a guess is locked before the pick, and cannot be changed or added after it", (t) => {
  setUp(t);
  startTest({ pairs: 5, agent: "Agent One", now: START });
  const { id } = newPair();
  for (let i = 0; i < 4; i += 1) newPair();
  assert.throws(() => pickByPerson(id, 1, PERSON), /must be locked before the person picks/);
  lockGuess(id, { choice: 2 });
  assert.throws(() => lockGuess(id, { choice: 1 }), /locked and cannot change/);
  assert.doesNotMatch(pickQuestion(loadTaste(), id, 1), /guess/i, "the person must not learn the guess");
  assert.throws(() => pickByPerson(id, 1), /Only a person/);
  assert.equal(spawnSync(process.execPath, [CLI, "taste-pick", id, "--choice", "1"], { stdio: ["ignore", "pipe", "pipe"] }).status, 1);
  assert.equal(loadTaste().tests[0].pairs[0].pick, null);
  pickByPerson(id, 1, PERSON);
  assert.throws(() => pickByPerson(id, 2, PERSON), /already saved/);
  assert.throws(() => lockGuess(id, { choice: 1 }), /already picked/);
});

test("a pair that somebody has chosen between before proves nothing", (t) => {
  setUp(t);
  addEntry({ ...SAID, kind: "overruled", offered: "Long slow fall", chosen: "Short fast fall" }, PERSON);
  startTest({ pairs: 12, agent: "Agent One", now: START });
  assert.throws(() => addPair({ a: { text: "short, fast fall" }, b: { text: "long slow fall" }, about: "feel" }), /already says how the person chose/);
  addPair({ a: { text: "Red cave" }, b: { text: "Blue cave" }, about: "look" });
  assert.throws(() => addPair({ a: { text: "blue cave" }, b: { text: "red cave" }, about: "look" }), /used before/);
  assert.throws(() => addPair({ a: { text: "x", values: { g: 1, j: 2 } }, b: { text: "y", values: { j: 2, g: 1 } }, about: "feel" }), /same values/);
});

test("the open test shows no picks, no guesses and nothing from the taste file", (t) => {
  setUp(t);
  addEntry(SAID, PERSON);
  startTest({ pairs: 5, agent: "Agent One", compare: true, now: START });
  const { id } = newPair();
  for (let i = 0; i < 4; i += 1) newPair();
  lockGuess(id, { choice: 2 });
  assert.throws(() => pickByPerson(id, 1, PERSON), /without the taste file/, "both runs guess before the pick");
  lockGuess(id, { choice: 1, run: "without" });
  pickByPerson(id, 1, PERSON);
  const shown = JSON.parse(spawnSync(process.execPath, [CLI, "taste-test"], { encoding: "utf8" }).stdout);
  assert.deepEqual(shown.open.pairs[0].guesses_locked, ["with", "without"]);
  assert.equal(shown.open.pairs[0].picked, true);
  assert.ok(!JSON.stringify(shown).includes("hang in the air") && !JSON.stringify(shown).includes('"choice"') && !("with_taste_file" in shown.history[0]));
  assert.ok(describeOpenTest(loadTaste()).entries_in_taste_file === 1);
});

test("only a passed, recent and finished test lets the agent decide, and only about its topics", (t) => {
  setUp(t);
  const decide = (now = START) => tasteDecision(loadTaste(), now);
  assert.match(decide().line, /ASK.*No agent has taken/);

  startTest({ pairs: 12, agent: "Agent One", now: START });
  assert.match(decide().line, /ASK.*not finished: 0 of 12/);
  giveUpTest({ now: START });
  assert.match(decide().line, /ASK.*given up/);

  assert.equal(playTest({ hits: 9 }).result, "failed");
  assert.match(decide().line, /ASK.*failed: 9 of 12 right, \d+ needed/);

  const passed = playTest({ hits: 12, about: (i) => (i < 8 ? "feel" : i < 11 ? "look" : "sound") });
  assert.equal(passed.result, "passed");
  assert.deepEqual(decide().topics, ["feel", "look"], "one pair about sound says nothing about sound");
  assert.match(describeTaste({ now: START }).text, /Agent One MAY DECIDE small ones about feel, look/);

  assert.equal(decide(daysLater(90)).may_decide, true);
  assert.match(decide(daysLater(91)).line, /ASK.*older than 90 days/);
});

test("a result is old as soon as an entry it was based on changes, but not because of new ones", (t) => {
  setUp(t);
  const { entry } = addEntry(SAID, PERSON, { now: "2026-11-01T00:00:00.000Z" });
  playTest({ hits: 12 });
  addEntry({ ...SAID, traits: [{ trait: "screen shake", stance: "less" }] }, PERSON, { now: daysLater(1) });
  assert.equal(tasteDecision(loadTaste(), daysLater(2)).may_decide, true);
  editEntry(entry.id, { strength: "slight" }, PERSON, { now: daysLater(3) });
  assert.match(tasteDecision(loadTaste(), daysLater(4)).line, new RegExp(`ASK.*old, because ${entry.id} was edited`));
});

test("repeating a failed test raises the bar", (t) => {
  setUp(t);
  const first = playTest({ pairs: 5, hits: 4 });
  assert.equal(first.hits_needed, 5);
  assert.throws(() => startTest({ pairs: 5, agent: "Agent One", now: START }), /After 1 test that did not pass, use at least 6/);
  for (let i = 0; i < 2; i += 1) playTest({ pairs: 12, hits: 0 });
  assert.ok(startTest({ pairs: 12, agent: "Agent One", now: START }).hits_needed > hitsNeeded(12));
  giveUpTest({ now: START });
  assert.equal(startTest({ pairs: 12, agent: "Agent One", now: daysLater(100) }).hits_needed, hitsNeeded(12));
});

test("the run without the taste file is kept apart, and can only take permission away", (t) => {
  setUp(t);
  const res = playTest({ hits: 11, blindHits: 6 });
  assert.deepEqual([res.with_taste_file.hits, res.without_taste_file.hits], [11, 6]);
  assert.equal(res.result, "passed");
  const other = playTest({ hits: 6, blindHits: 12, at: daysLater(1) });
  assert.match(other.result, /^failed/);
  assert.equal(tasteDecision(loadTaste(), daysLater(1)).may_decide, false);
  assert.equal(testHistory(loadTaste()).length, 2, "every result is kept");
  startTest({ pairs: 20, agent: "Agent One", now: daysLater(2) });
  assert.throws(() => lockGuess(newPair().id, { choice: 1, run: "without" }), /without --compare/);
});

test("a blind vote is the pick only when it is the person's, about these values, and later than the guess", (t) => {
  const dir = setUp(t);
  linkPlayer("P-7K3QX9", PERSON);
  startTest({ pairs: 5, agent: "Agent One", now: START });
  const A = { gravity: 900 };
  const B = { gravity: 1400 };
  const { pair } = addPair({ a: { text: "Long fall", variant: "A", values: A }, b: { text: "Short fall", variant: "B", values: B }, about: "feel", project: "Rope Cave", now: START });
  let votes = 0;
  const vote = (at, { tester = "P-7K3QX9", b = B } = {}) => {
    votes += 1;
    const file = path.join(dir, `v${votes}.json`);
    const session = { session_id: `S${votes}`, tester, tester_confirmed_at: at, started_at: at, tuning: [{ t_ms: 0, variant: "A", values: A }, { t_ms: 1, variant: "B", values: b }], events: [{ type: "blind_ab_vote", t_ms: 10, chosen_variant: "B", slot1_variant: "B", slot2_variant: "A" }] };
    fs.writeFileSync(file, JSON.stringify({ schema_version: "1.2.0", source: "human", game: "Rope Cave", sessions: [session] }));
    return readVotes([file], { project: "Rope Cave" }).picks;
  };
  for (let i = 0; i < 4; i += 1) newPair();
  lockGuess(pair.id, { choice: 1, now: "2026-12-02T10:00:00.000Z" });
  assert.deepEqual(vote("2026-12-02T11:00:00.000Z", { tester: "P-222222" }), []);
  assert.match(vote("2026-12-02T11:00:00.000Z", { b: { gravity: 2000 } })[0].reason, /other values/);
  assert.equal(loadTaste().tests[0].pairs[0].pick, null);
  assert.equal(vote("2026-12-02T12:00:00.000Z")[0].used, true);
  const saved = loadTaste().tests[0].pairs[0];
  assert.equal(saved.options[saved.pick.choice - 1].variant, "B");
  assert.equal(saved.pick.via, "blind vote");
});

test("a vote that reached the taste file before the guess spoils the pair, and only such a pair can be replaced", (t) => {
  const dir = setUp(t);
  linkPlayer("P-7K3QX9", PERSON);
  for (const values of [[{ gravity: 900 }, { gravity: 1400 }], [null, null]]) {
    startTest({ pairs: 6, agent: "Agent One", compare: true, now: START });
    const project = `Game ${Boolean(values[0])}`;
    const { pair } = addPair({ a: { text: `${project} long fall`, variant: "A", values: values[0] }, b: { text: `${project} short fall`, variant: "B", values: values[1] }, about: "feel", project, now: START });
    const other = newPair();
    for (let i = 0; i < 4; i += 1) newPair();
    assert.throws(() => dropPair(pair.id), /stays in the test/);
    const tuning = values[0] ? [{ t_ms: 0, variant: "A", values: values[0] }, { t_ms: 1, variant: "B", values: values[1] }] : [];
    const at = "2026-12-02T09:00:00.000Z";
    const file = path.join(dir, "vote.json");
    fs.writeFileSync(file, JSON.stringify({ schema_version: "1.2.0", source: "human", game: project, sessions: [{ session_id: project, tester: "P-7K3QX9", tester_confirmed_at: at, started_at: at, tuning, events: [{ type: "blind_ab_vote", t_ms: 10, chosen_variant: "B", slot1_variant: "B", slot2_variant: "A" }] }] }));
    assert.match(readVotes([file], { project }).picks[0].reason, /must be locked before the person picks/);
    assert.throws(() => lockGuess(pair.id, { choice: 1 }), /by now how the person chose/);
    lockGuess(other.id, { choice: 1 });
    assert.throws(() => dropPair(other.id), /stays in the test/, "a guessed pair cannot be taken back");
    assert.equal(dropPair(pair.id).test.pairs.length, 5);
    giveUpTest({ now: START });
  }
});
