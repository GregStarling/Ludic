import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { checkBlend, exportModel, findBlender } from "../src/blender.mjs";
import { checkModel, inspectModel } from "../src/models.mjs";
import { unityProblems, usualExportProblems } from "./engines/unity/compare.mjs";
import { namesUnder } from "./files.mjs";

const FIXTURES = fileURLToPath(new URL("./fixtures/models/", import.meta.url));
const CLI = fileURLToPath(new URL("../bin/ludic.mjs", import.meta.url));
const SHIP = path.join(FIXTURES, "ship.glb");
const blender = (() => {
  try {
    return findBlender();
  } catch {
    return null;
  }
})();

const PNG_2X3 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAGElEQVR42mPg0tgHRAxRGnlAxLBKQw6IADqtBaG40ym+AAAAAElFTkSuQmCC", "base64");

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-models-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** Copies the good model, with its description changed by `change`. */
function changedShip(dir, name, change) {
  const data = fs.readFileSync(SHIP);
  const length = data.readUInt32LE(12);
  const json = JSON.parse(data.subarray(20, 20 + length).toString());
  change(json);
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, " ")]);
  const head = Buffer.alloc(20);
  data.copy(head, 0, 0, 20);
  head.writeUInt32LE(text.length, 12);
  const rest = data.subarray(20 + length);
  head.writeUInt32LE(20 + text.length + rest.length, 8);
  const file = path.join(dir, `${name}.glb`);
  fs.writeFileSync(file, Buffer.concat([head, text, rest]));
  return file;
}
const rules = (result) => [...new Set(result.findings.map((f) => f.rule))];

test("both model formats are read correctly", () => {
  const glb = inspectModel(SHIP);
  assert.equal(glb.triangles, 104);
  assert.deepEqual(glb.textures.map((t) => `${t.name} ${t.width}`).sort(), ["T_Fin 128", "T_Ship 64"]);
  const usual = inspectModel(path.join(FIXTURES, "usual-ship.fbx"));
  assert.equal(usual.triangles, 104);
  const longest = (m) => Math.max(...m.size_m);
  assert.ok(Math.abs(longest(usual) - longest(glb)) < 0.001);
  const body = inspectModel(path.join(FIXTURES, "body.fbx"));
  assert.equal(body.bones, 2);
  assert.deepEqual(body.clips.map((c) => `${c.name} ${c.seconds}`).sort(), ["Rig|Idle 1", "Rig|Walk 1"]);
});

test("a good model passes and each fault is named", (t) => {
  const dir = tempDir(t);
  assert.deepEqual(checkModel(SHIP, { maxTriangles: 200, maxSize: 5, maxTexture: 128 }).findings, []);
  const ship = (json) => json.nodes.find((n) => n.name === "SM_Ship");
  const cases = {
    "unapplied-scale": (json) => { ship(json).scale = [2, 1, 1]; },
    mirrored: (json) => { ship(json).scale = [-1, 1, 1]; },
    "missing-uvs": (json) => { delete json.meshes[ship(json).mesh].primitives[0].attributes.TEXCOORD_0; },
  };
  for (const [rule, change] of Object.entries(cases)) {
    const res = checkModel(changedShip(dir, rule, change));
    assert.equal(res.status, "failed");
    assert.deepEqual(rules(res), [rule]);
  }
  assert.deepEqual(rules(checkModel(SHIP, { maxTriangles: 100, maxSize: 1, maxTexture: 64 })), ["too-many-triangles", "too-large", "texture-too-large"]);
  assert.deepEqual(rules(checkModel(path.join(FIXTURES, "usual-ship.fbx"), { target: "unity" })), ["arrives-at-scale-100"]);
});

test("a model that cannot be read is never reported as passed", (t) => {
  const dir = tempDir(t);
  const put = (name, data) => {
    fs.writeFileSync(path.join(dir, name), data);
    return path.join(dir, name);
  };
  const glb = fs.readFileSync(SHIP);
  const fbx = fs.readFileSync(path.join(FIXTURES, "body.fbx"));
  const hugeCount = Buffer.from(fbx);
  hugeCount.writeUInt32LE(0xffffffff, 31);
  const files = [
    put("short.glb", glb.subarray(0, glb.length / 2)),
    put("short.fbx", fbx.subarray(0, fbx.length / 2)),
    put("count.fbx", hugeCount),
    put("text.fbx", "; FBX 7.4.0 project file\n"),
    put("empty.glb", ""),
    put("outside.gltf", JSON.stringify({ asset: { version: "2.0" }, images: [{ uri: "../../secret.png" }] })),
    changedShip(dir, "loop", (json) => { json.nodes.forEach((n, i) => { n.children = [(i + 1) % json.nodes.length]; }); }),
    changedShip(dir, "count", (json) => { json.accessors[0].count = 4_000_000_000; }),
  ];
  for (const file of files) {
    const res = checkModel(file);
    assert.equal(res.status, "unchecked", file);
    assert.equal(res.not_checked.length, 1);
    assert.notEqual(spawnSync(process.execPath, [CLI, "check-model", file]).status, 0);
  }
  const compressed = checkModel(changedShip(dir, "draco", (json) => { json.meshes[0].primitives[0].extensions = { KHR_draco_mesh_compression: {} }; }));
  assert.equal(compressed.status, "unchecked");
  const nothing = checkModel(put("nothing.gltf", '{"asset":{"version":"2.0"}}'));
  assert.deepEqual(rules(nothing), ["no-mesh"]);
  assert.match(compressed.not_checked.join(), /compressed/);
});

test("a cut or emptied model is never reported as passed", (t) => {
  const dir = tempDir(t);
  const put = (name, data) => {
    fs.writeFileSync(path.join(dir, name), data);
    return path.join(dir, name);
  };
  const fbx = fs.readFileSync(path.join(FIXTURES, "body.fbx"));
  put("T_Body.png", PNG_2X3);
  assert.equal(checkModel(put("whole.fbx", fbx)).status, "passed");
  for (const cut of [1, 50, 120, 160, 170, 176]) {
    const res = checkModel(put("cut.fbx", fbx.subarray(0, fbx.length - cut)));
    assert.equal(res.status, "unchecked", `${cut} bytes`);
    assert.match(res.not_checked.at(-1), /last bytes are missing/, `${cut} bytes`);
  }
  const emptied = Buffer.from(fs.readFileSync(SHIP));
  emptied.fill(0, 28 + emptied.readUInt32LE(12));
  const res = checkModel(put("zeros.glb", emptied));
  assert.equal(res.status, "failed");
  assert.ok(rules(res).includes("no-visible-faces"));
});

test("a model with a hole in it is never reported as passed", (t) => {
  const dir = tempDir(t);
  fs.writeFileSync(path.join(dir, "T_Body.png"), PNG_2X3);
  const fbx = fs.readFileSync(path.join(FIXTURES, "body.fbx"));
  const file = path.join(dir, "hole.fbx");
  const passed = [];
  for (let at = 27; at < fbx.length; at += 397) {
    const data = Buffer.from(fbx);
    data.fill(0, at, Math.min(at + 512, data.length));
    fs.writeFileSync(file, data);
    if (checkModel(file).status === "passed") passed.push(at);
  }
  assert.deepEqual(passed, []);
});

test("an animation that contradicts itself is never reported as passed", (t) => {
  const dir = tempDir(t);
  const good = { times: [0, 1], turns: [0, 0, 0, 1, 0, 0, 1, 0], points: [0, 0, 0, 1, 0, 0, 0, 1, 0], highest: [1, 1, 0] };
  const check = (change) => {
    const { times, turns, points, highest } = { ...good, ...change };
    const parts = [points, [0, 0, 1, 0, 0, 1], times, turns].map((numbers) => Buffer.from(Float32Array.from(numbers).buffer));
    const data = Buffer.concat(parts);
    const file = path.join(dir, "turn.gltf");
    const accessor = (bufferView, type, count, more) => ({ bufferView, componentType: 5126, type, count, ...more });
    fs.writeFileSync(file, JSON.stringify({
      asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: "Fan", mesh: 0 }],
      meshes: [{ name: "Fan", primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 } }] }],
      animations: [{ name: "Spin", samplers: [{ input: 2, output: 3 }], channels: [{ sampler: 0, target: { node: 0, path: "rotation" } }] }],
      accessors: [accessor(0, "VEC3", 3, { min: [0, 0, 0], max: highest }), accessor(1, "VEC2", 3), accessor(2, "SCALAR", 2, { min: [0], max: [1] }), accessor(3, "VEC4", 2)],
      bufferViews: parts.map((p, i) => ({ buffer: 0, byteOffset: parts.slice(0, i).reduce((sum, q) => sum + q.length, 0), byteLength: p.length })),
      buffers: [{ byteLength: data.length, uri: `data:application/octet-stream;base64,${data.toString("base64")}` }],
    }));
    return checkModel(file);
  };
  const whole = check({});
  assert.equal(whole.status, "passed", JSON.stringify([whole.findings, whole.not_checked]));
  for (const [fault, change] of Object.entries({
    "turns of length zero": { turns: [0, 0, 0, 0, 0, 0, 0, 0] },
    "key times that were emptied": { times: [0, 0] },
    "key times that run backwards": { times: [1, 0] },
    "points outside the stated size": { highest: [1, 2, 0] },
  })) {
    const res = check(change);
    assert.equal(res.status, "unchecked", fault);
    assert.match(res.not_checked.join(), /damaged/, fault);
  }
});

test("a missing picture, a scaled parent and the checks that need Blender are all named", (t) => {
  const dir = tempDir(t);
  const body = checkModel(path.join(FIXTURES, "body.fbx"));
  assert.equal(body.status, "unchecked");
  assert.match(body.not_checked.join(), /T_Body.*neither in the file nor beside it/);
  fs.copyFileSync(path.join(FIXTURES, "body.fbx"), path.join(dir, "body.fbx"));
  assert.match(checkModel(SHIP).not_checked.join(), /more than four corners, because this format stores only triangles/);
  fs.writeFileSync(path.join(dir, "T_Body.png"), PNG_2X3);
  assert.equal(checkModel(path.join(dir, "body.fbx")).status, "passed");
  for (const file of [path.join(dir, "body.fbx"), SHIP]) {
    assert.match(checkModel(file).not_checked.join(), /modifiers that are turned off.*only Blender can see them/, file);
  }
  const lost = checkModel(changedShip(dir, "lost", (json) => { json.images[0] = { name: "T_Gone", uri: "gone.png" }; }));
  assert.deepEqual(lost.findings.map((f) => [f.rule, f.object]), [["missing-texture", "T_Gone"]]);

  const held = checkModel(changedShip(dir, "held", (json) => {
    json.nodes.push({ name: "Holder", scale: [3, 3, 3], children: json.scenes[0].nodes });
    json.scenes[0].nodes = [json.nodes.length - 1];
  }));
  assert.deepEqual(held.findings.map((f) => [f.rule, f.object]), [["unapplied-scale", "Holder"]]);
});

test("a .blend file without Blender is listed as not checked", (t) => {
  const env = { ...process.env, PATH: tempDir(t), HOME: tempDir(t), LUDIC_BLENDER: "" };
  if (fs.existsSync("/Applications/Blender.app") || process.platform === "win32") return t.skip("Blender is installed in its usual place");
  const run = spawnSync(process.execPath, [CLI, "check-model", path.join(FIXTURES, "ship.blend")], { encoding: "utf8", env });
  assert.equal(run.status, 1);
  const res = JSON.parse(run.stdout);
  assert.equal(res.status, "unchecked");
  assert.match(res.not_checked.join(), /Blender was not found/);
});

test("a missing Blender is explained and nothing is written", async (t) => {
  const dir = tempDir(t);
  const out = path.join(dir, "out");
  const blend = path.join(FIXTURES, "ship.blend");
  await assert.rejects(exportModel(blend, { target: "unity", out, blender: "/no/such/blender" }), /There is no Blender at/);
  await assert.rejects(exportModel(blend, { target: "playdate", out }), /--target must be one of/);
  await assert.rejects(exportModel(blend, { target: "unity", out: path.join(dir, "ship.glb") }), /must end in \.fbx/);
  assert.equal(fs.existsSync(out), false);
});

test("Blender exports every target without changing the source", { skip: !blender && "Blender is not installed" }, async (t) => {
  const dir = tempDir(t);
  const blend = path.join(dir, "ship.blend");
  fs.copyFileSync(path.join(FIXTURES, "ship.blend"), blend);
  fs.writeFileSync(path.join(dir, "T_Ship.png"), PNG_2X3);
  const before = fs.readFileSync(blend);
  const project = path.join(dir, "Game");
  fs.mkdirSync(path.join(project, "ProjectSettings"), { recursive: true });
  fs.writeFileSync(path.join(project, "ProjectSettings", "ProjectVersion.txt"), "");

  for (const target of ["unity", "unreal", "godot", "web"]) {
    const out = target === "unity" ? path.join(project, "Assets", "Models") : path.join(dir, target);
    const res = await exportModel(blend, { target, out, blender });
    assert.equal(res.triangles, 104, target);
    assert.equal(res.status, "passed", target);
    assert.equal(checkModel(res.file, { target }).status, "passed", target);
  }
  assert.ok(fs.existsSync(path.join(project, "Assets", "Ludic", "Editor", "LudicModelImport.cs")));
  assert.deepEqual(fs.readFileSync(blend), before);

  const texture = path.join(project, "Assets", "Models", "ship.fbm", "T_Fin.png");
  fs.writeFileSync(texture, "my own edit");
  const again = await exportModel(blend, { target: "unity", out: path.join(project, "Assets", "Models"), blender });
  assert.deepEqual(again.kept_different_textures, [texture]);
  assert.deepEqual(rules(again), ["old-texture-kept"]);
  assert.equal(fs.readFileSync(texture, "utf8"), "my own edit");

  assert.equal((await checkBlend(blend, { blender })).status, "passed");
  fs.writeFileSync(path.join(dir, "bad.blend"), "junk");
  await assert.rejects(exportModel(path.join(dir, "bad.blend"), { target: "web", out: path.join(dir, "none"), blender }), /could not process bad\.blend/);
  assert.equal(fs.existsSync(path.join(dir, "none")), false);
});

test("faults that Blender files can have are reported, and good files are not", { skip: !blender && "Blender is not installed", timeout: 300_000 }, async (t) => {
  const dir = tempDir(t);
  const made = spawnSync(blender, ["--background", "--factory-startup", "--python-exit-code", "3", "--python", path.join(FIXTURES, "make_cases.py"), "--", dir], { encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  const out = path.join(dir, "out");
  const run = (name, target = "unity") => exportModel(path.join(dir, `${name}.blend`), { target, out, blender });
  const expected = {
    same_names: [], touching_crates: [], valley: [], curves: [], only_instances: [], shape_key_clip: [],
    valley_one_wrong: ["flipped-faces"], missing_texture: ["missing-texture"], six_bones: ["too-many-bones-per-point"],
    scaled_no_uv: ["missing-uvs", "unapplied-scale"], lost_clip: ["animation-lost"],
    smooth_after_rig: ["modifier-after-armature"],
  };
  for (const [name, want] of Object.entries(expected)) assert.deepEqual(rules(await run(name)).sort(), want, name);
  assert.match(checkModel(path.join(out, "valley.fbx")).not_checked.join(), /faces that point the wrong way, because it has open edges/);
  assert.deepEqual(fs.readdirSync(path.join(out, "same_names.fbm")).filter((f) => !f.startsWith(".")).length, 4);
  assert.deepEqual(inspectModel(path.join(out, "same_names.fbx")).textures.map((i) => i.width).sort((a, b) => a - b), [8, 16, 32, 64]);
  assert.deepEqual(inspectModel(path.join(out, "shape_key_clip.fbx")).clips, [{ name: "Talk", seconds: 1 }]);
  assert.deepEqual(rules(await run("centimetres", "web")), ["unit-scale"]);
  assert.equal(checkModel(path.join(dir, "draco.glb")).status, "unchecked");

  // Unreal reads skeletons well only from .fbx, and pictures well only from .glb, so Ludic picks by itself.
  assert.deepEqual([path.extname((await run("centimetres", "unreal")).file), path.extname((await run("smooth_after_rig", "unreal")).file)], [".glb", ".fbx"]);
  assert.ok(Math.abs(inspectModel(path.join(out, "centimetres.glb")).size_m[0] - 0.9) < 0.001);
  const named = (file) => exportModel(path.join(dir, "smooth_after_rig.blend"), { target: "unreal", out: path.join(dir, "named", file), blender });
  await assert.rejects(named("Hero.glb"), /reads skeletons correctly only from \.fbx/);
  assert.equal(path.basename((await named("Hero.FBX")).file), "Hero.FBX");
  await assert.rejects(run("empty"), /no visible mesh/);

  // Two models with a picture of the same name keep their own, and a changed picture arrives.
  await run("ship");
  await run("tank");
  const skin = path.join(out, "ship.fbm", "Skin.png");
  assert.notDeepEqual(fs.readFileSync(skin), fs.readFileSync(path.join(out, "tank.fbm", "Skin.png")));
  assert.deepEqual(fs.readdirSync(out).filter((f) => f.endsWith(".png")), []);
  fs.renameSync(path.join(dir, "tank.blend"), path.join(dir, "ship.blend"));
  const again = await run("ship");
  assert.deepEqual([again.replaced.includes(skin), again.findings], [true, []]);
  assert.deepEqual(fs.readFileSync(skin), fs.readFileSync(path.join(out, "tank.fbm", "Skin.png")));

  // When the model itself cannot be written, its new textures do not arrive either.
  fs.mkdirSync(path.join(dir, "locked", "same_names.fbx"), { recursive: true });
  await assert.rejects(exportModel(path.join(dir, "same_names.blend"), { target: "unity", out: path.join(dir, "locked"), blender }), /same_names\.fbx could not be written, so nothing was exported/);
  const left = namesUnder(path.join(dir, "locked")).filter((f) => /png|tmp|json/.test(f));
  assert.deepEqual(left, []);

  const limits = { maxTriangles: 10, maxSize: 0.5, maxTexture: 4 };
  assert.deepEqual(rules(await checkBlend(path.join(dir, "same_names.blend"), { blender, limits })), ["too-many-triangles", "too-large", "texture-too-large"]);
});

test("the comparison with a real Unity notices every kind of fault", () => {
  const corners = [[0, 0, 0, 0, 0, 1, 0.1, 0.2], [1, 0, 0, 0, 0, 1, 0.3, 0.4], [0, 1, 0, 0, 0, 1, 0.5, 0.6]];
  const spot = { points: corners.map((c) => c.slice(0, 3)), bones: { root: [0, 0, 0.5] } };
  const truth = {
    corners, bones: spot.bones, clips: { Walk: { seconds: 1.5, moments: { 0: spot, 1.5: spot } } },
    parts: [{ name: "Body", parent: "", material: "M_Body", texture: "32", volume: 1 }],
  };
  const at = ([x, y, z]) => ({ x: -x, y: z, z: -y });
  const here = { points: spot.points.map(at), bones: [{ name: "root", position: at([0, 0, 0.5]) }] };
  const good = () => structuredClone({
    scale: { x: 1, y: 1, z: 1 }, rotation: { x: 0, y: 0, z: 0 }, objectsNotAtScaleOne: [], parts: truth.parts, bones: here.bones,
    corners: corners.flatMap(([x, y, z, nx, ny, nz, u, v]) => [-x, z, -y, -nx, nz, -ny, u, v]),
    clips: [{ name: "Rig|Walk", seconds: 1.5, moments: [{ seconds: 0, ...here }, { seconds: 1.5, ...here }] }],
  });
  assert.deepEqual(unityProblems(good(), truth), []);
  const faults = {
    "the animations are": (m) => m.clips.push({ ...m.clips[0], name: "Rig|Extra" }),
    "Walk lasts": (m) => { m.clips[0].seconds = 1; },
    "Walk at 1.50 s": (m) => { m.clips[0].moments[1].bones[0].position.x = 0.1; },
    'has the material "M_Other"': (m) => { m.parts[0].material = "M_Other"; },
    "shading is 90.0 degrees off": (m) => { m.corners.splice(3, 3, 1, 0, 0); },
    "wrong place or UV": (m) => { m.corners[7] = 0.8; },
    "the bones are arm": (m) => { m.bones[0].name = "arm"; },
    "the bone root is at": (m) => { m.bones[0].position.y = 0; },
    "shows the picture of width none": (m) => { m.parts[0].texture = ""; },
  };
  for (const [want, change] of Object.entries(faults)) {
    const model = good();
    change(model);
    const problems = unityProblems(model, truth);
    assert.ok(problems.some((p) => p.includes(want)), `${want}: ${problems.join("; ")}`);
    assert.equal(usualExportProblems(problems).length, 2, "only scale and turn prove that Ludic's settings matter");
  }
  const usual = { ...good(), scale: { x: 99.99999, y: 100, z: 100 }, rotation: { x: 270, y: 337, z: 0 } };
  assert.deepEqual(usualExportProblems(unityProblems(usual, truth)), []);
});

/** How high the top of a model is, now or at a moment of a clip. */
function topOf(file, clip, seconds) {
  const points = inspectModel(file).pose(clip, seconds);
  let top = -Infinity;
  for (let i = 2; i < points.length; i += 3) top = Math.max(top, points[i]);
  return top;
}

test("an export never passes when it differs from what Blender shows", { skip: !blender && "Blender is not installed", timeout: 600_000 }, async (t) => {
  const dir = tempDir(t);
  const made = spawnSync(blender, ["--background", "--factory-startup", "--python-exit-code", "3", "--python", path.join(FIXTURES, "make_cases.py"), "--", dir], { encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  const run = (name, target) => exportModel(path.join(dir, `${name}.blend`), { target, out: path.join(dir, target), blender });
  const named = (res) => res.findings.map((f) => `${f.rule} ${f.object}`).sort();
  const clips = (res) => res.clips.map((c) => `${c.name} ${c.seconds}`).sort();

  await t.test("pictures and patterns that the file cannot hold", async () => {
    assert.deepEqual(named(await run("packed_roughness", "unity")), ["texture-lost Packed"]);
    assert.deepEqual(named(await run("packed_roughness", "web")), []);
    assert.deepEqual(named(await run("tinted", "unity")), ["texture-lost Tinted"]);
    assert.deepEqual(named(await run("tinted", "web")), ["texture-changed Tinted"]);
    assert.deepEqual(named(await run("pattern", "unity")), ["pattern-lost M_Cube"]);
  });

  await t.test("a rig in rest position still moves", async () => {
    for (const target of ["unity", "unreal", "web"]) {
      const { file, status, clips: [{ name }] } = await run("rest_position", target);
      assert.equal(status, "passed");
      assert.ok(Math.abs(topOf(file, name, 0) - topOf(file, name, 1)) > 0.05, target);
    }
  });

  await t.test("scripts that Ludic does not run", async () => {
    for (const target of ["unity", "unreal", "web"]) {
      const res = await run("blocked_script", target);
      assert.deepEqual(named(res), ["script-blocked Rig"], target);
      assert.match(res.findings[0].message, /bpy\.context\.scene\.frame_current \* 0\.05/);
      assert.deepEqual(named(await run("harmless_script", target)), [], target);
    }
    assert.deepEqual(named(await checkBlend(path.join(dir, "blocked_script.blend"), { blender })), ["script-blocked Rig"]);
  });

  await t.test("movement without keyframes of its own", async () => {
    for (const target of ["unity", "unreal", "web"]) assert.deepEqual(named(await run("constraint", target)), ["movement-lost Moon"], target);
  });

  await t.test("each rig keeps its own animations", async () => {
    const own = ["Hero_Idle 2", "Hero_Walk 1", "Orc_Idle 2", "Orc_Walk 1"];
    for (const target of ["unity", "unreal", "web"]) {
      const res = await run("two_rigs", target);
      assert.deepEqual(named(res), [], target);
      assert.deepEqual(clips(res), target === "web" ? own : own.map((c) => `${c.split("_")[0]}|${c}`), target);
    }
  });

  await t.test("poses without keyframes", async () => {
    for (const target of ["unity", "unreal", "web"]) {
      const statue = await run("statue", target);
      assert.deepEqual(named(statue), [], target);
      assert.ok(Math.abs(topOf(statue.file) - 0.647) < 0.001, `${target} ${topOf(statue.file)}`);
      assert.deepEqual(named(await run("hidden_rig", target)), ["hidden-rig Rig_Body"], target);
      const held = await run("held_pose", target);
      assert.deepEqual(named(held), [], target);
      for (const { name } of held.clips) assert.ok(Math.abs(topOf(held.file, name, 0) - 0.705) < 0.001, `${target} ${name} ${topOf(held.file, name, 0)}`);
      assert.equal(held.clips.length, 2);
      const shared = await run("shared_pose", target);
      assert.deepEqual(named(shared), [], target);
      const start = Object.fromEntries(shared.clips.map(({ name }) => [name.split("|").pop(), topOf(shared.file, name, 0).toFixed(2)]));
      assert.deepEqual(start, { Idle: "0.70", Nod: "0.50", Walk: "0.70" }, target);
    }
  });

  await t.test("each clip plays alone, also from NLA tracks", async () => {
    for (const name of ["tracks", "track_and_action"]) {
      const tops = [];
      for (const target of ["web", "unity", "unreal"]) {
        const res = await run(name, target);
        assert.deepEqual(named(res), [], `${name} ${target}`);
        tops.push(Object.fromEntries(res.clips.map((c) => [c.name.split("|").pop(), topOf(res.file, c.name, 0.5).toFixed(3)])));
      }
      assert.deepEqual([tops[1], tops[2]], [tops[0], tops[0]], name);
      assert.notEqual(tops[0].Walk, tops[0].Wave);
    }
  });

  await t.test("animations of hidden, deleted and other objects stay away from what shows", async () => {
    for (const target of ["unity", "web"]) {
      const res = await run("others_clips", target);
      assert.deepEqual([named(res), res.clips.map((c) => c.name.split("|").pop())], [[], ["Walk"]], target);
      assert.deepEqual(res.animations_not_exported.sort(), ["ChestOpen, because it belongs to Chest, which is in the scene Old", "DoorOpen, because it belongs to Door, which is hidden"], target);
      const deleted = await run("deleted_owners", target);
      assert.deepEqual([named(deleted), deleted.clips.length], [["animation-lost ChestOpen", "animation-lost DoorOpen", "animation-lost OrcHit"], 1], target);
      assert.match(deleted.findings.find((f) => f.object === "OrcHit").message, /made for Orc, which is not in this file any more.*Stash/);
      const stashed = await run("stashed", target);
      assert.deepEqual([named(stashed), stashed.clips.length], [[], 2], target);
    }
  });

  await t.test("names with | and renamed rigs are no fault", async () => {
    for (const target of ["unity", "web"]) {
      const res = await run("renamed", target);
      assert.deepEqual([named(res), res.clips.length], [[], 2], target);
    }
  });

  await t.test("modifiers that change only shading are no fault, and movement is still compared", async () => {
    for (const target of ["unity", "unreal", "web"]) {
      assert.deepEqual(named(await run("shading_only", target)), [], target);
      const res = await run("preserve_volume", target);
      assert.deepEqual(named(res), ["movement-lost Rig_Body"], target);
      assert.match(res.findings[0].message, /Preserve Volume/);
    }
  });

  await t.test("an object from another file that is gone is reported", async () => {
    const { findings } = await checkBlend(path.join(dir, "linked.blend"), { blender });
    assert.deepEqual(findings.filter((f) => f.rule === "missing-linked-file").map((f) => /linked_source\.blend/.test(f.message)), [true]);
  });

  await t.test("a full turn of a round part is noticed", async () => {
    for (const target of ["unity", "unreal", "web"]) {
      assert.deepEqual(named(await run("gears", target)), ["movement-lost GearB"], target);
      assert.deepEqual(named(await run("gears_baked", target)), [], target);
    }
  });

  await t.test("movement by modifiers and physics, and keyed visibility", async () => {
    for (const target of ["unity", "unreal"]) assert.deepEqual(named(await run("bellows", target)), ["movement-lost Bellows"], target);
    const web = await run("bellows", "web");
    assert.deepEqual(named(web), ["animation-lost Pump"]);
    assert.match(web.findings[0].message, /changes only the modifier Squash/);
    for (const target of ["unity", "web"]) {
      const moved = await run("physics", target);
      assert.deepEqual(named(moved), ["movement-lost Cape", "movement-lost Falling"], target);
      const fluid = await run("fluid", target);
      assert.deepEqual([fluid.status, named(fluid)], ["unchecked", []], target);
      assert.match(fluid.not_checked.join(), /movement of Tank by its fluid/);
      assert.deepEqual(named(await run("keyed_visibility", target)), ["visibility-lost Flash"], target);
    }
    assert.equal((await checkBlend(path.join(dir, "fluid.blend"), { blender })).status, "unchecked");
  });

  await t.test("hair, drawings, height pictures and copies made by nodes", async () => {
    for (const target of ["unity", "web"]) {
      assert.deepEqual(named(await run("no_faces", target)), ["not-exportable Beard", "not-exportable Drawing", "not-exportable Hair"], target);
      assert.deepEqual(named(await run("height", target)), [target === "unity" ? "texture-lost brick" : "height-as-normal brick"], target);
      await assert.rejects(run("node_copies", target), /copies in Field.*Realize Instances/);
    }
  });

  await t.test("clips last as long as in Blender", async () => {
    for (const target of ["unity", "unreal", "web"]) assert.deepEqual((await run("slow_frames", target)).clips.map((c) => c.seconds), [2], target);
  });

  await t.test("faults on instanced objects, parents and whole scenes", async () => {
    const faults = ["missing-uvs Barrel", "modifier-turned-off Barrel", "ngons Barrel", "unapplied-scale Barrel"];
    assert.deepEqual(named(await checkBlend(path.join(dir, "instance_faults.blend"), { blender })), faults);
    assert.deepEqual(named(await run("instance_faults", "web")), faults);
    assert.deepEqual(named(await checkBlend(path.join(dir, "scaled_parent.blend"), { blender })), ["unapplied-scale Holder"]);
    for (const target of ["unity", "unreal", "web"]) assert.deepEqual(named(await run("scaled_parent", target)), ["unapplied-scale Holder"], target);
    const plain = await run("no_units", "web");
    assert.deepEqual([named(plain), plain.hidden_not_exported], [[], ["Spare"]]);
    await assert.rejects(run("linked_rig", "unreal"), /is linked from rest_position\.blend.*Make Local/);
    assert.match((await run("linked_rig", "unity")).findings[0].message, /linked from another \.blend file/);
  });

  await t.test("no exported file names a folder of this computer", async () => {
    const places = [dir, fs.realpathSync(dir), os.homedir(), os.tmpdir(), "ludic-blender-"];
    const written = places.flatMap((text) => [Buffer.from(text), Buffer.from(text, "utf16le"), Buffer.from(text, "utf16le").swap16()]);
    const holdsPlace = (file) => written.some((text) => fs.readFileSync(file).includes(text));
    for (const name of ["PNG.png", "JPEG.jpg"]) assert.ok(holdsPlace(path.join(dir, "renders", name)), "the test picture itself must name the folder");
    for (const target of ["unity", "unreal", "godot", "web"]) {
      for (const name of ["rendered", "same_names"]) {
        const res = await run(name, target);
        assert.equal(res.status, "passed", `${target} ${JSON.stringify(res.findings)}`);
        for (const picture of inspectModel(res.file).textures) assert.ok(picture.width, `${target} ${picture.name}`);
      }
    }
    for (const target of ["unity", "unreal", "godot", "web"]) {
      const files = namesUnder(path.join(dir, target)).map((f) => path.join(dir, target, f)).filter((f) => fs.statSync(f).isFile());
      assert.deepEqual(files.filter(holdsPlace), [], target);
    }
  });
});
