import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  diffVariants,
  initTuningConfig,
  loadTuningConfig,
  promoteVariant,
  validateTuningConfig,
} from "../src/tuning.mjs";
import { initProject, loadState } from "../src/state.mjs";

function makeTempDir(prefix = "ludic-tuning-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("initTuningConfig creates valid config, preserves existing, and validates bounds", () => {
  const dir = makeTempDir();
  try {
    const first = initTuningConfig(dir, { genre: "action", game: "Dasher" });
    assert.equal(first.created, true);
    assert.equal(first.config.game, "Dasher");
    assert.equal(validateTuningConfig(first.config).valid, true);

    const second = initTuningConfig(dir, { genre: "puzzle", game: "ShouldNotOverwrite" });
    assert.equal(second.preserved, true);
    assert.equal(second.config.game, "Dasher");

    // Reject out-of-bounds and undeclared variant params
    const bad = JSON.parse(JSON.stringify(first.config));
    bad.variants.A.moveSpeed = 99999;
    bad.variants.A.nonExistent = 10;
    const res = validateTuningConfig(bad);
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => e.includes("outside")));
    assert.ok(res.errors.some((e) => e.includes("undeclared")));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("diffVariants and promoteVariant update defaults and log decision in STATE.json", () => {
  const dir = makeTempDir();
  try {
    initProject(dir, { name: "Dasher", genre: "action" });
    initTuningConfig(dir, { genre: "action", game: "Dasher" });

    const { config } = loadTuningConfig(dir);
    const diff = diffVariants(config, "default", "B");
    assert.ok(diff.changed_count > 0);
    assert.ok(diff.changes.some((c) => c.key === "hitstopMs" && c.to === 70));

    const promo = promoteVariant(dir, "B", {
      rationale: "Players preferred heavier hitstop in blind test",
      experimentId: "EXP-001",
    });
    assert.equal(promo.promoted_variant, "B");
    assert.equal(promo.config.active_variant, "default");
    assert.equal(promo.config.params.hitstopMs.default, 70);

    const state = loadState(dir);
    assert.equal(state.decisions.length, 1);
    assert.ok(state.decisions[0].title.includes('variant "B"'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
