/**
 * Controlled before-and-after & multi-variant visual/behavioral comparison (LUDIC-M17, LUDIC-M19).
 * Enforces matched seed/steps/viewport/conditions, computes PNG pixel diffs and state deltas,
 * supports 2..N takes and engine-agnostic frame sequences, and writes a self-contained HTML
 * synchronized playback + filmstrip + thumbnail/grayscale viewer in ludic/comparisons/.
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

const VERSION = "1.1.0";
const VOLATILE_KEYS = new Set(["time_ms", "t_ms"]);
const IMAGE_EXT = /\.(png|jpe?g|webp|gif)$/i;

export const EVIDENCE_LABELS = new Set([
  "concept_art",
  "motion_sketch",
  "motion_reference",
  "offline_render",
  "scripted_capture",
  "live_gameplay_capture",
  "playable_build",
]);

const DEFAULT_EVIDENCE_SCOPE = {
  concept_art: {
    establishes: "Visual direction, composition, silhouette, palette, or mood target.",
    does_not_establish: "Live gameplay behavior, control responsiveness, frame budget, or player enjoyment.",
  },
  motion_sketch: {
    establishes: "Framing, relative timing, silhouette readability, spatial layout, and controlled differences across takes.",
    does_not_establish: "Interactive input responsiveness, control feel in a player's hands, fairness under real play, or human enjoyment (seeing is not playing — LUDIC-M19).",
  },
  motion_reference: {
    establishes: "Proposed movement beats, camera pacing, or animation timing reference.",
    does_not_establish: "Playable feel, engine collision/responsiveness, or human player enjoyment.",
  },
  offline_render: {
    establishes: "Offline lighting, framing, or cinematic continuity under fixed camera settings.",
    does_not_establish: "Real-time frame pacing, interactive gameplay behavior, or player enjoyment.",
  },
  scripted_capture: {
    establishes: "Deterministic in-engine state deltas, pixel changes, and visual output under matched scripted inputs.",
    does_not_establish: "Human comprehension, tactile control feel, or player enjoyment (bot/scripted evidence — LUDIC-M09).",
  },
  live_gameplay_capture: {
    establishes: "Uncut visual output from a real person playing a working build.",
    does_not_establish: "Broader target-player enjoyment without structured human playtesting (LUDIC-P11, LUDIC-M10).",
  },
  playable_build: {
    establishes: "Runnable build behavior verifiable by direct hands-on play.",
    does_not_establish: "Target-player enjoyment until confirmed by independent human playtests (LUDIC-S07).",
  },
};

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function resolveEvidenceScope(evidenceKind, establishes, doesNotEstablish) {
  const defaults = DEFAULT_EVIDENCE_SCOPE[evidenceKind] || DEFAULT_EVIDENCE_SCOPE.scripted_capture;
  return {
    establishes: String(establishes || defaults.establishes).trim(),
    does_not_establish: String(doesNotEstablish || defaults.does_not_establish).trim(),
  };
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

function summarizeDiffBadge(diff) {
  if (!diff) return "baseline";
  if (diff.matched_dimensions) return `${diff.changed_percent}% pixels changed vs baseline`;
  return diff.mismatch_reason || diff.reason || "unmeasured";
}

function buildHtmlViewer(manifest) {
  const takesMeta = manifest.takes || [
    { id: "take-1", label: manifest.label_a, notes: "" },
    { id: "take-2", label: manifest.label_b, notes: "" },
  ];
  const colCount = Math.max(2, takesMeta.length);
  const hasPlayback = manifest.frames.length > 1;
  const fps = Number(manifest.fps) > 0 ? Number(manifest.fps) : 6;
  const scope = manifest.evidence_scope || resolveEvidenceScope(manifest.evidence_kind);

  const playerFrames = manifest.frames.map((f, idx) => {
    const frameTakes = f.takes || [
      { label: manifest.label_a, file: f.file_a, visual_diff_vs_baseline: null },
      { label: manifest.label_b, file: f.file_b, visual_diff_vs_baseline: f.visual_diff || null },
    ];
    return {
      index: idx,
      label: f.label,
      time_ms: Number.isFinite(f.time_ms) ? f.time_ms : Math.round((idx / fps) * 1000),
      takes: frameTakes.map((t, ti) => ({
        label: t.label || takesMeta[ti]?.label || `Take ${ti + 1}`,
        notes: takesMeta[ti]?.notes || "",
        file: t.file,
        badge: ti === 0 ? "Baseline" : summarizeDiffBadge(t.visual_diff_vs_baseline),
      })),
    };
  });

  const frameRows = manifest.frames
    .map((f, idx) => {
      const frameTakes = f.takes || [
        { label: manifest.label_a, file: f.file_a, visual_diff_vs_baseline: null },
        { label: manifest.label_b, file: f.file_b, visual_diff_vs_baseline: f.visual_diff || null },
      ];
      const diffBadge = f.visual_diff?.matched_dimensions
        ? `${f.visual_diff.changed_percent}% pixels changed`
        : f.visual_diff?.mismatch_reason || f.visual_diff?.reason || `${frameTakes.length} takes`;
      const stateKeys = new Set(Object.keys(f.state_diff || {}));
      for (const t of frameTakes) {
        for (const k of Object.keys(t.state_diff_vs_baseline || {})) stateKeys.add(k);
      }
      const sortedStateKeys = [...stateKeys].sort();
      const stateHtml = sortedStateKeys.length
        ? `<table class="delta"><thead><tr><th>Key</th>${frameTakes.map((t, ti) => `<th>${escapeHtml(t.label || takesMeta[ti]?.label || `Take ${ti + 1}`)}</th>`).join("")}</tr></thead><tbody>${sortedStateKeys
            .map((k) => {
              const baseVal = f.state_diff?.[k]?.before ?? frameTakes.find((t) => t.state_diff_vs_baseline?.[k])?.state_diff_vs_baseline[k].before ?? null;
              const cells = frameTakes.map((t, ti) => {
                if (ti === 0) return `<td>${escapeHtml(JSON.stringify(baseVal))}</td>`;
                const val = t.state_diff_vs_baseline?.[k] ? t.state_diff_vs_baseline[k].after : (ti === 1 && f.state_diff?.[k] ? f.state_diff[k].after : baseVal);
                return `<td>${escapeHtml(JSON.stringify(val))}</td>`;
              });
              return `<tr><td><code>${escapeHtml(k)}</code></td>${cells.join("")}</tr>`;
            })
            .join("")}</tbody></table>`
        : `<p class="muted">No state difference recorded at this frame.</p>`;
      const figuresHtml = frameTakes
        .map((t, ti) => {
          const capLabel = t.label || takesMeta[ti]?.label || `Take ${ti + 1}`;
          const badgeText = ti === 0 ? "Baseline" : summarizeDiffBadge(t.visual_diff_vs_baseline);
          const noteHtml = takesMeta[ti]?.notes ? `<div class="take-note">${escapeHtml(takesMeta[ti].notes)}</div>` : "";
          return `<figure><figcaption><strong>${escapeHtml(capLabel)}</strong> <span class="mini-badge">${escapeHtml(badgeText)}</span>${noteHtml}</figcaption><img src="${escapeHtml(t.file)}" alt="${escapeHtml(capLabel)}: ${escapeHtml(f.label)}"></figure>`;
        })
        .join("\n          ");
      return `
      <section class="frame-card" data-frame-index="${idx}">
        <div class="frame-head">
          <h2>${escapeHtml(f.label)}</h2>
          <span class="badge">${escapeHtml(diffBadge)}</span>
        </div>
        <div class="pair" style="--cols:${colCount}">
          ${figuresHtml}
        </div>
        ${stateHtml}
      </section>`;
    })
    .join("\n");

  const mismatchHtml = manifest.condition_mismatches.length
    ? `<div class="warn"><strong>Condition mismatches detected:</strong><ul>${manifest.condition_mismatches.map((m) => `<li>${escapeHtml(m)}</li>`).join("")}</ul></div>`
    : `<div class="ok">Matched conditions verified (${escapeHtml(JSON.stringify(manifest.matched_conditions))}).</div>`;

  const playbackSection = hasPlayback
    ? `
  <section id="sync-player" class="player-card" aria-label="Synchronized frame playback">
    <div class="player-bar">
      <div class="player-controls">
        <button id="btn-play" type="button">Play</button>
        <button id="btn-prev" type="button" title="Previous frame (Left Arrow)">Prev</button>
        <button id="btn-next" type="button" title="Next frame (Right Arrow)">Next</button>
        <label class="ctrl-label">Speed
          <select id="sel-speed">
            <option value="0.25">0.25x</option>
            <option value="0.5">0.5x</option>
            <option value="1" selected>1x (${escapeHtml(String(fps))} fps)</option>
            <option value="2">2x</option>
          </select>
        </label>
        <label class="ctrl-label"><input id="chk-loop" type="checkbox" checked> Loop</label>
      </div>
      <div class="player-readout" id="frame-readout">Frame 1 / ${manifest.frames.length} • 0 ms</div>
    </div>
    <input id="frame-scrubber" type="range" min="0" max="${manifest.frames.length - 1}" value="0" aria-label="Frame scrubber">
    <div id="player-stage" class="pair" style="--cols:${colCount}"></div>
  </section>`
    : "";

  const safeDataJson = JSON.stringify({ fps, frames: playerFrames }).replace(/</g, "\\u003c");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(manifest.title)} — Ludic Comparison (${escapeHtml(manifest.id)})</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 24px; background: #121417; color: #eceff4; }
    header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; border-bottom: 1px solid #2a3038; padding-bottom: 14px; margin-bottom: 16px; }
    .pill { display: inline-block; padding: 4px 10px; border-radius: 999px; background: #263142; color: #9ec5ff; font-size: 12px; font-weight: 600; margin-right: 6px; }
    .controls { display: flex; flex-wrap: wrap; gap: 10px; }
    button, select { background: #222933; color: #eceff4; border: 1px solid #3c4654; border-radius: 6px; padding: 6px 12px; cursor: pointer; font: inherit; font-size: 13px; }
    button[aria-pressed="true"] { background: #2f5597; border-color: #6ea8fe; }
    .scope { background: #17202b; border: 1px solid #33465f; border-radius: 8px; padding: 12px 14px; margin-bottom: 14px; font-size: 13px; line-height: 1.5; }
    .scope div + div { margin-top: 4px; }
    .ok { background: #162b21; border: 1px solid #2a6a4b; padding: 10px 14px; border-radius: 8px; margin-bottom: 16px; font-size: 13px; }
    .warn { background: #342117; border: 1px solid #a85c2a; padding: 10px 14px; border-radius: 8px; margin-bottom: 16px; font-size: 13px; }
    .player-card, .frame-card { background: #191d23; border: 1px solid #2a3038; border-radius: 10px; padding: 16px; margin-bottom: 18px; }
    .player-bar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 10px; }
    .player-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .ctrl-label { font-size: 13px; color: #b7c4d6; display: inline-flex; align-items: center; gap: 6px; }
    .player-readout { font-size: 13px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: #9ec5ff; }
    #frame-scrubber { width: 100%; margin: 4px 0 12px; }
    .frame-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
    .frame-head h2 { margin: 0; font-size: 16px; }
    .badge { font-size: 12px; color: #b7c4d6; background: #242b35; padding: 3px 8px; border-radius: 6px; }
    .mini-badge { font-size: 11px; color: #9aa7b8; background: #1d232c; padding: 2px 6px; border-radius: 4px; margin-left: 6px; }
    .take-note { font-size: 11px; color: #8c96a6; margin-top: 3px; }
    .pair { display: grid; grid-template-columns: repeat(var(--cols, 2), minmax(0, 1fr)); gap: 14px; }
    figure { margin: 0; background: #0e1013; border: 1px solid #2a3038; border-radius: 8px; padding: 8px; }
    figcaption { font-size: 12px; color: #c7d1de; margin-bottom: 6px; }
    img { width: 100%; height: auto; display: block; border-radius: 4px; transition: max-width 0.15s ease, filter 0.15s ease; }
    body.thumb img { max-width: 160px; }
    body.gray img { filter: grayscale(100%); }
    body.player-only #filmstrip { display: none; }
    table.delta { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
    table.delta th, table.delta td { border: 1px solid #2a3038; padding: 6px 8px; text-align: left; }
    .muted { color: #8c96a6; font-size: 13px; margin: 10px 0 0; }
  </style>
</head>
<body${hasPlayback ? ' class="player-only"' : ""}>
  <header>
    <div>
      <h1 style="margin:0 0 6px;font-size:20px;">${escapeHtml(manifest.title)}</h1>
      <span class="pill">Provenance: ${escapeHtml(manifest.evidence_kind)}</span>
      <span class="pill">${escapeHtml(manifest.id)}</span>
      <span class="pill">${takesMeta.length} takes • ${manifest.frames.length} frame${manifest.frames.length === 1 ? "" : "s"}</span>
    </div>
    <div class="controls">
      ${hasPlayback ? '<button id="btn-strip" type="button" aria-pressed="false">Filmstrip (all frames)</button>' : ""}
      <button id="btn-thumb" type="button" aria-pressed="false">Thumbnail (160px silhouette)</button>
      <button id="btn-gray" type="button" aria-pressed="false">Grayscale (value contrast)</button>
    </div>
  </header>
  <section class="scope" aria-label="Evidence scope">
    <div><strong>What this establishes:</strong> ${escapeHtml(scope.establishes)}</div>
    <div><strong>Does NOT establish:</strong> ${escapeHtml(scope.does_not_establish)}</div>
  </section>
  ${mismatchHtml}
  ${playbackSection}
  <div id="filmstrip">
    ${frameRows}
  </div>
  <script>
    for (const [id, cls] of [["btn-thumb", "thumb"], ["btn-gray", "gray"]]) {
      const btn = document.getElementById(id);
      btn.addEventListener("click", () => {
        const active = document.body.classList.toggle(cls);
        btn.setAttribute("aria-pressed", String(active));
      });
    }
    const stripBtn = document.getElementById("btn-strip");
    if (stripBtn) {
      stripBtn.addEventListener("click", () => {
        const showStrip = !document.body.classList.toggle("player-only");
        stripBtn.setAttribute("aria-pressed", String(showStrip));
      });
    }
    const data = ${safeDataJson};
    if (data.frames.length > 1) {
      const stage = document.getElementById("player-stage");
      const scrubber = document.getElementById("frame-scrubber");
      const readout = document.getElementById("frame-readout");
      const playBtn = document.getElementById("btn-play");
      const prevBtn = document.getElementById("btn-prev");
      const nextBtn = document.getElementById("btn-next");
      const speedSel = document.getElementById("sel-speed");
      const loopChk = document.getElementById("chk-loop");
      let current = 0;
      let timer = null;

      function renderFrame(idx) {
        current = Math.max(0, Math.min(data.frames.length - 1, idx));
        scrubber.value = String(current);
        const f = data.frames[current];
        readout.textContent = "Frame " + (current + 1) + " / " + data.frames.length + " • " + f.time_ms + " ms — " + f.label;
        stage.innerHTML = "";
        for (const t of f.takes) {
          const fig = document.createElement("figure");
          const cap = document.createElement("figcaption");
          const strong = document.createElement("strong");
          strong.textContent = t.label;
          cap.appendChild(strong);
          const badge = document.createElement("span");
          badge.className = "mini-badge";
          badge.textContent = t.badge;
          cap.appendChild(badge);
          if (t.notes) {
            const note = document.createElement("div");
            note.className = "take-note";
            note.textContent = t.notes;
            cap.appendChild(note);
          }
          const img = document.createElement("img");
          img.src = t.file;
          img.alt = t.label + ": " + f.label;
          fig.appendChild(cap);
          fig.appendChild(img);
          stage.appendChild(fig);
        }
      }

      function stop() {
        if (timer) clearInterval(timer);
        timer = null;
        playBtn.textContent = "Play";
      }

      function start() {
        stop();
        const mult = Number(speedSel.value) || 1;
        const intervalMs = Math.max(30, Math.round(1000 / (data.fps * mult)));
        playBtn.textContent = "Pause";
        timer = setInterval(() => {
          if (current + 1 < data.frames.length) {
            renderFrame(current + 1);
          } else if (loopChk.checked) {
            renderFrame(0);
          } else {
            stop();
          }
        }, intervalMs);
      }

      playBtn.addEventListener("click", () => (timer ? stop() : start()));
      prevBtn.addEventListener("click", () => { stop(); renderFrame((current - 1 + data.frames.length) % data.frames.length); });
      nextBtn.addEventListener("click", () => { stop(); renderFrame((current + 1) % data.frames.length); });
      scrubber.addEventListener("input", () => { stop(); renderFrame(Number(scrubber.value)); });
      speedSel.addEventListener("change", () => { if (timer) start(); });
      window.addEventListener("keydown", (e) => {
        if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
        if (e.key === "ArrowLeft") { e.preventDefault(); prevBtn.click(); }
        else if (e.key === "ArrowRight") { e.preventDefault(); nextBtn.click(); }
        else if (e.key === " ") { e.preventDefault(); playBtn.click(); }
      });
      renderFrame(0);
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

function normalizeRunTakes({ takes, variantA, variantB, setA, setB, labelA, labelB }) {
  if (Array.isArray(takes) && takes.length) {
    if (takes.length < 2) {
      throw new Error("Provide at least 2 takes to compare.");
    }
    const normalized = takes.map((t, i) => ({
      id: `take-${i + 1}`,
      prefix: `t${i + 1}`,
      label: t.label || (t.variant ? `Variant ${t.variant}` : `Take ${i + 1}`),
      variant: t.variant ?? null,
      set: t.set ?? null,
      notes: t.notes || "",
    }));
    const uniqueConfigs = new Set(normalized.map((t) => JSON.stringify({ v: t.variant, s: t.set || {} })));
    if (uniqueConfigs.size < 2) {
      throw new Error("Specify at least one difference between takes (variant or set values).");
    }
    return normalized;
  }

  const hasChange = variantA !== variantB || JSON.stringify(setA || {}) !== JSON.stringify(setB || {});
  if (!hasChange) {
    throw new Error("Specify at least one difference between Run A and Run B (--variant-a / --variant-b or --set-a / --set-b).");
  }
  return [
    {
      id: "take-1",
      prefix: "a",
      label: labelA || (variantA ? `Variant ${variantA}` : "Before (A)"),
      variant: variantA ?? null,
      set: setA ?? null,
      notes: "",
    },
    {
      id: "take-2",
      prefix: "b",
      label: labelB || (variantB ? `Variant ${variantB}` : "After (B)"),
      variant: variantB ?? null,
      set: setB ?? null,
      notes: "",
    },
  ];
}

/**
 * Runs two or more matched executions (Run A vs. Run B [vs. Run C...]) on a live web game with
 * identical seed, viewport, and player steps, then computes state diffs, PNG pixel diffs,
 * and a synchronized HTML comparison viewer.
 */
export async function compareRuns(
  projectDir,
  {
    steps = [],
    seed = 7,
    takes = null,
    variantA = null,
    setA = null,
    variantB = null,
    setB = null,
    labelA = null,
    labelB = null,
    fps = 6,
    page,
    window: isVisible = false,
    serve = [],
    title = "Controlled Before/After Comparison",
    evidenceKind = "scripted_capture",
    establishes = null,
    doesNotEstablish = null,
  } = {}
) {
  checkEvidenceKind(evidenceKind);
  if (!Array.isArray(steps) || !steps.length) {
    throw new Error("Supply at least one step for a matched comparison (--steps FILE|JSON).");
  }
  const runSpecs = normalizeRunTakes({ takes, variantA, variantB, setA, setB, labelA, labelB });
  const first = runSpecs[0];
  const host = await openPlay(projectDir, {
    page,
    seed,
    variant: first.variant ?? undefined,
    values: first.set ?? undefined,
    window: isVisible,
    serve,
  });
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

    const runOne = async (spec) => {
      await host.change({ variant: spec.variant ?? undefined, values: spec.set ?? undefined });
      await host.reset(seed);
      const descStart = await host.describe();
      let seen = descStart.events ?? 0;
      const frames = [{ label: "start", ...(await captureStep(spec.prefix, "start")), events: [] }];
      let stopped = null;

      for (const [i, step] of steps.entries()) {
        const played = await host.play(step);
        const evs = await host.events(seen);
        seen += evs.length;
        const label = step.label || `step-${i + 1}`;
        const snap = await captureStep(spec.prefix, `step-${i + 1}`);
        frames.push({ label, ...snap, reached: played.reached ?? true, ended_by: played.ended_by ?? null, events: evs.map((e) => e.type) });
        if (played.reached === false) {
          stopped = played.error ? played.error.message : `Step ${i + 1} not reached within ${played.frames} frames.`;
          break;
        }
      }
      return {
        id: spec.id,
        label: spec.label,
        notes: spec.notes,
        variant: descStart.variant,
        values: descStart.values,
        stopped,
        frames,
        build: describeBuild(projectDir, { variant: descStart.variant, values: descStart.values }),
      };
    };

    const runs = [];
    for (const spec of runSpecs) {
      runs.push(await runOne(spec));
    }

    const frameCount = Math.min(...runs.map((r) => r.frames.length));
    const maxFrameCount = Math.max(...runs.map((r) => r.frames.length));
    const frames = [];
    let firstStateDivergenceStep = null;
    const conditionMismatches = [];
    if (frameCount !== maxFrameCount) {
      const counts = runs.map((r) => `${r.label}: ${r.frames.length - 1}`).join(" vs ");
      conditionMismatches.push(`Runs stopped at different step counts (${counts}).`);
    }

    for (let i = 0; i < frameCount; i += 1) {
      const base = runs[0].frames[i];
      const second = runs[1].frames[i];
      const stateDiffAB = diffStateObjects(base.state, second.state);
      const takeFrames = [];
      let visualDiffAB = null;

      for (let ti = 0; ti < runs.length; ti += 1) {
        const f = runs[ti].frames[i];
        const stateDiff = ti === 0 ? {} : diffStateObjects(base.state, f.state);
        if (i > 0 && Object.keys(stateDiff).length && firstStateDivergenceStep === null) {
          firstStateDivergenceStep = i;
        }
        const visualDiff = ti === 0 ? null : await diffPngFiles(path.join(dir, base.fileName), path.join(dir, f.fileName));
        if (ti === 1) visualDiffAB = visualDiff;
        if (visualDiff?.matched_dimensions === false) {
          conditionMismatches.push(`${base.label} (${runs[ti].label}): ${visualDiff.mismatch_reason}`);
        }
        takeFrames.push({
          take_id: runs[ti].id,
          label: runs[ti].label,
          file: f.fileName,
          path: `${relDir}/${f.fileName}`,
          events: f.events,
          state_diff_vs_baseline: stateDiff,
          visual_diff_vs_baseline: visualDiff,
        });
      }

      frames.push({
        label: base.label,
        time_ms: Math.round((i / Math.max(1, Number(fps) || 6)) * 1000),
        file_a: base.fileName,
        file_b: second.fileName,
        path_a: `${relDir}/${base.fileName}`,
        path_b: `${relDir}/${second.fileName}`,
        state_diff: stateDiffAB,
        events_a: base.events,
        events_b: second.events,
        visual_diff: visualDiffAB,
        takes: takeFrames,
      });
    }

    const manifest = {
      schema_version: VERSION,
      kind: "ludic-compare",
      id,
      title,
      evidence_kind: evidenceKind,
      evidence_scope: resolveEvidenceScope(evidenceKind, establishes, doesNotEstablish),
      source: "bot",
      fps: Number(fps) > 0 ? Number(fps) : 6,
      label_a: runs[0].label,
      label_b: runs[1].label,
      takes: runs.map((r) => ({
        id: r.id,
        label: r.label,
        notes: r.notes,
        variant: r.variant,
        values: r.values,
        stopped: r.stopped,
        build: r.build,
      })),
      matched_conditions: { seed, page: host.page, steps_count: steps.length, takes_count: runs.length },
      condition_mismatches: conditionMismatches,
      first_state_divergence_step: firstStateDivergenceStep,
      run_a: { variant: runs[0].variant, values: runs[0].values, stopped: runs[0].stopped, build: runs[0].build },
      run_b: { variant: runs[1].variant, values: runs[1].values, stopped: runs[1].stopped, build: runs[1].build },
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
    establishes = null,
    doesNotEstablish = null,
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
    evidence_scope: resolveEvidenceScope(evidenceKind, establishes, doesNotEstablish),
    source: "static_pair",
    label_a: labelA,
    label_b: labelB,
    takes: [
      { id: "take-1", label: labelA, notes: "", conditions: conditionsA },
      { id: "take-2", label: labelB, notes: "", conditions: conditionsB },
    ],
    matched_conditions: { ...conditionsA },
    condition_mismatches: conditionMismatches,
    first_state_divergence_step: null,
    frames: [
      {
        label: "frame-1",
        time_ms: 0,
        file_a: fileA,
        file_b: fileB,
        path_a: `${relDir}/${fileA}`,
        path_b: `${relDir}/${fileB}`,
        state_diff: {},
        visual_diff: visualDiff,
        takes: [
          { take_id: "take-1", label: labelA, file: fileA, path: `${relDir}/${fileA}`, visual_diff_vs_baseline: null },
          { take_id: "take-2", label: labelB, file: fileB, path: `${relDir}/${fileB}`, visual_diff_vs_baseline: visualDiff },
        ],
      },
    ],
    viewer: `${relDir}/compare.html`,
    manifest: `${relDir}/manifest.json`,
  };
  writeJsonAtomic(path.join(dir, "manifest.json"), manifest);
  writeFileAtomic(path.join(dir, "compare.html"), buildHtmlViewer(manifest));
  return manifest;
}

function resolveSequenceFiles(projectDir, take, index) {
  if (Array.isArray(take.frames) && take.frames.length) {
    return take.frames.map((f) => {
      const resolved = path.resolve(projectDir, f);
      if (!fs.existsSync(resolved)) {
        throw new Error(`Frame not found for take ${index + 1} ("${take.label || `Take ${index + 1}`}"): ${resolved}`);
      }
      return resolved;
    });
  }
  if (take.dir) {
    const folder = path.resolve(projectDir, take.dir);
    if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) {
      throw new Error(`Sequence directory not found for take ${index + 1}: ${folder}`);
    }
    const files = fs
      .readdirSync(folder)
      .filter((name) => IMAGE_EXT.test(name))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .map((name) => path.join(folder, name));
    if (!files.length) {
      throw new Error(`No image frames found in sequence directory: ${folder}`);
    }
    return files;
  }
  throw new Error(`Take ${index + 1} must supply either "frames" (array of image paths) or "dir" (folder of images).`);
}

/**
 * Compares 2..N engine-agnostic frame sequences or motion sketches (PNG/image strips from
 * HTML Canvas, Three.js, Godot, Unity, Unreal, Blender, cpp-motion-guide, or annotated stills)
 * and builds a synchronized playback + filmstrip + thumbnail/grayscale HTML viewer (LUDIC-M19).
 */
export async function compareSequences(
  projectDir,
  {
    takes = [],
    fps = 12,
    frameLabels = null,
    title = "Motion Sketch Comparison",
    evidenceKind = "motion_sketch",
    establishes = null,
    doesNotEstablish = null,
  } = {}
) {
  checkEvidenceKind(evidenceKind);
  if (!Array.isArray(takes) || takes.length < 2) {
    throw new Error("Sequence comparison requires at least 2 takes (--takes with frames or dir).");
  }
  const safeFps = Number(fps) > 0 ? Number(fps) : 12;

  const resolvedTakes = takes.map((take, idx) => ({
    id: `take-${idx + 1}`,
    label: take.label || `Take ${idx + 1}`,
    notes: take.notes || "",
    conditions: take.conditions && typeof take.conditions === "object" ? take.conditions : {},
    sourceFiles: resolveSequenceFiles(projectDir, take, idx),
  }));

  const { id, dir, relDir } = nextCompareDir(projectDir);
  const conditionMismatches = [];

  const counts = resolvedTakes.map((t) => t.sourceFiles.length);
  const minFrames = Math.min(...counts);
  const maxFrames = Math.max(...counts);
  if (minFrames !== maxFrames) {
    const desc = resolvedTakes.map((t) => `${t.label}: ${t.sourceFiles.length}`).join(" vs ");
    conditionMismatches.push(`Frame counts differ across takes (${desc}). Comparing first ${minFrames} frames.`);
  }

  const baseConds = resolvedTakes[0].conditions;
  for (let ti = 1; ti < resolvedTakes.length; ti += 1) {
    const cond = resolvedTakes[ti].conditions;
    for (const key of new Set([...Object.keys(baseConds), ...Object.keys(cond)])) {
      if (JSON.stringify(baseConds[key]) !== JSON.stringify(cond[key])) {
        conditionMismatches.push(
          `Condition "${key}" differs between ${resolvedTakes[0].label} and ${resolvedTakes[ti].label} (${JSON.stringify(baseConds[key] ?? null)} vs ${JSON.stringify(cond[key] ?? null)}).`
        );
      }
    }
  }

  const frames = [];
  for (let fi = 0; fi < minFrames; fi += 1) {
    const pad = String(fi + 1).padStart(4, "0");
    const label = Array.isArray(frameLabels) && frameLabels[fi]
      ? String(frameLabels[fi])
      : `frame-${fi + 1}`;
    const timeMs = Math.round((fi / safeFps) * 1000);
    const copied = [];

    for (let ti = 0; ti < resolvedTakes.length; ti += 1) {
      const src = resolvedTakes[ti].sourceFiles[fi];
      const ext = path.extname(src) || ".png";
      const fileName = `t${ti + 1}-f${pad}${ext}`;
      fs.copyFileSync(src, path.join(dir, fileName));
      copied.push(fileName);
    }

    const baseFile = copied[0];
    const takeFrames = [];
    let visualDiffAB = null;
    for (let ti = 0; ti < resolvedTakes.length; ti += 1) {
      const visualDiff = ti === 0 ? null : await diffPngFiles(path.join(dir, baseFile), path.join(dir, copied[ti]));
      if (ti === 1) visualDiffAB = visualDiff;
      if (visualDiff?.matched_dimensions === false) {
        conditionMismatches.push(`${label} (${resolvedTakes[ti].label}): ${visualDiff.mismatch_reason}`);
      }
      takeFrames.push({
        take_id: resolvedTakes[ti].id,
        label: resolvedTakes[ti].label,
        file: copied[ti],
        path: `${relDir}/${copied[ti]}`,
        visual_diff_vs_baseline: visualDiff,
      });
    }

    frames.push({
      label,
      time_ms: timeMs,
      file_a: copied[0],
      file_b: copied[1],
      path_a: `${relDir}/${copied[0]}`,
      path_b: `${relDir}/${copied[1]}`,
      state_diff: {},
      visual_diff: visualDiffAB,
      takes: takeFrames,
    });
  }

  const manifest = {
    schema_version: VERSION,
    kind: "ludic-compare",
    id,
    title,
    evidence_kind: evidenceKind,
    evidence_scope: resolveEvidenceScope(evidenceKind, establishes, doesNotEstablish),
    source: "sequence",
    fps: safeFps,
    label_a: resolvedTakes[0].label,
    label_b: resolvedTakes[1].label,
    takes: resolvedTakes.map((t) => ({
      id: t.id,
      label: t.label,
      notes: t.notes,
      frame_count: t.sourceFiles.length,
      conditions: t.conditions,
    })),
    matched_conditions: { fps: safeFps, frames_compared: minFrames, takes_count: resolvedTakes.length, ...baseConds },
    condition_mismatches: conditionMismatches,
    first_state_divergence_step: null,
    frames,
    viewer: `${relDir}/compare.html`,
    manifest: `${relDir}/manifest.json`,
  };
  writeJsonAtomic(path.join(dir, "manifest.json"), manifest);
  writeFileAtomic(path.join(dir, "compare.html"), buildHtmlViewer(manifest));
  return manifest;
}
