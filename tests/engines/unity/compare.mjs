/**
 * Compares what an engine made of a model with what Blender shows. Used by unity.mjs and unreal.mjs,
 * and tested in models.test.mjs, because a comparison that misses faults would prove nothing.
 *
 * A corner is [x, y, z, normal x, y, z, u, v]. make_models.py writes Blender's, in metres.
 */

export const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The largest distance from any point in one set to the nearest point in the other, both ways. */
export function distance(a, b) {
  const oneWay = (from, to) => Math.max(...from.map((p) => Math.min(...to.map((q) => gap(p, q)))));
  return a.length && b.length ? Math.max(oneWay(a, b), oneWay(b, a)) : Infinity;
}

/** Finds each corner of one set in the other: same place, same UV, and the nearest normal. */
export function surfaceProblems(found, want, { place, degrees }) {
  let missing = 0, worst = 0;
  for (const c of found) {
    let best = Infinity;
    for (const w of want) {
      if (gap(c, w) > place || Math.hypot(c[6] - w[6], c[7] - w[7]) > 0.002) continue;
      const length = Math.hypot(c[3], c[4], c[5]) || 1;
      best = Math.min(best, (Math.acos(Math.min(1, Math.max(-1, (c[3] * w[3] + c[4] * w[4] + c[5] * w[5]) / length))) * 180) / Math.PI);
    }
    if (best === Infinity) missing++;
    else worst = Math.max(worst, best);
  }
  return [missing && `${missing} corners have the wrong place or UV`, worst > degrees && `shading is ${worst.toFixed(1)} degrees off`].filter(Boolean);
}

/** Unity simplifies animation curves a little, so moving points may differ by a few millimetres. */
const UNITY_METRES = { rest: 0.0005, animated: 0.005 };
/** Blender's front (-Y) becomes Unity's front (+Z), and up stays up. */
export const toUnity = ([x, y, z]) => [-x, z, -y];
const xyz = (v) => [v.x, v.y, v.z];
const inWords = (v) => xyz(v).map((n) => Number(n.toFixed(3))).join(", ");
const isNear = (v, want) => xyz(v).every((n) => Math.abs(n - want) < 0.001);
const same = (a, b) => a.length === b.length && [...a].sort().every((name, i) => name === [...b].sort()[i]);

/** Everything in which a model in Unity differs from Blender. `model` comes from LudicEngineTest.cs. */
export function unityProblems(model, truth) {
  if (!model) return ["it was not imported"];
  const problems = [];
  if (!isNear(model.scale, 1)) problems.push(`the model has scale ${inWords(model.scale)}, not 1`);
  if (!isNear(model.rotation, 0)) problems.push(`the model is rotated ${inWords(model.rotation)}`);
  if (model.objectsNotAtScaleOne.length) problems.push(`not at scale 1: ${model.objectsNotAtScaleOne.join(", ")}`);

  const corners = Array.from({ length: model.corners.length / 8 }, (_, i) => model.corners.slice(i * 8, i * 8 + 8));
  const want = truth.corners.map((c) => [...toUnity(c), ...toUnity(c.slice(3)), c[6], c[7]]);
  if (corners.length !== want.length) problems.push(`${corners.length / 3} triangles, not ${want.length / 3}`);
  const off = distance(want, corners);
  if (off > UNITY_METRES.rest) problems.push(`rest: a point is ${off.toFixed(4)} m from where Blender has it`);
  else problems.push(...surfaceProblems(corners, want, { place: UNITY_METRES.rest, degrees: 1 }));

  if (!same(model.parts.map((p) => p.name), truth.parts.map((p) => p.name))) problems.push(`the objects are ${model.parts.map((p) => p.name).join(", ")}`);
  for (const part of truth.parts) {
    const found = model.parts.find((p) => p.name === part.name);
    if (!found) continue;
    if (found.parent !== part.parent) problems.push(`${part.name} is inside "${found.parent}", not "${part.parent}"`);
    // Unity gives an object without a material one of its own.
    if (part.material && found.material !== part.material) problems.push(`${part.name} has the material "${found.material}", not "${part.material}"`);
    if (found.texture !== part.texture) problems.push(`${part.name} shows the picture of width ${found.texture || "none"}, not ${part.texture || "none"}`);
    if (Math.abs(found.volume - part.volume) > Math.abs(part.volume) * 0.01) problems.push(`${part.name} has volume ${found.volume}, not ${part.volume}; its faces may be turned`);
  }

  const bones = Object.fromEntries(model.bones.map((b) => [b.name, xyz(b.position)]));
  if (!same(Object.keys(bones), Object.keys(truth.bones))) problems.push(`the bones are ${Object.keys(bones).join(", ") || "lost"}`);
  for (const [name, at] of Object.entries(truth.bones)) {
    if (bones[name] && gap(bones[name], toUnity(at)) > UNITY_METRES.rest) problems.push(`the bone ${name} is at ${bones[name]}`);
  }
  // FBX puts the rig's name before the clip's.
  const clipNames = model.clips.map((c) => c.name.split("|").pop());
  if (!same(clipNames, Object.keys(truth.clips))) problems.push(`the animations are ${clipNames.join(", ") || "lost"}`);
  for (const [name, clip] of Object.entries(truth.clips)) {
    const found = model.clips.find((c) => c.name.split("|").pop() === name);
    if (!found) continue;
    if (Math.abs(found.seconds - clip.seconds) > 0.001) problems.push(`${name} lasts ${found.seconds} s, not ${clip.seconds} s`);
    for (const [moment, pose] of Object.entries(clip.moments)) {
      const now = found.moments.find((m) => Math.abs(m.seconds - moment) < 0.001);
      const far = now ? Math.max(distance(pose.points.map(toUnity), now.points.map(xyz)), ...now.bones.map((b) => (pose.bones[b.name] ? gap(xyz(b.position), toUnity(pose.bones[b.name])) : Infinity))) : Infinity;
      if (far > UNITY_METRES.animated) problems.push(`${name} at ${Number(moment).toFixed(2)} s: a point is ${far.toFixed(4)} m off`);
    }
  }
  return problems;
}

/** What Blender's usual export must fail for. Any other fault would not prove that Ludic's settings matter. */
export const usualExportProblems = (problems) => [
  !problems.some((p) => p.startsWith("the model has scale 100, 100, 100")) && "its scale of 100 was not noticed",
  !problems.some((p) => p.startsWith("the model is rotated 270, ")) && "its turn onto its side was not noticed",
].filter(Boolean);
