/** Child process that loads one game module, runs the bots against it and sends back the report. */

import { once } from "node:events";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { describeError, simulate } from "./sim.mjs";

/** Runs beside the game, because an endless loop would block any timer in the game's own thread. */
const WATCHDOG = `
  const { parentPid, ownGroup, timeoutMs } = require("node:worker_threads").workerData;
  const end = Date.now() + timeoutMs + 2000;
  setInterval(() => {
    if (process.ppid === parentPid && Date.now() < end) return;
    process.kill(ownGroup ? -process.pid : process.pid, "SIGKILL");
  }, 250);
`;

const strayErrors = [];
process.on("uncaughtException", (err) => strayErrors.push(describeError(err)));
process.on("unhandledRejection", (err) => strayErrors.push(describeError(err)));

process.once("message", async ({ modulePath, options, watchdog }) => {
  let reply;
  try {
    const worker = new Worker(WATCHDOG, { eval: true, workerData: watchdog, execArgv: [] });
    await once(worker, "online");
    worker.unref();

    const mod = await import(pathToFileURL(modulePath).href);
    const createGameFn = mod.createGame || mod.default?.createGame;
    if (typeof createGameFn !== "function") {
      throw new Error(`Simulation module ${modulePath} must export createGame(seed, config).`);
    }
    reply = { result: await simulate({ ...options, createGameFn }) };
    // Errors from async game code surface only after the current work ends.
    await new Promise((resolve) => setImmediate(resolve));
    if (strayErrors.length) reply = { error: `The game failed in async code or a timer: ${strayErrors[0]}` };
  } catch (err) {
    reply = { error: describeError(err) };
  }
  process.send({ ludicReply: reply }, () => process.exit(0));
});
