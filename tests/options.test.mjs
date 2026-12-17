import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { addVersion, chooseVersion, describeOptions, loadOptions, lookAtVersion, recommendVersion, rejectVersion, startOptions } from "../src/options.mjs";
import { addPlaytest, initProject } from "../src/state.mjs";
import { loadTaste } from "../src/taste-file.mjs";
import { addEntry, editEntry, removeEntry } from "../src/taste.mjs";
import { initTuningConfig } from "../src/tuning.mjs";

const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "bin", "ludic.mjs");
const PERSON = { name: "Sam", at: "2026-12-01T10:00:00.000Z", via: "terminal" };
const WORDS = "I hate it when I hang in the air.";

function setUp(t, about = "look", atLeast = 3) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-options-"));
  process.env.LUDIC_TASTE = path.join(dir, "taste.json");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const game = path.join(dir, "game");
  initProject(game, { name: "Rope Cave" });
  const write = (name, text) => {
    fs.mkdirSync(path.dirname(path.join(game, name)), { recursive: true });
    fs.writeFileSync(path.join(game, name), text);
    return name;
  };
  const { entry } = addEntry({ kind: "disliked", about: "feel", traits: [{ trait: "floaty jumps", stance: "less" }], words: WORDS }, PERSON);
  const { id } = startOptions(game, { question: "How should the cave look?", about, atLeast });
  const add = (name, text = name) => addVersion(game, id, { name, idea: `Tries ${name}`, files: [write(`art/${name}.txt`, text)] }).version;
  const look = (v, text = `seen ${v.id}`) => lookAtVersion(game, id, v.id, { saw: `${v.name} up close`, ref: write(`ludic/captures/s1/${v.id}.png`, text) });
  const reject = (v, because = entry.id) => rejectVersion(game, id, v.id, { reason: "Too long in the air", because });
  return { dir, game, id, entry, write, add, look, reject };
}

test("a recommendation needs every version looked at, and the chosen one not rejected", (t) => {
  const { game, id, add, look, reject, write } = setUp(t);
  const [one, two, three] = [add("dark"), add("warm"), add("cold")];
  const recommend = (v) => recommendVersion(game, id, v, { why: "Reads best" });
  assert.throws(() => recommend("V1"), /V1 was never looked at; V2 was never looked at/);
  assert.throws(() => reject(one), /never looked at\. Look at it before you judge it/);
  look(one);
  look(two);
  assert.throws(() => recommend("V1"), /V3 was never looked at/);
  look(three);
  reject(one);
  assert.throws(() => recommend("V1"), /V1 was rejected: Too long in the air/);
  assert.throws(() => recommend("V9"), /no version "V9"/);
  recommend("V2");
  const shown = describeOptions(game, id);
  assert.match(shown, /I recommend V2/);
  assert.ok(!shown.includes("V1") && !shown.includes("V3"), "only the best is shown");
  assert.match(shown, /the other 2 versions .*--all/);
  assert.match(describeOptions(game, id, { all: true }), /### V1: dark \(rejected\)[\s\S]*Rejected: Too long in the air/);

  write("art/warm.txt", "another picture");
  assert.match(describeOptions(game, id), /no longer holds: V2 has changed since it was looked at/);
});

test("what was seen has to exist, and to show this version", (t) => {
  const { game, id, add, look, write } = setUp(t);
  const [one, two] = [add("dark"), add("warm")];
  const lookWith = (ref, v = one) => lookAtVersion(game, id, v.id, { saw: "Looked fine", ref });
  assert.throws(() => lookWith("ludic/captures/none.png"), /is not a file/);
  assert.throws(() => lookWith("ludic/STATE.json"), /is not a file/);
  assert.throws(() => lookWith("PT-001"), /is not a file/);
  assert.throws(() => lookWith("../taste.json"), /outside the project/);
  look(one, "same picture");
  assert.throws(() => look(two, "same picture"), /already what V1 looked like/);
  addPlaytest(game, { observer: "Sam", findings: "Liked the dark one" });
  assert.equal(lookWith("PT-001", two).version.looks[0].kind, "record");
  fs.rmSync(path.join(game, "ludic/captures/s1/V1.png"));
  write("x", "x");
  assert.match(describeOptions(game, id, { all: true }), /V1: dark \(was shown by .*V1\.png, which is gone\)/);
});

test("feel is judged by playing, not by reading the values or the code", (t) => {
  const { game, id, write } = setUp(t, "feel");
  initTuningConfig(game, { genre: "action" });
  const { version } = addVersion(game, id, { name: "Heavy", idea: "Lands fast", variant: "A" });
  for (const ref of [write("src/jump.js", "jump()"), "ludic/VISION.md"]) {
    assert.throws(() => lookAtVersion(game, id, "V1", { saw: "Reads fine", ref }), /does not show the game being played/);
  }
  const capture = (gravity) => write(`ludic/captures/${gravity}.json`, JSON.stringify({ build: { tuning: { values: { ...version.values, gravity } } } }));
  assert.throws(() => lookAtVersion(game, id, "V1", { saw: "Quick", ref: capture(1) }), /was played with gravity 1, but V1 has/);
  lookAtVersion(game, id, "V1", { saw: "Quick", ref: capture(version.values.gravity) });
  write("ludic-builds/3-abc/report.json", "{}");
  assert.equal(lookAtVersion(game, id, "V1", { saw: "Quick", ref: "ludic-builds/3-abc" }).version.looks.at(-1).kind, "build");
});

test("versions with the same values or the same files are one version", (t) => {
  const { game, id, add, look, write } = setUp(t);
  assert.throws(() => addVersion(game, id, { name: "Nothing", idea: "Only a name" }), /Say what this version is made of/);
  const one = add("dark", "pixels");
  assert.throws(() => add("also dark", "pixels"), /same values and files as V1/);
  addVersion(game, id, { name: "Low", idea: "Low", set: { glow: 1, fog: 2 } });
  assert.throws(() => addVersion(game, id, { name: "Low too", idea: "Low", set: { fog: 2, glow: 1.0 } }), /same values and files as V2/);

  // Files can become equal later.
  const three = add("cold");
  for (const v of [one, { id: "V2", name: "Low" }, three]) look(v);
  write("art/cold.txt", "pixels");
  look(three, "new look");
  assert.throws(() => recommendVersion(game, id, "V2", { why: "Best" }), /there are 2 different versions, and this set needs 3/);

  initTuningConfig(game, { genre: "action" });
  assert.throws(() => addVersion(game, id, { name: "Typo", idea: "x", set: { gravty: 3 } }), /"gravty" is not in the tuning file/);
});

test("a version that equals a rejected one cannot be recommended", (t) => {
  const { game, id, add, look, reject, write } = setUp(t, "look", 2);
  const [one, two, three] = [add("dark", "pixels"), add("warm"), add("cold")];
  for (const v of [one, two, three]) look(v);
  reject(one);
  write("art/cold.txt", "pixels");
  look(three, "new look");
  assert.throws(() => recommendVersion(game, id, "V3", { why: "Best" }), /V3 is the same as V1, which was rejected/);
});

test("a rejection rests on a taste entry that counts, or on a reference that exists", (t) => {
  const { game, id, add, look, reject, entry, write } = setUp(t);
  const [one, two, three, four] = ["dark", "warm", "cold", "dim"].map((n) => add(n));
  for (const v of [one, two, three, four]) look(v);
  for (const because of ["T-ZZZZZZ", "I think so", "LUDIC-P99", "Celeste", "Genre", "art/none.png"]) {
    assert.throws(() => reject(one, because), /counts now|nothing that a reason can rest on/, because);
  }
  assert.throws(() => rejectVersion(game, id, "V1", { reason: " ", because: entry.id }), /what is wrong/);
  reject(one, entry.id);
  reject(two, "LUDIC-P08");
  fs.appendFileSync(path.join(game, "ludic/VISION.md"), "\nAs readable as Celeste.\n");
  assert.deepEqual(reject(three, "Celeste").version.rejected.because, { kind: "reference", ref: "Celeste", named_in: "ludic/VISION.md" });
  reject(four, write("ref/cave.jpg", "photo"));
});

test("none is good enough is a result, and the rejected versions stay on record", (t) => {
  const { game, id, add, look, reject } = setUp(t);
  const none = () => recommendVersion(game, id, "none", { why: "All of them hide the rope" });
  assert.throws(none, /no versions yet/);
  const versions = ["dark", "warm", "cold"].map((n) => add(n));
  versions.forEach((v) => look(v));
  versions.slice(0, 2).forEach((v) => reject(v));
  assert.throws(none, /V3 was not rejected/);
  reject(versions[2]);
  none();
  assert.match(describeOptions(game, id), /None of the 3 versions is good enough\. All of them hide the rope/);
  assert.ok(!describeOptions(game, id).includes("###"));
  const next = add("bright");
  assert.equal(next.id, "V4");
  assert.equal(loadOptions(game, id).result, null, "a new version opens the question again");
  assert.equal(loadOptions(game, id).versions.filter((v) => v.rejected).length, 3);
});

test("a rejection stops counting when the taste entry behind it is edited, replaced or removed", (t) => {
  const { game, id, add, look, reject, entry } = setUp(t, "look", 2);
  const [one, two] = [add("dark"), add("warm")];
  look(one);
  look(two);
  reject(one);
  recommendVersion(game, id, "V2", { why: "Best" });
  editEntry(entry.id, { strength: "slight" }, PERSON, { now: new Date(Date.now() + 1000).toISOString() });
  assert.match(describeOptions(game, id), /the rejection of V1 no longer holds, because T-\w+ was edited/);
  removeEntry(entry.id, PERSON, { now: new Date(Date.now() + 2000).toISOString() });
  assert.match(describeOptions(game, id), /no longer holds, because T-\w+ was removed/);
  assert.throws(() => recommendVersion(game, id, "V2", { why: "Best" }), /Look at it again/);
  look(one);
  const [version] = loadOptions(game, id).versions;
  assert.equal(version.rejected, null);
  assert.equal(version.earlier_rejections[0].reason, "Too long in the air", "the old reason is kept as history");
  recommendVersion(game, id, "V1", { why: "Best after all" });
});

test("overruling a recommendation saves what was offered, what was chosen and why, only with the person", (t) => {
  const { game, id, add, look } = setUp(t, "look", 2);
  [add("dark"), add("warm")].forEach((v) => look(v));
  const input = { words: "Warm light makes me want to stay here.", traits: [{ trait: "warm light", stance: "more" }], strength: "strong" };
  assert.throws(() => chooseVersion(game, id, "V2", input, PERSON), /no recommendation yet/);
  recommendVersion(game, id, "V1", { why: "Best contrast" });
  assert.throws(() => chooseVersion(game, id, "V2", input), /Only a person/);
  assert.throws(() => chooseVersion(game, id, "V2", {}, PERSON), /in your own words why V2 is better/);
  const before = loadTaste().entries.length;
  const contradiction = { ...input, traits: [{ trait: "floaty jumps", stance: "more" }] };
  assert.throws(() => chooseVersion(game, id, "V2", contradiction, PERSON), /contradicts what counts now/);
  assert.equal(loadTaste().entries.length, before);
  assert.equal(loadOptions(game, id).choice, null);

  chooseVersion(game, id, "V2", input, PERSON);
  const saved = loadTaste().entries.at(-1);
  assert.deepEqual([saved.kind, saved.offered, saved.chosen, saved.words, saved.from.project], ["overruled", "dark: Tries dark", "warm: Tries warm", input.words, "Rope Cave"]);
  assert.deepEqual([loadOptions(game, id).choice.overruled, loadOptions(game, id).choice.taste_entry], [true, saved.id]);
  assert.throws(() => recommendVersion(game, id, "V1", { why: "Still" }), /already chosen V2/);
});

test("agreeing with the recommendation adds nothing to the taste file", (t) => {
  const { game, id, add, look } = setUp(t, "look", 2);
  [add("dark"), add("warm")].forEach((v) => look(v));
  recommendVersion(game, id, "V1", { why: "Best contrast" });
  const before = loadTaste().entries.length;
  chooseVersion(game, id, "V1", {}, PERSON);
  assert.equal(loadTaste().entries.length, before);
  assert.equal(loadOptions(game, id).choice.overruled, false);
});

test("the person's words never reach the project folder", (t) => {
  const { game, id, add, look, reject, entry } = setUp(t, "look", 2);
  [add("dark"), add("warm")].forEach((v) => look(v));
  assert.throws(() => rejectVersion(game, id, "V1", { reason: `They said: "${WORDS}"`, because: entry.id }), /private words/);
  reject({ id: "V1" });
  assert.throws(() => recommendVersion(game, id, "V2", { why: `Because ${WORDS.toLowerCase()}` }), /private words/);
  recommendVersion(game, id, "V2", { why: "Best" });
  chooseVersion(game, id, "V1", { words: "Darkness is the whole point of a cave.", traits: [{ trait: "dark caves", stance: "more" }] }, PERSON, { holds: "new" });
  const textIn = (dir) => fs.readdirSync(dir, { withFileTypes: true }).map((e) => (e.isDirectory() ? textIn(path.join(dir, e.name)) : fs.readFileSync(path.join(dir, e.name), "utf8"))).join("\n");
  const all = textIn(game);
  assert.ok(all.includes(entry.id));
  for (const text of [WORDS, "whole point of a cave", PERSON.name]) assert.ok(!all.includes(text), text);
});

test("the commands do the same from the command line", (t) => {
  const { game, entry, write } = setUp(t);
  const run = (...args) => spawnSync(process.execPath, [CLI, ...args, "--dir", game], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  assert.match(run("options-new", "--question", "Which sky?", "--about", "look", "--at-least", "2").stdout, /OPT-002 needs at least 2/);
  for (const n of [1, 2]) {
    assert.equal(run("options-add", "OPT-002", "--name", `Sky ${n}`, "--idea", "A sky", "--path", write(`sky${n}.txt`, `sky ${n}`)).status, 0);
    assert.equal(run("options-look", "OPT-002", `V${n}`, "--saw", "Clouds", "--ref", write(`ludic/captures/sky${n}.png`, `shot ${n}`)).status, 0);
  }
  assert.equal(run("options-reject", "OPT-002", "V1", "--reason", "Too empty", "--because", entry.id).status, 0);
  assert.match(run("options-recommend", "OPT-002", "V1", "--why", "x").stderr, /V1 was rejected/);
  assert.match(run("options-recommend", "OPT-002", "V2", "--why", "Reads best").stdout, /I recommend V2/);
  assert.match(run("options").stdout, /OPT-001.*no result yet[\s\S]*OPT-002.*V2 recommended/);
  const choose = run("options-choose", "OPT-002", "V2");
  assert.equal(choose.status, 1);
  assert.match(choose.stderr, /Only a person/);
});
