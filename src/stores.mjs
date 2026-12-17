/** Writes what a store asks for into the project, with the official page and the date it was read. */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkPerformance } from "./perf.mjs";
import { slashed } from "./places.mjs";
import { barLines } from "./bar.mjs";
import { getStatePath, loadState } from "./state.mjs";
import { withProjectLock, writeFileAtomic } from "./store.mjs";

const PROFILES = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "starter", "stores");
export const STORES = ["steam", "itch", "ios", "android", "web"];
const MAX_AGE_DAYS = 90;

const GROUPS = {
  account: "Account", lead_time: "Waiting times", build: "Build", signing: "Signing", store_art: "Pictures and video", store_text: "Texts",
  age_rating: "Age rating", ai_disclosure: "AI disclosure", privacy: "Privacy", accessibility: "Accessibility", price_and_tax: "Price and tax",
  review: "Review", after_release: "After release",
};
const WHO = {
  person_must_do: "a person, never an agent",
  agent_can_prepare: "an agent can prepare it, a person approves it",
  tool_can_check: "can be checked in the files or the store page",
};

export function loadStoreProfile(store) {
  if (!STORES.includes(store)) throw new Error(`There is no profile for the store "${store}". Use one of: ${STORES.join(", ")}.`);
  return JSON.parse(fs.readFileSync(path.join(PROFILES, `${store}.json`), "utf8"));
}

const daysBetween = (from, to) => Math.floor((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** The marks and notes that somebody made in an earlier version of the file, by entry. */
function earlierMarks(file) {
  const marks = {};
  let id = null;
  for (const line of fs.existsSync(file) ? fs.readFileSync(file, "utf8").split(/\r?\n/) : []) {
    const entry = /^- \[([ xX])\] .*<!-- ([\w-]+) -->\s*$/.exec(line);
    if (entry) {
      id = entry[2];
      marks[id] = { done: entry[1] !== " ", notes: [] };
    } else if (/^\s+- Note:/.test(line) && id) marks[id].notes.push(line);
    else if (/^\S/.test(line)) id = null;
  }
  return marks;
}

/** The newest release build and its speed, as Ludic's own records tell it. */
function releaseFacts(root) {
  const file = path.join(root, "ludic", "builds.json");
  let builds = [];
  try {
    builds = JSON.parse(fs.readFileSync(file, "utf8")).builds ?? [];
  } catch {
    // No build yet, or a broken list, which "ludic build" reports itself.
  }
  const release = builds.filter((b) => b.release).at(-1);
  const facts = [
    release
      ? `Newest release build: number ${release.number}, ${release.result}${release.uncommitted_changes ? ", from files that were not committed" : ""}.`
      : 'There is no release build yet. Make one with "ludic build --release --capture".',
  ];
  try {
    const { status, problems = [], findings = [], notes = [] } = checkPerformance(root);
    const why = [...problems, ...findings.map((f) => f.problem), ...notes];
    facts.push(`Speed against ludic/BUDGET.json: ${status}${why.length ? ` (${why.join("; ")})` : ""}.`);
  } catch (err) {
    facts.push(`Speed against ludic/BUDGET.json: not checked. ${err.message}`);
  }
  // Whether players chose this game, and any decision to go on although they did not.
  if (fs.existsSync(getStatePath(root))) facts.push(...barLines(root, loadState(root)));
  return facts;
}

function renderEntry(entry, readOn, mark) {
  const date = entry.page_date ? `page dated ${entry.page_date}, read ${readOn}` : `read ${readOn}`;
  return [
    `- [${mark?.done ? "x" : " "}] **${entry.requirement}** <!-- ${entry.id} -->`,
    ...(entry.applies_when ? [`  - Applies: ${entry.applies_when}`] : []),
    ...(entry.detail ? [`  - ${entry.detail}`] : []),
    `  - Who: ${WHO[entry.who]}. Source: [${entry.source_title}](${entry.source_url}), ${date}`,
    ...(mark?.notes ?? []),
  ].join("\n");
}

export function prepareStore(projectDir, { store, today = new Date().toISOString().slice(0, 10) } = {}) {
  const root = path.resolve(projectDir || ".");
  const profile = loadStoreProfile(store);
  if (!fs.existsSync(path.join(root, "ludic"))) throw new Error(`There is no ludic folder in ${root}. Run "ludic init" there first.`);
  const age = daysBetween(profile.read_on, today);
  const warnings = [];
  if (age > MAX_AGE_DAYS) warnings.push(`This list is ${age} days old. Stores change their rules, so open every official page before you rely on it, or update Ludic.`);
  const file = path.join(root, "ludic", "release", `${store}.md`);

  return withProjectLock(root, () => {
    const marks = earlierMarks(file);
    const always = profile.entries.filter((e) => e.required && !e.applies_when);
    const sometimes = profile.entries.filter((e) => e.required && e.applies_when);
    const optional = profile.entries.filter((e) => !e.required);
    const list = (entries) =>
      Object.entries(GROUPS).flatMap(([group, title]) => {
        const found = entries.filter((e) => e.group === group);
        return found.length ? [`### ${title}`, "", ...found.map((e) => renderEntry(e, profile.read_on, marks[e.id])), ""] : [];
      });
    const part = (title, text, entries) => (entries.length ? [`## ${title}`, "", text, "", ...list(entries)] : []);
    const lines = [
      `# Ready for ${profile.title}?`,
      "",
      `Written by \`ludic store-ready --store ${store}\`. Running it again keeps your marks and lines that start with "  - Note:".`,
      "",
      `The official pages were read on **${profile.read_on}**. This is a list of what to look up, not the rules themselves and not legal or tax advice. Open the page behind an entry before you rely on it.`,
      "",
      ...warnings.flatMap((w) => [`> **Old:** ${w}`, ""]),
      "> **A person submits.** An agent may prepare texts and files. It never creates accounts, pays, signs, answers rating or legal questions, uploads, submits or releases, and it never handles passwords, keys or certificates.",
      "",
      ...(profile.note ? [profile.note, ""] : []),
      "## What Ludic knows about the game",
      "",
      ...releaseFacts(root).map((f) => `- ${f}`),
      "",
      ...part("Always needed", "Every game in this store needs these.", always),
      ...part("Needed in some cases", "Read the line \"Applies\" first. Mark an entry when it is done, or when it does not apply to your game.", sometimes),
      ...part("Worth doing", "Not required.", optional),
    ];
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeFileAtomic(file, `${lines.join("\n").trimEnd()}\n`);
    const open = [...always, ...sometimes].filter((e) => !marks[e.id]?.done);
    return {
      store,
      file: slashed(path.relative(root, file)),
      read_on: profile.read_on,
      age_days: age,
      entries: profile.entries.length,
      open: open.length,
      open_for_a_person: open.filter((e) => e.who === "person_must_do").length,
      warnings,
    };
  });
}
