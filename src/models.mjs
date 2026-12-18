/**
 * Finds common faults in an exported 3D model before it reaches the engine.
 */

import fs from "node:fs";
import path from "node:path";
import { readFbx } from "./model-fbx.mjs";
import { DAMAGED } from "./model-geometry.mjs";
import { readGlb } from "./model-glb.mjs";

const READERS = { ".glb": readGlb, ".gltf": readGlb, ".fbx": readFbx };
const MAX_BYTES = 512 * 1024 * 1024;
export const MODEL_FORMATS = Object.keys(READERS);

/** Facts about a model. Throws a plain explanation when the file cannot be read. */
export function inspectModel(file) {
  const read = READERS[path.extname(file).toLowerCase()];
  if (!read) throw new Error(`Ludic cannot read ${path.extname(file) || "this"} models. It reads ${MODEL_FORMATS.join(", ")}.`);
  if (fs.statSync(file).size > MAX_BYTES) throw new Error("The file is larger than 512 MB.");
  let facts;
  try {
    facts = read(file);
  } catch (error) {
    // Node's own errors, such as "offset out of range" or a failed unzip, mean that something in the file is wrong.
    const isDamage = /^(Range|Type|Syntax|URI)Error$/.test(error.name) || /^Z_/.test(error.code);
    throw new Error(`Ludic could not read ${path.basename(file)}: ${isDamage ? DAMAGED : error.message}.`);
  }
  return { ...facts, triangles: facts.objects.reduce((sum, o) => sum + o.triangles, 0) };
}

const near = (a, b) => Math.abs(a - b) < 1e-3;
const isUnscaled = (scale) => scale.every((v) => near(Math.abs(v), 1));
/** Blender can only apply a scale that stays the same. One that an animation changes is no fault. */
const needsApplying = ({ scale, isResized }) => !isResized && !isUnscaled(scale);
const isGone = (scale) => scale.every((v) => near(v, 0));
const inWords = (scale) => scale.map((v) => Number(v.toFixed(3))).join(", ");

/** A model is "passed" only when it has no faults and nothing about it was unreadable. */
export const statusOf = (findings, missed) => (findings.length ? "failed" : missed.length ? "unchecked" : "passed");

/**
 * Compares a model with the user's own limits. `missed` lists limits that were given but could not be applied,
 * `notes` the ones that were not given.
 * @param {{ maxTriangles?: number, maxSize?: number, maxTexture?: number, target?: string }} limits
 */
export function checkLimits(facts, limits) {
  const findings = [];
  const notes = [];
  const missed = [];
  const add = (rule, object, message) => findings.push({ rule, object, message });
  if (limits.maxTriangles === undefined) notes.push("triangle count, because no limit was given (--max-triangles)");
  else if (facts.triangles > limits.maxTriangles) {
    add("too-many-triangles", null, `It has ${facts.triangles} triangles; your limit is ${limits.maxTriangles}.`);
  }
  if (limits.maxSize === undefined) notes.push("overall size, because no limit was given (--max-size)");
  else if (!facts.size_m) missed.push("overall size, because it could not be read");
  else if (Math.max(...facts.size_m) > limits.maxSize) {
    add("too-large", null, `It is ${Math.max(...facts.size_m)} m across; your limit is ${limits.maxSize} m.`);
  }
  if (facts.textures.length && limits.maxTexture === undefined) {
    notes.push("texture size, because no limit was given (--max-texture)");
  }
  for (const t of limits.maxTexture === undefined ? [] : facts.textures) {
    if (t.isMissing) continue;                              // reported below, with or without a limit
    if (!t.width) missed.push(`size of texture ${t.name}, because its file is ${t.isOutside ? "outside the model's folder" : "in a format Ludic does not read"}`);
    else if (Math.max(t.width, t.height) > limits.maxTexture) {
      add("texture-too-large", t.name, `It is ${t.width} x ${t.height}; your limit is ${limits.maxTexture}.`);
    }
  }
  return { findings, missed, notes };
}

const COLLISION_NAME = /(?:^|[_-])(ucx|ubx|usp|ucp|col|colonly|collider|collision)(?:$|[_-])/i;

function summarizeModelReadiness(facts) {
  let bounds = null;
  if (typeof facts.pose === "function") {
    try {
      const pts = facts.pose();
      if (Array.isArray(pts) && pts.length >= 3) {
        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        for (let i = 0; i + 2 < pts.length; i += 3) {
          const x = pts[i], y = pts[i + 1], z = pts[i + 2];
          if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
          if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
        }
        if (Number.isFinite(minX)) {
          const r = (v) => Number(v.toFixed(4));
          const cx = (minX + maxX) / 2;
          const cy = (minY + maxY) / 2;
          const cz = (minZ + maxZ) / 2;
          bounds = {
            min: [r(minX), r(minY), r(minZ)],
            max: [r(maxX), r(maxY), r(maxZ)],
            center: [r(cx), r(cy), r(cz)],
            bottom_z_m: r(minZ),
            origin_offset_xy_m: r(Math.hypot(cx, cy)),
            pivot_grounded: Math.abs(minZ) <= 0.05,
          };
        }
      }
    } catch {
      bounds = null;
    }
  }
  const hasCollisionMesh = (facts.objects || []).some((o) => COLLISION_NAME.test(String(o.name || "")));
  return {
    ...(bounds ? { bounds_m: bounds } : {}),
    material_count: (facts.materials || []).length,
    has_rig: (facts.bones || 0) > 0,
    clip_count: (facts.clips || []).length,
    has_collision_mesh: hasCollisionMesh,
    production_ready_note:
      "Geometry checks alone do not make an asset production-ready. Verify silhouette readability, scale/alignment, collision decoupling, rigging/animation compatibility, materials under scene light, accessibility, and runtime cost inside the real game.",
  };
}

/** Looks for common faults. A model that could not be read completely is "unchecked", never "passed". */
export function checkModel(file, limits = {}) {
  let facts;
  try {
    facts = inspectModel(file);
  } catch (error) {
    return { file, status: "unchecked", findings: [], not_checked: [error.message], facts: null };
  }
  const { findings, notes, missed } = checkLimits(facts, limits);
  // Copies of one object share a name, and one message is enough for all of them.
  const add = (rule, object, message) => findings.some((f) => f.rule === rule && f.object === object) || findings.push({ rule, object, message });

  // A file with only a rig and animations is normal, for example when many characters share them.
  if (!facts.triangles && !facts.clips.length) add("no-mesh", null, "It has no mesh and no animation.");
  for (const o of facts.objects) {
    if (o.mirrored) add("mirrored", o.name, "A negative scale mirrors this object. Apply its scale in Blender.");
    else if (needsApplying(o)) add("unapplied-scale", o.name, isGone(o.scale) ? "Its scale is 0, so nothing of it shows. Set its scale to 1 in Blender." : `Its scale is ${inWords(o.scale)}, not 1. Apply its scale in Blender.`);
    if (limits.target === "unity" && o.rawScale?.every((v) => near(v, 100))) {
      add("arrives-at-scale-100", o.name, 'This will have scale 100 in Unity. Export it with "ludic export-model --target unity".');
    }
    if (o.noArea) add("no-visible-faces", o.name, "None of its faces has any area, so nothing of it shows. The file may be damaged; export or copy it again.");
    if (o.missingUvs) add("missing-uvs", o.name, "It has no UV map, so textures cannot be placed on it.");
    if (o.ngons) add("ngons", o.name, `${o.ngons} faces have more than four corners, so each engine may split them differently.`);
    if (o.mixedFaces) add("flipped-faces", o.name, "Some faces point the wrong way. Recalculate normals in Blender.");
    if (o.insideOut) add("flipped-faces", o.name, "The whole object is inside out. Recalculate normals in Blender.");
    if (o.extraInfluences) add("too-many-bones-per-point", o.name, "Some points follow more than four bones. Many engines use only four.");
  }

  for (const h of facts.holders.filter(needsApplying)) {
    add("unapplied-scale", h.name, isGone(h.scale) ? `Its scale is 0, so nothing of what it holds shows, such as ${h.holds}. Set its scale to 1 in Blender.` : `Its scale is ${inWords(h.scale)}, not 1, and it passes that on to what it holds, such as ${h.holds}. Apply its scale in Blender.`);
  }
  const lost = facts.textures.filter((t) => t.isMissing);
  // Unity also finds the picture of an .fbx file by name elsewhere in the project, so there it is not surely a fault.
  if (facts.format === "FBX") missed.push(...lost.map((t) => `texture ${t.name}, because its picture is neither in the file nor beside it; the engine shows it only if it finds the picture by name`));
  else for (const t of lost) add("missing-texture", t.name, "Its picture is not there, so the model arrives without it. Put the picture back, or export the model again.");

  notes.push("modifiers that are turned off or come after the Armature modifier, and shape keys lost to a modifier, because only Blender can see them; check the .blend");
  if (facts.format === "glTF") notes.push("faces with more than four corners, because this format stores only triangles; check the .blend");
  const open = facts.objects.filter((o) => !o.closed && !o.mixedFaces && !o.noArea).map((o) => o.name);
  if (open.length) notes.push(`whether ${open.join(", ")} has faces that point the wrong way, because it has open edges; check the .blend`);
  const unread = [...facts.unchecked, ...missed];
  return {
    file,
    status: statusOf(findings, unread),
    findings,
    not_checked: [...notes, ...unread],
    readiness: summarizeModelReadiness(facts),
    facts,
  };
}
