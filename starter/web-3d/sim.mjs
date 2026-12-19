/**
 * Lets bots play the real rules, with the real Rapier world, without a screen ("ludic sim sim.mjs").
 * config holds the values from ludic.tuning.json. To change the game, edit rules.mjs, not this file.
 */

import { FIXED_DT, GAPS, createWorld } from "./rules.mjs";

const TIME_LIMIT_S = 25;
const ACTIONS = {
  forward: { dx: 1 },
  forward_left: { dx: 1, dy: -1 },
  forward_right: { dx: 1, dy: 1 },
  jump_forward: { dx: 1, jump: true },
  back: { dx: -1 },
  wait: {},
};

export function createGame(seed = 42, config = {}) {
  let rngState = (Number(seed) >>> 0) || 1;
  const rand = () => {
    rngState = (rngState + 0x6d2b79f5) >>> 0;
    let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const world = createWorld((key, fallback) => config[key] ?? fallback);
  const { player } = world;
  let seconds = 0;
  let done = false;
  let won = false;
  let finalState = null;

  // scoreHint is what a player who understands the course would prefer: stay near the middle, jump at the edges.
  function getLegalActions() {
    const atEdge = GAPS.some((g) => player.px > g.from - 1.6 && player.px < g.from - 0.1);
    // Aim for the middle, where the pushers can't reach. Look a little ahead.
    const drift = player.pz + player.vz * 0.4;
    return [
      { id: "forward", scoreHint: Math.abs(drift) < 0.5 ? 8 : 4 },
      { id: "forward_left", scoreHint: drift > 0.5 ? 9 : 2 },
      { id: "forward_right", scoreHint: drift < -0.5 ? 9 : 2 },
      { id: "jump_forward", scoreHint: atEdge && world.canJump() ? 10 : 3 },
      { id: "back", scoreHint: 1 },
      { id: "wait", scoreHint: 0 },
    ];
  }

  const describe = () => ({ x: Math.round(player.px * 100) / 100, z: Math.round(player.pz * 100) / 100, height: Math.round(player.py * 100) / 100, grounded: player.grounded });

  /** Holds one choice for 4 to 8 steps, because people do not decide 60 times a second. */
  function step(action) {
    if (done) return;
    const { dx = 0, dy = 0, jump = false } = ACTIONS[action?.id ?? action] ?? {};
    const holdSteps = 4 + Math.floor(rand() * 5);
    for (let i = 0; i < holdSteps && !done; i += 1) {
      const events = world.step({ dx, dy, jump: jump && i === 0 });
      seconds += FIXED_DT;
      won = events.includes("win");
      done = won || events.includes("fail") || seconds >= TIME_LIMIT_S;
    }
    if (done) {
      finalState = describe();
      world.dispose();
    }
  }

  return {
    step,
    getLegalActions,
    getState: () => finalState ?? describe(),
    isDone: () => done,
    getResult: () => ({ won, score: won ? Math.max(10, Math.round(500 - seconds * 15)) : 0, seconds: Math.round(seconds * 100) / 100 }),
  };
}
