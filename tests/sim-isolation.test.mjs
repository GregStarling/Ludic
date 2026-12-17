import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { initProject } from "../src/state.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GAME = `import { WINS } from "./rules.mjs";
console.log("hello from the game");
export function createGame() {
  let done = false;
  return { getLegalActions: () => ["right"], step() { done = true; }, isDone: () => done, getResult: () => ({ won: WINS, score: 1 }) };
}`;

function startMcp(t) {
  const child = spawn(process.execPath, [path.join(ROOT, "bin", "ludic-mcp.mjs")], { stdio: ["pipe", "pipe", "inherit"] });
  t.after(() => child.kill());
  const waiting = new Map();
  readline.createInterface({ input: child.stdout }).on("line", (line) => {
    const msg = JSON.parse(line);
    waiting.get(msg.id)?.(msg);
  });
  let id = 0;
  return (method, params) =>
    new Promise((resolve) => {
      id += 1;
      waiting.set(id, resolve);
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });
}

test("one MCP session runs edited code, survives endless loops and early exits, and keeps answering", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-simiso-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = (name, text) => {
    fs.writeFileSync(path.join(dir, name), text);
    return path.join(dir, name);
  };
  const request = startMcp(t);
  const sim = (module_path, extra = {}) =>
    request("tools/call", { name: "ludic_run_sim", arguments: { module_path, runs_per_persona: 3, personas: ["greedy"], ...extra } });

  file("rules.mjs", "export const WINS = true;");
  const game = file("game.mjs", GAME);
  const first = await sim(game);
  assert.equal(first.result.structuredContent.personas.greedy.win_rate, 1);
  assert.match(first.result.structuredContent.game_output, /hello from the game/);
  file("rules.mjs", "export const WINS = false;");
  assert.equal((await sim(game)).result.structuredContent.personas.greedy.win_rate, 0);

  const loop = file("loop.mjs", "export function createGame() { for (;;) {} }");
  const stuck = sim(loop, { timeout_seconds: 1 });
  let stuckDone = false;
  stuck.then(() => (stuckDone = true));
  assert.deepEqual((await request("ping")).result, {});
  assert.equal(stuckDone, false);
  const stopped = await stuck;
  assert.equal(stopped.result.isError, true);
  assert.match(stopped.result.content[0].text, /stopped after 1 s/);

  const quits = await sim(file("quits.mjs", "export function createGame() { process.exit(3); }"));
  assert.match(quits.result.content[0].text, /exit code 3/);
  assert.match((await sim(file("empty.mjs", ""))).result.content[0].text, /must export createGame/);
  assert.deepEqual((await request("ping")).result, {});
});

test("interrupting run-check also stops the command it started", { skip: process.platform === "win32" }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-int-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  initProject(dir, { name: "Interrupt" });
  const script = "process.stdout.write(String(process.pid)); setInterval(() => {}, 1000)";
  for (const signal of ["SIGINT", "SIGQUIT", "SIGKILL"]) {
    const cli = spawn(process.execPath, [path.join(ROOT, "bin", "ludic.mjs"), "run-check", "--kind", "regression", "--dir", dir, "--", process.execPath, "-e", script]);
    const pid = Number(await new Promise((resolve) => cli.stderr.once("data", resolve)));
    cli.kill(signal);
    await waitUntil(() => isGone(pid), `the command was still running after ${signal}`);
  }
  assert.equal(fs.existsSync(path.join(dir, "ludic", "checks")), false);
});

const isGone = (pid) => {
  try {
    process.kill(pid, 0);
    return false;
  } catch {
    return true;
  }
};
async function waitUntil(check, message) {
  for (let i = 0; i < 100; i += 1) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(message);
}

function simFolder(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-simstop-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const pidFile = path.join(dir, "pid");
  return {
    dir,
    pid: () => Number(fs.existsSync(pidFile) && fs.readFileSync(pidFile, "utf8")),
    file(name, text) {
      const file = path.join(dir, name);
      fs.writeFileSync(file, `import { spawn } from "node:child_process"; import fs from "node:fs"; const PID = ${JSON.stringify(pidFile)};\n${text}`);
      return file;
    },
    run: (args, node = []) => spawnSync(process.execPath, [...node, path.join(ROOT, "bin", "ludic.mjs"), "sim", ...args], { cwd: dir, encoding: "utf8" }),
  };
}
const ONE_STEP = "let done = false; return { step() { done = true; }, isDone: () => done, getResult: () => ({ won: true, score: 1 }) };";
const HELPER = (stdio) => `const h = spawn(process.execPath, ["-e", "setTimeout(() => {}, 30000)"], { stdio: "${stdio}" }); fs.writeFileSync(PID, String(h.pid));`;

test("stopping the command in any way also stops the game", { skip: process.platform === "win32" }, async (t) => {
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGKILL"]) {
    const sim = simFolder(t);
    const game = sim.file("loop.mjs", "export function createGame() { fs.writeFileSync(PID, String(process.pid)); for (;;) {} }");
    const cli = spawn(process.execPath, [path.join(ROOT, "bin", "ludic.mjs"), "sim", game, "--timeout", "60"], { stdio: "ignore" });
    await waitUntil(sim.pid, "the game did not start");
    cli.kill(signal);
    await waitUntil(() => isGone(sim.pid()), `the game was still running after ${signal}`);
  }
});

test("programs a game starts neither delay its result nor outlive it", { skip: process.platform === "win32" }, async (t) => {
  const sim = simFolder(t);
  const started = Date.now();
  const finished = sim.run([sim.file("inherit.mjs", `export function createGame() { if (!fs.existsSync(PID)) { ${HELPER("inherit")} } ${ONE_STEP} }`), "--runs", "2"]);
  assert.equal(finished.status, 0, finished.stderr);
  assert.ok(Date.now() - started < 10_000);
  await waitUntil(() => isGone(sim.pid()), "the helper was still running");

  const stuck = sim.run([sim.file("stuck.mjs", `export function createGame() { console.log("loading level 3"); ${HELPER("ignore")} for (;;) {} }`), "--timeout", "1"]);
  assert.notEqual(stuck.status, 0);
  assert.match(stuck.stderr, /stopped after 1 s.*loading level 3/s);
  await waitUntil(() => isGone(sim.pid()), "the helper outlived the time limit");
});

test("errors in async code fail the run, anything thrown is described, and Node options reach the game", (t) => {
  const sim = simFolder(t);
  const late = sim.run([sim.file("late.mjs", "export function createGame() { let n = 0; return { async step() { n += 1; if (n === 2) throw new Error('boom in step'); }, isDone: () => n >= 3, getResult: () => ({ won: true, score: 1 }) }; }"), "--runs", "2"]);
  assert.notEqual(late.status, 0);
  assert.match(late.stderr, /boom in step/);
  for (const [thrown, shown] of [["'no path to exit'", /no path to exit/], ["null", /: null/], ["''", /an error without a description/]]) {
    const res = sim.run([sim.file("throws.mjs", `export function createGame() { return { step() { throw ${thrown}; }, isDone: () => false }; }`), "--runs", "1"]);
    assert.match(res.stdout, shown);
  }
  sim.file("setup.mjs", "globalThis.FOO = 1;");
  const game = sim.file("needs-setup.mjs", `if (FOO !== 1) throw new Error("no setup"); export function createGame() { ${ONE_STEP} }`);
  const ready = sim.run([game, "--runs", "1"], ["--import", "./setup.mjs"]);
  assert.equal(ready.status, 0, ready.stderr);
  const collects = sim.run([sim.file("gc.mjs", `export function createGame() { globalThis.gc(); ${ONE_STEP} }`), "--runs", "1"], ["--expose-gc"]);
  assert.equal(collects.status, 0, collects.stderr);
  const unlimited = sim.run([sim.file("long.mjs", "export function createGame() { let n = 0; return { step() { n += 1; }, isDone: () => n >= 700, getResult: () => ({ won: true, score: 1 }) }; }"), "--runs", "1", "--max-steps", "Infinity"]);
  assert.equal(JSON.parse(unlimited.stdout).personas.random.mean_steps, 700);
  for (const wrong of [["--runs", "0"], ["--runs", "abc"], ["--runs", "1.5"], ["--max-steps", "-1"], ["--seed", "x"]]) {
    const res = sim.run([sim.file("fine.mjs", `export function createGame() { ${ONE_STEP} }`), ...wrong]);
    assert.equal(res.status, 1, wrong.join(" "));
    assert.match(res.stderr, /must be a/);
  }
  const empty = sim.run([sim.file("empty-throw.mjs", 'throw "";')]);
  assert.match(empty.stderr, /^Error: .*without a description/m);
});
