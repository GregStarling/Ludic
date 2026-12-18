import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { diagnoseSymptom, formatDiagnosis, loadDiagnosticGuide } from "../src/diagnose.mjs";
import { handleMcpRequest } from "../src/mcp.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(REPO, "bin", "ludic.mjs");

test("loadDiagnosticGuide parses all 16 disciplines and complete symptom entries from handbook", () => {
  const guide = loadDiagnosticGuide(REPO);
  assert.equal(guide.handbook_id, "LUDIC-M13");
  assert.equal(guide.disciplines.length, 16);
  assert.ok(guide.symptoms.length >= 40, `Expected >= 40 symptoms, got ${guide.symptoms.length}`);

  for (const sym of guide.symptoms) {
    assert.match(sym.id, /^SYM-\d{2}$/);
    assert.ok(sym.symptom.length > 5, `${sym.id} missing symptom`);
    assert.ok(sym.also_sounds_like.length > 3, `${sym.id} missing also_sounds_like`);
    assert.ok(sym.craft_vocabulary.length > 10, `${sym.id} missing craft_vocabulary`);
    assert.ok(sym.competing_root_causes.length > 10, `${sym.id} missing competing_root_causes`);
    assert.ok(sym.diagnostic_questions.length > 10, `${sym.id} missing diagnostic_questions`);
    assert.ok(sym.cheapest_experiment.length > 10, `${sym.id} missing cheapest_experiment`);
    assert.ok(sym.remedies_and_tradeoffs.length > 10, `${sym.id} missing remedies_and_tradeoffs`);
    assert.ok(sym.how_to_verify.length > 10, `${sym.id} missing how_to_verify`);
  }
});

test("diagnoseSymptom maps plain-English novice descriptions to accurate craft entries", () => {
  const cases = [
    ["the jump feels floaty", "SYM-04"],
    ["town looks like a miniature model", "SYM-14"],
    ["character slides on ice", "SYM-05"],
    ["hero feet skate across the ground", "SYM-09"],
    ["players keep missing the exit", "SYM-16"],
    ["wet stone looks like plastic", "SYM-23"],
    ["every sound is present yet the scene feels dead", "SYM-25"],
    ["works on my machine fails on tester pc", "SYM-29"],
    ["looks amazing in clips but isn't actually playable", "SYM-30"],
    ["puzzles feel like blind guessing", "SYM-31"],
    ["players have so much money prices stop mattering", "SYM-32"],
    ["progression feels like a boring grind", "SYM-33"],
    ["story choices feel hollow and forgotten", "SYM-34"],
    ["enemies feel omniscient and NPCs clump in doorways", "SYM-35"],
    ["online player movement looks jumpy", "SYM-36"],
    ["rhythm taps miss even when hit on beat", "SYM-37"],
    ["players can't distinguish colors or struggle with holds", "SYM-38"],
    ["interiors look flat and objects float detached from the floor", "SYM-39"],
    ["distant geometry pops in suddenly and terrain repeats visibly", "SYM-40"],
  ];

  for (const [query, expectedId] of cases) {
    const res = diagnoseSymptom(query, { repoRoot: REPO });
    assert.ok(res.matches.length >= 1, `No match for "${query}"`);
    assert.equal(res.matches[0].id, expectedId, `Expected ${expectedId} for "${query}", got ${res.matches[0].id}`);
  }
});

test("diagnose supports exact ID lookup, formatting, CLI --json, and MCP ludic_diagnose", async () => {
  const byId = diagnoseSymptom("", { id: "SYM-12", repoRoot: REPO });
  assert.equal(byId.matches.length, 1);
  assert.ok(formatDiagnosis(byId).includes("Hitstop"));

  const dirList = diagnoseSymptom("", { repoRoot: REPO });
  assert.ok(dirList.directory.length >= 28);

  const cli = spawnSync(process.execPath, [CLI, "diagnose", "jump feels floaty", "--json"], { cwd: REPO, encoding: "utf8" });
  assert.equal(cli.status, 0, cli.stderr);
  const parsed = JSON.parse(cli.stdout);
  assert.equal(parsed.matches[0].id, "SYM-04");

  const mcp = await handleMcpRequest({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "ludic_diagnose", arguments: { query: "mixels blurry pixel art" } },
  });
  assert.equal(mcp.result.structuredContent.matches[0].id, "SYM-24");
});
