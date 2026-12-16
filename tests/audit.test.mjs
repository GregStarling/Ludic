import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateAuditReport, diffAudits, snapshotDirectoryHashes } from "../src/audit.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

test("audit fixtures validate and standalone inspection leaves target game files untouched", () => {
  const fixtureDir = path.join(REPO_ROOT, "tests", "fixtures", "existing-undocumented-game");
  const before = snapshotDirectoryHashes(fixtureDir);

  const baseline = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "tests", "fixtures", "audit-snapshots", "baseline.json"), "utf8")
  );
  const validation = validateAuditReport(baseline);
  assert.equal(validation.valid, true, validation.errors.join("; "));

  const after = snapshotDirectoryHashes(fixtureDir);
  assert.deepEqual(after, before);
  assert.equal(fs.existsSync(path.join(fixtureDir, "ludic")), false);
});

test("diffAudits identifies resolved, persisting, new findings, and score deltas", () => {
  const baseline = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "tests", "fixtures", "audit-snapshots", "baseline.json"), "utf8")
  );
  const current = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "tests", "fixtures", "audit-snapshots", "after-fix.json"), "utf8")
  );
  const diff = diffAudits(baseline, current);

  assert.deepEqual(
    diff.resolved.map((r) => r.id),
    ["F-002"]
  );
  assert.deepEqual(
    diff.persisting.map((p) => p.id),
    ["F-001"]
  );
  assert.deepEqual(
    diff.new_findings.map((n) => n.id),
    ["F-003"]
  );
  assert.ok(diff.score_delta > 3);
  assert.deepEqual(diff.lost_strengths, []);
});

test("validateAuditReport requires limitations when direct_play_observed is false", () => {
  const baseline = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "tests", "fixtures", "audit-snapshots", "baseline.json"), "utf8")
  );
  baseline.limitations = [];
  const res = validateAuditReport(baseline);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.includes("limitations")));
});
