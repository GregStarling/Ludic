import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadVocabularyCatalog } from "../src/vocab.mjs";
import { FLOOR_PATH, loadIntents, measureSpellbook } from "./spellbook.mjs";

test("spellbook test set is well formed and names only real vocabulary entries", () => {
  const intents = loadIntents();
  const ids = new Set(loadVocabularyCatalog().concepts.map((c) => c.id));
  const seen = new Set();
  assert.ok(intents.items.length >= 100, "Expected at least 100 requests");
  for (const item of intents.items) {
    const key = item.says.trim().toLowerCase();
    assert.equal(seen.has(key), false, `Duplicate request: "${item.says}"`);
    seen.add(key);
    assert.ok(item.kind in intents.kinds, `Unknown kind "${item.kind}" for "${item.says}"`);
    assert.notEqual(Boolean(item.gap), Array.isArray(item.accept), `"${item.says}" needs exactly one of accept or gap`);
    for (const id of item.accept || []) assert.ok(ids.has(id), `"${item.says}" accepts unknown entry ${id}`);
  }
});

test("every request the spellbook handled when the floor was saved is still handled", () => {
  const floor = JSON.parse(fs.readFileSync(FLOOR_PATH, "utf8"));
  const now = new Map(measureSpellbook().rows.map((r) => [r.says, r]));
  const lost = floor.handled.filter((says) => now.has(says) && !now.get(says).handled);
  assert.deepEqual(lost, [], "These requests used to find the right entry and no longer do. Run `npm run measure-spellbook` to see what they get now.");
});
