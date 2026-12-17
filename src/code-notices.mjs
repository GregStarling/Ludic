/** Reads the first lines of a script to see whether somebody else owns it. */

import fs from "node:fs";

const HEAD_BYTES = 4096;
const COMMENTS = /\/\*[\s\S]*?(?:\*\/|(?![\s\S]))|"""[\s\S]*?(?:"""|(?![\s\S]))|^[ \t]*(?:\/\/|#|--).*/gm;

/** Lua's long comments, and the long strings in which Lua libraries keep their license. */
const LUA_BLOCKS = /\[\[[\s\S]*?(?:\]\]|(?![\s\S]))/g;

/** How each license is named, and how its text begins when it has no title. "mit" is also an ordinary German word. */
const LICENSES = {
  mit: /\bMIT\b|free of charge, to any person obtaining/,
  isc: /\bISC\b|permission to use, copy, modify, and(?:\/or)? distribute/i,
  zlib: /\bzlib\b/i,
  bsd: /\bBSD\b|redistribution and use in source and binary forms/i,
  apache: /\bApache\b/i,
  mpl: /\bMPL\b|\bMozilla Public\b/i,
  boost: /\bBSL-1\.0\b|\bBoost Software\b/i,
  agpl: /\bAGPL|\bAffero General Public\b/i,
  lgpl: /\bLGPL|\b(?:Lesser|Library) General Public\b/i,
  gpl: /\bGPL|\bGNU General Public\b/i,
  cc0: /\bCC0\b|\bCC Zero\b/i,
  cc: /\bCC[- ]BY\b|\bCreative Commons Attribution\b/i,
  "public domain": /\bUnlicense\b|\bpublic domain\b/i,
};
const namesLicense = (text) => Object.values(LICENSES).some((name) => name.test(text));

/** Wordings that people use to state a license, and hardly ever for anything else. */
const STATEMENT = /@licen[sc]e\b|SPDX-License-Identifier|\blicen[sc]ed under\b|permission is hereby granted|\b(?:in|into|to) the public domain\b/i;
/** "Released under the zlib license" states one. "Under the license plate" does not. */
const UNDER_LICENSE = /(?:[\w-]{1,20} )?\b(?:under|governed by) (?:[\w.-]+ ){0,10}?licen[sc]e\b/gi;
const HANDED_OUT = /^(?:released|distributed|published|provided|available)\b|\bterms\b/i;
const LICENSE_TITLE = /^[\w .-]{0,40}?\blicen[sc]e\b/i;
/** After "License:" comes a license, a web address or an abbreviation such as WTFPL. */
const LICENSE_FIELD = /^licen[sc]e\s*:\s*(.+)/i;
const LICENSE_VALUE = /^(?:see\b|https?:|Proprietary\b|Commercial\b|\S*[A-Z0-9]\S*[A-Z0-9])/;
const RESERVED = /(?<!["'])\ball rights reserved\W*$/i;

const COPYRIGHT = /^(.*?)((?:(?:\bcopyright\b|©|\(c\)|SPDX-FileCopyrightText)[\s:,]*)+)(.*)$/i;
const YEAR = /\b(?:19|20)\d\d\b/;
/** (a), (b), (x): a list or the buttons of a controller, in which (c) is not a copyright sign. */
const LISTED_LETTER = /(?:^|[^\p{L}])\((?!c\))\p{L}\)/iu;
/** Parts of a game that show a notice. "Copyright Screen" names no owner. */
const SHOWS_NOTICE = /\b(?:screen|scene|page|panel|menu|dialog|text|label|line|string|message|notice|info|information|footer|header|button|symbol|sign|year|date)\b/i;
/** The end of a sentence that goes on with the word copyright, such as "Draws the". */
const IN_SENTENCE = /\b(?:the|an?|our|your|this|no|of|(?:show|draw|print|display|render|add)s?)\s*$/i;

/** The owner that a line names, or null if the line only happens to contain the word. The owner is empty if a notice names nobody. */
function ownerIn(line, comments) {
  const [, before, marks, rest] = COPYRIGHT.exec(line) ?? [];
  if (!marks || IN_SENTENCE.test(before)) return null;
  const owner = rest.replace(/^(?:\d{4}\b|present\b|by\b|[\s,:–—-])+/i, "");
  const isName = /^[\p{Lu}\p{Lo}]/u.test(owner);
  const startsLine = !/[\p{L}\p{N}][^|]*$/u.test(before);
  const isAboutNotice = SHOWS_NOTICE.test(rest) && !RESERVED.test(rest);
  const isNotice = () => {
    if (/^(?:19|20)\d\d\b/.test(rest)) return isName || (startsLine && !isAboutNotice);
    if (isAboutNotice) return false;
    if (RESERVED.test(rest) || /copyright.*(?:©|\(c\))|(?:©|\(c\)).*copyright|SPDX/i.test(marks)) return isName || startsLine;
    if (!isName) return false;
    if (YEAR.test(rest)) return true;
    const isKeyHint = /^\(c\)\W*$/i.test(marks) && (LISTED_LETTER.test(comments) || !(/licen[sc]e|copyright/i.test(comments) || namesLicense(comments)));
    return startsLine && !isKeyHint;
  };
  if (!isNotice()) return null;
  return owner
    .replace(/<[^>]*>|\([^)]*\)/g, " ")
    .split(/[<(|"]|https?:|\bSPDX-|\ball rights\b|\blicen[sc]ed\b|\breleased\b|\bunder\b|(?<=\p{L}{3})\.\s|\s[–—-]\s|\*\//iu)[0]
    .replace(/\s+(?=,)/g, "")
    .replace(/[\s,.]*(?:\b\d{4}\b[\s,.–—-]*)*$/, "");
}

const linesOf = (text) => text.split(/\r?\n/).map((line) => line.replace(/^[\s/*#;!@<-]+/, ""));
const ownersIn = (text) => linesOf(text).map((line) => ownerIn(line, text)).filter((owner) => owner !== null);

function statesLicense(comments) {
  const inOneLine = comments.split(/\r?\n/).map((line) => line.replace(/^[\s/*#;!-]+/, "")).join(" ").replace(/\s+/g, " ");
  const under = inOneLine.match(UNDER_LICENSE) || [];
  return STATEMENT.test(inOneLine) || under.some((part) => HANDED_OUT.test(part) || namesLicense(part)) || linesOf(comments).some((line) => {
    const value = LICENSE_FIELD.exec(line)?.[1];
    if (value) return namesLicense(value) || LICENSE_VALUE.test(value);
    return namesLicense(LICENSE_TITLE.exec(line)?.[0] ?? "");
  });
}

/** An abbreviation after "License:" or a tag. "SEE LICENSE IN ..." is none. */
const SHORT_NAME = /(?:SPDX-License-Identifier:|@licen[sc]e|\b[Ll]icen[sc]e:) ?(?!SEE\b|LICEN)([A-Z0-9][\w.+-]*[A-Z0-9][\w.+-]*)/g;
/** "See LICENSE" in the user's own scripts means the license file of the project. */
const POINTS_TO_FILE = /\bLICEN[SC]E\b|\blicen[sc]e file\b/;

/** The licenses that a text names. A short name that is not in the list above stands for itself. */
export function licensesIn(text) {
  const inOneLine = text.replace(/\s+/g, " ");
  const named = Object.keys(LICENSES).filter((key) => LICENSES[key].test(inOneLine));
  const others = [...inOneLine.matchAll(SHORT_NAME)].map((m) => m[1]).filter((id) => !namesLicense(id));
  return [...named, ...others];
}

function readHead(file) {
  const fd = fs.openSync(file, "r");
  try {
    const bytes = Buffer.alloc(HEAD_BYTES);
    return bytes.toString("utf8", 0, fs.readSync(fd, bytes, 0, HEAD_BYTES, 0));
  } finally {
    fs.closeSync(fd);
  }
}

const plain = (name) => (name.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).join(" ");

/** Words that stand beside a name and name nobody: "Maya Lin and contributors", "Acme, Inc." */
const NOBODY = /^(?:(?:the|all|other|its|her|his|their) )*(?:contributors|others|friends|affiliates|inc|incorporated|ltd|limited|llc|gmbh|co|corp|et al)$/;

/** Everyone in a list such as "Greta Lind, Tom Berg & friends". */
const peopleIn = (owner) => owner.replace(/\b\d{4}\b/g, " ").split(/[,;&+/]|\band\b/i).map(plain).filter((name) => name && !NOBODY.test(name));

/** "Maya Lin" also stands for "Maya Lin Games", but a single word such as "John" only for itself. */
const isSame = (owner, name) => owner === name || (name.includes(" ") && owner.startsWith(`${name} `));

/** What a license file says: whom it names as owners, and which licenses it states. */
export function readLicense(file) {
  const head = readHead(file);
  return { owners: ownersIn(head), licenses: licensesIn(head) };
}

/**
 * The notice of somebody else: { owner }, with an empty owner if nobody is named. Otherwise null.
 * `own.names` stand for the user. `own.licenses` are those the project states, or null if it states nothing about itself.
 */
export function foreignNotice(file, own) {
  const head = readHead(file);
  const comments = [...(head.match(COMMENTS) || []), ...(/\.lua$/i.test(file) ? head.match(LUA_BLOCKS) || [] : [])].join("\n");
  const ownNames = own.names.flatMap((name) => [plain(name), ...peopleIn(name)]).filter(Boolean);
  const isOwn = (owner) => {
    const people = peopleIn(owner);
    return ownNames.includes(plain(owner)) || (people.length > 0 && people.every((person) => ownNames.some((name) => isSame(person, name))));
  };
  const owners = ownersIn(comments);
  const named = owners.filter(Boolean);
  const foreign = named.find((owner) => !isOwn(owner));
  if (foreign) return { owner: foreign.slice(0, 80) };
  const isLicensed = statesLicense(comments);
  if (named.length || !(isLicensed || owners.length || linesOf(comments).some((line) => RESERVED.test(line)))) return null;
  const licenses = licensesIn(comments);
  // A license that nobody here knows is not the same one as the project's.
  const isOwnLicense = own.licenses && (licenses.length ? licenses.every((name) => own.licenses.includes(name)) : !isLicensed || POINTS_TO_FILE.test(comments));
  return isOwnLicense ? null : { owner: "" };
}
