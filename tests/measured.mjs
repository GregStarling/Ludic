import fs from "node:fs";
import path from "node:path";
import { describeBuild } from "../src/build-info.mjs";

/** A measured release build of the game as it is now, as "ludic build --release --capture" saves it. `change` gets it before it is written. */
export function writeCapture(dir, change = () => {}, name = "1-abc1234") {
  const capture = {
    schema_version: "1.0.0",
    kind: "ludic-capture",
    captured_at: new Date(Date.now() + 1).toISOString(),
    platform: "Web",
    device: { name: "Test computer" },
    settings: { engine: "web", window: "none" },
    build: { ...describeBuild(dir), number: 1, release: true },
    played: true,
    pace: "normal",
    passed: true,
    errors: [],
    performance: { seconds: 5, frames: 300, p50_ms: 16.7, p95_ms: 16.9, p99_ms: 18, worst: [{ ms: 21, at_ms: 1200, step: 2, frame: 70 }], memory_mb: 40, load_ms: 300, build_mb: 1 },
  };
  change(capture);
  const file = path.join(dir, "ludic", "captures", `${name}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(capture));
  return file;
}

export function writeBudget(dir, limits) {
  fs.writeFileSync(path.join(dir, "ludic", "BUDGET.json"), JSON.stringify({ schema_version: "1.0.0", platforms: { all: limits } }));
}

/** Makes "ludic run-check --kind performance" pass for the game as it is now. */
export function passPerformance(dir) {
  writeBudget(dir, { p95_ms: 17.5, p99_ms: 25, memory_mb: 600, load_ms: 3000, build_mb: "any" });
  return writeCapture(dir);
}
