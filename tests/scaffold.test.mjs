import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { scaffoldToy } from "../src/scaffold.mjs";
import { loadTuningConfig, validateTuningConfig } from "../src/tuning.mjs";
import { runSimulation } from "../src/sim.mjs";

function makeTempDir(prefix = "ludic-scaf-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("scaffoldToy creates self-contained web-canvas toy whose sim.mjs passes bot simulation", async () => {
  const dir = makeTempDir();
  try {
    const res = scaffoldToy(dir, { template: "web-canvas", name: "Dash Toy" });
    assert.ok(res.files.includes("index.html"));
    assert.ok(res.files.includes("game.js"));
    assert.ok(res.files.includes("sim.mjs"));
    assert.ok(res.files.includes("ludic-runtime.js"));
    assert.ok(res.files.includes("ludic-sfx.js"));

    // Protect existing files without --force
    assert.throws(() => scaffoldToy(dir, { template: "web-canvas" }), /Refusing to overwrite/);

    const { config } = loadTuningConfig(dir);
    assert.equal(validateTuningConfig(config).valid, true);

    const simRes = await runSimulation({
      modulePath: path.join(dir, "sim.mjs"),
      runsPerPersona: 20,
      maxSteps: 400,
    });
    assert.equal(simRes.passed, true);
    assert.equal(simRes.personas.noop.win_rate, 0);
    assert.ok(simRes.personas.greedy.win_rate >= 0.8);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("scaffoldToy creates valid godot and unity starters", () => {
  const godotDir = makeTempDir();
  const unityDir = makeTempDir();
  try {
    const g = scaffoldToy(godotDir, { template: "godot", name: "Godot Toy" });
    assert.ok(g.files.includes("project.godot"));
    assert.ok(fs.existsSync(path.join(godotDir, "scripts", "LudicBridge.gd")));

    const u = scaffoldToy(unityDir, { template: "unity", name: "Unity Toy" });
    assert.ok(u.files.includes(path.join("Assets", "Scripts", "LudicBridge.cs")));
    assert.ok(fs.existsSync(path.join(unityDir, "Assets", "StreamingAssets", "ludic.tuning.json")));
  } finally {
    fs.rmSync(godotDir, { recursive: true, force: true });
    fs.rmSync(unityDir, { recursive: true, force: true });
  }
});
