import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { addContentItem, freezeContent } from "../src/content.mjs";
import { checkScopeCreep, listGameFiles, detectEngine, probeGameProject } from "../src/probe.mjs";
import { snapshotDirectoryHashes } from "../src/audit.mjs";
import { adoptProject, initProject } from "../src/state.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

function makeTempDir(prefix = "ludic-probe-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("probeGameProject is strictly read-only on existing-undocumented-game fixture and detects feel/retry issues", () => {
  const fixtureDir = path.join(REPO_ROOT, "tests", "fixtures", "existing-undocumented-game");
  const before = snapshotDirectoryHashes(fixtureDir);

  const report = probeGameProject(fixtureDir);
  const after = snapshotDirectoryHashes(fixtureDir);

  assert.deepEqual(after, before);
  assert.equal(report.read_only, true);
  assert.equal(report.detected.engine, "web");
  assert.ok(report.findings.some((f) => f.rule === "instant-snap-motion"));
  assert.ok(report.findings.some((f) => f.rule === "high-retry-friction"));
});

test("detectEngine identifies Godot and Unity and probe catches missing dt & unclamped shake", () => {
  const godotDir = makeTempDir("ludic-godot-");
  const unityDir = makeTempDir("ludic-unity-");
  const webDir = makeTempDir("ludic-web-");
  try {
    fs.writeFileSync(path.join(godotDir, "project.godot"), 'config_version=5\nconfig/name="G"\n');
    assert.equal(detectEngine(godotDir).engine, "godot");

    fs.mkdirSync(path.join(unityDir, "Assets", "Scripts"), { recursive: true });
    fs.writeFileSync(path.join(unityDir, "Assets", "Scripts", "Player.cs"), "void Update() { player.x += 5; }");
    const unityProbe = probeGameProject(unityDir);
    assert.equal(unityProbe.detected.engine, "unity");
    assert.ok(unityProbe.findings.some((f) => f.rule === "framerate-dependent-motion"));

    fs.writeFileSync(
      path.join(webDir, "game.js"),
      "function loop() { player.x += 4; screenShake(12); requestAnimationFrame(loop); }"
    );
    const webProbe = probeGameProject(webDir);
    assert.ok(webProbe.findings.some((f) => f.rule === "framerate-dependent-motion"));
    assert.ok(webProbe.findings.some((f) => f.rule === "unclamped-screen-shake"));
  } finally {
    fs.rmSync(godotDir, { recursive: true, force: true });
    fs.rmSync(unityDir, { recursive: true, force: true });
    fs.rmSync(webDir, { recursive: true, force: true });
  }
});

test("checkScopeCreep warns on Stage <= 4 premature auth/billing, and at Stage 8 about what is not on the content list", () => {
  const dir = makeTempDir("ludic-scope-");
  try {
    initProject(dir, { name: "Scope Toy" });
    fs.writeFileSync(path.join(dir, "auth.js"), "export function loginOAuth() {}");
    const stage1Check = checkScopeCreep(dir);
    assert.equal(stage1Check.checked, true);
    assert.ok(stage1Check.warnings.some((w) => w.category === "auth"));

    const dir8 = makeTempDir("ludic-scope8-");
    try {
      adoptProject(dir8, { stage: 8, name: "Prod Game" });
      fs.writeFileSync(path.join(dir8, "auth.js"), "export function loginOAuth() {}");
      assert.deepEqual(checkScopeCreep(dir8).warnings.map((w) => w.category), ["no_content_list", "auth"]);
      addContentItem(dir8, { title: "Sign in", tier: "must", paths: ["auth.js"] });
      freezeContent(dir8, listGameFiles(dir8));
      assert.deepEqual(checkScopeCreep(dir8).warnings, []);
    } finally {
      fs.rmSync(dir8, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
