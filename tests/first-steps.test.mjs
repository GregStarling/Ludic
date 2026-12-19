// Smoother first steps, from the Neon Mile trial: "ludic new" left no Git repository, so the first checkpoint was
// refused; no command recorded the hook or the riskiest assumption; agents mentioned taste-confirm only at the end.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { handleMcpRequest } from "../src/mcp.mjs";
import { makeCheckpointReady } from "../src/new-project-git.mjs";
import { initProject } from "../src/state.mjs";

const CLI = path.resolve("bin", "ludic.mjs");

function setup(t, { env: extra = {} } = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ludic-first-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const env = { ...process.env, HOME: path.join(root, "home"), LUDIC_TASTE: path.join(root, "taste.json"), LUDIC_GAPS: path.join(root, "gaps.json"), ...extra };
  for (const key of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"]) delete env[key];
  const run = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", env, input: "" });
  const git = (cwd, ...args) => spawnSync("git", args, { cwd, encoding: "utf8", env });
  return { root, run, git, game: path.join(root, "game") };
}

const startGame = (run, game, ...more) => run("new", "--dir", game, "--platform", "browser", "--taste-declined", "testing first steps", ...more);

test("ludic new starts Git and saves an untouched scaffold, so the first checkpoint works", (t) => {
  const { run, git, game } = setup(t);
  const res = startGame(run, game);
  assert.equal(res.status, 0, res.stderr);
  assert.ok(fs.existsSync(path.join(game, ".git")), "the folder is a repository");
  assert.match(res.stderr, /Started a Git repository for the project and saved checkpoint CP-\S+ \("untouched scaffold"\)/);
  for (const folder of ["moments", "playtests", "comparisons", "spend"]) {
    assert.ok(fs.existsSync(path.join(game, "ludic", folder, ".gitignore")), `ludic/${folder} keeps what testers did out of Git`);
  }
  assert.ok(fs.readFileSync(path.join(game, ".gitignore"), "utf8").includes("node_modules/"));
  assert.notEqual(git(game, "rev-parse", "--verify", "--quiet", "HEAD").status, 0, "nothing was committed on the branch");

  const list = run("checkpoint-list", "--dir", game);
  assert.equal(list.status, 0, list.stderr);
  const [first] = JSON.parse(list.stdout);
  assert.equal(first.label, "untouched scaffold");

  // What the trial needed: save before a change, change, and go back.
  const save = run("checkpoint", "--label", "before the first change", "--dir", game);
  assert.equal(save.status, 0, save.stderr);
  const gameFile = path.join(game, "game.js");
  const before = fs.readFileSync(gameFile, "utf8");
  fs.writeFileSync(gameFile, "// broken\n");
  const back = run("checkpoint-restore", first.id, "--dir", game);
  assert.equal(back.status, 0, back.stderr);
  assert.equal(fs.readFileSync(gameFile, "utf8"), before);
});

test("a game made inside a repository uses it, and does not start one of its own", (t) => {
  const { root, run, git } = setup(t);
  assert.equal(git(root, "init", "-q").status, 0);
  const game = path.join(root, "games", "night");
  const res = startGame(run, game);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(fs.existsSync(path.join(game, ".git")), false);
  assert.match(res.stderr, /^Saved checkpoint CP-\S+ \("untouched scaffold"\)/m);
  assert.equal(JSON.parse(run("checkpoint-list", "--dir", game).stdout)[0].label, "untouched scaffold");
});

test("without Git, ludic new still makes the game and says how to get checkpoints", (t) => {
  const { run, game } = setup(t, { env: { PATH: "" } });
  const res = startGame(run, game);
  assert.equal(res.status, 0, res.stderr);
  assert.ok(fs.existsSync(path.join(game, "ludic", "STATE.json")));
  assert.match(res.stderr, /No first checkpoint was saved.*Git could not be started.*git init/s);
});

test("making a project checkpoint-ready never throws, and reports what went wrong", (t) => {
  const { root } = setup(t);
  const result = makeCheckpointReady(path.join(root, "missing"));
  assert.equal(result.checkpoint, null);
  assert.ok(result.problem);
});

test("intent-set records the hook and the riskiest assumption, in STATE, VISION.md and the handoff", (t) => {
  const { run, game } = setup(t);
  assert.equal(startGame(run, game).status, 0);
  const hook = "Thread a neon night street at 200 km/h, where one clipped pole ends the run.";
  const risk = "A 50-second race against the clock is tense without a rival car.";
  const res = run("intent-set", "--hook", hook, "--riskiest", risk, "--dir", game);
  assert.equal(res.status, 0, res.stderr);
  const intent = JSON.parse(res.stdout);
  assert.equal(intent.hook, hook);
  assert.equal(intent.riskiest_assumption, risk);

  const state = JSON.parse(fs.readFileSync(path.join(game, "ludic", "STATE.json"), "utf8"));
  assert.equal(state.intent.hook, hook);
  assert.equal(state.handoff.riskiest_assumption, risk, "one copy, where the handoff reads it");
  assert.equal(state.intent.riskiest_assumption, undefined);
  assert.match(fs.readFileSync(path.join(game, "ludic", "VISION.md"), "utf8"), new RegExp(`\\*\\*One-line hook:\\*\\* ${hook.replace(/[.*]/g, "\\$&")}\\n`));
  assert.equal(run("render", "--dir", game).status, 0);
  const handoff = fs.readFileSync(path.join(game, "ludic", "HANDOFF.md"), "utf8");
  assert.ok(handoff.includes(`**Hook:** ${hook}`));
  assert.ok(handoff.includes(risk));
  assert.equal(run("check", "--dir", game).status, 0, "the saved state is still valid");

  const empty = run("intent-set", "--riskiest", " ", "--dir", game);
  assert.notEqual(empty.status, 0);
  assert.match(empty.stderr, /Name the riskiest assumption/);
});

test("a new project shows no riskiest assumption until one is named, and VISION.md's hook is read back", (t) => {
  const { root } = setup(t);
  const dir = path.join(root, "plain");
  initProject(dir, { name: "Plain", genre: "racing", platform: "browser", engine: "web", scale: "lightweight" });
  return handleMcpRequest({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "ludic_intent", arguments: { dir } } }).then((reply) => {
    const intent = JSON.parse(reply.result.content[0].text);
    assert.equal(intent.riskiest_assumption, "");
    assert.equal(intent.hook, "");
    const vision = path.join(dir, "ludic", "VISION.md");
    fs.writeFileSync(vision, fs.readFileSync(vision, "utf8").replace("_What makes this game worth trying?_", "Outrun the dawn."));
    return handleMcpRequest({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "ludic_intent", arguments: { dir } } });
  }).then((reply) => {
    assert.equal(JSON.parse(reply.result.content[0].text).hook, "Outrun the dawn.");
  });
});

test("MCP ludic_intent sets the hook and the riskiest assumption", async (t) => {
  const { root } = setup(t);
  const dir = path.join(root, "mcp");
  initProject(dir, { name: "Mcp", genre: "racing", platform: "browser", engine: "web", scale: "lightweight" });
  const tools = await handleMcpRequest({ jsonrpc: "2.0", id: 1, method: "tools/list" });
  const schema = tools.result.tools.find((tool) => tool.name === "ludic_intent").inputSchema.properties;
  assert.ok(schema.hook && schema.riskiest_assumption);
  const reply = await handleMcpRequest({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: { name: "ludic_intent", arguments: { dir, action: "set", hook: "Drift through rain.", riskiest_assumption: "Drifting is readable at night." } },
  });
  const intent = JSON.parse(reply.result.content[0].text);
  assert.equal(intent.hook, "Drift through rain.");
  assert.equal(intent.riskiest_assumption, "Drifting is readable at night.");
});

test("the Director tells agents to mention taste confirmation when they save taste, and to record hook and risk", () => {
  const skill = fs.readFileSync(path.resolve("skills", "ludic", "SKILL.md"), "utf8");
  assert.match(skill, /in the same reply that saves it, not at the end/);
  assert.match(skill, /intent-set --riskiest "\.\.\." --hook "\.\.\."/);
  assert.ok(skill.split("\n").length < 500);
});
