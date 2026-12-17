import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { addVersion, askAboutChoice, chooseVersion, describeOptions, loadOptions, lookAtVersion, recommendVersion, rejectVersion, startOptions } from "../src/options.mjs";
import { initProject } from "../src/state.mjs";
import { loadTaste } from "../src/taste-file.mjs";
import { addEntry } from "../src/taste.mjs";

const PERSON = { name: "Sam", at: "2026-12-01T10:00:00.000Z", via: "terminal" };

function setUp(t, about = "look") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-options-repairs-"));
  process.env.LUDIC_TASTE = path.join(dir, "taste.json");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const game = path.join(dir, "game");
  initProject(game, { name: "Rope Cave" });
  const write = (name, text = name) => {
    fs.mkdirSync(path.dirname(path.join(game, name)), { recursive: true });
    fs.writeFileSync(path.join(game, name), text);
    return name;
  };
  const { id } = startOptions(game, { question: "How should the cave look?", about });
  const versions = ["dark", "warm", "cold"].map((n) => addVersion(game, id, { name: n, idea: `Tries ${n}`, files: [write(`art/${n}.json`, `{"${n}":1}`)] }).version);
  const look = (v, ref = write(`ludic/captures/${v.id}.png`, `shot ${v.id}`)) => lookAtVersion(game, id, v.id, { saw: `${v.name} up close`, ref });
  return { game, id, versions, write, look };
}

test("taste8: a look is proved by a picture or capture, and a rejection does not rest on a planning file", (t) => {
  const { game, id, versions, write, look } = setUp(t);
  const [one, two, three] = versions;
  assert.throws(() => look(one, "art/dark.json"), /not a picture, a video or a capture/);
  assert.throws(() => look(one, write("sound/cave.wav", "noise")), /not a picture, a video or a capture/);
  assert.throws(() => look(two, write("ludic/VISION.md", "# Vision\nA cave.")), /not a picture/);
  look(one);
  look(two, write("art/warm-shot.webp", "pixels"));
  look(three);
  assert.throws(() => rejectVersion(game, id, "V3", { reason: "Meh", because: write("ludic/PROGRESS.md", "notes") }), /nothing that a reason can rest on/);
  assert.throws(() => rejectVersion(game, id, "V3", { reason: "Meh", because: "art/dark.json" }), /nothing that a reason can rest on/);
  assert.throws(() => rejectVersion(game, id, "V3", { reason: "Too grey", because: "ludic/captures/V3.png" }), /the picture of V3 itself/);
  assert.equal(rejectVersion(game, id, "V3", { reason: "Too grey", because: write("ref/cave.jpg", "photo") }).version.rejected.because.ref, "ref/cave.jpg");

  const feel = setUp(t, "feel");
  assert.throws(() => feel.look(feel.versions[0], feel.write("art/icon.png", "x")), /does not show the game being played/);
  feel.look(feel.versions[0], feel.write("ludic/moments/s1/100-landing.png", "x"));
});

test("taste9: choosing again keeps the earlier choice and shows its entry", (t) => {
  const { game, id, versions, look } = setUp(t);
  versions.forEach((v) => look(v));
  recommendVersion(game, id, "V1", { why: "Clearest" });
  const said = { words: "The warm one has life.", traits: [{ trait: "lively camera", stance: "more" }] };
  chooseVersion(game, id, "V2", said, PERSON);
  const first = loadOptions(game, id).choice;
  const question = askAboutChoice(game, id, "V1");
  assert.match(question, new RegExp(`You chose V2 before[\\s\\S]*${first.taste_entry}[\\s\\S]*ludic taste-remove ${first.taste_entry}`));
  chooseVersion(game, id, "V1", {}, PERSON);
  assert.deepEqual(loadOptions(game, id).earlier_choices, [first]);
  assert.match(describeOptions(game, id), new RegExp(`Chosen before: V2 \\(${first.taste_entry}\\)`));
});

test("taste10: choosing a version that a taste entry ruled out names that entry, and the person says which holds", (t) => {
  const { game, id, versions, look } = setUp(t);
  const { entry: shake } = addEntry({ kind: "disliked", about: "feel", strength: "strong", traits: [{ trait: "screen shake", stance: "less" }], words: "It makes me sick." }, PERSON);
  versions.forEach((v) => look(v));
  rejectVersion(game, id, "V2", { reason: "The camera moves on landing", because: shake.id });
  recommendVersion(game, id, "V1", { why: "Clearest" });
  const said = { words: "I want this one, it has life", traits: [{ trait: "lively camera", stance: "more" }] };
  assert.throws(() => askAboutChoice(game, id, "V2", said), new RegExp(`contradicts what counts now[\\s\\S]*Earlier: ${shake.id}`));
  assert.throws(() => chooseVersion(game, id, "V2", said, PERSON), /contradicts/);
  const question = askAboutChoice(game, id, "V2", said, { holds: "new" });
  assert.match(question, new RegExp(`V2 was rejected because of your entry ${shake.id}[\\s\\S]*It replaces:\\n  ${shake.id}`));
  chooseVersion(game, id, "V2", said, PERSON, { holds: "new" });
  assert.equal(loadTaste().entries.find((e) => e.id === shake.id).status, "replaced");
});

test("the recommendation prints a short answer for the person, and nothing about the others", (t) => {
  const { game, id, versions, look } = setUp(t);
  versions.forEach((v) => look(v));
  rejectVersion(game, id, "V3", { reason: "Too grey to read", because: "LUDIC-P08" });
  assert.throws(() => recommendVersion(game, id, "V2", { why: "Warm light. The rope stands out." }), /one sentence/);
  recommendVersion(game, id, "V2", { why: "The rope stands out against the warm light." });
  const shown = describeOptions(game, id);
  assert.match(shown, /^Show the person the lines below as they are/);
  assert.match(shown, /I recommend V2, warm: Tries warm\nPicture: ludic\/captures\/V2\.png\nWhy: The rope stands out against the warm light\.\n/);
  assert.match(shown, /Not checked: it was seen in a still picture, not in motion; your taste file says nothing about look yet/);
  assert.match(shown, new RegExp(`To choose it, run in your own terminal: ludic options-choose ${id} V2\\nTo see the other 2 versions and why they were not chosen: ludic options ${id} --all$`));
  for (const other of ["dark", "cold", "Too grey", "V1", "V3"]) assert.ok(!shown.includes(other), other);
  assert.match(describeOptions(game, id, { all: true }), /### V3: cold \(rejected\)[\s\S]*Too grey to read/);
});

// ---------------------------------------------------------------- Second review

test("--holds both keeps a strong dislike that the agent applied wrongly", (t) => {
  const { game, id, versions, look } = setUp(t);
  const { entry: shake } = addEntry({ kind: "disliked", about: "feel", strength: "strong", traits: [{ trait: "screen shake", stance: "less" }], words: "It makes me sick." }, PERSON);
  versions.forEach((v) => look(v));
  rejectVersion(game, id, "V2", { reason: "The camera seems to move", because: shake.id });
  recommendVersion(game, id, "V1", { why: "Clearest" });
  const said = { words: "Nothing shakes here, it is only dust", traits: [{ trait: "landing dust", stance: "more" }] };
  assert.throws(() => askAboutChoice(game, id, "V2", said), new RegExp(`${shake.id} still holds, but it was applied wrongly to V2: repeat the command with --holds both`));
  assert.match(askAboutChoice(game, id, "V2", said, { holds: "both" }), new RegExp(`You say that ${shake.id} still holds and was applied wrongly to V2\\. It stays as it is\\.`));
  chooseVersion(game, id, "V2", said, PERSON, { holds: "both" });
  const kept = loadTaste().entries.find((e) => e.id === shake.id);
  assert.deepEqual([kept.status, kept.strength, kept.when], ["active", "strong", null]);
  const options = loadOptions(game, id);
  assert.equal(options.choice.applied_wrongly, shake.id);
  const v2 = options.versions[1];
  assert.equal(v2.rejected, null);
  assert.match(v2.earlier_rejections.at(-1).withdrawn_because, new RegExp(`${shake.id} was applied wrongly here`));

  // Both cannot hold when the new words say the opposite.
  const other = setUp(t);
  const { entry: noShake } = addEntry({ kind: "disliked", about: "feel", strength: "strong", traits: [{ trait: "screen shake", stance: "less" }], words: "It makes me sick." }, PERSON);
  other.versions.forEach((v) => other.look(v));
  rejectVersion(other.game, other.id, "V2", { reason: "It shakes", because: noShake.id });
  recommendVersion(other.game, other.id, "V1", { why: "Clearest" });
  const opposite = { words: "Shaking is fine here", traits: [{ trait: "screen shake", stance: "more" }] };
  assert.throws(() => askAboutChoice(other.game, other.id, "V2", opposite), (err) => !/--holds both/.test(err.message));
  assert.throws(() => askAboutChoice(other.game, other.id, "V2", opposite, { holds: "both" }), /says the opposite/);
  assert.throws(() => askAboutChoice(other.game, other.id, "V1", {}, { holds: "both" }), /--holds both/);
});

test("a file of the version itself is no ground for rejecting it", (t) => {
  const { game, id, write } = setUp(t);
  const { version } = addVersion(game, id, { name: "bright", idea: "Tries bright", files: [write("art/bright.png", "pixels")] });
  lookAtVersion(game, id, version.id, { saw: "bright up close", ref: write("ludic/captures/bright.png", "shot") });
  assert.throws(() => rejectVersion(game, id, version.id, { reason: "Looks weak", because: "art/bright.png" }), /is the picture of V4 itself/);
});

test("the person's private words are refused in a question, an idea and what was seen", (t) => {
  const { game, id, versions, write } = setUp(t);
  const words = "Warm light in a dark cave pulls me in";
  addEntry({ kind: "liked", about: "look", traits: [{ trait: "warm light", stance: "more" }], words }, PERSON);
  const shared = /repeats the person's private words from T-\w+\. The project may be shared, so write it in your own words\.$/;
  assert.throws(() => startOptions(game, { question: `Because: ${words}?`, about: "look" }), shared);
  assert.throws(() => addVersion(game, id, { name: words, idea: "glow", files: [write("art/glow.png", "x")] }), shared);
  assert.throws(() => addVersion(game, id, { name: "glow", idea: `Because: ${words}`, files: [write("art/glow.png", "x")] }), shared);
  assert.throws(() => lookAtVersion(game, id, versions[0].id, { saw: words, ref: write("ludic/captures/q.png", "q") }), shared);
});

test("a wrongly applied entry and another contradiction are answered together, and the advice never replaces the first", (t) => {
  const { game, id, versions, look, write } = setUp(t, "feel");
  const { entry: heavy } = addEntry({ kind: "liked", about: "feel", strength: "normal", traits: [{ trait: "heavy landing", stance: "more" }], words: "Heavy landings feel great." }, PERSON);
  const { entry: shake } = addEntry({ kind: "disliked", about: "feel", strength: "strong", traits: [{ trait: "screen shake", stance: "less" }], words: "It makes me sick." }, PERSON);
  for (const v of versions) look(v, write(`ludic/moments/s1/${v.id}.png`, `shot ${v.id}`));
  rejectVersion(game, id, "V2", { reason: "The camera seems to move", because: shake.id });
  recommendVersion(game, id, "V1", { why: "Clearest" });
  const said = { words: "No shake, and I want light landings here", traits: [{ trait: "heavy landing", stance: "less" }] };
  // After --holds both, every answer that Ludic offers keeps the shake entry.
  const advice = (() => {
    try {
      askAboutChoice(game, id, "V2", said, { holds: "both" });
    } catch (err) {
      return err.message;
    }
  })();
  assert.match(advice, /--holds both,new/);
  assert.match(advice, /--holds both,each/);
  assert.doesNotMatch(advice, /--holds new\b/);
  assert.throws(() => askAboutChoice(game, id, "V2", said, { holds: "new,both" }), /not an answer/);
  const question = askAboutChoice(game, id, "V2", said, { holds: "both,new" });
  assert.match(question, new RegExp(`It replaces:\\n  ${heavy.id}`));
  assert.doesNotMatch(question.split("It replaces:")[1] ?? "", new RegExp(shake.id));
  chooseVersion(game, id, "V2", said, PERSON, { holds: "both,new" });
  const active = loadTaste().entries.filter((e) => e.status === "active").map((e) => e.id);
  assert.ok(active.includes(shake.id), "the shake entry still holds");
  assert.ok(!active.includes(heavy.id), "the heavy entry was replaced");
});

test("six words of an entry in a row are a quote, wherever an agent puts them in the options", (t) => {
  const { game, id } = setUp(t);
  addEntry({ kind: "disliked", about: "look", strength: "strong", traits: [{ trait: "dark caves", stance: "less" }], words: "My father died in a cave like this, so dark caves make me panic." }, PERSON);
  assert.throws(() => addVersion(game, id, { name: "lit", idea: "Person said: my father died in a cave like this", set: {} }), /repeats the person's private words/);
  assert.throws(() => startOptions(game, { question: "In a cave like this, so dark caves make me panic: how bright?", about: "look" }), /repeats the person's private words/);
  // Fewer words are a topic, not a quote.
  assert.ok(startOptions(game, { question: "How bright should dark caves be?", about: "look" }).id);
});
