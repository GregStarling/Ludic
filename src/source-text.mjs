/**
 * Prepares source files for searching: comments become spaces, so nothing in them is taken for code. Everything else
 * keeps its place, so line numbers stay right. Each file is read once from start to end, however long its lines are.
 */

/** How many numbers in a sorted list are smaller than `limit`. */
export function countBelow(sorted, limit) {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle] < limit) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** What can start a comment or a string. An address such as https://ludic.design holds no comment. */
const STARTS = {
  css: /\/\*|["']|url\((?!\s*["'])/gi,
  scss: /\/\*|(?<!:)\/\/|["']|url\((?!\s*["'])/gi,
  js: /\/\*|(?<!:)\/\/|["'`{}/]/g,
  cs: /\/\*|\/\/|"""|\$?@\$?"|["']/g,
  gd: /#|"""|'''|["']/g,
};

const blank = (text) => text.replace(/[^\n]/g, " ");

/** The position after the next `mark`, or the end of the text. */
function after(text, mark, from) {
  const at = text.indexOf(mark, from);
  return at < 0 ? text.length : at + mark.length;
}

/** A forgotten quote, or an apostrophe in plain text, ends with its line. */
function endOfString(text, quote, from) {
  for (let i = from; i < text.length; i += 1) {
    if (text[i] === "\\") i += 1;
    else if (text[i] === quote) return i + 1;
    else if (text[i] === "\n") return i;
  }
  return text.length;
}

/** In JavaScript a / starts a pattern such as /["']/ where a value is expected, and means "divided by" elsewhere. */
function startsPattern(text, at) {
  let i = at - 1;
  while (i >= 0 && /\s/.test(text[i])) i -= 1;
  if (i < 0) return true;
  if (/[\w$]/.test(text[i])) return /(^|[^\w$.])(return|typeof|case|in|of|delete|void|throw|new|else|do|yield|await)$/.test(text.slice(Math.max(0, i - 10), i + 1));
  return !/[)\]}"'`.<]/.test(text[i]);
}

function endOfPattern(text, from) {
  let inClass = false;
  for (let i = from; i < text.length; i += 1) {
    if (text[i] === "\\") i += 1;
    else if (text[i] === "\n") return i;
    else if (text[i] === "[") inClass = true;
    else if (text[i] === "]") inClass = false;
    else if (text[i] === "/" && !inClass) return i + 1;
  }
  return text.length;
}

/** The text without its comments, and where each string in it starts and ends, without the quotes. */
function readCode(text, language) {
  const starts = new RegExp(STARTS[language]);
  const strings = { starts: [], ends: [] };
  function addString(start, end) {
    if (end <= start) return;
    strings.starts.push(start);
    strings.ends.push(end);
  }
  const parts = [];
  let kept = 0;
  // One number for each open ${ in a template string: how many { inside it are still open.
  const open = [];
  function endOfTemplate(from) {
    for (let i = from; i < text.length; i += 1) {
      if (text[i] === "\\") i += 1;
      else if (text[i] === "`") {
        addString(from, i);
        return i + 1;
      } else if (text[i] === "$" && text[i + 1] === "{") {
        addString(from, i);
        open.push(0);
        return i + 2;
      }
    }
    return text.length;
  }
  for (let match; (match = starts.exec(text)); ) {
    const [mark] = match;
    const from = starts.lastIndex;
    let next = from;
    if (mark === "/*" || mark === "//" || mark === "#") {
      next = mark === "/*" ? after(text, "*/", from) : after(text, "\n", from);
      parts.push(text.slice(kept, match.index), blank(text.slice(match.index, next)));
      kept = next;
    } else if (mark === '"""' || mark === "'''") next = after(text, mark, from);
    else if (mark.includes("@")) next = after(text, '"', from);
    else if (/^url/i.test(mark)) next = after(text, ")", from);
    else if (mark === '"' || mark === "'") next = endOfString(text, mark, from);
    else if (mark === "`") next = endOfTemplate(from);
    else if (mark === "/") next = startsPattern(text, match.index) ? endOfPattern(text, from) : from;
    else if (open.length && mark === "{") open[open.length - 1] += 1;
    else if (open.length && open.at(-1) > 0) open[open.length - 1] -= 1;
    else if (open.length) {
      open.pop();
      next = endOfTemplate(from);
    }
    const quote = /["']+$/.exec(mark)?.[0];
    // The apostrophe in "Don't", as plain text in JSX, starts no string.
    const isApostrophe = mark === "'" && /\w/.test(text[match.index - 1] ?? "");
    if (quote && !isApostrophe && text.startsWith(quote, next - quote.length)) addString(from, next - quote.length);
    starts.lastIndex = next;
  }
  return { text: parts.join("") + text.slice(kept), strings };
}

const withoutComments = (text, language) => readCode(text, language).text;

/** Splits a page into its code and its style sheets. Both keep the length of the page. */
function splitPage(text, { hasTags }) {
  const tags = hasTags ? /<!--|<(script|style)(?=[\s>])/gi : /<!--/g;
  const code = [];
  const css = [];
  const strings = { starts: [], ends: [] };
  const add = (codePart, cssPart) => {
    code.push(codePart ?? blank(cssPart));
    css.push(cssPart ?? blank(codePart));
  };
  let kept = 0;
  for (let match; (match = tags.exec(text)); ) {
    add(text.slice(kept, match.index));
    const isComment = match[0] === "<!--";
    const start = after(text, isComment ? "-->" : ">", tags.lastIndex);
    const tag = text.slice(match.index, start);
    kept = start;
    if (isComment) add(blank(tag));
    else {
      add(tag);
      const close = new RegExp(`</${match[1]}`, "gi");
      close.lastIndex = start;
      kept = close.exec(text)?.index ?? text.length;
      const inside = text.slice(start, kept);
      if (/^script$/i.test(match[1])) {
        const script = readCode(inside, "js");
        add(script.text);
        for (const side of ["starts", "ends"]) for (const at of script.strings[side]) strings[side].push(start + at);
      } else add(null, withoutComments(inside, /lang=["']?(scss|less)/i.test(tag) ? "scss" : "css"));
    }
    tags.lastIndex = kept;
  }
  add(text.slice(kept));
  return { code: code.join(""), css: css.join(""), strings };
}

const LANGUAGES = {
  css: ".css .uss .tss",
  scss: ".scss .less",
  js: ".js .mjs .cjs .ts .mts .cts .jsx .tsx",
  page: ".html .htm .svelte .vue",
  xml: ".uxml",
  cs: ".cs",
  gd: ".gd",
  scene: ".tscn .tres",
  unity: ".unity .prefab .asset",
};
const LANGUAGE_OF = new Map(Object.entries(LANGUAGES).flatMap(([language, list]) => list.split(" ").map((ext) => [ext, language])));

/** The language of a file that can set the size of text, from its extension in lower case, or undefined. */
export const languageOf = (ext) => LANGUAGE_OF.get(ext);

const NO_STRINGS = { starts: [], ends: [] };

/** The text of a file without its comments: style sheets in `css`, everything else in `code` with its `strings`. */
export function splitSource(text, language) {
  if (language === "css" || language === "scss") return { code: "", css: withoutComments(text, language), strings: NO_STRINGS };
  if (language === "page" || language === "xml") return splitPage(text, { hasTags: language === "page" });
  if (language === "scene") return { code: text.replace(/^[ \t]*[;#].*$/gm, blank), css: "", strings: NO_STRINGS };
  if (language === "unity") return { code: text, css: "", strings: NO_STRINGS };
  const { text: code, strings } = readCode(text, language);
  return { code, css: "", strings };
}

/** A piece of code without what its strings say. The quotes stay. */
export function withoutStrings(code, { starts, ends }, from, to) {
  let text = "";
  let at = from;
  for (let i = countBelow(ends, from + 1); starts[i] < to; i += 1) {
    text += code.slice(at, Math.max(at, starts[i]));
    at = ends[i];
  }
  return at < to ? text + code.slice(at, to) : text;
}

/** The string in code that holds a position, as `{ start, end }` without its quotes, or null. */
export function stringAround({ starts, ends }, index) {
  const nth = countBelow(starts, index + 1) - 1;
  return nth >= 0 && index < ends[nth] ? { start: starts[nth], end: ends[nth] } : null;
}
