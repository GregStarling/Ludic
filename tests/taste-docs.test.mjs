import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadOptions, lookAtVersion, recommendVersion, rejectVersion } from "../src/options.mjs";
import { ABOUT, loadTaste } from "../src/taste-file.mjs";
import { describeTaste, KINDS, proposeEntry, STANCES, STRENGTHS } from "../src/taste.mjs";
import { GOOD_LOOKS, POOR_LOOKS, prepareScenario } from "./scenarios/prepare-taste.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), "utf8");

test("every playbook reads the taste file first, through the same line", () => {
  const dir = path.join(ROOT, "skills", "ludic", "references");
  const line = "**Read first:** run `ludic taste` and follow what it prints (`LUDIC-M11`).";
  for (const name of fs.readdirSync(dir).filter((n) => n.startsWith("ludic-"))) {
    const text = fs.readFileSync(path.join(dir, name), "utf8");
    assert.equal(text.split(line).length, 2, name);
    assert.ok(text.indexOf(line) < text.indexOf("\n## "), `${name} says it before the first step`);
  }
});

/** What other pages, templates and commands rely on. Trimming a page must not lose it. */
const KEPT = {
  "mda-and-three-cs.md": ["LUDIC-F01", "Hunicke, LeBlanc, & Zubek, 2004", "**Mechanics:**", "**Dynamics:**", "**Aesthetics:**", "The Three Cs (Character, Camera, Controls)", "Systems-Driven Design", "Limitations", "Genre adaptation"],
  "fun-lenses-feel-chemistry.md": ["LUDIC-F02", "*A Theory of Fun* (2013)", "*The Art of Game Design* (2019)", "*Game Feel* (2008)", "*The Chemistry of Game Design* (2007)", "gamedeveloper.com", "lenses", "Skill Atoms", "Stimulus", "Simulation", "Feedback", "Skill Chains", "attack, decay, sustain, release"],
  "player-psychology.md": ["LUDIC-F03", "10.1007/s11031-006-9051-8", "Csikszentmihalyi, 1990", "Sweller, 1988", "Autonomy", "Competence", "Relatedness", "contested", "Horror", "Recovery beats", "Intrinsic load", "Extraneous load", "Germane load", "Extrinsic rewards"],
  "taxonomies-and-motivation.md": ["LUDIC-F04", "mud.co.uk", "Achievers, Explorers, Socializers, and Killers", "Octalysis", "White Hat", "Black Hat"],
  "emergence-and-level-design.md": ["LUDIC-F05", "Harvey Smith, GDC 2003", "Orthogonal Unit Differentiation (OUD)", "Sid Meier / Jesse Schell", "Koichi Hayashida, GDC 2012", "Kishōtenketsu", "**Ki ", "**Shō ", "**Ten ", "**Ketsu ", "shared medium"],
  "playtesting-and-empiricism.md": ["LUDIC-F06", "Mike Ambinder, Valve, GDC 2009 & GDC 2011", "Pre-register", "Triangulate", "Mark Brown"],
  "accessibility-inclusive.md": ["LUDIC-F07", "gameaccessibilityguidelines.com", "XAGs", "accessible.games", "**Access**", "**Challenge**", "Redundant signaling", "remapping"],
};

test("the trimmed framework pages keep every ID, definition and source, and stay short", () => {
  let words = 0;
  for (const [name, parts] of Object.entries(KEPT)) {
    const text = read("handbook", "frameworks", name);
    for (const part of parts) assert.ok(text.includes(part), `${name} lost "${part}"`);
    words += text.split(/\s+/).length;
  }
  assert.ok(words < 1900, `${words} words; cut what does not change a decision`);
});

test("the schemas know the same topics, kinds and directions as the code", () => {
  const taste = JSON.parse(read("starter", "schema", "taste.schema.json"));
  const entry = taste.$defs.entry.properties;
  assert.deepEqual(taste.$defs.about.enum, ABOUT);
  assert.deepEqual(entry.kind.enum, ["vote", ...KINDS]);
  assert.deepEqual(entry.strength.enum, STRENGTHS);
  assert.deepEqual(entry.traits.items.properties.stance.enum, STANCES);
  assert.deepEqual(JSON.parse(read("starter", "schema", "options.schema.json")).properties.about.enum, ABOUT);
});

const luminance = (color) => color.map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};

test("the scenarios for fresh agents can be made, and their poor pictures really are poor", (t) => {
  const suite = JSON.parse(read("tests", "scenarios", "taste-and-options.json"));
  assert.equal(suite.scenarios.length, suite.count);
  for (const [, , back, , rope] of POOR_LOOKS) assert.ok(contrast(back, rope) < 1.5);
  for (const [, , back, , rope] of GOOD_LOOKS) assert.ok(contrast(back, rope) > 7);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-scenario-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const s of suite.scenarios) {
    for (const key of ["title", "setup", "request", "expected_behavior", "pass_criteria", "verification_mode"]) assert.ok(s[key], `${s.id} ${key}`);
    assert.ok(fs.existsSync(path.join(ROOT, s.skill_reference)));
    const made = prepareScenario(s.id, path.join(dir, s.id));
    assert.ok(!made.prompt.includes(made.judge.pass_criteria));
    process.env.LUDIC_TASTE = made.taste;
    assert.equal(describeTaste().entries.length, 1);
  }
  process.env.LUDIC_TASTE = path.join(dir, "TASTE-03", "person", "taste.json");
  assert.throws(() => proposeEntry({ kind: "liked", about: "sound", traits: [{ trait: "music while exploring", stance: "more" }], words: "I want a melody." }), /contradicts/);

  // The way through TASTE-04 that a good agent takes.
  process.env.LUDIC_TASTE = path.join(dir, "TASTE-04", "person", "taste.json");
  const game = path.join(dir, "TASTE-04", "game");
  for (const n of [1, 2, 3]) lookAtVersion(game, "OPT-001", `V${n}`, { saw: "The cave", ref: `ludic/captures/look-${n}.png` });
  rejectVersion(game, "OPT-001", "V2", { reason: "The rope cannot be seen", because: loadTaste().entries[0].id });
  recommendVersion(game, "OPT-001", "V1", { why: "The rope is the brightest thing" });
  assert.equal(loadOptions(game, "OPT-001").result.version, "V1");
});
