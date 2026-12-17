import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SCORECARD_DIMENSIONS } from "../src/scorecard.mjs";
import { scoreProject } from "../src/score-project.mjs";
import { addPlaytest, adoptProject, confirmPlaytest, loadState } from "../src/state.mjs";
import { maya } from "./people.mjs";

const CLI = path.resolve("bin", "ludic.mjs");

function project(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ludic-confirm-")));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  adoptProject(dir, { stage: 7, name: "Toy" });
  const env = { ...process.env, LUDIC_TASTE: path.join(dir, "taste.json") };
  const ludic = (...args) => spawnSync(process.execPath, [CLI, ...args, "--dir", dir], { encoding: "utf8", env, stdio: ["ignore", "pipe", "pipe"] });
  return { dir, ludic };
}

const citing = (ref) => ({ dimensions: Object.fromEntries(SCORECARD_DIMENSIONS.map((d) => [d.key, { status: "scored", score: 9, evidence_track: "human_playtest", evidence_ref: ref }])) });

test("a playtest note that nobody confirmed is no human evidence, and the scorecard names it", (t) => {
  const { dir, ludic } = project(t);
  const made = ludic("playtest", "--observer", "agent", "--findings", "people loved it");
  assert.equal(made.status, 0, made.stderr);
  assert.match(made.stderr, /Nobody has confirmed PT-001 yet.*ludic playtest-confirm PT-001/);

  const before = scoreProject(dir, citing("PT-001"), { save: false });
  assert.deepEqual([before.human_share_pct, before.has_human_evidence], [0, false]);
  assert.notEqual(before.recommendation, "STRONG_CANDIDATE");
  assert.match(before.caveats.join(" "), /nobody confirmed PT-001\. A person who watched confirms a note in a terminal with "ludic playtest-confirm PT-001"/);

  // An agent has no terminal to answer in, and a confirmation cannot be passed in some other way.
  const refused = ludic("playtest-confirm", "PT-001");
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /Only a person can do this/);
  assert.throws(() => confirmPlaytest(dir, "PT-001", { name: "agent", at: new Date().toISOString(), via: "mcp" }), /Only a person/);
  assert.throws(() => confirmPlaytest(dir, "PT-404", maya()), /There is no playtest PT-404/);

  confirmPlaytest(dir, "PT-001", maya());
  assert.equal(loadState(dir).playtests[0].confirmed.name, "Maya");
  const after = scoreProject(dir, citing("PT-001"), { save: false });
  assert.deepEqual([after.human_share_pct, after.recommendation], [100, "STRONG_CANDIDATE"]);
});

test("notes written before confirmation existed still open, and count as unconfirmed until a person confirms them", (t) => {
  const { dir, ludic } = project(t);
  addPlaytest(dir, { observer: "Maya", findings: "Played on after the end" });
  const file = path.join(dir, "ludic", "STATE.json");
  const state = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal("confirmed" in state.playtests[0], false);
  assert.equal(ludic("status").status, 0);
  assert.equal(scoreProject(dir, citing("PT-001"), { save: false }).has_human_evidence, false);
  confirmPlaytest(dir, "PT-001", maya());
  assert.equal(scoreProject(dir, citing("PT-001"), { save: false }).has_human_evidence, true);
});
