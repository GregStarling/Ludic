/**
 * Reads the facts Ludic checks from a .glb or .gltf file. Throws when the file is damaged.
 */

import fs from "node:fs";
import path from "node:path";
import { DAMAGED, IDENTITY, boundsSize, brokenPicture, determinant, faceDirections, hasNoArea, changes, imageSize, isCutShort, isPossible, keyAt, multiply, mustBePossible, scaleOf, transformPoint } from "./model-geometry.mjs";

const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const NUMBER_TYPES = {
  5120: { bytes: 1, read: "readInt8", max: 127 },
  5121: { bytes: 1, read: "readUInt8", max: 255 },
  5122: { bytes: 2, read: "readInt16LE", max: 32767 },
  5123: { bytes: 2, read: "readUInt16LE", max: 65535 },
  5125: { bytes: 4, read: "readUInt32LE" },
  5126: { bytes: 4, read: "readFloatLE" },
};
const MAY_BE_DAMAGED = "; the file may be damaged, so export or copy it again";
const COMPRESSION = ["KHR_draco_mesh_compression", "EXT_meshopt_compression", "KHR_meshopt_compression"];

function nodeMatrix({ matrix, translation: t = [0, 0, 0], rotation: [x, y, z, w] = [0, 0, 0, 1], scale: s = [1, 1, 1] }) {
  if (matrix) return matrix;
  return [
    (1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
    2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
    2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
    ...t, 1,
  ];
}

/** The value of an animation channel at a moment. Turns take the short way round. */
function sampleAt({ times, values, kind }, t, isTurn) {
  const [key, share] = keyAt(times, t);
  const at = (i) => values[kind === "CUBICSPLINE" ? i * 3 + 1 : i];
  if (!share || kind === "STEP") return at(key);
  const [a, b] = [at(key), at(key + 1)];
  if (kind === "CUBICSPLINE") {
    const [leave, enter, gap] = [values[key * 3 + 2], values[key * 3 + 3], times[key + 1] - times[key]];
    const [s, s2, s3] = [share, share ** 2, share ** 3];
    return a.map((v, i) => (2 * s3 - 3 * s2 + 1) * v + gap * (s3 - 2 * s2 + s) * leave[i] + (3 * s2 - 2 * s3) * b[i] + gap * (s3 - s2) * enter[i]);
  }
  const side = isTurn && a.reduce((sum, v, i) => sum + v * b[i], 0) < 0 ? -1 : 1;
  const mixed = a.map((v, i) => v + (b[i] * side - v) * share);
  const length = isTurn ? Math.hypot(...mixed) : 1;
  return mixed.map((v) => v / length);
}

/** Bytes that are no text come from damage, and can swallow a whole animation when they are passed over. */
const textOf = (data) => new TextDecoder("utf-8", { fatal: true }).decode(data);

function splitFile(file) {
  const data = fs.readFileSync(file);
  if (data.length < 4 || data.readUInt32LE(0) !== 0x46546c67) return { json: JSON.parse(textOf(data)), binary: null };
  let json;
  let binary = null;
  if (data.readUInt32LE(8) !== data.length) throw new Error(DAMAGED);
  for (let at = 12; at < data.length; ) {
    const length = data.readUInt32LE(at);
    const kind = data.readUInt32LE(at + 4);
    if (at + 8 + length > data.length) throw new Error(DAMAGED);
    const chunk = data.subarray(at + 8, at + 8 + length);
    if (kind === 0x4e4f534a) json = JSON.parse(textOf(chunk));
    else if (kind === 0x004e4942) binary = chunk;
    at += 8 + length;
  }
  return { json, binary };
}

/** The file says between which numbers its points and key times lie. A damaged file seldom still agrees with that. */
function matchesOwnLimits(points, { min, max, normalized }) {
  if (!min || !max || normalized) return true;
  const slack = 1e-3 * Math.max(1e-3, ...max.map((v, i) => v - min[i]));
  return max.every((_, i) => {
    let [low, high] = [Infinity, -Infinity];
    for (const p of points) {
      if (p[i] < low) low = p[i];
      if (p[i] > high) high = p[i];
    }
    return Math.abs(low - min[i]) <= slack && Math.abs(high - max[i]) <= slack;
  });
}

export function readGlb(file) {
  const { json, binary } = splitFile(file);
  if (!json?.asset) throw new Error("it is not a glTF file");
  const list = (key) => json[key] || [];
  const unchecked = [];

  const buffers = new Map();
  function readUri(uri) {
    if (uri.startsWith("data:")) return Buffer.from(uri.slice(uri.indexOf(",") + 1), "base64");
    const folder = path.dirname(path.resolve(file));
    const target = path.resolve(folder, decodeURIComponent(uri));
    if (!target.startsWith(folder + path.sep)) throw new Error(`it uses a file outside its own folder: ${uri}`);
    return fs.readFileSync(target);
  }
  /** Returns null when the file is not there. */
  function readBeside(uri) {
    try {
      return readUri(uri);
    } catch (error) {
      if (error.code === "ENOENT") return null;
      throw error;
    }
  }
  function buffer(index) {
    if (!buffers.has(index)) {
      const { uri } = json.buffers[index];
      const bytes = uri ? readBeside(uri) : binary;
      if (!bytes) throw new Error(uri ? `its file ${uri} is missing` : DAMAGED);
      buffers.set(index, bytes);
    }
    return buffers.get(index);
  }
  function viewBytes(index) {
    const view = json.bufferViews[index];
    const start = view.byteOffset || 0;
    const bytes = buffer(view.buffer);
    if (start + view.byteLength > bytes.length) throw new Error(DAMAGED);
    return bytes.subarray(start, start + view.byteLength);
  }

  /** Returns one array of numbers per element. */
  function read(index) {
    const { sparse, ...accessor } = json.accessors[index];
    const out = readPlain(accessor);
    if (!sparse) return out;
    // Only the elements that differ from the rest are stored, as for most shape keys.
    const places = readPlain({ ...sparse.indices, count: sparse.count, type: "SCALAR" });
    readPlain({ ...accessor, ...sparse.values, byteOffset: sparse.values.byteOffset || 0, count: sparse.count }).forEach((value, i) => { out[places[i][0]] = value; });
    return out;
  }
  function readPlain({ count, type, componentType, bufferView, byteOffset = 0, normalized }) {
    const size = COMPONENTS[type];
    const number = NUMBER_TYPES[componentType];
    if (bufferView === undefined) {
      if (count > 5_000_000) throw new Error("it claims more points than Ludic can read");
      return Array.from({ length: count }, () => new Array(size).fill(0));
    }
    const bytes = viewBytes(bufferView);
    const stride = json.bufferViews[bufferView].byteStride || number.bytes * size;
    if (byteOffset + (count - 1) * stride + number.bytes * size > bytes.length) throw new Error(DAMAGED);
    const out = new Array(count);
    for (let i = 0; i < count; i++) {
      const item = new Array(size);
      for (let c = 0; c < size; c++) {
        const value = bytes[number.read](byteOffset + i * stride + c * number.bytes);
        item[c] = normalized && number.max ? value / number.max : value;
      }
      out[i] = item;
    }
    return out;
  }

  const world = [];
  function place(index, parent) {
    if (world[index]) throw new Error("its objects contain each other");
    const node = json.nodes[index];
    world[index] = multiply(parent, nodeMatrix(node));
    for (const child of node.children || []) place(child, world[index]);
  }
  for (const index of list("scenes")[json.scene || 0]?.nodes || []) place(index, IDENTITY);

  const parentOf = new Map(list("nodes").flatMap((node, i) => (node.children || []).map((c) => [c, i])));
  const joint = new Set(list("skins").flatMap((s) => s.joints));
  const resized = new Set(list("animations").flatMap(({ channels, samplers }) => channels
    .filter((c) => c.target.path === "scale" && [0, 1, 2].some((axis) => changes(read(samplers[c.sampler].output).map((v) => v[axis]))))
    .map((c) => c.target.node)));
  const scaleSeen = (node) => node.scale || (node.matrix ? scaleOf(node.matrix) : [1, 1, 1]);
  const holders = new Map();
  /** Objects that hold others pass their scale on. */
  function noteHolders(index, name) {
    for (let up = parentOf.get(index); up !== undefined; up = parentOf.get(up)) {
      const node = json.nodes[up];
      if (node.mesh === undefined && !joint.has(up) && !holders.has(up)) holders.set(up, { name: node.name || `object ${up}`, scale: scaleSeen(node), isResized: resized.has(up), holds: name });
    }
  }

  const allPoints = [];
  const objects = [];
  const shapes = [];
  const usedSkins = new Set();
  list("nodes").forEach((node, nodeIndex) => {
    if (node.mesh === undefined || !world[nodeIndex]) return;
    const skin = node.skin === undefined ? null : json.skins[node.skin];
    if (skin) usedSkins.add(node.skin);
    const inverse = skin?.inverseBindMatrices === undefined ? null : read(skin.inverseBindMatrices);
    if (inverse?.some((m) => m[3] || m[7] || m[11] || Math.abs(m[15] - 1) > 1e-3)) unchecked.push(`${node.name || `object ${nodeIndex}`}, because the rest position of its bones is not possible${MAY_BE_DAMAGED}`);
    const joints = skin?.joints.map((j, i) => multiply(world[j], inverse ? inverse[i] : IDENTITY));

    const object = { name: node.name || `object ${nodeIndex}`, triangles: 0, missingUvs: false, ngons: null };
    // A skinned mesh follows its bones only; the objects above it count for nothing.
    noteHolders(skin ? skin.joints[0] : nodeIndex, object.name);
    const points = [];
    const unplaced = [];
    const faces = [];
    let extraInfluences = false;
    for (const part of json.meshes[node.mesh].primitives) {
      const { attributes, mode = 4 } = part;
      const positions = json.accessors[attributes.POSITION];
      const corners = part.indices === undefined ? positions.count : json.accessors[part.indices].count;
      object.triangles += mode === 4 ? corners / 3 : mode > 4 ? corners - 2 : 0;
      object.missingUvs ||= attributes.TEXCOORD_0 === undefined;
      extraInfluences ||= attributes.JOINTS_1 !== undefined;
      const isCompressed = COMPRESSION.some(
        (name) => part.extensions?.[name] || json.bufferViews[positions.bufferView]?.extensions?.[name]
      );
      if (isCompressed || mode < 4) {
        unchecked.push(`size and face direction of ${object.name}, because its mesh is ${isCompressed ? "compressed" : "not made of faces"}`);
        continue;
      }
      const stored = read(attributes.POSITION);
      if (!matchesOwnLimits(stored, positions)) unchecked.push(`${object.name}, because its points are not where the file itself says they are${MAY_BE_DAMAGED}`);
      const first = points.length;
      const jointIds = joints && attributes.JOINTS_0 !== undefined ? read(attributes.JOINTS_0) : null;
      const weights = jointIds && read(attributes.WEIGHTS_0);
      if (weights?.some((own) => !own.some((weight) => weight > 0))) unchecked.push(`${object.name}, because some of its points follow no bone${MAY_BE_DAMAGED}`);
      if (attributes.NORMAL !== undefined && read(attributes.NORMAL).every((way) => !way.some((v) => v))) unchecked.push(`shading of ${object.name}, because none of its normals has a direction${MAY_BE_DAMAGED}`);
      shapes.push({ nodeIndex, node, stored, jointIds, weights, inverse, joints: skin?.joints, targets: part.targets || [] });
      for (const target of part.targets || []) {
        if (target.POSITION !== undefined && !matchesOwnLimits(read(target.POSITION), json.accessors[target.POSITION])) unchecked.push(`a shape key of ${object.name}, because its points are not where the file itself says they are${MAY_BE_DAMAGED}`);
      }
      stored.forEach((p, i) => {
        unplaced.push(p);
        if (!jointIds) return points.push(transformPoint(world[nodeIndex], p));
        const moved = [0, 0, 0];
        weights[i].forEach((weight, k) => {
          if (weight) transformPoint(joints[jointIds[i][k]], p).forEach((v, axis) => (moved[axis] += v * weight));
        });
        points.push(moved);
      });
      if (mode !== 4) continue;
      const order = part.indices === undefined ? positions.count : read(part.indices);
      for (let i = 0; i < corners; i++) faces.push(first + (typeof order === "number" ? i : order[i][0]));
    }
    mustBePossible(points);
    for (const p of points) allPoints.push(p);
    const mirrored = determinant(world[nodeIndex]) < 0;
    const directions = faceDirections(points, faces, mirrored);
    objects.push({
      ...object,
      scale: scaleSeen(node),
      isResized: resized.has(nodeIndex),
      noArea: hasNoArea(unplaced, faces),
      mirrored,
      mixedFaces: directions.mixed,
      closed: directions.closed,
      insideOut: directions.insideOut,
      extraInfluences,
    });
  });

  const textures = list("images").map((image, i) => {
    const name = image.name || image.uri || `image ${i}`;
    const data = image.bufferView === undefined ? readBeside(image.uri) : viewBytes(image.bufferView);
    const size = data && imageSize(data);
    if (data && (isCutShort(data) || (!size && /png|jpeg/.test(image.mimeType)))) unchecked.push(brokenPicture(name));
    return { name, ...(data ? size : { isMissing: true }) };
  });

  /** The images that a material uses, and whether as a normal map. Every entry whose name ends in "Texture" points to one. */
  function picturesOf(part) {
    return Object.entries(part || {}).flatMap(([key, value]) => {
      if (typeof value !== "object" || !value) return [];
      if (!/texture$/i.test(key) || value.index === undefined) return picturesOf(value);
      const { source, extensions = {} } = json.textures[value.index];
      return [source, ...Object.values(extensions).map((e) => e.source)].filter((i) => i !== undefined).map((image) => ({ image, isNormalMap: /normalTexture$/i.test(key) }));
    });
  }

  /** Turns must have the length 1, and keys must come one after the other. */
  function isBroken({ target: { path: what }, sampler }, samplers) {
    const { input, output, interpolation } = samplers[sampler];
    const keys = read(input);
    const times = keys.map(([t]) => t);
    const values = read(output);
    const perKey = interpolation === "CUBICSPLINE" ? 3 : 1;
    if (!times.length || times.some((t, i) => i && t <= times[i - 1]) || !matchesOwnLimits(keys, json.accessors[input])) return true;
    if (what === "weights" ? values.length % (times.length * perKey) : values.length !== times.length * perKey) return true;
    return values.some((v, i) => !v.every(isPossible) || (what === "rotation" && i % perKey === (perKey - 1) / 2 && Math.abs(Math.hypot(...v) - 1) > 0.01));
  }
  for (const { name = "unnamed", channels, samplers } of list("animations")) {
    if (channels.some((c) => isBroken(c, samplers))) unchecked.push(`the animation ${name}, because some of its keys have impossible times, places or turns${MAY_BE_DAMAGED}`);
  }

  const tracks = new Map();
  /** Where every point is at a moment of a clip, or at rest without one: x, y, z, x, y, z... in metres and in Blender's directions. */
  function pose(clip, seconds = 0) {
    if (clip && !tracks.has(clip)) {
      const { channels, samplers } = list("animations").find((a) => a.name === clip);
      tracks.set(clip, channels.filter((c) => c.target.node !== undefined).map(({ target, sampler }) => {
        const { input, output, interpolation: kind } = samplers[sampler];
        const times = read(input).map(([t]) => t);
        let values = read(output);
        if (target.path === "weights") {
          const each = values.length / times.length;
          values = times.map((_, i) => values.slice(i * each, (i + 1) * each).map(([v]) => v));
        }
        return { ...target, times, values, kind };
      }));
    }
    const changed = new Map();
    for (const track of tracks.get(clip) || []) {
      changed.set(track.node, { ...changed.get(track.node), [track.path]: sampleAt(track, seconds, track.path === "rotation") });
    }
    const placed = [];
    const placeNow = (index) => {
      const up = parentOf.get(index);
      return (placed[index] ||= multiply(up === undefined ? IDENTITY : placeNow(up), nodeMatrix({ ...json.nodes[index], ...changed.get(index) })));
    };
    const all = [];
    for (const { nodeIndex, node, stored, jointIds, weights, inverse, joints, targets } of shapes) {
      const shares = changed.get(nodeIndex)?.weights || node.weights || json.meshes[node.mesh].weights || [];
      const moves = targets.map((t, i) => (shares[i] && t.POSITION !== undefined ? { share: shares[i], by: cached(t.POSITION) } : null)).filter(Boolean);
      const bones = jointIds && joints.map((j, i) => multiply(placeNow(j), inverse ? inverse[i] : IDENTITY));
      const own = placeNow(nodeIndex);
      stored.forEach((start, i) => {
        const p = moves.length ? start.map((v, k) => moves.reduce((sum, { share, by }) => sum + by[i][k] * share, v)) : start;
        let [x, y, z] = [0, 0, 0];
        if (!bones) [x, y, z] = transformPoint(own, p);
        else weights[i].forEach((weight, k) => {
          if (!weight) return;
          const m = bones[jointIds[i][k]];
          x += (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) * weight;
          y += (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) * weight;
          z += (m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]) * weight;
        });
        all.push(x, -z, y);
      });
    }
    return all;
  }
  const kept = new Map();
  const cached = (index) => kept.get(index) || kept.set(index, read(index)).get(index);

  return {
    format: "glTF",
    objects,
    holders: [...holders.values()],
    size_m: boundsSize(allPoints),
    materials: list("materials").map((m) => m.name || "unnamed"),
    textures,
    pictures: list("materials").flatMap((m) => picturesOf(m).map(({ image, isNormalMap }) => ({ material: m.name || "unnamed", texture: textures[image]?.name, isNormalMap }))),
    pose,
    parts: shapes.map(({ node, nodeIndex, stored }) => ({ name: node.name || `object ${nodeIndex}`, count: stored.length })),
    bones: [...usedSkins].reduce((sum, i) => sum + json.skins[i].joints.length, 0),
    clips: list("animations").map((clip) => {
      const times = clip.samplers.map((s) => json.accessors[s.input]);
      const start = Math.min(...times.map((t) => t.min[0]));
      const end = Math.max(...times.map((t) => t.max[0]));
      return { name: clip.name || "unnamed", seconds: Number((end - start).toFixed(4)) };
    }),
    unchecked,
  };
}
