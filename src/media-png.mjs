/**
 * Decodes PNG pictures. Colour profiles and gamma (iCCP, sRGB, gAMA, cHRM) are ignored: the numbers
 * are returned as they are stored, which is also how game engines read them. Of an animation, only the
 * first picture is read.
 */

import { pipeline } from "node:stream/promises";
import zlib from "node:zlib";
import { MediaError, crc32, readHeader } from "./media-headers.mjs";

const PIECE_BYTES = 64 * 1024;
const MAX_CHUNKS = 1_000_000;
// Deflate cannot make data more than 1032 times smaller.
const MAX_RATIO = 1032;
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
// First column and row, then the steps between columns and rows.
const ADAM7 = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];

const damaged = (what) => new MediaError(`The picture is damaged: ${what}.`);

function readChunks(input, { colour, depth }) {
  let palette = null;
  let transparency = null;
  const data = [];
  let dataEnded = false;
  let at = 33;
  for (let count = 0; count < MAX_CHUNKS; count++) {
    const head = input.read(at, 8);
    const length = head.readUInt32BE(0);
    const type = head.toString("latin1", 4, 8);
    const start = at + 8;
    at = start + length + 4;
    if (type !== "IDAT" && data.length) dataEnded = true;
    if (type === "IDAT") {
      if (dataEnded) throw damaged("its data is split up");
      data.push({ start, length });
      continue;
    }
    const isCritical = !(head[4] & 0x20);
    if (!isCritical && type !== "tRNS") {
      // A wrong checksum can mean that the name is damaged, and that this was the transparency. After the data it cannot be.
      if (!data.length) for (const piece of checkedPieces(input, type, { start, length })) void piece;
      continue;
    }
    if (type === "IEND") {
      input.read(start, 4);
      if (!data.length) throw damaged("it has no data");
      if (colour === 3 && !palette) throw damaged("it has no palette");
      return { palette, transparency, data };
    }
    if (type !== "PLTE" && type !== "tRNS") throw new MediaError(`It has a part that is not in the PNG standard (${JSON.stringify(type)}) and that changes how it must be read.`);
    if (length > 768) throw damaged(`its ${type} part is too long`);
    const body = Buffer.from(input.read(start, length));
    if (crc32(body, crc32(Buffer.from(type))) !== input.read(start + length, 4).readUInt32BE(0)) throw damaged(`its ${type} part is wrong`);
    if (data.length) throw damaged(`its ${type} part is in the wrong place`);
    if (type === "PLTE") {
      const isAllowed = colour === 3 ? length <= 3 * 2 ** depth : colour === 2 || colour === 6;
      if (palette || transparency || !length || length % 3 || !isAllowed) throw damaged("its palette is wrong");
      palette = body;
    } else {
      const isRight = colour === 3 ? palette && length <= palette.length / 3 : length === { 0: 2, 2: 6 }[colour];
      if (transparency || !isRight) throw damaged("its transparency is wrong");
      transparency = body;
    }
  }
  throw damaged("it has too many parts");
}

/** Reads a part piece by piece and compares its checksum at the end. */
function* checkedPieces(input, type, { start, length }) {
  let crc = crc32(Buffer.from(type, "latin1"));
  for (let done = 0; done < length; done += PIECE_BYTES) {
    const piece = Buffer.from(input.read(start + done, Math.min(PIECE_BYTES, length - done)));
    crc = crc32(piece, crc);
    yield piece;
  }
  if (crc !== input.read(start + length, 4).readUInt32BE(0)) throw damaged("a checksum is wrong");
}

function* compressedData(input, data) {
  for (const part of data) yield* checkedPieces(input, "IDAT", part);
}

function paeth(a, b, c) {
  const toA = Math.abs(b - c);
  const toB = Math.abs(a - c);
  const toC = Math.abs(a + b - 2 * c);
  return toA <= toB && toA <= toC ? a : toB <= toC ? b : c;
}

/** Undoes a row's filter in place. `step` is the distance in bytes to the pixel on the left. */
function unfilter(kind, row, above, step) {
  const n = row.length;
  if (kind === 1) for (let i = step; i < n; i++) row[i] += row[i - step];
  else if (kind === 2) for (let i = 0; i < n; i++) row[i] += above[i];
  else if (kind === 3) for (let i = 0; i < n; i++) row[i] += ((i < step ? 0 : row[i - step]) + above[i]) >> 1;
  else if (kind === 4) {
    for (let i = 0; i < n; i++) row[i] += i < step ? above[i] : paeth(row[i - step], above[i], above[i - step]);
  } else if (kind !== 0) throw damaged("a row has an unknown filter");
}

/** Returns a function that writes one unfiltered row into `rgba`. */
function rowWriter({ width, colour, depth, palette, transparency, rgba }) {
  const channels = CHANNELS[colour];
  const samples = new Uint16Array(width * channels);
  const top = 2 ** depth - 1;
  // 16-bit values are rounded to the nearest 8-bit value, not cut off.
  const to8 = depth === 16 ? (v) => Math.round(v / 257) : (v) => v * (255 / top);
  // The transparent colour is compared at full depth. Bits above the depth have no meaning.
  const key = colour !== 3 && transparency ? Array.from({ length: channels }, (_, c) => transparency.readUInt16BE(c * 2) & top) : null;

  return (row, pass) => {
    const count = pass.width * channels;
    if (depth === 8) samples.set(row);
    else if (depth === 16) for (let i = 0; i < count; i++) samples[i] = (row[2 * i] << 8) | row[2 * i + 1];
    else for (let i = 0; i < count; i++) samples[i] = (row[(i * depth) >> 3] >> (8 - depth - ((i * depth) & 7))) & top;

    let out = (pass.y * width + pass.x) * 4;
    for (let i = 0; i < count; i += channels, out += pass.dx * 4) {
      const first = samples[i];
      if (colour === 3) {
        if (first * 3 >= palette.length) throw damaged("a pixel uses a colour that is not in its palette");
        rgba[out] = palette[first * 3];
        rgba[out + 1] = palette[first * 3 + 1];
        rgba[out + 2] = palette[first * 3 + 2];
        rgba[out + 3] = transparency && first < transparency.length ? transparency[first] : 255;
        continue;
      }
      const isGrey = channels < 3;
      rgba[out] = to8(first);
      rgba[out + 1] = isGrey ? rgba[out] : to8(samples[i + 1]);
      rgba[out + 2] = isGrey ? rgba[out] : to8(samples[i + 2]);
      if (colour >= 4) rgba[out + 3] = to8(samples[i + channels - 1]);
      else rgba[out + 3] = key && first === key[0] && (isGrey || (samples[i + 1] === key[1] && samples[i + 2] === key[2])) ? 0 : 255;
    }
  };
}

/** Decodes a whole PNG. The caller has already limited its width and height. */
export async function decodePng(input) {
  const { info, detail } = readHeader(input);
  const { width, height } = info;
  const { colour, depth, interlaced } = detail;
  const chunks = readChunks(input, detail);

  const pixelBits = CHANNELS[colour] * depth;
  const passes = (interlaced ? ADAM7 : [[0, 0, 1, 1]])
    .map(([x, y, dx, dy]) => ({ x, y, dx, dy, width: Math.ceil((width - x) / dx), rows: Math.ceil((height - y) / dy) }))
    .filter((pass) => pass.width > 0 && pass.rows > 0)
    .map((pass) => ({ ...pass, bytes: Math.ceil((pass.width * pixelBits) / 8) }));
  const expected = passes.reduce((sum, pass) => sum + pass.rows * (pass.bytes + 1), 0);
  // Checked before any memory is reserved for the pixels.
  if (chunks.data.reduce((sum, part) => sum + part.length, 0) * MAX_RATIO < expected) throw damaged("it has too little data for its size");

  const rgba = new Uint8Array(width * height * 4);
  const writeRow = rowWriter({ width, colour, depth, ...chunks, rgba });
  const step = Math.max(1, pixelBits >> 3);
  let passIndex = 0;
  let pass = passes[0];
  let rowsLeft = pass.rows;
  let row = Buffer.alloc(pass.bytes);
  let above = Buffer.alloc(pass.bytes);
  let filter = -1;
  let filled = 0;

  function take(data) {
    for (let at = 0; at < data.length; ) {
      if (!pass) throw damaged("it has more data than its size allows");
      if (filter < 0) {
        filter = data[at++];
        continue;
      }
      const count = data.copy(row, filled, at);
      at += count;
      filled += count;
      if (filled < row.length) continue;
      unfilter(filter, row, above, step);
      writeRow(row, pass);
      pass.y += pass.dy;
      [row, above, filter, filled] = [above, row, -1, 0];
      if (--rowsLeft) continue;
      pass = passes[++passIndex];
      if (!pass) continue;
      rowsLeft = pass.rows;
      row = Buffer.alloc(pass.bytes);
      above = Buffer.alloc(pass.bytes);
    }
  }

  try {
    await pipeline(compressedData(input, chunks.data), zlib.createInflate({ chunkSize: PIECE_BYTES }), async (inflated) => {
      for await (const data of inflated) take(data);
    });
  } catch (error) {
    if (typeof error.code === "string" && error.code.startsWith("Z_")) throw damaged("its data cannot be unpacked");
    throw error;
  }
  if (pass) throw damaged("it has too little data for its size");
  return { width, height, rgba };
}
