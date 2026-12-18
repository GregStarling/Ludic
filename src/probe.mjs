/**
 * Ludic Engine-Aware Static Probes & Scope Guardrails.
 * Strictly READ-ONLY: never creates or modifies files in the inspected target directory.
 */

import fs from "node:fs";
import path from "node:path";
import { assetKind } from "./asset-kinds.mjs";
import { readBar } from "./bar.mjs";
import { checkContent } from "./content.mjs";
import { isLudicFile, slashed } from "./places.mjs";
import { featuresIn } from "./scope-words.mjs";
import { getStatePath, loadState } from "./state.mjs";

/** Tools own these folders wherever they are. */
const TOOL_DIRS = new Set([".ludic", ".git", "node_modules", ".godot", ".next", ".cache", "ludic-builds"]);

/**
 * Folders that a tool fills with files it can make again, by the kind of project whose top folder holds them.
 * Deeper down, a folder with such a name is part of the game: scripts/build/ can be about building.
 */
const MADE_BY_TOOLS = {
  any: ["ludic", "dist", "build", "builds"],
  unity: ["library", "temp", "obj", "logs", "usersettings"],
  unreal: ["binaries", "deriveddatacache", "intermediate", "saved"],
};

function madeHere(names, isTop) {
  const has = (test) => names.some(test);
  const isUnity = names.includes("ProjectSettings") || (names.includes("Assets") && names.includes("Packages"));
  const isUnreal = has((n) => /\.(uproject|uplugin)$/i.test(n));
  const isProject = isTop || isUnity || isUnreal || names.includes("project.godot") || names.includes("package.json");
  return new Set([...(isProject ? MADE_BY_TOOLS.any : []), ...(isUnity ? MADE_BY_TOOLS.unity : []), ...(isUnreal ? MADE_BY_TOOLS.unreal : [])]);
}

const LARGE_ASSET_BYTES = 5 * 1024 * 1024;

const SCRIPT_EXTS = new Set([".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".gd", ".cs", ".lua", ".cpp", ".h"]);

const orNothing = (read) => {
  try {
    return read();
  } catch {
    return null;                                            // it disappeared, or a link leads nowhere
  }
};

/** Lists the game's files and the folders that were left out because a tool makes them. Links count as what they lead to. */
function walkReadOnly(rootDir) {
  const files = [];
  const skipped = [];
  if (!fs.existsSync(rootDir)) return { files, skipped };
  const seen = new Set();
  const top = fs.realpathSync(rootDir);
  const walked = new Set();
  const linksInside = [];
  function walk(cur, realCur) {
    walked.add(realCur);
    const entries = fs.readdirSync(cur, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    const made = madeHere(entries.map((e) => e.name), cur === rootDir);
    for (const entry of entries) {
      const full = path.join(cur, entry.name);
      const rel = path.relative(rootDir, full);
      const stat = orNothing(() => fs.statSync(full));
      if (stat?.isDirectory()) {
        if (TOOL_DIRS.has(entry.name)) continue;
        if (made.has(entry.name.toLowerCase())) {
          if (entry.name !== "ludic") skipped.push(`${slashed(rel)}/`);
          continue;
        }
        if (entry.isSymbolicLink()) {
          // A link to a folder that holds this one would never end.
          const real = orNothing(() => fs.realpathSync(full));
          if (!real || seen.has(real) || `${top}${path.sep}`.startsWith(`${real}${path.sep}`)) continue;
          if (real.startsWith(`${top}${path.sep}`)) {
            linksInside.push([full, real]);
            continue;
          }
          seen.add(real);
          walk(full, real);
          continue;
        }
        walk(full, path.join(realCur, entry.name));
      } else if (stat?.isFile()) {
        files.push({ full, rel, ext: path.extname(entry.name).toLowerCase(), name: entry.name, size: stat.size });
      }
    }
  }
  walk(rootDir, top);
  // A link to a folder that was skipped, such as node_modules, is how the game uses what is in there.
  for (const [full, real] of linksInside) if (!walked.has(real)) walk(full, real);
  return { files, skipped };
}

const ownFiles = (dir) => {
  const { files, skipped } = walkReadOnly(dir);
  // Ludic's Unreal plugin is a whole folder of code, which would count as the user's.
  return { files: files.filter((f) => !(isLudicFile(f.rel) && slashed(f.rel).includes("LudicBridge/"))), skipped };
};

/** Every file of the game, with paths from the project folder. */
export const listGameFiles = (projectDir) => walkReadOnly(path.resolve(projectDir)).files.map((f) => f.rel);

/** Folders that Ludic does not look into, because a tool makes their files again. */
export const listSkippedFolders = (projectDir) => walkReadOnly(path.resolve(projectDir)).skipped;

export function detectEngine(targetDir) {
  const absDir = path.resolve(targetDir || ".");
  if (!fs.existsSync(absDir)) {
    throw new Error(`Target directory does not exist: ${absDir}`);
  }
  const { files, skipped } = ownFiles(absDir);
  const relSet = new Set(files.map((f) => f.rel));

  let engine = "unknown";
  let framework = null;
  let confidence = "low";
  const entrypoints = [];

  let sceneCount = 0;
  let scriptCount = 0;
  let assetCount = 0;
  let totalAssetBytes = 0;
  const assets = [];
  const byKind = {};

  for (const f of files) {
    if (f.ext === ".tscn" || f.ext === ".unity" || f.ext === ".umap") sceneCount += 1;
    if (SCRIPT_EXTS.has(f.ext)) scriptCount += 1;
    const kind = assetKind(f.rel);
    if (kind) {
      assetCount += 1;
      totalAssetBytes += f.size;
      assets.push({ file: f.rel, kind, bytes: f.size });
      const sum = (byKind[kind] ??= { files: 0, bytes: 0 });
      sum.files += 1;
      sum.bytes += f.size;
    }
  }
  assets.sort((a, b) => b.bytes - a.bytes);

  const hasGodotProject = files.some((f) => f.name === "project.godot");
  const hasUnityManifest =
    files.some((f) => f.rel === path.join("Packages", "manifest.json")) ||
    files.some((f) => f.rel === path.join("ProjectSettings", "ProjectVersion.txt")) ||
    files.some((f) => f.ext === ".unity");
  const hasUnreal = files.some((f) => f.ext === ".uproject");
  const hasPico8 = files.some((f) => f.ext === ".p8");
  const hasLove = files.some((f) => f.name === "conf.lua" || (f.name === "main.lua" && files.some((x) => x.ext === ".lua")));

  if (hasGodotProject || files.some((f) => f.ext === ".gd")) {
    engine = "godot";
    framework = "godot-4";
    confidence = hasGodotProject ? "high" : "medium";
    const gp = files.find((f) => f.name === "project.godot");
    if (gp) entrypoints.push(gp.rel);
  } else if (hasUnityManifest || files.some((f) => f.ext === ".cs" && f.rel.includes("Assets"))) {
    engine = "unity";
    framework = "unity";
    confidence = hasUnityManifest ? "high" : "medium";
    const scene = files.find((f) => f.ext === ".unity");
    if (scene) entrypoints.push(scene.rel);
  } else if (hasUnreal) {
    engine = "unreal";
    framework = "unreal";
    confidence = "high";
    entrypoints.push(files.find((f) => f.ext === ".uproject").rel);
  } else if (hasPico8) {
    engine = "pico8";
    framework = "pico8";
    confidence = "high";
    entrypoints.push(files.find((f) => f.ext === ".p8").rel);
  } else if (hasLove) {
    engine = "love2d";
    framework = "love2d";
    confidence = "medium";
    if (relSet.has("main.lua")) entrypoints.push("main.lua");
  } else if (
    files.some((f) => [".js", ".mjs", ".ts", ".html"].includes(f.ext))
  ) {
    engine = "web";
    confidence = relSet.has("index.html") ? "high" : "medium";
    for (const candidate of ["index.html", "game.js", "src/main.js", "src/main.ts", "src/index.js"]) {
      if (relSet.has(candidate)) entrypoints.push(candidate);
    }
    const pkgFile = files.find((f) => f.rel === "package.json");
    if (pkgFile) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgFile.full, "utf8"));
        const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
        if (deps.phaser) framework = "phaser";
        else if (deps["pixi.js"] || deps.pixijs) framework = "pixi";
        else if (deps.three) framework = "three";
        else if (deps.kaplay || deps.kaboom) framework = deps.kaplay ? "kaplay" : "kaboom";
        else if (deps.excalibur) framework = "excalibur";
      } catch {
        // ignore malformed package.json
      }
    }
    if (!framework) {
      for (const f of files.filter((x) => [".html", ".js", ".mjs", ".ts"].includes(x.ext)).slice(0, 20)) {
        const raw = fs.readFileSync(f.full, "utf8");
        if (/Phaser\.Game|from\s+["']phaser["']/i.test(raw)) {
          framework = "phaser";
          break;
        }
        if (/THREE\.|from\s+["']three["']/i.test(raw)) {
          framework = "three";
          break;
        }
        if (/PIXI\.|from\s+["']pixi\.js["']/i.test(raw)) {
          framework = "pixi";
          break;
        }
        if (/getContext\(\s*["']2d["']\s*\)/.test(raw)) {
          framework = "canvas-2d";
        }
      }
      if (!framework) framework = "js-module";
    }
  }

  return {
    engine,
    framework,
    confidence,
    entrypoints,
    scene_count: sceneCount,
    script_count: scriptCount,
    asset_count: assetCount,
    total_asset_bytes: totalAssetBytes,
    assets_by_kind: byKind,
    largest_assets: assets.slice(0, 5),
    oversized_assets: assets.filter((a) => a.bytes > LARGE_ASSET_BYTES),
    skipped_folders: skipped,
  };
}

export function checkScopeCreep(projectDir) {
  const absDir = path.resolve(projectDir || ".");
  const statePath = getStatePath(absDir);
  if (!fs.existsSync(statePath)) {
    return { checked: false, stage: null, warnings: [], reason: "No ludic/STATE.json initialized." };
  }
  const state = loadState(absDir);
  const stage = state.lifecycle.current_stage;
  const { files, skipped } = ownFiles(absDir);
  const { warnings, content, isAgreed, notes } = checkContent(absDir, state, files.map((f) => f.rel));
  // Production is allowed to build these, but only when they are on the list.
  const advice = ({ category, name }) =>
    stage <= 4
      ? `Defer "${category}" work to Stage 8+ via "ludic backlog" until Stage 4 interactive toy fun is validated (LUDIC-S04).`
      : `This looks like work on "${name}", which no item on the content list names. If the game needs it, add an item that says so: ludic content --title "${name}" --path FILE${content.frozen_at ? " --reason TEXT" : ""}. Otherwise remove it, or defer it with "ludic backlog".`;
  for (const f of files) {
    for (const feature of featuresIn(f.rel, f.full)) {
      if (stage > 4 && isAgreed(f.rel, feature.name)) continue;
      warnings.push({ category: feature.category, file: f.rel, match: feature.match, stage, recommendation: advice(feature) });
    }
  }
  if (stage === 4 && warnings.length > 0 && !readBar(absDir)) {
    warnings.push({
      category: "bar_graduation",
      file: "ludic/BAR.json",
      match: "Stage 4 toy growing into full game without Bar for Great",
      stage,
      recommendation: "Looks like this toy is becoming a real game — lock your Bar for Great in Ludic Studio (Judge) before building further (LUDIC-M10).",
    });
  }

  return { checked: true, stage, warnings, notes, content, skipped_folders: skipped };
}

export function probeGameProject(targetDir) {
  const absDir = path.resolve(targetDir || ".");
  const detected = detectEngine(absDir);
  const { files } = ownFiles(absDir);
  const codeFiles = files.filter((f) => SCRIPT_EXTS.has(f.ext) || f.ext === ".html");

  const findings = [];
  let seq = 1;
  const pushFinding = (f) => {
    findings.push({ id: `PROBE-${String(seq++).padStart(3, "0")}`, ...f });
  };

  let hasTuningFile = files.some((f) => f.name === "ludic.tuning.json") || fs.existsSync(path.join(absDir, "ludic", "ludic.tuning.json"));
  let hasActionJumpKeywords = false;
  let hasCoyoteOrBuffer = false;

  for (const f of codeFiles) {
    const content = fs.readFileSync(f.full, "utf8");

    if (/\b(jumpVelocity|gravity)\b/i.test(content)) {
      hasActionJumpKeywords = true;
    }
    if (/\b(coyote|jumpBuffer|inputBuffer)\b/i.test(content)) {
      hasCoyoteOrBuffer = true;
    }

    // 1. Instant-snap motion (acceleration/deceleration = Infinity)
    if (/(acceleration|deceleration)\s*[:=]\s*Infinity\b/.test(content)) {
      pushFinding({
        rule: "instant-snap-motion",
        title: "Instant-snap movement with infinite acceleration/deceleration",
        category: "game_feel",
        severity: "high",
        priority: "P1",
        file: f.rel,
        evidence: "Found acceleration/deceleration set to Infinity.",
        handbook_ref: "LUDIC-P08",
        recommendation: "Replace Infinity with finite attack/release acceleration curves exposed in ludic.tuning.json.",
      });
    }

    // 2. High retry friction (> 2000ms retry delay)
    const retryVarMatch = content.match(/retryDelay(?:Ms)?\s*[:=]\s*(\d+)/);
    if (retryVarMatch && Number(retryVarMatch[1]) > 2000) {
      pushFinding({
        rule: "high-retry-friction",
        title: `Slow retry delay (${retryVarMatch[1]} ms) adds restart friction`,
        category: "difficulty_and_balance",
        severity: "high",
        priority: "P1",
        file: f.rel,
        evidence: `Found "${retryVarMatch[0]}" (> 2000 ms threshold).`,
        handbook_ref: "LUDIC-P05",
        recommendation: "Keep failure-to-retry transitions under ~500 ms or allow instant restart input.",
      });
    } else {
      const timeoutMatch = content.match(/(?:retry|respawn|restart|gameOver)[\s\S]{0,120}?setTimeout\([^,]+,\s*(\d+)\s*\)/i);
      if (timeoutMatch && Number(timeoutMatch[1]) > 2500) {
        pushFinding({
          rule: "high-retry-friction",
          title: `Long setTimeout (${timeoutMatch[1]} ms) on retry/respawn path`,
          category: "difficulty_and_balance",
          severity: "medium",
          priority: "P2",
          file: f.rel,
          evidence: `Detected setTimeout delay of ${timeoutMatch[1]} ms near retry/respawn logic.`,
          handbook_ref: "LUDIC-P05",
          recommendation: "Shorten forced delay or permit immediate retry key press.",
        });
      }
    }

    // 3. Frame-rate-dependent movement
    const hasLoop =
      /requestAnimationFrame\s*\(/.test(content) ||
      /\bvoid\s+Update\s*\(/.test(content) ||
      /\bfunc\s+_process\s*\(/.test(content);
    const mutatesPos = /\.(?:x|y|position(?:\.[xyz])?)\s*[+-]=/.test(content);
    const usesDelta = /\b(dt|delta|deltaTime|FIXED_DT|fixedDeltaTime|timeStep)\b/.test(content);
    if (hasLoop && mutatesPos && !usesDelta) {
      pushFinding({
        rule: "framerate-dependent-motion",
        title: "Position mutated in update loop without delta-time scaling",
        category: "technical_experience",
        severity: "high",
        priority: "P1",
        file: f.rel,
        evidence: "Update loop modifies position (.x/.y/.position +=) without referencing dt/delta/FIXED_DT.",
        handbook_ref: "LUDIC-P08",
        recommendation: "Use a clamped fixed timestep or multiply velocities by delta time.",
      });
    }

    // 4. Uncapped requestAnimationFrame delta
    if (/requestAnimationFrame\s*\(/.test(content) && /\bdt\b|\bdelta\b/.test(content) && !/Math\.min\s*\(|FIXED_DT|clamp/i.test(content)) {
      pushFinding({
        rule: "uncapped-delta-time",
        title: "Animation loop delta time appears uncapped against tab-switch spikes",
        category: "technical_experience",
        severity: "medium",
        priority: "P2",
        file: f.rel,
        evidence: "requestAnimationFrame loop uses dt/delta without Math.min/clamp guard.",
        handbook_ref: "LUDIC-S08",
        recommendation: "Clamp frame delta (e.g., Math.min(dt, 0.05)) so backgrounded tabs cannot tunnel physics.",
      });
    }

    // 5. Screen shake without reduced-motion / toggle
    if (
      /\b(screenShake|cameraShake|shakeIntensity)\b/i.test(content) &&
      !/\b(reducedMotion|prefers-reduced-motion|shakeScale|shakeEnabled|disableShake)\b/i.test(content)
    ) {
      pushFinding({
        rule: "unclamped-screen-shake",
        title: "Screen shake detected without reduced-motion or intensity toggle",
        category: "accessibility_and_usability",
        severity: "medium",
        priority: "P2",
        file: f.rel,
        evidence: "Found screenShake/cameraShake without reducedMotion or shakeScale toggle.",
        handbook_ref: "LUDIC-F07",
        recommendation: "Gate camera shake behind a screenShakeScale slider and prefers-reduced-motion check.",
      });
    }
  }

  // 6. Oversized raw assets (> 5 MB)
  for (const asset of detected.oversized_assets) {
    pushFinding({
      rule: "oversized-asset",
      title: `Oversized ${asset.kind.replace("_", " ")} (${(asset.bytes / (1024 * 1024)).toFixed(1)} MB)`,
      category: "technical_experience",
      severity: "low",
      priority: "P3",
      file: asset.file,
      evidence: `Asset size is ${asset.bytes} bytes (> 5 MB).`,
      handbook_ref: "LUDIC-S08",
      recommendation:
        asset.kind === "source_art"
          ? "Keep source files out of the folders that ship with the game."
          : "Compress or downscale asset for fast iteration and load times.",
    });
  }

  // 7. Missing tuning config / platformer feel helpers
  if (codeFiles.length > 0 && !hasTuningFile) {
    pushFinding({
      rule: "missing-live-tuning",
      title: "No ludic.tuning.json found for live parameter and A/B experimentation",
      category: "game_feel",
      severity: "info",
      priority: "P3",
      file: ".",
      evidence: "Inspected codebase has no ludic.tuning.json.",
      handbook_ref: "LUDIC-M01",
      recommendation: 'Run "ludic tuning-init" to expose feel constants for live A/B variant testing.',
    });
  }

  if (hasActionJumpKeywords && !hasCoyoteOrBuffer) {
    pushFinding({
      rule: "missing-jump-forgiveness",
      title: "Jump physics detected without coyote time or jump input buffering",
      category: "character_camera_controls",
      severity: "medium",
      priority: "P2",
      file: ".",
      evidence: "Found jumpVelocity/gravity without coyoteTime or jumpBuffer helpers.",
      handbook_ref: "LUDIC-F02",
      recommendation: "Add ~100 ms coyote time and jump buffering so platforming inputs feel responsive.",
    });
  }

  const scopeGuardrail = checkScopeCreep(absDir);
  const bySeverity = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) {
    bySeverity[f.severity] = (bySeverity[f.severity] || 0) + 1;
  }

  return {
    target: absDir,
    read_only: true,
    detected,
    summary: {
      total_findings: findings.length,
      by_severity: bySeverity,
      scope_warnings: scopeGuardrail.warnings.length,
    },
    findings,
    scope_guardrail: scopeGuardrail,
  };
}
