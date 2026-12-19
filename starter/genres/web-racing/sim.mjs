/**
 * Lets Ludic's bots drive the real rules without a screen: "ludic sim sim.mjs --variant A".
 * config holds the values from ludic.tuning.json. To change the game, edit rules.mjs, not this file.
 */

import { LEVEL, createWorld, turnOfRoad } from "./rules.mjs";

export const MOVES = {
  gas: { gas: 1 },
  gas_left: { gas: 1, steer: -1 },
  gas_right: { gas: 1, steer: 1 },
  brake: { brake: 1 },
  wait: {},
};

/** Metres of empty road ahead in a lane, up to 150. */
function roomAhead(game, laneX, z) {
  let room = 150;
  for (const car of game.trafficPoses()) {
    if (Math.abs(car.x - laneX) < 2.2 && car.z > z - 5) room = Math.min(room, car.z - z);
  }
  return room;
}

/** What a driver who knows the road would do: keep to the lane with the most room and steer into the curves. */
export function driverChoice(game) {
  const { x, z, yaw } = game.carPose();
  const nearest = LEVEL.lanes.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a));
  let target = nearest;
  let best = roomAhead(game, nearest, z) + 25; // changing lanes has to be worth it
  for (const lane of LEVEL.lanes) {
    const room = roomAhead(game, lane, z) - Math.abs(lane - nearest) * 4;
    if (room > best) [target, best] = [lane, room];
  }
  const speed = game.race.speed;
  // Aim at the target lane, and lean against the turn of the road that is coming.
  const aim = Math.max(-0.3, Math.min(0.3, (target - x) * 0.06)) + turnOfRoad(z + speed * 0.3) * speed * 0.15;
  const turn = aim - yaw;
  return turn > 0.03 ? "gas_right" : turn < -0.03 ? "gas_left" : "gas";
}

export function createGame(seed = 42, config = {}) {
  let rngState = (Number(seed) >>> 0) || 1;
  const rand = () => {
    rngState = (rngState + 0x6d2b79f5) >>> 0;
    let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const game = createWorld((key, fallback) => config[key] ?? fallback);
  let done = false;
  let won = false;
  let last = { z: 0, x: 0, speed: 0, time_left: game.race.timeLeft };

  function getLegalActions() {
    const best = done ? "wait" : driverChoice(game);
    return Object.keys(MOVES).map((id) => ({ id, scoreHint: id === best ? 10 : id === "wait" ? 0 : 3 }));
  }

  /** Holds one choice for 4 to 8 steps, because people do not decide 60 times a second. */
  function step(action) {
    const inputs = MOVES[action?.id ?? action] ?? {};
    const hold = 4 + Math.floor(rand() * 5);
    for (let i = 0; i < hold && !done; i += 1) {
      const events = game.step(inputs);
      won = events.includes("win");
      done = won || events.includes("fail");
    }
    const { x, z } = game.carPose();
    last = { z: Math.round(z), x: Math.round(x * 10) / 10, speed: Math.round(game.race.speed), time_left: Math.round(game.race.timeLeft * 10) / 10 };
    if (done) game.free(); // the physics world lives outside JavaScript's memory
  }

  return {
    step,
    getLegalActions,
    getState: () => last,
    isDone: () => done,
    getResult: () => ({ won, score: won ? Math.round(last.time_left * 100) : 0 }),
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
