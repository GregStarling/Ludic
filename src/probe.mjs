/**
 * Ludic Engine-Aware Static Probes & Scope Guardrails.
 * Strictly READ-ONLY: never creates or modifies files in the inspected target directory.
 */

import fs from "node:fs";
import path from "node:path";
import { getStatePath } from "./state.mjs";

const IGNORE_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  ".godot",
  "Library",
  "Temp",
  "Obj",
  "Logs",
  ".next",
  ".cache",
  "ludic",
]);

const ASSET_EXTS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".bmp",
  ".tga",
  ".wav",
  ".mp3",
  ".ogg",
  ".flac",
  ".glb",
  ".gltf",
  ".fbx",
  ".obj",
]);

const SCRIPT_EXTS = new Set([".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".gd", ".cs", ".lua", ".cpp", ".h"]);

function walkReadOnly(rootDir) {
  const files = [];
  if (!fs.existsSync(rootDir)) return files;
  function walk(cur) {
    const entries = fs.readdirSync(cur, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (IGNORE_DIRS.has(entry.name)) continue;
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        const stat = fs.statSync(full);
        files.push({
          full,
          rel: path.relative(rootDir, full),
          ext: path.extname(entry.name).toLowerCase(),
          name: entry.name,
          size: stat.size,
        });
      }
    }
  }
  walk(rootDir);
  return files;
}

export function detectEngine(targetDir) {
  const absDir = path.resolve(targetDir || ".");
  if (!fs.existsSync(absDir)) {
    throw new Error(`Target directory does not exist: ${absDir}`);
  }
  const files = walkReadOnly(absDir);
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

  for (const f of files) {
    if (f.ext === ".tscn" || f.ext === ".unity" || f.ext === ".umap") sceneCount += 1;
    if (SCRIPT_EXTS.has(f.ext)) scriptCount += 1;
    if (ASSET_EXTS.has(f.ext)) {
      assetCount += 1;
      totalAssetBytes += f.size;
      assets.push({ file: f.rel, bytes: f.size });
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
    largest_assets: assets.slice(0, 5),
  };
}

const SCOPE_CREEP_PATTERNS = [
  { category: "auth", regex: /\b(auth|login|signup|oauth|jwt|sessionToken)\b/i },
  { category: "monetization", regex: /\b(stripe|billing|checkout|iap|inAppPurchase|monetiz|microtransaction)\b/i },
  { category: "meta_progression", regex: /\b(leaderboard|achievement|trophy|battlePass|dailyStreak|lootbox)\b/i },
  { category: "storefront", regex: /\b(storefront|cosmeticShop|cashShop)\b/i },
  { category: "cloud_infra", regex: /\b(cloudSave|cloudSync|matchmakingServer)\b/i },
];

export function checkScopeCreep(projectDir) {
  const absDir = path.resolve(projectDir || ".");
  const statePath = getStatePath(absDir);
  if (!fs.existsSync(statePath)) {
    return { checked: false, stage: null, warnings: [], reason: "No ludic/STATE.json initialized." };
  }
  const state = JSON.parse(fs.readFileSync(statePath, "utf8"));
  const stage = state?.lifecycle?.current_stage ?? 1;
  if (stage > 4) {
    return {
      checked: true,
      stage,
      warnings: [],
      reason: `Stage ${stage} (> 4): early Stage 1-4 deferral guardrail not triggered.`,
    };
  }

  const files = walkReadOnly(absDir);
  const warnings = [];
  for (const f of files) {
    if (!SCRIPT_EXTS.has(f.ext) && f.ext !== ".html") continue;
    const text = fs.readFileSync(f.full, "utf8");
    for (const pat of SCOPE_CREEP_PATTERNS) {
      const mName = f.rel.match(pat.regex);
      const mBody = text.match(pat.regex);
      const match = mName ? mName[0] : mBody ? mBody[0] : null;
      if (match) {
        warnings.push({
          category: pat.category,
          file: f.rel,
          match,
          stage,
          recommendation: `Defer "${pat.category}" work to Stage 8+ via "ludic backlog" until Stage 4 interactive toy fun is validated (LUDIC-S04).`,
        });
      }
    }
  }

  return { checked: true, stage, warnings };
}

export function probeGameProject(targetDir) {
  const absDir = path.resolve(targetDir || ".");
  const detected = detectEngine(absDir);
  const files = walkReadOnly(absDir);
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
  for (const asset of detected.largest_assets) {
    if (asset.bytes > 5 * 1024 * 1024) {
      pushFinding({
        rule: "oversized-asset",
        title: `Oversized raw asset (${(asset.bytes / (1024 * 1024)).toFixed(1)} MB)`,
        category: "technical_experience",
        severity: "low",
        priority: "P3",
        file: asset.file,
        evidence: `Asset size is ${asset.bytes} bytes (> 5 MB).`,
        handbook_ref: "LUDIC-S08",
        recommendation: "Compress or downscale asset for fast iteration and load times.",
      });
    }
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
