import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { verifyHandbookRepo } from "../src/handbook.mjs";
import { measureContextCosts } from "../src/context-cost.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

test("verifyHandbookRepo passes with zero broken links, unique IDs, and valid skill hygiene", () => {
  const res = verifyHandbookRepo(REPO_ROOT);
  assert.equal(res.valid, true, res.errors.join("\n"));
  assert.ok(res.handbookFileCount >= 35, `Expected >=35 handbook files, got ${res.handbookFileCount}`);
  assert.equal(res.uniqueIdsCount, res.handbookFileCount);
});

test("measureContextCosts demonstrates progressive disclosure savings vs full handbook", () => {
  const res = measureContextCosts(REPO_ROOT);
  const byName = Object.fromEntries(res.workflows.map((w) => [w.name, w.stats]));
  assert.ok(byName.always_loaded_skill_discovery.bytes > 100);
  assert.equal(byName.stage4_interactive_toy.missing.length, 0);
  assert.equal(byName.audit_full.missing.length, 0);
  assert.ok(
    byName.bare_ludic_orientation.est_tokens_chars4 < byName.full_handbook_baseline.est_tokens_chars4 * 0.25
  );
  assert.ok(
    byName.stage4_interactive_toy.est_tokens_chars4 < byName.full_handbook_baseline.est_tokens_chars4 * 0.35
  );
});
