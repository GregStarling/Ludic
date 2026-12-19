/**
 * Lets Ludic's bots play the real rules without a screen: "ludic sim sim.mjs --variant A".
 * config holds the values from ludic.tuning.json. To change the game, edit rules.mjs, not this file.
 */

import { LEVEL, createWorld } from "./rules.mjs";

export const MOVES = {
  right: { move_x: 1 },
  left: { move_x: -1 },
  up: { move_y: -1 },
  down: { move_y: 1 },
  up_right: { move_x: 1, move_y: -1 },
  down_right: { move_x: 1, move_y: 1 },
  up_left: { move_x: -1, move_y: -1 },
  down_left: { move_x: -1, move_y: 1 },
  dash_right: { move_x: 1, dash: 1 },
  wait: {},
};

/** The way through this level, for the driver below. Change it when you change the level. */
const ROUTE = [
  { x: 6, z: 16.5 },
  { x: 13.5, z: 16.5 },
  { x: 18.5, z: 16.5 },
  { x: 18.5, z: 3.5 },
  { x: 23.5, z: 3.5 },
  { x: 27.4, z: 3.5 },
  { x: 27.4, z: 10 },
  { x: LEVEL.goal.x, z: LEVEL.goal.z },
];
const reached = new WeakMap(); // world -> how many points of the route it has passed

/** What a player who knows the level would do: follow the route, wait for the guards to pass, and dash the fence. */
export function driverChoice(world) {
  const { player } = world;
  let next = reached.get(world) ?? 0;
  while (next < ROUTE.length - 1 && Math.hypot(ROUTE[next].x - player.x, ROUTE[next].z - player.z) < 0.6) next += 1;
  reached.set(world, next);
  const target = ROUTE[next];
  // Before crossing a guard's line, stop and wait until the guard is far from where you cross.
  let stop = false;
  for (const guard of world.guardPoses()) {
    const crossing = player.x < guard.x && target.x > guard.x && guard.x - player.x < 3;
    if (crossing && Math.abs(guard.z - player.z) < 6) stop = true;
  }
  const laser = LEVEL.lasers[0];
  if (!stop && next === ROUTE.length - 1 && player.x > laser.x - 1.8 && player.x < laser.x - 0.6 && world.canDash()) return "dash_right";
  // Aim a little behind the target, against your own slide, so that a slippery floor does not carry you past it.
  const speed = Math.hypot(player.vx, player.vz);
  const drift = Math.min(speed, 7) * 0.25 / (speed || 1);
  const aimX = (stop ? player.x : target.x) - player.vx * drift;
  const aimZ = (stop ? player.z : target.z) - player.vz * drift;
  const sx = Math.abs(aimX - player.x) > 0.3 ? Math.sign(aimX - player.x) : 0;
  const sz = Math.abs(aimZ - player.z) > 0.3 ? Math.sign(aimZ - player.z) : 0;
  return Object.keys(MOVES).find((id) => !MOVES[id].dash && (MOVES[id].move_x ?? 0) === sx && (MOVES[id].move_y ?? 0) === sz) ?? "wait";
}

export function createGame(seed = 42, config = {}) {
  let rngState = (Number(seed) >>> 0) || 1;
  const rand = () => {
    rngState = (rngState + 0x6d2b79f5) >>> 0;
    let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const world = createWorld((key, fallback) => config[key] ?? fallback);
  let done = false;
  let won = false;
  let last = { x: 0, z: 0, dashing: false };
  const TIME_LIMIT_FRAMES = 30 * 60; // a run that has not won by then ends

  function getLegalActions() {
    const best = done ? "wait" : driverChoice(world);
    return Object.keys(MOVES).map((id) => ({ id, scoreHint: id === best ? 10 : id === "wait" ? 0 : 3 }));
  }

  /** Holds one choice for 4 to 8 steps, because people do not decide 60 times a second. */
  function step(action) {
    const inputs = MOVES[action?.id ?? action] ?? {};
    const hold = 4 + Math.floor(rand() * 5);
    for (let i = 0; i < hold && !done; i += 1) {
      const events = world.step(inputs);
      won = events.includes("win");
      done = won || events.includes("fail") || world.run.frames >= TIME_LIMIT_FRAMES;
    }
    last = { x: Math.round(world.player.x * 10) / 10, z: Math.round(world.player.z * 10) / 10, dashing: world.player.dashing };
    if (done) world.free(); // the physics world lives outside JavaScript's memory
  }

  return {
    step,
    getLegalActions,
    getState: () => last,
    isDone: () => done,
    getResult: () => ({ won, score: won ? Math.max(10, 1000 - world.run.frames) : 0 }),
  };
}

/** A drive file in which driverChoice wins with these values. The last step waits for the win, so it passes only on a real one. */
export function recordDrive(values, { decideEvery = 6, maxFrames = 3600 } = {}) {
  const world = createWorld((key, fallback) => values[key] ?? fallback);
  const steps = [];
  let won = false;
  for (let frame = 0; frame < maxFrames && !won; frame += decideEvery) {
    const inputs = MOVES[driverChoice(world)];
    for (let i = 0; i < decideEvery && !won; i += 1) won = world.step(inputs).includes("win");
    if (JSON.stringify(steps.at(-1)?.inputs) === JSON.stringify(inputs)) steps.at(-1).frames += decideEvery;
    else steps.push({ frames: decideEvery, inputs });
  }
  world.free();
  if (!won) throw new Error("driverChoice did not win, so there is no drive to record. Change it to suit the level first.");
  const last = steps.pop();
  steps.push({ until: "win", max_frames: last.frames + 120, inputs: last.inputs });
  return { schema_version: "1.0.0", seed: 7, steps };
}

// After changing the level: "node sim.mjs drive > ludic/drive.json" records a new drive for the active version.
if (typeof process !== "undefined" && process.argv?.[2] === "drive") {
  const fs = await import("node:fs");
  const { pathToFileURL } = await import("node:url");
  if (import.meta.url === pathToFileURL(process.argv[1]).href) printDrive(fs);
}

function printDrive(fs) {
  const tuning = JSON.parse(fs.readFileSync(new URL("./ludic/ludic.tuning.json", import.meta.url), "utf8"));
  const values = Object.fromEntries(Object.entries(tuning.params).map(([key, p]) => [key, p.default]));
  const { steps, ...plan } = recordDrive({ ...values, ...tuning.variants[tuning.active_variant] });
  console.log(JSON.stringify(plan, null, 2).replace(/\n}$/, `,\n  "steps": [\n${steps.map((s) => `    ${JSON.stringify(s)}`).join(",\n")}\n  ]\n}`));
}
