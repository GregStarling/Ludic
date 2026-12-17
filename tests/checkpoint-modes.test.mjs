import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { restoreCheckpoint, saveCheckpoint } from "../src/checkpoint.mjs";

test("going back to a checkpoint keeps a private file private and takes over only Git's executable bit", { skip: process.platform === "win32" }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-modes-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal(spawnSync("git", ["init", "-q"], { cwd: dir }).status, 0);
  const file = (name) => path.join(dir, name);
  const mode = (name) => fs.statSync(file(name)).mode & 0o777;
  fs.writeFileSync(file("secrets.env"), "TOKEN=1\n");
  fs.writeFileSync(file("run.sh"), "echo 1\n");
  fs.chmodSync(file("secrets.env"), 0o600);
  fs.chmodSync(file("run.sh"), 0o700);
  const saved = saveCheckpoint(dir, "before");
  fs.writeFileSync(file("secrets.env"), "TOKEN=2\n");
  fs.writeFileSync(file("run.sh"), "echo 2\n");
  fs.chmodSync(file("run.sh"), 0o600);

  restoreCheckpoint(dir, saved.id);
  assert.equal(fs.readFileSync(file("secrets.env"), "utf8"), "TOKEN=1\n");
  assert.equal(mode("secrets.env"), 0o600);
  assert.equal(mode("run.sh"), 0o700, "Git saved it as executable");
});
