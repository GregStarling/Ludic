import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { findBrowser } from "../src/browser.mjs";
import { compareRuns, compareSequences } from "../src/compare.mjs";
import { handleMcpRequest } from "../src/mcp.mjs";
import { crc32 } from "../src/media-headers.mjs";
import { scaffoldToy } from "../src/scaffold.mjs";
import { initProject } from "../src/state.mjs";
import { composeVocabPrompt, lookupVocabulary } from "../src/vocab.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(REPO, "bin", "ludic.mjs");

let skipBrowser = false;
try {
  findBrowser();
} catch (err) {
  skipBrowser = err.message;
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

function drawRectFrame(width, height, bg, rects) {
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let c = bg;
      for (const r of rects) {
        if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) c = r.color;
      }
      const i = (y * width + x) * 4;
      rgba[i] = c[0];
      rgba[i + 1] = c[1];
      rgba[i + 2] = c[2];
      rgba[i + 3] = c[3];
    }
  }
  return encodePng(width, height, rgba);
}

test("Novice plain-English intent statements resolve cleanly to accurate craft terms and prompts", () => {
  const cases = [
    {
      query: "I want jumping to feel more floaty, but not slow",
      mustIncludeTop2: ["VOC-003"],
      mustExcludeTop2: ["VOC-027"],
    },
    {
      query: "The camera should make this chase feel more intense",
      mustIncludeTop2: ["VOC-010", "VOC-011"],
      mustExcludeTop2: ["VOC-052"],
    },
    {
      query: "I want the boss to give the player a chance to recognize that something bad is about to happen",
      mustIncludeTop2: ["VOC-019"],
      mustExcludeTop2: ["VOC-045", "VOC-002"],
    },
    {
      query: "I want the character to feel heavier without making the controls frustrating",
      mustIncludeTop2: ["VOC-004", "VOC-062"],
      mustExcludeTop2: [],
    },
  ];

  for (const c of cases) {
    const res = lookupVocabulary(c.query, { limit: 4, repoRoot: REPO });
    const top2 = res.matches.slice(0, 2).map((m) => m.id);
    for (const wanted of c.mustIncludeTop2) {
      assert.ok(top2.includes(wanted), `Expected ${wanted} in top 2 for "${c.query}", got ${top2.join(", ")}`);
    }
    for (const banned of c.mustExcludeTop2) {
      assert.ok(!top2.includes(banned), `Unexpected false positive ${banned} in top 2 for "${c.query}"`);
    }
    const composed = composeVocabPrompt(c.query, { repoRoot: REPO });
    assert.ok(composed.matched_terms.some((t) => c.mustIncludeTop2.includes(t.id)));
    assert.match(composed.prompt_text, /human playtesting/i);
  }
});

test("compareSequences builds a 3-variant synchronized motion sketch viewer (camera chase & boss telegraph) via API, CLI, and MCP", async (t) => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-sketch-seq-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  initProject(dir, { name: "Motion Sketch Demo" });

  // Example 1: 3-variant Camera Behavior Comparison (Rigid vs Damped vs Look-Ahead)
  const camTakes = [
    { name: "rigid", label: "A: Rigid Follow", offset: [0, 0, 0, 0] },
    { name: "damped", label: "B: Damped Follow", offset: [0, -2, -3, -2] },
    { name: "lookahead", label: "C: Look-Ahead", offset: [4, 5, 5, 4] },
  ];
  for (const take of camTakes) {
    const takeDir = path.join(dir, "sketches", "camera", take.name);
    fs.mkdirSync(takeDir, { recursive: true });
    for (let f = 0; f < 4; f += 1) {
      const runnerX = 12 + take.offset[f];
      const png = drawRectFrame(32, 18, [18, 22, 28, 255], [
        { x: runnerX, y: 7, w: 4, h: 6, color: [80, 190, 255, 255] },
        { x: Math.max(0, runnerX - 7), y: 6, w: 4, h: 7, color: [235, 80, 80, 255] },
      ]);
      fs.writeFileSync(path.join(takeDir, `frame-${String(f + 1).padStart(2, "0")}.png`), png);
    }
  }

  const camResult = await compareSequences(dir, {
    takes: [
      { label: "A: Rigid Follow", dir: "sketches/camera/rigid", notes: "0 ms lag, 0 offset", conditions: { fov: 65, path: "corridor-1" } },
      { label: "B: Damped Follow", dir: "sketches/camera/damped", notes: "140 ms smoothing", conditions: { fov: 65, path: "corridor-1" } },
      { label: "C: Look-Ahead", dir: "sketches/camera/lookahead", notes: "+18% forward lead", conditions: { fov: 65, path: "corridor-1" } },
    ],
    fps: 12,
    frameLabels: ["0 ms — sprint start", "83 ms — vault", "167 ms — apex", "250 ms — landing"],
    title: "Chase Camera Framing: Rigid vs Damped vs Look-Ahead",
    evidenceKind: "motion_sketch",
  });

  assert.equal(camResult.evidence_kind, "motion_sketch");
  assert.equal(camResult.takes.length, 3);
  assert.equal(camResult.frames.length, 4);
  assert.equal(camResult.condition_mismatches.length, 0);
  assert.ok(camResult.frames[1].takes[1].visual_diff_vs_baseline.changed_pixels > 0);
  assert.ok(camResult.frames[0].takes[2].visual_diff_vs_baseline.changed_pixels > 0);
  assert.match(camResult.evidence_scope.does_not_establish, /seeing is not playing/i);

  const camHtml = fs.readFileSync(path.join(dir, camResult.viewer), "utf8");
  assert.ok(camHtml.includes("Provenance: motion_sketch"));
  assert.ok(camHtml.includes("What this establishes:"));
  assert.ok(camHtml.includes("Does NOT establish:"));
  assert.ok(camHtml.includes("Filmstrip (all frames)"));
  assert.ok(camHtml.includes("Thumbnail (160px silhouette)"));
  assert.ok(camHtml.includes("Grayscale (value contrast)"));
  assert.ok(camHtml.includes('id="frame-scrubber"'));
  assert.ok(camHtml.includes("C: Look-Ahead"));

  // Example 2: 3-variant Enemy Telegraph Comparison via CLI + MCP
  const bossSpecs = [
    { key: "200ms", label: "200 ms Wind-Up", activeAt: 1 },
    { key: "350ms", label: "350 ms Wind-Up", activeAt: 2 },
    { key: "550ms", label: "550 ms Wind-Up", activeAt: 3 },
  ];
  const bossTakesPayload = [];
  for (const spec of bossSpecs) {
    const frames = [];
    for (let f = 0; f < 4; f += 1) {
      const fileRel = `sketches/boss/${spec.key}-f${f + 1}.png`;
      fs.mkdirSync(path.dirname(path.join(dir, fileRel)), { recursive: true });
      const phaseColor = f < spec.activeAt ? [245, 200, 60, 255] : f === spec.activeAt ? [240, 60, 60, 255] : [110, 120, 140, 255];
      fs.writeFileSync(
        path.join(dir, fileRel),
        drawRectFrame(24, 16, [15, 17, 22, 255], [{ x: 10, y: 3, w: 8, h: 10, color: phaseColor }])
      );
      frames.push(fileRel);
    }
    bossTakesPayload.push({ label: spec.label, frames, conditions: { arena: "boss-room-1" } });
  }

  const takesFile = path.join(dir, "boss-takes.json");
  fs.writeFileSync(takesFile, JSON.stringify({
    title: "Boss Overhead Slam Telegraph",
    fps: 6,
    frame_labels: ["0 ms", "167 ms", "333 ms", "500 ms"],
    takes: bossTakesPayload,
  }));

  const cliRun = spawnSync(
    process.execPath,
    [CLI, "compare", "--takes", takesFile, "--dir", dir, "--evidence-kind", "motion_sketch"],
    { cwd: REPO, encoding: "utf8" }
  );
  assert.equal(cliRun.status, 0, cliRun.stderr);
  const cliOut = JSON.parse(cliRun.stdout);
  assert.equal(cliOut.takes.length, 3);
  assert.equal(cliOut.evidence_kind, "motion_sketch");
  assert.ok(fs.existsSync(path.join(dir, cliOut.viewer)));

  // MCP ludic_compare sequence comparison + custom evidence scope + mismatch detection
  const mismatchTakes = [
    { label: "Baseline", frames: bossTakesPayload[0].frames, conditions: { fov: 60 } },
    { label: "Drifted", frames: bossTakesPayload[1].frames.slice(0, 3), conditions: { fov: 75 } },
  ];
  const mcpRes = await handleMcpRequest({
    jsonrpc: "2.0",
    id: 42,
    method: "tools/call",
    params: {
      name: "ludic_compare",
      arguments: {
        dir,
        takes: mismatchTakes,
        fps: 12,
        title: "Boss Telegraph Mismatch Check",
        evidence_kind: "motion_sketch",
        establishes: "Silhouette wind-up clarity at 160px thumbnail scale.",
        does_not_establish: "Whether real players dodge fairly under combat pressure.",
      },
    },
  });
  const sc = mcpRes.result.structuredContent;
  assert.equal(sc.evidence_kind, "motion_sketch");
  assert.equal(sc.frames.length, 3);
  assert.ok(sc.condition_mismatches.some((m) => m.includes("Frame counts differ")));
  assert.ok(sc.condition_mismatches.some((m) => m.includes('Condition "fov" differs')));
  assert.equal(sc.evidence_scope.establishes, "Silhouette wind-up clarity at 160px thumbnail scale.");
  assert.equal(sc.evidence_scope.does_not_establish, "Whether real players dodge fairly under combat pressure.");
});

test("compareRuns supports 3-variant live web game comparisons with matched seed and steps", { skip: skipBrowser }, async (t) => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-cmp-3way-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  scaffoldToy(dir, { template: "web-canvas", name: "Three-Way Live Compare" });

  const steps = [
    { frames: 15, inputs: { move: 1 }, label: "accel" },
    { frames: 15, inputs: { move: 1, jump: 1 }, label: "jump-arc" },
  ];
  const manifest = await compareRuns(dir, {
    steps,
    seed: 7,
    takes: [
      { label: "A: Baseline", set: { moveSpeed: 260 }, notes: "Default speed" },
      { label: "B: Snappy", set: { moveSpeed: 380 }, notes: "Higher run speed" },
      { label: "C: Heavy", set: { moveSpeed: 180 }, notes: "Slower, weighty speed" },
    ],
    title: "Movement Speed 3-Variant Live Comparison",
  });

  assert.equal(manifest.takes.length, 3);
  assert.equal(manifest.frames.length, 3);
  assert.equal(manifest.frames[1].takes.length, 3);
  assert.ok(manifest.first_state_divergence_step >= 1);
  const html = fs.readFileSync(path.join(dir, manifest.viewer), "utf8");
  assert.ok(html.includes("A: Baseline"));
  assert.ok(html.includes("B: Snappy"));
  assert.ok(html.includes("C: Heavy"));
  assert.ok(html.includes("Filmstrip (all frames)"));
});
