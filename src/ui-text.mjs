/**
 * Finds text sizes and text colors that are written in a project's files. A size that Ludic finds but cannot turn into
 * pixels comes back with the reason, so that a person looks at it.
 */

import { contrastRatio, readColor, readFontSize, readSize } from "./css-values.mjs";
import { countBelow, languageOf, splitSource, stringAround, withoutStrings } from "./source-text.mjs";

const MAX_EXPRESSION = 300;
const MAX_CALL = 1000;
const MAX_BEFORE = 200;
const WORKED_OUT = "is worked out while the game runs";

// The names that set a text size in code, page attributes and Godot scenes, with what follows them. A name before a
// comma is an argument, as in setProperty("font-size", "9px"). A largest size is a limit, not a size in use.
// A property in C# has its { get; set; } in between.
const SIZE_NAME = /(?<!max[-_]?)(?:font[-_]?size|font_sizes\/\w{1,64})(\\?["'`]\]?)?\s*(?:\{[\w\s;]{1,80}\}\s*)?(\??:=?|[-+*/]?=(?![=>])|,)\s*/gi;
const FONT_NAME = /(?<![\w$-])(?:font(\\?["'`]\]?)?\s*(=(?![=>])|:|,)|setFont\s*(\())\s*/g;
const SIZE_CALL = /(?<!\b(?:func|function|void|def)\s{1,9})\b(?:(add_?theme_?font_?size_?override|set_?font_?size)|draw_?(?:multiline_?)?string)\s*\(/gi;
const DRAW_STRING_SIZE = 5;
// In "fontSize: number = 9" the name of the type comes before the size.
const TYPE = /(?:number|string|int|float|any|unknown|boolean|String|Variant)\b(?![.(])[^=;,(){}\n]{0,80}(=(?![=>]))?\s*/y;
const UNITY_SIZES = [
  /^[ \t]*m_fontSize:[ \t]*([\d.]{1,20})/gim,
  // A prefab that changes the size of another one.
  /propertyPath:[ \t]*(?:[\w.[\]]{1,200}\.)?m_fontSize[ \t]*\r?\n[ \t]*value:[ \t]*([\d.]{1,20})/gi,
];
const CUSTOM_PROPERTY = /(?<![\w-])(?<!var\(\s{0,9})(--[a-z_][\w-]{0,63})["'`]?\]?\s*[:,]\s*/gi;
// Calls whose arguments can be a name and then its value. In others, such as gui.add(style, "fontSize", 10, 72), the
// numbers mean something else.
const SETTER = /(^|\.)(set|set_?(property|attribute|attributeNS|style|deferred|indexed)|css|attr|style|prop|tween_?property|call_?deferred)$/i;
// Calls that write to a log or stop the program. Their text is for developers.
const MESSAGE_CALL = /^new\s.*(error|exception)$|(^|\.)(console\.\w+|(debug|logger|log)\.(log|print|info|warn|error|debug|trace|assert)\w*|log|assert|print(s|t|f|ln|raw|_?(err|rich|debug|verbose))?|push_?(error|warning))$/i;

function lineFinder(text) {
  const ends = [];
  for (let at = text.indexOf("\n"); at >= 0; at = text.indexOf("\n", at + 1)) ends.push(at);
  return (index) => countBelow(ends, index) + 1;
}

/** Every style rule that declares something. Rules inside others come out as rules of their own. */
function readRules(css) {
  const rules = [];
  // For each open {, where its selector starts and ends, or the rule once something was declared in it.
  const open = [];
  let top;
  let from = 0;
  function newRule([start, end]) {
    const text = css.slice(start, end);
    const rule = { selector: text.trim(), at: end - text.trimStart().length, declarations: [] };
    rules.push(rule);
    return rule;
  }
  function currentRule() {
    if (!open.length) return (top ??= newRule([0, 0]));
    if (Array.isArray(open.at(-1))) open.push(newRule(open.pop()));
    return open.at(-1);
  }
  const declare = (end) => {
    const part = css.slice(from, end);
    const colon = part.indexOf(":");
    const name = part.slice(0, Math.max(0, colon)).trim();
    if (!/^[$@]?[-\w]{1,80}$/.test(name)) return;
    currentRule().declarations.push({ name, value: part.slice(colon + 1).trim(), at: from + part.length - part.trimStart().length });
  };
  // Addresses, strings and #{...} may hold the characters that separate rules. A string without an end stops with its line.
  for (const { 0: mark, index } of css.matchAll(/url\([^"'()]*\)|"[^"\\\n]*(?:\\[^][^"\\\n]*)*"?|'[^'\\\n]*(?:\\[^][^'\\\n]*)*'?|[#@]\{[^{}]*\}|[{};]/gi)) {
    if (!"{};".includes(mark)) continue;
    if (mark === "{") open.push([from, index]);
    else {
      declare(index);
      if (mark === "}") open.pop();
    }
    from = index + 1;
  }
  declare(css.length);
  return rules;
}

// The next three read a short piece of code, so that a missing bracket or quote cannot make them read a whole file.

function afterString(piece, start) {
  for (let i = start + 1; i < piece.length; i += 1) {
    if (piece[i] === "\\") i += 1;
    else if (piece[i] === piece[start]) return i + 1;
    else if (piece[i] === "\n" && piece[start] !== "`") return i;
  }
  return piece.length;
}

/** The position after the bracket that closes the one at `start`. */
function afterBrackets(piece, start) {
  const marks = /["'`()[\]{}]/g;
  marks.lastIndex = start;
  let depth = 0;
  for (let match; (match = marks.exec(piece)); ) {
    if ("([{".includes(match[0])) depth += 1;
    else if (")]}".includes(match[0])) depth -= 1;
    else marks.lastIndex = afterString(piece, match.index);
    if (depth === 0) return match.index + 1;
  }
  return piece.length;
}

/**
 * One value in code: a string without its quotes, or everything up to the end of the expression, but nothing after
 * `limit`. `isPart` is true for a string that the code goes on to change, as in "9" + unit.
 */
function readExpression(code, start, limit = code.length) {
  const piece = code.slice(start, Math.min(limit, start + MAX_EXPRESSION));
  if (/^["'`]/.test(piece)) {
    const end = afterString(piece, 0);
    const isWhole = end > 1 && piece[end - 1] === piece[0];
    return { start, end: start + end, isString: true, text: piece.slice(1, isWhole ? end - 1 : end), isPart: !isWhole || /^\s*[+.?*%]/.test(piece.slice(end, end + 20)) };
  }
  const ends = /[;,)\]}\n"'`<>\\([{]/g;
  let end = piece.length;
  for (let match; (match = ends.exec(piece)); ) {
    end = match.index;
    if (!"([{".includes(match[0])) break;
    ends.lastIndex = end = afterBrackets(piece, end);
    if (end === piece.length) break;
    end = piece.length;
  }
  return { start, end: start + end, isString: false, text: piece.slice(0, end).trim(), isPart: false };
}

/** Where each argument of a call starts, and where the call ends. Null when its end is not found. */
function readCall(code, start) {
  const piece = code.slice(start, start + MAX_CALL);
  const marks = /["'`()[\]{},]/g;
  const starts = [0];
  for (let match; (match = marks.exec(piece)); ) {
    const { 0: mark, index } = match;
    if (mark === ")") return { starts: starts.filter((from) => piece.slice(from, index).trim()).map((from) => start + from + piece.slice(from).search(/\S/)), end: start + index };
    if (mark === ",") starts.push(index + 1);
    if (/["'`]/.test(mark)) marks.lastIndex = afterString(piece, index);
    if ("([{".includes(mark)) marks.lastIndex = afterBrackets(piece, index);
  }
  return null;
}

/** The names of the calls that hold a position, from the inside out. An object or a list on the way has the name "". */
function callsAround({ code, strings }, index) {
  const names = [];
  const before = withoutStrings(code, strings, Math.max(0, index - MAX_BEFORE), index);
  for (const [mark, name] of before.matchAll(/(?<![\w$.])((?:new\s{1,9})?[\w$.]*)\(|[[{)\]}]/g)) {
    if (")]}".includes(mark)) names.pop();
    else names.push(name ?? "");
  }
  return names.reverse();
}

/** Whether something is inside a call such as console.log("font-size:", 9). */
const isInMessage = (calls) => calls.some((name) => MESSAGE_CALL.test(name));

/**
 * The value at `at` that code gives to a name at `nameAt`. `isInText` is true when both are in one string, such as
 * "font-size: 9px; color: red". There the value ends with the string at the latest.
 */
function readValue({ code, strings }, nameAt, at) {
  const around = stringAround(strings, nameAt);
  const isInText = around !== null && at <= around.end;
  const value = readExpression(code, at, isInText ? around.end : undefined);
  // A number at the end of "font-size: 1" + digit may go on. One with a unit is complete.
  const goesOn = isInText && value.end === around.end && /^(["'`]\s*\+|\$\{)/.test(code.slice(around.end, around.end + 20));
  return { ...value, isInText, isPart: value.isPart || (goesOn && /^[\d.]*$/.test(value.text)) };
}

/** Whether "name", value are the arguments of a call that sets a value. A string such as "9px" can only be one. */
const isSet = (code, valueAt, calls) => /^["'`][\d.]+[a-z%]/i.test(code.slice(valueAt, valueAt + 20)) || SETTER.test(calls[0] ?? "");

/** A value that is worked out while the game runs, as the code writes it. */
function shownCode(code, { start, end, isString }) {
  const rest = isString ? code.slice(end, end + 60).split(/[;,)\n]/)[0] : "";
  return `${code.slice(start, Math.min(end, start + 60))}${rest}`.trim();
}

/** The size that one expression in code stands for. */
function sizeOf({ isString, text, isPart }, language, facts, options) {
  if (isPart) return { why: WORKED_OUT };
  if (isString) return readSize(text, facts, options);
  let value = text.replace(/^(null|undefined|StyleKeyword\.\w+)$/, "");
  if (language === "cs") {
    for (let inner; (inner = /^new\s+(?:Style)?Length\s*\(([^]*)\)$/.exec(value)?.[1]); ) value = inner.trim();
    value = value.replace(/\s*,\s*LengthUnit\.Pixel$/, "").replace(/\s*,\s*LengthUnit\.Percent$/, "%").replace(/^([\d.]+)f$/i, "$1");
  }
  // In "var font_size := 9: set = resize" the rest is about the property.
  if (language === "gd") value = value.replace(/^([\d.]+)\s*:.*$/, "$1");
  return readSize(value, facts, options);
}

/** Sizes in JavaScript, C#, GDScript, page attributes and Godot scenes. */
function sizesInCode(source, facts) {
  const { code, language } = source;
  const found = [];
  let read = 0;
  let last = { index: -1 };
  const callsAt = (index) => (last.index === index ? last : (last = { index, calls: callsAround(source, index) })).calls;
  const add = (match, value, size, more) => {
    if (!size || isInMessage(callsAt(match.index))) return;
    const what = () => (value.isInText ? `what follows "${match[0].trim()}"` : shownCode(code, value));
    found.push({ at: match.index, ...size, ...(size.why === WORKED_OUT && { why: `${what()} ${WORKED_OUT}` }), ...more });
    // What belongs to this value is not searched again.
    read = value.end;
  };

  for (const match of code.matchAll(SIZE_NAME)) {
    const [whole, closingQuote, sign] = match;
    let at = match.index + whole.length;
    if (match.index < read || (sign === "," && !(closingQuote && isSet(code, at, callsAt(match.index))))) continue;
    if (/\bcase\s+["'`][\w-]*$/.test(code.slice(Math.max(0, match.index - 40), match.index))) continue;
    TYPE.lastIndex = at;
    const type = sign.endsWith(":") && TYPE.exec(code);
    if (type && !type[1]) continue;
    if (type) at += type[0].length;
    // fontSize={9} in JSX.
    if (sign === "=" && code[at] === "{") at += 1;
    const value = readValue(source, match.index, at);
    const isRoot = /documentElement\s{0,9}\.\s{0,9}style\s{0,9}\.\s{0,9}$/.test(code.slice(Math.max(0, match.index - 60), match.index));
    const isChange = /^[-+*/]/.test(sign);
    const size = isChange ? { why: WORKED_OUT } : sizeOf(value, language, facts, { isRoot });
    // In a string, only CSS writes font-size. Other names, and several plain words, are part of a message.
    const isMessage = value.isInText && ((!closingQuote && whole[4] !== "-") || /^[\w.-]+[ \t]+\w/.test(value.text));
    if (!(isMessage && size?.why)) add(match, isChange ? { ...value, start: match.index } : value, size, { isRoot });
  }

  read = 0;
  for (const match of code.matchAll(SIZE_CALL)) {
    if (match.index < read) continue;
    const call = readCall(code, match.index + match[0].length);
    const at = match[1] ? call?.starts.at(-1) : call?.starts[DRAW_STRING_SIZE];
    if (at === undefined) continue;
    const value = readExpression(code, at);
    add(match, value, sizeOf(value, language, facts));
    read = call.end;
  }

  if (language !== "js" && language !== "page") return found;
  read = 0;
  for (const match of code.matchAll(FONT_NAME)) {
    const [whole, closingQuote, sign, call] = match;
    const at = match.index + whole.length;
    if (match.index < read || (sign === "," && !(closingQuote && isSet(code, at, callsAt(match.index))))) continue;
    const value = readValue(source, match.index, at);
    // Phaser's bitmap text takes the name of a font and then its size.
    const second = call && /^\s*,\s*(?=[^\s"'`])/.exec(code.slice(value.end, value.end + 20));
    if (second) {
      const size = readExpression(code, value.end + second[0].length);
      add(match, size, sizeOf(size, language, facts));
      continue;
    }
    const before = code.slice(Math.max(0, match.index - 20), match.index);
    const isOnObject = (call || sign === "=") && !value.isInText && /\.\s*$/.test(before) && !/\b(this|super)\s*\.\s*$/.test(before);
    const isKnown = value.isString ? !value.isPart && !value.text.includes("${") : call && /^(\{[^]*|undefined|null|)$/.test(value.text);
    const size = readFontSize(value.text, facts);
    // Other things are called "font" too, such as the file of a 3D font. They have no unit such as px.
    const holdsUnit = () => /["'`}]\s{0,3}(px|pt|r?em|vw|vh)\b/.test(code.slice(value.start, value.end + 20).split(/[,;\n]/)[0]);
    if (size) add(match, value, size);
    else if (size === undefined && ((isOnObject && !isKnown) || holdsUnit())) add(match, value, { why: WORKED_OUT });
  }
  return found;
}

function sizesInRules(rules, facts) {
  const found = [];
  for (const { selector, declarations } of rules) {
    const names = selector.split(",").map((name) => name.trim().toLowerCase());
    const place = { isRoot: names.includes("html") || names.includes(":root"), isBody: names.includes("body") };
    for (const { name, value, at } of declarations) {
      const size = /^font-size$/i.test(name) ? readSize(value, facts, place) : /^font$/i.test(name) ? readFontSize(value, facts) : null;
      if (size) found.push({ at, ...size, ...place });
      else if (size === undefined) found.push({ at, why: `"${value.slice(0, 60)}" holds no size that Ludic can read` });
    }
  }
  return found;
}

/** What the rest of this module needs to know about one file, or null for a file that cannot set the size of text. */
export function readSource(content, ext) {
  const language = languageOf(ext);
  if (!language) return null;
  const { code, css, strings } = splitSource(content, language);
  const rules = css ? readRules(css) : [];
  const variables = rules.flatMap((rule) => rule.declarations).filter(({ name }) => /^([$@]|--)/.test(name)).map(({ name, value }) => [name, value.replace(/!default$/, "").trim()]);
  if (language === "js" || language === "page") {
    for (const match of code.matchAll(CUSTOM_PROPERTY)) {
      if (isInMessage(callsAround({ code, strings }, match.index))) continue;
      const value = readValue({ code, strings }, match.index, match.index + match[0].length);
      if (value.isPart) variables.push([match[1], `${match[1]}: ${value.text}...`]);
      else if (value.text) variables.push([match[1], value.text]);
    }
  }
  return { language, code, strings, rules, variables, lineAt: lineFinder(content) };
}

/**
 * What the style sheets and scripts of a project say about sizes in all of its other files: the values of variables, the
 * size of 1rem, and whether `body` has a size of its own.
 */
export function gatherFacts(sources) {
  const facts = { variables: new Map(), rem: { px: 16 }, hasBodySize: false };
  const roots = new Set();
  const alone = { ...facts, variables: new Map() };
  for (const source of sources) {
    const { code, rules, variables } = source;
    for (const [name, value] of variables) facts.variables.set(name, (facts.variables.get(name) ?? new Set()).add(value));
    const sizes = sizesInRules(rules, alone);
    if (code.includes("documentElement")) sizes.push(...sizesInCode(source, alone));
    for (const size of sizes) if (size.isRoot) roots.add(size.px);
    facts.hasBodySize ||= sizes.some((size) => size.isBody);
  }
  if (roots.size) facts.rem = { px: roots.size === 1 ? [...roots][0] : undefined };
  return facts;
}

/** In SCSS and Less, a variable that a file sets itself hides one with the same name in another file. */
function factsFor({ language, variables }, facts) {
  if (language !== "scss") return facts;
  const own = new Map();
  for (const [name, value] of variables) if (!name.startsWith("--")) own.set(name, (own.get(name) ?? new Set()).add(value));
  return own.size ? { ...facts, variables: new Map([...facts.variables, ...own]) } : facts;
}

/** Every text size in a file, in order: `{ line, px }`, or `{ line, why }` when it cannot be turned into pixels. */
export function findTextSizes(source, project = gatherFacts([source])) {
  const { language, code, lineAt } = source;
  const facts = factsFor(source, project);
  const found =
    language === "unity"
      ? UNITY_SIZES.flatMap((pattern) => [...code.matchAll(pattern)].map((m) => ({ at: m.index + m[0].length - 1, px: Number(m[1]) })))
      : [...sizesInRules(source.rules, facts), ...sizesInCode(source, facts)];
  const sizes = new Map();
  for (const { at, isRoot, isBody, ...size } of found.sort((a, b) => a.at - b.at)) {
    // Text that sets no size of its own has the size of `body`. The size of `html` is then only the base for rem.
    if (isRoot && !isBody && facts.hasBodySize) continue;
    const line = lineAt(at);
    // Unity writes 0 where a size comes from somewhere else.
    if (size.why || size.px > 0) sizes.set(`${line}:${size.px ?? size.why}`, { line, ...size });
  }
  return [...sizes.values()];
}

/** Style rules that set both a text color and a background: `{ line, name, ratio }`, or with `why` in place of the ratio. */
export function findTextContrast(source, project = gatherFacts([source])) {
  const facts = factsFor(source, project);
  const found = [];
  for (const { selector, at, declarations } of source.rules) {
    const last = (...names) => declarations.filter((d) => names.includes(d.name.toLowerCase())).at(-1)?.value ?? "";
    const front = readColor(last("color"), facts);
    // A picture covers the background color, whichever of them comes first.
    const picture = readColor(last("background", "background-image"), facts, { isBackground: true });
    const back = picture?.why ? picture : readColor(last("background", "background-color"), facts, { isBackground: true });
    if (!front || !back) continue;
    const rule = { line: source.lineAt(at), name: selector.split("\n").at(-1).trim() };
    if (front.why || back.why) found.push({ ...rule, why: front.why ?? back.why });
    else if (back.color.length > 3) found.push({ ...rule, why: "its background is see-through, so the color depends on what is behind it" });
    else {
      const [, , , opacity = 1] = front.color;
      const mixed = front.color.slice(0, 3).map((c, i) => c * opacity + back.color[i] * (1 - opacity));
      found.push({ ...rule, ratio: contrastRatio(mixed, back.color) });
    }
  }
  return found.sort((a, b) => a.line - b.line);
}
