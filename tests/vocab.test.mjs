import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadVocabularyCatalog, lookupVocabulary, formatVocabulary, composeVocabPrompt, decisionQuestions, buildVocabularyIndex } from "../src/vocab.mjs";
import { handleMcpRequest } from "../src/mcp.mjs";
import { measureContextCosts } from "../src/context-cost.mjs";
import { initProject } from "../src/state.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(REPO, "bin", "ludic.mjs");

test("loadVocabularyCatalog parses all 7 domains and complete, cross-referenced VOC entries", () => {
  const catalog = loadVocabularyCatalog(REPO);
  assert.equal(catalog.handbook_id, "LUDIC-V00");
  assert.equal(catalog.domains.length, 7);
  assert.ok(catalog.concepts.length >= 80, `Expected >= 80 concepts, got ${catalog.concepts.length}`);
  assert.ok(Object.keys(catalog.feeling_map).length >= 10, "Expected feeling-first map entries");

  const ids = new Set();
  for (const c of catalog.concepts) {
    assert.match(c.id, /^VOC-\d{3}$/);
    assert.equal(ids.has(c.id), false, `Duplicate concept ID ${c.id}`);
    ids.add(c.id);
    assert.ok(c.term.length > 3, `${c.id} missing term`);
    assert.ok(c.layer.length > 3, `${c.id} missing layer`);
    assert.ok(c.meaning.length > 15, `${c.id} missing meaning`);
    assert.ok(c.player_outcome.length > 15, `${c.id} missing player_outcome`);
    assert.ok(c.fits_best.length > 10, `${c.id} missing fits_best`);
    assert.ok(c.avoid_when.length > 15, `${c.id} missing avoid_when`);
    assert.ok(c.tradeoffs.length > 15, `${c.id} missing tradeoffs`);
    assert.ok(c.epistemic_tier.length > 5, `${c.id} missing epistemic_tier`);
    assert.ok(c.how_to_evaluate.length > 15, `${c.id} missing how_to_evaluate`);
    assert.ok(c.dimensions.length >= 1, `${c.id} missing dimensions`);
    assert.ok(c.genres.length >= 1, `${c.id} missing genres`);
    assert.ok(c.stages.length >= 1, `${c.id} missing stages`);
  }

  for (const c of catalog.concepts) {
    for (const relId of c.related_ids) {
      assert.ok(ids.has(relId), `${c.id} references unknown related concept ${relId}`);
    }
  }
});

test("Scenario 1: novice describing a mechanic in plain English discovers accurate craft terms & technical aliases", () => {
  const noviceCases = [
    ["I just walked off the ledge and pressed jump and nothing happened", ["VOC-001"]],
    ["I pressed jump right before landing and it ignored me", ["VOC-002"]],
    ["I want each weapon or upgrade to be useful in different situations instead of bigger numbers", ["VOC-031"]],
    ["I want a guard to get suspicious when hearing a noise, investigate, then go back to patrolling", ["VOC-052"]],
    ["I want players to decide whether to bank their gains or risk going further", ["VOC-033"]],
    ["I want conversations to remember what the player promised", ["VOC-051"]],
    ["I want a car to slip sideways through corners like a toy", ["VOC-015"]],
    ["I want two friends to cooperate instead of doing separate chores", ["VOC-057"]],
    ["I want players to undo mistakes while experimenting in a puzzle", ["VOC-038"]],
  ];

  for (const [query, expectedTop] of noviceCases) {
    const res = lookupVocabulary(query, { repoRoot: REPO });
    assert.ok(res.matches.length >= 1, `No match for "${query}"`);
    assert.ok(
      expectedTop.includes(res.matches[0].id),
      `Expected one of ${expectedTop.join(", ")} for "${query}", got ${res.matches[0].id} (${res.matches[0].term})`
    );
  }

  // Technical rendering & craft aliases from the 345-term research intake resolve cleanly to problem clusters
  const aliasCases = [
    ["Lumen", "VOC-073"],
    ["SSAO", "VOC-074"],
    ["ReSTIR", "VOC-072"],
    ["DLSS", "VOC-079"],
    ["Nanite", "VOC-077"],
    ["Fresnel", "VOC-075"],
    ["triplanar mapping", "VOC-076"],
    ["Gerstner waves", "VOC-078"],
    ["PSO precaching", "VOC-081"],
    ["motion matching", "VOC-080"],
    ["HRTF", "VOC-070"],
    ["RVO", "VOC-054"],
    ["input randomness", "VOC-034"],
  ];

  for (const [term, expectedId] of aliasCases) {
    const res = lookupVocabulary(term, { repoRoot: REPO });
    assert.ok(res.matches.length >= 1, `No match for alias "${term}"`);
    assert.equal(res.matches[0].id, expectedId, `Expected ${expectedId} for alias "${term}", got ${res.matches[0].id}`);
  }
});

test("Scenario 2: creator who knows something feels wrong gets concepts AND cross-linked diagnostic symptoms", () => {
  const cases = [
    ["players have so much money that prices stop mattering", "VOC-044", "SYM-32"],
    ["puzzles feel like blind guessing", "VOC-036", "SYM-31"],
    ["interiors look flat and objects seem to float detached from the floor", "VOC-074", "SYM-39"],
    ["rhythm taps miss even when hit on beat", "VOC-030", "SYM-37"],
  ];

  for (const [query, expectedVoc, expectedSym] of cases) {
    const res = lookupVocabulary(query, { repoRoot: REPO });
    assert.ok(
      res.matches.slice(0, 2).some((m) => m.id === expectedVoc),
      `Expected ${expectedVoc} in top 2 for "${query}", got ${res.matches.slice(0, 2).map((m) => m.id).join(", ")}`
    );
    assert.ok(
      (res.related_symptoms || []).some((s) => s.id === expectedSym),
      `Expected related symptom ${expectedSym} for "${query}", got ${JSON.stringify(res.related_symptoms)}`
    );
  }
});

test("Scenario 3 & 4: discovering unknown possibilities and depth without complexity via explore & concept graph", () => {
  // Explore tailored opportunities for a 2D clever puzzle game
  const puzzleExplore = lookupVocabulary("", {
    explore: true,
    genre: "puzzle",
    dimension: "2d",
    feeling: "clever",
    stage: 5,
    repoRoot: REPO,
  });
  assert.equal(puzzleExplore.mode, "explore");
  assert.ok(puzzleExplore.feeling_guidance, "Should include feeling-first design questions");
  assert.ok(puzzleExplore.matches.length >= 4);
  assert.ok(
    puzzleExplore.matches.every((m) => m.dimensions.includes("2d")),
    "2D puzzle exploration must never suggest 3D-only rendering concepts"
  );
  assert.ok(
    puzzleExplore.matches.some((m) => ["VOC-035", "VOC-036", "VOC-037"].includes(m.id)),
    "Should surface puzzle/emergence/connectivity possibilities"
  );

  // Concept neighborhood discovery around Orthogonal Differentiation (depth without complexity)
  const depthGraph = lookupVocabulary("", { related: "VOC-031", repoRoot: REPO });
  assert.equal(depthGraph.mode, "related");
  const neighborIds = depthGraph.matches.map((m) => m.id);
  assert.ok(neighborIds.includes("VOC-032"), "Should connect Orthogonal Differentiation to Dominant Strategy");
  assert.ok(neighborIds.includes("VOC-042"), "Should connect Orthogonal Differentiation to Horizontal Progression");

  // Querying depth without adding rules
  const depthQuery = lookupVocabulary("one tactic beats everything how do I create depth without adding more rules", { repoRoot: REPO });
  assert.ok(
    depthQuery.matches.slice(0, 3).some((m) => m.id === "VOC-032"),
    `Expected VOC-032 in top 3, got ${depthQuery.matches.slice(0, 3).map((m) => m.id).join(", ")}`
  );
});

test("Scenario 5: flags inappropriate/counterproductive techniques for a game's context", () => {
  // Asking about 3D GI for a 2D puzzle at Stage 4 triggers explicit context caution
  const giOn2d = lookupVocabulary("global illumination", {
    dimension: "2d",
    genre: "puzzle",
    stage: 4,
    repoRoot: REPO,
  });
  assert.equal(giOn2d.matches[0].id, "VOC-073");
  assert.ok(giOn2d.matches[0].context_warning, "Should attach explicit context warning for 3D GI on a 2D Stage 4 puzzle");
  assert.match(giOn2d.matches[0].context_warning, /3D/i);
  assert.match(giOn2d.matches[0].context_warning, /Stage 8/i);

  // Asking about permadeath for a cozy game attaches context caution
  const permadeathCozy = lookupVocabulary("permadeath", { genre: "cozy", repoRoot: REPO });
  assert.equal(permadeathCozy.matches[0].id, "VOC-043");
  assert.ok(permadeathCozy.matches[0].context_warning, "Should caution against permadeath in a cozy game");

  // Exploring a 2D cozy Stage 4 game explicitly returns inapplicable guardrails
  const cozyExplore = lookupVocabulary("", {
    explore: true,
    genre: "cozy",
    dimension: "2d",
    stage: 4,
    repoRoot: REPO,
  });
  assert.ok(cozyExplore.inapplicable_guardrails.length >= 2, "Should list concrete inapplicable guardrails");
  assert.ok(
    cozyExplore.matches.every((m) => m.dimensions.includes("2d") && (m.genres.includes("all") || m.genres.includes("cozy"))),
    "Matches for 2D cozy explore should respect dimension and genre"
  );
  const formatted = formatVocabulary(cozyExplore);
  assert.ok(formatted.includes("Often suggested, likely inapplicable"));
});

test("Scenario 6: CLI, MCP ludic_vocab, tokenized handbook_lookup, and low-context progressive disclosure", async () => {
  // CLI JSON & formatted output
  const cli = spawnSync(
    process.execPath,
    [CLI, "vocab", "I want jumping to feel forgiving near ledges", "--dimension", "2d", "--json"],
    { cwd: REPO, encoding: "utf8" }
  );
  assert.equal(cli.status, 0, cli.stderr);
  const cliJson = JSON.parse(cli.stdout);
  assert.equal(cliJson.matches[0].id, "VOC-001");

  const cliDir = spawnSync(process.execPath, [CLI, "vocab"], { cwd: REPO, encoding: "utf8" });
  assert.equal(cliDir.status, 0, cliDir.stderr);
  assert.ok(cliDir.stdout.includes("LUDIC-V01"));

  // MCP ludic_vocab tool
  const mcpVocab = await handleMcpRequest({
    jsonrpc: "2.0",
    id: 10,
    method: "tools/call",
    params: {
      name: "ludic_vocab",
      arguments: { query: "weapons feel identical just bigger numbers", genre: "tactics", limit: 3 },
    },
  });
  assert.equal(mcpVocab.result.structuredContent.matches[0].id, "VOC-031");

  // MCP ludic_handbook_lookup now handles multi-word plain-English queries + vocabulary cross-hits
  const mcpLookup = await handleMcpRequest({
    jsonrpc: "2.0",
    id: 11,
    method: "tools/call",
    params: {
      name: "ludic_handbook_lookup",
      arguments: { query: "forgiving ledge jump" },
    },
  });
  assert.ok(mcpLookup.result.structuredContent.matches.length >= 1, "Multi-word handbook lookup should find docs");
  assert.equal(mcpLookup.result.structuredContent.vocabulary_matches[0].id, "VOC-001");

  // Context cost check: targeted vocabulary retrieval uses < 10% of full handbook baseline
  const costs = measureContextCosts(REPO);
  const byName = Object.fromEntries(costs.workflows.map((w) => [w.name, w.stats]));
  assert.equal(byName.vocab_targeted_lookup.missing.length, 0);
  assert.ok(
    byName.vocab_index_pick.est_tokens_chars4 < byName.full_handbook_baseline.est_tokens_chars4 * 0.1,
    `Expected the index pick (${byName.vocab_index_pick.est_tokens_chars4}) < 10% of full handbook`
  );
  assert.ok(
    byName.vocab_targeted_lookup.est_tokens_chars4 < byName.full_handbook_baseline.est_tokens_chars4 * 0.1,
    `Expected targeted vocab lookup (${byName.vocab_targeted_lookup.est_tokens_chars4}) < 10% of full handbook (${byName.full_handbook_baseline.est_tokens_chars4})`
  );
});

test("Prompt Composer: plain English -> concise copy-ready prompts, diagnose mode, misfits, zero-match, STATE auto-pull, CLI & MCP", async () => {
  // 1. Novice build prompt: concise, practitioner leads, inspect first, tunable hypotheses, tech vs human split
  const jumpPrompt = composeVocabPrompt(
    "I want jumping to feel forgiving near ledges without making the game easy",
    { genre: "platformer", dimension: "2d", repoRoot: REPO }
  );
  assert.equal(jumpPrompt.mode, "build");
  assert.ok(jumpPrompt.matched_terms.some((t) => t.id === "VOC-001"));
  assert.ok(jumpPrompt.matched_terms.some((t) => t.id === "VOC-002"));
  const wordCount = jumpPrompt.prompt_text.trim().split(/\s+/).length;
  assert.ok(wordCount < 180, `Expected concise prompt (<180 words), got ${wordCount}`);
  assert.match(jumpPrompt.prompt_text, /Coyote Time/i);
  assert.match(jumpPrompt.prompt_text, /Input Buffering/i);
  assert.match(jumpPrompt.prompt_text, /Inspect the existing/i);
  assert.match(jumpPrompt.prompt_text, /tunable hypotheses/i);
  assert.match(jumpPrompt.prompt_text, /human playtesting/i);

  // 2. Broken symptom auto-detects diagnose mode with SYM-32 + VOC-044
  const ecoPrompt = composeVocabPrompt("players have so much money that prices stop mattering", { repoRoot: REPO });
  assert.equal(ecoPrompt.mode, "diagnose");
  assert.ok(ecoPrompt.matched_terms.some((t) => t.id === "VOC-044"));
  assert.ok((ecoPrompt.related_symptoms || []).some((s) => s.id === "SYM-32"));
  assert.match(ecoPrompt.prompt_text, /SYM-32/);
  assert.match(ecoPrompt.prompt_text, /competing explanations/i);

  // 3. Context misfit guardrail embedded in prompt
  const misfitPrompt = composeVocabPrompt("add global illumination and ray tracing", {
    dimension: "2d",
    genre: "puzzle",
    stage: 4,
    repoRoot: REPO,
  });
  assert.ok(misfitPrompt.guardrails.length >= 1);
  assert.match(misfitPrompt.prompt_text, /Caution:/);
  assert.match(misfitPrompt.prompt_text, /3D/i);
  assert.match(misfitPrompt.prompt_text, /simpler alternatives/i);

  // 4. Zero-match safety: never invents jargon
  const zeroPrompt = composeVocabPrompt("make the flibbertigibbet zorkle", { repoRoot: REPO });
  assert.equal(zeroPrompt.matched_terms.length, 0);
  assert.match(zeroPrompt.prompt_text, /next ten seconds/i);
  assert.match(zeroPrompt.prompt_text, /flibbertigibbet zorkle/i);

  // 5. Auto-pull from ludic/STATE.json read-only + CLI override
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-prompt-ctx-"));
  try {
    initProject(tmpDir, { name: "Vault Garden", genre: "cozy", engine: "Godot", stage: 4 });
    const statePath = path.join(tmpDir, "ludic", "STATE.json");
    const beforeState = fs.readFileSync(statePath, "utf8");
    const beforeFiles = fs.readdirSync(path.join(tmpDir, "ludic")).sort();

    // CLI shorthand `ludic prompt` auto-pulls genre=cozy, engine=Godot, stage=4
    const cliAuto = spawnSync(
      process.execPath,
      [CLI, "prompt", "add permadeath when players fail", "--dir", tmpDir, "--json"],
      { cwd: REPO, encoding: "utf8" }
    );
    assert.equal(cliAuto.status, 0, cliAuto.stderr);
    const parsedAuto = JSON.parse(cliAuto.stdout);
    assert.equal(parsedAuto.context.pulled_from_state, true);
    assert.equal(parsedAuto.context.genre, "cozy");
    assert.equal(parsedAuto.context.engine, "Godot");
    assert.equal(parsedAuto.context.stage, 4);
    assert.ok(parsedAuto.guardrails.length >= 1, "Auto-pulled cozy genre should trigger permadeath caution");

    // Explicit flag overrides STATE.json
    const cliOverride = spawnSync(
      process.execPath,
      [CLI, "vocab", "I want jumping to feel forgiving near ledges", "--prompt", "--dir", tmpDir, "--genre", "platformer", "--dimension", "2d"],
      { cwd: REPO, encoding: "utf8" }
    );
    assert.equal(cliOverride.status, 0, cliOverride.stderr);
    // Plain stdout is pure copy-ready text (no banner headers)
    assert.ok(!cliOverride.stdout.includes("Ludic Game Design & Craft Vocabulary"));
    assert.match(cliOverride.stdout, /2D platformer/);
    assert.match(cliOverride.stdout, /Godot/);
    assert.match(cliOverride.stdout, /Coyote Time/i);

    // Strictly read-only check
    assert.equal(fs.readFileSync(statePath, "utf8"), beforeState);
    assert.deepEqual(fs.readdirSync(path.join(tmpDir, "ludic")).sort(), beforeFiles);

    // 6. MCP ludic_prompt & ludic_vocab(as_prompt: true)
    const mcpPrompt = await handleMcpRequest({
      jsonrpc: "2.0",
      id: 20,
      method: "tools/call",
      params: {
        name: "ludic_prompt",
        arguments: { query: "I want enemies to investigate noises then return to patrol", dir: tmpDir },
      },
    });
    assert.equal(mcpPrompt.result.structuredContent.matched_terms[0].id, "VOC-052");
    assert.equal(mcpPrompt.result.structuredContent.context.engine, "Godot");
    assert.match(mcpPrompt.result.structuredContent.prompt_text, /NPC Perception/i);

    const mcpVocabPrompt = await handleMcpRequest({
      jsonrpc: "2.0",
      id: 21,
      method: "tools/call",
      params: {
        name: "ludic_vocab",
        arguments: { query: "teach me what orthogonal differentiation means", as_prompt: true },
      },
    });
    assert.equal(mcpVocabPrompt.result.structuredContent.mode, "learn");
    assert.equal(mcpVocabPrompt.result.structuredContent.matched_terms[0].id, "VOC-031");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("spell entries parse their extra sections, and plain entries stay without them", () => {
  const catalog = loadVocabularyCatalog(REPO);
  const disarm = catalog.concepts.find((c) => c.id === "VOC-082");
  assert.ok(disarm.decisions.length >= 4, "Disarm should list its decisions");
  assert.ok(disarm.versions.length >= 2, "Disarm should list versions to try");
  assert.match(disarm.seen_in, /Superhot/);
  assert.ok(disarm.settings && disarm.mistakes);
  assert.ok(decisionQuestions(disarm).includes("Where does the weapon go?"));
  const coyote = catalog.concepts.find((c) => c.id === "VOC-001");
  for (const key of ["decisions", "versions", "settings", "mistakes", "seen_in"]) {
    assert.equal(coyote[key], undefined, `VOC-001 should have no ${key}`);
  }
});

test("vocab output shows spell sections for the top match, and the prompt asks the decisions first", () => {
  const text = formatVocabulary(lookupVocabulary("I want to disarm a person", { repoRoot: REPO }));
  assert.match(text, /=== VOC-082/);
  assert.match(text, /Decisions to make:/);
  assert.match(text, /Versions to try:/);
  assert.equal((text.match(/Decisions to make:/g) || []).length, 1, "only the top match prints its spell sections");

  const prompt = composeVocabPrompt("I want to disarm a person", { repoRoot: REPO }).prompt_text;
  assert.match(prompt, /If Disarm \(Ludic's VOC-082\) is really what I mean/);
  assert.match(prompt, /before building, settle these choices/);
  assert.match(prompt, /Where does the weapon go\?/);
  assert.ok(prompt.indexOf("before building") < prompt.indexOf("Build or propose"), "questions come before the build instruction");
});

// Uses a technique the atlas lacks today; if someone writes a jetpack entry, pick another uncovered one.
test("a request the vocabulary does not cover is labeled loose, not answered confidently", () => {
  const result = lookupVocabulary("a jetpack so I can fly around the level", { repoRoot: REPO });
  assert.equal(result.coverage, "weak");
  assert.match(formatVocabulary(result), /Loose match/);
});

test("the vocabulary index lists every entry on one short line, via CLI and MCP", async () => {
  const catalog = loadVocabularyCatalog(REPO);
  const index = buildVocabularyIndex({ repoRoot: REPO });
  assert.equal(index.lines.length, catalog.concepts.length);
  assert.deepEqual(index.lines.map((l) => l.slice(0, 7)), catalog.concepts.map((c) => c.id).sort());
  for (const line of index.lines) assert.ok(line.length <= 320, `Index line too long: ${line}`);
  const text = index.lines.join("\n");
  assert.ok(text.length / 4 < 6000, `Index should stay small enough to read whole (~${Math.round(text.length / 4)} tokens)`);

  const cli = spawnSync(process.execPath, [CLI, "vocab", "--index"], { cwd: REPO, encoding: "utf8" });
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /VOC-082 Disarm/);
  assert.equal(cli.stdout.split("\n").filter((l) => /^VOC-\d{3} /.test(l)).length, catalog.concepts.length);

  const mcp = await handleMcpRequest({
    jsonrpc: "2.0",
    id: 31,
    method: "tools/call",
    params: { name: "ludic_vocab", arguments: { index: true } },
  });
  assert.equal(mcp.result.structuredContent.mode, "index");
  assert.equal(mcp.result.structuredContent.lines.length, catalog.concepts.length);
});
