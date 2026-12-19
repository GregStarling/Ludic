import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { addGap, listGaps, sendGap, dropGap, gapReport, gapUrl, askAboutSending, GAP_ISSUES } from "../src/gaps.mjs";

const CLI = path.resolve("bin/ludic.mjs");

function withGapsFile(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-gaps-"));
  const before = process.env.LUDIC_GAPS;
  process.env.LUDIC_GAPS = path.join(dir, "gaps.json");
  try {
    return fn(process.env.LUDIC_GAPS);
  } finally {
    if (before === undefined) delete process.env.LUDIC_GAPS;
    else process.env.LUDIC_GAPS = before;
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const person = { name: "Tester", at: new Date().toISOString(), via: "terminal" };

test("a gap is kept on this computer, and the same need is counted, not repeated", () => withGapsFile((file) => {
  const { gap } = addGap({ need: "jetpack flight physics", platform: "browser" });
  const again = addGap({ need: "Jetpack  flight physics", platform: "browser" });
  assert.equal(again.repeated, true);
  assert.equal(again.gap.id, gap.id);
  assert.equal(listGaps().length, 1);
  assert.equal(listGaps()[0].times, 2);
  assert.ok(fs.existsSync(file));
}));

test("a need must be short and generic, not the creator's words", () => withGapsFile(() => {
  assert.throws(() => addGap({ need: "the jetpack in my game about cats" }), /general terms/);
  assert.throws(() => addGap({ need: 'a "sky-whale" companion' }), /general terms/);
  assert.throws(() => addGap({ need: "x".repeat(101) }), /under 100/);
  assert.throws(() => addGap({ need: "jetpack", platform: "fridge" }), /--platform/);
  assert.throws(() => addGap({ need: "jetpack", found: { name: "X", url: "javascript:alert(1)" } }), /http/);
}));

test("what is sent is exactly the gap, the platform, any candidate and the Ludic version", () => withGapsFile(() => {
  const { gap } = addGap({ need: "swimming and breath limits", platform: "phone", kind: "spell", found: { name: "Tool", url: "https://example.org/tool", license: "MIT" } });
  const { title, body } = gapReport(gap);
  assert.match(title, /swimming and breath limits/);
  assert.match(body, /\*\*Platform:\*\* phone/);
  assert.match(body, /Tool \(https:\/\/example\.org\/tool\), license MIT/);
  assert.equal(body.split("\n").filter((l) => l.startsWith("**")).length, 4, "only the four labelled lines");
  const url = new URL(gapUrl(gap));
  assert.equal(`${url.origin}${url.pathname}`, GAP_ISSUES);
  assert.equal(url.searchParams.get("body"), body, "the address carries the same text the person was shown");
  assert.ok(askAboutSending(gap.id).includes(body.split("\n")[0]), "the question shows what would be sent");
}));

test("sending needs a person; it is marked once and can't be sent twice", () => withGapsFile(() => {
  const { gap } = addGap({ need: "time loop", platform: "any", kind: "spell" });
  assert.throws(() => sendGap(gap.id, null));
  assert.throws(() => sendGap(gap.id, { name: "agent", at: new Date().toISOString(), via: "mcp" }));
  const { url } = sendGap(gap.id, person);
  assert.ok(url.startsWith(GAP_ISSUES));
  assert.equal(listGaps().length, 0, "sent gaps leave the open list");
  assert.equal(listGaps({ all: true })[0].status, "sent");
  assert.throws(() => sendGap(gap.id, person), /already sent/);
  assert.equal(dropGap(gap.id).id, gap.id);
}));

test("the CLI notes gaps, and refuses to send without a terminal", () => withGapsFile((file) => {
  const env = { ...process.env, LUDIC_GAPS: file };
  const out = execFileSync("node", [CLI, "gap-add", "--need", "grappling hook swing", "--platform", "browser"], { env, encoding: "utf8" });
  assert.match(out, /Noted: GAP-[0-9A-F]{6}/);
  assert.match(out, /ludic gap-send GAP-/);
  const id = out.match(/GAP-[0-9A-F]{6}/)[0];
  let failed = null;
  try {
    execFileSync("node", [CLI, "gap-send", id, "--no-open"], { env, encoding: "utf8", input: "yes\nme\n", stdio: ["pipe", "pipe", "pipe"] });
  } catch (err) {
    failed = String(err.stderr || err.message);
  }
  assert.ok(failed && /Only a person/.test(failed), "piped input is not a person's terminal");
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).gaps[0].status, "open");
}));
