import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadTaste } from "../src/taste-file.mjs";
import { addPair, dropPair, lockGuess, pickByPerson, startTest, tasteDecision, testHistory } from "../src/taste-test.mjs";
import { addEntry, askAbout, askAboutEdit, askAboutRemoval, askAboutVotes, describeTaste, linkPlayer, proposeEntry, readVotes, removeEntry } from "../src/taste.mjs";

const PERSON = { name: "Sam", at: "2026-12-01T10:00:00.000Z", via: "terminal" };
const START = "2026-12-01T00:00:00.000Z";
const said = (about, stance, trait, more = {}) => ({ kind: stance === "less" ? "disliked" : "liked", about, traits: [{ trait, stance }], words: `About ${trait}.`, ...more });

function setUp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-repairs-"));
  process.env.LUDIC_TASTE = path.join(dir, "taste.json");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

let used = 0;
const newPair = (about = "feel") => {
  used += 1;
  return addPair({ a: { text: `Version ${used} with a short rise` }, b: { text: `Version ${used} with a long rise` }, about, now: START }).pair;
};

function voteFile(dir, name, { at, chosen = "B", A = { gravity: 900 }, B = { gravity: 1400 }, project = "Rope Cave" }) {
  const file = path.join(dir, `${name}.json`);
  const session = { session_id: name, tester: "P-7K3QX9", tester_confirmed_at: at, started_at: at, tuning: [{ t_ms: 0, variant: "A", values: A }, { t_ms: 1, variant: "B", values: B }], events: [{ type: "blind_ab_vote", t_ms: 10, chosen_variant: chosen, slot1_variant: "B", slot2_variant: "A" }] };
  fs.writeFileSync(file, JSON.stringify({ schema_version: "1.2.0", source: "human", game: project, sessions: [session] }));
  return file;
}

test("taste1: a topic where the guesses were wrong gets no permission", (t) => {
  setUp(t);
  startTest({ pairs: 20, agent: "opus", now: START });
  const pairs = Array.from({ length: 20 }, (_, i) => newPair(i < 15 ? "feel" : "sound"));
  pairs.forEach((p, i) => lockGuess(p.id, { choice: i < 15 ? 1 : 2, now: START }));
  pairs.forEach((p) => pickByPerson(p.id, 1, PERSON, { now: START }));
  const decision = tasteDecision(loadTaste(), START);
  assert.deepEqual(decision.topics, ["feel"]);
  assert.match(decision.line, /MAY DECIDE small ones about feel,[\s\S]*Ask about sound: 0 of 5 right there/);
});

test("taste2: an old strong dislike is never cut from what agents read", (t) => {
  setUp(t);
  addEntry(said("feel", "less", "screen shake", { strength: "strong" }), PERSON, { now: "2026-03-01T00:00:00.000Z" });
  for (let i = 0; i < 40; i += 1) addEntry(said("look", "more", `colour number${i}`, { words: `A longer reason about colour number ${i} that fills the line a bit more.` }), PERSON, { now: "2026-12-16T00:00:00.000Z" });
  const shown = describeTaste({ now: "2026-12-17T00:00:00.000Z" });
  assert.ok(shown.left_out > 0);
  assert.match(shown.text, /LESS screen shake/);
});

test("taste3: the edit question lists the entries that the edit replaces or limits", (t) => {
  setUp(t);
  const silence = addEntry(said("sound", "more", "silence exploring"), PERSON).entry;
  const drums = addEntry(said("sound", "more", "drums fights"), PERSON).entry;
  const less = { traits: [{ trait: "silence exploring", stance: "less" }] };
  assert.match(askAboutEdit(drums.id, less, { holds: "new" }), new RegExp(`It replaces:\\n  ${silence.id}`));
  assert.match(askAboutEdit(drums.id, { ...less, when: "in caves" }, { holds: "each", oldWhen: "outside" }), new RegExp(`count only for "outside":\\n  ${silence.id}`));
});

test("taste3: a question says when the answer ends the agent's permission", (t) => {
  setUp(t);
  const { entry } = addEntry(said("feel", "less", "floaty jumps"), PERSON, { now: "2026-11-01T00:00:00.000Z" });
  startTest({ pairs: 5, agent: "opus", now: START });
  const pairs = Array.from({ length: 5 }, () => newPair());
  pairs.forEach((p) => lockGuess(p.id, { choice: 1, now: START }));
  pairs.forEach((p) => pickByPerson(p.id, 1, PERSON, { now: START }));
  assert.equal(tasteDecision(loadTaste()).may_decide, true);
  assert.match(askAboutRemoval(entry.id), /Agents then ask you again about small taste questions/);
  assert.match(askAboutEdit(entry.id, { strength: "slight" }), /Agents then ask you again/);
  assert.doesNotMatch(askAbout(said("look", "more", "dark caves")), /ask you again/);
});

test("taste4: a newer vote lists what it replaces, and an older vote never replaces a newer entry", (t) => {
  const dir = setUp(t);
  linkPlayer("P-7K3QX9", PERSON);
  const december = voteFile(dir, "dec", { at: "2026-12-16T10:00:00.000Z", chosen: "A" });
  const october = voteFile(dir, "oct", { at: "2026-10-01T10:00:00.000Z", chosen: "B" });
  readVotes([december], { project: "Rope Cave" });
  const [newer] = loadTaste().entries;
  assert.equal(askAboutVotes([october], { project: "Rope Cave", holds: "new" }), null, "nothing would be replaced");
  const res = readVotes([october], { project: "Rope Cave", holds: "new", confirmation: PERSON });
  assert.equal(res.saved.length, 0);
  assert.match(res.contradictions[0], new RegExp(`older than ${newer.id}`));
  assert.equal(loadTaste().entries.find((e) => e.id === newer.id).status, "active");

  // The other way round: the newer vote replaces the older one, and the question names both.
  setUp(t);
  linkPlayer("P-7K3QX9", PERSON);
  readVotes([october], { project: "Rope Cave" });
  const [older] = loadTaste().entries;
  const plan = askAboutVotes([december], { project: "Rope Cave", holds: "new" });
  assert.match(plan.question, new RegExp(`Preferred variant A over variant B[\\s\\S]*It replaces:\\n    ${older.id}`));
  assert.deepEqual(plan.over, [older.id]);
  readVotes([december], { project: "Rope Cave", holds: "new", over: plan.over, confirmation: PERSON });
  assert.equal(loadTaste().entries.find((e) => e.id === older.id).status, "replaced");
});

test("taste5: only a confirmed entry takes a pair out, and the pair stays on record", (t) => {
  setUp(t);
  startTest({ pairs: 12, agent: "opus", now: START });
  const pair = addPair({ a: { text: "Heavy landing" }, b: { text: "Light landing" }, about: "feel" }).pair;
  const story = { kind: "overruled", about: "feel", words: "made up", traits: [{ trait: "weight", stance: "more" }], offered: "Heavy landing", chosen: "Light landing" };
  const { entry } = proposeEntry(story);
  assert.throws(() => dropPair(pair.id), /stays in the test/);
  const confirmed = addEntry({ ...story, words: "I said this." }, PERSON).entry;
  dropPair(pair.id);
  removeEntry(confirmed.id, PERSON);
  const [test] = loadTaste().tests;
  assert.equal(test.pairs.length, 0);
  assert.deepEqual([test.dropped[0].id, test.dropped[0].entry], [pair.id, confirmed.id]);
  assert.match(test.dropped[0].reason, /answered/);
  assert.equal(testHistory(loadTaste())[0].taken_out, 1);
  assert.throws(() => lockGuess(pair.id, { choice: 1 }), /was taken out/);
  assert.ok(entry.id);
});

test("taste6: no pick before all pairs exist, and no permission when the run without the file did as well", (t) => {
  setUp(t);
  startTest({ pairs: 5, agent: "opus", compare: true, now: START });
  const first = newPair();
  lockGuess(first.id, { choice: 1 });
  lockGuess(first.id, { choice: 1, run: "without" });
  assert.throws(() => pickByPerson(first.id, 1, PERSON), /Add all 5 pairs/);
  const pairs = [first, ...Array.from({ length: 4 }, () => newPair())];
  for (const p of pairs.slice(1)) {
    lockGuess(p.id, { choice: 1 });
    lockGuess(p.id, { choice: 1, run: "without" });
  }
  pairs.forEach((p) => pickByPerson(p.id, 1, PERSON, { now: START }));
  const decision = tasteDecision(loadTaste(), START);
  assert.equal(decision.may_decide, false);
  assert.match(decision.line, /ASK[\s\S]*5 of 5 right[\s\S]*without the taste file had 5 right/);
  assert.match(testHistory(loadTaste())[0].result, /failed: the agent without the taste file did as well/);
});

test("taste7: a vote cast before the guess takes the pair out, and a later pick is refused", (t) => {
  const dir = setUp(t);
  linkPlayer("P-7K3QX9", PERSON);
  startTest({ pairs: 5, agent: "opus", now: START });
  const { pair } = addPair({ a: { text: "Long fall", variant: "A", values: { gravity: 900 } }, b: { text: "Short fall", variant: "B", values: { gravity: 1400 } }, about: "feel", project: "Rope Cave", now: START });
  for (let i = 0; i < 4; i += 1) newPair();
  lockGuess(pair.id, { choice: 1, now: "2026-12-02T10:00:00.000Z" });
  const [pick] = readVotes([voteFile(dir, "early", { at: "2026-12-02T09:30:00.000Z" })], { project: "Rope Cave" }).picks;
  assert.match(pick.reason, /before the guess was locked/);
  const [test] = loadTaste().tests;
  assert.equal(test.pairs.length, 4);
  assert.match(test.dropped[0].reason, /before the guess/);
  assert.throws(() => pickByPerson(pair.id, 2, PERSON), /taken out/);
  newPair();
});

test("taste6: a vote cast before the test had all its pairs takes its pair out", (t) => {
  const dir = setUp(t);
  linkPlayer("P-7K3QX9", PERSON);
  startTest({ pairs: 5, agent: "opus", now: START });
  const { pair } = addPair({ a: { text: "Long fall", variant: "A", values: { gravity: 900 } }, b: { text: "Short fall", variant: "B", values: { gravity: 1400 } }, about: "feel", project: "Rope Cave", now: START });
  lockGuess(pair.id, { choice: 1, now: START });
  const [pick] = readVotes([voteFile(dir, "soon", { at: "2026-12-02T09:00:00.000Z" })], { project: "Rope Cave" }).picks;
  assert.match(pick.reason, /before the test had all its pairs/);
  assert.equal(loadTaste().tests[0].dropped[0].id, pair.id);
  for (let i = 0; i < 5; i += 1) newPair();
  assert.equal(loadTaste().tests[0].complete_at, START);
});

test("taste11: an entry with the same words is shown whatever its topic", (t) => {
  setUp(t);
  const shake = addEntry(said("feel", "less", "screen shake", { strength: "slight" }), PERSON, { now: "2026-01-01T00:00:00.000Z" }).entry;
  assert.match(askAbout(said("look", "more", "camera shake")), new RegExp(shake.id));
  for (let i = 0; i < 5; i += 1) addEntry(said("feel", "more", `bounce number${i}`), PERSON);
  assert.match(askAbout(said("feel", "more", "camera shake")), new RegExp(shake.id));
  assert.match(proposeEntry(said("look", "more", "camera shake")).related.join("\n"), new RegExp(shake.id));
});

test("taste13: a guess with the taste file counts only for the agent that takes the test", (t) => {
  setUp(t);
  startTest({ pairs: 12, agent: "opus  4", now: START });
  const [one, two] = [newPair(), newPair()];
  assert.throws(() => lockGuess(one.id, { choice: 1, agent: "some-other-model" }), /for opus 4/);
  lockGuess(one.id, { choice: 1, agent: "Opus 4" });
  lockGuess(two.id, { choice: 1 });
  assert.deepEqual(loadTaste().tests[0].pairs.map((p) => p.guesses.with.agent), ["opus 4", "opus 4"]);
});

// ---------------------------------------------------------------- Second review

/** A play file with one session per vote. Each vote is [time, variant a, variant b, chosen, values of a, values of b]. */
function votesFile(dir, name, votes) {
  const file = path.join(dir, `${name}.json`);
  const sessions = votes.map(([at, a, b, chosen, A, B], i) => ({
    session_id: `${name}-${i}`, tester: "P-7K3QX9", tester_confirmed_at: at, started_at: at,
    tuning: [{ t_ms: 0, variant: a, values: A }, { t_ms: 1, variant: b, values: B }],
    events: [{ type: "blind_ab_vote", t_ms: 10, chosen_variant: chosen, slot1_variant: a, slot2_variant: b }],
  }));
  fs.writeFileSync(file, JSON.stringify({ schema_version: "1.2.0", source: "human", game: "Rope Cave", sessions }));
  return file;
}
const fallPair = (n, now) => addPair({ a: { text: `Fall ${n} long`, variant: `A${n}`, values: { gravity: 900 + n } }, b: { text: `Fall ${n} short`, variant: `B${n}`, values: { gravity: 1400 + n } }, about: "feel", project: "Rope Cave", now }).pair;
const voteOn = (n, at) => [at, `A${n}`, `B${n}`, `B${n}`, { gravity: 900 + n }, { gravity: 1400 + n }];

test("votes cast after the test was first full still count when another pair is replaced", (t) => {
  const dir = setUp(t);
  linkPlayer("P-7K3QX9", PERSON);
  startTest({ pairs: 5, agent: "opus", now: START });
  for (let n = 1; n <= 4; n += 1) fallPair(n, START);
  const early = votesFile(dir, "early", [voteOn(1, "2026-12-02T09:00:00.000Z")]);
  fallPair(5, "2026-12-03T00:00:00.000Z");
  for (const p of loadTaste().tests[0].pairs) lockGuess(p.id, { choice: 1, now: "2026-12-03T01:00:00.000Z" });
  const later = votesFile(dir, "later", [2, 3, 4, 5].map((n) => voteOn(n, "2026-12-04T10:00:00.000Z")));
  readVotes([early, later], { project: "Rope Cave" });
  const added = fallPair(6, "2026-12-05T00:00:00.000Z");
  lockGuess(added.id, { choice: 1, now: "2026-12-05T01:00:00.000Z" });
  const picks = readVotes([early, later], { project: "Rope Cave" }).picks;
  assert.deepEqual(picks.map((p) => p.used), [true, true, true, true]);
  const [test] = loadTaste().tests;
  assert.equal(test.complete_at, "2026-12-03T00:00:00.000Z");
  assert.equal(test.dropped.length, 1);

  // A test from before complete_at was saved: the time it first had all its pairs is worked out.
  setUp(t);
  linkPlayer("P-7K3QX9", PERSON);
  startTest({ pairs: 5, agent: "opus", now: START });
  for (let n = 1; n <= 5; n += 1) lockGuess(fallPair(n, START).id, { choice: 1, now: START });
  const file = process.env.LUDIC_TASTE;
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  delete data.tests[0].complete_at;
  fs.writeFileSync(file, JSON.stringify(data));
  const all = readVotes([votesFile(dir, "old", [1, 2, 3, 4, 5].map((n) => voteOn(n, "2026-12-04T10:00:00.000Z")))], { project: "Rope Cave" }).picks;
  assert.deepEqual(all.map((p) => p.used), [true, true, true, true, true]);

  // The same with an early vote and a replacement pair: the first completion is kept.
  setUp(t);
  linkPlayer("P-7K3QX9", PERSON);
  startTest({ pairs: 5, agent: "opus", now: START });
  for (let n = 1; n <= 5; n += 1) lockGuess(fallPair(n, START).id, { choice: 1, now: START });
  const older = JSON.parse(fs.readFileSync(process.env.LUDIC_TASTE, "utf8"));
  delete older.tests[0].complete_at;
  fs.writeFileSync(process.env.LUDIC_TASTE, JSON.stringify(older));
  const one = votesFile(dir, "one", [voteOn(1, "2026-11-30T10:00:00.000Z")]);
  const rest = votesFile(dir, "rest", [2, 3, 4, 5].map((n) => voteOn(n, "2026-12-04T10:00:00.000Z")));
  readVotes([one], { project: "Rope Cave" });
  lockGuess(fallPair(7, "2026-12-05T00:00:00.000Z").id, { choice: 1, now: "2026-12-05T01:00:00.000Z" });
  assert.deepEqual(readVotes([one, rest], { project: "Rope Cave" }).picks.map((p) => p.used), [true, true, true, true]);
  assert.equal(loadTaste().tests[0].complete_at, START);
});

test("only the newest vote about the same two versions becomes an entry, so --holds new cannot crash", (t) => {
  const dir = setUp(t);
  linkPlayer("P-7K3QX9", PERSON);
  const [A, B] = [{ gravity: 900 }, { gravity: 1400 }];
  const first = votesFile(dir, "dec10", [["2026-12-10T10:00:00.000Z", "A", "B", "A", A, B]]);
  readVotes([first], { project: "Rope Cave" });
  const second = votesFile(dir, "dec12", [["2026-12-12T10:00:00.000Z", "A", "B", "B", A, B]]);
  assert.equal(readVotes([first, second], { project: "Rope Cave" }).contradictions.length, 1);
  const third = votesFile(dir, "dec14", [["2026-12-14T10:00:00.000Z", "A", "B", "A", A, B]]);
  assert.equal(askAboutVotes([first, second, third], { project: "Rope Cave", holds: "new" }), null);
  const res = readVotes([first, second, third], { project: "Rope Cave" });
  assert.equal(res.saved.length, 1);
  assert.match(res.saved[0], /2026-12-14\] Preferred variant A over variant B/);
  assert.match(res.contradictions[0], /^Not saved: .*2026-12-12.* A newer vote about the same two versions \(2026-12-14\) counts instead\./);

  // Two votes in one new file that contradict each other, and nothing earlier.
  setUp(t);
  linkPlayer("P-7K3QX9", PERSON);
  const both = votesFile(dir, "both", [["2026-12-10T10:00:00.000Z", "A", "B", "A", A, B], ["2026-12-11T10:00:00.000Z", "C", "D", "D", A, B]]);
  assert.equal(askAboutVotes([both], { project: "Rope Cave", holds: "new" }), null);
  assert.equal(readVotes([both], { project: "Rope Cave" }).saved.length, 1);
  assert.equal(loadTaste().entries.length, 1);
});

test("a pair that only a waiting entry answers: ask the person to confirm it, then drop the pair", (t) => {
  setUp(t);
  startTest({ pairs: 12, agent: "opus", now: START });
  const pair = addPair({ a: { text: "Heavy landing" }, b: { text: "Light landing" }, about: "feel" }).pair;
  const { entry } = proposeEntry({ kind: "overruled", about: "feel", words: "The light one", traits: [{ trait: "weight", stance: "more" }], offered: "Heavy landing", chosen: "Light landing" });
  const confirmFirst = new RegExp(`${entry.id} waits for the person\\. Ask them to run "ludic taste-confirm ${entry.id}" in their own terminal, then take the pair out with "ludic taste-pair --drop ${pair.id}"`);
  assert.throws(() => lockGuess(pair.id, { choice: 1 }), confirmFirst);
  assert.throws(() => dropPair(pair.id), confirmFirst);
});

test("a vote can hold in its own case with --when and --old-when, one vote at a time", (t) => {
  const dir = setUp(t);
  linkPlayer("P-7K3QX9", PERSON);
  const [A, B] = [{ gravity: 900 }, { gravity: 1400 }];
  readVotes([votesFile(dir, "old", [["2026-12-10T10:00:00.000Z", "A", "B", "A", A, B]])], { project: "Rope Cave" });
  const [old] = loadTaste().entries;
  const newer = votesFile(dir, "new", [["2026-12-12T10:00:00.000Z", "A", "B", "B", A, B]]);
  const answer = { project: "Rope Cave", holds: "each", when: "boss fights", oldWhen: "exploring" };
  const plan = askAboutVotes([newer], answer);
  assert.match(plan.question, new RegExp(`Only when: boss fights[\\s\\S]*count only for "exploring":\\n    ${old.id}`));
  readVotes([newer], { ...answer, over: plan.over, confirmation: PERSON });
  const entries = loadTaste().entries;
  assert.deepEqual(entries.map((e) => [e.when, e.status]), [["exploring", "active"], ["boss fights", "active"]]);

  setUp(t);
  linkPlayer("P-7K3QX9", PERSON);
  const C = { jump: 1 };
  const D = { jump: 2 };
  readVotes([votesFile(dir, "two-old", [["2026-12-10T10:00:00.000Z", "A", "B", "A", A, B], ["2026-12-10T11:00:00.000Z", "C", "D", "C", C, D]])], { project: "Rope Cave" });
  const two = votesFile(dir, "two-new", [["2026-12-12T10:00:00.000Z", "A", "B", "B", A, B], ["2026-12-12T11:00:00.000Z", "C", "D", "D", C, D]]);
  assert.throws(() => askAboutVotes([two], answer), /one vote at a time/);
});

test("taste-votes knows --when and --old-when", (t) => {
  const dir = setUp(t);
  const run = spawnSync(process.execPath, [path.resolve("bin", "ludic.mjs"), "taste-votes", "--holds", "each", "--when", "boss fights", "--old-when", "exploring", "--dir", dir], { encoding: "utf8" });
  assert.doesNotMatch(run.stderr, /no option/);
});
