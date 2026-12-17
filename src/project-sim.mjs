/**
 * Runs a simulation with a project's own tuning, and says in the report which version of the game it was.
 */

import path from "node:path";
import { Worker } from "node:worker_threads";
import { describeBuild } from "./build-info.mjs";
import { runSimulation } from "./sim.mjs";
import { loadSimTuning } from "./tuning.mjs";

const READING_LIMIT_MS = 120_000;

/** The same as describeBuild, without making the caller wait for a large project. */
function describeBuildAside(projectDir, played) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./build-worker.mjs", import.meta.url), { workerData: { projectDir, played }, execArgv: [] });
    const timer = setTimeout(() => {
      worker.terminate();
      resolve(describeBuild(projectDir, { ...played, notCompared: `reading them took longer than ${READING_LIMIT_MS / 1000} s` }));
    }, READING_LIMIT_MS);
    const settle = (done) => (value) => {
      clearTimeout(timer);
      done(value);
    };
    worker.on("message", settle(resolve));
    worker.on("error", settle(reject));
  });
}

export async function runProjectSimulation(modulePath, { projectDir, variant, set, ...options } = {}) {
  const { projectDir: foundDir, ...input } = loadSimTuning(modulePath, { projectDir, variant, set });
  const played = input.tuning ? { variant: input.tuning.variant, values: input.config, changed: input.tuning.changed } : {};
  // Taken before the run, because that is the game it plays.
  const build = await describeBuildAside(foundDir || projectDir || path.dirname(path.resolve(modulePath)), played);
  return { ...(await runSimulation({ ...options, ...input, modulePath })), build };
}
