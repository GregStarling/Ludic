/**
 * Programs that Ludic starts. Each gets its own process group, so stopping one also stops
 * whatever it started, and none is left running when Ludic itself is stopped. A program that a game
 * starts in a process group of its own cannot be followed and keeps running.
 */

import { spawn } from "node:child_process";

const OWN_GROUP = process.platform !== "win32";
const EXIT_CODES = { SIGHUP: 129, SIGINT: 130, SIGQUIT: 131, SIGTERM: 143 };

/** Options to pass to spawn or fork. */
export const GROUP_OPTIONS = { detached: OWN_GROUP };

const running = new Set();

function stopGroup(child) {
  try {
    if (OWN_GROUP) process.kill(-child.pid, "SIGKILL");
    else child.kill("SIGKILL");
  } catch {
    // It had already ended.
  }
}

const stopAll = () => running.forEach(stopGroup);
const onSignal = (signal) => {
  stopAll();
  process.exit(EXIT_CODES[signal]);
};

/** Its input closes when Ludic ends for any reason, even when Ludic is killed and cannot clean up itself. */
const GUARD = `process.stdin.resume().on("end", () => {
  try { process.kill(Number(process.argv[1]), "SIGKILL"); } catch {}
  process.exit();
});`;

function startGuard(child) {
  if (!child.pid) return null;
  const target = String(OWN_GROUP ? -child.pid : child.pid);
  const guard = spawn(process.execPath, ["-e", GUARD, "--", target], { detached: OWN_GROUP, stdio: ["pipe", "ignore", "ignore"] });
  guard.on("error", () => {});
  guard.stdin.on("error", () => {});
  guard.unref();
  return guard;
}

/**
 * Call right after starting a child. Call release() when done with it.
 * Use guarded for a child that does not itself notice when Ludic is killed.
 */
export function watchGroup(child, { guarded = false } = {}) {
  const guard = guarded ? startGuard(child) : null;
  if (!running.size) {
    process.on("exit", stopAll);
    for (const signal of Object.keys(EXIT_CODES)) process.on(signal, onSignal);
  }
  running.add(child);
  return {
    stop: () => stopGroup(child),
    release() {
      stopGroup(child);
      guard?.kill("SIGKILL");
      if (!running.delete(child) || running.size) return;
      process.removeListener("exit", stopAll);
      for (const signal of Object.keys(EXIT_CODES)) process.removeListener(signal, onSignal);
    },
  };
}
