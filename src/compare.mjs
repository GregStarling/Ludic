/**
 * Controlled before-and-after visual & behavioral comparison (LUDIC-M17).
 * Enforces matched seed/steps/viewport, computes PNG pixel diffs and state deltas,
 * and writes a self-contained HTML side-by-side + thumbnail/grayscale viewer in ludic/comparisons/.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describeBuild } from "./build-info.mjs";
import { readPixels } from "./media.mjs";
import { openPlay } from "./play-host.mjs";
import { keepOutOfGit } from "./private-folders.mjs";
import { slashed } from "./places.mjs";
import { writeFileAtomic, writeJsonAtomic } from "./store.mjs";

const VERSION = "1.0.0";
const VOLATILE_KEYS = new Set(["time_ms", "t_ms"]);
const EVIDENCE_LABELS = new Set([
  "concept_art",
  "motion_reference",
  "offline_render",
  "scripted_capture",
  "live_gameplay_capture",
  "playable_build",
]);

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function stripVolatile(state) {
  if (!state || typeof state !== "object") return {};
  const out = {};
  for (const [k, v] of Object.entries(state)) {
    if (!VOLATILE_KEYS.has(k)) out[k] = v;
  }
  return out;
}

function diffStateObjects(stateA, stateB) {
  const a = stripVolatile(stateA);
  const b = stripVolatile(stateB);
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  const changes = {};
  for (const key of [...keys].sort()) {
    if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) {
      changes[key] = { before: a[key] ?? null, after: b[key] ?? null };
    }
  }
  return changes;
}

function nextCompareDir(projectDir) {
  keepOutOfGit(projectDir, "comparisons");
  const root = path.join(path.resolve(projectDir), "ludic", "comparisons");
  fs.mkdirSync(root, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const id = `CMP-${stamp}-${crypto.randomBytes(2).toString("hex")}`;
  const dir = path.join(root, id);
  fs.mkdirSync(dir, { recursive: true });
  return { id, dir, relDir: slashed(path.relative(path.resolve(projectDir), dir)) };
}

/**
 * Compares two PNG/image files pixel-by-pixel using Ludic's built-in media decoder.
 * Returns dimension mismatch details if sizes differ.
 */
export async function diffPngFiles(fileA, fileB, { threshold = 4 } = {}) {
  const imgA = await readPixels(path.resolve(fileA));
  if (imgA.unchecked) return { checked: false, reason: imgA.unchecked };
  const imgB = await readPixels(path.resolve(fileB));
  if (imgB.unchecked) return { checked: false, reason: imgB.unchecked };

  if (imgA.width !== imgB.width || imgA.height !== imgB.height) {
    return {
      checked: true,
      matched_dimensions: false,
      size_a: { width: imgA.width, height: imgA.height },
      size_b: { width: imgB.width, height: imgB.height },
      mismatch_reason: `Image sizes differ (${imgA.width}x${imgA.height} vs ${imgB.width}x${imgB.height}).`,
    };
  }

  const totalPixels = imgA.width * imgA.height;
  let changedPixels = 0;
  let totalAbsDiff = 0;
  let minX = imgA.width;
  let minY = imgA.height;
  let maxX = -1;
  let maxY = -1;

  for (let p = 0; p < totalPixels; p += 1) {
    const i = p * 4;
    const dr = Math.abs(imgA.rgba[i] - imgB.rgba[i]);
    const dg = Math.abs(imgA.rgba[i + 1] - imgB.rgba[i + 1]);
    const db = Math.abs(imgA.rgba[i + 2] - imgB.rgba[i + 2]);
    const da = Math.abs(imgA.rgba[i + 3] - imgB.rgba[i + 3]);
    const maxChannel = Math.max(dr, dg, db, da);
    totalAbsDiff += (dr + dg + db + da) / 4;
    if (maxChannel > threshold) {
      changedPixels += 1;
      const x = p % imgA.width;
      const y = Math.floor(p / imgA.width);
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }

  return {
    checked: true,
    matched_dimensions: true,
    width: imgA.width,
    height: imgA.height,
    total_pixels: totalPixels,
    changed_pixels: changedPixels,
    changed_percent: totalPixels ? Number(((changedPixels / totalPixels) * 100).toFixed(3)) : 0,
    mean_abs_diff: totalPixels ? Number((totalAbsDiff / totalPixels).toFixed(3)) : 0,
    changed_bounds: maxX >= 0 ? { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 } : null,
  };
}

function buildHtmlViewer(manifest) {
  const frameRows = manifest.frames
    .map((f) => {
      const diffBadge = f.visual_diff?.matched_dimensions
        ? `${f.visual_diff.changed_percent}% pixels changed`
        : f.visual_diff?.mismatch_reason || f.visual_diff?.reason || "unmeasured";
      const stateEntries = Object.entries(f.state_diff || {});
      const stateHtml = stateEntries.length
        ? `<table class="delta"><thead><tr><th>Key</th><th>${escapeHtml(manifest.label_a)}</th><th>${escapeHtml(manifest.label_b)}</th></tr></thead><tbody>${stateEntries
            .map(([k, v]) => `<tr><td><code>${escapeHtml(k)}</code></td><td>${escapeHtml(JSON.stringify(v.before))}</td><td>${escapeHtml(JSON.stringify(v.after))}</td></tr>`)
            .join("")}</tbody></table>`
        : `<p class="muted">No state difference at this frame.</p>`;
      return `
      <section class="frame-card">
        <div class="frame-head">
          <h2>${escapeHtml(f.label)}</h2>
          <span class="badge">${escapeHtml(diffBadge)}</span>
        </div>
        <div class="pair">
          <figure><figcaption>${escapeHtml(manifest.label_a)}</figcaption><img src="${escapeHtml(f.file_a)}" alt="Before: ${escapeHtml(f.label)}"></figure>
          <figure><figcaption>${escapeHtml(manifest.label_b)}</figcaption><img src="${escapeHtml(f.file_b)}" alt="After: ${escapeHtml(f.label)}"></figure>
        </div>
        ${stateHtml}
      </section>`;
    })
    .join("\n");

  const mismatchHtml = manifest.condition_mismatches.length
    ? `<div class="warn"><strong>Condition mismatches detected:</strong><ul>${manifest.condition_mismatches.map((m) => `<li>${escapeHtml(m)}</li>`).join("")}</ul></div>`
    : `<div class="ok">Matched conditions verified (${escapeHtml(JSON.stringify(manifest.matched_conditions))}).</div>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(manifest.title)} — Ludic Comparison (${escapeHtml(manifest.id)})</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 24px; background: #121417; color: #eceff4; }
    header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; border-bottom: 1px solid #2a3038; padding-bottom: 14px; margin-bottom: 16px; }
    .pill { display: inline-block; padding: 4px 10px; border-radius: 999px; background: #263142; color: #9ec5ff; font-size: 12px; font-weight: 600; }
    .controls { display: flex; gap: 10px; }
    button { background: #222933; color: #eceff4; border: 1px solid #3c4654; border-radius: 6px; padding: 6px 12px; cursor: pointer; }
    button[aria-pressed="true"] { background: #2f5597; border-color: #6ea8fe; }
    .ok { background: #162b21; border: 1px solid #2a6a4b; padding: 10px 14px; border-radius: 8px; margin-bottom: 16px; font-size: 13px; }
    .warn { background: #342117; border: 1px solid #a85c2a; padding: 10px 14px; border-radius: 8px; margin-bottom: 16px; font-size: 13px; }
    .frame-card { background: #191d23; border: 1px solid #2a3038; border-radius: 10px; padding: 16px; margin-bottom: 18px; }
    .frame-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
    .frame-head h2 { margin: 0; font-size: 16px; }
    .badge { font-size: 12px; color: #b7c4d6; background: #242b35; padding: 3px 8px; border-radius: 6px; }
    .pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
    figure { margin: 0; background: #0e1013; border: 1px solid #2a3038; border-radius: 8px; padding: 8px; }
    figcaption { font-size: 12px; color: #9aa7b8; margin-bottom: 6px; }
    img { width: 100%; height: auto; display: block; border-radius: 4px; transition: max-width 0.15s ease, filter 0.15s ease; }
    body.thumb img { max-width: 160px; }
    body.gray img { filter: grayscale(100%); }
    table.delta { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
    table.delta th, table.delta td { border: 1px solid #2a3038; padding: 6px 8px; text-align: left; }
    .muted { color: #8c96a6; font-size: 13px; margin: 10px 0 0; }
  </style>
</head>
<body>
  <header>
    <div>
      <h1 style="margin:0 0 6px;font-size:20px;">${escapeHtml(manifest.title)}</h1>
      <span class="pill">Provenance: ${escapeHtml(manifest.evidence_kind)}</span>
      <span class="pill">${escapeHtml(manifest.id)}</span>
    </div>
    <div class="controls">
      <button id="btn-thumb" type="button" aria-pressed="false">Thumbnail (160px silhouette)</button>
      <button id="btn-gray" type="button" aria-pressed="false">Grayscale (value contrast)</button>
    </div>
  </header>
  ${mismatchHtml}
  ${frameRows}
  <script>
    for (const [id, cls] of [["btn-thumb", "thumb"], ["btn-gray", "gray"]]) {
      const btn = document.getElementById(id);
      btn.addEventListener("click", () => {
        const next = !document.body.classList.toggle(cls);
        btn.setAttribute("aria-pressed", String(!next));
      });
    }
  </script>
</body>
</html>
`;
}

function checkEvidenceKind(kind) {
  if (!EVIDENCE_LABELS.has(kind)) {
    throw new Error(`Unknown evidence_kind "${kind}". Use: ${[...EVIDENCE_LABELS].join(", ")}.`);
  }
  return kind;
}

/**
 * Runs two matched executions (Run A vs. Run B) on a live web game with identical seed,
 * viewport, and player steps, then computes state diffs, PNG pixel diffs, and HTML viewer.
 */
export async function compareRuns(
  projectDir,
  {
    steps = [],
    seed = 7,
    variantA = null,
    setA = null,
    variantB = null,
    setB = null,
    labelA = null,
    labelB = null,
    page,
    window: isVisible = false,
    serve = [],
    title = "Controlled Before/After Comparison",
    evidenceKind = "scripted_capture",
  } = {}
) {
  checkEvidenceKind(evidenceKind);
  if (!Array.isArray(steps) || !steps.length) {
    throw new Error("Supply at least one step for a matched comparison (--steps FILE|JSON).");
  }
  const hasChange = variantA !== variantB || JSON.stringify(setA || {}) !== JSON.stringify(setB || {});
  if (!hasChange) {
    throw new Error("Specify at least one difference between Run A and Run B (--variant-a / --variant-b or --set-a / --set-b).");
  }

  const host = await openPlay(projectDir, { page, seed, variant: variantA ?? undefined, values: setA ?? undefined, window: isVisible, serve });
  const { id, dir, relDir } = nextCompareDir(projectDir);

  try {
    if (!host.canDrive) {
      const errors = host.errors();
      if (errors.length) throw new Error(`The game did not start: ${errors.join(" ")}`);
      throw new Error("The game did not call ludic.runGame(), so Ludic cannot run matched step comparison.");
    }

    const captureStep = async (prefix, tag) => {
      const { data } = await host.tell("Page.captureScreenshot", { format: "png" });
      const fileName = `${prefix}-${tag}.png`;
      writeFileAtomic(path.join(dir, fileName), Buffer.from(data, "base64"));
      const desc = await host.describe();
      return { fileName, state: desc.state ?? null };
    };

    const runOne = async (prefix, variant, values) => {
      await host.change({ variant: variant ?? undefined, values: values ?? undefined });
      await host.reset(seed);
      const descStart = await host.describe();
      let seen = descStart.events ?? 0;
      const frames = [{ label: "start", ...(await captureStep(prefix, "start")), events: [] }];
      let stopped = null;

      for (const [i, step] of steps.entries()) {
        const played = await host.play(step);
        const evs = await host.events(seen);
        seen += evs.length;
        const label = step.label || `step-${i + 1}`;
        const snap = await captureStep(prefix, `step-${i + 1}`);
        frames.push({ label, ...snap, reached: played.reached ?? true, ended_by: played.ended_by ?? null, events: evs.map((e) => e.type) });
        if (played.reached === false) {
          stopped = played.error ? played.error.message : `Step ${i + 1} not reached within ${played.frames} frames.`;
          break;
        }
      }
      return { variant: descStart.variant, values: descStart.values, stopped, frames };
    };

    const runA = await runOne("a", variantA, setA);
    const runB = await runOne("b", variantB, setB);

    const frameCount = Math.min(runA.frames.length, runB.frames.length);
    const frames = [];
    let firstStateDivergenceStep = null;
    const conditionMismatches = [];
    if (runA.frames.length !== runB.frames.length) {
      conditionMismatches.push(`Runs stopped at different step counts (${runA.frames.length - 1} vs ${runB.frames.length - 1}).`);
    }

    for (let i = 0; i < frameCount; i += 1) {
      const fA = runA.frames[i];
      const fB = runB.frames[i];
      const stateDiff = diffStateObjects(fA.state, fB.state);
      if (i > 0 && Object.keys(stateDiff).length && firstStateDivergenceStep === null) {
        firstStateDivergenceStep = i;
      }
      const visualDiff = await diffPngFiles(path.join(dir, fA.fileName), path.join(dir, fB.fileName));
      if (visualDiff.matched_dimensions === false) conditionMismatches.push(`${fA.label}: ${visualDiff.mismatch_reason}`);
      frames.push({
        label: fA.label,
        file_a: fA.fileName,
        file_b: fB.fileName,
        path_a: `${relDir}/${fA.fileName}`,
        path_b: `${relDir}/${fB.fileName}`,
        state_diff: stateDiff,
        events_a: fA.events,
        events_b: fB.events,
        visual_diff: visualDiff,
      });
    }

    const nameA = labelA || (variantA ? `Variant ${variantA}` : "Before (A)");
    const nameB = labelB || (variantB ? `Variant ${variantB}` : "After (B)");
    const manifest = {
      schema_version: VERSION,
      kind: "ludic-compare",
      id,
      title,
      evidence_kind: evidenceKind,
      source: "bot",
      label_a: nameA,
      label_b: nameB,
      matched_conditions: { seed, page: host.page, steps_count: steps.length },
      condition_mismatches: conditionMismatches,
      first_state_divergence_step: firstStateDivergenceStep,
      run_a: { variant: runA.variant, values: runA.values, stopped: runA.stopped, build: describeBuild(projectDir, { variant: runA.variant, values: runA.values }) },
      run_b: { variant: runB.variant, values: runB.values, stopped: runB.stopped, build: describeBuild(projectDir, { variant: runB.variant, values: runB.values }) },
      frames,
      viewer: `${relDir}/compare.html`,
      manifest: `${relDir}/manifest.json`,
    };
    writeJsonAtomic(path.join(dir, "manifest.json"), manifest);
    writeFileAtomic(path.join(dir, "compare.html"), buildHtmlViewer(manifest));
    return manifest;
  } finally {
    await host.close();
  }
}

/**
 * Compares two existing image files on disk (for any engine, render, or asset check)
 * and builds the same controlled comparison manifest + HTML viewer.
 */
export async function compareImagePairs(
  projectDir,
  {
    before,
    after,
    labelA = "Before",
    labelB = "After",
    title = "Visual Image Comparison",
    conditionsA = {},
    conditionsB = {},
    evidenceKind = "concept_art",
  } = {}
) {
  checkEvidenceKind(evidenceKind);
  const srcA = path.resolve(projectDir, before);
  const srcB = path.resolve(projectDir, after);
  if (!fs.existsSync(srcA)) throw new Error(`Before image not found: ${srcA}`);
  if (!fs.existsSync(srcB)) throw new Error(`After image not found: ${srcB}`);

  const { id, dir, relDir } = nextCompareDir(projectDir);
  const extA = path.extname(srcA) || ".png";
  const extB = path.extname(srcB) || ".png";
  const fileA = `a-frame${extA}`;
  const fileB = `b-frame${extB}`;
  fs.copyFileSync(srcA, path.join(dir, fileA));
  fs.copyFileSync(srcB, path.join(dir, fileB));

  const visualDiff = await diffPngFiles(path.join(dir, fileA), path.join(dir, fileB));
  const conditionMismatches = [];
  if (visualDiff.matched_dimensions === false) conditionMismatches.push(visualDiff.mismatch_reason);
  for (const key of new Set([...Object.keys(conditionsA), ...Object.keys(conditionsB)])) {
    if (JSON.stringify(conditionsA[key]) !== JSON.stringify(conditionsB[key])) {
      conditionMismatches.push(`Condition "${key}" differs (${JSON.stringify(conditionsA[key] ?? null)} vs ${JSON.stringify(conditionsB[key] ?? null)}).`);
    }
  }

  const manifest = {
    schema_version: VERSION,
    kind: "ludic-compare",
    id,
    title,
    evidence_kind: evidenceKind,
    source: "static_pair",
    label_a: labelA,
    label_b: labelB,
    matched_conditions: { ...conditionsA },
    condition_mismatches: conditionMismatches,
    first_state_divergence_step: null,
    frames: [
      {
        label: "frame-1",
        file_a: fileA,
        file_b: fileB,
        path_a: `${relDir}/${fileA}`,
        path_b: `${relDir}/${fileB}`,
        state_diff: {},
        visual_diff: visualDiff,
      },
    ],
    viewer: `${relDir}/compare.html`,
    manifest: `${relDir}/manifest.json`,
  };
  writeJsonAtomic(path.join(dir, "manifest.json"), manifest);
  writeFileAtomic(path.join(dir, "compare.html"), buildHtmlViewer(manifest));
  return manifest;
}
