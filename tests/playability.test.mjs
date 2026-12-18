import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findBrowser } from "../src/browser.mjs";
import { handleMcpRequest } from "../src/mcp.mjs";
import { verifyPlayability } from "../src/playability.mjs";
import { scaffoldToy } from "../src/scaffold.mjs";
import { initProject } from "../src/state.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(REPO, "bin", "ludic.mjs");

let skip = false;
try {
  findBrowser();
} catch (err) {
  skip = err.message;
}

function webGame(t) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-playability-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  scaffoldToy(dir, { template: "web-canvas", name: "Playable" });
  return dir;
}

const FULL_SPEC = {
  seed: 7,
  intended: {
    label: "reach-goal",
    steps: [
      { until: { state: "x", at_least: 240 }, max_frames: 300, inputs: { move: 1 } },
      { frames: 12, inputs: { move: 1, jump: 1 } },
      { until: "win", max_frames: 600, inputs: { move: 1 } },
    ],
    expect_ended_by: "win",
    expect_events: ["attempt_win"],
  },
  alternative: {
    label: "walk-away-refusal",
    steps: [{ frames: 45, inputs: { move: -1 } }],
    forbid_events: ["attempt_win"],
  },
  recovery: {
    fail_steps: [{ until: "fail", max_frames: 600, inputs: { move: 1 } }],
    recover_steps: [
      { frames: 25, inputs: {} },
      { until: { state: "x", at_least: 240 }, max_frames: 300, inputs: { move: 1 } },
      { frames: 12, inputs: { move: 1, jump: 1 } },
      { until: "win", max_frames: 600, inputs: { move: 1 } },
    ],
    expect_fail_events: ["attempt_fail"],
    expect_recover_ended_by: "win",
    expect_recover_events: ["attempt_win"],
  },
};

test("verifyPlayability passes on a genuine playable game with reproducible start, divergence, and recovery", { skip }, async (t) => {
  const dir = webGame(t);
  const res = await verifyPlayability(dir, { spec: FULL_SPEC });

  assert.equal(res.passed, true, res.problems.join("\n"));
  assert.equal(res.reproducible_start.passed, true);
  assert.equal(res.divergence.diverged, true);
  assert.equal(res.divergence.first_diverged_step, 1);
  assert.ok(res.divergence.changed_keys.includes("x"));
  assert.equal(res.recovery.passed, true);
  assert.equal(res.evidence_kind, "scripted_capture");
  assert.equal(res.human_enjoyment_verified, false);
  assert.ok(fs.existsSync(path.join(dir, res.pictures.start)));
  assert.ok(fs.existsSync(path.join(dir, res.pictures.intended)));
  assert.ok(fs.existsSync(path.join(dir, res.pictures.alternative)));
});

test("verifyPlayability catches a scripted facade that ignores player input and wins anyway", { skip }, async (t) => {
  const dir = webGame(t);
  const gamePath = path.join(dir, "game.js");
  const original = fs.readFileSync(gamePath, "utf8");
  // Replace step so player input is ignored and the hero always marches along a scripted path.
  const rigged = original.replace(
    "const events = world.step({ direction: Math.sign(move), jump: isNewJump });",
    "const events = world.step({ direction: 1, jump: player.x >= 240 && !hasWon });"
  );
  assert.notEqual(rigged, original);
  fs.writeFileSync(gamePath, rigged);

  const res = await verifyPlayability(dir, {
    spec: {
      seed: 7,
      intended: { steps: [{ frames: 40, inputs: { move: 1 } }] },
      alternative: { steps: [{ frames: 40, inputs: { move: -1 } }] },
    },
  });

  assert.equal(res.passed, false);
  assert.equal(res.divergence.diverged, false);
  assert.ok(res.problems.some((p) => p.includes("identical game states")));
});

test("verifyPlayability catches non-reproducible starting states across resets", { skip }, async (t) => {
  const dir = webGame(t);
  const gamePath = path.join(dir, "game.js");
  const original = fs.readFileSync(gamePath, "utf8");
  const dirty = original.replace(
    "function resetRun(reason) {",
    "let dirtyDrift = 0;\nfunction resetRun(reason) {\n  dirtyDrift += 17;"
  ).replace(
    "world.reset();",
    "world.reset();\n  player.x += dirtyDrift;"
  );
  assert.notEqual(dirty, original);
  fs.writeFileSync(gamePath, dirty);

  const res = await verifyPlayability(dir);
  assert.equal(res.passed, false);
  assert.equal(res.reproducible_start.passed, false);
  assert.ok(res.reproducible_start.differing_keys.includes("x"));
});

test("ludic verify-play CLI and MCP ludic_verify_play work out of the box with default probe", { skip }, async (t) => {
  const dir = webGame(t);
  const cli = spawnSync(process.execPath, [CLI, "verify-play", "--dir", dir], { cwd: REPO, encoding: "utf8" });
  assert.equal(cli.status, 0, cli.stderr);
  const parsed = JSON.parse(cli.stdout);
  assert.equal(parsed.passed, true);
  assert.equal(parsed.mode, "default_probe");
  assert.equal(parsed.divergence.diverged, true);

  const mcp = await handleMcpRequest({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: { name: "ludic_verify_play", arguments: { dir } },
  });
  assert.equal(mcp.result.structuredContent.passed, true);
  assert.equal(mcp.result.structuredContent.human_enjoyment_verified, false);
});

test("ludic run-check --kind playability records built-in web check and custom engine command", { skip }, async (t) => {
  const dir = webGame(t);
  initProject(dir, { name: "Playable" });
  const builtIn = spawnSync(process.execPath, [CLI, "run-check", "--kind", "playability", "--dir", dir], { cwd: REPO, encoding: "utf8" });
  assert.equal(builtIn.status, 0, builtIn.stderr);
  const builtInRes = JSON.parse(builtIn.stdout);
  assert.equal(builtInRes.kind, "playability");
  assert.equal(builtInRes.passed, true);
  assert.ok(fs.existsSync(path.join(dir, builtInRes.ref)));

  const custom = spawnSync(
    process.execPath,
    [CLI, "run-check", "--kind", "playability", "--dir", dir, "--", process.execPath, "-e", "process.exit(0)"],
    { cwd: REPO, encoding: "utf8" }
  );
  assert.equal(custom.status, 0, custom.stderr);
  const customRes = JSON.parse(custom.stdout);
  assert.equal(customRes.kind, "playability");
  assert.equal(customRes.passed, true);
});
