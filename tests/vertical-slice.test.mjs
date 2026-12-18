import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleMcpRequest } from "../src/mcp.mjs";
import { adoptProject, initProject, loadState } from "../src/state.mjs";
import { setVerticalSlice, verticalSliceSummary } from "../src/vertical-slice.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(REPO, "bin", "ludic.mjs");

test("verticalSliceSummary stays invisible in lightweight/early stages and rolls up 4 axes from Stage 7 or when named", async (t) => {
  const lightDir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-slice-light-"));
  const stdDir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-slice-std-"));
  t.after(() => {
    fs.rmSync(lightDir, { recursive: true, force: true });
    fs.rmSync(stdDir, { recursive: true, force: true });
  });

  initProject(lightDir, { name: "Jam Game", scale: "lightweight" });
  assert.equal(verticalSliceSummary(lightDir, loadState(lightDir)), null);

  adoptProject(stdDir, { name: "Block Slice", stage: 7, scale: "standard" });
  const initial = verticalSliceSummary(stdDir, loadState(stdDir));
  assert.ok(initial);
  assert.deepEqual(initial.axes, {
    playability: "not_run",
    feel: "not_saved",
    style: "not_run",
    performance: "not_run",
  });
  assert.equal(initial.ready, false);

  // Name the slice via CLI
  const sliceCli = spawnSync(
    process.execPath,
    [CLI, "slice", "--name", "Waterfront Block A", "--notes", "One complete playable street block", "--dir", stdDir, "--json"],
    { cwd: REPO, encoding: "utf8" }
  );
  assert.equal(sliceCli.status, 0, sliceCli.stderr);
  assert.equal(JSON.parse(sliceCli.stdout).name, "Waterfront Block A");

  // Record a custom playability pass + a feel baseline file
  const checkCli = spawnSync(
    process.execPath,
    [CLI, "run-check", "--kind", "playability", "--dir", stdDir, "--", process.execPath, "-e", "process.exit(0)"],
    { cwd: REPO, encoding: "utf8" }
  );
  assert.equal(checkCli.status, 0, checkCli.stderr);
  fs.writeFileSync(path.join(stdDir, "ludic", "feel-baseline.json"), JSON.stringify({ metrics: {} }));

  const updated = setVerticalSlice(stdDir, { name: "Waterfront Block A" });
  assert.equal(updated.axes.playability, "passed");
  assert.equal(updated.axes.feel, "locked");
  assert.equal(updated.ready, false);

  const handoff = fs.readFileSync(path.join(stdDir, "ludic", "HANDOFF.md"), "utf8");
  assert.ok(handoff.includes("## Vertical Slice"));
  assert.ok(handoff.includes("Waterfront Block A"));
  assert.ok(handoff.includes("- **Playability:** passed"));
  assert.ok(handoff.includes("- **Feel Baseline:** locked"));

  const statusCli = spawnSync(process.execPath, [CLI, "status", "--dir", stdDir], { cwd: REPO, encoding: "utf8" });
  assert.equal(statusCli.status, 0, statusCli.stderr);
  assert.ok(statusCli.stdout.includes("Vertical slice (Waterfront Block A)"));

  const mcp = await handleMcpRequest({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "ludic_status", arguments: { dir: stdDir } },
  });
  assert.equal(mcp.result.structuredContent.vertical_slice.name, "Waterfront Block A");
  assert.equal(mcp.result.structuredContent.vertical_slice.axes.playability, "passed");
});
