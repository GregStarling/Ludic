/**
 * Reads pictures and sounds, so Ludic can check them against a project's palette and loudness target.
 * PNG and WAV are read here; other formats need the user's own copy of ffmpeg. A file that cannot be
 * read with certainty is "unchecked", because a wrong number is worse than none.
 */

import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { GROUP_OPTIONS, watchGroup } from "./child-group.mjs";
import { MAX_PARTS, MediaError, mp3Frame, readHeader, readMediaInfo, tooManyParts, withInput } from "./media-headers.mjs";
import { decodePng } from "./media-png.mjs";
import { pipedWavMeter, soundMeter } from "./media-sound.mjs";

export { readMediaInfo };

const MAX_SIDE = 16384;
const TIME_LIMIT_MS = 2 * 60_000;
const PIECE_BYTES = 256 * 1024;
/** Lets a server answer other requests while a long file is read. */
const pause = () => new Promise((resolve) => setImmediate(resolve));

// The format is always named, so ffmpeg never guesses that a crafted file is a playlist of other files.
const PICTURE_INPUT = {
  jpg: ["-f", "jpeg_pipe"],
  gif: ["-f", "gif"],
  webp: ["-f", "webp_pipe"],
  bmp: ["-f", "bmp_pipe"],
  psd: ["-f", "psd_pipe"],
  dds: ["-f", "dds_pipe"],
  // "none" stops ffmpeg from reading %03d in a name as a numbered series.
  tga: ["-f", "image2", "-pattern_type", "none", "-c:v", "targa"],
};
const SOUND_INPUT = { wav: ["-f", "wav"], ogg: ["-f", "ogg"], mp3: ["-f", "mp3"], flac: ["-f", "flac"] };

function isProgram(file) {
  try {
    fs.accessSync(file, fs.constants.X_OK);
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

/** The path of ffmpeg, or null. LUDIC_FFMPEG can give a path, or "off" to never use it. */
export function findFfmpeg() {
  const wanted = process.env.LUDIC_FFMPEG;
  if (wanted === "off") return null;
  if (wanted) return isProgram(wanted) ? path.resolve(wanted) : null;
  const name = process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg";
  // Relative folders are skipped, because a downloaded project could hold its own "ffmpeg".
  const folders = (process.env.PATH || "").split(path.delimiter).filter((dir) => path.isAbsolute(dir));
  return folders.map((dir) => path.join(dir, name)).find(isProgram) || null;
}

function needFfmpeg(what) {
  const program = findFfmpeg();
  if (program) return program;
  const wanted = process.env.LUDIC_FFMPEG;
  if (wanted === "off") throw new MediaError(`Ludic needs ffmpeg to read ${what}, and LUDIC_FFMPEG is set to "off".`);
  if (wanted) throw new MediaError(`Ludic needs ffmpeg to read ${what}, and LUDIC_FFMPEG names a program that is not there: ${wanted}.`);
  throw new MediaError(`Ludic needs ffmpeg to read ${what}, and it was not found. Install it, or say where it is with LUDIC_FFMPEG.`);
}

/** Runs ffmpeg on one file and passes what it writes to `take`. Any complaint from ffmpeg counts as a failure. */
async function runFfmpeg(program, file, inputOptions, outputOptions, timeoutMs, take) {
  const args = [
    "-nostdin", "-hide_banner", "-loglevel", "error", "-xerror",
    "-protocol_whitelist", "file,pipe", "-err_detect", "crccheck+bitstream+buffer+explode",
    ...inputOptions, "-i", `file:${path.resolve(file)}`, ...outputOptions, "pipe:1",
  ];
  const notStarted = (error) => new MediaError(`ffmpeg could not be started (${error.code}): ${program}`);
  let child;
  try {
    child = spawn(program, args, { stdio: ["ignore", "pipe", "pipe"], ...GROUP_OPTIONS });
  } catch (error) {
    throw notStarted(error);
  }
  const group = watchGroup(child);
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    group.stop();
  }, timeoutMs);
  let complaints = "";
  let startFault = null;
  child.stderr.on("data", (data) => (complaints = (complaints + data).slice(0, 2000)));
  const ended = new Promise((resolve) => {
    child.on("error", (error) => {
      if (!child.pid) startFault = notStarted(error);
      resolve(error.message);
    });
    child.on("close", (code) => resolve(code === 0 ? "" : `it stopped with code ${code}`));
  });
  let fault = null;
  try {
    for await (const piece of child.stdout) take(piece);
  } catch (error) {
    fault = error;
    group.stop();
  }
  const failure = await ended;
  clearTimeout(timer);
  group.release();
  if (startFault) throw startFault;
  if (timedOut) throw new MediaError(`ffmpeg did not finish within ${timeoutMs / 1000} seconds.`);
  if (fault instanceof MediaError) throw fault;
  // Its messages start with names like "[mjpeg @ 0x9f1014e00]", which differ in every run.
  const reason = complaints.trim().split("\n")[0].replace(/^(\[[^\]]*\] *)+/, "") || failure || fault?.message;
  // ffmpeg's own limit is a little under 16384 x 16384, and it calls larger pictures "invalid".
  const tooLarge = /^Picture size (\d+)x(\d+) is invalid/.exec(reason);
  if (tooLarge) throw new MediaError(`It is ${tooLarge[1]} x ${tooLarge[2]}, which is more than ffmpeg can read. Save it as PNG, which Ludic reads itself.`);
  if (reason) throw new MediaError(`ffmpeg could not read all of it: ${reason}`);
}

const DDS_CODES = ["DXT1", "DXT3", "DXT5"];
// BC1, BC2, BC3 and BC7. Uncompressed formats are left out, because ffmpeg 8.1 swaps their red and blue.
const DDS_DXGI = [71, 72, 74, 75, 77, 78, 98, 99];
const DDS_MASKS = ["32,16711680,65280,255,4278190080", "32,255,65280,16711680,4278190080"];
// 5, 6 and 5 bits for red, green and blue, or 5 each. ffmpeg shows 4 bits too dark and ignores transparency in 16 bits.
const BMP_16_MASKS = ["63488,2016,31", "31744,992,31"];

/** True when ffmpeg enlarges the colours of a JPEG as libjpeg does: at most by two, and both colours alike. */
function hasUsualSampling([light, blue, red]) {
  if (light === undefined || blue === undefined) return true;
  const times = (a, b) => [1, 2].includes(a / b);
  return blue === red && times(light >> 4, blue >> 4) && times(light & 15, blue & 15);
}

/** Kinds of picture whose colours ffmpeg may show differently from the game or the paint program. */
function doubtAbout(format, d) {
  if (format === "aseprite") return "Ludic knows the size of Aseprite files, but not their colours. Look at it yourself, or export it as a PNG and check that.";
  if (format === "ktx2") return "ffmpeg cannot read KTX2 textures. Check the picture it was made from.";
  if (format === "jpg" && (d.depth !== 8 || ![1, 3].includes(d.channels) || d.kind > 0xc2)) {
    return "It is an unusual JPEG, such as one for print (CMYK), and its colours cannot be read with certainty.";
  }
  if (format === "jpg" && !hasUsualSampling(d.samples)) {
    return "It is a JPEG whose colours are stored at an unusual size, such as 4:1:1. Programs show those differently.";
  }
  if (format === "bmp" && d.depth === 16 && d.masks && !BMP_16_MASKS.includes(d.masks.join().replace(/^(\d+,\d+,\d+),0$/, "$1"))) {
    return "It is a 16-bit BMP in a format whose colours cannot be read with certainty.";
  }
  if (format === "webp" && d.animated) return "It is an animated WebP, which Ludic does not read.";
  if (format === "tga") {
    const isPlain = d.mapped ? d.depth === 8 && d.mapDepth === 24 : d.depth === 24 || (d.depth === 8 && !d.alphaBits) || (d.depth === 32 && d.alphaBits === 8);
    if (!isPlain) return "It is a TGA with an unusual number of bits, or with transparency that its header does not describe.";
  }
  if (format === "psd") {
    const channels = { 1: 1, 2: 1, 3: 3 }[d.mode];
    if (d.version !== 1 || ![8, 16].includes(d.depth) || !channels) return "It is a Photoshop file in a colour mode or size that Ludic does not read.";
    if (d.channels !== channels) return "It is a Photoshop file with transparency or extra channels, which changes its stored colours. Export it as PNG.";
    if (!d.hasPicture) return "It is a Photoshop file saved without a finished picture inside. Export it as PNG.";
  }
  if (format === "dds") {
    if (d.isSpecial) return "It is a DDS that holds a normal map, or colours stored in a special way.";
    if (d.shape) return "It is a DDS with several pictures, such as a cube map.";
    const isKnown = d.code === "DX10" ? d.flat && DDS_DXGI.includes(d.dxgi) : d.code ? DDS_CODES.includes(d.code) : DDS_MASKS.includes(d.masks.join());
    if (!isKnown) return "It is a DDS in a format whose colours cannot be read with certainty.";
  }
  return null;
}

// ffmpeg does not always notice that the end of a file is missing. The checks below follow each format to the end of
// its picture or sound. input.read() throws "cut short" when the file ends before that.

/** The position of the next marker after the packed data of a JPEG. */
async function afterScan(input, from) {
  for (let at = from; ; await pause()) {
    const piece = input.read(at, Math.max(2, Math.min(PIECE_BYTES, input.size - at)));
    let i = piece.indexOf(0xff);
    while (i >= 0 && i < piece.length - 1) {
      const next = piece[i + 1];
      const isData = next === 0 || (next >= 0xd0 && next <= 0xd7);
      if (!isData && next !== 0xff) return at + i;
      i = piece.indexOf(0xff, i + (isData ? 2 : 1));
    }
    at += i < 0 ? piece.length : i;
  }
}

/** The end mark of a small preview inside the file does not count. Some programs add their own data after the real one. */
async function checkJpegEnd(input) {
  let at = 2;
  for (let parts = 0; parts < MAX_PARTS; parts++) {
    const [mark, marker] = input.read(at, 2);
    if (mark !== 0xff) throw new MediaError("Its JPEG data is damaged.");
    if (marker === 0xd9) return;
    if (marker === 0xff) at += 1;
    else if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) at += 2;
    else {
      at += 2 + input.read(at + 2, 2).readUInt16BE(0);
      if (marker === 0xda) at = await afterScan(input, at);
    }
  }
  throw tooManyParts();
}

/** Only the first picture of an animation is read, so only that one must be whole. */
async function checkGifEnd(input) {
  const paletteBytes = (flags) => (flags & 128 ? 3 * 2 ** ((flags & 7) + 1) : 0);
  let blocks = 0;
  async function afterBlocks(from) {
    for (let at = from; ; ) {
      const [size] = input.read(at, 1);
      at += 1 + size;
      if (!size) return at;
      if (++blocks % 100_000 === 0) await pause();
    }
  }
  let at = 13 + paletteBytes(input.read(10, 1)[0]);
  for (let parts = 0; parts < MAX_PARTS; parts++) {
    const [kind] = input.read(at, 1);
    if (kind === 0x2c) {
      await afterBlocks(at + 11 + paletteBytes(input.read(at + 9, 1)[0]));
      return;
    }
    if (kind !== 0x21) throw new MediaError("Its GIF data is damaged, or it holds no picture.");
    at = await afterBlocks(at + 2);
  }
  throw tooManyParts();
}

async function checkTgaEnd(input, { packed, start, depth }, pixels) {
  if (!packed) return;
  const pixelBytes = Math.ceil(depth / 8);
  let at = start;
  for (let left = pixels; left > 0; await pause()) {
    const piece = input.read(at, Math.max(1, Math.min(PIECE_BYTES, input.size - at)));
    let i = 0;
    while (left > 0 && i < piece.length) {
      const count = (piece[i] & 127) + 1;
      // Either one pixel to repeat, or all of them.
      i += 1 + pixelBytes * (piece[i] & 128 ? 1 : count);
      left -= count;
    }
    at += i;
  }
  input.read(at, 0);
}

function checkPsdEnd(input, { channels, depth }, { width, height }) {
  let at = 26;
  for (let part = 0; part < 3; part++) at += 4 + input.read(at, 4).readUInt32BE(0);
  const packing = input.read(at, 2).readUInt16BE(0);
  const rows = height * channels;
  if (packing === 0) input.read(at + 2 + rows * width * (depth / 8) - 1, 1);
  if (packing !== 1) return;
  // The packed size of every row comes first.
  const sizes = input.read(at + 2, rows * 2);
  let bytes = 0;
  for (let i = 0; i < sizes.length; i += 2) bytes += sizes.readUInt16BE(i);
  input.read(at + 2 + sizes.length + bytes, 0);
}

/** An MP3 has no mark at its end, so this only finds a last frame that is not whole. Tags may follow the frames. */
async function checkMp3End(input, { start }) {
  let at = start;
  for (let frames = 1; at < input.size; frames++) {
    const frame = mp3Frame(input, at);
    if (!frame && (input.size - at >= 4 || input.read(at, 1)[0] !== 0xff)) return;
    at += frame ? frame.bytes : 4;
    if (frames % 10_000 === 0) await pause();
  }
  input.read(at, 0);
}

async function checkPictureEnd(input, { info, detail }) {
  if (info.format === "jpg") await checkJpegEnd(input);
  if (info.format === "gif") await checkGifEnd(input);
  if (info.format === "tga") await checkTgaEnd(input, detail, info.width * info.height);
  if (info.format === "psd") checkPsdEnd(input, detail, info);
}

/** Why no pixel of this picture may be see-through, or null. ffmpeg shows a colour that is not in the palette as see-through. */
function mustBeSolid(format, { depth, packing, mapped }) {
  if (mapped || (format === "bmp" && depth <= 8)) return "It is damaged: a pixel uses a colour that is not in its palette.";
  if (format === "bmp" && depth === 32 && packing === 0) return "It is a BMP with a fourth number in each pixel, and it does not say whether that is transparency.";
  return null;
}

async function pixelsFromFfmpeg(file, { info: { format, width, height }, detail }, timeoutMs) {
  const program = needFfmpeg(`${format} pictures`);
  const rgba = new Uint8Array(width * height * 4);
  let filled = 0;
  // ffmpeg does not round 16-bit values to the nearest 8-bit value, so that is done here.
  const isDeep = format === "psd" && detail.depth === 16;
  const total = rgba.length * (isDeep ? 2 : 1);
  let high = 0;
  // Photos are not turned, so the size stays the one in the header. Only the first picture of an animation is read.
  const inputOptions = ["-noautorotate", "-max_pixels", String(MAX_SIDE * MAX_SIDE), ...PICTURE_INPUT[format]];
  // With these flags WebP colours match libwebp, and JPEG colours with the usual sampling match libjpeg. ffmpeg's
  // defaults are far off at sharp edges.
  const scaling = "bilinear+accurate_rnd+full_chroma_int+full_chroma_inp";
  const outputOptions = ["-map", "0:v:0", "-frames:v", "1", "-sws_flags", scaling, "-pix_fmt", isDeep ? "rgba64be" : "rgba", "-f", "rawvideo"];
  const wrongSize = () => new MediaError("ffmpeg found another size than the one in its header.");
  await runFfmpeg(program, file, inputOptions, outputOptions, timeoutMs, (piece) => {
    if (filled + piece.length > total) throw wrongSize();
    if (!isDeep) rgba.set(piece, filled);
    else {
      for (let i = 0; i < piece.length; i++) {
        const at = filled + i;
        if (at % 2) rgba[at >> 1] = Math.round(((high << 8) | piece[i]) / 257);
        else high = piece[i];
      }
    }
    filled += piece.length;
  });
  if (filled !== total) throw wrongSize();
  const doubt = mustBeSolid(format, detail);
  if (doubt) for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 255) throw new MediaError(doubt);
  return { width, height, rgba, reader: "ffmpeg" };
}

/**
 * The pixels of a picture as 8-bit RGBA, or `{ unchecked }` with the reason.
 * @param {{ timeoutMs?: number }} options
 */
export async function readPixels(file, { timeoutMs = TIME_LIMIT_MS } = {}) {
  const { result, fault } = await withInput(file, async (input) => {
    const header = readHeader(input);
    const { format, width, height } = header.info;
    if (!width) throw new MediaError("It is a sound, not a picture.");
    if (width > MAX_SIDE || height > MAX_SIDE) {
      throw new MediaError(`It is ${width} x ${height}. Ludic reads pictures up to ${MAX_SIDE} x ${MAX_SIDE}, because larger ones need too much memory.`);
    }
    // Ludic reads every correct PNG, so the others never go to ffmpeg. It gives some damaged ones pixels that it made up,
    // such as for colours outside the palette, without saying so.
    if (format === "png") return { ...(await decodePng(input)), reader: "ludic" };
    const doubt = doubtAbout(format, header.detail);
    if (doubt) throw new MediaError(doubt);
    await checkPictureEnd(input, header);
    return pixelsFromFfmpeg(file, header, timeoutMs);
  });
  return fault ? { unchecked: fault } : result;
}

async function measureWav(input, { info, detail }) {
  const meter = soundMeter(detail, info.sample_rate);
  const end = detail.start + detail.frames * detail.frameBytes;
  for (let at = detail.start; at < end; at += PIECE_BYTES) {
    meter.add(input.read(at, Math.min(PIECE_BYTES, end - at)));
    await pause();
  }
  return { ...meter.result(), reader: "ludic" };
}

async function measureWithFfmpeg(file, { format, seconds }, timeoutMs) {
  const program = needFfmpeg(format === "wav" ? "this kind of WAV sound" : `${format} sounds`);
  const meter = pipedWavMeter();
  // ffmpeg only unpacks the sound. It is measured here, so every format is measured in the same way.
  await runFfmpeg(program, file, SOUND_INPUT[format], ["-map", "0:a:0", "-c:a", "pcm_f32le", "-f", "wav"], timeoutMs, (piece) => meter.add(piece));
  const result = meter.result();
  // MP3 pads its sound by up to about a tenth of a second.
  if (seconds && Math.abs(result.seconds - seconds) > 0.15) {
    throw new MediaError(`Its header says ${seconds} seconds, but it holds ${result.seconds}.`);
  }
  return { ...result, reader: "ffmpeg" };
}

/**
 * Integrated loudness in LUFS and the highest sample in dBFS, or `{ unchecked }` with the reason.
 * `lufs` is null for silence. `short` is true for sounds under 400 ms, which the standard does not cover.
 * @param {{ timeoutMs?: number }} options
 */
export async function measureLoudness(file, { timeoutMs = TIME_LIMIT_MS } = {}) {
  const { result, fault } = await withInput(file, async (input) => {
    const header = readHeader(input);
    if (header.info.width) throw new MediaError("It is a picture, not a sound.");
    if (header.detail.doubt) throw new MediaError(header.detail.doubt);
    if (header.info.format === "mp3") await checkMp3End(input, header.detail);
    return header.info.format === "wav" && header.detail.kind ? measureWav(input, header) : measureWithFfmpeg(file, header.info, timeoutMs);
  });
  return fault ? { unchecked: fault } : result;
}
