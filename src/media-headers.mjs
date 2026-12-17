/**
 * Reads the headers of pictures and sounds: their size, sample rate and length.
 * Files come from the internet, so every size they claim is checked before it is used.
 */

import fs from "node:fs";
import path from "node:path";
import { assetKind } from "./asset-kinds.mjs";

const WINDOW_BYTES = 64 * 1024;
// No real file needs more parts than this before its size is known. A crafted one could keep Ludic busy for hours.
export const MAX_PARTS = 10_000;
// More than ten hours of sound in pages of the usual size.
const MAX_OGG_PAGES = 1_000_000;
const CUT_SHORT = "The file is cut short.";

/** A fault in the file, explained for the user. */
export class MediaError extends Error {}

/** Opens a file for reading small pieces at any position. */
export function openInput(file) {
  let stat;
  try {
    stat = fs.statSync(file);
  } catch (error) {
    throw error.code === "ENOENT" ? new MediaError("The file does not exist.") : error;
  }
  // Reading a pipe or a device could wait forever.
  if (!stat.isFile()) throw new MediaError("It is not a file.");
  const fd = fs.openSync(file, "r");
  const { size } = stat;
  let start = 0;
  let cached = Buffer.alloc(0);
  return {
    size,
    ext: path.extname(file).toLowerCase(),
    /** The bytes at a position. Throws when the file ends before them. A small `ahead` is for jumping through a file. */
    read(at, length, ahead = WINDOW_BYTES) {
      if (at + length > size) throw new MediaError(CUT_SHORT);
      if (at < start || at + length > start + cached.length) {
        const wanted = Buffer.alloc(Math.min(Math.max(length, ahead), size - at));
        let got = 0;
        while (got < wanted.length) {
          const count = fs.readSync(fd, wanted, got, wanted.length - got, at + got);
          if (!count) throw new MediaError(CUT_SHORT);
          got += count;
        }
        start = at;
        cached = wanted;
      }
      return cached.subarray(at - start, at - start + length);
    },
    close: () => fs.closeSync(fd),
  };
}

/** The same for bytes already in memory. */
export const bytesInput = (data) => ({
  size: data.length,
  read(at, length) {
    if (at + length > data.length) throw new MediaError(CUT_SHORT);
    return data.subarray(at, at + length);
  },
});

const CRC_TABLE = Int32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  return c;
});
/** The checksum PNG uses. Pass the last result to continue it. */
export function crc32(data, previous = 0) {
  let c = ~previous;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}

const textAt = (input, at, length) => (at + length <= input.size ? input.read(at, length).toString("latin1") : "");
const seconds = (frames, rate) => Number((frames / rate).toFixed(6));
export const tooManyParts = () => new MediaError("It has too many parts.");

const PNG_DEPTHS = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };

function png(input) {
  if (textAt(input, 12, 4) === "CgBI") throw new MediaError("It is in Apple's own variant of PNG, which Xcode makes for iPhone apps. Use the original picture.");
  const head = input.read(8, 25);
  if (head.readUInt32BE(0) !== 13 || head.toString("latin1", 4, 8) !== "IHDR" || crc32(head.subarray(4, 21)) !== head.readUInt32BE(21)) {
    throw new MediaError("Its PNG header is damaged.");
  }
  const detail = { depth: head[16], colour: head[17], interlaced: head[20] === 1 };
  if (!PNG_DEPTHS[detail.colour]?.includes(detail.depth) || head[18] || head[19] || head[20] > 1) {
    throw new MediaError("Its PNG header has values that PNG does not allow.");
  }
  return { width: head.readUInt32BE(8), height: head.readUInt32BE(12), detail };
}

/** The size is as stored. A camera may also ask for the picture to be turned when it is shown. */
function jpg(input) {
  let at = 2;
  for (let parts = 0; parts < MAX_PARTS; parts++) {
    const [mark, marker] = input.read(at, 2);
    if (mark !== 0xff) throw new MediaError("Its JPEG header is damaged.");
    if (marker === 0xff) at += 1;
    else if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) at += 2;
    else {
      // The picture data or its end came before the size.
      if (marker === 0xda || marker === 0xd9 || marker < 0xc0) throw new MediaError("Its JPEG header is damaged.");
      const length = input.read(at + 2, 2).readUInt16BE(0);
      if (marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        const frame = input.read(at + 4, 6);
        if (length !== 8 + frame[5] * 3) throw new MediaError("Its JPEG header is damaged.");
        // For each channel, how many samples it has across and down, in one byte.
        const samples = Array.from({ length: frame[5] }, (_, i) => input.read(at + 11 + i * 3, 1)[0]);
        return { width: frame.readUInt16BE(3), height: frame.readUInt16BE(1), detail: { depth: frame[0], channels: frame[5], kind: marker, samples } };
      }
      if (length < 2) throw new MediaError("Its JPEG header is damaged.");
      at += 2 + length;
    }
  }
  throw tooManyParts();
}

function gif(input) {
  const head = input.read(6, 4);
  return { width: head.readUInt16LE(0), height: head.readUInt16LE(2) };
}

function webp(input) {
  const kind = textAt(input, 12, 4);
  const at = 20;
  if (input.read(4, 4).readUInt32LE(0) + 8 > input.size) throw new MediaError(CUT_SHORT);
  if (kind === "VP8 ") {
    const frame = input.read(at, 10);
    if (frame[0] & 1 || frame.readUIntBE(3, 3) !== 0x9d012a) throw new MediaError("Its WebP header is damaged.");
    return { width: frame.readUInt16LE(6) & 0x3fff, height: frame.readUInt16LE(8) & 0x3fff };
  }
  if (kind === "VP8L") {
    const frame = input.read(at, 5);
    const bits = frame.readUInt32LE(1);
    if (frame[0] !== 0x2f || bits >>> 29) throw new MediaError("Its WebP header is damaged.");
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (kind === "VP8X") {
    const frame = input.read(at, 10);
    return { width: frame.readUIntLE(4, 3) + 1, height: frame.readUIntLE(7, 3) + 1, detail: { animated: (frame[0] & 2) !== 0 } };
  }
  throw new MediaError("Its WebP header is damaged.");
}

function bmp(input) {
  const length = input.read(14, 4).readUInt32LE(0);
  if (length === 12) {
    const size = input.read(18, 4);
    return { width: size.readUInt16LE(0), height: size.readUInt16LE(2), detail: { depth: input.read(24, 2).readUInt16LE(0), packing: 0 } };
  }
  if (![40, 52, 56, 64, 108, 124].includes(length)) throw new MediaError("Its BMP header is damaged.");
  const head = input.read(18, 16);
  const detail = { depth: head.readUInt16LE(10), packing: head.readUInt32LE(12), masks: null };
  // Which bits hold red, green, blue and, in longer headers, transparency.
  if (detail.packing === 3) detail.masks = [54, 58, 62, ...(length >= 56 ? [66] : [])].map((at) => input.read(at, 4).readUInt32LE(0));
  // A negative height means that the rows are stored from the top down.
  return { width: Math.max(0, head.readInt32LE(0)), height: Math.abs(head.readInt32LE(4)), detail };
}

/** TGA files have no mark at the start, so this returns null when the header makes no sense. */
function tga(input) {
  if (input.size < 18) return null;
  const head = input.read(0, 18);
  const [idLength, hasMap, type] = head;
  const depth = head[16];
  const mapped = type === 1 || type === 9;
  const depths = { 1: [8, 16], 9: [8, 16], 2: [15, 16, 24, 32], 10: [15, 16, 24, 32], 3: [8, 16], 11: [8, 16] }[type];
  if (!depths?.includes(depth) || hasMap > 1 || (mapped && !hasMap)) return null;
  const width = head.readUInt16LE(12);
  const height = head.readUInt16LE(14);
  const mapBytes = hasMap ? head.readUInt16LE(5) * Math.ceil(head[7] / 8) : 0;
  const packed = type >= 9;
  const start = 18 + idLength + mapBytes;
  if (start + (packed ? 1 : width * height * Math.ceil(depth / 8)) > input.size) throw new MediaError(CUT_SHORT);
  return { width, height, detail: { type, depth, mapped, mapDepth: head[7], alphaBits: head[17] & 15, packed, start } };
}

/** Photoshop notes whether it saved a finished picture beside the layers. Without one, the stored picture is blank. */
function psdHasPicture(input) {
  let at = 30 + input.read(26, 4).readUInt32BE(0);
  const end = at + 4 + input.read(at, 4).readUInt32BE(0);
  at += 4;
  for (let parts = 0; parts < MAX_PARTS && at + 12 <= end; parts++) {
    const id = input.read(at + 4, 2).readUInt16BE(0);
    const name = input.read(at + 6, 1)[0] + 1;
    at += 6 + name + (name % 2);
    const length = input.read(at, 4).readUInt32BE(0);
    if (id === 1057 && length >= 5) return input.read(at + 8, 1)[0] !== 0;
    at += 4 + length + (length % 2);
  }
  return true;
}

function psd(input) {
  const head = input.read(4, 22);
  const version = head.readUInt16BE(0);
  if (version !== 1 && version !== 2) throw new MediaError("Its Photoshop header is damaged.");
  const detail = { version, channels: head.readUInt16BE(8), depth: head.readUInt16BE(18), mode: head.readUInt16BE(20), hasPicture: psdHasPicture(input) };
  return { width: head.readUInt32BE(14), height: head.readUInt32BE(10), detail };
}

function aseprite(input) {
  const size = input.read(8, 4);
  return { width: size.readUInt16LE(0), height: size.readUInt16LE(2) };
}

function ktx2(input) {
  const head = input.read(12, 16);
  // A height of 0 marks a texture that is a single row.
  return { width: head.readUInt32LE(8), height: head.readUInt32LE(12) || 1 };
}

function dds(input) {
  const head = input.read(4, 124);
  if (head.readUInt32LE(0) !== 124 || head.readUInt32LE(72) !== 32) throw new MediaError("Its DDS header is damaged.");
  const code = head.readUInt32LE(76) & 4 ? head.toString("latin1", 80, 84) : null;
  // GIMP marks colours that it stored in a special way, and other programs mark normal maps.
  const isSpecial = head.readUInt32LE(40) !== 0 || head.readUInt32LE(76) >= 0x80000000;
  const detail = { code, shape: head.readUInt32LE(108), masks: null, isSpecial };
  if (!code) detail.masks = [84, 88, 92, 96, 100].map((at) => head.readUInt32LE(at));
  if (code === "DX10") {
    const extra = input.read(128, 20);
    Object.assign(detail, { dxgi: extra.readUInt32LE(0), flat: extra.readUInt32LE(4) === 3 && !(extra.readUInt32LE(8) & 4) && extra.readUInt32LE(12) === 1 });
  }
  return { width: head.readUInt32LE(12), height: head.readUInt32LE(8), detail };
}

/** The part of a WAVE_FORMAT_EXTENSIBLE id that is the same for PCM and float. */
const WAV_SUBFORMAT = "000000001000800000aa00389b71";

/**
 * Finds the sound data in a WAV file. ffmpeg cannot know the length when it writes to a pipe,
 * so with `piped` the data runs to the end.
 */
export function wav(input, { piped = false } = {}) {
  let format = null;
  let at = 12;
  for (let parts = 0; parts < MAX_PARTS; parts++) {
    if (at + 8 > input.size) throw new MediaError(format ? "It is a WAV file without any sound in it." : "Its WAV header is damaged.");
    const head = input.read(at, 8);
    const id = head.toString("latin1", 0, 4);
    const length = head.readUInt32LE(4);
    if (id === "data") {
      if (!format) throw new MediaError("Its WAV header is damaged.");
      const { kind, channels, sample_rate, frameBytes } = format;
      const detail = { ...format, start: at + 8 };
      if (piped) return { sample_rate, channels, detail };
      if (length === 0) throw new MediaError("Its header says that it holds no sound.");
      if (length === 0xffffffff) throw new MediaError("Its header does not say how long it is, so the program that wrote it did not finish it.");
      if (at + 8 + length > input.size) throw new MediaError(CUT_SHORT);
      if (!kind) return { sample_rate, channels, detail };
      const frames = Math.floor(length / frameBytes);
      if (!frames) throw new MediaError("Its header says that it holds no sound.");
      return { sample_rate, channels, seconds: seconds(frames, sample_rate), detail: { ...detail, frames } };
    }
    if (id === "fmt ") {
      if (length < 16 || format) throw new MediaError("Its WAV header is damaged.");
      const fmt = input.read(at + 8, Math.min(length, 40));
      const bits = fmt.readUInt16LE(14);
      let tag = fmt.readUInt16LE(0);
      let mask = 0;
      if (tag === 0xfffe) {
        if (fmt.length < 40) throw new MediaError("Its WAV header is damaged.");
        mask = fmt.readUInt32LE(20);
        tag = fmt.toString("hex", 26, 40) === WAV_SUBFORMAT ? fmt.readUInt16LE(24) : 0;
        if (fmt.readUInt16LE(18) > bits) throw new MediaError("Its WAV header is damaged.");
      }
      // `kind` stays null for compressed sound and for sizes that Ludic does not read.
      const kind = tag === 1 && [8, 16, 24, 32].includes(bits) ? "int" : tag === 3 && [32, 64].includes(bits) ? "float" : null;
      format = { kind, bits, mask, channels: fmt.readUInt16LE(2), sample_rate: fmt.readUInt32LE(4), frameBytes: fmt.readUInt16LE(12) };
      if (kind && format.frameBytes !== (format.channels * bits) / 8) throw new MediaError("Its WAV header is damaged.");
      if (!format.channels || !format.sample_rate) throw new MediaError("Its WAV header is damaged.");
    }
    at += 8 + length + (length % 2);
  }
  throw tooManyParts();
}

// Enough for the header of a page. The sound between the headers is skipped.
const OGG_AHEAD = 512;

function oggPage(input, at) {
  const head = input.read(at, 27, OGG_AHEAD);
  if (head.toString("latin1", 0, 4) !== "OggS") throw new MediaError("It is damaged: a part of it is not where it should be.");
  const sizes = input.read(at + 27, head[26], OGG_AHEAD);
  const start = at + 27 + sizes.length;
  const end = start + sizes.reduce((sum, n) => sum + n, 0);
  if (end > input.size) throw new MediaError(CUT_SHORT);
  // The position counts samples from the start of the sound, up to the end of this page. It is -1 when nothing ends here.
  return { flags: head[5], position: Number(head.readBigInt64LE(6)), serial: head.readUInt32LE(14), sizes, start, end };
}

/** How many samples an Opus packet holds. Its first bytes say so. */
function opusSamples(input, at, length) {
  if (!length) return 0;
  const [first, second = 0] = input.read(at, Math.min(2, length), OGG_AHEAD);
  const kind = first >> 3;
  const frame = kind < 12 ? [480, 960, 1920, 2880][kind & 3] : kind < 16 ? [480, 960][kind & 1] : [120, 240, 480, 960][kind & 3];
  return frame * [1, 2, 2, second & 63][first & 3];
}

/** The most samples that the sound can have by the end of its first page. */
function firstPageSamples(input, { flags, sizes, start }, longestVorbis) {
  let total = 0;
  let at = start;
  let length = 0;
  let isWhole = !(flags & 1);
  for (const size of sizes) {
    length += size;
    if (size === 255) continue;
    // A packet that began on an earlier page counts as the longest that Opus allows.
    total += longestVorbis || (isWhole ? opusSamples(input, at, length) : 5760);
    at += length;
    length = 0;
    isWhole = true;
  }
  return total;
}

function ogg(input) {
  const page = input.read(0, 27);
  const serial = page.readUInt32LE(14);
  const packet = input.read(27 + page[26], 19);
  const isOpus = packet.toString("latin1", 0, 8) === "OpusHead";
  if (!isOpus && packet.toString("latin1", 0, 7) !== "\x01vorbis") {
    throw new MediaError("It is an Ogg file, but its sound is neither Vorbis nor Opus.");
  }
  // Opus always plays at 48 kHz. The rate in its header is only a note about the original.
  const rate = isOpus ? 48000 : packet.readUInt32LE(12);
  const channels = packet[isOpus ? 9 : 11];
  if (page[4] || !rate || !channels) throw new MediaError("Its Ogg header is damaged.");
  const skipped = isOpus ? packet.readUInt16LE(10) : 0;
  // A Vorbis packet gives at most half of its longest block.
  const longestVorbis = isOpus ? 0 : 2 ** (input.read(27 + page[26] + 28, 1)[0] >> 4) / 2;

  let position = 0;
  let hasEnd = false;
  let hasSound = false;
  let doubt = null;
  let pages = 0;
  for (let at = 0; at < input.size; ) {
    if (++pages > MAX_OGG_PAGES) throw tooManyParts();
    const next = oggPage(input, at);
    at = next.end;
    const opens = (next.flags & 2) !== 0;
    if (opens && hasSound) doubt = "It holds several sounds, one after the other.";
    if (!opens) hasSound = true;
    if (next.serial !== serial) continue;
    hasEnd = (next.flags & 4) !== 0;
    if (next.position <= 0) continue;
    if (!position && next.position > firstPageSamples(input, next, longestVorbis)) doubt ||= "It does not start at its beginning, so a part of it may be missing.";
    position = next.position;
  }
  if (!hasEnd) doubt ||= "The file is cut short: the mark at the end of its sound is missing.";
  // With any of these doubts the length is not known.
  const isKnown = !doubt && position > skipped;
  return { sample_rate: rate, channels, ...(isKnown && { seconds: seconds(position - skipped, rate) }), detail: { doubt } };
}

function flac(input, start) {
  const head = input.read(start + 4, 22);
  if ((head[0] & 127) !== 0 || head.readUIntBE(1, 3) !== 34) throw new MediaError("Its FLAC header is damaged.");
  const rate = head.readUIntBE(14, 3) >>> 4;
  const channels = ((head[16] >> 1) & 7) + 1;
  // 0 means that the encoder did not know the length.
  const frames = (head[17] & 15) * 2 ** 32 + head.readUInt32BE(18);
  if (!rate) throw new MediaError("Its FLAC header is damaged.");
  return { sample_rate: rate, channels, ...(frames && { seconds: seconds(frames, rate) }) };
}

const MP3_KBPS = {
  1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};

export function mp3Frame(input, at) {
  if (at + 4 > input.size) return null;
  const [a, b, c, d] = input.read(at, 4);
  const version = (b >> 3) & 3;
  const isLayer3 = ((b >> 1) & 3) === 1;
  if (a !== 0xff || b < 0xe0 || version === 1 || !isLayer3 || (c >> 2) % 4 === 3) return null;
  const isV1 = version === 3;
  const rate = [44100, 48000, 32000][(c >> 2) & 3] / (isV1 ? 1 : version === 2 ? 2 : 4);
  const kbps = MP3_KBPS[isV1 ? 1 : 2][c >> 4];
  if (!kbps) return null;
  const samples = isV1 ? 1152 : 576;
  const mono = d >> 6 === 3;
  return {
    rate,
    samples,
    channels: mono ? 1 : 2,
    bytes: Math.floor((samples * 125 * kbps) / rate) + ((c >> 1) & 1),
    // Where a table of contents would start. Encoders put one in a first, silent frame.
    tableAt: at + 4 + (b & 1 ? 0 : 2) + (isV1 ? (mono ? 17 : 32) : mono ? 9 : 17),
  };
}

function mp3(input, start) {
  // Some files have padding between the tag and the sound.
  const searched = start || input.ext === ".mp3" ? WINDOW_BYTES : 1;
  for (let at = start; at < Math.min(start + searched, input.size); at++) {
    const frame = mp3Frame(input, at);
    if (!frame) continue;
    const next = mp3Frame(input, at + frame.bytes);
    if (at + frame.bytes !== input.size && (next?.rate !== frame.rate || next.samples !== frame.samples)) continue;
    const { rate, samples, channels, tableAt } = frame;
    const info = { sample_rate: rate, channels, detail: { start: at } };
    let total = 0;
    if (["Xing", "Info"].includes(textAt(input, tableAt, 4))) {
      const table = input.read(tableAt + 4, 8);
      const flags = table.readUInt32BE(0);
      if (flags & 1) total = table.readUInt32BE(4) * samples;
      // The encoder's name follows, and after it how much silence the encoder added at both ends.
      const nameAt = tableAt + 8 + (flags & 1 ? 4 : 0) + (flags & 2 ? 4 : 0) + (flags & 4 ? 100 : 0) + (flags & 8 ? 4 : 0);
      if (total && /^(LAME|Lav[cf])/.test(textAt(input, nameAt, 4))) {
        const silence = input.read(nameAt + 21, 3).readUIntBE(0, 3);
        total -= (silence >> 12) + (silence & 0xfff);
      }
    } else if (textAt(input, at + 36, 4) === "VBRI") total = input.read(at + 50, 4).readUInt32BE(0) * samples;
    // Without a count the length can only be guessed, so it is left out.
    return total > 0 ? { ...info, seconds: seconds(total, rate) } : info;
  }
  return null;
}

/** Where the file starts, after any ID3 tags. */
function afterTags(input) {
  let at = 0;
  for (let tags = 0; tags < 10 && textAt(input, at, 3) === "ID3"; tags++) {
    const head = input.read(at, 10);
    if (head.readUInt32BE(6) & 0x80808080) throw new MediaError("Its ID3 tag is damaged.");
    at += 10 + ((head[6] << 21) | (head[7] << 14) | (head[8] << 7) | head[9]) + (head[5] & 0x10 ? 10 : 0);
  }
  return at;
}

/** Files with these names that make no sense are damaged. The others may be fine, but Ludic has no reader for them. */
const READABLE = /^\.(png|apng|jpe?g|jfif|gif|webp|bmp|dib|tga|psd|psb|aseprite|dds|ktx2|wav|ogg|oga|opus|flac|mp3)$/;
const KTX2_MARK = "\xabKTX 20\xbb\r\n\x1a\n";

function detect(input) {
  if (!input.size) throw new MediaError("The file is empty.");
  const start = textAt(input, 0, Math.min(12, input.size));
  if (start.startsWith("\x89PNG\r\n\x1a\n")) return ["png", png(input)];
  if (start.startsWith("\xff\xd8\xff")) return ["jpg", jpg(input)];
  if (/^GIF8[79]a/.test(start)) return ["gif", gif(input)];
  if (/^RIFF[^]{4}WEBP/.test(start)) return ["webp", webp(input)];
  if (/^RIFF[^]{4}WAVE/.test(start)) return ["wav", wav(input)];
  if (start.startsWith("8BPS")) return ["psd", psd(input)];
  // The mark is only two bytes long, and programs other than Aseprite also write files that end in .ase.
  if (/^\.ase(prite)?$/.test(input.ext) && start.slice(4, 6) === "\xe0\xa5") return ["aseprite", aseprite(input)];
  if (start.startsWith("DDS ")) return ["dds", dds(input)];
  if (start === KTX2_MARK) return ["ktx2", ktx2(input)];
  if (start.startsWith("OggS")) return ["ogg", ogg(input)];
  if (start.startsWith("BM") && input.ext !== ".tga") return ["bmp", bmp(input)];
  if (input.ext !== ".tga") {
    const at = afterTags(input);
    if (textAt(input, at, 4) === "fLaC") return ["flac", flac(input, at)];
    const found = mp3(input, at);
    if (found) return ["mp3", found];
  }
  const found = input.ext === ".tga" ? tga(input) : null;
  if (found) return ["tga", found];
  if (assetKind(input.ext) && !READABLE.test(input.ext)) throw new MediaError(`Ludic cannot measure ${input.ext.slice(1).toUpperCase()} files. Look at it or listen to it yourself.`);
  throw new MediaError("It is damaged, or not a kind of picture or sound that Ludic knows.");
}

/** What the header says, and in `detail` what the other readers need. Throws a MediaError for a faulty file. */
export function readHeader(input) {
  const [format, { detail = {}, ...info }] = detect(input);
  if (info.width === 0 || info.height === 0) throw new MediaError("Its header says that it has no width or no height.");
  return { info: { format, ...info }, detail };
}

/** Opens a file for `use` and turns faults in it into text. Returns `{ fault }` or `{ result }`. */
export async function withInput(file, use) {
  let input;
  try {
    input = openInput(file);
    return { result: await use(input) };
  } catch (error) {
    return { fault: explain(error) };
  } finally {
    input?.close();
  }
}

/** Faults in the file become text. Anything else is a fault in Ludic and is thrown again. */
function explain(error) {
  if (error instanceof MediaError) return error.message;
  if (error.syscall) return `The file could not be read (${error.code}).`;
  throw error;
}

/** Facts from the header of a picture or sound, or `{ problem }`. The rest of the file is not read. */
export function readMediaInfo(file) {
  let input;
  try {
    input = openInput(file);
    return readHeader(input).info;
  } catch (error) {
    return { problem: explain(error) };
  } finally {
    input?.close();
  }
}
