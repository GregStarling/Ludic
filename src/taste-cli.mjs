/** The commands for taste and options. `ask` puts a question to the person and returns their confirmation, or throws when nobody is there. */

import fs from "node:fs";
import path from "node:path";
import { addVersion, askAboutChoice, chooseVersion, DEFAULT_AT_LEAST, describeOptions, listOptions, loadOptions, lookAtVersion, recommendVersion, rejectVersion, startOptions } from "./options.mjs";
import { loadTaste, newId } from "./taste-file.mjs";
import { addPair, describeOpenTest, dropPair, giveUpTest, lockGuess, pickByPerson, pickQuestion, startTest, testHistory } from "./taste-test.mjs";
import { addEntry, askAbout, askAboutEdit, askAboutRemoval, askAboutVotes, confirmEntry, describeEntry, describeTaste, dropWaiting, editEntry, isWaiting, linkPlayer, listWaiting, projectName, proposeEntry, readVotes, relatedHeading, removeEntry, STANCES } from "./taste.mjs";
import { diffVariants, loadTuningConfig, resolveVariantValues } from "./tuning.mjs";

const json = (value) => JSON.stringify(value, null, 2);
const numberOf = (text) => (text === undefined ? undefined : Number(text));
const list = (text) => (text ?? "").split(",").map((part) => part.trim()).filter(Boolean);

/** --less "floaty jumps, screen shake" --more silence */
const traitsOf = (flags) => STANCES.flatMap((stance) => list(flags[stance]).map((trait) => ({ trait, stance })));

const answerOf = (flags) => ({
  ...(flags.holds ? { holds: flags.holds } : {}),
  ...(flags.when ? { when: flags.when } : {}),
  ...(flags["old-when"] ? { oldWhen: flags["old-when"] } : {}),
  ...(flags.against ? { against: list(flags.against) } : {}),
});

function entryOf(flags, dir) {
  const [chosen, other] = [flags["chosen-variant"], flags["other-variant"]];
  if (Boolean(chosen) !== Boolean(other)) throw new Error("Name both variants: --chosen-variant NAME --other-variant NAME.");
  const changes = chosen ? diffVariants(loadTuningConfig(dir).config, other, chosen).changes : [];
  return {
    id: newId("T"),
    kind: flags.kind,
    about: flags.about,
    traits: traitsOf(flags),
    words: flags.words,
    strength: flags.strength,
    when: flags.when,
    offered: flags.offered,
    chosen: flags.chosen,
    game: flags.game,
    from: { project: projectName(dir), build: flags.build, values: Object.fromEntries(changes.map((c) => [c.key, { chosen: c.to, other: c.from }])) },
  };
}

function playFiles(dir, named) {
  if (named) return [path.resolve(named)];
  const saved = path.join(path.resolve(dir), "ludic", "playtests");
  return fs.existsSync(saved) ? fs.readdirSync(saved).filter((name) => name.endsWith(".json")).sort().map((name) => path.join(saved, name)) : [];
}

const valuesFrom = (text) => {
  const set = {};
  for (const pair of list(text)) {
    const [key, value] = pair.split("=");
    if (!value || !Number.isFinite(Number(value))) throw new Error("--set needs name=number, for example --set jumpVelocity=400,gravity=1200");
    set[key.trim()] = Number(value);
  }
  return set;
};

const waitingNote = "This waits and does not count yet. Ask the person to run this in their own terminal, where they see what is saved in their name:";

const COMMANDS = {
  taste({ flags }) {
    const { text, ...rest } = describeTaste({ about: flags.about, budget: numberOf(flags.budget), all: Boolean(flags.all) });
    return flags.json ? json(rest) : text;
  },

  async "taste-add"({ flags, dir, ask, hasTerminal }) {
    const entry = entryOf(flags, dir);
    const answer = answerOf(flags);
    if (hasTerminal) return describeEntry(addEntry(entry, await ask(askAbout(entry, answer)), answer).entry, { full: true });
    const { entry: waiting, related } = proposeEntry(entry, answer);
    return [
      describeEntry(waiting, { full: true }), "", waitingNote, `  ludic taste-confirm ${waiting.id}`,
      ...(related.length ? ["", `${relatedHeading(waiting.about)}. If one of these says the opposite in other words, take the new one back with "ludic taste-remove ${waiting.id}" and add it again with --against ID:`, ...related.map((r) => `- ${r}`)] : []),
    ].join("\n");
  },

  async "taste-confirm"({ positional, flags, ask }) {
    const [, id] = positional;
    if (!id) return [...listWaiting().map((w) => `- ${w}`), ""].join("\n") + (listWaiting().length ? 'Confirm one with "ludic taste-confirm ID", or drop it with "ludic taste-remove ID".' : "Nothing is waiting.");
    const answer = answerOf(flags);
    return describeEntry(confirmEntry(id, await ask(askAbout(id, answer)), answer).entry, { full: true });
  },

  async "taste-edit"({ positional, flags, ask }) {
    const [, id] = positional;
    const traits = traitsOf(flags);
    const changes = { about: flags.about, words: flags.words, strength: flags.strength, when: flags.when === "always" ? "" : flags.when, ...(traits.length ? { traits } : {}) };
    const { when: _when, ...answer } = answerOf(flags);
    return describeEntry(editEntry(id, changes, await ask(askAboutEdit(id, changes, answer)), answer), { full: true });
  },

  async "taste-remove"({ positional, ask }) {
    const [, id] = positional;
    if (isWaiting(id)) return `${dropWaiting(id).removed} was dropped. It never counted.`;
    return `${removeEntry(id, await ask(askAboutRemoval(id))).removed} is deleted.`;
  },

  async "taste-votes"({ positional, flags, dir, ask }) {
    if (flags.me) linkPlayer(flags.me, await ask(`Your blind votes as player ${flags.me} will be saved as your taste from now on. Is ${flags.me} your own player ID?`));
    const project = projectName(dir);
    if (!project) throw new Error("Name the game project that the play data is from with --dir.");
    const files = playFiles(dir, positional[1]);
    // The person sees each vote and what it replaces. Without a replacement there is nothing to ask.
    const answer = { holds: flags.holds, when: flags.when, oldWhen: flags["old-when"] };
    const plan = flags.holds ? askAboutVotes(files, { project, about: flags.about, ...answer }) : null;
    const confirmation = plan ? await ask(plan.question) : null;
    const found = readVotes(files, { project, about: flags.about, ...(plan ? { ...answer, over: plan.over, confirmation } : {}) });
    return json({
      ...found,
      ...(found.other_players.length ? { note: `Votes by ${found.other_players.join(", ")} were not used. If one of these is the person themselves, ask them to run in their own terminal: ludic taste-votes --me ID` } : {}),
    });
  },

  "taste-test"({ flags }) {
    if (flags["give-up"]) {
      const test = giveUpTest();
      return `Test ${test.id} was given up. It stays in the history and counts as not passed.`;
    }
    if (flags.pairs !== undefined) {
      const test = startTest({ pairs: Number(flags.pairs), agent: flags.agent, compare: Boolean(flags.compare) });
      return `Test ${test.id}: ${test.pairs_planned} pairs, and ${test.hits_needed} right guesses needed. Both are fixed now. Add the pairs with "ludic taste-pair".`;
    }
    const data = loadTaste();
    return json({ open: describeOpenTest(data), history: testHistory(data) });
  },

  "taste-pair"({ flags, dir }) {
    if (flags.drop) {
      const { test } = dropPair(flags.drop);
      return `${flags.drop} is out. Test ${test.id} still needs ${test.pairs_planned} pairs and has ${test.pairs.length}.`;
    }
    const [va, vb] = [flags["variant-a"], flags["variant-b"]];
    const config = va || vb ? loadTuningConfig(dir).config : null;
    const option = (text, variant) => ({ text, ...(variant ? { variant, values: resolveVariantValues(config, variant) } : {}) });
    const { test, pair } = addPair({ a: option(flags.a, va), b: option(flags.b, vb), about: flags.about, project: projectName(dir) });
    return json({ pair: pair.id, about: pair.about, 1: pair.options[0].text, 2: pair.options[1].text, pairs: `${test.pairs.length} of ${test.pairs_planned}` });
  },

  "taste-guess"({ positional, flags }) {
    const { test, pair } = lockGuess(positional[1], { choice: numberOf(flags.choice), run: flags.run, agent: flags.agent });
    const missing = test.compare && Object.keys(pair.guesses).length < 2;
    return `The guess for ${pair.id} is locked. Do not tell the person what it is. ${missing ? "The other run has to guess too before they pick." : `Now they can pick, in a blind vote or with "ludic taste-pick ${pair.id} --choice 1" (or 2) in their own terminal.`}`;
  },

  async "taste-pick"({ positional, flags, ask }) {
    const choice = numberOf(flags.choice);
    const { test } = pickByPerson(positional[1], choice, await ask(pickQuestion(loadTaste(), positional[1], choice)));
    if (!test.finished_at) return `Saved. ${test.pairs.filter((p) => p.pick).length} of ${test.pairs_planned} pairs are picked.`;
    return json(testHistory(loadTaste()).find((t) => t.id === test.id));
  },

  options({ positional, flags, dir }) {
    const [, id] = positional;
    if (id) return flags.json ? json(loadOptions(dir, id)) : describeOptions(dir, id, { all: Boolean(flags.all) });
    const sets = listOptions(dir);
    const resultOf = (o) => (o.choice ? `the person chose ${o.choice.version}` : !o.result ? "no result yet" : o.result.version ? `${o.result.version} recommended` : "none is good enough");
    if (flags.json) return json(sets);
    return sets.length ? sets.map((o) => `- ${o.id} (${o.about}) ${o.question} ${o.versions.length} versions, ${resultOf(o)}.`).join("\n") : 'No options yet. Start with "ludic options-new".';
  },

  "options-new"({ flags, dir }) {
    const set = startOptions(dir, { question: flags.question, about: flags.about, atLeast: numberOf(flags["at-least"]) ?? DEFAULT_AT_LEAST });
    return `${set.id} needs at least ${set.at_least} different versions. Add them with "ludic options-add ${set.id}".`;
  },

  "options-add"({ positional, flags, dir }) {
    const { version } = addVersion(dir, positional[1], { name: flags.name, idea: flags.idea, variant: flags.variant, set: valuesFrom(flags.set), files: flags.path ?? [] });
    return json(version);
  },

  "options-look"({ positional, flags, dir }) {
    const { version } = lookAtVersion(dir, positional[1], positional[2], { saw: flags.saw, ref: flags.ref });
    return json(version);
  },

  "options-reject"({ positional, flags, dir }) {
    const { version } = rejectVersion(dir, positional[1], positional[2], { reason: flags.reason, because: flags.because });
    return json(version);
  },

  "options-recommend"({ positional, flags, dir }) {
    recommendVersion(dir, positional[1], positional[2], { why: flags.why });
    return describeOptions(dir, positional[1]);
  },

  async "options-choose"({ positional, flags, dir, ask }) {
    const [, id, version] = positional;
    const input = { id: newId("T"), words: flags.words, traits: traitsOf(flags), strength: flags.strength, when: flags.when };
    const answer = answerOf(flags);
    chooseVersion(dir, id, version, input, await ask(askAboutChoice(dir, id, version, input, answer)), answer);
    return describeOptions(dir, id);
  },
};

export const TASTE_COMMANDS = Object.keys(COMMANDS);

/** Runs one of the commands and returns what to print. */
export const runTasteCommand = async (command, { positional, flags, dir, ask, hasTerminal }) => COMMANDS[command]({ positional, flags, dir, ask, hasTerminal });
