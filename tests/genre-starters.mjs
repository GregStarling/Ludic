/**
 * Loads the genre starters for tests, plays their drive files through the real rules in Node, and records new ones.
 * After changing a starter's rules or level, record its drive again with the starter's own driver:
 *   node tests/genre-starters.mjs web-racing
 * The drive is recorded on the starter's active variant, which "ludic play-bots" plays in the browser.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { scaffoldToy } from "../src/scaffold.mjs";
import { resolveVariantValues } from "../src/tuning.mjs";

export const GENRE_STARTERS = ["web-racing", "web-platformer", "web-top-down-3d"];
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Scaffolds a starter into a new temporary folder and loads its rules and sim. */
export async function loadStarter(template, dir = fs.mkdtempSync(path.join(os.tmpdir(), `ludic-${template}-`))) {
  scaffoldToy(dir, { template, name: `Test ${template}` });
  const rules = await import(pathToFileURL(path.join(dir, "rules.mjs")).href);
  const sim = await import(pathToFileURL(path.join(dir, "sim.mjs")).href);
  const tuning = JSON.parse(fs.readFileSync(path.join(dir, "ludic", "ludic.tuning.json"), "utf8"));
  const drive = JSON.parse(fs.readFileSync(path.join(dir, "ludic", "drive.json"), "utf8"));
  return { dir, rules, sim, tuning, drive, values: (variant) => resolveVariantValues(tuning, variant) };
}

/** Plays a drive file's steps on a fresh world, the way the runtime does. passed is true when every step reached its end. */
export function playDrive(rules, values, plan) {
  const world = rules.createWorld((key, fallback) => values[key] ?? fallback);
  let frames = 0;
  let won = false;
  try {
    for (const step of plan.steps) {
      const limit = step.until === undefined ? step.frames : step.max_frames;
      let reached = step.until === undefined;
      for (let i = 0; i < limit && !won; i += 1) {
        const events = world.step(step.inputs ?? {});
        frames += 1;
        if (events.includes("win")) won = reached = true;
        if (events.includes("fail")) return { passed: false, won, frames };
      }
      if (!reached) return { passed: false, won, frames };
    }
    return { passed: true, won, frames };
  } finally {
    world.free();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const template of process.argv.slice(2)) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `ludic-${template}-`));
    try {
      scaffoldToy(dir, { template, name: template });
      const drive = execFileSync(process.execPath, ["sim.mjs", "drive"], { cwd: dir, encoding: "utf8" });
      fs.writeFileSync(path.join(ROOT, "starter", "genres", template, "drive.json"), drive);
      console.log(`${template}: ${JSON.parse(drive).steps.length} steps`);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
}
