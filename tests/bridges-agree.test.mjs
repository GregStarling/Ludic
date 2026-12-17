/** What all four bridges must say and send alike. The engines themselves are tested with npm run test:godot, test:unity and test:unreal. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { consentNote } from "../runtime/web/ludic-runtime.js";
import { namesUnder } from "./files.mjs";

const RUNTIME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "runtime");
const sources = (dir) => namesUnder(path.join(RUNTIME, dir))
  .filter((f) => /\.(js|gd|cs|cpp|h)$/.test(f))
  .map((f) => fs.readFileSync(path.join(RUNTIME, dir, f), "utf8")).join("\n");
/** Joins texts that the source code splits over several lines. */
const asRead = (code) => code.replace(/"\)?\s*(\+\s*)?(TEXT\()?\s*"/g, "").replaceAll("\\'", "'");

for (const engine of ["web", "godot", "unity", "unreal"]) {
  test(`${engine}: the player reads the same note and can refuse`, () => {
    const code = asRead(sources(engine));
    // Everything around the player's code, which each language puts in differently.
    const [before, after] = consentNote("|").split("|");
    assert.ok(code.includes(before), "the first part of the note differs");
    assert.ok(code.includes(after), "the second part of the note differs");
    assert.ok(code.includes("Do not record my play"));
    assert.ok(!code.includes('"Not now"'));
  });

  test(`${engine}: a refusal is told to Studio, and a moment whose picture is dropped keeps its state`, () => {
    const code = sources(engine);
    for (const word of ["forget", "forgotten", "snapshot_saved", "no_picture", "Too many moments at once.", "restarted"]) assert.ok(code.includes(word), `"${word}" is missing`);
  });
}
