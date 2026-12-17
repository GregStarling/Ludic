/**
 * Measures how loud a sound is, as in ITU-R BS.1770 and EBU R128. Sound is read piece by piece, so
 * memory use does not grow with its length.
 */

import { MediaError, bytesInput, wav } from "./media-headers.mjs";

// At 8000 Hz the filters differ from the standard's by up to 0.3 dB, at 11025 Hz by 0.16 and from 16000 Hz by less
// than 0.1. At 4000 Hz it would be more than 1 dB.
const LOWEST_RATE = 8000;
const HIGHEST_RATE = 768_000;
const HEADER_BYTES = 64 * 1024;
const ABSOLUTE_GATE = -70;
const RELATIVE_GATE = -10;

const SURROUND = 1.41;
/**
 * Channel weights by the speaker mask of a WAV file, in file order. The bass channel does not count.
 * The standard gives 1.41 to speakers 60 to 120 degrees from the front, so in 7.1 only the side pair gets it.
 * Layouts whose speaker angles are not clear, such as quad, are left out.
 */
const LAYOUTS = {
  0x1: [1],
  0x2: [1],
  0x3: [1, 1],
  0x4: [1],
  0x7: [1, 1, 1],
  0xb: [1, 1, 0],
  0xf: [1, 1, 1, 0],
  0x37: [1, 1, 1, SURROUND, SURROUND],
  0x3f: [1, 1, 1, 0, SURROUND, SURROUND],
  0x607: [1, 1, 1, SURROUND, SURROUND],
  0x60f: [1, 1, 1, 0, SURROUND, SURROUND],
  0x637: [1, 1, 1, 1, 1, SURROUND, SURROUND],
  0x63f: [1, 1, 1, 0, 1, 1, SURROUND, SURROUND],
};

function weightsFor(channels, mask) {
  if (mask === 0 && channels <= 2) return new Array(channels).fill(1);
  const weights = LAYOUTS[mask];
  if (weights?.length === channels) return weights;
  throw new MediaError(`It has ${channels} channels, and it is not clear which speakers they are for, so its loudness cannot be measured.`);
}

/**
 * The two filters of the standard for any sample rate, as [b0, b1, b2, a1, a2]. The standard prints
 * numbers for 48 kHz only. These are the analogue filters behind those numbers, turned into digital
 * ones with the bilinear transform.
 */
export function kWeighting(rate) {
  const tangent = (hertz) => Math.tan((Math.PI * hertz) / rate);
  // High shelf: the effect of the head.
  const gain = 10 ** (3.999843853973347 / 20);
  const middle = gain ** 0.4996667741545416;
  const k = tangent(1681.974450955533);
  const q = 0.7071752369554196;
  const a0 = 1 + k / q + k * k;
  const shelf = [
    (gain + (middle * k) / q + k * k) / a0, (2 * (k * k - gain)) / a0, (gain - (middle * k) / q + k * k) / a0,
    (2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0,
  ];
  // High pass. The standard prints 1, -2, 1 for 48 kHz, which is slightly more than the analogue filter gives.
  // Other rates get the same extra, so a sound measures the same at every rate.
  const bass = (atRate) => {
    const w = Math.tan((Math.PI * 38.13547087602444) / atRate);
    const p = 0.5003270373238773;
    return { w, p, a0: 1 + w / p + w * w };
  };
  const here = bass(rate);
  const b = bass(48000).a0 / here.a0;
  const pass = [b, -2 * b, b, (2 * (here.w * here.w - 1)) / here.a0, (1 - here.w / here.p + here.w * here.w) / here.a0];
  return [shelf, pass];
}

const loudness = (power) => -0.691 + 10 * Math.log10(power);
const mean = (list) => list.reduce((sum, v) => sum + v, 0) / list.length;
// Adding 0 turns -0 into 0.
const round = (v) => Math.round(v * 100) / 100 + 0;

function createMeter(rate, weights) {
  const [[s0, s1, s2, s3, s4], [p0, p1, p2, p3, p4]] = kWeighting(rate);
  const channels = weights.length;
  const states = weights.map(() => new Float64Array(4));
  // Blocks overlap by 75%, so each is four steps of 100 ms.
  const steps = [];
  const stepEnd = (index) => Math.round(((index + 1) * rate) / 10);
  let energy = 0;
  let frames = 0;
  let peak = 0;

  function filter(samples, from, to, c) {
    const state = states[c];
    let [a, b, d, e] = state;
    let sum = 0;
    for (let i = from * channels + c; i < to * channels; i += channels) {
      const x = samples[i];
      const y = s0 * x + a;
      a = s1 * x - s3 * y + b;
      b = s2 * x - s4 * y;
      const z = p0 * y + d;
      d = p1 * y - p3 * z + e;
      e = p2 * y - p4 * z;
      sum += z * z;
    }
    // In silence these shrink to numbers so small that computing with them is very slow.
    [a, b, d, e].forEach((v, i) => (state[i] = Math.abs(v) < 1e-30 ? 0 : v));
    return sum;
  }

  return {
    get frames() {
      return frames;
    },
    add(samples) {
      for (let i = 0; i < samples.length; i++) {
        const size = Math.abs(samples[i]);
        // Also true for "not a number".
        if (!(size <= 1e6)) throw new MediaError("It is damaged: some of its samples are not usable numbers.");
        if (size > peak) peak = size;
      }
      const count = samples.length / channels;
      for (let at = 0; at < count; ) {
        const end = stepEnd(steps.length);
        const to = Math.min(count, at + end - frames);
        for (let c = 0; c < channels; c++) if (weights[c]) energy += weights[c] * filter(samples, at, to, c);
        frames += to - at;
        at = to;
        if (frames < end) continue;
        steps.push(energy);
        energy = 0;
      }
    },
    result() {
      if (!frames) throw new MediaError("It has no sound in it.");
      const facts = {
        // The highest sample, in dB below full scale. The real peak between two samples can be higher.
        peak_db: peak ? round(20 * Math.log10(peak)) : null,
        seconds: Number((frames / rate).toFixed(6)),
      };
      // The standard cannot measure these, so all of the sound counts as one block, without gates.
      if (steps.length < 4) {
        const power = (steps.reduce((sum, v) => sum + v, 0) + energy) / frames;
        return { lufs: power ? round(loudness(power)) : null, ...facts, short: true };
      }
      const blocks = [];
      for (let i = 0; i + 3 < steps.length; i++) {
        const start = i ? stepEnd(i - 1) : 0;
        blocks.push((steps[i] + steps[i + 1] + steps[i + 2] + steps[i + 3]) / (stepEnd(i + 3) - start));
      }
      const audible = blocks.filter((power) => loudness(power) > ABSOLUTE_GATE);
      // Silent, or too quiet for the standard to count any of it.
      if (!audible.length) return { lufs: null, ...facts };
      const gate = loudness(mean(audible)) + RELATIVE_GATE;
      return { lufs: round(loudness(mean(audible.filter((power) => loudness(power) > gate)))), ...facts };
    },
  };
}

function sampleReader({ kind, bits }) {
  if (kind === "float") return bits === 32 ? (data, at) => data.readFloatLE(at) : (data, at) => data.readDoubleLE(at);
  if (bits === 8) return (data, at) => (data[at] - 128) / 128;
  if (bits === 16) return (data, at) => data.readInt16LE(at) / 2 ** 15;
  if (bits === 24) return (data, at) => data.readIntLE(at, 3) / 2 ** 23;
  return (data, at) => data.readInt32LE(at) / 2 ** 31;
}

/** Takes the bytes of a sound in pieces of any size. `format` is the `detail` of a WAV header. */
export function soundMeter(format, sampleRate) {
  if (sampleRate < LOWEST_RATE || sampleRate > HIGHEST_RATE) throw new MediaError(`Its sample rate is ${sampleRate} Hz, and loudness can be measured from ${LOWEST_RATE} to ${HIGHEST_RATE} Hz.`);
  const meter = createMeter(sampleRate, weightsFor(format.channels, format.mask));
  const readSample = sampleReader(format);
  const { frameBytes } = format;
  const sampleBytes = format.bits / 8;
  let rest = Buffer.alloc(0);
  return {
    add(piece) {
      const data = rest.length ? Buffer.concat([rest, piece]) : piece;
      const whole = data.length - (data.length % frameBytes);
      const samples = new Float64Array(whole / sampleBytes);
      for (let i = 0; i < samples.length; i++) samples[i] = readSample(data, i * sampleBytes);
      rest = data.subarray(whole);
      meter.add(samples);
    },
    get frames() {
      return meter.frames;
    },
    result: () => meter.result(),
  };
}

/** Measures a WAV file that arrives from a pipe, header first. */
export function pipedWavMeter() {
  let head = Buffer.alloc(0);
  let meter = null;
  function start() {
    const { sample_rate: rate, detail } = wav(bytesInput(head), { piped: true });
    meter = soundMeter(detail, rate);
    meter.add(head.subarray(detail.start));
  }
  return {
    add(piece) {
      if (meter) return meter.add(piece);
      head = Buffer.concat([head, piece]);
      if (head.length >= HEADER_BYTES) start();
    },
    result() {
      if (!meter) start();
      return meter.result();
    },
  };
}
