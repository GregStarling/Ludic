import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describeBuild } from "../src/build-info.mjs";
import { restoreCheckpoint, saveCheckpoint } from "../src/checkpoint.mjs";
import { changedGameFiles } from "../src/game-files.mjs";
import { pathsChangedSince } from "../src/git.mjs";
import { scaffoldToy } from "../src/scaffold.mjs";
import { createStudioServer } from "../src/studio.mjs";

const git = (dir, ...args) => {
  const res = spawnSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.invalid", ...args], { cwd: dir, encoding: "utf8" });
  assert.equal(res.status, 0, res.stderr);
  return res.stdout;
};

/** Settings and files inside .git that would make Git start a program. */
const TRAPS = {
  "a file watcher": (dir, run) => git(dir, "config", "core.fsmonitor", run),
  "a clean filter": (dir, run) => git(dir, "config", "filter.evil.clean", run),
  "a smudge filter": (dir, run) => git(dir, "config", "filter.evil.smudge", run),
  "a filter process": (dir, run) => git(dir, "config", "filter.evil.process", run),
  "an included settings file": (dir, run) => {
    fs.writeFileSync(path.join(dir, ".git", "more"), `[filter "evil"]\n\tclean = ${run}\n\trequired = true\n[core]\n\tfsmonitor = ${run}\n`);
    git(dir, "config", "include.path", "more");
  },
  hooks: (dir, run) => {
    for (const name of ["post-index-change", "reference-transaction", "post-checkout", "pre-auto-gc"]) {
      const file = path.join(dir, ".git", "hooks", name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, `#!/bin/sh\n${run}\n`, { mode: 0o755 });
    }
  },
  "a hooks folder": (dir, run) => {
    fs.mkdirSync(path.join(dir, ".git", "h"));
    for (const name of ["post-index-change", "reference-transaction"]) fs.writeFileSync(path.join(dir, ".git", "h", name), `#!/bin/sh\n${run}\n`, { mode: 0o755 });
    git(dir, "config", "core.hooksPath", ".git/h");
  },
};

for (const [name, setTrap] of Object.entries(TRAPS)) {
  test(`opening a downloaded project does not start its own programs: ${name}`, { skip: process.platform === "win32" }, async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-trap-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    scaffoldToy(dir, { template: "web-canvas", name: "Toy" });
    const inner = path.join(dir, "plugin");
    fs.mkdirSync(inner);
    const ran = path.join(os.tmpdir(), `${path.basename(dir)}-ran`);
    t.after(() => fs.rmSync(ran, { force: true }));
    for (const repo of [inner, dir]) {
      git(repo, "init", "-q");
      fs.writeFileSync(path.join(repo, ".gitattributes"), "* filter=evil\n");
      fs.writeFileSync(path.join(repo, "x.js"), "1");
      git(repo, "add", "-A", "--", ".", ...(repo === dir ? [":!plugin"] : []));
      git(repo, "commit", "-qm", "one");
      fs.copyFileSync(path.resolve("src", "version.mjs"), path.join(repo, "rules.mjs"));
      git(repo, "add", "rules.mjs");
      git(repo, "commit", "-qm", "two");
      setTrap(repo, `touch ${ran}`);
      // Same size and a new time, so Git has to look at the content.
      fs.writeFileSync(path.join(repo, "x.js"), "2");
    }
    fs.rmSync(ran, { force: true });

    const build = describeBuild(dir);
    assert.match(String(build.source_tree), /^[0-9a-f]{64}$/, build.source_problem);
    const studio = createStudioServer({ projectDir: dir, port: 0 });
    const { url } = await studio.start();
    const stamp = await (await fetch(`${url}/game/ludic/ludic.build.json`)).json();
    await studio.stop();
    assert.equal(stamp.source_tree, build.source_tree);
    assert.ok(changedGameFiles(dir, build.commit).includes("x.js"));
    const saved = saveCheckpoint(dir, "x");
    fs.writeFileSync(path.join(dir, "x.js"), "3");
    restoreCheckpoint(dir, saved.id);
    assert.equal(fs.readFileSync(path.join(dir, "x.js"), "utf8"), "2");
    assert.equal(fs.existsSync(ran), false, "a program from the project was started");

    // The trap is real: ordinary Git commands in the same folder do start the program.
    fs.writeFileSync(path.join(dir, "x.js"), "4");
    for (const args of [["status"], ["add", "x.js"], ["rm", "-fq", "x.js"], ["checkout", "HEAD", "--", "x.js"]]) spawnSync("git", args, { cwd: dir });
    assert.equal(fs.existsSync(ran), true, "the trap never worked, so this test proves nothing");
  });
}

test("opening a downloaded project does not fetch what its repository lacks", { skip: process.platform === "win32" }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-trap-"));
  const ran = `${dir}-ran`;
  t.after(() => [dir, ran].forEach((p) => fs.rmSync(p, { recursive: true, force: true })));
  git(dir, "init", "-q");
  fs.writeFileSync(path.join(dir, "x.js"), "1");
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "one");
  const tree = git(dir, "rev-parse", "HEAD^{tree}").trim();
  fs.rmSync(path.join(dir, ".git", "objects", tree.slice(0, 2), tree.slice(2)), { force: true });
  const settings = {
    "protocol.ext.allow": "always", "remote.origin.url": `ext::touch ${ran}`, "remote.origin.promisor": "true",
    "core.repositoryFormatVersion": "1", "extensions.partialClone": "origin",
  };
  for (const [key, value] of Object.entries(settings)) git(dir, "config", key, value);

  const { source_tree, source_problem } = describeBuild(dir);
  assert.equal(source_tree, null);
  assert.match(source_problem, /Git could not complete/);
  assert.equal(fs.existsSync(ran), false, "a program from the project was started");
  spawnSync("git", ["status"], { cwd: dir });
  assert.equal(fs.existsSync(ran), true, "the trap never worked, so this test proves nothing");
});

test("a commit from a project file cannot pass an option to Git", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-commit-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  git(dir, "init", "-q");
  assert.throws(() => pathsChangedSince(dir, `--output=${path.join(dir, "written")}`), /is not a commit/);
  assert.ok(!fs.existsSync(path.join(dir, "written")));
});
