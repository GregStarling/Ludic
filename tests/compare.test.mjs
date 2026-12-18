import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { findBrowser } from "../src/browser.mjs";
import { compareImagePairs, compareRuns, diffPngFiles } from "../src/compare.mjs";
import { handleMcpRequest } from "../src/mcp.mjs";
import { crc32 } from "../src/media-headers.mjs";
import { scaffoldToy } from "../src/scaffold.mjs";
import { initProject } from "../src/state.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(REPO, "bin", "ludic.mjs");

let skip = false;
try {
  findBrowser();
} catch (err) {
  skip = err.message;
}

function encodePng(width, height, rgba) {
  const chunk = (type, data) => {
    const typeBuf = Buffer.from(type, "latin1");
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(data, crc32(typeBuf)), 0);
    return Buffer.concat([len, typeBuf, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const rows = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y += 1) {
    const rowAt = y * (1 + width * 4);
    rows[rowAt] = 0;
    rgba.copy(rows, rowAt + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function solidPng(width, height, [r, g, b, a], patch = null) {
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const inPatch = patch && x >= patch.x && x < patch.x + patch.w && y >= patch.y && y < patch.y + patch.h;
      const c = inPatch ? patch.color : [r, g, b, a];
      rgba[i] = c[0];
      rgba[i + 1] = c[1];
      rgba[i + 2] = c[2];
      rgba[i + 3] = c[3];
    }
  }
  return encodePng(width, height, rgba);
}

test("diffPngFiles computes exact pixel changes, bounds, and dimension mismatches without a browser", async (t) => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-cmp-static-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  initProject(dir, { name: "Compare Static" });

  const a = path.join(dir, "a.png");
  const b = path.join(dir, "b.png");
  const c = path.join(dir, "c.png");
  fs.writeFileSync(a, solidPng(10, 10, [20, 30, 40, 255]));
  fs.writeFileSync(b, solidPng(10, 10, [20, 30, 40, 255], { x: 2, y: 3, w: 4, h: 5, color: [220, 30, 40, 255] }));
  fs.writeFileSync(c, solidPng(12, 10, [20, 30, 40, 255]));

  const same = await diffPngFiles(a, a);
  assert.equal(same.matched_dimensions, true);
  assert.equal(same.changed_pixels, 0);
  assert.equal(same.changed_percent, 0);

  const changed = await diffPngFiles(a, b);
  assert.equal(changed.matched_dimensions, true);
  assert.equal(changed.changed_pixels, 20);
  assert.equal(changed.changed_percent, 20);
  assert.deepEqual(changed.changed_bounds, { x: 2, y: 3, width: 4, height: 5 });

  const mismatch = await diffPngFiles(a, c);
  assert.equal(mismatch.matched_dimensions, false);

  const pair = await compareImagePairs(dir, {
    before: "a.png",
    after: "b.png",
    title: "Door Latch Contrast",
    conditionsA: { camera: "front", fov: 60 },
    conditionsB: { camera: "angled", fov: 60 },
    evidenceKind: "concept_art",
  });
  assert.equal(pair.evidence_kind, "concept_art");
  assert.ok(pair.condition_mismatches.some((m) => m.includes("camera")));
  assert.ok(fs.existsSync(path.join(dir, pair.viewer)));
  assert.ok(fs.existsSync(path.join(dir, "ludic", "comparisons", ".gitignore")));
  const html = fs.readFileSync(path.join(dir, pair.viewer), "utf8");
  assert.ok(html.includes("Thumbnail (160px silhouette)"));
  assert.ok(html.includes("Grayscale (value contrast)"));
  assert.ok(html.includes("Provenance: concept_art"));
});

test("compareRuns captures matched before/after frames, state diffs, and pixel diffs on a real game", { skip }, async (t) => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-cmp-live-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  scaffoldToy(dir, { template: "web-canvas", name: "Compare Live" });

  const steps = [{ frames: 20, inputs: { move: 1 }, label: "run-right" }];
  const manifest = await compareRuns(dir, {
    steps,
    seed: 7,
    setB: { moveSpeed: 420 },
    title: "Move speed 260 vs 420",
  });

  assert.equal(manifest.evidence_kind, "scripted_capture");
  assert.equal(manifest.first_state_divergence_step, 1);
  assert.equal(manifest.frames.length, 2);
  assert.equal(manifest.frames[0].visual_diff.changed_percent, 0);
  assert.ok(manifest.frames[1].state_diff.x.after > manifest.frames[1].state_diff.x.before);
  assert.ok(manifest.frames[1].visual_diff.changed_percent > 0);
  assert.ok(fs.existsSync(path.join(dir, manifest.viewer)));

  const cli = spawnSync(
    process.execPath,
    [CLI, "compare", "--dir", dir, "--steps", JSON.stringify(steps), "--set-b", "moveSpeed=420"],
    { cwd: REPO, encoding: "utf8" }
  );
  assert.equal(cli.status, 0, cli.stderr);
  const parsed = JSON.parse(cli.stdout);
  assert.equal(parsed.first_state_divergence_step, 1);

  const mcp = await handleMcpRequest({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "ludic_compare", arguments: { dir, steps, set_b: { moveSpeed: 420 } } },
  });
  assert.equal(mcp.result.structuredContent.first_state_divergence_step, 1);
});
