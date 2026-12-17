import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { addBacklogItem, updateBacklogItem } from "../src/backlog.mjs";
import { findOlderEvidence } from "../src/build-info.mjs";
import { addContentItem, freezeContent, updateContentItem } from "../src/content.mjs";
import { runCheck } from "../src/evidence.mjs";
import { checkScopeCreep, listGameFiles } from "../src/probe.mjs";
import { SCORECARD_DIMENSIONS } from "../src/scorecard.mjs";
import { ingestPlaytestBundle } from "../src/telemetry.mjs";
import { decideStyle } from "./decided-style.mjs";
import { addDecision, addPlaytest, adoptProject, advanceStage, checkDrift, loadState, revisitStage, updateCriterion } from "../src/state.mjs";
import { passPerformance } from "./measured.mjs";
import { goAgainstBar, maya, watched } from "./people.mjs";

const CLI = path.resolve("bin", "ludic.mjs");

function project(t, stage) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-scope-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  adoptProject(dir, { stage, name: "Scope" });
  const put = (name, text = "x") => {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  };
  const cli = (...args) => spawnSync(process.execPath, [CLI, ...args, "--dir", dir], { encoding: "utf8" });
  const page = (name) => fs.readFileSync(path.join(dir, "ludic", name), "utf8");
  return { dir, put, cli, page };
}

const PASS = [process.execPath, "-e", ""];
async function finishStage8(dir) {
  passPerformance(dir);
  for (const [id, kind] of [["S08-C1", "performance"], ["S08-C3", "accessibility"], ["S08-C4", "regression"]]) {
    const { ref } = await runCheck(dir, { kind, command: kind === "performance" ? [] : PASS });
    updateCriterion(dir, 8, id, { status: "complete", evidence_type: "automated_technical", summary: "passed", ref });
  }
  const { ref } = await runCheck(dir, { kind: "style" });
  updateCriterion(dir, 8, "S08-C2", { status: "complete", evidence_type: "human_playtest", observer: "Maya", summary: "fits", ref: `${ref}, look.txt` });
}

test("backlog items can be promoted, cut and finished, and need a title", (t) => {
  const { dir, cli, page } = project(t, 7);
  for (const title of ["Photo mode", "Boss rush", "Fishing | pond"]) assert.equal(cli("backlog", "--title", title).status, 0);
  assert.equal(cli("backlog-update", "BL-001", "--status", "promoted", "--priority", "high").status, 0);
  assert.match(cli("backlog-update", "BL-002", "--status", "cut").stderr, /needs a --reason/);
  assert.equal(cli("backlog-update", "BL-002", "--status", "cut", "--reason", "Nobody asked for it").status, 0);
  assert.equal(cli("backlog-update", "BL-003", "--status", "done").status, 0);
  assert.match(page("BACKLOG.md"), /\| BL-001 \| Photo mode \| high \|.*\| promoted \|/);
  assert.match(page("BACKLOG.md"), /\| BL-002 \|.*\| cut \|.*cut: Nobody asked for it \|/);
  assert.match(page("BACKLOG.md"), /\| BL-003 \| Fishing \\\| pond \|.*\| done \|/);

  for (const args of [["backlog"], ["backlog", "--title", " "], ["backlog", "--title", "x", "--target-stage", "12"], ["backlog", "--title", "x", "--priority", "urgent"], ["backlog-update", "BL-009", "--status", "done"], ["backlog-update", "BL-001"]]) {
    assert.equal(cli(...args).status, 1, args.join(" "));
  }
  assert.equal(loadState(dir).backlog.length, 3);
});

test("ideas that were set aside until a stage are shown when it begins", (t) => {
  const { dir, cli, page } = project(t, 7);
  addBacklogItem(dir, { title: "Later", target_stage: 9 });
  addBacklogItem(dir, { title: "Small thing", target_stage: 8, priority: "low" });
  addBacklogItem(dir, { title: "Big thing", target_stage: 8, priority: "high" });
  addContentItem(dir, { title: "World", tier: "must" });
  goAgainstBar(dir);
  const res = cli("advance", "--override", "--rationale", "test");
  assert.match(res.stdout, /Set aside until this stage:\n- BL-003 \(high\) Big thing\n- BL-002 \(low\) Small thing\n/);
  assert.match(page("HANDOFF.md"), /BL-003\*\* \(high\): Big thing/);
  assert.match(page("PROGRESS.md"), /Set aside until now • BL-003 Big thing, BL-002 Small thing\nDeferred ideas • Later\n/);
  updateBacklogItem(dir, "BL-003", { status: "promoted" });
  assert.doesNotMatch(page("HANDOFF.md"), /Big thing/);
});

test("going back reopens finished evidence, and the same result cannot close it again", async (t) => {
  const { dir, put, cli, page } = project(t, 8);
  put("look.txt", "everyone liked the look");
  decideStyle(dir);
  await finishStage8(dir);
  assert.throws(() => advanceStage(dir), /content-list.*empty/);
  addContentItem(dir, { title: "World", tier: "must", status: "done" });
  assert.throws(() => advanceStage(dir), /content-list.*not agreed yet/);
  freezeContent(dir, listGameFiles(dir));
  const before = loadState(dir).stages["8"].criteria.find((c) => c.id === "S08-C4");
  advanceStage(dir);

  assert.match(cli("revisit", "--stage", "8", "--reason", "Frame drops").stdout, /needs new evidence: S08-C1, S08-C2, S08-C3, S08-C4/);
  assert.throws(() => advanceStage(dir), /missing verified evidence.*S08-C1.*S08-C2.*S08-C3.*S08-C4/);
  const state = loadState(dir);
  const reopened = state.stages["8"].criteria.find((c) => c.id === "S08-C4");
  assert.deepEqual([reopened.status, reopened.ref, reopened.previous[0].ref, reopened.previous[0].reopened_because], ["pending", null, before.ref, "Frame drops"]);
  assert.equal(state.stages["9"].status, "pending");
  assert.equal(checkDrift(dir).clean, true);

  const again = (id, type, ref) => updateCriterion(dir, 8, id, { status: "complete", evidence_type: type, summary: "again", ref });
  assert.throws(() => again("S08-C4", "automated_technical", before.ref), /result is from before this stage was reopened/);
  assert.throws(() => again("S08-C4", "automated_technical", `${before.ref}, ludic/VISION.md`), /result is from before this stage was reopened/);
  const look = loadState(dir).stages["8"].criteria.find((c) => c.id === "S08-C2").previous[0].ref;
  assert.throws(() => again("S08-C2", "human_playtest", look), /style result is from before this stage was reopened/);
  put("look.txt", "seen again after the fix");
  await finishStage8(dir);
  assert.equal(advanceStage(dir).lifecycle.current_stage, 9);
  assert.match(page("PROGRESS.md"), /\| 8 \| Production \| completed \| 4 \/ 4 \|/);
});

test("going further back reopens later stages too, except what a named person says still holds", async (t) => {
  const { dir, put } = project(t, 3);
  put("notes.txt", "design");
  updateCriterion(dir, 3, "S03-C1", { status: "complete", evidence_type: "document", summary: "s", ref: "notes.txt" });
  updateCriterion(dir, 3, "S03-C2", { status: "complete", evidence_type: "document", summary: "s", ref: "notes.txt" });
  updateCriterion(dir, 3, "S03-C3", { status: "waived", summary: "one mechanic", observer: "Maya" });
  goAgainstBar(dir);
  advanceStage(dir, { override: true, rationale: "test" });
  const played = watched(dir);
  updateCriterion(dir, 4, "S04-C4", { status: "complete", evidence_type: "human_playtest", observer: "Maya", summary: "fun", ref: played, confirmation: maya() });
  assert.throws(() => revisitStage(dir, 3, "why", { keep: ["S03-C1"] }), /--observer NAME/);
  assert.throws(() => revisitStage(dir, 3, "why", { keep: ["S01-C1"], observer: "Maya" }), /not a criterion of Stage 3 or a later one/);

  const state = revisitStage(dir, 3, "New verb", { keep: ["S03-C1"], observer: "Maya" });
  const status = (stage, id) => state.stages[stage].criteria.find((c) => c.id === id).status;
  assert.deepEqual([status("3", "S03-C1"), status("3", "S03-C2"), status("3", "S03-C3"), status("4", "S04-C4")], ["complete", "pending", "waived", "awaiting_human"]);
  assert.match(state.decisions.at(-1).decision, /still holds according to Maya: S03-C1/);
  // A design that is still right after someone reads it again may be cited again. A playtest may not.
  updateCriterion(dir, 3, "S03-C2", { status: "complete", evidence_type: "document", summary: "read again, still right", ref: "notes.txt" });
  const again = (evidence_type) => updateCriterion(dir, 4, "S04-C4", { status: "complete", evidence_type, observer: "Maya", summary: "fun", ref: played, confirmation: maya() });
  assert.throws(() => again("human_playtest"), /Stage 4 has not been reached yet/);
  goAgainstBar(dir);
  advanceStage(dir, { override: true, rationale: "test" });
  assert.throws(() => again("human_playtest"), /needs play from after this stage was reopened/);
  // Giving the old playtest another type does not make it a new one.
  assert.throws(() => again("behavioral_observed"), /needs play from after this stage was reopened/);
});

test("production freezes the content list, and what is not on it is reported", (t) => {
  const { dir, put, cli, page } = project(t, 7);
  put("src/main.js");
  put("levels/forest/a.json");
  assert.match(cli("advance", "--override").stderr, /rationale/);
  assert.throws(() => advanceStage(dir), /content-list.*ludic content --title/);
  assert.equal(fs.existsSync(path.join(dir, "ludic", "content-files.json")), false);
  addContentItem(dir, { title: "Forest", tier: "must", paths: ["levels/forest"] });
  addContentItem(dir, { title: "Desert", tier: "should", paths: ["levels/desert", "art/desert_*.png"] });
  goAgainstBar(dir);
  advanceStage(dir, { override: true, rationale: "test" });
  const found = () => checkScopeCreep(dir).warnings.map((w) => `${w.category} ${w.file}`);
  assert.deepEqual(found(), []);

  for (const name of ["levels/forest/b.json", "levels/desert/a.json", "art/desert_sky.png", "levels/forest/a.json.meta", "notes.md"]) put(name);
  assert.deepEqual(found(), []);
  put("src/fishing.js");
  put("levels/moon/a.json");
  put("levels/moon/deep/b.json");
  put("levels/forest2/a.json");
  put("src/rank.js", "const leaderboard = [];");
  assert.deepEqual(found().sort(), ["meta_progression src/rank.js", "unlisted_content levels/forest2/", "unlisted_content levels/moon/", "unlisted_content src/fishing.js", "unlisted_content src/rank.js"]);

  assert.throws(() => addContentItem(dir, { title: "Fishing", paths: ["src/fishing.js"] }), /frozen.*--reason/);
  assert.equal(cli("content", "--title", "Fishing and ranks", "--path", "src/fishing.js", "--path", "src/rank.js", "--reason", "Testers asked for it").status, 0);
  updateContentItem(dir, "CT-001", { paths: ["levels/forest2", "levels/moon"] });
  assert.deepEqual(found(), []);
  assert.deepEqual(loadState(dir).decisions.slice(-2).map((d) => [d.decision, d.rationale]), [
    ["Added CT-003 (should): Fishing and ranks", "Testers asked for it"],
    ["CT-001 (Forest) now also covers levels/forest2, levels/moon", "No reason given."],
  ]);

  updateContentItem(dir, "CT-001", { status: "done" });
  assert.throws(() => updateContentItem(dir, "CT-002", { tier: "cut" }), /--reason/);
  updateContentItem(dir, "CT-002", { tier: "cut", reason: "No time" });
  const res = checkScopeCreep(dir);
  assert.deepEqual(res.warnings.map((w) => w.category), ["cut_but_present"]);
  assert.deepEqual([res.content.finished, res.content.remaining, res.content.by_tier.must, res.content.to_do.map((i) => i.id)], [1, 1, { finished: 1, total: 1 }, ["CT-003"]]);
  assert.match(page("CONTENT.md"), /\| CT-001 \| Forest \| must \| done \| levels\/forest, levels\/forest2, levels\/moon \|/);
  fs.rmSync(path.join(dir, "levels"), { recursive: true });
  assert.ok(checkScopeCreep(dir).warnings.some((w) => w.category === "done_but_missing"));
});

test("a project that joins in production can freeze its list, and must finish what it must contain", (t) => {
  const { dir, put } = project(t, 8);
  put("src/a.js");
  assert.throws(() => freezeContent(dir, listGameFiles(dir)), /content list is empty/);
  for (const paths of [["../x"], ["/etc"], ["*"], ["."]]) assert.throws(() => addContentItem(dir, { title: "x", paths }), /inside the project/);
  addContentItem(dir, { title: "World", tier: "must", paths: ["src"] });
  freezeContent(dir, listGameFiles(dir));
  assert.throws(() => freezeContent(dir, listGameFiles(dir)), /--reason/);
  assert.throws(() => advanceStage(dir), /Everything the game must contain\) \[CT-001 not done\]/);
  fs.rmSync(path.join(dir, "ludic", "content-files.json"));
  assert.match(checkScopeCreep(dir).warnings[0].recommendation, /Restore it, or run "ludic content-freeze/);
});

test("scope can not grow unnoticed inside listed files, by renaming, or in a folder called build", (t) => {
  const { dir, put, cli } = project(t, 7);
  put("game.js", "const login = 1;");
  put("ProjectSettings/ProjectVersion.txt");
  addContentItem(dir, { title: "Main game", tier: "must", paths: ["game.js", "src"] });
  goAgainstBar(dir);
  advanceStage(dir, { override: true, rationale: "test" });
  const found = () => checkScopeCreep(dir).warnings.map((w) => `${w.category} ${w.file}`).sort();
  assert.deepEqual(found(), []);

  put("game.js", "const login = 1; stripe.checkout();");
  put("src/shop.js", "openStorefront(); const storefront = 1;");
  put("src/rank.js", "const leaderboard = [];");
  put("scripts/build/tower.gd");
  put("Assets/Scripts/Library/Books.cs");
  put("build/out.js", "stripe");
  put("ludic-runtime.js");
  assert.deepEqual(found(), ["meta_progression src/rank.js", "monetization game.js", "storefront src/shop.js", "unlisted_content Assets/", "unlisted_content scripts/"]);
  assert.deepEqual(checkScopeCreep(dir).skipped_folders, ["build/"]);
  addContentItem(dir, { title: "Leaderboard", paths: ["src/rank.js"], reason: "asked for" });
  addContentItem(dir, { title: "Shop", paths: ["src/shop.js"], reason: "asked for" });
  assert.deepEqual(found(), ["monetization game.js", "unlisted_content Assets/", "unlisted_content scripts/"]);

  assert.match(cli("content-update", "CT-001", "--title", "Main game and multiplayer").stderr, /frozen.*--reason/);
  assert.equal(cli("content-update", "CT-001", "--title", "Main game and multiplayer", "--reason", "Publisher").status, 0);
  assert.match(loadState(dir).decisions.at(-1).decision, /Renamed CT-001 from "Main game" to "Main game and multiplayer"/);

  for (const bad of ["<<<<<<< HEAD", "{}"]) {
    fs.writeFileSync(path.join(dir, "ludic", "content-files.json"), bad);
    assert.ok(found().includes("no_content_list ludic/content-files.json"));
    assert.ok(checkDrift(dir).issues.some((i) => /content-files\.json is missing or damaged.*content-freeze/.test(i)));
  }
});

test("before production starts, files that no item covers are reported too", (t) => {
  for (const stage of [5, 6, 7]) {
    const { dir, put } = project(t, stage);
    put("src/main.js");
    put("project.godot");
    assert.deepEqual([checkScopeCreep(dir).warnings, checkScopeCreep(dir).notes.length], [[], 1]);
    addContentItem(dir, { title: "Forest", tier: "must", paths: ["levels/forest", "src/main.js"] });
    put("levels/forest/a.json");
    put("src/pets.js");
    put("src/fishing/rod.js");
    assert.deepEqual(checkScopeCreep(dir).warnings.map((w) => w.file).sort(), ["src/fishing/", "src/pets.js"]);
  }
});

const closeWith = (dir, stage, id, type, ref) => updateCriterion(dir, stage, id, { status: "complete", evidence_type: type, observer: "Maya", summary: "ok", ref, confirmation: maya() });

test("after going back, only a playtest or test made since then counts", async (t) => {
  const { dir, put } = project(t, 5);
  const play = () => addPlaytest(dir, { observer: "Maya", findings: "fun" }).record.id;
  const [first, second] = [play(), play()];
  put("notes/loop.md", "tried it");
  closeWith(dir, 5, "S05-C4", "human_playtest", first);
  closeWith(dir, 5, "S05-C2", "automated_technical", "notes/loop.md");
  put("notes/unused.md", "older test, never cited");
  revisitStage(dir, 5, "The jump changed");

  const refuse = (id, type, ref) => assert.throws(() => closeWith(dir, 5, id, type, ref), /from after this stage was reopened/, `${id} ${ref}`);
  for (const ref of [first, second, `${first}, ludic/VISION.md`, `${first}, ${second}`, "notes/unused.md"]) refuse("S05-C4", "human_playtest", ref);
  for (const ref of ["notes/loop.md", "./notes/loop.md", "notes/../notes/loop.md", path.join(dir, "notes", "loop.md"), "notes/loop.md#end"]) refuse("S05-C2", "automated_technical", ref);
  // A criterion that was open when the stage was reopened cannot use an older playtest either.
  fs.copyFileSync(path.join(dir, "notes", "loop.md"), path.join(dir, "notes", "renamed.md"));
  refuse("S05-C2", "automated_technical", "notes/renamed.md");

  assert.equal(closeWith(dir, 5, "S05-C4", "human_playtest", play()).criterion.status, "complete");
  // Files get a new date from a copy, a checkout or a restore, and a decision tests nothing.
  put("notes/loop.md", "tried it again after the change");
  addDecision(dir, { title: "Jump", decision: "Higher" });
  for (const ref of ["notes/loop.md", "DEC-1", loadState(dir).decisions.at(-1).id]) refuse("S05-C2", "automated_technical", ref);
  const { ref: failed } = await runCheck(dir, { kind: "regression", command: [process.execPath, "-e", "process.exit(1)"] });
  refuse("S05-C2", "automated_technical", failed);
  const { ref: passed, record } = await runCheck(dir, { kind: "regression", command: [...PASS, path.join(dir, "src", "x.js")] });
  assert.equal(record.command.at(-1), path.join("src", "x.js"));
  assert.equal(closeWith(dir, 5, "S05-C2", "automated_technical", passed).criterion.status, "complete");
});

test("old evidence stays old when no hash was saved, and when a criterion was open at that moment", async (t) => {
  const { dir, put } = project(t, 8);
  put("notes/pt.md", "played");
  const { ref: early } = await runCheck(dir, { kind: "accessibility", command: PASS });
  const { ref: cited } = await runCheck(dir, { kind: "regression", command: PASS });
  closeWith(dir, 8, "S08-C4", "automated_technical", cited);
  updateCriterion(dir, 8, "S08-C4", { status: "in_progress" });
  revisitStage(dir, 8, "Menus changed");
  assert.throws(() => closeWith(dir, 8, "S08-C3", "automated_technical", early), /before this stage was reopened/);
  assert.throws(() => updateCriterion(dir, 8, "S08-C4", { status: "complete" }), /needs a ref/);

  const old = project(t, 5);
  const seen = watched(old.dir);
  closeWith(old.dir, 5, "S05-C4", "human_playtest", seen);
  old.put("notes/pt.md", "tried it");
  closeWith(old.dir, 5, "S05-C2", "automated_technical", "notes/pt.md");
  const file = path.join(old.dir, "ludic", "STATE.json");
  const state = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const c of state.stages["5"].criteria) delete c.ref_files;
  fs.writeFileSync(file, JSON.stringify(state));
  revisitStage(old.dir, 5, "Loop changed");
  assert.throws(() => closeWith(old.dir, 5, "S05-C4", "human_playtest", seen), /after this stage was reopened/);
  assert.throws(() => closeWith(old.dir, 5, "S05-C2", "automated_technical", "notes/pt.md"), /after this stage was reopened/);

  // A criterion that was waived meanwhile does not keep its old playtest either.
  const waived = project(t, 5);
  const pt = addPlaytest(waived.dir, { observer: "Maya", findings: "fun" }).record.id;
  closeWith(waived.dir, 5, "S05-C4", "human_playtest", pt);
  updateCriterion(waived.dir, 5, "S05-C4", { status: "waived", observer: "Maya", summary: "skip", confirmation: maya() });
  revisitStage(waived.dir, 5, "Loop changed");
  assert.throws(() => updateCriterion(waived.dir, 5, "S05-C4", { status: "complete", confirmation: maya() }), /after this stage was reopened/);
});

test("play that is read in again after going back is still old play", (t) => {
  const { dir } = project(t, 5);
  const bundle = (id, at) => ({ schema_version: "1.1.0", source: "human", game: "G", sessions: [{ session_id: id, tester: "Maya", tester_confirmed_at: "2026-01-01T10:00:00Z", started_at: at, events: [{ type: "attempt_start", t_ms: 1 }, { type: "attempt_win", t_ms: 900 }] }] });
  const read = (...args) => ingestPlaytestBundle(dir, bundle(...args)).record.id;
  closeWith(dir, 5, "S05-C4", "human_playtest", read("one", "2026-01-01T10:00:00Z"));
  revisitStage(dir, 5, "The jump changed");
  for (const again of [read("one", "2026-01-01T10:00:00Z"), read("two", "2026-01-02T10:00:00Z"), read("one", undefined)]) {
    assert.throws(() => closeWith(dir, 5, "S05-C4", "human_playtest", again), /after this stage was reopened/);
  }
  assert.equal(closeWith(dir, 5, "S05-C4", "human_playtest", read("three", new Date(Date.now() + 1000).toISOString())).criterion.status, "complete");
});

test("refs are saved as paths from the project folder, so records work on another computer", (t) => {
  const { dir } = project(t, 1);
  const vision = path.join(dir, "ludic", "VISION.md");
  const { criterion } = updateCriterion(dir, 1, "S01-C1", { status: "complete", evidence_type: "document", summary: "ok", ref: `${vision}, ./ludic/DESIGN.md` });
  assert.equal(criterion.ref, "ludic/VISION.md, ludic/DESIGN.md");
  assert.deepEqual(Object.keys(criterion.ref_files), ["ludic/VISION.md", "ludic/DESIGN.md"]);
  // Also when the file is still to come. A file elsewhere would be missing on the other computer.
  assert.equal(updateCriterion(dir, 1, "S01-C2", { status: "in_progress", ref: `${path.join(dir, "later.md")}, game.js` }).criterion.ref, "later.md, game.js");
  assert.throws(() => updateCriterion(dir, 1, "S01-C2", { status: "in_progress", ref: path.join(os.tmpdir(), "x.txt") }), /outside the project/);
  assert.equal(fs.readFileSync(path.join(dir, "ludic", "STATE.json"), "utf8").includes(dir), false);
});

test("content on the list is recognised by its everyday name or its folder, and each feature counts by itself", (t) => {
  const { dir, put } = project(t, 7);
  put("game.js", "const achievement = 1;");
  addContentItem(dir, { title: "Main game", tier: "must", paths: ["game.js"] });
  goAgainstBar(dir);
  advanceStage(dir, { override: true, rationale: "test" });
  const found = () => checkScopeCreep(dir).warnings.map((w) => `${w.match} ${w.file}`).sort();
  put("game.js", "const achievement = 1; const lootbox = 2;");
  assert.deepEqual(found(), ["lootbox game.js"]);
  put("game.js", "const achievement = 1;");
  for (const [title, file, code] of [["Online leaderboards", "src/ranks/a.js", "leaderboard"], ["Payments with a card", "src/pay/a.js", "stripe"], ["Things to collect", "src/battlePass/a.js", "battlePass"], ["Trophies", "src/cups/a.js", "achievements"]]) {
    put(file, `const ${code} = 1;`);
    assert.ok(found().length, file);
    assert.match(checkScopeCreep(dir).warnings.find((w) => w.match === code).recommendation, /--reason TEXT/);
    addContentItem(dir, { title, paths: [path.posix.dirname(file)], reason: "wanted" });
    assert.deepEqual(found(), [], title);
  }
  for (const own of ["ludic.build.json", "ludic.tuning.json", "Assets/StreamingAssets/ludic.build.json", "Assets/Ludic/Editor/LudicModelImport.cs"]) put(own);
  assert.deepEqual(found(), []);
});

test("the newest result of Ludic's own check decides, and it goes out of date with the records it read", async (t) => {
  const { dir, put } = project(t, 8);
  put("look.txt", "good");
  decideStyle(dir);
  const { ref: passed } = await runCheck(dir, { kind: "style" });
  const close = (ref) => closeWith(dir, 8, "S08-C2", "human_playtest", `${ref}, look.txt`);
  const page = path.join(dir, "ludic", "ART.md");
  const art = fs.readFileSync(page, "utf8");
  fs.writeFileSync(page, `${art}\nOne more rule.\n`);
  assert.throws(() => close(passed), /changed after its style check/);
  fs.writeFileSync(page, art);
  assert.equal(close(passed).criterion.status, "complete");
  fs.rmSync(path.join(dir, "ludic", "STYLE.json"));
  fs.writeFileSync(path.join(dir, "ludic", "STYLE.json"), "{}");
  await runCheck(dir, { kind: "style" }).catch(() => {});
  assert.throws(() => close(passed), /later style check did not pass|changed after its style check/);
});

test("items without a title from older versions are shown as such, and mistakes get a useful answer", (t) => {
  const { dir, cli, page } = project(t, 7);
  addBacklogItem(dir, { title: "x", target_stage: 7 });
  const file = path.join(dir, "ludic", "STATE.json");
  const state = JSON.parse(fs.readFileSync(file, "utf8"));
  delete state.backlog[0].title;
  fs.writeFileSync(file, JSON.stringify(state));
  cli("render");
  for (const name of ["PROGRESS.md", "HANDOFF.md", "BACKLOG.md"]) {
    assert.doesNotMatch(page(name), /undefined/);
    assert.match(page(name), /no title/);
  }
  assert.match(cli("backlog-update", "--status", "done").stderr, /Say which item/);
  assert.match(cli("content-update", "--status", "done").stderr, /Say which item/);
  assert.match(cli("revisit", "--reason", "r").stderr, /--stage 5/);
  assert.match(cli("backlog", "--title", "y", "--prioritty", "high").stderr, /no option --prioritty\. Did you mean --priority\?.*Nothing was done/);
  assert.equal(loadState(dir).backlog.length, 1);
});

test("an evaluated scorecard is saved, shown and can be cited", (t) => {
  const { dir, put, cli } = project(t, 7);
  put("card.json", JSON.stringify({ title: "First look", dimensions: Object.fromEntries(SCORECARD_DIMENSIONS.map((d) => [d.key, { status: "scored", score: 8, evidence_track: "human_playtest", evidence_quality: "medium", confidence: "high" }])) }));
  const res = spawnSync(process.execPath, [CLI, "scorecard", path.join(dir, "card.json"), "--dir", dir], { encoding: "utf8" });
  assert.equal(JSON.parse(res.stdout).id, "SC-001", res.stderr);
  assert.equal(loadState(dir).scorecards[0].title, "First look");
  // A score alone is no evidence about people. It needs the playtest that it was made from.
  assert.throws(() => closeWith(dir, 7, "S07-C4", "human_playtest", "SC-001"), /needs a playtest with real people/);
  assert.equal(closeWith(dir, 7, "S07-C4", "human_playtest", `SC-001, ${watched(dir)}`).criterion.status, "complete");
  assert.equal(cli("check").status, 0);

  // An audit only looks. A score that cannot be saved is still shown.
  const score = (...args) => JSON.parse(cli("scorecard", path.join(dir, "card.json"), ...args).stdout);
  assert.equal(score("--no-save").saved, false);
  const file = path.join(dir, "ludic", "STATE.json");
  const saved = fs.readFileSync(file, "utf8");
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(saved), schema_version: "1.0.0" }));
  assert.match(score().not_saved_because, /older Ludic format/);
  fs.writeFileSync(file, saved);
  assert.equal(loadState(dir).scorecards.length, 1);

  // The score describes the game it was given for.
  spawnSync("git", ["init", "-q"], { cwd: dir });
  score();
  assert.equal(findOlderEvidence(dir, loadState(dir)).some((f) => f.id === "SC-002"), false);
  put("game.js", "changed");
  assert.ok(findOlderEvidence(dir, loadState(dir)).some((f) => f.kind === "scorecard" && f.id === "SC-002"));
});
