/**
 * Geometry shared by the model readers. Matrices are 16 numbers, column by column, as in glTF and FBX.
 */

/** Why a damaged file cannot be read. "Ludic could not read <file>" comes before it. */
export const DAMAGED = "it is damaged or cut short; export or copy it again";

export const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

export function multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let col = 0; col < 4; col++)
    for (let row = 0; row < 4; row++)
      for (let k = 0; k < 4; k++) out[col * 4 + row] += a[k * 4 + row] * b[col * 4 + k];
  return out;
}

export function transformPoint(m, [x, y, z]) {
  return [0, 1, 2].map((i) => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i]);
}

/** How much a matrix enlarges along each of its own axes. The sign of a mirror image is lost. */
export const scaleOf = (m) => [0, 4, 8].map((i) => Math.hypot(m[i], m[i + 1], m[i + 2]));

/** True when no face has any area, as in a file whose points were lost. The size of the model does not matter. */
export function hasNoArea(points, triangles) {
  for (let i = 0; i < triangles.length; i += 3) {
    const [a, b, c] = [points[triangles[i]], points[triangles[i + 1]], points[triangles[i + 2]]];
    const [ux, uy, uz, vx, vy, vz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    if (area > 1e-9 * (ux * ux + uy * uy + uz * uz + vx * vx + vy * vy + vz * vz)) return false;
  }
  return triangles.length > 0;
}

/** No model reaches a million kilometres. Such a number, or one that is not a number, comes from damage. */
export const isPossible = (v) => Math.abs(v) < 1e9;

export function mustBePossible(points) {
  if (points.some((p) => !p.every(isPossible))) throw new Error(DAMAGED);
}

/** True when the numbers of a size change from key to key, so what they are at rest says little. */
export const changes = (values) => values.some((v) => Math.abs(v - values[0]) > 1e-3);

/** Where a moment lies between two keys: the key before it, and the share of the way to the next one. */
export function keyAt(times, t) {
  let low = 0;
  let high = times.length - 1;
  if (t <= times[0]) return [0, 0];
  if (t >= times[high]) return [high, 0];
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (times[middle] <= t) low = middle;
    else high = middle;
  }
  return [low, (t - times[low]) / (times[high] - times[low])];
}

/** Below zero means the object is mirrored. */
export function determinant(m) {
  return (
    m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2])
  );
}

export function boundsSize(points) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const p of points)
    for (let i = 0; i < 3; i++) {
      if (p[i] < min[i]) min[i] = p[i];
      if (p[i] > max[i]) max[i] = p[i];
    }
  return min[0] === Infinity ? null : max.map((v, i) => Number((v - min[i]).toFixed(5)));
}

/** Width and height from the first bytes of a PNG or JPEG, or null for other formats. */
export function imageSize(data) {
  if (data.length > 24 && data.readUInt32BE(0) === 0x89504e47) {
    return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  }
  if (data[0] !== 0xff || data[1] !== 0xd8) return null;
  let at = 2;
  while (at + 9 < data.length) {
    const marker = data[at + 1];
    if (data[at] !== 0xff || marker === 0xff) {
      at += 1;
      continue;
    }
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) return { width: data.readUInt16BE(at + 7), height: data.readUInt16BE(at + 5) };
    at += 2 + data.readUInt16BE(at + 2);
  }
  return null;
}

/** True for a PNG or JPEG that does not reach its own end. */
export function isCutShort(data) {
  if (data.length > 8 && data.readUInt32BE(0) === 0x89504e47) {
    for (let at = 8; at + 12 <= data.length; at += 12 + data.readUInt32BE(at)) {
      if (data.toString("latin1", at + 4, at + 8) === "IEND") return false;
    }
    return true;
  }
  return data[0] === 0xff && data[1] === 0xd8 && data.lastIndexOf(Buffer.from([0xff, 0xd9])) < 0;
}

export const brokenPicture = (name) => `texture ${name}, because it is not a picture that can be opened; the file may be damaged, so export or copy it again`;

/**
 * Looks at which way faces point. `triangles` holds point numbers, three per triangle.
 * Faces that share an edge must run along it in opposite directions; if not, one face is flipped.
 * Engines turn the faces of mirrored objects back, so for those the opposite direction is right.
 */
export function faceDirections(points, triangles, mirrored = false) {
  const ids = new Map();
  const welded = points.map((p) => {
    const key = p.map((v) => v.toFixed(5)).join();
    if (!ids.has(key)) ids.set(key, ids.size);
    return ids.get(key);
  });
  const count = ids.size;
  const edges = new Map();
  let volume = 0;
  for (let i = 0; i < triangles.length; i += 3) {
    const corners = [triangles[i], triangles[i + 1], triangles[i + 2]];
    const [a, b, c] = corners.map((k) => points[k]);
    volume +=
      a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    const w = corners.map((k) => welded[k]);
    if (new Set(w).size < 3) continue;
    for (let k = 0; k < 3; k++) {
      const edge = w[k] * count + w[(k + 1) % 3];
      edges.set(edge, (edges.get(edge) || 0) + 1);
    }
  }
  let flipped = 0;
  let closed = true;
  for (const [edge, uses] of edges) {
    const opposite = edges.get((edge % count) * count + Math.floor(edge / count)) || 0;
    if (uses === opposite) continue;
    // Parts that touch can share an edge between more than two faces. With an odd number, none is clearly wrong.
    if ((uses + opposite) % 2 === 0) flipped += 1;
    else closed = false;
  }
  return { mixed: flipped > 0, closed, insideOut: !flipped && closed && (mirrored ? volume > 0 : volume < 0) };
}
