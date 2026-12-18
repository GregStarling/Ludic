import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  initProject,
  adoptProject,
  loadState,
  updateCriterion,
  advanceStage,
  revisitStage,
  addExperiment,
  addBacklogItem,
  checkDrift,
} from "../src/state.mjs";
import { maya, watched, writeTestBar } from "./people.mjs";

function makeTempDir(prefix = "ludic-state-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("initProject is safe, idempotent, and preserves existing docs and edits", () => {
  const dir = makeTempDir();
  try {
    fs.writeFileSync(path.join(dir, "README.md"), "# User Game\nDo not touch.\n");
    const first = initProject(dir, { name: "Ripple", genre: "puzzle" });
    assert.equal(first.report.alreadyInitialized, false);
    assert.ok(fs.existsSync(path.join(dir, "ludic", "STATE.json")));
    assert.ok(fs.existsSync(path.join(dir, "ludic", "PROGRESS.md")));
    assert.ok(fs.existsSync(path.join(dir, "ludic", "HANDOFF.md")));
    assert.ok(fs.existsSync(path.join(dir, "ludic", "BACKLOG.md")));

    // User edits VISION.md
    const visionPath = path.join(dir, "ludic", "VISION.md");
    fs.appendFileSync(visionPath, "\nCustom user paragraph.\n");

    const second = initProject(dir, { name: "ShouldNotOverwrite", genre: "action" });
    assert.equal(second.report.alreadyInitialized, true);
    assert.equal(loadState(dir).project.name, "Ripple");
    assert.ok(fs.readFileSync(visionPath, "utf8").includes("Custom user paragraph."));
    assert.equal(fs.readFileSync(path.join(dir, "README.md"), "utf8"), "# User Game\nDo not touch.\n");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("human_only criteria block AI/automated completion and allow verified human evidence", () => {
  const dir = makeTempDir();
  try {
    adoptProject(dir, { stage: 4, name: "Toy Test" });

    assert.throws(() => {
      updateCriterion(dir, 4, "S04-C4", {
        status: "complete",
        evidence_type: "ai_design",
        observer: "AI Agent",
        summary: "Looks fun in code",
      });
    }, /human_only/);

    assert.throws(() => {
      updateCriterion(dir, 4, "S04-C4", {
        status: "complete",
        evidence_type: "human_playtest",
        observer: "",
        summary: "Played well",
      });
    }, /observer/);

    const claim = {
      status: "complete",
      evidence_type: "human_playtest",
      observer: "Maya",
      date: "2026-12-16",
      summary: "4 testers played voluntarily for 5 minutes without objectives.",
    };
    assert.throws(() => updateCriterion(dir, 4, "S04-C4", { ...claim, ref: "ludic/PLAYTESTS.md", confirmation: maya() }), /needs a playtest with real people/);
    const ref = watched(dir);
    assert.throws(() => updateCriterion(dir, 4, "S04-C4", { ...claim, ref }), /Only a person can do this/);
    const { criterion } = updateCriterion(dir, 4, "S04-C4", { ...claim, ref, confirmation: maya() });
    assert.equal(criterion.status, "complete");
    assert.equal(criterion.confirmed.name, "Maya");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("advanceStage blocks missing required evidence and supports explicit user override", () => {
  const dir = makeTempDir();
  try {
    initProject(dir, { name: "Gate Test", scale: "lightweight" });

    assert.throws(() => advanceStage(dir), /missing verified evidence/);

    // Complete Stage 1 lightweight required criteria (S01-C1, S01-C3, S01-C4)
    for (const id of ["S01-C1", "S01-C3", "S01-C4"]) {
      updateCriterion(dir, 1, id, {
        status: "complete",
        evidence_type: "document",
        observer: "Greg",
        summary: "Documented in VISION.md",
        ref: "ludic/VISION.md",
      });
    }
    const afterAdvance = advanceStage(dir, { reason: "Discovery validated" });
    assert.equal(afterAdvance.lifecycle.current_stage, 2);

    // Jump to Stage 4 via adopt, write a Bar, and test explicit criterion override
    const dir2 = makeTempDir();
    try {
      adoptProject(dir2, { stage: 4, name: "Override Test", scale: "lightweight" });
      writeTestBar(dir2, { returns: undefined });
      assert.throws(() => advanceStage(dir2, { override: true }), /rationale/);

      const overridden = advanceStage(dir2, {
        override: true,
        rationale: "Solo artistic experiment skipping external human gate",
        authorizedBy: "Greg",
      });
      assert.equal(overridden.lifecycle.current_stage, 5);
      assert.equal(overridden.overrides.length, 1);
      // Verify S04-C4 was NOT fabricated as complete
      const s4c4 = overridden.stages["4"].criteria.find((c) => c.id === "S04-C4");
      assert.equal(s4c4.status, "awaiting_human");
    } finally {
      fs.rmSync(dir2, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("revisitStage, experiment, backlog, and checkDrift work coherently", () => {
  const dir = makeTempDir();
  try {
    adoptProject(dir, { stage: 7, name: "Ashfall" });
    addExperiment(dir, { hypothesis: "Sightline preview reduces confusion", outcome: "passed", decision: "adopt" });
    addBacklogItem(dir, { title: "Photo mode", target_stage: 8 });
    const revisited = revisitStage(dir, 3, "Playtesters missed threat lines.");
    assert.equal(revisited.lifecycle.current_stage, 3);
    assert.equal(revisited.stages["3"].status, "revisited");

    const driftClean = checkDrift(dir);
    assert.equal(driftClean.clean, true);

    fs.rmSync(path.join(dir, "ludic", "HANDOFF.md"));
    const driftMissing = checkDrift(dir);
    assert.equal(driftMissing.clean, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
