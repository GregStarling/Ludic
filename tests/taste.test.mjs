import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import { installLudic, uninstallLudic } from "../src/install.mjs";
import { askPerson } from "../src/person.mjs";
import { initProject } from "../src/state.mjs";
import { runTasteCommand } from "../src/taste-cli.mjs";
import { loadTaste, updateTaste } from "../src/taste-file.mjs";
import { addEntry, confirmEntry, describeTaste, editEntry, linkPlayer, proposeEntry, readVotes, removeEntry, TasteConflict } from "../src/taste.mjs";

const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "bin", "ludic.mjs");
const PERSON = { name: "Sam", at: "2026-12-01T10:00:00.000Z", via: "terminal" };
const SAID = { kind: "disliked", about: "feel", traits: [{ trait: "floaty jumps", stance: "less" }], words: "I hate it when I hang in the air.", strength: "strong" };

/** A taste file of its own for each test, outside the project. */
function setUp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-taste-"));
  process.env.LUDIC_TASTE = path.join(dir, "taste.json");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const game = path.join(dir, "game");
  initProject(game, { name: "Rope Cave" });
  return { dir, game, file: process.env.LUDIC_TASTE };
}

const run = (args) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

test("what an agent writes down waits, and does not count before the person confirms it", (t) => {
  const { game, file } = setUp(t);
  const res = run(["taste-add", "--kind", "disliked", "--about", "feel", "--less", "floaty jumps", "--words", SAID.words, "--dir", game]);
  assert.equal(res.status, 0, res.stderr);
  const [waiting] = loadTaste().waiting;
  assert.equal(loadTaste().entries.length, 0);
  assert.equal(waiting.from.project, "Rope Cave");
  assert.ok(!describeTaste().text.includes("floaty"), "an unconfirmed note must not reach an agent as taste");
  assert.match(describeTaste().text, /1 more waits for the person/);

  const before = fs.readFileSync(file, "utf8");
  const refused = run(["taste-confirm", waiting.id]);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /Only a person can do this/);
  assert.equal(fs.readFileSync(file, "utf8"), before);
  for (const fake of [undefined, {}, { name: "Agent", at: new Date().toISOString(), via: "mcp" }]) {
    assert.throws(() => confirmEntry(waiting.id, fake), /Only a person/);
    assert.throws(() => addEntry(SAID, fake), /Only a person/);
  }

  confirmEntry(waiting.id, PERSON);
  assert.match(describeTaste().text, /LESS floaty jumps\. "I hate it when I hang in the air\." \(Rope Cave\)/);
  assert.equal(loadTaste().waiting.length, 0);
});

test("the person sees the exact words before they are saved, and can say no", async (t) => {
  const { game } = setUp(t);
  const { entry } = proposeEntry(SAID);
  const answer = async (lines) => {
    const input = Object.assign(new PassThrough(), { isTTY: true });
    const output = Object.assign(new PassThrough(), { isTTY: true });
    let shown = "";
    output.on("data", (chunk) => {
      shown += chunk;
      if (/: $/.test(String(chunk)) && lines.length) input.write(`${lines.shift()}\n`);
    });
    const result = await runTasteCommand("taste-confirm", { positional: ["taste-confirm", entry.id], flags: {}, dir: game, ask: (q) => askPerson(q, { input, output }) }).catch((err) => err);
    return { shown, result };
  };
  const no = await answer(["no"]);
  assert.match(no.shown, /I hate it when I hang in the air\./);
  assert.match(no.result.message, /Not confirmed/);
  assert.equal(loadTaste().entries.length, 0);
  await answer(["yes", "Sam"]);
  assert.equal(loadTaste().entries[0].confirmed.name, "Sam");
});

test("the entry that is saved has the ID that the person was shown", async (t) => {
  const { game } = setUp(t);
  let shown;
  const ask = async (question) => {
    shown = question;
    return PERSON;
  };
  await runTasteCommand("taste-add", { positional: ["taste-add"], flags: { kind: "disliked", about: "feel", less: "floaty jumps", words: SAID.words }, dir: game, ask, hasTerminal: true });
  assert.ok(shown.includes(loadTaste().entries[0].id));
});

test("an entry needs the person's words and a quality with a direction", (t) => {
  setUp(t);
  assert.throws(() => proposeEntry({ ...SAID, words: "" }), /own words/);
  assert.throws(() => proposeEntry({ ...SAID, traits: [] }), /at least one quality/);
  assert.throws(() => proposeEntry({ ...SAID, about: "vibes" }), /--about/);
  assert.throws(() => proposeEntry({ ...SAID, kind: "overruled" }), /--offered TEXT --chosen TEXT/);
  assert.throws(() => proposeEntry({ ...SAID, kind: "rejected-build" }), /which build/);
  assert.throws(() => proposeEntry({ ...SAID, kind: "guess" }), /what kind/);
  assert.equal(fs.existsSync(process.env.LUDIC_TASTE), false);
});

test("strong and recent entries come first, within the token budget", (t) => {
  setUp(t);
  const now = "2026-12-17T00:00:00.000Z";
  const add = (trait, strength, at) => addEntry({ ...SAID, traits: [{ trait, stance: "more" }], strength, words: `About ${trait}. `.repeat(8) }, PERSON, { now: at });
  add("aaa", "slight", "2026-12-16T00:00:00.000Z");
  add("bbb", "strong", "2026-06-01T00:00:00.000Z");
  add("ccc", "strong", "2026-12-10T00:00:00.000Z");
  add("ddd", "strong", "2021-01-01T00:00:00.000Z");
  add("eee", "normal", "2026-12-16T00:00:00.000Z");
  for (let i = 0; i < 30; i += 1) add(`zz${String.fromCharCode(97 + (i % 26))}${i}`, "slight", "2026-01-01T00:00:00.000Z");
  const order = describeTaste({ now, budget: 5000 }).entries.map((e) => e.traits[0].trait).slice(0, 4);
  assert.deepEqual(order, ["ccc", "bbb", "eee", "aaa"]);

  const short = describeTaste({ now, budget: 400 });
  assert.ok(short.text.length <= 400 * 4, `${short.text.length} characters`);
  assert.ok(short.left_out > 0);
  assert.match(short.text, new RegExp(`${short.left_out} more entries do not fit here`));
  assert.match(short.text, /Taste questions: ASK/, "the consequence is never cut");
  assert.equal(describeTaste({ now, all: true }).left_out, 0);
});

test("a contradiction stops the saving and shows both, in the words of both", (t) => {
  const { game, file } = setUp(t);
  const { entry: old } = addEntry(SAID, PERSON);
  const before = fs.readFileSync(file, "utf8");
  for (const [stance, trait] of [["more", "floating jump"], ["like", "floaty"], ["more", "Floaty jumps"]]) {
    const res = run(["taste-add", "--kind", "liked", "--about", "feel", `--${stance}`, trait, "--words", "Hanging in the air felt like flying.", "--dir", game]);
    assert.equal(res.status, 1, trait);
    assert.match(res.stderr, /Hanging in the air felt like flying\./);
    assert.match(res.stderr, /I hate it when I hang in the air\./);
    assert.match(res.stderr, /ask which holds/);
  }
  assert.equal(fs.readFileSync(file, "utf8"), before);
  assert.throws(() => proposeEntry({ ...SAID, kind: "liked", traits: [{ trait: "long hang time", stance: "more" }] }, { against: [old.id] }), TasteConflict);
  assert.doesNotThrow(() => proposeEntry({ ...SAID, traits: [{ trait: "screen shake", stance: "more" }] }));
});

test("small differences in the wording do not hide a contradiction", (t) => {
  setUp(t);
  const { entry } = addEntry({ ...SAID, about: "sound", traits: [{ trait: "music while exploring", stance: "less" }] }, PERSON);
  const more = (trait) => ({ ...SAID, about: "sound", traits: [{ trait, stance: "more" }] });
  for (const trait of ["music when exploring", "exploration music", "constant exploring music", "music"]) assert.throws(() => proposeEntry(more(trait)), TasteConflict, trait);
  // What Ludic misses, it shows to whoever writes it down, and an answer about nothing is refused.
  assert.throws(() => proposeEntry(more("a melody"), { holds: "new" }), /Name it with --against/);
  assert.match(proposeEntry(more("a melody")).related[0], new RegExp(entry.id));
});

test("wanting more of two opposites contradicts, wanting less of both does not", (t) => {
  setUp(t);
  addEntry({ ...SAID, traits: [{ trait: "heavy jumps", stance: "more" }] }, PERSON);
  assert.throws(() => proposeEntry({ ...SAID, traits: [{ trait: "floaty jumps", stance: "more" }] }), TasteConflict);
  addEntry({ ...SAID, traits: [{ trait: "loud music", stance: "less" }] }, PERSON);
  assert.doesNotThrow(() => proposeEntry({ ...SAID, traits: [{ trait: "quiet music", stance: "less" }] }));
});

test("the person decides a contradiction: the new one replaces the old one, or each gets its case", (t) => {
  setUp(t);
  const likes = { ...SAID, kind: "liked", traits: [{ trait: "floaty jumps", stance: "more" }], words: "On the moon it was lovely." };
  const { entry: first } = addEntry(SAID, PERSON, { now: "2026-12-01T00:00:00.000Z" });
  assert.throws(() => addEntry(likes, PERSON, { holds: "each" }), /Say when each one applies/);
  assert.throws(() => addEntry({ ...likes, when: "on the moon" }, PERSON, { holds: "each", oldWhen: "On the moon" }), /Both cases are the same/);
  addEntry({ ...likes, when: "low gravity levels" }, PERSON, { holds: "each", oldWhen: "normal levels" });
  assert.match(describeTaste().text, /LESS floaty jumps\. Only when: normal levels\./);
  assert.match(describeTaste().text, /MORE floaty jumps\. Only when: low gravity levels\./);

  // An agent may pass on the answer, but it takes effect only when the person confirms.
  const { entry } = proposeEntry({ ...likes, words: "I changed my mind." }, { holds: "new" });
  assert.equal(loadTaste().entries.filter((e) => e.status === "active").length, 2);
  confirmEntry(entry.id, PERSON);
  const after = loadTaste().entries;
  assert.equal(after.find((e) => e.id === first.id).status, "replaced");
  assert.ok(!describeTaste().text.includes("I hate it"));
  assert.match(describeTaste({ all: true }).text, /## No longer counts[\s\S]*I hate it/);
});

test("an answer about one contradiction does not cover one that appeared later", (t) => {
  setUp(t);
  addEntry(SAID, PERSON);
  const { entry } = proposeEntry({ ...SAID, traits: [{ trait: "floaty jumps", stance: "more" }, { trait: "screen shake", stance: "more" }] }, { holds: "new" });
  addEntry({ ...SAID, traits: [{ trait: "screen shake", stance: "less" }], words: "Shaking makes me sick." }, PERSON);
  assert.throws(() => confirmEntry(entry.id, PERSON), /Shaking makes me sick/);
  assert.equal(loadTaste().waiting.length, 1);
});

test("the person can edit and remove every entry, and a removed one leaves only its ID", (t) => {
  const { file } = setUp(t);
  const { entry } = addEntry(SAID, PERSON);
  assert.throws(() => editEntry(entry.id, { strength: "slight" }), /Only a person/);
  assert.throws(() => removeEntry(entry.id), /Only a person/);
  assert.equal(run(["taste-remove", entry.id]).status, 1);
  editEntry(entry.id, { words: "Only in platformers, really.", strength: "slight" }, PERSON);
  assert.match(describeTaste().text, /slight, disliked.*Only in platformers, really\./);
  removeEntry(entry.id, PERSON);
  assert.ok(!describeTaste({ all: true }).text.includes("platformers"));
  const left = fs.readFileSync(file, "utf8");
  assert.ok(left.includes(entry.id) && !left.includes("platformers") && !left.includes("floaty"));
  assert.doesNotThrow(() => proposeEntry({ ...SAID, traits: [{ trait: "floaty jumps", stance: "more" }] }), "a removed entry must not cause contradictions");
});

test("the taste file stays out of projects and repositories, and is readable only by its owner", (t) => {
  const { dir, game, file } = setUp(t);
  addEntry(SAID, PERSON);
  if (process.platform !== "win32") assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  process.env.LUDIC_TASTE = path.join(game, "notes", "taste.json");
  assert.throws(() => addEntry(SAID, PERSON), /must not lie in a game project/);
  assert.equal(fs.existsSync(process.env.LUDIC_TASTE), false);

  const repo = path.join(dir, "repo");
  fs.mkdirSync(repo);
  spawnSync("git", ["init", "-q"], { cwd: repo });
  process.env.LUDIC_TASTE = path.join(repo, "taste.json");
  assert.throws(() => addEntry(SAID, PERSON), /could be shared/);
  fs.writeFileSync(path.join(repo, ".gitignore"), "taste.json*\n");
  assert.doesNotThrow(() => addEntry(SAID, PERSON));
});

test("a file that cannot be read, or an entry that nobody confirmed, is not used", (t) => {
  const { file } = setUp(t);
  addEntry(SAID, PERSON);
  updateTaste((data) => {
    data.entries.push({ ...data.entries[0], id: "T-GUESS2", confirmed: undefined, words: "An agent wrote this in." });
  });
  assert.ok(!describeTaste({ all: true }).text.includes("An agent wrote this in"));
  fs.writeFileSync(file, "{ broken");
  assert.throws(() => describeTaste(), /not valid JSON/);
  assert.throws(() => addEntry(SAID, PERSON), /not valid JSON/);
  assert.equal(fs.readFileSync(file, "utf8"), "{ broken");
});

const VALUES = { A: { gravity: 900, jump: 500 }, B: { gravity: 1400, jump: 500 } };

function playFile(dir, name, { tester = "P-7K3QX9", confirmed = true, chosen = "B", started = "2026-12-10T10:00:00.000Z", source = "human", session = name, votes = [chosen], notes = "" } = {}) {
  const file = path.join(dir, `${name}.json`);
  fs.writeFileSync(file, JSON.stringify({
    schema_version: "1.2.0", source, game: "Rope Cave",
    sessions: [{
      session_id: session, tester, tester_confirmed_at: confirmed ? started : null, started_at: started,
      build: { stamp: { number: 12 } },
      tuning: [{ t_ms: 0, variant: "A", values: VALUES.A }, { t_ms: 5, variant: "B", values: VALUES.B }],
      events: votes.map((v, i) => ({ type: "blind_ab_vote", t_ms: 1000 * (i + 1), preferred_slot: 1, chosen_variant: v, slot1_variant: "A", slot2_variant: "B", notes })),
    }],
  }));
  return file;
}

test("blind votes count only for the player that the person says they are, with the values that differed", (t) => {
  const { dir } = setUp(t);
  const files = [
    playFile(dir, "mine", { votes: ["A", "B"], notes: "Lands sooner" }),
    playFile(dir, "other", { tester: "P-222222" }),
    playFile(dir, "bot", { source: "bot" }),
    playFile(dir, "unconfirmed", { confirmed: false }),
  ];
  const first = readVotes(files, { project: "Rope Cave" });
  assert.deepEqual(first.saved, []);
  assert.deepEqual(first.other_players.sort(), ["P-222222", "P-7K3QX9"]);
  assert.throws(() => linkPlayer("P-7K3QX9"), /Only a person/);
  linkPlayer("P-7K3QX9", PERSON);

  assert.equal(readVotes(files, { project: "Rope Cave" }).saved.length, 1, "only the latest vote about a pair counts");
  const [vote] = loadTaste().entries;
  assert.deepEqual(vote.from, { project: "Rope Cave", build: "build 12", session: "mine", values: { gravity: { chosen: 1400, other: 900 } } });
  assert.match(describeTaste().text, /Preferred variant B over variant A\. "Lands sooner" \(Rope Cave, build 12: gravity 1400 over 900\)/);
  assert.equal(readVotes(files, { project: "Rope Cave" }).saved.length, 0, "the same vote is not counted twice");

  removeEntry(vote.id, PERSON);
  assert.equal(readVotes(files, { project: "Rope Cave" }).saved.length, 0, "a removed vote does not come back");
});

test("a blind vote for the version that lost before is a contradiction too", (t) => {
  const { dir } = setUp(t);
  linkPlayer("P-7K3QX9", PERSON);
  readVotes([playFile(dir, "one")], { project: "Rope Cave" });
  const later = playFile(dir, "two", { chosen: "A", started: "2026-12-12T10:00:00.000Z" });
  const res = readVotes([later], { project: "Rope Cave" });
  assert.equal(res.saved.length, 0);
  assert.match(res.contradictions[0], /gravity 900 over 1400[\s\S]*gravity 1400 over 900/);
  assert.throws(() => readVotes([later], { project: "Rope Cave", holds: "new" }), /Only a person/);
  assert.equal(readVotes([later], { project: "Rope Cave", holds: "new", confirmation: PERSON }).saved.length, 1);
  assert.deepEqual(loadTaste().entries.map((e) => e.status), ["replaced", "active"]);
});

test("Ludic can be installed, upgraded and removed around an existing taste file", (t) => {
  const { dir } = setUp(t);
  const homeDir = path.join(dir, "home");
  const file = path.join(homeDir, ".ludic", "taste.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, "mine");
  const options = { target: "claude", scope: "user", homeDir };
  for (const step of [installLudic, installLudic, uninstallLudic, installLudic]) {
    step(options);
    assert.equal(fs.readFileSync(file, "utf8"), "mine", step.name);
  }
  assert.ok(fs.existsSync(path.join(homeDir, ".ludic", "bin", "ludic.mjs")));
});
