import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCheck } from "../src/evidence.mjs";
import { STATE_SCHEMA_VERSION, migrateState } from "../src/migrate.mjs";
import { checkScopeCreep } from "../src/probe.mjs";
import { addBacklogItem, adoptProject, advanceStage, checkDrift, initProject, loadState, revisitStage, saveState, updateCriterion, upgradeProject } from "../src/state.mjs";
import { sha256, withProjectLock, writeFileAtomic } from "../src/store.mjs";
import { ingestPlaytestBundle } from "../src/telemetry.mjs";
import { initTuningConfig, promoteVariant } from "../src/tuning.mjs";
import { namesUnder } from "./files.mjs";

const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "bin", "ludic.mjs");
const statePath = (dir) => path.join(dir, "ludic", "STATE.json");

function tempProject(t, stage = 1) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-records-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  if (stage > 1) adoptProject(dir, { stage, name: "Records" });
  else initProject(dir, { name: "Records" });
  return dir;
}

function writeOldState(dir, change = () => {}) {
  const state = JSON.parse(fs.readFileSync(statePath(dir), "utf8"));
  state.schema_version = "1.0.0";
  state.ludic_version = "2.0.0";
  change(state);
  fs.writeFileSync(statePath(dir), JSON.stringify(state, null, 2));
  return fs.readFileSync(statePath(dir), "utf8");
}

test("parallel commands keep every record", async (t) => {
  const dir = tempProject(t);
  const run = (i) =>
    new Promise((resolve) => {
      const child = spawn(process.execPath, [CLI, "backlog", "--title", `Item ${i}`, "--dir", dir], { stdio: "ignore" });
      child.on("close", resolve);
    });
  const codes = await Promise.all(Array.from({ length: 20 }, (_, i) => run(i)));
  const { backlog } = loadState(dir);
  assert.deepEqual(codes, Array(20).fill(0));
  assert.equal(new Set(backlog.map((b) => b.title)).size, 20);
  assert.equal(new Set(backlog.map((b) => b.id)).size, 20);
  assert.deepEqual(fs.readdirSync(path.join(dir, "ludic")).filter((f) => f.startsWith(".")), []);
});

test("a save based on an out-of-date copy is refused", (t) => {
  const dir = tempProject(t);
  const stale = loadState(dir);
  addBacklogItem(dir, { title: "Newer work" });
  stale.project.name = "Old copy";
  assert.throws(() => saveState(dir, stale), /changed after it was read/);
  assert.equal(loadState(dir).backlog[0].title, "Newer work");
});

test("a lock from a crashed process is cleared, and a live one gives a visible error", (t) => {
  const dir = tempProject(t);
  const lock = path.join(dir, "ludic", ".state.lock");
  const dead = spawnSync(process.execPath, ["-e", ""]).pid;
  fs.writeFileSync(lock, JSON.stringify({ pid: dead, host: os.hostname(), id: "x" }));
  addBacklogItem(dir, { title: "After a crash" });
  assert.equal(loadState(dir).backlog.length, 1);

  fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, host: os.hostname(), id: "live" }));
  assert.throws(() => withProjectLock(dir, () => assert.fail("must not run"), { timeoutMs: 60 }), /Nothing was saved/);
  assert.ok(fs.existsSync(lock));
});

test("a failed write leaves the original file and no temporary file", (t) => {
  const dir = tempProject(t);
  const file = path.join(dir, "keep.txt");
  fs.writeFileSync(file, "original");
  assert.throws(() => writeFileAtomic(file, Symbol("not text")));
  assert.equal(fs.readFileSync(file, "utf8"), "original");
  assert.equal(fs.readdirSync(dir).some((f) => f.endsWith(".tmp")), false);
});

test("criteria need a type, a summary and a reference that resolves inside the project", (t) => {
  const dir = tempProject(t);
  const complete = (extra) => updateCriterion(dir, 1, "S01-C1", { status: "complete", ...extra });
  const good = { evidence_type: "document", summary: "Hook and audience agreed.", ref: "ludic/VISION.md" };
  assert.throws(() => complete({}), /evidence type.*summary.*ref/);
  assert.throws(() => complete({ ...good, evidence_type: "vibes" }), /evidence type/);
  assert.throws(() => complete({ ...good, ref: "ludic/NOPE.md" }), /does not match/);
  assert.throws(() => complete({ ...good, ref: "../../etc/hosts" }), /outside the project/);
  assert.throws(() => complete({ ...good, ref: "DEC-404" }), /does not match/);
  assert.equal(loadState(dir).stages["1"].criteria[0].status, "pending");
  assert.equal(complete(good).criterion.status, "complete");
});

test("evidence that disappears blocks advance and is reported", (t) => {
  const dir = tempProject(t);
  fs.writeFileSync(path.join(dir, "notes.md"), "found");
  for (const c of loadState(dir).stages["1"].criteria) {
    updateCriterion(dir, 1, c.id, { status: "complete", evidence_type: "document", summary: "Found.", ref: "notes.md" });
  }
  fs.rmSync(path.join(dir, "notes.md"));
  assert.throws(() => advanceStage(dir), /notes\.md/);
  assert.ok(checkDrift(dir).issues.some((i) => i.includes("notes.md")));
});

test("production criteria accept only a passing, unedited result of the right kind", async (t) => {
  const dir = tempProject(t, 8);
  const complete = (ref, type = "automated_technical") =>
    updateCriterion(dir, 8, "S08-C4", { status: "complete", evidence_type: type, summary: "Suite passed.", ref });
  const run = (kind, code) => runCheck(dir, { kind, command: [process.execPath, "-e", `process.exit(${code})`] });

  assert.throws(() => complete("ludic/VISION.md"), /passing regression result/);
  const failed = await run("regression", 1);
  assert.equal(failed.record.passed, false);
  assert.throws(() => complete(failed.ref), /passing regression result/);
  assert.throws(() => complete("x", "document"), /automated_technical/);
  const wrongKind = await run("accessibility", 0);
  assert.throws(() => complete(wrongKind.ref), /passing regression result/);

  const edited = { ...failed.record, passed: true };
  fs.writeFileSync(path.join(dir, "edited.json"), JSON.stringify(edited));
  assert.throws(() => complete("edited.json"), /passing regression result/);

  const passed = await run("regression", 0);
  assert.equal(complete(passed.ref).criterion.status, "complete");
});

test("a check that runs too long is stopped, including what it started", async (t) => {
  const dir = tempProject(t);
  const nested = `require("child_process").spawn(process.execPath,["-e","setInterval(()=>{},1000)"],{stdio:"inherit"});setInterval(()=>{},1000)`;
  const { record } = await runCheck(dir, { kind: "regression", command: [process.execPath, "-e", nested], timeoutMs: 700 });
  assert.equal(record.timed_out, true);
  assert.equal(record.passed, false);
  await assert.rejects(runCheck(dir, { kind: "regression", command: ["ludic-no-such-command"] }), /Could not run/);
});

test("older records can be read, are not written until upgraded, and lose nothing", (t) => {
  const dir = tempProject(t);
  const raw = writeOldState(dir, (s) => {
    Object.assign(s.stages["1"].criteria[0], { status: "complete" });
    s.backlog.push({ id: "BL-001", title: "Keep me" });
  });
  assert.equal(loadState(dir).backlog[0].title, "Keep me");
  assert.ok(checkDrift(dir).issues.some((i) => i.includes("older Ludic format")));
  assert.throws(() => addBacklogItem(dir, { title: "Too soon" }), /ludic upgrade/);
  assert.equal(fs.readFileSync(statePath(dir), "utf8"), raw);

  const result = upgradeProject(dir);
  assert.equal(result.upgraded, true);
  assert.equal(fs.readFileSync(result.backup, "utf8"), raw);
  const after = loadState(dir);
  const before = JSON.parse(raw);
  assert.equal(after.schema_version, STATE_SCHEMA_VERSION);
  assert.equal(after.stages["1"].criteria[0].legacy_unverified, true);
  delete after.stages["1"].criteria[0].legacy_unverified;
  for (const s of [before, after]) {
    delete s.schema_version;
    delete s.ludic_version;
  }
  assert.deepEqual(after, before);
  assert.throws(() => advanceStage(dir), /S01-C1/);
  assert.equal(upgradeProject(dir).upgraded, false);
});

test("newer or unreadable record formats are refused and left alone", (t) => {
  const dir = tempProject(t);
  for (const version of ["9.9.9", "1.2.0", undefined, "banana"]) {
    const raw = writeOldState(dir, (s) => { s.schema_version = version; });
    assert.throws(() => loadState(dir), /Nothing was changed/);
    assert.throws(() => upgradeProject(dir), /Nothing was changed/);
    assert.throws(() => checkScopeCreep(dir), /Nothing was changed/);
    assert.equal(fs.readFileSync(statePath(dir), "utf8"), raw);
  }
  assert.throws(() => migrateState({ schema_version: "0.1.0" }), /No upgrade path/);
});

/** Every file in a project with its content, to prove a refused command changed nothing. */
function snapshot(dir) {
  return Object.fromEntries(
    namesUnder(dir).map(String).sort()
      .filter((f) => fs.statSync(path.join(dir, f)).isFile())
      .map((f) => [f, fs.readFileSync(path.join(dir, f), "utf8")])
  );
}
const cli = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8" });

test("commands refused for an older or newer format change no file at all", (t) => {
  const bundle = { schema_version: "1.0.0", source: "human", game: "G", sessions: [{ session_id: "S", tester: "M", tester_confirmed_at: "2026-01-01T00:00:00Z", events: [{ type: "attempt_start", t_ms: 1 }] }] };
  for (const version of ["1.0.0", "9.9.9"]) {
    const dir = tempProject(t);
    cli("tuning-init", "--dir", dir);
    fs.writeFileSync(path.join(dir, "bundle.json"), JSON.stringify(bundle));
    fs.writeFileSync(path.join(dir, "bot.json"), JSON.stringify({ ...bundle, source: "bot" }));
    writeOldState(dir, (s) => { s.schema_version = version; });
    const before = snapshot(dir);
    for (const args of [
      ["tuning-promote", "--variant", "B"],
      ["playtest-ingest", path.join(dir, "bundle.json")],
      ["playtest-ingest", path.join(dir, "bot.json")],
      ["backlog", "--title", "x"],
    ]) {
      const res = cli(...args, "--dir", dir);
      assert.equal(res.status, 1, args.join(" "));
      assert.match(res.stderr, /Nothing was changed/);
    }
    assert.notEqual(cli("run-check", "--kind", "regression", "--dir", dir, "--", "true").status, 0);
    assert.deepEqual(snapshot(dir), before);
  }
});

test("a hand-written result is not accepted as one that Ludic produced", (t) => {
  const dir = tempProject(t, 8);
  const fake = { id: "CHK-fake", kind: "regression", passed: true, exit_code: 0, command: ["x"] };
  fake.digest = sha256(JSON.stringify(fake));
  fs.mkdirSync(path.join(dir, "ludic", "checks"));
  fs.writeFileSync(path.join(dir, "ludic", "checks", "CHK-fake.json"), JSON.stringify(fake));
  assert.throws(
    () => updateCriterion(dir, 8, "S08-C4", { status: "complete", evidence_type: "automated_technical", summary: "s", ref: "ludic/checks/CHK-fake.json" }),
    /passing regression result/
  );
});

test("empty files and Ludic's own records are not evidence, and unusual file names are", (t) => {
  const dir = tempProject(t);
  const complete = (ref) => updateCriterion(dir, 1, "S01-C1", { status: "complete", evidence_type: "document", summary: "s", ref });
  fs.writeFileSync(path.join(dir, "empty.md"), "");
  for (const ref of ["empty.md", "ludic/STATE.json", "ludic/PROGRESS.md", "ludic/.state.lock", "ludic"]) {
    assert.throws(() => complete(ref), /does not match/, ref);
  }
  fs.mkdirSync(path.join(dir, "docs", "C#"), { recursive: true });
  fs.writeFileSync(path.join(dir, "docs", "C#", "notes.md"), "x");
  fs.writeFileSync(path.join(dir, "a,b.md"), "x");
  for (const ref of ["docs/C#/notes.md", "a,b.md", "a,b.md#part", "ludic/VISION.md, docs/C#/notes.md"]) complete(ref);
  assert.notEqual(cli("criterion", "--stage", "1", "--id", "S01-C1", "--status", "complete", "--evidence-type", "document", "--summary", "--ref", "a,b.md", "--dir", dir).status, 0);
});

test("a command that outlives its helper or has a bad time limit ends promptly", async (t) => {
  const dir = tempProject(t);
  const helper = `require("child_process").spawn(process.execPath,["-e","setTimeout(()=>{},20000)"],{stdio:"inherit",detached:true}).unref()`;
  const started = Date.now();
  const { record } = await runCheck(dir, { kind: "regression", command: [process.execPath, "-e", helper], timeoutMs: 15_000 });
  assert.equal(record.passed, true);
  assert.ok(Date.now() - started < 8_000);
  for (const timeoutMs of [0, NaN, 2_592_000_000]) {
    await assert.rejects(runCheck(dir, { kind: "regression", command: ["true"], timeoutMs }), /time limit/);
  }
});

test("file permissions, unreadable locks, leftovers and older progress are handled", { skip: process.platform === "win32" }, (t) => {
  const dir = tempProject(t);
  const ludic = path.join(dir, "ludic");
  fs.chmodSync(statePath(dir), 0o664);
  fs.writeFileSync(path.join(ludic, `.STATE.json.${spawnSync("true").pid}.00000000-0000-0000-0000-000000000000.tmp`), "");
  fs.writeFileSync(path.join(ludic, ".state.lock"), "");
  fs.utimesSync(path.join(ludic, ".state.lock"), 1, 1);
  addBacklogItem(dir, { title: "ok" });
  assert.equal(fs.statSync(statePath(dir)).mode & 0o777, 0o664);
  assert.deepEqual(fs.readdirSync(ludic).filter((f) => f.startsWith(".")), []);

  fs.chmodSync(statePath(dir), 0o444);
  assert.throws(() => addBacklogItem(dir, { title: "no" }), /EACCES/);
  fs.chmodSync(statePath(dir), 0o644);

  writeOldState(dir, (s) => s.stages["1"].criteria.forEach((c) => { c.status = "complete"; }));
  const upgraded = cli("upgrade", "--dir", dir);
  assert.match(upgraded.stderr, /need evidence added: S01-C1/);
  assert.equal(fs.existsSync(path.join(dir, ".agents")), false);
  assert.match(cli("status", "--dir", dir).stdout, /0 of 4 criteria satisfied[\s\S]*Needs evidence/);
});

function allFiles(dir) {
  const out = {};
  for (const name of namesUnder(dir).sort()) {
    const file = path.join(dir, name);
    if (fs.statSync(file).isFile()) out[name] = fs.readFileSync(file, "utf8");
  }
  return out;
}

test("a save that fails part of the way puts every file back", async (t) => {
  const dir = tempProject(t);
  initTuningConfig(dir);
  // A folder where a page belongs makes the save fail after the other files were written.
  fs.rmSync(path.join(dir, "ludic", "BACKLOG.md"));
  fs.mkdirSync(path.join(dir, "ludic", "BACKLOG.md"));
  const before = allFiles(dir);
  const event = (type, t_ms) => ({ type, t_ms });
  const bundle = { schema_version: "1.0.0", source: "human", game: "G", sessions: [{ session_id: "1", tester: "T", tester_confirmed_at: "2026-01-01T00:00:00Z", events: [event("attempt_start", 1), event("attempt_win", 9)] }] };
  assert.throws(() => promoteVariant(dir, "B"));
  assert.throws(() => ingestPlaytestBundle(dir, bundle, { observer: "O" }));
  await assert.rejects(runCheck(dir, { kind: "regression", command: [process.execPath, "-e", ""] }));
  assert.deepEqual(allFiles(dir), before);

  fs.rmdirSync(path.join(dir, "ludic", "BACKLOG.md"));
  promoteVariant(dir, "B");
  ingestPlaytestBundle(dir, bundle, { observer: "O" });
  assert.equal(loadState(dir).playtests.length, 1);
});

test("upgrade, status, check and advance agree about evidence that no longer counts", (t) => {
  const dir = tempProject(t, 8);
  writeOldState(dir, (s) => {
    const doc = { status: "complete", evidence_type: "automated_technical", summary: "done", ref: "ludic/VISION.md" };
    for (const c of s.stages["8"].criteria) if (!c.human_only) Object.assign(c, doc);
  });
  assert.deepEqual(upgradeProject(dir).needs_evidence, ["S08-C1", "S08-C2", "S08-C3", "S08-C4"]);
  assert.equal(fs.readFileSync(path.join(dir, "ludic", "PROGRESS.md"), "utf8").match(/Needs evidence/g).length, 4);
  assert.equal(checkDrift(dir).issues.length, 4);
  assert.throws(() => advanceStage(dir), /S08-C1/);
});

test("revisit only goes back, and wrong upgrade options change nothing", (t) => {
  const dir = tempProject(t);
  assert.throws(() => revisitStage(dir, 9, "skip ahead"), /later than the current stage/);
  const raw = writeOldState(dir);
  for (const option of [["--scope", "bogus"], ["--target", "bogus"]]) {
    const res = spawnSync(process.execPath, [CLI, "upgrade", "--dir", dir, ...option], { encoding: "utf8" });
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /Invalid/);
  }
  assert.equal(fs.readFileSync(statePath(dir), "utf8"), raw);
});

const HUMAN_BUNDLE = {
  schema_version: "1.1.0",
  source: "human",
  game: "Toy",
  sessions: [{ session_id: "S1", tester: "Maya", tester_confirmed_at: "2026-01-01T00:00:00.000Z", events: [{ type: "attempt_start", t_ms: 1 }, { type: "attempt_fail", t_ms: 5 }] }],
};

test("another program's edit made while Ludic saves is kept", (t) => {
  const dir = tempProject(t);
  const rename = fs.renameSync;
  const fsync = fs.fsyncSync;
  let edits = 0;
  // Another program saves after Ludic compared the file and while it writes its own version.
  t.mock.method(fs, "fsyncSync", (fd) => {
    fsync(fd);
    if (edits++) return;
    const theirs = JSON.parse(fs.readFileSync(statePath(dir), "utf8"));
    theirs.decisions.push({ id: "DEC-THEIRS", title: "theirs" });
    fs.writeFileSync(`${statePath(dir)}.theirs`, JSON.stringify(theirs));
    rename(`${statePath(dir)}.theirs`, statePath(dir));
  });
  addBacklogItem(dir, { title: "mine" });
  const state = loadState(dir);
  assert.ok(state.decisions.some((d) => d.id === "DEC-THEIRS"));
  assert.ok(state.backlog.some((b) => b.title === "mine"));
});

test("a playtest or upgrade that fails at its last step changes nothing", { skip: process.platform === "win32" }, (t) => {
  const dir = tempProject(t);
  const before = snapshot(dir);
  const rename = fs.renameSync;
  const mock = t.mock.method(fs, "renameSync", (from, to) => {
    if (String(to).endsWith("PLAYTESTS.md")) throw new Error("disk full");
    return rename(from, to);
  });
  assert.throws(() => ingestPlaytestBundle(dir, HUMAN_BUNDLE), /disk full/);
  mock.mock.restore();
  assert.deepEqual(snapshot(dir), before);

  writeOldState(dir);
  const old = snapshot(dir);
  fs.chmodSync(path.join(dir, "ludic", "PROGRESS.md"), 0o444);
  assert.throws(() => upgradeProject(dir));
  fs.chmodSync(path.join(dir, "ludic", "PROGRESS.md"), 0o644);
  assert.deepEqual(snapshot(dir), old);
});

test("check notices a promotion or playtest that was cut off, and promoting again finishes it", (t) => {
  const dir = tempProject(t);
  initTuningConfig(dir);
  const decisions = () => loadState(dir).decisions;
  const before = decisions().length;
  // Stopped after the tuning file changed and before the decision was saved.
  const note = path.join(dir, "ludic", ".promoting.json");
  const rename = fs.renameSync;
  const mock = t.mock.method(fs, "renameSync", (from, to) => {
    rename(from, to);
    if (!String(to).endsWith("ludic.tuning.json")) return;
    fs.copyFileSync(note, `${note}.copy`);
    fs.copyFileSync(to, `${to}.copy`);
    throw new Error("stopped");
  });
  assert.throws(() => promoteVariant(dir, "B"), /stopped/);
  mock.mock.restore();
  assert.equal(fs.existsSync(note), false);
  rename(`${note}.copy`, note);
  rename(path.join(dir, "ludic", "ludic.tuning.json.copy"), path.join(dir, "ludic", "ludic.tuning.json"));
  assert.match(checkDrift(dir).issues.join(), /Promoting variant "B" was interrupted/);
  const { decision_record: record } = promoteVariant(dir, "B");
  assert.match(record.decision, /moveSpeed: \d+ -> \d+/);
  assert.equal(decisions().length, before + 1);
  assert.doesNotMatch(checkDrift(dir).issues.join(), /interrupted/);

  ingestPlaytestBundle(dir, HUMAN_BUNDLE);
  assert.doesNotMatch(checkDrift(dir).warnings.join(), /PLAYTESTS\.md/);
  const md = path.join(dir, "ludic", "PLAYTESTS.md");
  fs.writeFileSync(md, fs.readFileSync(md, "utf8").split("### PT-")[0]);
  assert.match(checkDrift(dir).warnings.join(), /PT-001 has no section/);
});

test("results count as evidence when the ludic folder is a link", { skip: process.platform === "win32" }, async (t) => {
  const shared = tempProject(t, 8);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-linked-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.symlinkSync(path.join(shared, "ludic"), path.join(dir, "ludic"));
  const { ref } = await runCheck(dir, { kind: "regression", command: [process.execPath, "-e", ""] });
  updateCriterion(dir, 8, "S08-C4", { status: "complete", evidence_type: "automated_technical", summary: "Passed", ref });
  assert.throws(() => updateCriterion(dir, 8, "S08-C2", { status: "complete", evidence_type: "document", summary: "x", ref: "ludic/STATE.json" }), /does not match/);
});

test("leaving a criterion out needs a reason and the person who decided it", (t) => {
  const dir = tempProject(t);
  for (const status of ["waived", "inapplicable"]) {
    assert.throws(() => updateCriterion(dir, 1, "S01-C1", { status, summary: "Not needed" }), /--observer NAME/);
    assert.throws(() => updateCriterion(dir, 1, "S01-C1", { status, observer: "Maya" }), /rationale/);
  }
  updateCriterion(dir, 1, "S01-C1", { status: "waived", summary: "Not needed", observer: "Maya" });
  assert.equal(loadState(dir).stages["1"].exclusions[0].approved_by, "Maya");
});

test("ludic render waits while another command is saving", async (t) => {
  const dir = tempProject(t);
  let done = false;
  const lock = path.join(dir, "ludic");
  let child;
  withProjectLock(dir, () => {
    child = spawn(process.execPath, [CLI, "render", "--dir", dir], { stdio: "ignore" });
    const finished = path.join(lock, "PROGRESS.md");
    const before = fs.statSync(finished).mtimeMs;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500);
    done = fs.statSync(finished).mtimeMs !== before;
  });
  assert.equal(await new Promise((resolve) => child.on("close", resolve)), 0);
  assert.equal(done, false, "the pages were written while the records were locked");
});
