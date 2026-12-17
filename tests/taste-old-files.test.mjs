import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { addPair, lockGuess, startTest } from "../src/taste-test.mjs";
import { linkPlayer, readVotes } from "../src/taste.mjs";
import { loadTaste, tasteFile } from "../src/taste-file.mjs";

const PERSON = { name: "Sam", at: "2026-12-01T10:00:00.000Z", via: "terminal" };

test("a taste file in which earlier code moved complete_at still counts honest votes cast after the test was first full", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-old-taste-"));
  const before = process.env.LUDIC_TASTE;
  process.env.LUDIC_TASTE = path.join(dir, "taste.json");
  t.after(() => {
    process.env.LUDIC_TASTE = before;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const votes = (name, list) => {
    const file = path.join(dir, `${name}.json`);
    const sessions = list.map(([at, n], i) => ({
      session_id: `${name}-${i}`, tester: "P-7K3QX9", tester_confirmed_at: at, started_at: at,
      tuning: [{ t_ms: 0, variant: `A${n}`, values: { gravity: 900 + n } }, { t_ms: 1, variant: `B${n}`, values: { gravity: 1400 + n } }],
      events: [{ type: "blind_ab_vote", t_ms: 10, chosen_variant: `B${n}`, slot1_variant: `A${n}`, slot2_variant: `B${n}` }],
    }));
    fs.writeFileSync(file, JSON.stringify({ schema_version: "1.2.0", source: "human", game: "Rope Cave", sessions }));
    return file;
  };
  const pair = (n, now) => addPair({ a: { text: `Fall ${n} long`, variant: `A${n}`, values: { gravity: 900 + n } }, b: { text: `Fall ${n} short`, variant: `B${n}`, values: { gravity: 1400 + n } }, about: "feel", project: "Rope Cave", now }).pair;
  linkPlayer("P-7K3QX9", PERSON);
  startTest({ pairs: 5, agent: "opus", now: "2026-12-01T00:00:00.000Z" });
  for (let n = 1; n <= 5; n += 1) lockGuess(pair(n, "2026-12-01T00:00:00.000Z").id, { choice: 1, now: "2026-12-01T01:00:00.000Z" });
  // A vote from before the guesses takes pair 1 out, and pair 6 replaces it on 5 December.
  readVotes([votes("early", [["2026-11-30T09:00:00.000Z", 1]])], { project: "Rope Cave" });
  lockGuess(pair(6, "2026-12-05T00:00:00.000Z").id, { choice: 1, now: "2026-12-05T01:00:00.000Z" });
  // The earlier code moved complete_at to the time of the replacement.
  const data = JSON.parse(fs.readFileSync(tasteFile(), "utf8"));
  data.tests[0].complete_at = "2026-12-05T00:00:00.000Z";
  fs.writeFileSync(tasteFile(), JSON.stringify(data));

  const read = readVotes([votes("honest", [2, 3, 4, 5].map((n) => ["2026-12-04T10:00:00.000Z", n]))], { project: "Rope Cave" });
  assert.deepEqual(read.picks.map((p) => p.used), [true, true, true, true], JSON.stringify(read.picks));
  assert.equal(loadTaste().tests[0].pairs.filter((p) => p.pick).length, 4);
});
