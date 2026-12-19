/**
 * Lets Ludic's bots play the real rules without a screen: "ludic sim sim.mjs --variant A".
 * config holds the values from ludic.tuning.json. To change the game, edit rules.mjs, not this file.
 */

import { LEVEL, createWorld } from "./rules.mjs";

export const MOVES = {
  right: { move: 1 },
  left: { move: -1 },
  jump_right: { move: 1, jump: 1 },
  jump: { jump: 1 },
  wait: {},
};

/** What a player who knows the level would do: run right, jump at the end of each ledge, and hold jump for height. */
export function driverChoice(world) {
  const { player } = world;
  if (!player.grounded) return player.vy > 0 ? "jump_right" : "right";
  if (player.jumpHeld) return "right"; // let go, so that the next press counts
  const feet = world.feetY();
  const under = LEVEL.ledges.find((l) => player.x >= l.x - 0.3 && player.x <= l.x + l.w + 0.3 && Math.abs(l.y - feet) < 0.3);
  const next = LEVEL.ledges.find((l) => l.x > player.x && l !== under);
  if (!under || !next) return "right";
  const edge = under.x + under.w;
  const isGap = next.x - edge > 0.2;
  const isStep = next.y > under.y + 0.3;
  // Jump late for a gap, and early for a step up with no gap, so that you are already rising when you reach it.
  const runUp = isStep && !isGap ? Math.abs(player.vx) * 0.2 + 0.8 : Math.abs(player.vx) * 0.14 + 0.2;
  return (isGap || isStep) && edge - player.x < runUp ? "jump_right" : "right";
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
  let last = { x: 0, y: 0, grounded: false };
  const TIME_LIMIT_S = 30; // a run that has not won by then ends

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
      done = won || events.includes("fail") || world.run.seconds >= TIME_LIMIT_S;
    }
    last = { x: Math.round(world.player.x * 10) / 10, y: Math.round(world.player.y * 10) / 10, grounded: world.player.grounded };
    if (done) world.free(); // the physics world lives outside JavaScript's memory
  }

  return {
    step,
    getLegalActions,
    getState: () => last,
    isDone: () => done,
    getResult: () => ({ won, score: won ? Math.max(10, Math.round(1000 - world.run.seconds * 20)) : 0 }),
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
