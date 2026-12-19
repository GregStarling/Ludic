/**
 * Gaps: things a creator asked for that Ludic's catalog or spellbook could not answer.
 *
 * A gap is a short, generic need ("jetpack flight physics", for the browser), never the
 * creator's own words or anything about their game. It is kept on the creator's computer
 * (`~/.ludic/gaps.json`, or the file LUDIC_GAPS names). It leaves only when the creator sends
 * it with `ludic gap-send`, which asks them in their own terminal every time, shows exactly
 * what goes out, and opens a pre-filled request on Ludic's GitHub that they submit themselves.
 * See handbook/methods/proven-tools.md (LUDIC-M20).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { requirePerson } from "./person.mjs";
import { getLudicVersion } from "./version.mjs";

export const GAP_PLATFORMS = ["browser", "phone", "computer", "console", "vr", "any"];
export const GAP_KINDS = ["tool", "spell"];
export const GAP_ISSUES = "https://github.com/GregStarling/Ludic/issues/new";
const NEED_MAX = 100;

export function gapsFile() {
  return path.resolve(process.env.LUDIC_GAPS || path.join(os.homedir(), ".ludic", "gaps.json"));
}

export function loadGaps() {
  const file = gapsFile();
  if (!fs.existsSync(file)) return { version: "1.0.0", gaps: [] };
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!Array.isArray(data.gaps)) throw new Error(`${file} is not a Ludic gaps file.`);
  return data;
}

function saveGaps(data) {
  const file = gapsFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(tmp, file);
}

const oneLine = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
const httpUrl = (v) => {
  try {
    const u = new URL(v);
    return /^https?:$/.test(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
};

/**
 * Checks a need is short and generic. It can't prove the text holds nothing private, so the
 * creator sees it again before anything is sent; this only catches the obvious cases.
 */
export function checkNeed(need) {
  const text = oneLine(need);
  if (text.length < 3) throw new Error('Describe the need in a few words, such as "jetpack flight physics".');
  if (text.length > NEED_MAX) throw new Error(`Keep the need under ${NEED_MAX} characters: what is missing, not the creator's idea.`);
  if (/\b(my|our)\s+(game|story|world|character|idea)\b/i.test(text) || /["“”]/.test(text)) {
    throw new Error("Write the need in general terms, not the creator's words or details of their game.");
  }
  return text;
}

/** Records a gap, or counts it again if the same need is already open. */
export function addGap({ need, platform = "any", kind = "tool", found = null }, { now = new Date().toISOString() } = {}) {
  const text = checkNeed(need);
  const where = oneLine(platform).toLowerCase();
  if (!GAP_PLATFORMS.includes(where)) throw new Error(`--platform must be one of ${GAP_PLATFORMS.join(", ")}.`);
  if (!GAP_KINDS.includes(kind)) throw new Error(`--kind must be one of ${GAP_KINDS.join(", ")}.`);
  let lead = null;
  if (found?.name) {
    const url = found.url ? httpUrl(found.url) : null;
    if (found.url && !url) throw new Error("--found-url must be an http(s) address.");
    lead = { name: oneLine(found.name).slice(0, 80), url, license: found.license ? oneLine(found.license).slice(0, 40) : null };
  }
  const data = loadGaps();
  const same = data.gaps.find((g) => g.status === "open" && g.kind === kind && g.platform === where && g.need.toLowerCase() === text.toLowerCase());
  if (same) {
    same.times += 1;
    same.last_at = now;
    if (lead && !same.found) same.found = lead;
    saveGaps(data);
    return { gap: same, repeated: true };
  }
  const gap = { id: `GAP-${crypto.randomBytes(3).toString("hex").toUpperCase()}`, kind, platform: where, need: text, found: lead, status: "open", times: 1, first_at: now, last_at: now };
  data.gaps.push(gap);
  saveGaps(data);
  return { gap, repeated: false };
}

export const listGaps = ({ all = false } = {}) => loadGaps().gaps.filter((g) => all || g.status === "open");

function findGap(data, id) {
  const gap = data.gaps.find((g) => g.id === String(id ?? "").toUpperCase());
  if (!gap) throw new Error(`No gap ${id}. See "ludic gaps".`);
  return gap;
}

/** Exactly what leaves the computer when a gap is sent: nothing else is added. */
export function gapReport(gap) {
  const title = `Catalog gap (${gap.kind}, ${gap.platform}): ${gap.need}`;
  const body = [
    `**Missing ${gap.kind === "tool" ? "proven tool" : "spellbook entry"}:** ${gap.need}`,
    `**Platform:** ${gap.platform}`,
    gap.found ? `**A candidate found while helping:** ${gap.found.name}${gap.found.url ? ` (${gap.found.url})` : ""}${gap.found.license ? `, license ${gap.found.license}` : ""}. Not yet checked against LUDIC-M20.` : "**A candidate:** none found yet.",
    `**Ludic version:** ${getLudicVersion()}`,
    "",
    "Sent with `ludic gap-send`, after the sender confirmed it. It contains only the lines above.",
  ].join("\n");
  return { title, body };
}

export function gapUrl(gap) {
  const { title, body } = gapReport(gap);
  const u = new URL(GAP_ISSUES);
  u.searchParams.set("title", title);
  u.searchParams.set("body", body);
  return u.href;
}

/** The question shown before sending: the creator reads exactly what would go out. */
export function askAboutSending(id) {
  const gap = findGap(loadGaps(), id);
  const { title, body } = gapReport(gap);
  return [
    `This would open a pre-filled request on Ludic's GitHub, which you submit yourself:`,
    "",
    `  ${title}`,
    ...body.split("\n").map((l) => `  ${l}`),
    "",
    "Nothing else about you or your game is sent. Send it?",
  ].join("\n");
}

/** Marks a gap as sent after a person confirmed it, and returns the address to open. */
export function sendGap(id, confirmation, { now = new Date().toISOString() } = {}) {
  requirePerson(confirmation);
  const data = loadGaps();
  const gap = findGap(data, id);
  if (gap.status === "sent") throw new Error(`${gap.id} was already sent on ${gap.sent_at.slice(0, 10)}.`);
  gap.status = "sent";
  gap.sent_at = now;
  saveGaps(data);
  return { gap, url: gapUrl(gap) };
}

export function dropGap(id) {
  const data = loadGaps();
  const gap = findGap(data, id);
  data.gaps = data.gaps.filter((g) => g !== gap);
  saveGaps(data);
  return gap;
}

export function describeGap(g) {
  const lead = g.found ? ` · candidate: ${g.found.name}${g.found.license ? ` (${g.found.license})` : ""}` : "";
  const times = g.times > 1 ? ` · asked ${g.times} times` : "";
  return `${g.id} [${g.kind}, ${g.platform}] ${g.need}${lead}${times} · ${g.status}${g.sent_at ? ` ${g.sent_at.slice(0, 10)}` : ""}`;
}
