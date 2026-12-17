/** Reads sizes and colors as CSS writes them. Whatever depends on the running page is left for a person. */

import { namedColor } from "./css-colors.mjs";

// A longer value is not a size or a color that somebody typed.
const MAX_LENGTH = 1000;
const MAX_STEPS = 20;
const PIXELS = { "": 1, px: 1, pt: 4 / 3, pc: 16, in: 96, cm: 96 / 2.54, mm: 96 / 25.4, q: 96 / 101.6 };
const USUAL_FONT_SIZE = 16;
const LENGTH = /^\+?(\d+(?:\.\d*)?|\.\d+)([a-z%]*)$/i;
const AROUND = /^(em|ex|ch|lh|ic|cap|%)$/i;
const WINDOW = /^([sld]?v(w|h|i|b|min|max)|cq(w|h|i|b|min|max))$/i;
const TAKES_OVER = /^(inherit|unset|revert|revert-layer)$/i;

const shown = (text) => `"${(text.length > 60 ? `${text.slice(0, 60)}...` : text).replace(/\s+/g, " ")}"`;

/** Splits at the characters that `separator` matches, but not inside brackets. */
function splitOutside(text, separator) {
  if (!separator.test(text)) return [text];
  const parts = [""];
  let depth = 0;
  for (const c of text) {
    if ("([{".includes(c)) depth += 1;
    if (")]}".includes(c)) depth -= 1;
    if (depth <= 0 && separator.test(c)) parts.push("");
    else parts[parts.length - 1] += c;
  }
  return parts.map((part) => part.trim());
}

/** Follows var(--name), $name and @name to what they stand for. Returns `{ text }` or the reason `{ why }`. */
function follow(value, variables) {
  if (value.length > MAX_LENGTH) return { why: `${shown(value)} is too long to read` };
  let text = value.replace(/![a-z]+$/i, "").trim();
  for (let step = 0; step < MAX_STEPS; step += 1) {
    const [, custom, fallback] = /^var\(\s*(--[\w-]+)\s*(?:,(.*))?\)$/is.exec(text) || [];
    const name = custom || /^(?:[\w-]+\.)?([$@][\w-]+)$/.exec(text)?.[1];
    if (!name) return { text };
    const values = variables.get(name) ?? new Set();
    // There can be thousands, so only the first ones are read.
    const [first, second, third] = values;
    if (values.size > 1) return { why: `${name} has ${values.size} values in this project, such as ${[first, second, third].filter(Boolean).join(", ")}` };
    if (!values.size && !fallback?.trim()) return { why: `${name} gets its value somewhere that Ludic cannot see` };
    text = (first ?? fallback).replace(/![a-z]+$/i, "").trim();
  }
  return { why: `${shown(value)} leads back to itself` };
}

/**
 * A text size in pixels: `{ px }`, also with `grows` for the smallest size of a clamp() or with `rem` for the base it used.
 * `{ why }` gives the reason when it cannot be known. Null means that the value sets no size of its own.
 */
export function readSize(value, facts, { isRoot = false, depth = 0 } = {}) {
  // A variable can lead back to itself through a clamp().
  if (depth > MAX_STEPS) return { why: `${shown(value)} leads back to itself` };
  const followed = follow(value.trim(), facts.variables);
  if (followed.why) return followed;
  const { text } = followed;
  if (!text || TAKES_OVER.test(text)) return null;
  const clamp = /^clamp\((.*)\)$/is.exec(text);
  if (clamp) {
    const smallest = readSize(splitOutside(clamp[1], /,/)[0], facts, { isRoot, depth: depth + 1 });
    return smallest?.px ? { ...smallest, grows: true } : { why: `${shown(text)} changes while the game runs` };
  }
  const [, number, unitText] = LENGTH.exec(text) || [];
  if (!number) return { why: `${shown(text)} is worked out while the game runs, or written in a way that Ludic cannot read` };
  const amount = Number(number);
  const unit = unitText.toLowerCase();
  // Libraries for 3D text measure it in units of the world.
  if (!unit && amount > 0 && amount < 1) return { why: `${shown(text)} has no unit and is too small to be in pixels` };
  if (Object.hasOwn(PIXELS, unit)) return { px: amount * PIXELS[unit] };
  if (isRoot && (unit === "rem" || unit === "em")) return { px: amount * USUAL_FONT_SIZE };
  if (isRoot && unit === "%") return { px: (amount * USUAL_FONT_SIZE) / 100 };
  if (unit === "rem") return facts.rem.px ? { px: amount * facts.rem.px, rem: facts.rem.px } : { why: `${shown(text)} depends on the text size of the html element, which has no single value that Ludic can read` };
  if (AROUND.test(unit)) return { why: `${shown(text)} depends on the size of the text around it` };
  if (WINDOW.test(unit)) return { why: `${shown(text)} depends on the size of the window` };
  return { why: `Ludic does not know the unit of ${shown(text)}` };
}

/** The size in a whole `font` value such as "bold 12px/1.4 Arial". Undefined means that there is none in it. */
export function readFontSize(value, facts) {
  const followed = follow(value.trim(), facts.variables);
  if (followed.why) return followed;
  if (TAKES_OVER.test(followed.text)) return null;
  let doubt;
  for (const part of splitOutside(followed.text, /\s/)) {
    // The line height follows the slash.
    const [word, lineHeight] = splitOutside(part, /\//);
    const unit = LENGTH.exec(word)?.[2].toLowerCase();
    const isSize = unit ? Object.hasOwn(PIXELS, unit) || unit === "rem" || AROUND.test(unit) || WINDOW.test(unit) : /^((clamp|calc|min|max|var)\(|[$@][\w-])/i.test(word);
    if (isSize) {
      const size = readSize(word, facts);
      if (size?.px) return size;
      doubt ??= size;
    }
    if (lineHeight !== undefined) break;
  }
  return doubt;
}

/** A color as [red, green, blue], with its opacity from 0 to 1 as a fourth number when it is see-through. Otherwise null. */
export function parseColor(value) {
  const text = value.trim();
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(namedColor(text) ?? text)?.[1];
  let parts;
  if (hex) {
    const full = hex.length < 6 ? hex.replace(/./g, "$&$&") : hex;
    parts = full.match(/../g).map((pair) => parseInt(pair, 16));
    if (parts.length > 3) parts[3] /= 255;
  } else {
    const [, kind, inside] = /^(rgb|hsl)a?\(([^()]{1,100})\)$/i.exec(text) || [];
    const words = inside?.split(/[\s,/]+/).filter(Boolean) ?? [];
    const numbers = words.map((word) => Number(/^(-?(?:\d+(?:\.\d*)?|\.\d+))(%|deg)?$/.exec(word)?.[1] ?? NaN));
    if (![3, 4].includes(numbers.length) || numbers.some(Number.isNaN)) return null;
    const isPercent = words.map((word) => word.endsWith("%"));
    const opacity = numbers.length > 3 ? [isPercent[3] ? numbers[3] / 100 : numbers[3]] : [];
    const colors = /rgb/i.test(kind) ? numbers.slice(0, 3).map((n, i) => (isPercent[i] ? n * 2.55 : n)) : fromHsl(numbers);
    parts = [...colors.map((n) => Math.min(255, Math.max(0, n))), ...opacity];
  }
  return parts[3] >= 1 ? parts.slice(0, 3) : parts;
}

function fromHsl([hue, saturation, lightness]) {
  const light = lightness / 100;
  const spread = (saturation / 100) * Math.min(light, 1 - light);
  const channel = (n) => {
    const k = (((n + hue / 30) % 12) + 12) % 12;
    return 255 * (light - spread * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return [channel(0), channel(8), channel(4)];
}

/** The color that a style rule sets, as `{ color }` or the reason `{ why }`. Null when it sets none of its own. */
export function readColor(value, facts, { isBackground = false } = {}) {
  const followed = follow(value.trim(), facts.variables);
  if (followed.why) return followed;
  const { text } = followed;
  if (!text || TAKES_OVER.test(text) || /^(initial|none|transparent|currentcolor)$/i.test(text)) return null;
  const words = isBackground ? splitOutside(text, /\s/) : [text];
  const colors = words.map((word) => parseColor(word)).filter(Boolean);
  const hasPicture = /(url|gradient|image|image-set|element|cross-fade)\(/i.test(text);
  if (colors.length !== 1 || hasPicture) return { why: `${shown(text)} is not one plain color that Ludic can read` };
  return { color: colors[0] };
}

/** sRGB 0–255 as light intensity 0–1. */
export const toLinear = (value) => {
  const v = value / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

/** The contrast ratio that WCAG defines, from 1 to 21. */
export function contrastRatio(a, b) {
  const light = (c) => 0.2126 * toLinear(c[0]) + 0.7152 * toLinear(c[1]) + 0.0722 * toLinear(c[2]);
  const [high, low] = [light(a), light(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}
