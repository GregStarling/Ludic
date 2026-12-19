import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { composeVocabPrompt as prompt } from "../src/vocab.mjs";
import { loadSceneCatalog } from "../src/scene-prompt.mjs";
import { handleMcpRequest } from "../src/mcp.mjs";
import { initProject } from "../src/state.mjs";
import { setProjectIntent, addIntentCommitment } from "../src/intent.mjs";
import { setVerticalSlice } from "../src/vertical-slice.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const cli = (...args) => execFileSync(process.execPath, [path.join(root, "bin/ludic.mjs"), ...args], { encoding: "utf8" }).trim();
const mcp = async (name, args) => {
  const response = await handleMcpRequest({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
  assert.ok(response.result?.structuredContent, JSON.stringify(response.error || response.result?.content));
  return response.result.structuredContent;
};

test("the handbook covers all supplied captures and each assignment and target reaches a real prompt", () => {
  const { recipes, targets } = loadSceneCatalog();
  const ids = recipes.map((r) => r.id);
  for (const key of ["race", "polish", "hybrid", "bounce", "contact", "trailer", "scout", "shot", "critique", "camera", "mystery", "package", "world", "asset", "film", "loop", "still"]) {
    assert.ok(ids.includes(key), key);
  }
  for (const recipe of recipes) {
    const { prompt_text, scene } = prompt("The last ferry", { scene: recipe.id, target: "none" });
    assert.equal(scene.recipe, recipe.id);
    assert.ok(prompt_text.includes(recipe.direction), recipe.id);
    assert.ok(prompt_text.includes(recipe.evidence), recipe.id);
    assert.doesNotMatch(prompt_text, /undefined|\[object Object\]/);
  }
  const captures = new Set();
  for (const target of targets) {
    assert.ok(target.sources.length > 0 && target.captures.length > 0);
    for (const { url } of target.sources) assert.equal(new URL(url).protocol, "https:");
    for (const n of target.captures) captures.add(n);
    const text = prompt("An original setting", { scene: "world", target: target.id }).prompt_text;
    for (const property of ["study", "idea", "test"]) assert.ok(text.includes(target[property]), target.id);
  }
  const article = fs.readFileSync(path.join(root, "handbook/methods/scene-targets.md"), "utf8");
  for (const [, group] of article.matchAll(/^\| ([\d,]+) \| \[/gm)) {
    for (const n of group.split(",")) captures.add(Number(n));
  }
  assert.deepEqual([...captures].sort((a, b) => a - b), Array.from({ length: 60 }, (_, i) => i + 1));
});

test("a creator can start with an ordinary sentence and gets a concrete route in the right medium", () => {
  const request = "I want a beautiful harbor town to explore in a browser";
  const res = prompt(request);
  assert.equal(res.mode, "build");
  assert.equal(res.scene.recipe, "world");
  assert.equal(res.scene.selection, "suggested");
  assert.deepEqual(res.scene.targets.map((t) => t.id), ["harbor"]);
  assert.ok(res.prompt_text.startsWith(request));
  assert.match(res.prompt_text, /sluice/);
  assert.match(res.prompt_text, /waterline/);
  assert.match(res.prompt_text, /reverse.*recovery/);
  assert.match(res.prompt_text, /browser load.*frame times/);
  assert.match(res.prompt_text, /human playtesting/);
  assert.doesNotMatch(res.prompt_text, /gap-add|Topology|SYM-|work within/i);
  assert.deepEqual(res, prompt(request));
  const custom = prompt("I want a 3D world that actually looks like the concept art");
  assert.equal(custom.mode, "build");
  assert.match(custom.prompt_text, /creator's reference/);
  assert.doesNotMatch(custom.prompt_text, /detached|boat|SYM-/);
  assert.deepEqual(prompt("Build a beautiful harbor from my attached photo", { scene: "world", target: "none" }).scene.targets, []);
  assert.equal(prompt("I want a beautiful world in the browser").scene.targets.length, 0);
  assert.equal(prompt("I want a town that feels lived in").scene.recipe, "world");
  assert.equal(prompt("Give my browser world a sense of place").scene.recipe, "world");
  assert.equal(prompt("How do I create stunning environments in my game?").mode, "learn");
  assert.equal(prompt("Help me build a great looking 3D game").scene.recipe, "world");
  assert.match(prompt("I want a beautiful world in the browser").prompt_text, /two sentences/);
  assert.equal(prompt("Make an immersive rainy city").scene.targets[0].id, "storm");
  assert.equal(prompt("Build a beautiful 3D racing game in a browser").scene.recipe, "race");
  assert.equal(prompt("A 3D film about a beautiful harbor").scene.output, "film");
  assert.equal(prompt("I want a beautiful browser world", { engine: "Godot" }).prompt_text.includes("Three.js"), false);
});

test("ordinary mechanics, explicit formats and nonvisual problems stay on the vocabulary path", () => {
  for (const q of ["jumping near ledges feels unfair", "build an open world inventory system", "make 3D city NPCs use pathfinding", "3D camera keeps clipping", "make a beautiful 2D world", "my object pool stutters"]) {
    assert.deepEqual(prompt(q), prompt(q, { scene: "off" }), q);
    assert.equal(prompt(q).scene, undefined);
  }
  assert.equal(prompt("Build a beautiful browser world", { dimension: "2d" }).scene, undefined);
  const adapted = prompt("Build a beautiful browser world", { dimension: "2d", scene: "world" });
  assert.match(adapted.prompt_text, /Preserve the 2D format/);
  assert.doesNotMatch(adapted.prompt_text, /Three.js/);
  assert.equal(prompt("My 3D world looks flat", { scene: "off" }).scene, undefined);
});

test("scene complaints produce targeted experiments instead of generic world building", () => {
  for (const [q, key, expected] of [
    ["My browser game looks like a bunch of blocks", "boxes", /doorway/],
    ["My game looks like blocks", "boxes", /doorway/],
    ["My town feels empty", "empty", /arrival/],
    ["My 3D world looks plastic", "plastic", /highlights/],
    ["I get lost in the city", "lost", /landmark/],
    ["My scene only looks good from the start", "reverse", /parallax/],
    ["My browser game stutters when I turn", "stutter", /assets are warm/],
    ["The harbor looks flat", "flat", /grayscale/],
    ["My village looks repetitive", "repetition", /working yard/],
  ]) {
    const p = prompt(q);
    assert.equal(p.mode, "diagnose", q);
    assert.equal(p.scene.issue.id, key, q);
    assert.match(p.prompt_text, expected);
    assert.match(p.prompt_text, /read-only/);
    assert.doesNotMatch(p.prompt_text, /Build one playable route/);
  }
  for (const [q, mode] of [["Review this street", "audit"], ["Explain this view", "learn"], ["Why is the harbor flat?", "diagnose"]]) {
    const p = prompt(q, { scene: "world", target: "harbor" });
    assert.equal(p.mode, mode);
    assert.match(p.prompt_text, /read-only|without editing/);
    assert.doesNotMatch(p.prompt_text, /Build one playable route|Share a playable/);
  }
});

test("CLI and MCP aliases share the atlas and preserve project intent, explicit choices and a last-line work budget", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-world-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  initProject(dir, { name: "Market", platform: "browser", stage: 4, engine: "Godot", genre: "adventure" });
  setProjectIntent(dir, { player_experience: "relief", not_this_game: ["No minimap"] });
  addIntentCommitment(dir, { title: "Silent arrival", statement: "Let footsteps lead us home" });
  setVerticalSlice(dir, { name: "Pier", invariants: ["weathered rails"], variation_axes: ["view height"] });
  const snapshot = () => Object.fromEntries(fs.readdirSync(path.join(dir, "ludic"), { withFileTypes: true })
    .filter((d) => d.isFile()).map((d) => [d.name, fs.readFileSync(path.join(dir, "ludic", d.name), "utf8")]));
  const before = snapshot();
  const query = "Build a beautiful city and add a minimap";
  const args = { query, scene: "world", dir, minutes: 90, target: "street,harbor", platform: "browser" };
  const flags = [query, "--dir", dir, "--scene", "world", "--target", args.target, "--platform", "browser", "--minutes", "90"];
  const result = JSON.parse(cli("prompt", ...flags, "--json"));
  assert.deepEqual(result, await mcp("ludic_prompt", args));
  assert.deepEqual(result, await mcp("ludic_vocab", { ...args, as_prompt: true }));
  assert.equal(result.prompt_text, cli("vocab", ...flags, "--prompt"));
  assert.deepEqual(result.scene.targets.map((item) => item.id), ["street", "harbor"]);
  assert.equal(result.scene.selection, "explicit");
  assert.match(result.prompt_text, /Godot.*browser.*Stage 4.*relief/);
  assert.match(result.prompt_text, /Silent arrival/);
  assert.match(result.prompt_text, /Tradeoff check/);
  assert.match(result.prompt_text, /Pier.*weathered rails/);
  assert.match(result.prompt_text, /blockout/);
  assert.match(result.prompt_text.split("\n").at(-1), /90 minutes/);
  assert.deepEqual(snapshot(), before);
  assert.deepEqual(JSON.parse(cli("prompt", "--scene", "list", "--json")), await mcp("ludic_prompt", { scene: "list" }));
  assert.match(cli("prompt", "--scene", "list"), /world.*playable route/);
});

test("invalid requests surface useful errors and a changed atlas drives composition directly", (t) => {
  for (const opts of [{ scene: "wrong" }, { target: "fake" }, { target: "harbor,harbor" }, { target: "lens,alley,street" }, { minutes: "0" }, { minutes: -1 }, { minutes: 1.1 }, { scene: "off", target: "lens" }]) {
    assert.throws(() => prompt("a waterfront", opts), /scene|target|minutes/i);
  }
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-atlas-"));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const rel = "handbook/methods/scene-targets.md";
  const dest = path.join(temp, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const md = fs.readFileSync(path.join(root, rel), "utf8");
  fs.writeFileSync(dest, md.replace("A near rail", "A distinctive copper rail"));
  assert.match(prompt("a waterfront", { target: "harbor", repoRoot: temp }).prompt_text, /distinctive copper/);
  fs.writeFileSync(dest, md.replace("| street |", "| harbor |"));
  assert.throws(() => loadSceneCatalog(temp), /duplicate/);
});

test("a journey keeps the creator's intermediate discoveries and destination in travel order", async () => {
  const query = "Build me a beautiful coastal European town in a browser. I want to wander through narrow streets, discover little shops and eventually reach the harbor at sunset.";
  const run = prompt(query, { stage: 1, platform: "browser" });
  const ids = (p) => p.scene.targets.map((t) => t.id);
  assert.deepEqual(ids(run), ["street", "harbor"]);
  assert.equal(run.scene.journey, true);
  assert.ok(run.prompt_text.startsWith(query));
  assert.match(run.prompt_text, /Cover the signs/);
  assert.match(run.prompt_text, /player controls.*close discovery.*arrival/);
  assert.doesNotMatch(run.prompt_text, /sluice|delivery cart|rest in blockout/);
  assert.deepEqual(ids(prompt("Explore a world from the docks to the old town")), ["harbor", "street"]);
  assert.deepEqual(ids(prompt("Wander through an alley before entering a swimming pool")), ["alley", "pool"]);
  assert.deepEqual(ids(prompt("Explore a street that leads to the clock tower")), ["street"]);
  assert.deepEqual(ids(prompt(query, { target: "pool" })), ["pool"]);
  for (const p of [prompt(query, { target: "none" }), prompt(query + " Use my screenshot.")]) {
    assert.deepEqual(ids(p), []);
    assert.doesNotMatch(p.prompt_text, /sluice|Propose a place/);
  }
  for (const mode of ["audit", "diagnose", "learn"]) {
    assert.doesNotMatch(prompt(query, { mode }).prompt_text, /Reach each stop|after improving/);
  }
  assert.equal(prompt(query, { scene: "off" }).scene, undefined);
  const cliResult = JSON.parse(cli("prompt", query, "--json"));
  assert.deepEqual(cliResult, await mcp("ludic_prompt", { query }));
  assert.deepEqual(ids(cliResult), ["street", "harbor"]);
});
