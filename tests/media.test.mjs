import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { execFileSync } from "node:child_process";
import { crc32 } from "../src/media-headers.mjs";
import { kWeighting } from "../src/media-sound.mjs";
import { findFfmpeg, measureLoudness, readMediaInfo, readPixels } from "../src/media.mjs";

const ffmpeg = findFfmpeg();
const needsFfmpeg = { skip: ffmpeg ? false : "ffmpeg is not installed, or LUDIC_FFMPEG is off" };
const onUnix = { skip: process.platform === "win32" ? "a script cannot stand in for ffmpeg on Windows" : false };

// Made with cwebp, ffmpeg and sips. The pictures are 7 x 5 and the sounds last 0.25 seconds.
const VP8 = "UklGRjwAAABXRUJQVlA4IDAAAADQAQCdASoHAAUAAgA0JaACdLoB+AADsAD+8Oj3/yC5YXXI1/8gP+QH/ID/+PIAAAA=";
const VP8L = "UklGRhwAAABXRUJQVlA4TA8AAAAvBgABAAcQ9Y/+ByKi/wEA";
const VP8X = "UklGRmAAAABXRUJQVlA4WAoAAAAQAAAABgAABAAAQUxQSAoAAAABB9C/iAhERP8DVlA4IDAAAADQAQCdASoHAAUAAgA0JaACdLoB+AADsAD+8MQL/yC5YXXI1/8gP+QH/ID/+PIAAAA=";
const JPG = "/9j/4AAQSkZJRgABAgAAAQABAAD/2wBDAAgEBAQEBAUFBQUFBQYGBgYGBgYGBgYGBgYHBwcICAgHBwcGBgcHCAgICAkJCQgICAgJCQoKCgwMCwsODg4RERT/xABNAAEBAAAAAAAAAAAAAAAAAAAABgEBAQEAAAAAAAAAAAAAAAAAAAYHEAEAAAAAAAAAAAAAAAAAAAAAEQEAAAAAAAAAAAAAAAAAAAAA/8AAEQgABQAHAwESAAISAAMSAP/aAAwDAQACEQMRAD8AixKDfx//2Q==";
const KTX2_HEAD = "q0tUWCAyMLsNChoKYAAAAAIAAAAHAAAABQAAAAAAAAAAAAAAAQAAAAEAAAAAAAAAaAAAAFwAAADEAAAAVAAAAAAAAAAAAAAAAAAAAAAAAAA=";
const VORBIS_HEAD = "T2dnUwACAAAAAAAAAAAAAAAAAAAAADQzjoYBHgF2b3JiaXMAAAAAAkSsAAAAAAAAAAAAAAAAAAC7AQ==";
const FLAC_HEAD = "ZkxhQwAAACISABIAAATJAAUTCsRA8AAAKxGbP9/2SEdk/uljA8IoVZoH";
const OPUS = "T2dnUwACAAAAAAAAAAAAAAAAAAAAAAIotXIBE09wdXNIZWFkAQE4AYC7AAAAAABPZ2dTAAAAAAAAAAAAAAAAAAABAAAASZW+VAEuT3B1c1RhZ3MGAAAAZmZtcGVnAQAAABQAAABlbmNvZGVyPUxhdmMgbGlib3B1c09nZ1MABBgwAAAAAAAAAAAAAAIAAAB68hGTDQ4VDQ8RDQ8PDw4PEBEIg20kg/UBJzQsYVY+wAigwy0NGDxP345FFNCAX1+TMdX+5gieqab6lV/J2EguSNYInqmm+pVfydhIwYSZcsAInqmm+pVfydhTcJ8GsyEqGAieqab6lV/J2EgtW8oInqmm+pVfydhTvtWckDAInqmm+pVfydhNqYWwoYAInqmm+pVfydhTcFnL80AInqmm+pVfydhTZs8URwieqab6lV/J2FO/JOhyDQieqab6lV/J2FN2DGBEaTgInvkR97mxWgIYDgU0bqYSzA==";
const MP3 = "SUQzBAAAAAAACgAAAAAAAAAAAAD/81jAAAAAAAAAAAAASW5mbwAAAA8AAAAJAAADPABNTU1NTU1NTU1NTWRkZGRkZGRkZGRkenp6enp6enp6enqQkJCQkJCQkJCQkKampqampqampqamvb29vb29vb29vb3T09PT09PT09PT0+np6enp6enp6enp//////////////8AAAAATGF2ZiBsYW1lAAAAAAAAAAAAAAAAJAJgAAAAAAAAAzxloKbiAAAAAAAAAAAAAAD/8yjEAArAAs2/QRACrqICl22A4APg+D4PnxACAIOWH1AgCYP08EDmD5/nKPP8o7h/lPf0f///6BPhGvCLCS+E9AJX09jBwI7/8yjEEBE48owBjdgAJW5okBzQmySjgQZU7gQWSKVNEQcJwnvg4Rg/nv6/s1Go1//////9Wlpcsq34KhIGm/lQkDQMDA//8hr/8yjEBg3ojkwV1tAAVR8hc6SgEQEAYIwRAYCQSAYiR2geUwEgY+xTHa3ghuYYQmEg9Ct0ow9//+z//////0UAyAAf+eFudiL/8yjECQsIjklYB3Zs2BQ8RAMDQfMChqMUfZOwaEMUxhMnIwOKhmwRA7UJHOWwQ/Sq8AAKC4AeX/lMukw1IkuMAgCTAVAMMDL/8yjEFxFojjGUD7aIAtMH8JQx2ljT6MOUMWwCkxKAO8mjslMxcOLarucmNAsG+qiz1/Z/nv/f6P///0X/1K3YjbsFszKOOGn/8yjEDA/gniwABnxoMEgFgwoQ4TIeb+P85Kkx0hBDCeDQMR8Jgw1QVTAYAOLxrsct/I3T2O///v1fb//////5dbdkADjDkAD/8yjEBw74jl4/XdACO//P/W//Xf/WsaeGIixNc5KBRhUHBjZFxtiv5kmEJYSgsWbcGgDe6WUnPrqs9X/+z/6+j9LwbAvPJAX/8yjEBg6hEpgBiqAAjwGBCGAe2B1Vx8cAB9UQEAAMAb8aA8AaYQh14YyDpyuTf/kXNzMvp//rNwuH/4neH/+XeTpQqbk/jMz/8yjEBgwQdqzZwxACzKXszMylAICAjUBAngqCoLYlBU9WCoLPiUFQawVBZ+CtMFQWBrBUGj2EqkxBTUUzLjEwMKqqqqqqqqo=";
const bytes = (text) => Buffer.from(text, "base64");

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-media-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const SETTING = process.env.LUDIC_FFMPEG;
/** Sets LUDIC_FFMPEG for one test. */
function useFfmpeg(t, value) {
  t.after(() => (SETTING === undefined ? delete process.env.LUDIC_FFMPEG : (process.env.LUDIC_FFMPEG = SETTING)));
  if (value === undefined) delete process.env.LUDIC_FFMPEG;
  else process.env.LUDIC_FFMPEG = value;
}

function save(dir, name, data) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, data);
  return file;
}

/** The same numbers in every run. */
function random(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

// ---- Making PNG files

const PNG_MARK = Buffer.from("89504e470d0a1a0a", "hex");
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const PASSES = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];

function chunk(type, data = Buffer.alloc(0)) {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

function headerChunk({ width, height, depth, colour, interlaced = false }) {
  const data = Buffer.alloc(13);
  data.writeUInt32BE(width);
  data.writeUInt32BE(height, 4);
  data.set([depth, colour, 0, 0, interlaced ? 1 : 0], 8);
  return chunk("IHDR", data);
}

function predict(kind, a, b, c) {
  if (kind === 1) return a;
  if (kind === 2) return b;
  if (kind === 3) return Math.floor((a + b) / 2);
  if (kind !== 4) return 0;
  const p = a + b - c;
  const [pa, pb, pc] = [a, b, c].map((v) => Math.abs(p - v));
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Packs samples into rows. Each row uses the next of the five filters. */
function packRows(samples, { width, height, depth, colour, interlaced }) {
  const channels = CHANNELS[colour];
  const step = Math.max(1, (channels * depth) / 8);
  const out = [];
  let filter = 0;
  for (const [x0, y0, dx, dy] of interlaced ? PASSES : [[0, 0, 1, 1]]) {
    let above = null;
    for (let y = y0; y < height && x0 < width; y += dy) {
      let bits = "";
      for (let x = x0; x < width; x += dx) {
        for (let c = 0; c < channels; c++) bits += samples[(y * width + x) * channels + c].toString(2).padStart(depth, "0");
      }
      const row = bits.padEnd(Math.ceil(bits.length / 8) * 8, "0").match(/.{8}/g).map((b) => parseInt(b, 2));
      above ||= row.map(() => 0);
      const kind = filter++ % 5;
      out.push(kind, ...row.map((v, i) => (v - predict(kind, row[i - step] ?? 0, above[i], above[i - step] ?? 0)) & 255));
      above = row;
    }
  }
  return Buffer.from(out);
}

/** A PNG of random samples, and the RGBA values with full depth that it should give. */
function makePng({ width, height, depth, colour, interlaced = false, transparent = false, seed = 1 }) {
  const next = random(seed);
  const channels = CHANNELS[colour];
  const top = 2 ** depth - 1;
  const colours = Math.min(top + 1, 200);
  const samples = Array.from({ length: width * height * channels }, () => Math.floor(next() * (colour === 3 ? colours : top + 1)));
  const shape = { width, height, depth, colour, interlaced };
  const parts = [headerChunk(shape)];
  let palette;
  let alphas = [];
  let key = null;
  if (colour === 3) {
    palette = Array.from({ length: colours * 3 }, () => Math.floor(next() * 256));
    parts.push(chunk("PLTE", Buffer.from(palette)));
    // Shorter than the palette: the other colours are solid.
    if (transparent) alphas = palette.slice(0, Math.ceil(colours / 2));
    if (transparent) parts.push(chunk("tRNS", Buffer.from(alphas)));
  } else if (transparent) {
    key = samples.slice(0, channels);
    // A neighbour that differs only in the lowest bit must stay solid.
    if (samples.length > channels) samples.splice(channels, channels, ...key.map((v, c) => (c ? v : v ^ 1)));
    const data = Buffer.alloc(channels * 2);
    key.forEach((v, c) => data.writeUInt16BE(v, c * 2));
    parts.push(chunk("tRNS", data));
  }
  const packed = zlib.deflateSync(packRows(samples, shape));
  const half = packed.length >> 1;
  parts.push(chunk("IDAT", packed.subarray(0, half)), chunk("IDAT", packed.subarray(half)), chunk("IEND"));

  const full = [];
  for (let i = 0; i < samples.length; i += channels) {
    const s = samples.slice(i, i + channels);
    const scaled = s.map((v) => (v * 65535) / top);
    if (colour === 3) full.push(...palette.slice(s[0] * 3, s[0] * 3 + 3).map((v) => v * 257), (alphas[s[0]] ?? 255) * 257);
    else {
      const rgb = channels < 3 ? [scaled[0], scaled[0], scaled[0]] : scaled.slice(0, 3);
      full.push(...rgb, colour >= 4 ? scaled[channels - 1] : key && s.every((v, c) => v === key[c]) ? 0 : 65535);
    }
  }
  return { data: Buffer.concat([PNG_MARK, ...parts]), full, rgba: full.map((v) => Math.round(v / 257)) };
}

const PNG_KINDS = [[0, 1], [0, 2], [0, 4], [0, 8], [0, 16], [2, 8], [2, 16], [3, 1], [3, 2], [3, 4], [3, 8], [4, 8], [4, 16], [6, 8], [6, 16]]
  .flatMap(([colour, depth]) => [false, true].flatMap((interlaced) => (colour < 4 ? [false, true] : [false]).map((transparent) => ({ colour, depth, interlaced, transparent }))));

// ---- Making WAV files

const GUID_REST = Buffer.from("000000001000800000aa00389b71", "hex");

/** `frames` holds one array of numbers from -1 to 1 for each moment. */
function makeWav(frames, { rate = 48000, bits = 16, float = false, mask, before = [], dataBytes } = {}) {
  const channels = frames[0]?.length ?? 1;
  const size = bits / 8;
  const body = Buffer.alloc(frames.length * channels * size);
  const top = 2 ** (bits - 1);
  frames.flat().forEach((v, i) => {
    const at = i * size;
    if (float) return bits === 32 ? body.writeFloatLE(v, at) : body.writeDoubleLE(v, at);
    const whole = Math.max(-top, Math.min(top - 1, Math.round(v * top)));
    return bits === 8 ? body.writeUInt8(whole + 128, at) : body.writeIntLE(whole, at, size);
  });
  const fmt = Buffer.alloc(mask === undefined ? 16 : 40);
  const tag = float ? 3 : 1;
  fmt.writeUInt16LE(mask === undefined ? tag : 0xfffe, 0);
  fmt.writeUInt16LE(channels, 2);
  fmt.writeUInt32LE(rate, 4);
  fmt.writeUInt32LE(rate * channels * size, 8);
  fmt.writeUInt16LE(channels * size, 12);
  fmt.writeUInt16LE(bits, 14);
  if (mask !== undefined) {
    fmt.writeUInt16LE(22, 16);
    fmt.writeUInt16LE(bits, 18);
    fmt.writeUInt32LE(mask, 20);
    fmt.writeUInt16LE(tag, 24);
    GUID_REST.copy(fmt, 26);
  }
  const part = (id, data, claimed = data.length) => {
    const head = Buffer.alloc(8);
    head.write(id, "latin1");
    head.writeUInt32LE(claimed, 4);
    return Buffer.concat([head, data, Buffer.alloc(data.length % 2)]);
  };
  const rest = Buffer.concat([Buffer.from("WAVE"), ...before.map(([id, data]) => part(id, data)), part("fmt ", fmt), part("data", body, dataBytes)]);
  return part("RIFF", rest);
}

const fullScale = (db) => 10 ** (db / 20);
const sine = (hertz, db, rate) => (i) => fullScale(db) * Math.sin((2 * Math.PI * hertz * i) / rate);
/** Calls each function in `tracks`, one per channel, with the number of every frame. */
const play = (seconds, rate, ...tracks) => Array.from({ length: Math.round(seconds * rate) }, (_, i) => tracks.map((track) => track(i)));
const near = (actual, wanted, within, message = "") => assert.ok(Math.abs(actual - wanted) <= within, `${message} ${actual} is not within ${within} of ${wanted}`);

// ---- Headers

test("picture headers give the format and size", (t) => {
  useFfmpeg(t, "off");
  const dir = tempDir(t);
  const bmp = Buffer.alloc(54);
  bmp.write("BM");
  bmp.writeUInt32LE(40, 14);
  bmp.writeInt32LE(7, 18);
  bmp.writeInt32LE(-5, 22);
  const oldBmp = Buffer.alloc(26);
  oldBmp.write("BM");
  oldBmp.writeUInt32LE(12, 14);
  oldBmp.writeUInt16LE(7, 18);
  oldBmp.writeUInt16LE(5, 20);
  const psd = Buffer.from("384250530001000000000000000300000005000000070008000300000000" + "00000000", "hex");
  // Camera data comes before the size, and can be longer than what Ludic reads at once.
  const jpg = bytes(JPG);
  const extra = Buffer.alloc(65537, 0xff);
  extra.set([0xff, 0xe1, 0xff, 0xff]);
  const files = {
    "a.png": ["png", makePng({ width: 7, height: 5, depth: 8, colour: 2 }).data],
    "a.jpg": ["jpg", jpg],
    "camera.jpeg": ["jpg", Buffer.concat([jpg.subarray(0, 2), extra, extra, Buffer.from([0xff, 0xff, 0xff]), jpg.subarray(3)])],
    "a.gif": ["gif", Buffer.from("47494638396107000500000000", "hex")],
    "a.webp": ["webp", bytes(VP8)],
    "b.webp": ["webp", bytes(VP8L)],
    "c.webp": ["webp", bytes(VP8X)],
    "a.bmp": ["bmp", bmp],
    "old.bmp": ["bmp", oldBmp],
    "a.tga": ["tga", makeTga({ width: 7, height: 5 })],
    "a.psd": ["psd", psd],
    "a.ktx2": ["ktx2", bytes(KTX2_HEAD)],
    "a.dds": ["dds", makeDds({ width: 7, height: 5 })],
    "wrong-ending.bmp": ["png", makePng({ width: 7, height: 5, depth: 8, colour: 2 }).data],
  };
  for (const [name, [format, data]] of Object.entries(files)) {
    assert.deepEqual(readMediaInfo(save(dir, name, data)), { format, width: 7, height: 5 }, name);
  }
});

function makeTga({ width, height, depth = 24, alphaBits = 0, pixels = Buffer.alloc((width * height * depth) / 8) }) {
  const head = Buffer.alloc(18);
  head[2] = 2;
  head.writeUInt16LE(width, 12);
  head.writeUInt16LE(height, 14);
  head[16] = depth;
  head[17] = alphaBits;
  return Buffer.concat([head, pixels]);
}

function makeDds({ width, height, code = "DXT1", caps2 = 0, body = Buffer.alloc(0) }) {
  const head = Buffer.alloc(128);
  head.write("DDS ");
  head.writeUInt32LE(124, 4);
  head.writeUInt32LE(0x1007, 8);
  head.writeUInt32LE(height, 12);
  head.writeUInt32LE(width, 16);
  head.writeUInt32LE(32, 76);
  head.writeUInt32LE(4, 80);
  head.write(code, 84);
  head.writeUInt32LE(0x1000, 108);
  head.writeUInt32LE(caps2, 112);
  return Buffer.concat([head, body]);
}

/** An Ogg page of Vorbis sound with packets of 10 bytes. Each can hold up to 1024 samples. */
function vorbisPage(position, { packets = 11, flags = 0 } = {}) {
  const head = Buffer.concat([bytes(VORBIS_HEAD).subarray(0, 27), Buffer.alloc(packets, 10)]);
  head[5] = flags;
  head.writeBigInt64LE(BigInt(position), 6);
  head[26] = packets;
  // The page mark also turns up inside the sound.
  return Buffer.concat([head, ...Array(packets).fill(Buffer.from("xxOggSxxxx"))]);
}
const vorbisFile = (frames) => Buffer.concat([bytes(VORBIS_HEAD), vorbisPage(frames, { flags: 4 })]);

test("sound headers give the rate, channels and length", (t) => {
  useFfmpeg(t, "off");
  const dir = tempDir(t);
  const info = (name, data) => readMediaInfo(save(dir, name, data));
  const frames = play(0.25, 44100, () => 0, () => 0);
  const wav = { format: "wav", sample_rate: 44100, channels: 2, seconds: 0.25 };
  assert.deepEqual(info("a.wav", makeWav(frames, { rate: 44100 })), wav);
  assert.deepEqual(info("f.wav", makeWav(frames, { rate: 44100, bits: 32, float: true })), wav);
  assert.deepEqual(info("x.wav", makeWav(frames, { rate: 44100, bits: 24, mask: 3 })), wav);
  assert.deepEqual(info("odd.wav", makeWav(frames, { rate: 44100, before: [["LIST", Buffer.alloc(7)]] })), wav);
  assert.deepEqual(info("v.ogg", vorbisFile(11025)), { format: "ogg", sample_rate: 44100, channels: 2, seconds: 0.25 });
  assert.deepEqual(info("o.ogg", bytes(OPUS)), { format: "ogg", sample_rate: 48000, channels: 1, seconds: 0.25 });
  assert.deepEqual(info("a.flac", bytes(FLAC_HEAD)), { format: "flac", sample_rate: 44100, channels: 1, seconds: 0.25 });

  const tagged = bytes(MP3);
  const mp3 = { format: "mp3", sample_rate: 16000, channels: 1, seconds: 0.25 };
  assert.deepEqual(info("a.mp3", tagged), mp3);
  const untagged = tagged.subarray(10 + tagged[9]);
  assert.notEqual(untagged.toString("latin1", 0, 3), "ID3");
  assert.deepEqual(info("no-tag.mp3", untagged), mp3);
  // A tag with a cover picture can be longer than what Ludic reads at once.
  const cover = Buffer.alloc(10 + 200_000);
  cover.write("ID3\x04");
  cover.set([(200_000 >> 14) & 127, (200_000 >> 7) & 127, 200_000 & 127], 7);
  assert.deepEqual(info("cover.mp3", Buffer.concat([cover, untagged])), mp3);
  // Without the encoder's own first frame the length is not known.
  const first = untagged.indexOf(untagged.subarray(0, 2), 4);
  const { seconds, ...unknown } = mp3;
  assert.deepEqual(info("no-length.mp3", untagged.subarray(first)), unknown);
});

test("damaged and unknown files are a problem, never an exception", (t) => {
  const dir = tempDir(t);
  const problem = (name, data) => readMediaInfo(save(dir, name, data)).problem;
  const png = makePng({ width: 7, height: 5, depth: 8, colour: 2 }).data;
  const badCrc = Buffer.from(png);
  badCrc[19] = 9;
  assert.match(problem("a.png", badCrc), /header is damaged/);
  assert.match(problem("b.png", png.subarray(0, 20)), /cut short/);
  assert.match(problem("c.png", Buffer.concat([PNG_MARK, headerChunk({ width: 0, height: 5, depth: 8, colour: 2 })])), /no width/);
  assert.match(problem("d.png", Buffer.concat([PNG_MARK, headerChunk({ width: 5, height: 5, depth: 4, colour: 2 })])), /does not allow/);
  assert.match(problem("empty.wav", Buffer.alloc(0)), /empty/);
  assert.match(problem("text.mp3", Buffer.from("This is only a text file. ".repeat(20))), /not a kind/);
  assert.match(readMediaInfo(path.join(dir, "missing.png")).problem, /does not exist/);
  assert.match(readMediaInfo(dir).problem, /not a file/);

  const frames = play(0.1, 8000, () => 0.5);
  const wav = makeWav(frames, { rate: 8000 });
  assert.match(problem("short.wav", wav.subarray(0, 100)), /cut short/);
  assert.match(problem("live.wav", makeWav(frames, { dataBytes: 0xffffffff })), /did not finish/);
  assert.match(problem("none.wav", makeWav(frames, { dataBytes: 0 })), /holds no sound/);
  assert.match(problem("cut.ogg", bytes(OPUS).subarray(0, -3)), /cut short/);
  const parts = Buffer.alloc(12 + 8 * 200_000);
  parts.write("RIFF....WAVE");
  assert.match(problem("parts.wav", parts), /too many parts/);
});

test("random damage never crashes or hangs a reader", async (t) => {
  useFfmpeg(t, "off");
  const dir = tempDir(t);
  const next = random(7);
  const sources = [
    makePng({ width: 7, height: 5, depth: 8, colour: 6, interlaced: true }).data, makePng({ width: 9, height: 5, depth: 2, colour: 3, transparent: true }).data,
    bytes(JPG), bytes(VP8), bytes(VP8L), bytes(VP8X), bytes(KTX2_HEAD), makeDds({ width: 7, height: 5, code: "DX10", body: Buffer.alloc(20) }),
    makeTga({ width: 7, height: 5 }), vorbisFile(5000), bytes(OPUS), bytes(FLAC_HEAD), bytes(MP3),
    makeWav(play(0.005, 48000, () => 0.5, () => 0.1), { mask: 3, bits: 32, float: true }),
  ];
  const began = Date.now();
  for (const [index, source] of sources.entries()) {
    for (let round = 0; round < 60; round++) {
      const data = Buffer.from(source.subarray(0, round % 3 ? source.length : Math.floor(next() * source.length)));
      for (let k = 0; data.length && k < 1 + (round % 4); k++) data[Math.floor(next() * Math.min(data.length, round % 2 ? 64 : data.length))] = Math.floor(next() * 256);
      const file = save(dir, index === 8 ? "x.tga" : "x.bin", data);
      const info = readMediaInfo(file);
      assert.ok(info.problem || info.format);
      const pixels = await readPixels(file);
      assert.ok(pixels.unchecked || pixels.rgba.length === pixels.width * pixels.height * 4);
      const sound = await measureLoudness(file);
      assert.ok(sound.unchecked || sound.lufs === null || Number.isFinite(sound.lufs));
    }
  }
  assert.ok(Date.now() - began < 60_000);
});

// ---- Pixels

test("every kind of PNG is decoded exactly", async (t) => {
  useFfmpeg(t, "off");
  const dir = tempDir(t);
  let seed = 1;
  for (const kind of PNG_KINDS) {
    for (const [width, height] of [[1, 1], [1, 9], [9, 1], [5, 7], [17, 12]]) {
      const { data, rgba } = makePng({ ...kind, width, height, seed: seed++ });
      const result = await readPixels(save(dir, "a.png", data));
      const name = `${JSON.stringify(kind)} ${width} x ${height}`;
      assert.equal(result.unchecked, undefined, name);
      assert.equal(result.reader, "ludic");
      assert.deepEqual([result.width, result.height], [width, height]);
      assert.ok(Buffer.from(result.rgba).equals(Buffer.from(rgba)), name);
    }
  }
});

test("PNG decoding agrees with ffmpeg for every kind", needsFfmpeg, async (t) => {
  const dir = tempDir(t);
  for (const [index, kind] of PNG_KINDS.entries()) {
    const { data } = makePng({ ...kind, width: 37, height: 21, seed: index + 500 });
    const file = save(dir, "a.png", data);
    const { rgba } = await readPixels(file);
    // ffmpeg cuts 16-bit values off instead of rounding them, so those are compared before that.
    const isDeep = kind.depth === 16;
    const raw = execFileSync(ffmpeg, ["-nostdin", "-loglevel", "error", "-i", file, "-f", "rawvideo", "-pix_fmt", isDeep ? "rgba64be" : "rgba", "-"]);
    const theirs = isDeep ? Buffer.from(Array.from({ length: raw.length / 2 }, (_, i) => Math.round(raw.readUInt16BE(i * 2) / 257))) : raw;
    // ffmpeg 8.1 gets the transparent grey wrong below 8 bits. libpng agrees with Ludic there.
    if (kind.colour === 0 && kind.depth < 8 && kind.transparent) for (let i = 3; i < theirs.length; i += 4) theirs[i] = rgba[i];
    assert.ok(theirs.equals(Buffer.from(rgba)), JSON.stringify(kind));
  }
});

test("a damaged PNG is unchecked, also when ffmpeg is there", async (t) => {
  const dir = tempDir(t);
  const shape = { width: 9, height: 9, depth: 8, colour: 2 };
  const { data } = makePng(shape);
  const rows = Buffer.alloc(9 * 28);
  const file = (parts) => Buffer.concat([PNG_MARK, ...parts]);
  const withRows = (raw, more = [], about = shape) => file([headerChunk(about), ...more, chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND")]);
  const badFilter = Buffer.from(rows);
  badFilter[28] = 5;
  const flipped = Buffer.from(data);
  flipped[data.length - 40] ^= 1;
  const indexed = { width: 9, height: 9, depth: 8, colour: 3 };
  const stranger = Buffer.alloc(90);
  stranger[41] = 2;
  const noise = zlib.deflateSync(rows);
  noise[noise.length - 1] ^= 1;
  const cases = {
    "cut off": [data.subarray(0, -30), /cut short/],
    "changed byte": [flipped, /checksum/],
    "bad sum inside the packed data": [file([headerChunk(shape), chunk("IDAT", noise), chunk("IEND")]), /unpacked/],
    "packed data that stops early": [file([headerChunk(shape), chunk("IDAT", noise.subarray(0, -6)), chunk("IEND")]), /unpacked|too little/],
    "too few rows": [withRows(rows.subarray(28)), /too little data/],
    "too many rows": [withRows(Buffer.alloc(10 * 28)), /more data/],
    "unknown filter": [withRows(badFilter), /unknown filter/],
    "no palette": [withRows(Buffer.alloc(90), [], indexed), /no palette/],
    "colour outside the palette": [withRows(stranger, [chunk("PLTE", Buffer.alloc(6))], indexed), /not in its palette/],
    "no data": [file([headerChunk(shape), chunk("IEND")]), /no data/],
    "a part that only another program knows": [file([headerChunk(shape), chunk("ABCD"), chunk("IDAT", zlib.deflateSync(rows)), chunk("IEND")]), /not in the PNG standard/],
    "claims a huge size": [withRows(rows, [], { ...shape, width: 16384, height: 16384 }), /too little data/],
    "larger than the limit": [withRows(rows, [], { ...shape, width: 16385 }), /16384/],
  };
  for (const setting of ["off", undefined]) {
    useFfmpeg(t, setting);
    for (const [name, [content, reason]] of Object.entries(cases)) {
      const result = await readPixels(save(dir, "a.png", content));
      assert.equal(result.rgba, undefined, name);
      assert.match(result.unchecked, reason, name);
    }
  }
});

test("pictures that need ffmpeg say so when it is off", async (t) => {
  useFfmpeg(t, "off");
  const dir = tempDir(t);
  assert.equal(findFfmpeg(), null);
  assert.match((await readPixels(save(dir, "a.jpg", bytes(JPG)))).unchecked, /LUDIC_FFMPEG is set to "off"/);
  assert.match((await measureLoudness(save(dir, "a.ogg", bytes(OPUS)))).unchecked, /LUDIC_FFMPEG is set to "off"/);
  process.env.LUDIC_FFMPEG = path.join(dir, "nothing-here");
  assert.equal(findFfmpeg(), null);
  assert.match((await readPixels(path.join(dir, "a.jpg"))).unchecked, /names a program that is not there/);
  assert.match((await readPixels(save(dir, "a.wav", makeWav([[0.5]])))).unchecked, /a sound, not a picture/);
  assert.match((await measureLoudness(path.join(dir, "a.jpg"))).unchecked, /a picture, not a sound/);
});

test("other pictures are read by ffmpeg, also with awkward names", needsFfmpeg, async (t) => {
  const dir = tempDir(t);
  // Blue, green, red for each pixel, from the bottom row up.
  const tga = makeTga({ width: 1, height: 2, pixels: Buffer.from([1, 2, 3, 40, 50, 60]) });
  const gif = Buffer.from("47494638376101000100800000ff00000000002c00000000010001000002024401003b", "hex");
  const names = process.platform === "win32" ? ["-x", "f%03d"] : ["-x", "f%03d", "a:b", "http:", "two words"];
  for (const name of names) {
    const fromTga = await readPixels(save(dir, `${name}.tga`, tga));
    assert.deepEqual([fromTga.unchecked, fromTga.reader, ...(fromTga.rgba || [])], [undefined, "ffmpeg", 60, 50, 40, 255, 3, 2, 1, 255], name);
    const fromGif = await readPixels(save(dir, `${name}.gif`, gif));
    assert.deepEqual([fromGif.unchecked, ...(fromGif.rgba || [])], [undefined, 255, 0, 0, 255], name);
    for (const [ending, data] of [["jpg", bytes(JPG)], ["webp", bytes(VP8)], ["webp", bytes(VP8L)]]) {
      const { width, height, rgba, unchecked } = await readPixels(save(dir, `${name}.${ending}`, data));
      assert.deepEqual([unchecked, width, height, rgba?.length], [undefined, 7, 5, 140], `${name}.${ending}`);
      const [r, g, b] = rgba;
      assert.ok(r > 245 && g < 10 && b < 10, `${name}.${ending} is red, not ${[r, g, b]}`);
    }
    const sound = await measureLoudness(save(dir, `${name}.ogg`, bytes(OPUS)));
    assert.equal(sound.unchecked, undefined, name);
  }
  // Names are also read relative to the current folder.
  const before = process.cwd();
  process.chdir(dir);
  try {
    assert.equal((await readPixels("-x.tga")).unchecked, undefined);
  } finally {
    process.chdir(before);
  }
  const bc1 = Buffer.from("00f800f800000000", "hex");
  assert.deepEqual([...(await readPixels(save(dir, "a.dds", makeDds({ width: 4, height: 4, body: bc1 })))).rgba.slice(0, 4)], [255, 0, 0, 255]);
});

test("half-size JPEG colours are blended between pixels without overshooting", needsFfmpeg, async (t) => {
  const dir = tempDir(t);
  // Two colours of the same brightness, side by side.
  const row = Buffer.concat([Buffer.alloc(48, Buffer.from([200, 80, 80])), Buffer.alloc(48, Buffer.from([40, 160, 160]))]);
  const raw = save(dir, "a.raw", Buffer.concat(Array(32).fill(row)));
  const jpg = path.join(dir, "a.jpg");
  execFileSync(ffmpeg, ["-nostdin", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "32x32", "-i", raw, "-pix_fmt", "yuvj420p", "-q:v", "1", jpg]);
  const { rgba, unchecked } = await readPixels(jpg);
  assert.equal(unchecked, undefined);
  const reds = Array.from({ length: 32 }, (_, x) => rgba[(16 * 32 + x) * 4]);
  near(reds[2], 200, 4);
  near(reds[29], 40, 4);
  // A quarter and three quarters of the way, as in libjpeg.
  near(reds[15], 160, 5);
  near(reds[16], 80, 5);
  assert.ok(reds.every((v) => v > 35 && v < 205), reds.join());
});

test("pictures whose colours are in doubt are unchecked", async (t) => {
  const dir = tempDir(t);
  const cube = makeDds({ width: 4, height: 4, caps2: 0x200, body: Buffer.alloc(8) });
  assert.match((await readPixels(save(dir, "cube.dds", cube))).unchecked, /several pictures/);
  assert.match((await readPixels(save(dir, "normal.dds", makeDds({ width: 4, height: 4, code: "ATI2", body: Buffer.alloc(16) })))).unchecked, /certainty/);
  const rgbaDx10 = Buffer.alloc(20 + 64);
  rgbaDx10.writeUInt32LE(28);
  rgbaDx10.writeUInt32LE(3, 4);
  rgbaDx10.writeUInt32LE(1, 12);
  assert.match((await readPixels(save(dir, "plain.dds", makeDds({ width: 4, height: 4, code: "DX10", body: rgbaDx10 })))).unchecked, /certainty/);
  assert.match((await readPixels(save(dir, "a.ktx2", bytes(KTX2_HEAD)))).unchecked, /KTX2/);
  assert.match((await readPixels(save(dir, "a.tga", makeTga({ width: 2, height: 2, depth: 32 })))).unchecked, /transparency/);
  const print = Buffer.from("ffd8ffc00014080005000704011100021100031100041100ffd9", "hex");
  assert.match((await readPixels(save(dir, "print.jpg", print))).unchecked, /CMYK/);
  // Photoshop can leave the finished picture out. It says so in part 1057 of its notes.
  const psd = (channels, hasPicture) => Buffer.from(`384250530001000000000000000${channels}000000050000000700080003000000000000001238${"42494d"}0421000000000005000000010${hasPicture}00`, "hex");
  assert.match((await readPixels(save(dir, "layers.psd", psd(3, 0)))).unchecked, /without a finished picture/);
  assert.doesNotMatch((await readPixels(save(dir, "whole.psd", psd(3, 1)))).unchecked, /finished picture/);
  assert.match((await readPixels(save(dir, "clear.psd", psd(4, 1)))).unchecked, /transparency/);
  const jpg = bytes(JPG);
  assert.match((await readPixels(save(dir, "cut.jpg", jpg.subarray(0, -2)))).unchecked, /cut short/);
});

test("damaged files do not get past ffmpeg", needsFfmpeg, async (t) => {
  const dir = tempDir(t);
  const jpg = bytes(JPG);
  const broken = Buffer.concat([jpg.subarray(0, -12), Buffer.from([0xff, 0xd9])]);
  assert.ok((await readPixels(save(dir, "a.jpg", broken))).unchecked);
  const opus = bytes(OPUS);
  opus[opus.length - 50] ^= 0x55;
  assert.ok((await measureLoudness(save(dir, "a.ogg", opus))).unchecked);
  const mp3 = bytes(MP3);
  // It ends between two frames, so only the count in its first frame shows that something is missing.
  const frames = [...mp3.keys()].filter((at) => mp3[at] === 0xff && mp3[at + 1] === 0xf3);
  assert.match((await measureLoudness(save(dir, "a.mp3", mp3.subarray(0, frames[4])))).unchecked, /header says/);
});

// ---- Files that are cut short, or that ffmpeg would show with other colours without saying so

/** `jpg` with a small JPEG preview inside, in the form that JFIF describes. */
function withPreview(jpg) {
  const preview = Buffer.concat([Buffer.from("ffe00000", "hex"), Buffer.from("JFXX\0\x10"), bytes(JPG)]);
  preview.writeUInt16BE(preview.length - 2, 2);
  return Buffer.concat([jpg.subarray(0, 2), preview, jpg.subarray(2)]);
}

test("a JPEG must reach its own end, not only that of the preview inside", async (t) => {
  const dir = tempDir(t);
  const whole = withPreview(bytes(JPG));
  const start = whole.length - bytes(JPG).length + 2;
  for (let length = start; length < whole.length; length++) {
    assert.match((await readPixels(save(dir, "cut.jpg", whole.subarray(0, length)))).unchecked, /cut short/, `${length} bytes`);
  }
  // Marks inside the data and at the edge of what Ludic reads at once are not the end.
  const long = (filling) => Buffer.concat([bytes(JPG).subarray(0, -2), filling]);
  for (const filling of [Buffer.alloc(600_001, Buffer.from([0xff, 0])), Buffer.alloc(600_000, 0xff), Buffer.alloc(600_000, Buffer.from([7, 0xff, 0xd3]))]) {
    assert.match((await readPixels(save(dir, "long.jpg", long(filling)))).unchecked, /cut short/);
  }
});

test("a JPEG may have other data after its end, as when a phone adds a video", async (t) => {
  const dir = tempDir(t);
  const whole = withPreview(bytes(JPG));
  for (const extra of [0, 1000, 70_000, 600_000]) {
    const { unchecked = "", width } = await readPixels(save(dir, "video.jpg", Buffer.concat([whole, Buffer.alloc(extra, 65)])));
    if (ffmpeg) assert.deepEqual([unchecked, width], ["", 7], `${extra} more bytes`);
    else assert.match(unchecked, /needs ffmpeg/);
  }
});

/** A GIF with one picture. Its data is split into blocks of 3 bytes. */
function makeGif(width, height, colours) {
  // A code to start over comes before every pixel, so that all codes have 3 bits.
  const bits = [...colours.flatMap((v) => [4, v]), 5].map((code) => [code & 1, (code >> 1) & 1, code >> 2]).flat();
  const data = Array.from({ length: Math.ceil(bits.length / 8) }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((sum, bit, k) => sum + (bit << k), 0));
  const blocks = [];
  for (let i = 0; i < data.length; i += 3) blocks.push(Math.min(3, data.length - i), ...data.slice(i, i + 3));
  const palette = [255, 0, 0, 0, 255, 0, 0, 0, 255, 9, 9, 9];
  const head = [...Buffer.from("GIF89a"), width, 0, height, 0, 0x81, 0, 0, ...palette];
  const note = [0x21, 0xfe, 2, 0x2c, 0x3b, 0];
  return Buffer.from([...head, ...note, 0x2c, 0, 0, 0, 0, width, 0, height, 0, 0, 2, ...blocks, 0, 0x3b]);
}

test("a GIF whose picture is cut short is unchecked", async (t) => {
  const dir = tempDir(t);
  const whole = makeGif(4, 6, Array.from({ length: 24 }, (_, i) => (i * 3) % 4));
  for (let length = 14; length < whole.length - 1; length++) {
    assert.match((await readPixels(save(dir, "cut.gif", whole.subarray(0, length)))).unchecked, /cut short/, `${length} bytes`);
  }
  if (!ffmpeg) return;
  // Only the mark after the last picture is missing from the second file.
  for (const data of [whole, whole.subarray(0, -1)]) {
    const { rgba, unchecked } = await readPixels(save(dir, "a.gif", data));
    assert.deepEqual([unchecked, ...(rgba || []).slice(0, 16)], [undefined, 255, 0, 0, 255, 9, 9, 9, 255, 0, 0, 255, 255, 0, 255, 0, 255]);
  }
});

/** A run-length TGA, or one with a palette when `map` is given. */
function makePackedTga({ width, packets, map = null, first = 0, type = map ? 9 : 10 }) {
  const head = Buffer.alloc(18);
  head[1] = map ? 1 : 0;
  head[2] = type;
  head.writeUInt16LE(first, 3);
  head.writeUInt16LE(map ? map.length / 3 : 0, 5);
  head[7] = map ? 24 : 0;
  head.writeUInt16LE(width, 12);
  head.writeUInt16LE(1, 14);
  head[16] = map ? 8 : 24;
  head[17] = 0x20;
  return Buffer.concat([head, Buffer.from(map || []), Buffer.from(packets)]);
}

/** A Photoshop file without layers. `rows` holds the data of each row of each channel. */
function makePsd({ width, height, channels, depth, packed = false, rows }) {
  const head = Buffer.alloc(40);
  head.write("8BPS");
  head.writeUInt16BE(1, 4);
  head.writeUInt16BE(channels, 12);
  head.writeUInt32BE(height, 14);
  head.writeUInt32BE(width, 18);
  head.writeUInt16BE(depth, 22);
  head.writeUInt16BE(channels === 3 ? 3 : 1, 24);
  head[39] = packed ? 1 : 0;
  const sizes = Buffer.alloc(packed ? rows.length * 2 : 0);
  if (packed) rows.forEach((row, i) => sizes.writeUInt16BE(row.length, i * 2));
  return Buffer.concat([head, sizes, ...rows]);
}

test("a TGA or Photoshop file that is cut short is unchecked", async (t) => {
  const dir = tempDir(t);
  const pixels = Array.from({ length: 24 }, (_, i) => i + 1);
  const raw = [[1, 2], [3, 4], [5, 6], [7, 8], [9, 10], [11, 12]].map((row) => Buffer.from(row));
  const files = {
    "one packet.tga": [makePackedTga({ width: 8, packets: [7, ...pixels] }), 19],
    "two packets.tga": [makePackedTga({ width: 8, packets: [0x84, 1, 2, 3, 2, ...pixels.slice(0, 9)] }), 19],
    "plain.psd": [makePsd({ width: 2, height: 2, channels: 3, depth: 8, rows: raw }), 30],
    "packed.psd": [makePsd({ width: 2, height: 2, channels: 3, depth: 8, packed: true, rows: raw.map((row) => Buffer.from([1, ...row])) }), 30],
    "plain 16.psd": [makePsd({ width: 2, height: 1, channels: 1, depth: 16, rows: [Buffer.from([1, 1, 2, 2])] }), 30],
  };
  for (const [name, [whole, from]] of Object.entries(files)) {
    for (let length = from; length < whole.length; length++) {
      assert.match((await readPixels(save(dir, name, whole.subarray(0, length)))).unchecked, /cut short/, `${name}, ${length} bytes`);
    }
    if (ffmpeg) assert.equal((await readPixels(save(dir, name, whole))).unchecked, undefined, name);
  }
});

test("a PNG with a damaged name for its transparency is unchecked", async (t) => {
  useFfmpeg(t, "off");
  const dir = tempDir(t);
  const before = Buffer.concat([PNG_MARK, headerChunk({ width: 1, height: 1, depth: 8, colour: 3 }), chunk("PLTE", Buffer.from([255, 0, 0]))]);
  const after = Buffer.concat([chunk("IDAT", zlib.deflateSync(Buffer.from([0, 0]))), chunk("IEND")]);
  const read = (part) => readPixels(save(dir, "a.png", Buffer.concat([before, part, after])));
  const see = chunk("tRNS", Buffer.from([0]));
  assert.deepEqual([...(await read(see)).rgba], [255, 0, 0, 0]);
  for (let bit = 0; bit < 32; bit++) {
    const flipped = Buffer.from(see);
    flipped[4 + (bit >> 3)] ^= 1 << (bit & 7);
    const result = await read(flipped);
    assert.equal(result.rgba, undefined, flipped.toString("latin1", 4, 8));
    assert.match(result.unchecked, /checksum|not in the PNG standard/);
  }
  // Other parts may be long.
  assert.deepEqual([...(await read(Buffer.concat([chunk("iTXt", Buffer.alloc(200_000, 65)), see]))).rgba], [255, 0, 0, 0]);
});

test("16-bit Photoshop colours are rounded to the nearest 8-bit value", needsFfmpeg, async (t) => {
  const dir = tempDir(t);
  // Every 16-bit value once, and other values in the other channels.
  const values = Array.from({ length: 65536 }, (_, i) => [i, 65535 - i, (i * 257) & 65535]);
  const rows = [0, 1, 2].flatMap((c) => Array.from({ length: 256 }, (_, y) => {
    const row = Buffer.alloc(512);
    for (let x = 0; x < 256; x++) row.writeUInt16BE(values[y * 256 + x][c], x * 2);
    return row;
  }));
  const expected = values.flatMap((pixel) => [...pixel.map((v) => Math.round(v / 257)), 255]);
  const colour = await readPixels(save(dir, "a.psd", makePsd({ width: 256, height: 256, channels: 3, depth: 16, rows })));
  assert.equal(colour.unchecked, undefined);
  assert.ok(Buffer.from(colour.rgba).equals(Buffer.from(expected)));
  const grey = await readPixels(save(dir, "g.psd", makePsd({ width: 256, height: 256, channels: 1, depth: 16, rows: rows.slice(0, 256) })));
  assert.equal(grey.unchecked, undefined);
  assert.ok(grey.rgba.every((v, i) => v === (i % 4 === 3 ? 255 : Math.round((i >> 2) / 257))));
});

/** A BMP of one row. With `masks` it says which bits hold each colour. */
function makeBmp({ width, bits, data, masks = null, palette = [] }) {
  const size = masks ? 108 : 40;
  const start = 14 + size + palette.length;
  const head = Buffer.alloc(14 + size);
  head.write("BM");
  head.writeUInt32LE(start + data.length, 2);
  head.writeUInt32LE(start, 10);
  head.writeUInt32LE(size, 14);
  head.writeInt32LE(width, 18);
  head.writeInt32LE(1, 22);
  head.writeUInt16LE(1, 26);
  head.writeUInt16LE(bits, 28);
  head.writeUInt32LE(masks ? 3 : 0, 30);
  head.writeUInt32LE(palette.length / 4, 46);
  (masks || []).forEach((mask, i) => head.writeUInt32LE(mask, 54 + i * 4));
  return Buffer.concat([head, Buffer.from(palette), Buffer.from(data)]);
}

test("a 16-bit BMP is only read when its colours are certain", async (t) => {
  const dir = tempDir(t);
  const read = (masks, data) => readPixels(save(dir, "a.bmp", makeBmp({ width: 2, bits: 16, data, masks })));
  for (const masks of [[0xf00, 0xf0, 0xf, 0xf000], [0xf00, 0xf0, 0xf, 0], [0x7c00, 0x3e0, 0x1f, 0x8000], [0x1f, 0x7e0, 0xf800, 0]]) {
    assert.match((await read(masks, [0xff, 0xff, 0x23, 0x01])).unchecked, /certainty/, masks.join());
  }
  if (!ffmpeg) return;
  assert.deepEqual([...(await read([0xf800, 0x7e0, 0x1f, 0], [0xff, 0xff, 0x0a, 0xf8])).rgba], [255, 255, 255, 255, 255, 0, 82, 255]);
  assert.deepEqual([...(await read([0x7c00, 0x3e0, 0x1f, 0], [0xff, 0x7f, 0x0a, 0x7c])).rgba], [255, 255, 255, 255, 255, 0, 82, 255]);
  assert.deepEqual([...(await read(null, [0xff, 0x7f, 0x0a, 0x7c])).rgba], [255, 255, 255, 255, 255, 0, 82, 255]);
});

test("the unused fourth number of a 32-bit BMP is not taken for transparency", needsFfmpeg, async (t) => {
  const dir = tempDir(t);
  const read = (fourth, masks) => readPixels(save(dir, "a.bmp", makeBmp({ width: 2, bits: 32, masks, data: [1, 2, 3, fourth[0], 4, 5, 6, fourth[1]] })));
  assert.match((await read([0x80, 0])).unchecked, /fourth number/);
  assert.match((await read([255, 0])).unchecked, /fourth number/);
  for (const same of [0, 255]) assert.deepEqual([...(await read([same, same])).rgba], [3, 2, 1, 255, 6, 5, 4, 255]);
  // Here the header says that it is transparency.
  assert.deepEqual([...(await read([0x80, 0], [0xff0000, 0xff00, 0xff, 0xff000000])).rgba], [3, 2, 1, 128, 6, 5, 4, 0]);
});

test("a colour outside the palette of a BMP or TGA is unchecked", needsFfmpeg, async (t) => {
  const dir = tempDir(t);
  const palette = [1, 2, 3, 0, 4, 5, 6, 0];
  const bmp = (data) => readPixels(save(dir, "a.bmp", makeBmp({ width: 4, bits: 8, palette, data })));
  assert.deepEqual([...(await bmp([0, 1, 1, 0])).rgba], [3, 2, 1, 255, 6, 5, 4, 255, 6, 5, 4, 255, 3, 2, 1, 255]);
  assert.match((await bmp([0, 1, 9, 200])).unchecked, /not in its palette/);
  const map = [1, 2, 3, 4, 5, 6];
  for (const type of [1, 9]) {
    const tga = (first, ...pixels) => readPixels(save(dir, "a.tga", makePackedTga({ width: 2, map, first, type, packets: type === 9 ? [1, ...pixels] : pixels })));
    assert.deepEqual([...(await tga(10, 10, 11)).rgba], [3, 2, 1, 255, 6, 5, 4, 255]);
    for (const pixels of [[0, 0, 200], [0, 0, 2], [10, 10, 9]]) assert.match((await tga(...pixels)).unchecked, /not in its palette/, pixels.join());
  }
});

test("a DDS with a normal map or GIMP's special colours is unchecked", async (t) => {
  const dir = tempDir(t);
  const block = Buffer.from("ff0000000000000000f81f00e4e4e4e4", "hex");
  const plain = makeDds({ width: 4, height: 4, code: "DXT5", body: block });
  const normal = Buffer.from(plain);
  normal.writeUInt32LE(0x80000004, 80);
  assert.match((await readPixels(save(dir, "normal.dds", normal))).unchecked, /normal map/);
  for (const tag of ["YCG1", "YCG2", "AEXP"]) {
    const special = Buffer.from(plain);
    special.write(tag, 44);
    assert.match((await readPixels(save(dir, "gimp.dds", special))).unchecked, /special way/, tag);
  }
  if (ffmpeg) assert.deepEqual([...(await readPixels(save(dir, "plain.dds", plain))).rgba.slice(0, 8)], [255, 0, 0, 255, 0, 0, 255, 255]);
});

test("a JPEG with unusual sampling is unchecked", async (t) => {
  const dir = tempDir(t);
  const jpg = bytes(JPG);
  const frame = jpg.indexOf(Buffer.from("ffc00011080005000703", "hex"));
  assert.ok(frame > 0);
  const read = (samples) => {
    const data = Buffer.from(jpg);
    samples.forEach((v, i) => (data[frame + 11 + i * 3] = v));
    return readPixels(save(dir, "a.jpg", data));
  };
  for (const samples of [[0x41, 0x11, 0x11], [0x14, 0x11, 0x11], [0x22, 0x12, 0x11], [0x11, 0x22, 0x22], [0x31, 0x11, 0x11]]) {
    assert.match((await read(samples)).unchecked, /unusual size/, samples.join());
  }
  for (const samples of [[0x11, 0x11, 0x11], [0x22, 0x11, 0x11], [0x21, 0x11, 0x11], [0x12, 0x11, 0x11], [0x22, 0x21, 0x21]]) {
    assert.doesNotMatch((await read(samples)).unchecked || "", /unusual size/, samples.join());
  }
});

test("a picture that is too large for ffmpeg is not called damaged", needsFfmpeg, async (t) => {
  const dir = tempDir(t);
  const jpg = bytes(JPG);
  const frame = jpg.indexOf(Buffer.from("ffc00011080005000703", "hex"));
  jpg.writeUInt16BE(16384, frame + 5);
  jpg.writeUInt16BE(16384, frame + 7);
  assert.match((await readPixels(save(dir, "a.jpg", jpg))).unchecked, /^It is 16384 x 16384, which is more than ffmpeg can read\. Save it as PNG/);
});

test("an MP3 that ends inside a frame is unchecked", async (t) => {
  const dir = tempDir(t);
  const tagged = bytes(MP3);
  const untagged = tagged.subarray(10 + tagged[9]);
  // Without its first frame it does not say how long it is.
  const mp3 = untagged.subarray(untagged.indexOf(untagged.subarray(0, 2), 4));
  for (const missing of [1, 20, 35]) {
    assert.match((await measureLoudness(save(dir, "cut.mp3", mp3.subarray(0, -missing)))).unchecked, /cut short/, `${missing} bytes`);
  }
  if (!ffmpeg) return;
  const title = Buffer.alloc(128);
  title.write("TAGtitle");
  for (const data of [mp3, Buffer.concat([mp3, title])]) {
    const { unchecked, peak_db: peak } = await measureLoudness(save(dir, "a.mp3", data));
    assert.deepEqual([unchecked, Number.isFinite(peak)], [undefined, true]);
  }
});

/** Its length is left out, and its loudness is refused for `reason`. */
async function hasNoCertainLength(dir, name, data, reason) {
  const file = save(dir, "a.ogg", data);
  const info = readMediaInfo(file);
  assert.deepEqual([info.problem, info.seconds, info.format], [undefined, undefined, "ogg"], name);
  assert.match((await measureLoudness(file)).unchecked, reason, name);
}

test("an Ogg without the mark at its end is cut short", async (t) => {
  const dir = tempDir(t);
  const parts = [bytes(VORBIS_HEAD), vorbisPage(11000)];
  await hasNoCertainLength(dir, "Vorbis", Buffer.concat([...parts, vorbisPage(22050)]), /cut short/);
  const opus = bytes(OPUS);
  opus[opus.lastIndexOf("OggS") + 5] = 0;
  await hasNoCertainLength(dir, "Opus", opus, /cut short/);
  assert.equal(readMediaInfo(save(dir, "a.ogg", Buffer.concat([...parts, vorbisPage(22050, { flags: 4 })]))).seconds, 0.5);
});

test("an Ogg that holds several sounds or starts late does not give a wrong length", async (t) => {
  const dir = tempDir(t);
  await hasNoCertainLength(dir, "joined", Buffer.concat([vorbisFile(11000), vorbisFile(11000)]), /several sounds/);
  const late = [bytes(VORBIS_HEAD), vorbisPage(300_000), vorbisPage(311_000, { flags: 4 })];
  await hasNoCertainLength(dir, "late Vorbis", Buffer.concat(late), /does not start at its beginning/);
  // Its packets hold 260 ms.
  const opus = bytes(OPUS);
  opus.writeBigInt64LE(48000n, opus.lastIndexOf("OggS") + 6);
  await hasNoCertainLength(dir, "late Opus", opus, /does not start at its beginning/);
});

// ---- A stand-in for ffmpeg

function fakeFfmpeg(t, dir, code) {
  const script = save(dir, "fake-ffmpeg.cjs", code);
  const file = save(dir, "fake-ffmpeg", `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`);
  fs.chmodSync(file, 0o755);
  useFfmpeg(t, file);
  return file;
}

test("ffmpeg gets safe options and a time limit", onUnix, async (t) => {
  const dir = tempDir(t);
  const log = path.join(dir, "args.json");
  const jpg = save(dir, "-a.jpg", bytes(JPG));
  const fake = fakeFfmpeg(t, dir, `require("fs").writeFileSync(${JSON.stringify(log)}, JSON.stringify(process.argv.slice(2))); process.stdout.write(Buffer.alloc(140, 7));`);
  assert.equal(findFfmpeg(), fake);
  assert.equal((await readPixels(jpg)).rgba[139], 7);
  const args = JSON.parse(fs.readFileSync(log, "utf8"));
  const input = args.indexOf("-i");
  assert.ok(args.indexOf("-nostdin") >= 0 && args.indexOf("-nostdin") < input);
  const list = args.indexOf("-protocol_whitelist");
  assert.ok(list >= 0 && list < input);
  assert.equal(args[list + 1], "file,pipe");
  assert.equal(args[input + 1], `file:${jpg}`);
  assert.equal(args[args.indexOf("-f") + 1], "jpeg_pipe");

  fakeFfmpeg(t, dir, "setInterval(() => {}, 1000);");
  const began = Date.now();
  assert.match((await readPixels(jpg, { timeoutMs: 700 })).unchecked, /did not finish within 0.7 seconds/);
  assert.match((await measureLoudness(save(dir, "a.ogg", bytes(OPUS)), { timeoutMs: 700 })).unchecked, /did not finish/);
  assert.ok(Date.now() - began < 10_000);

  const answers = {
    "process.stdout.write(Buffer.alloc(139));": /another size/,
    "process.on('SIGPIPE', () => {}); setInterval(() => process.stdout.write(Buffer.alloc(100000)), 1);": /another size/,
    "process.stdout.write(Buffer.alloc(140)); console.error('[mjpeg @ 0x123] something is wrong');": /: something is wrong$/,
    "process.stdout.write(Buffer.alloc(140)); process.exitCode = 3;": /code 3/,
  };
  for (const [code, reason] of Object.entries(answers)) {
    fakeFfmpeg(t, dir, code);
    assert.match((await readPixels(jpg)).unchecked, reason, code);
  }
  fs.writeFileSync(fake, "#!/nothing/here\n");
  assert.match((await readPixels(jpg)).unchecked, /ffmpeg could not be started/);
  // Some systems run a text file as a script. In any case the picture is not to blame.
  fs.writeFileSync(fake, "not a program\n");
  assert.match((await readPixels(jpg)).unchecked, /^ffmpeg could not/);
});

test("ffmpeg is looked for on PATH, but not in relative folders", onUnix, (t) => {
  useFfmpeg(t, undefined);
  const dir = tempDir(t);
  const before = { path: process.env.PATH, folder: process.cwd() };
  t.after(() => {
    process.env.PATH = before.path;
    process.chdir(before.folder);
  });
  const file = save(dir, "ffmpeg", "#!/bin/sh\n");
  process.env.PATH = `/nothing${path.delimiter}${dir}`;
  assert.equal(findFfmpeg(), null);
  fs.chmodSync(file, 0o755);
  assert.equal(findFfmpeg(), file);
  process.chdir(dir);
  process.env.PATH = ".";
  assert.equal(findFfmpeg(), null);
});

// ---- Loudness

test("the standard's calibration tone measures -23 LUFS at every rate and sample type", async (t) => {
  useFfmpeg(t, "off");
  const dir = tempDir(t);
  const measure = async (seconds, options, ...tracks) => measureLoudness(save(dir, "a.wav", makeWav(play(seconds, options.rate, ...tracks), options)));
  for (const rate of [16000, 22050, 24000, 32000, 44100, 48000, 96000, 192000]) {
    const tone = sine(997, -23, rate);
    const stereo = await measure(1.5, { rate }, tone, tone);
    near(stereo.lufs, -23, 0.1, `${rate} Hz`);
    near(stereo.peak_db, -23, 0.1);
    assert.deepEqual([stereo.seconds, stereo.reader, stereo.short], [1.5, "ludic", undefined]);
  }
  const rate = 48000;
  const tone = sine(997, -23, rate);
  // One channel has half the energy of two.
  near((await measure(1, { rate }, tone)).lufs, -26.01, 0.1);
  // The filters follow the standard less exactly at low rates.
  for (const low of [8000, 11025]) {
    const tone = sine(997, -23, low);
    near((await measure(1.5, { rate: low }, tone, tone)).lufs, -23, 0.25, `${low} Hz`);
  }
  for (const type of [{ bits: 8 }, { bits: 24 }, { bits: 32 }, { bits: 32, float: true }, { bits: 64, float: true }, { bits: 24, mask: 3 }, { bits: 32, float: true, mask: 3 }]) {
    near((await measure(1, { rate, ...type }, tone, tone)).lufs, -23, 0.1, JSON.stringify(type));
  }
});

test("the filters match the numbers that the standard prints for 48 kHz, and act alike at 44.1 kHz", () => {
  const printed = [
    [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585],
    [1, -2, 1, -1.99004745483398, 0.99007225036621],
  ];
  kWeighting(48000).forEach((stage, i) => stage.forEach((v, k) => near(v, printed[i][k], 1e-8)));
  const gain = (rate, hertz) => {
    const w = (2 * Math.PI * hertz) / rate;
    const size = (c0, c1, c2) => Math.hypot(c0 + c1 * Math.cos(w) + c2 * Math.cos(2 * w), c1 * Math.sin(w) + c2 * Math.sin(2 * w));
    return kWeighting(rate).reduce((sum, [b0, b1, b2, a1, a2]) => sum + 20 * Math.log10(size(b0, b1, b2) / size(1, a1, a2)), 0);
  };
  for (const hertz of [20, 40, 100, 500, 997, 1700, 3000, 8000, 15000]) near(gain(44100, hertz), gain(48000, hertz), 0.03, `${hertz} Hz`);
});

const SIGNALS = {
  "997 Hz": (rate) => sine(997, -20, rate),
  "60 Hz": (rate) => sine(60, -12, rate),
  "8 kHz": (rate) => sine(8000, -25, rate),
  noise: (rate, next) => () => (next() - 0.5) * 0.4,
  "a loud start and a long quiet end": (rate, next) => (i) => (next() - 0.5) * (i < rate ? 0.8 : 0.02),
  "shots with silence between": (rate, next) => (i) => (i % rate < rate * 0.3 ? (next() - 0.5) * Math.exp((-i % rate) / (rate * 0.1)) : 0),
  "a rising tone": (rate) => (i) => 0.3 * Math.sin((2 * Math.PI * i * (50 + (i / rate) * 900)) / rate),
};

test("loudness agrees with ffmpeg", needsFfmpeg, async (t) => {
  const dir = tempDir(t);
  for (const rate of [44100, 48000]) {
    for (const [name, make] of Object.entries(SIGNALS)) {
      for (const channels of [1, 2]) {
        const tracks = [make(rate, random(3)), (i) => 0.4 * second(i)].slice(0, channels);
        const second = make(rate, random(4));
        const file = save(dir, "a.wav", makeWav(play(4.05, rate, ...tracks), { rate, bits: 24 }));
        const ours = await measureLoudness(file);
        const out = execFileSync(ffmpeg, ["-nostdin", "-loglevel", "error", "-i", file, "-af", "ebur128=metadata=1:framelog=quiet:peak=sample,ametadata=print:file=-", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 });
        const last = (key) => Number([...out.matchAll(new RegExp(`${key}=(\\S+)`, "g"))].pop()[1]);
        near(ours.lufs, last("lavfi.r128.I"), 0.1, `${name}, ${rate} Hz, ${channels} channels:`);
        assert.equal(ours.reader, "ludic");
      }
    }
  }
});

test("loudness at low sample rates is close to ffmpeg's", needsFfmpeg, async (t) => {
  const dir = tempDir(t);
  for (const rate of [8000, 11025]) {
    for (const name of ["997 Hz", "60 Hz", "noise", "a loud start and a long quiet end"]) {
      const file = save(dir, "a.wav", makeWav(play(4.05, rate, SIGNALS[name](rate, random(3))), { rate, bits: 24 }));
      const out = execFileSync(ffmpeg, ["-nostdin", "-loglevel", "error", "-i", file, "-af", "ebur128=metadata=1:framelog=quiet,ametadata=print:file=-", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 });
      const theirs = Number([...out.matchAll(/lavfi\.r128\.I=(\S+)/g)].pop()[1]);
      // ffmpeg's own filters are a little louder at low rates. Ludic's give the same as a copy of the sound at 48 kHz.
      near((await measureLoudness(file)).lufs, theirs, 0.35, `${name}, ${rate} Hz:`);
    }
  }
});

test("quiet parts are left out of the loudness", async (t) => {
  useFfmpeg(t, "off");
  const dir = tempDir(t);
  const rate = 48000;
  const tone = sine(997, -23, rate);
  const measure = async (track) => (await measureLoudness(save(dir, "a.wav", makeWav(play(12, rate, track, track), { rate, bits: 24 })))).lufs;
  // Below -70 LUFS nothing counts.
  near(await measure((i) => (i < rate * 6 ? tone(i) : 0)), -23, 0.2);
  // Nor does what is 10 LU quieter than the rest. Without that gate this would be about 3 lower.
  near(await measure((i) => tone(i) * (i < rate * 6 ? 1 : fullScale(-25))), -23, 0.2);
  // At 5 LU quieter it does count.
  near(await measure((i) => tone(i) * (i < rate * 6 ? 1 : fullScale(-5))), -23 + 10 * Math.log10((1 + fullScale(-10)) / 2), 0.1);
});

test("short sounds, silence and surround", async (t) => {
  useFfmpeg(t, "off");
  const dir = tempDir(t);
  const rate = 48000;
  const tone = sine(997, -23, rate);
  const silent = () => 0;
  const measure = async (seconds, options, ...tracks) => measureLoudness(save(dir, "a.wav", makeWav(play(seconds, rate, ...tracks), { rate, ...options })));

  const short = await measure(0.2, {}, tone, tone);
  near(short.lufs, -23, 0.1);
  assert.equal(short.short, true);
  assert.equal((await measure(0.399, {}, tone)).short, true);
  assert.equal((await measure(0.4, {}, tone)).short, undefined);
  assert.deepEqual(await measure(1, {}, silent), { lufs: null, peak_db: null, seconds: 1, reader: "ludic" });
  assert.deepEqual(await measure(0.1, {}, silent), { lufs: null, peak_db: null, seconds: 0.1, short: true, reader: "ludic" });
  assert.equal((await measure(1, { bits: 8 }, () => -1)).peak_db, 0);

  const front = (await measure(1, { mask: 0x3f }, tone, silent, silent, silent, silent, silent)).lufs;
  const only = async (index, mask) => (await measure(1, { mask }, ...Array.from({ length: mask === 0x63f ? 8 : 6 }, (_, c) => (c === index ? tone : silent)))).lufs;
  assert.equal(await only(3, 0x3f), null);
  for (const [index, mask] of [[4, 0x3f], [5, 0x60f], [6, 0x63f]]) near((await only(index, mask)) - front, 10 * Math.log10(1.41), 0.011);
  near((await only(4, 0x63f)) - front, 0, 0.011);
  // One channel can be for the left, right or middle speaker.
  for (const mask of [1, 2, 4]) near((await measure(1, { mask }, tone)).lufs, -26.01, 0.1, `mask ${mask}`);
  for (const mask of [0, 0x33, undefined]) {
    assert.match((await measure(1, { mask }, tone, tone, tone, tone)).unchecked, /4 channels/);
  }
});

test("a sound that cannot be measured is unchecked", async (t) => {
  useFfmpeg(t, "off");
  const dir = tempDir(t);
  const measure = (data) => measureLoudness(save(dir, "a.wav", data));
  const float = { bits: 32, float: true };
  assert.match((await measure(makeWav([[0.1], [NaN], [0.2]], float))).unchecked, /not usable numbers/);
  assert.match((await measure(makeWav([[0.1], [-Infinity]], float))).unchecked, /not usable numbers/);
  assert.match((await measure(makeWav([[0.1]], { rate: 4000 }))).unchecked, /4000 Hz/);
  assert.match((await measure(makeWav([[0.1], [0.2]]).subarray(0, -1))).unchecked, /cut short/);
  const compressed = makeWav([[0.1], [0.2]]);
  compressed.writeUInt16LE(2, 20);
  assert.match((await measure(compressed)).unchecked, /this kind of WAV/);
});

test("sound that ffmpeg unpacks is measured like a WAV file", needsFfmpeg, async (t) => {
  const dir = tempDir(t);
  const rate = 44100;
  const wav = save(dir, "a.wav", makeWav(play(2, rate, sine(440, -18, rate), sine(3000, -30, rate)), { rate }));
  const flac = path.join(dir, "a.flac");
  execFileSync(ffmpeg, ["-nostdin", "-loglevel", "error", "-i", wav, "-c:a", "flac", flac]);
  assert.deepEqual(await measureLoudness(flac), { ...(await measureLoudness(wav)), reader: "ffmpeg" });
  const short = await measureLoudness(save(dir, "a.mp3", bytes(MP3)));
  assert.deepEqual([short.unchecked, short.short, short.seconds], [undefined, true, 0.25]);
});
