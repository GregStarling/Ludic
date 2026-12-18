import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleMcpRequest } from "../src/mcp.mjs";
import { planGeneration, reserveGeneration, setSpendCap, settleGeneration, spendStatus } from "../src/spend.mjs";
import { initProject } from "../src/state.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(REPO, "bin", "ludic.mjs");

function project(t) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-spend-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  initProject(dir, { name: "Spend Guard" });
  return dir;
}

const personConfirm = (name = "Greg") => ({ name, at: new Date().toISOString(), via: "terminal" });

test("spendStatus defaults to $0 cap and creates zero files on projects that never use paid generation", (t) => {
  const dir = project(t);
  const status = spendStatus(dir);
  assert.equal(status.cap_usd, 0);
  assert.equal(status.remaining_usd, 0);
  assert.equal(status.ledger_exists, false);
  assert.equal(fs.existsSync(path.join(dir, "ludic", "spend")), false);
});

test("setSpendCap requires human Studio or terminal confirmation and refuses non-human calls", (t) => {
  const dir = project(t);
  assert.throws(() => setSpendCap(dir, { limitUsd: 5, confirmation: { name: "Bot", at: new Date().toISOString(), via: "mcp" } }));
  const updated = setSpendCap(dir, { limitUsd: 1.0, perJobUsd: 0.5, reason: "Test one door sprite", confirmation: personConfirm("Alice") });
  assert.equal(updated.cap_usd, 1);
  assert.equal(updated.per_job_cap_usd, 0.5);
  assert.equal(updated.cap_set_by, "Alice");
  assert.ok(fs.existsSync(path.join(dir, "ludic", "spend", ".gitignore")));
});

test("plan, reserve, settle, cache hit, timeout lock, rejected receipt, and secret guard all enforce budget honestly", (t) => {
  const dir = project(t);
  fs.writeFileSync(path.join(dir, "sketch.png"), "mock-sketch-bytes");

  // 1. At $0 cap, planning flags approval_required and reserveGeneration refuses.
  const firstPlan = planGeneration(dir, {
    asset: "door_front_v01",
    purpose: "Check door proportions against sketch",
    stage: "concept",
    provider: "fal",
    model: "bytedance/seedream/v5.5/edit",
    estimateUsd: 0.0645,
    inputs: ["sketch.png"],
    settings: { image_size: "auto_2K", num_images: 1 },
    nextTest: "Overlay front view on graybox door",
  });
  assert.equal(firstPlan.within_cap, false);
  assert.equal(firstPlan.approval_required, true);
  assert.throws(() => reserveGeneration(dir, firstPlan.job.id), /Spend cap is \$0\.00/);

  // 2. Human authorizes $1.00 total / $0.50 per job
  setSpendCap(dir, { limitUsd: 1.0, perJobUsd: 0.5, confirmation: personConfirm("Greg") });

  const plan2 = planGeneration(dir, {
    asset: "door_front_v02",
    purpose: "Check door proportions against sketch",
    stage: "concept",
    provider: "fal",
    model: "bytedance/seedream/v5.5/edit",
    estimateUsd: 0.0645,
    inputs: ["sketch.png"],
    settings: { image_size: "auto_2K", num_images: 1 },
  });
  assert.equal(plan2.within_cap, true);

  // Reserve locks estimate
  const reserved = reserveGeneration(dir, plan2.job.id, { requestId: "req_12345" });
  assert.equal(reserved.summary.reserved_usd, 0.0645);
  assert.equal(reserved.summary.committed_usd, 0.0645);

  // Settle replaces reservation with actual charge (never double-counts)
  const settled = settleGeneration(dir, plan2.job.id, {
    status: "billed",
    billedUsd: 0.0645,
    localFile: "sketch.png",
    outcome: "Approved front reference",
  });
  assert.equal(settled.summary.reserved_usd, 0);
  assert.equal(settled.summary.billed_usd, 0.0645);
  assert.equal(settled.summary.committed_usd, 0.0645);

  // Identical input + settings triggers cache hit warning
  const dup = planGeneration(dir, {
    asset: "door_front_dup",
    purpose: "Accidentally regenerate same sketch",
    provider: "fal",
    model: "bytedance/seedream/v5.5/edit",
    estimateUsd: 0.0645,
    inputs: ["sketch.png"],
    settings: { num_images: 1, image_size: "auto_2K" },
  });
  assert.equal(dup.cache_hit?.job_id, plan2.job.id);

  // Rejected asset still keeps receipt & counts toward spend
  const rejPlan = planGeneration(dir, {
    asset: "door_mesh_v01",
    purpose: "Test 3D silhouette",
    provider: "fal",
    model: "tripo3d/h3.5/image-to-3d",
    estimateUsd: 0.4,
  });
  reserveGeneration(dir, rejPlan.job.id);
  const rejSettled = settleGeneration(dir, rejPlan.job.id, {
    status: "rejected",
    billedUsd: 0.4,
    outcome: "Back face missing",
  });
  assert.equal(rejSettled.summary.billed_usd, 0.4645);

  // Timeout keeps funds locked in timeout_pending so cap cannot be double-spent
  const toPlan = planGeneration(dir, {
    asset: "door_mesh_v02",
    purpose: "Retry with multiview",
    provider: "fal",
    model: "tripo3d/h3.5/multiview-to-3d",
    estimateUsd: 0.45,
  });
  reserveGeneration(dir, toPlan.job.id);
  const timedOut = settleGeneration(dir, toPlan.job.id, { status: "timeout", outcome: "Network timeout" });
  assert.equal(timedOut.summary.timeout_pending_usd, 0.45);
  assert.equal(timedOut.summary.remaining_usd, 0.0855);

  // Trying another $0.10 job now fails because timeout_pending holds the remaining headroom
  const overPlan = planGeneration(dir, {
    asset: "sfx_click",
    purpose: "Door click",
    provider: "fal",
    model: "elevenlabs/sound-effects/v3",
    estimateUsd: 0.1,
  });
  assert.equal(overPlan.within_cap, false);
  assert.throws(() => reserveGeneration(dir, overPlan.job.id), /exceeds remaining budget/);

  // Secret / signed URL rejection
  assert.throws(
    () => planGeneration(dir, {
      asset: "bad",
      purpose: ["sk", "proj", "secretkey1234567890"].join("-"),
      provider: "fal",
      model: "x",
      estimateUsd: 0.01,
    }),
    /Keep secrets out/
  );
  assert.throws(
    () => planGeneration(dir, {
      asset: "bad2",
      purpose: "https://storage.example.com/file.png?X-Amz-Signature=abcdef1234567890",
      provider: "fal",
      model: "x",
      estimateUsd: 0.01,
    }),
    /Keep secrets out/
  );
});

test("spend CLI and MCP tools read and plan safely without human terminal cap bypass", async (t) => {
  const dir = project(t);
  const cliStatus = spawnSync(process.execPath, [CLI, "spend", "--dir", dir], { cwd: REPO, encoding: "utf8" });
  assert.equal(cliStatus.status, 0, cliStatus.stderr);
  assert.equal(JSON.parse(cliStatus.stdout).cap_usd, 0);

  const cliCap = spawnSync(process.execPath, [CLI, "spend-cap", "--limit", "5", "--dir", dir], { cwd: REPO, encoding: "utf8" });
  assert.notEqual(cliCap.status, 0);
  assert.ok(cliCap.stderr.includes("Only a person can do this"));

  const mcpStatus = await handleMcpRequest({
    jsonrpc: "2.0",
    id: 4,
    method: "tools/call",
    params: { name: "ludic_spend_status", arguments: { dir } },
  });
  assert.equal(mcpStatus.result.structuredContent.cap_usd, 0);

  const mcpPlan = await handleMcpRequest({
    jsonrpc: "2.0",
    id: 5,
    method: "tools/call",
    params: {
      name: "ludic_spend_plan",
      arguments: { dir, asset: "hero_sheet", purpose: "Silhouette check", provider: "fal", model: "seedream", estimate_usd: 0.05 },
    },
  });
  assert.equal(mcpPlan.result.structuredContent.approval_required, true);
});

test("asset-record --gen-id links non-sensitive provider/model provenance without copying prices into ASSETS.json", (t) => {
  const dir = project(t);
  fs.mkdirSync(path.join(dir, "art"), { recursive: true });
  fs.writeFileSync(path.join(dir, "art", "door.png"), "mock-png-bytes");

  const planned = planGeneration(dir, {
    asset: "door_front",
    purpose: "Match door proportions",
    provider: "fal",
    model: "bytedance/seedream/v5.5/edit",
    estimateUsd: 0.0645,
  });

  const recCli = spawnSync(
    process.execPath,
    [CLI, "asset-record", "art/door.png", "--gen-id", planned.job.id, "--license", "Provider Terms", "--proof", "https://example.com/terms", "--dir", dir],
    { cwd: REPO, encoding: "utf8" }
  );
  assert.equal(recCli.status, 0, recCli.stderr);
  const res = JSON.parse(recCli.stdout);
  const rec = res.recorded[0];
  assert.equal(rec.source, "generated");
  assert.equal(rec.tool, "fal");
  assert.equal(rec.model, "bytedance/seedream/v5.5/edit");
  assert.equal(rec.gen_id, planned.job.id);
  assert.equal("estimate_usd" in rec, false);
  assert.equal("billed_micro" in rec, false);

  const missingCli = spawnSync(
    process.execPath,
    [CLI, "asset-record", "art/door.png", "--gen-id", "GEN-999", "--dir", dir],
    { cwd: REPO, encoding: "utf8" }
  );
  assert.notEqual(missingCli.status, 0);
  assert.ok(missingCli.stderr.includes("GEN-999"));
});
