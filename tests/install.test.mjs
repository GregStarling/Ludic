import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findInstalledTargets, installLudic, uninstallLudic } from "../src/install.mjs";
import { namesUnder } from "./files.mjs";

test("install, upgrade, and uninstall preserve existing AGENTS.md and CLAUDE.md user instructions", () => {
  const projDir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-inst-proj-"));
  const homeDir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-inst-home-"));
  try {
    fs.writeFileSync(path.join(projDir, "AGENTS.md"), "# Existing Project Rules\nKeep this untouched.\n");
    fs.writeFileSync(path.join(projDir, "CLAUDE.md"), "# Claude Rules\nAlso keep this.\n");

    installLudic({ target: "all", scope: "project", projectDir: projDir, homeDir });
    // Upgrade / second install should be idempotent (only 1 LUDIC:START marker)
    installLudic({ target: "all", scope: "project", projectDir: projDir, homeDir });

    const agents = fs.readFileSync(path.join(projDir, "AGENTS.md"), "utf8");
    assert.ok(agents.includes("Keep this untouched."));
    assert.equal(agents.split("<!-- LUDIC:START -->").length - 1, 1);

    assert.ok(fs.existsSync(path.join(projDir, ".agents", "skills", "ludic", "SKILL.md")));
    assert.ok(fs.existsSync(path.join(projDir, ".claude", "skills", "ludic", "SKILL.md")));
    assert.ok(fs.existsSync(path.join(projDir, ".codex", "skills", "ludic", "SKILL.md")));
    assert.ok(fs.existsSync(path.join(projDir, ".cursor", "rules", "ludic.mdc")));
    assert.ok(fs.existsSync(path.join(projDir, ".github", "copilot-instructions.md")));

    uninstallLudic({ target: "all", scope: "project", projectDir: projDir, homeDir });

    const agentsAfter = fs.readFileSync(path.join(projDir, "AGENTS.md"), "utf8");
    assert.equal(agentsAfter.trim(), "# Existing Project Rules\nKeep this untouched.");
    assert.equal(fs.existsSync(path.join(projDir, ".agents", "skills", "ludic")), false);
    assert.equal(fs.existsSync(path.join(projDir, ".cursor", "rules", "ludic.mdc")), false);
    assert.equal(fs.existsSync(path.join(projDir, ".github", "copilot-instructions.md")), false);
  } finally {
    fs.rmSync(projDir, { recursive: true, force: true });
    fs.rmSync(homeDir, { recursive: true, force: true });
  }
});

function filesIn(dir) {
  return namesUnder(dir).map((name) => path.join(dir, name)).filter((file) => fs.statSync(file).isFile());
}

test("an installed project finds every cited file, holds no personal path and still works after it is moved", (t) => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-share-"));
  t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const game = path.join(work, "game");
  fs.mkdirSync(game);
  installLudic({ target: "all", projectDir: game, homeDir: path.join(work, "home") });

  const cited = new Set();
  for (const skill of [".agents", ".claude", ".codex"]) {
    for (const file of filesIn(path.join(game, skill, "skills", "ludic"))) {
      for (const [, ref] of fs.readFileSync(file, "utf8").matchAll(/`((?:handbook|starter|runtime|docs|bin|src|adapters|studio|tests)\/[^`\s#]*)/g)) cited.add(ref);
    }
  }
  assert.ok(cited.size > 30);
  const missing = [...cited].filter((ref) => !ref.includes("*") && !fs.existsSync(path.join(game, ".ludic", ref)));
  assert.deepEqual(missing, []);
  // The skill must say that each of these folders is inside Ludic, or an agent looks for it in the game.
  const rule = fs.readFileSync(path.join(game, ".claude", "skills", "ludic", "SKILL.md"), "utf8").match(/Every (.*) path in these playbooks is inside it/)[1];
  for (const folder of new Set([...cited].map((ref) => ref.split("/")[0]))) assert.ok(rule.includes(`\`${folder}/\``), folder);

  const repo = path.resolve("bin", "..");
  for (const file of filesIn(game)) {
    const text = fs.readFileSync(file, "utf8");
    assert.ok(!text.includes(repo) && !text.includes(os.homedir()) && !text.includes(work), file);
  }

  const moved = path.join(work, "another computer", "game");
  fs.mkdirSync(path.dirname(moved));
  fs.renameSync(game, moved);
  const run = (...args) => spawnSync(process.execPath, [path.join(".ludic", "bin", "ludic.mjs"), ...args], { cwd: moved, encoding: "utf8" });
  for (const args of [["init", "--name", "Moved"], ["status"], ["check"], ["tuning-init"], ["upgrade"], ["verify-handbook"]]) {
    const res = run(...args);
    assert.equal(res.status, 0, `${args[0]}: ${res.stderr}`);
  }
  const uninstall = run("uninstall", "--target", "all");
  assert.equal(uninstall.status, 0, uninstall.stderr);
  assert.ok(filesIn(moved).every((file) => file.startsWith(path.join(moved, "ludic"))));
});

test("install never replaces a .ludic folder that Ludic did not make", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-own-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, ".ludic"));
  fs.writeFileSync(path.join(dir, ".ludic", "mine.txt"), "keep");
  assert.throws(() => installLudic({ target: "claude", projectDir: dir }), /was not made by Ludic/);
  uninstallLudic({ target: "claude", projectDir: dir });
  assert.equal(fs.readFileSync(path.join(dir, ".ludic", "mine.txt"), "utf8"), "keep");
  assert.deepEqual(fs.readdirSync(dir), [".ludic"]);
});

test("an incomplete copy says so and can be repaired, and shared skills stay while a tool needs them", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-repair-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const options = { projectDir: dir, homeDir: path.join(dir, "home") };
  installLudic({ ...options, target: "cursor" });
  installLudic({ ...options, target: "antigravity" });
  const run = (program = "ludic.mjs") => spawnSync(process.execPath, [path.join(dir, ".ludic", "bin", program), "--version"], { encoding: "utf8", input: "" });
  assert.equal(run().status, 0);
  fs.rmSync(path.join(dir, ".ludic", "src"), { recursive: true });
  for (const program of ["ludic.mjs", "ludic-mcp.mjs"]) {
    assert.match(run(program).stderr, /^Error: This copy of Ludic is incomplete \(missing: src\/cli\.mjs, src\/mcp\.mjs, .* more\)/);
  }
  for (const gone of ["bin", "VERSION"]) fs.rmSync(path.join(dir, ".ludic", gone), { recursive: true });
  installLudic({ ...options, target: "cursor" });
  assert.equal(run().status, 0);
  assert.deepEqual(fs.readdirSync(dir).filter((name) => name.startsWith(".ludic")), [".ludic"]);

  uninstallLudic({ ...options, target: "antigravity" });
  assert.ok(fs.existsSync(path.join(dir, ".agents", "skills", "ludic", "SKILL.md")));
  uninstallLudic({ ...options, target: "cursor" });
  assert.equal(fs.existsSync(path.join(dir, ".agents", "skills", "ludic")), false);
  assert.equal(fs.existsSync(path.join(dir, ".ludic")), false);

  spawnSync("git", ["init", "-q"], { cwd: dir });
  fs.writeFileSync(path.join(dir, ".gitignore"), "[Bb]in/\n");
  assert.match(installLudic({ ...options, target: "claude" })[0].warning, /"\[Bb\]in\/" in \.gitignore, line 1, ignores \.ludic\/bin/);
  fs.appendFileSync(path.join(dir, ".gitignore"), "!/.ludic/**\n");
  assert.equal(installLudic({ ...options, target: "claude" })[0].warning, undefined);
});

const SKILL = ["skills", "ludic"];
const workFolder = (t, name = "my игра ") => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), name));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const cli = (cwd, ...args) => spawnSync(process.execPath, [path.join(cwd, ".ludic", "bin", "ludic.mjs"), ...args], { cwd, encoding: "utf8" });
const git = (cwd, ...args) => {
  const res = spawnSync("git", ["-c", "user.name=a", "-c", "user.email=a@b", ...args], { cwd, encoding: "utf8" });
  assert.equal(res.status, 0, res.stderr);
};

test("every link in the installed copy leads to a file", (t) => {
  const dir = workFolder(t);
  installLudic({ target: "claude", projectDir: dir });
  const broken = [];
  for (const file of filesIn(dir).filter((name) => name.endsWith(".md"))) {
    for (const [, link] of fs.readFileSync(file, "utf8").matchAll(/\]\(([^)#\s]+)[^)]*\)/g)) {
      if (!/^(https?|mailto):/.test(link) && !fs.existsSync(path.resolve(path.dirname(file), decodeURI(link)))) broken.push(path.relative(dir, file) + " -> " + link);
    }
  }
  assert.deepEqual(broken, []);
});

test("install names the rule that hides Ludic's files from Git, and its advice repairs a teammate's copy", (t) => {
  for (const rule of ["*.mjs", "web/", "project/", ".*"]) {
    const work = workFolder(t);
    const dir = path.join(work, "game");
    write(path.join(dir, ".gitignore"), "# mine\n" + rule + "\n");
    git(dir, "init", "-q");
    const { warning } = installLudic({ target: "claude", projectDir: dir })[0];
    assert.ok(warning.includes('"' + rule + '" in .gitignore, line 2'), warning);

    git(dir, "add", "-A");
    git(dir, "commit", "-q", "--allow-empty", "-m", "x");
    if (rule === "web/") {
      git(work, "clone", "-q", "game", "broken");
      const res = cli(path.join(work, "broken"), "status");
      assert.equal(res.status, 1);
      assert.match(res.stderr, /^Error: This copy of Ludic is incomplete \(missing: runtime\/web\/ludic-bots\.js, runtime\/web\/ludic-feel\.js, runtime\/web\/ludic-runtime\.js, runtime\/web\/ludic-sfx\.js\)/);
      assert.match(res.stderr, /upgrade --dir ".*broken"/);
    }
    git(dir, "add", ...warning.match(/git add (--force -- .*)$/)[1].split(" "));
    git(dir, "commit", "-qm", "y");
    git(work, "clone", "-q", "game", "mate");
    const mate = path.join(work, "mate");
    assert.equal(cli(mate, "init", "--name", "Mate").status, 0, rule);
    assert.equal(cli(mate, "scaffold", "--dir", "toy").status, 0, rule);
    assert.ok(fs.existsSync(path.join(mate, ".claude", ...SKILL, "SKILL.md")), rule);
    assert.equal(installLudic({ target: "claude", projectDir: dir })[0].warning, undefined);
  }
  const named = workFolder(t);
  git(named, "init", "-q");
  write(path.join(named, ".gitignore"), "*.md\n!/.ludic/**\n");
  assert.match(installLudic({ target: "claude", projectDir: named })[0].warning, /git add --force -- \.claude\/skills\/ludic$/);
});

test("a skill or rule of the same name that is not Ludic's is never replaced or removed", (t) => {
  for (const [target, file] of [["claude", ".claude/skills/ludic/SKILL.md"], ["cursor", ".cursor/rules/ludic.mdc"]]) {
    const dir = workFolder(t);
    write(path.join(dir, file), "---\nname: ludic\n---\nmine\n");
    write(path.join(dir, path.dirname(file), "more.md"), "mine too");
    const before = filesIn(dir);
    for (const which of [target, "all"]) assert.throws(() => installLudic({ target: which, projectDir: dir }), /was not made by Ludic.*Nothing was installed/);
    assert.deepEqual(filesIn(dir), before);
    const done = uninstallLudic({ target: "all", projectDir: dir });
    assert.ok(done.some((entry) => entry.actions.some((a) => a.startsWith("left alone"))));
    assert.deepEqual(uninstallLudic({ projectDir: dir }), []);
    assert.deepEqual(filesIn(dir), before);
  }
});

test("files that people add beside Ludic's survive an upgrade and an uninstall, and outdated ones go", (t) => {
  const dir = workFolder(t);
  installLudic({ target: "claude", projectDir: dir });
  const mine = [".ludic/my-notes.md", ".ludic/handbook/ours.md", ".claude/skills/ludic/references/team.md"].map((file) => path.join(dir, file));
  for (const file of mine) write(file, "mine");
  // As if the version before this one had two more files.
  const recordFile = path.join(dir, ".ludic", "installed.json");
  const record = JSON.parse(fs.readFileSync(recordFile, "utf8"));
  const old = ["skills/ludic/references/old.md", "src/old.mjs"];
  fs.writeFileSync(recordFile, JSON.stringify({ ...record, files: [...record.files, ...old] }));
  for (const file of [...old.map((name) => path.join(dir, ".ludic", name)), path.join(dir, ".claude", ...SKILL, "references", "old.md")]) write(file, "old");

  const [upgraded] = installLudic({ target: "claude", projectDir: dir });
  assert.match(upgraded.actions.join("\n"), /kept files that are not Ludic's.*my-notes\.md/);
  assert.equal(filesIn(dir).filter((file) => /[\\/]old\.m/.test(file)).length, 0);
  const removed = uninstallLudic({ projectDir: dir });
  assert.match(JSON.stringify(removed), /left files that are not Ludic's.*team\.md/);
  assert.deepEqual(filesIn(dir).sort(), mine.sort());

  // Ludic must not take over a name that someone already uses.
  const other = workFolder(t);
  installLudic({ target: "claude", projectDir: other });
  const otherRecord = path.join(other, ".ludic", "installed.json");
  fs.writeFileSync(otherRecord, JSON.stringify({ ...record, files: record.files.filter((file) => file !== "src/audit.mjs") }));
  fs.writeFileSync(path.join(other, ".ludic", "src", "audit.mjs"), "mine");
  assert.throws(() => installLudic({ target: "claude", projectDir: other }), /audit\.mjs was not made by Ludic/);
});

test("the list of installed files is the same for everyone and cannot point outside the folder", { skip: process.platform === "win32" }, (t) => {
  const [a, b] = [workFolder(t), workFolder(t)];
  for (const [dir, targets] of [[a, ["cursor", "claude"]], [b, ["claude", "cursor"]]]) for (const target of targets) installLudic({ target, projectDir: dir });
  const recordOf = (dir) => fs.readFileSync(path.join(dir, ".ludic", "installed.json"), "utf8");
  assert.equal(recordOf(a), recordOf(b));
  assert.deepEqual(JSON.parse(recordOf(a)).tools, ["claude", "cursor"]);
  assert.ok(!/20\d\d-/.test(recordOf(a)) && !recordOf(a).includes(a));

  const outside = workFolder(t);
  write(path.join(outside, "thesis.md"), "x");
  const record = JSON.parse(recordOf(a));
  const up = path.relative(path.join(a, ".ludic"), path.join(outside, "thesis.md"));
  fs.symlinkSync(outside, path.join(a, ".ludic", "link"));
  fs.writeFileSync(path.join(a, ".ludic", "installed.json"), JSON.stringify({ ...record, files: [...record.files, up, path.join(outside, "thesis.md"), "link/thesis.md"] }));
  uninstallLudic({ projectDir: a });
  assert.ok(fs.existsSync(path.join(outside, "thesis.md")));

  // Some people link the skill folder to a clone.
  fs.symlinkSync(outside, path.join(b, ".claude", "skills", "linked"));
  fs.rmSync(path.join(b, ".claude", ...SKILL), { recursive: true });
  fs.renameSync(path.join(b, ".claude", "skills", "linked"), path.join(b, ".claude", ...SKILL));
  assert.throws(() => installLudic({ target: "claude", projectDir: b }), /is a link/);
  uninstallLudic({ projectDir: b });
  assert.deepEqual(fs.readdirSync(outside), ["thesis.md"]);
});

test("removing one tool leaves the others working, also for installs without a list", (t) => {
  const skillOf = (dir) => fs.existsSync(path.join(dir, ".agents", ...SKILL, "SKILL.md"));
  const dir = workFolder(t);
  installLudic({ target: "antigravity", projectDir: dir });
  installLudic({ target: "cursor", projectDir: dir });
  assert.match(JSON.stringify(uninstallLudic({ target: "cursor", projectDir: dir })), /kept skill, because antigravity uses it/);
  assert.ok(skillOf(dir));
  assert.equal(cli(dir, "--version").status, 0);
  assert.deepEqual(findInstalledTargets({ projectDir: dir }), ["antigravity"]);

  for (const target of ["cursor", "copilot"]) {
    installLudic({ target, projectDir: dir });
    uninstallLudic({ target: "antigravity", projectDir: dir });
    uninstallLudic({ target, projectDir: dir });
    assert.deepEqual(filesIn(dir), []);
  }

  const old = workFolder(t);
  const forget = () => fs.rmSync(path.join(old, ".ludic", "installed.json"));
  installLudic({ target: "cursor", projectDir: old });
  forget();
  assert.match(JSON.stringify(uninstallLudic({ target: "cursor", projectDir: old })), /kept skill, because antigravity may use it/);
  assert.ok(skillOf(old));
  write(path.join(old, ".ludic", "notes.md"), "mine");
  installLudic({ target: findInstalledTargets({ projectDir: old }), projectDir: old });
  forget();
  uninstallLudic({ projectDir: old });
  assert.deepEqual(filesIn(old), [path.join(old, ".ludic", "notes.md")]);
});

test("uninstall without a target removes every tool it finds and says when there is none", (t) => {
  const dir = workFolder(t);
  installLudic({ target: "claude", projectDir: dir });
  const run = () => spawnSync(process.execPath, [path.resolve("bin/ludic.mjs"), "uninstall", "--dir", dir], { encoding: "utf8" });
  assert.match(run().stdout, /removed skill/);
  assert.deepEqual(filesIn(dir), []);
  assert.match(run().stderr, /No installed Ludic found here/);
});

test("text around Ludic's block comes back byte for byte", (t) => {
  const dir = workFolder(t);
  const file = path.join(dir, "CLAUDE.md");
  const marks = "We keep text between `<!-- LUDIC:START -->` and the end marker.\nImportant rule.\n";
  const example = "<!-- LUDIC:START -->\nan example\n<!-- LUDIC:END -->\nImportant rule.\n";
  for (const text of ["", "no newline", "one\n", "two\n\n\n", "\n\n# Rules\r\nkeep\r\n\r\n", marks, example, "<!-- LUDIC:START -->\nImportant rule.\n", Buffer.from([0x63, 0xe9, 0x0a])]) {
    fs.writeFileSync(file, text);
    installLudic({ target: "claude", projectDir: dir });
    const once = fs.readFileSync(file);
    installLudic({ target: "claude", projectDir: dir });
    assert.deepEqual(fs.readFileSync(file), once);
    assert.equal(once.toString().split("## Ludic Game Design Methodology").length, 2);
    uninstallLudic({ target: "claude", projectDir: dir });
    assert.deepEqual(fs.readFileSync(file), Buffer.from(text));
  }
  fs.rmSync(file);
  installLudic({ target: "claude", projectDir: dir });
  fs.appendFileSync(file, "    indented\n");
  uninstallLudic({ target: "claude", projectDir: dir });
  assert.equal(fs.readFileSync(file, "utf8"), "    indented\n");
});
