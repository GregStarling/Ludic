/**
 * Reads the facts Ludic checks from a binary .fbx file. Throws when the file is damaged or is text FBX.
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { DAMAGED, IDENTITY, boundsSize, brokenPicture, determinant, faceDirections, hasNoArea, changes, imageSize, isCutShort, isPossible, keyAt, multiply, mustBePossible, transformPoint } from "./model-geometry.mjs";

const ARRAY_TYPES = { f: Float32Array, d: Float64Array, l: BigInt64Array, i: Int32Array, b: Uint8Array, c: Uint8Array };
const FBX_SECOND = 46186158000n;
/** Every program that writes binary FBX ends the file with these bytes, after at most 160 others that hold nothing. */
const END_MARK = Buffer.from("f85a8c6adef5d97eece90ce3758f290b", "hex");
const ENDING = 160 + END_MARK.length;
/** Settings that move an object in ways this reader does not work out. Blender never writes them. */
const UNSUPPORTED = ["PostRotation", "GeometricTranslation", "GeometricRotation", "GeometricScaling", "RotationPivot", "ScalingPivot"];

function parse(data) {
  if (data.toString("latin1", 0, 18) !== "Kaydara FBX Binary") {
    throw new Error("it is a text FBX, or not an FBX at all; export it again as binary FBX");
  }
  const version = data.readUInt32LE(23);
  const wide = version >= 7500;
  const word = wide ? 8 : 4;
  const emptyRecord = 3 * word + 1;
  const readWord = (at) => (wide ? Number(data.readBigUInt64LE(at)) : data.readUInt32LE(at));
  const take = (at, length) => {
    if (length < 0 || at + length > data.length) throw new Error(DAMAGED);
    return data.subarray(at, at + length);
  };

  function readProperty(at) {
    const type = String.fromCharCode(data[at]);
    const start = at + 1;
    if (type === "Y") return [data.readInt16LE(start), start + 2];
    if (type === "C" || type === "B") return [data[start] !== 0, start + 1];
    if (type === "I") return [data.readInt32LE(start), start + 4];
    if (type === "F") return [data.readFloatLE(start), start + 4];
    if (type === "D") return [data.readDoubleLE(start), start + 8];
    if (type === "L") return [data.readBigInt64LE(start), start + 8];
    const count = data.readUInt32LE(start);
    if (type === "S") return [take(start + 4, count).toString("utf8"), start + 4 + count];
    if (type === "R") return [take(start + 4, count), start + 4 + count];
    const ArrayType = ARRAY_TYPES[type];
    if (!ArrayType) throw new Error("it contains data Ludic does not recognise; it may be damaged, so export or copy it again");
    const packed = take(start + 12, data.readUInt32LE(start + 8));
    const bytes = count * ArrayType.BYTES_PER_ELEMENT;
    const raw = data.readUInt32LE(start + 4) ? zlib.inflateSync(packed, { maxOutputLength: Math.max(bytes, 1) }) : packed;
    if (raw.length !== bytes) throw new Error(DAMAGED);
    return [new ArrayType(Uint8Array.from(raw.subarray(0, bytes)).buffer), start + 12 + packed.length];
  }

  /** Returns null for an empty record, which stands after the last node of a list. */
  function readNode(at, depth, limit) {
    const end = readWord(at);
    if (!end) {
      if (take(at, emptyRecord).some((byte) => byte)) throw new Error(DAMAGED);
      return null;
    }
    if (end > limit || end <= at || depth > 64) throw new Error(DAMAGED);
    const propertyCount = readWord(at + word);
    const nameLength = data[at + 3 * word];
    let next = at + 3 * word + 1;
    const name = take(next, nameLength).toString("utf8");
    next += nameLength;
    const childrenAt = next + readWord(at + 2 * word);
    const values = [];
    for (let i = 0; i < propertyCount; i++) {
      const [value, after] = readProperty(next);
      values.push(value);
      next = after;
    }
    if (next !== childrenAt) throw new Error(DAMAGED);
    const children = [];
    while (next < end) {
      const child = readNode(next, depth + 1, end);
      if (child) children.push(child);
      next = child ? child.end : next + emptyRecord;
      // An emptied part looks like the end of the list, but it comes before the place where the list really ends.
      if (!child && next !== end) throw new Error(DAMAGED);
    }
    return { name, values, children, end };
  }

  const top = [];
  let at = 27;
  while (at + emptyRecord <= data.length) {
    const node = readNode(at, 0, data.length);
    if (!node) break;
    top.push(node);
    at = node.end;
  }
  if (data.length - at > emptyRecord + ENDING) throw new Error(DAMAGED);
  return { top, isComplete: data.subarray(at).includes(END_MARK) };
}

const child = (node, name) => node?.children.find((c) => c.name === name);
const nameOf = (object) => object.values[1].split("\0\x01")[0];

function settings(node) {
  const out = {};
  for (const p of child(node, "Properties70")?.children || []) out[p.values[0]] = p.values.slice(4);
  return out;
}

function rotation(degrees) {
  if (!degrees) return IDENTITY;
  const [a, b, c] = degrees.map((d) => (d * Math.PI) / 180);
  const x = [1, 0, 0, 0, 0, Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1];
  const y = [Math.cos(b), 0, -Math.sin(b), 0, 0, 1, 0, 0, Math.sin(b), 0, Math.cos(b), 0, 0, 0, 0, 1];
  const z = [Math.cos(c), Math.sin(c), 0, 0, -Math.sin(c), Math.cos(c), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  return multiply(z, multiply(y, x));
}

/** Splits FBX polygons into triangles. The last corner of each polygon is stored as a negative number. */
function triangulate(corners) {
  const triangles = [];
  let ngons = 0;
  let polygon = [];
  for (const corner of corners) {
    polygon.push(corner < 0 ? ~corner : corner);
    if (corner >= 0) continue;
    if (polygon.length > 4) ngons += 1;
    for (let i = 1; i < polygon.length - 1; i++) triangles.push(polygon[0], polygon[i], polygon[i + 1]);
    polygon = [];
  }
  return { triangles, ngons };
}

const isFile = (file) => fs.existsSync(file) && fs.statSync(file).isFile();

/** A texture kept as its own file, where the model says or right beside it. Only files in the model's own folder are read. */
function readBeside(modelFile, relative) {
  const folder = path.dirname(path.resolve(modelFile));
  const named = String(relative || "").replaceAll("\\", "/");
  const places = [path.resolve(folder, named), path.join(folder, path.basename(named))];
  const inside = places.find((p) => p.startsWith(folder + path.sep) && isFile(p));
  if (inside) return { data: fs.readFileSync(inside) };
  return isFile(places[0]) ? { isOutside: true } : { isMissing: true };
}

/** What the file says about itself but does not hold. A damaged file seldom still agrees with itself. */
function contradictions({ definitions, objects, byId, connections }) {
  const found = [];
  const add = (what) => found.push(`${what}; the file may be damaged, so export or copy it again`);
  const missing = (definitions?.children || []).filter((type) => type.name === "ObjectType" && type.values[0] !== "GlobalSettings").flatMap((type) => {
    const [stated, held] = [child(type, "Count")?.values[0], objects.filter((o) => o.name === type.values[0]).length];
    return stated > held ? [`${stated - held} of ${stated} ${type.values[0]}`] : [];
  });
  if (missing.length) add(`parts that are missing, because the file says it has them: ${missing.join(", ")}`);
  if (connections.some(({ values: [, from, to] }) => !byId.has(from) || (to && !byId.has(to)))) add("parts that are missing, because others in the file are connected to them");
  const isBroken = (curve) => {
    const [times, values] = [child(curve, "KeyTime")?.values[0], child(curve, "KeyValueFloat")?.values[0]];
    return !times?.length || times.length !== values?.length || times.some((t, i) => i && t <= times[i - 1]) || !values.every(isPossible);
  };
  if (objects.some((o) => o.name === "AnimationCurve" && isBroken(o))) add("the animations, because some of their keys have no value, an impossible one or the wrong order");
  return found;
}

/**
 * Returns a function that says where every point of the model is at a moment of a clip, or at rest without one:
 * x, y, z, x, y, z... in metres and in Blender's directions. It reads only what Blender's exporter writes.
 */
function poseReader({ stacks, objects, childrenOf, parentOf, shapes, connections, global, toMetres }) {
  const byId = new Map(objects.map((o) => [o.values[0], o]));
  const links = connections.map((c) => c.values).filter(([kind]) => kind === "OP");
  const into = new Map();
  for (const [, from, to, what] of links) into.set(to, [...(into.get(to) || []), { source: byId.get(from), what }]);
  const curvesOf = (node) => (into.get(node.values[0]) || []).filter((l) => l.source?.name === "AnimationCurve");
  const targetsOf = new Map();
  for (const [, from, to, what] of links) targetsOf.set(from, [...(targetsOf.get(from) || []), { target: byId.get(to), what }]);

  /** What one clip changes: a list of [object, setting, part, times, values]. */
  const tracks = new Map(stacks.map((stack) => [nameOf(stack), childrenOf(stack, "AnimationLayer")
    .flatMap((layer) => childrenOf(layer, "AnimationCurveNode"))
    .flatMap((node) => (targetsOf.get(node.values[0]) || []).filter((t) => t.target).flatMap(({ target, what }) =>
      curvesOf(node).map(({ source, what: part }) => ({
        target, what, part: Math.max(0, ["d|X", "d|Y", "d|Z"].indexOf(part)),
        times: Array.from(child(source, "KeyTime").values[0], Number), values: child(source, "KeyValueFloat").values[0],
      }))))]));
  const still = new Map(objects.filter((o) => o.name === "Model").map((o) => [o, settings(o)]));
  const axis = (name) => { const row = [0, 0, 0]; row[global[`${name}Axis`]?.[0] ?? 0] = global[`${name}AxisSign`]?.[0] ?? 1; return row; };
  const [right, front, up] = [axis("Coord"), axis("Front"), axis("Up")];

  return (clip, seconds = 0) => {
    const changed = new Map();
    for (const { target, what, part, times, values } of (clip && tracks.get(clip)) || []) {
      const [key, share] = keyAt(times, seconds * Number(FBX_SECOND));
      const value = share ? values[key] + (values[key + 1] - values[key]) * share : values[key];
      if (!changed.has(target)) changed.set(target, {});
      const own = (changed.get(target)[what] ||= what === "DeformPercent" ? [0] : [...(still.get(target)?.[what] || (what === "Lcl Scaling" ? [1, 1, 1] : [0, 0, 0]))]);
      own[part] = value;
    }
    const placed = new Map();
    function world(model) {
      if (placed.has(model)) return placed.get(model);
      const s = { ...still.get(model), ...changed.get(model) };
      const [sx, sy, sz] = s["Lcl Scaling"] || [1, 1, 1];
      const turn = multiply(rotation(s.PreRotation), rotation(s["Lcl Rotation"]));
      let matrix = multiply(turn, [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, 0, 0, 0, 1]);
      (s["Lcl Translation"] || [0, 0, 0]).forEach((v, i) => { matrix[12 + i] = v; });
      const parent = parentOf(model);
      if (parent) matrix = multiply(world(parent), matrix);
      placed.set(model, matrix);
      return matrix;
    }
    const all = [];
    for (const { model, raw, bones, blends } of shapes) {
      const points = Float64Array.from(raw);
      for (const channel of blends) {
        const share = (changed.get(channel)?.DeformPercent?.[0] ?? child(channel, "DeformPercent")?.values[0] ?? 0) / 100;
        for (const shape of share ? childrenOf(channel, "Geometry") : []) {
          const moves = child(shape, "Vertices")?.values[0] || [];
          (child(shape, "Indexes")?.values[0] || []).forEach((point, i) => { for (let k = 0; k < 3; k++) points[point * 3 + k] += moves[i * 3 + k] * share; });
        }
      }
      const moved = new Float64Array(points.length);
      const total = new Float64Array(points.length / 3);
      for (const bone of bones) {
        const [joint] = childrenOf(bone, "Model");
        const weights = child(bone, "Weights")?.values[0];
        if (!joint || !weights) continue;
        const m = multiply(world(joint), Array.from(child(bone, "Transform").values[0]));
        child(bone, "Indexes").values[0].forEach((point, i) => {
          const at = point * 3;
          for (let k = 0; k < 3; k++) moved[at + k] += (m[k] * points[at] + m[4 + k] * points[at + 1] + m[8 + k] * points[at + 2] + m[12 + k]) * weights[i];
          total[point] += weights[i];
        });
      }
      const m = world(model);
      for (let at = 0; at < points.length; at += 3) {
        const weight = total[at / 3];
        const p = weight > 1e-4 ? [moved[at] / weight, moved[at + 1] / weight, moved[at + 2] / weight] : transformPoint(m, [points[at], points[at + 1], points[at + 2]]);
        const along = (row) => (row[0] * p[0] + row[1] * p[1] + row[2] * p[2]) * toMetres;
        all.push(along(right), -along(front), along(up));
      }
    }
    return all;
  };
}

export function readFbx(file) {
  const { top, isComplete } = parse(fs.readFileSync(file));
  const section = (name) => top.find((n) => n.name === name);
  const objects = section("Objects")?.children;
  if (!objects || !section("Connections")) throw new Error(DAMAGED);

  const global = settings(section("GlobalSettings"));
  const unit = global.UnitScaleFactor?.[0] ?? 1;
  const toMetres = unit / 100;
  const fromBlender = /Blender/.test(child(section("FBXHeaderExtension"), "Creator")?.values[0] || "");
  const byId = new Map(objects.map((o) => [o.values[0], o]));
  const parents = new Map();
  const children = new Map();
  for (const { values: [, from, to] } of section("Connections").children) {
    parents.set(from, [...(parents.get(from) || []), to]);
    if (!children.has(to)) children.set(to, []);
    children.get(to).push(from);
  }
  const childrenOf = (object, kind) =>
    (children.get(object.values[0]) || []).map((id) => byId.get(id)).filter((o) => o?.name === kind);

  const unchecked = [
    ...contradictions({ definitions: section("Definitions"), objects, byId, connections: section("Connections").children }),
    ...(isComplete ? [] : ["whether the file is whole, because its last bytes are missing; it may be cut short, so export or copy it again"]),
  ];
  const placed = new Map();
  function world(object, seen = new Set()) {
    if (placed.has(object)) return placed.get(object);
    if (seen.has(object)) throw new Error("its objects contain each other");
    seen.add(object);
    const s = settings(object);
    if (UNSUPPORTED.some((key) => s[key]?.some((v) => v !== (key === "GeometricScaling" ? 1 : 0)))) {
      unchecked.push(`size of ${nameOf(object)}, because it uses FBX settings Ludic does not read`);
    }
    const [sx, sy, sz] = s["Lcl Scaling"] || [1, 1, 1];
    const move = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...(s["Lcl Translation"] || [0, 0, 0]), 1];
    const turn = multiply(rotation(s.PreRotation), rotation(s["Lcl Rotation"]));
    let matrix = multiply(move, multiply(turn, [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, 0, 0, 0, 1]));
    const parent = (parents.get(object.values[0]) || []).map((id) => byId.get(id)).find((o) => o?.name === "Model");
    if (parent) matrix = multiply(world(parent, seen), matrix);
    placed.set(object, matrix);
    return matrix;
  }

  const isModel = (id) => byId.get(id)?.name === "Model";
  const parentOf = (model) => byId.get((parents.get(model.values[0]) || []).find(isModel));
  const ownScale = (model) => settings(model)["Lcl Scaling"] || [1, 1, 1];
  /** Blender's usual export turns metres into centimetres with a scale of 100 on each top object. */
  function scaleSeen(model) {
    const own = ownScale(model);
    const usesBlenderUnits = fromBlender && unit === 1 && !parentOf(model) && !own.every((v) => Math.abs(Math.abs(v) - 1) < 1e-3);
    return usesBlenderUnits ? own.map((v) => v / 100) : own;
  }

  const changingNodes = new Set(objects.filter((o) => o.name === "AnimationCurve" && changes(child(o, "KeyValueFloat")?.values[0] || [])).flatMap((curve) => parents.get(curve.values[0]) || []));
  const resized = new Set(section("Connections").children.filter(({ values: [, from, , what] }) => what === "Lcl Scaling" && changingNodes.has(from)).map(({ values: [, , to] }) => to));

  const allPoints = [];
  const holders = new Map();
  const shapes = [];
  const meshes = [];
  for (const model of objects.filter((o) => o.name === "Model" && o.values[2] === "Mesh")) {
    const [geometry] = childrenOf(model, "Geometry");
    if (!geometry) continue;
    const matrix = world(model);
    const raw = child(geometry, "Vertices")?.values[0] || [];
    const unplaced = [];
    for (let i = 0; i < raw.length; i += 3) unplaced.push([raw[i], raw[i + 1], raw[i + 2]]);
    const points = unplaced.map((p) => transformPoint(matrix, p).map((v) => v * toMetres));
    const { triangles, ngons } = triangulate(child(geometry, "PolygonVertexIndex")?.values[0] || []);
    if (triangles.some((corner) => corner >= points.length)) throw new Error("its faces use points that do not exist");
    mustBePossible(points);
    for (const p of points) allPoints.push(p);
    const mirrored = determinant(matrix) < 0;
    const directions = faceDirections(points, triangles, mirrored);
    for (let up = parentOf(model); up; up = parentOf(up)) {
      if (up.values[2] !== "Mesh" && up.values[2] !== "LimbNode" && !holders.has(up)) holders.set(up, { name: nameOf(up), scale: scaleSeen(up), isResized: resized.has(up.values[0]), holds: nameOf(model) });
    }
    const bones = childrenOf(geometry, "Deformer").flatMap((skin) => childrenOf(skin, "Deformer")).filter((d) => d.values[2] === "Cluster");
    const followed = new Map();
    for (const bone of bones) {
      const weights = child(bone, "Weights")?.values[0] || [];
      (child(bone, "Indexes")?.values[0] || []).forEach((point, i) => weights[i] > 0 && followed.set(point, (followed.get(point) || 0) + 1));
    }
    shapes.push({ model, raw, bones, blends: childrenOf(geometry, "Deformer").flatMap((d) => childrenOf(d, "Deformer")).filter((d) => d.values[2] === "BlendShapeChannel") });
    meshes.push({
      // An object inside a collection instance is called "Instance|Object|Dupli|3" in the file.
      name: nameOf(model).replace(/^.*\|(.+)\|Dupli\|\d*$/, "$1"),
      triangles: triangles.length / 3,
      missingUvs: !child(geometry, "LayerElementUV"),
      ngons,
      scale: scaleSeen(model),
      rawScale: ownScale(model),
      isResized: resized.has(model.values[0]),
      noArea: hasNoArea(unplaced, triangles),
      mirrored,
      mixedFaces: directions.mixed,
      closed: directions.closed,
      insideOut: directions.insideOut,
      bones: bones.length,
      extraInfluences: [...followed.values()].some((n) => n > 4),
    });
  }

  // A picture that several materials use is stored once, so the others find it by its file name.
  const videos = objects.filter((o) => o.name === "Video");
  const fileNameOf = (video) => String((child(video, "Filename") || child(video, "FileName"))?.values[0]);
  const stored = new Map(videos.map((v) => [fileNameOf(v), child(v, "Content")?.values[0]]).filter(([, content]) => content?.length));
  const textures = videos.map((video) => {
    const content = stored.get(fileNameOf(video));
    const { data, ...fault } = content ? { data: Buffer.from(content) } : readBeside(file, child(video, "RelativeFilename")?.values[0]);
    if (data && isCutShort(data)) unchecked.push(brokenPicture(nameOf(video)));
    return { name: nameOf(video), ...fault, ...(data ? imageSize(data) : null) };
  });

  const stacks = objects.filter((o) => o.name === "AnimationStack");
  const pose = poseReader({ stacks, objects, childrenOf, parentOf, shapes, connections: section("Connections").children, global, toMetres });
  return {
    format: "FBX",
    objects: meshes,
    holders: [...holders.values()],
    size_m: boundsSize(allPoints),
    materials: objects.filter((o) => o.name === "Material").map(nameOf),
    textures,
    pictures: objects.filter((o) => o.name === "Material").flatMap((m) =>
      childrenOf(m, "Texture").flatMap((t) => childrenOf(t, "Video")).map((v) => ({ material: nameOf(m), texture: nameOf(v) }))),
    bones: meshes.reduce((sum, m) => sum + m.bones, 0),
    pose,
    parts: meshes.map(({ name }, i) => ({ name, count: shapes[i].raw.length / 3 })),
    clips: stacks.map((clip) => {
      const s = settings(clip);
      const length = (s.LocalStop?.[0] ?? 0n) - (s.LocalStart?.[0] ?? 0n);
      return { name: nameOf(clip), seconds: Number((Number(length) / Number(FBX_SECOND)).toFixed(4)) };
    }),
    unchecked,
  };
}
