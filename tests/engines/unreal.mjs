/**
 * Proves in a real Unreal Engine that Blender models arrive correctly.
 * Run with "npm run test:unreal". Needs Unreal Engine 5 and Blender.
 *
 * Unreal also writes outside the test folder: logs and caches under your user Library or AppData folder.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { exportModel, findBlender } from "../../src/blender.mjs";
import { editorOf, findUnreal, QUIET_RUN, unrealVersion } from "../../src/unreal.mjs";
import { distance, gap, surfaceProblems } from "./unity/compare.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RESULT = path.join(HERE, "results", "unreal.json");
/** Unreal compresses animation, so moving points may differ by a millimetre. */
const TOLERANCE_CM = { rest: 0.01, animated: 0.1 };
/** By default Unreal works the normals of a skinned model out again. Sharp edges must survive that. */
const TOLERANCE_DEGREES = { static: 1, skeletal: 25 };

function run(program, args, name, env = {}) {
  const res = spawnSync(program, args, { encoding: "utf8", timeout: 15 * 60_000, killSignal: "SIGKILL", maxBuffer: 256 * 1024 * 1024, env: { ...process.env, ...env } });
  if (res.status !== 0) {
    const errors = (res.stdout || "").split("\n").filter((l) => /error/i.test(l)).slice(0, 15).join("\n");
    throw new Error(`${name} failed (exit ${res.status ?? res.signal}).\n${errors || (res.stdout || "").slice(-1500)}`);
  }
  return res.stdout;
}

/** Metres become centimetres, and Blender's front (-Y) becomes +Y, the way Unreal's own characters face. */
const toUnreal = ([x, y, z]) => [x * 100, -y * 100, z * 100];
const volume = (corners) => {
  let sum = 0;
  for (let i = 0; i < corners.length; i += 3) {
    const [a, b, c] = [corners[i], corners[i + 1], corners[i + 2]];
    sum += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return sum;
};

function problemsWith(model, truth, { extraBones = [], hidden = 0 } = {}) {
  if (!model || model.error) return [model?.error || "it was not imported"];
  const problems = [];
  const meshes = [...model.static, ...model.skeletal];
  const corners = meshes.flatMap((m) => m.corners);
  // Place, normal and UV, all in Unreal's directions.
  const want = truth.corners.map((c) => [...toUnreal(c), c[3], -c[4], c[5], c[6], 1 - c[7]]);
  if (corners.length !== want.length + hidden * 3) problems.push(`${corners.length / 3} triangles, not ${want.length / 3}`);
  const off = distance(want, corners);
  if (off > TOLERANCE_CM.rest) problems.push(`a point is ${off.toFixed(3)} cm from where Blender has it`);
  else {
    const isRigged = Object.keys(truth.bones).length > 0;
    problems.push(...surfaceProblems(corners, want, { place: TOLERANCE_CM.rest * 5, degrees: isRigged ? TOLERANCE_DEGREES.skeletal : TOLERANCE_DEGREES.static }));
    // Turned faces change the sign. Unreal may split bent four-sided faces differently, which changes it a little.
    const [here, there] = [volume(corners), volume(want)];
    if (Math.abs(here - there) > Math.abs(there) * 0.05) problems.push(`the volume is ${here.toFixed(1)}, not ${there.toFixed(1)}; its faces may be turned`);
  }
  if (!Object.keys(truth.bones).length) return problems;

  if (model.skeletal.length !== 1 || model.static.length || model.skeletons !== 1) {
    problems.push(`${model.skeletal.length} rigged and ${model.static.length} static meshes on ${model.skeletons} skeletons, not one rigged mesh`);
  }
  for (const [name, at] of Object.entries(truth.bones)) {
    const bone = model.bones.find((b) => b.name === name);
    if (!bone) problems.push(`the bone ${name} is lost`);
    else if (gap(bone.at, toUnreal(at)) > TOLERANCE_CM.rest) problems.push(`the bone ${name} is at ${bone.at}`);
  }
  const extra = model.bones.map((b) => b.name).filter((n) => !(n in truth.bones) && !extraBones.includes(n));
  if (extra.length) problems.push(`extra bones: ${extra.join(", ")}`);
  const scaled = model.bones.filter((b) => b.scale.some((s) => Math.abs(s - 1) > 0.001));
  if (scaled.length) problems.push(`bones with a scale: ${scaled.map((b) => `${b.name} ${Number(b.scale[0].toFixed(3))}`).join(", ")}`);
  if (!model.skeletal.every((m) => m.has_physics)) problems.push("there is no physics asset");
  if (model.clips.length !== Object.keys(truth.clips).length) problems.push(`${model.clips.length} animations, not ${Object.keys(truth.clips).length}`);
  for (const [name, clip] of Object.entries(truth.clips)) {
    const found = model.clips.find((c) => c.name.endsWith(`_${name}`));
    if (!found) {
      problems.push(`the animation ${name} is missing`);
      continue;
    }
    if (Math.abs(found.seconds - clip.seconds) > 0.001) problems.push(`${name} lasts ${found.seconds} s, not ${clip.seconds} s`);
    for (const [moment, pose] of Object.entries(clip.moments)) {
      const now = Object.entries(found.moments).find(([m]) => Math.abs(m - moment) < 0.0001)?.[1];
      const far = now ? Math.max(distance(pose.points.map(toUnreal), now.points), ...Object.entries(pose.bones).map(([b, at]) => gap(now.bones[b] || [Infinity, 0, 0], toUnreal(at)))) : Infinity;
      if (far > TOLERANCE_CM.animated) problems.push(`${name} at ${Number(moment).toFixed(2)} s: a point is ${far.toFixed(2)} cm off`);
    }
  }
  return problems;
}

/** Checks one picture of one mesh, such as that a normal map is read as a normal map. */
function pictureProblems(model, meshName, wanted) {
  const mesh = [...(model?.static || []), ...(model?.skeletal || [])].find((m) => m.name.includes(meshName));
  const found = (mesh?.pictures || []).flatMap((slot) => Object.values(slot));
  return wanted.flatMap((want) => {
    const picture = found.find((p) => Object.entries(want).every(([key, value]) => p[key] === value));
    return picture ? [] : [`${meshName} has no picture like ${JSON.stringify(want)}, only ${JSON.stringify(found)}`];
  });
}

const engine = findUnreal();
const blender = findBlender();
const version = unrealVersion(engine);
const work = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-unreal-"));
const project = path.join(work, "Game");
let failed = false;
try {
  run(blender, ["--background", "--factory-startup", "--python-exit-code", "3", "--python", path.join(HERE, "unreal", "make_rigs.py"), "--", work], "Making the models");
  const truth = JSON.parse(fs.readFileSync(path.join(work, "truth.json"), "utf8"));
  fs.mkdirSync(project);
  const uproject = path.join(project, "Game.uproject");
  const Plugins = ["PythonScriptPlugin", "EditorScriptingUtilities", "GeometryScripting"].map((Name) => ({ Name, Enabled: true }));
  fs.writeFileSync(uproject, JSON.stringify({ FileVersion: 3, EngineAssociation: version.association, Plugins }));

  const models = [];
  const reports = {};
  for (const [name, { clips }] of Object.entries(truth.models)) {
    reports[name] = await exportModel(path.join(work, `${name}.blend`), { target: "unreal", out: path.join(work, "exports", name), blender });
    const moments = [...new Set(Object.values(clips).flatMap((c) => Object.keys(c.moments).map(Number)))];
    models.push({ id: name, file: reports[name].file, moments });
  }
  const refused = await exportModel(path.join(work, "SK_Driver.blend"), { target: "unreal", out: path.join(work, "exports", "SK_Driver"), blender }).then(() => null, (e) => e.message);
  models.push({ id: "Usual_Ship", file: path.join(work, "Usual_Ship.fbx"), moments: [] });
  models.push({ id: "Usual_Body", file: path.join(work, "Usual_Body.fbx"), moments: [0.5] });

  const job = path.join(work, "job.json");
  const reportFile = path.join(work, "report.json");
  fs.writeFileSync(job, JSON.stringify({ models, report: reportFile }));
  run(editorOf(engine), [uproject, "-run=pythonscript", `-script=${path.join(HERE, "unreal", "measure.py")}`, ...QUIET_RUN], "The import in Unreal", { LUDIC_TEST_JOB: job });
  const { models: found } = JSON.parse(fs.readFileSync(reportFile, "utf8"));
  if (process.env.LUDIC_KEEP) fs.copyFileSync(reportFile, path.join(work, "kept-report.json"));

  const usualShip = problemsWith(found.Usual_Ship, truth.models.SM_Ship);
  const usualBody = problemsWith(found.Usual_Body, truth.models.SK_Body);
  const check = (name, options) => problemsWith(found[name], truth.models[name], options);
  const normalMap = { is_normal_map: true, is_colour: false };
  const checks = {
    "static model with rotated parts": check("SM_Ship"),
    "pictures with the same name": [
      ...check("SM_Twins"),
      ...pictureProblems(found.SM_Twins, "Twin_A", [{ width: 8, is_colour: true }]),
      ...pictureProblems(found.SM_Twins, "Twin_B", [{ width: 16, is_colour: true }]),
    ],
    "static model in centimetres with instances, normal map and roughness": [
      ...check("SM_Room"),
      ...pictureProblems(found.SM_Room, "Barrel", [{ width: 32, is_colour: true }, normalMap, { is_colour: false, is_normal_map: false }]),
    ],
    "shape key": [...check("SM_Face"), ...(found.SM_Face?.skeletal?.[0]?.shape_keys.includes("Smile") ? [] : ["the shape key is lost"])],
    "rigged model with two animations": check("SK_Body"),
    "moved, turned and shrunk rig in centimetres with two skins": [
      ...check("SK_Hard", { extraBones: ["SM_Sword", "SM_Rope"] }),
      ...pictureProblems(found.SK_Hard, "SK_Hard", [{ width: 64, is_colour: true, is_normal_map: false }, normalMap]),
      ...(reports.SK_Hard.findings.some((f) => f.rule === "roughness-read-as-colour") ? [] : ["the known fault with roughness is not reported"]),
    ],
    // One bone must sit above two top bones, and above a rig that moves itself.
    "rig with two top bones": check("SK_Tops", { extraBones: ["Rig"] }),
    "rig that moves itself": check("SK_Slide", { extraBones: ["Rig"] }),
    "a model that cannot be resized is refused": /SK_Driver changes shape/.test(refused || "") && !fs.existsSync(path.join(work, "exports", "SK_Driver")) ? [] : [`got: ${refused || "an export"}`],
    "the test notices Blender's usual export settings": [
      !usualShip.length && "the static model passed, so this test proves nothing",
      // Unreal builds the size into a static model, so only the bones show it. Both exports use the same directions,
      // so a turn would prove nothing; the result file holds the measured turn of each bone.
      !usualBody.some((p) => /^bones with a scale: .*\b100\b/.test(p)) && "the scale of 100 on a bone of the rigged model was not noticed",
    ].filter(Boolean),
  };
  for (const [name, problems] of Object.entries(checks)) console.log(`${problems.length ? "FAIL" : "ok  "} ${name}${problems.length ? `: ${problems.join("; ")}` : ""}`);
  failed = Object.values(checks).some((p) => p.length);
  fs.mkdirSync(path.dirname(RESULT), { recursive: true });
  fs.writeFileSync(RESULT, JSON.stringify({ passed: !failed, engine: `Unreal Engine ${version.full}`, blender: `Blender ${truth.blender}`, platform: `${process.platform}-${process.arch}`, tested_at: new Date().toISOString(), checks, usual_export: { static: { problems: usualShip }, rigged: { bones: found.Usual_Body?.bones, problems: usualBody } } }, null, 2) + "\n");
  console.log(`${failed ? "FAILED" : "PASSED"} with Unreal Engine ${version.full} and Blender ${truth.blender}`);
} finally {
  if (process.env.LUDIC_KEEP) console.log(`Kept ${work}`);
  else fs.rmSync(work, { recursive: true, force: true, maxRetries: 5 });
}
process.exitCode = failed ? 1 : 0;
