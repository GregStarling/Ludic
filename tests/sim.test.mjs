import test from "node:test";
import assert from "node:assert/strict";
import { compareSimBaseline, runSimulation } from "../src/sim.mjs";

function balancedGame(seed) {
  let pos = 0;
  let ticks = 0;
  let done = false;
  let won = false;
  let jumps = 0;
  return {
    getLegalActions: () => (done ? [] : ["move_right", "jump_right", "defend", "wait"]),
    step(action) {
      ticks += 1;
      if (action === "move_right") pos += 2;
      else if (action === "jump_right") {
        pos += 3;
        jumps += 1;
      } else if (action === "defend") {
        pos += 1;
      }
      if (pos >= 18) {
        done = true;
        won = jumps >= 1;
      } else if (ticks >= 40) {
        done = true;
        won = false;
      }
    },
    getState: () => ({ pos, ticks }),
    isDone: () => done,
    getResult: () => ({ won, score: won ? 100 - ticks : 0 }),
  };
}

function brokenGame(_seed, mode = {}) {
  let ticks = 0;
  let done = false;
  return {
    getLegalActions: () => ["spam", "wait"],
    step(action) {
      ticks += 1;
      if (mode.crash && ticks === 2) {
        throw new Error("Null velocity explosion");
      }
      if (mode.softLock) {
        return; // never ends
      }
      if (mode.noopWins && action === "wait" && ticks >= 1) {
        done = true;
      }
      if (mode.dominant && action === "spam" && ticks >= 1) {
        done = true;
      }
    },
    getState: () => ({ ticks }),
    isDone: () => done,
    getResult: () => ({ won: true, score: 100 }),
  };
}

test("runSimulation passes cleanly on balanced game and flags crashes, soft-locks, and dominant strategies", async () => {
  const clean = await runSimulation({
    createGameFn: balancedGame,
    runsPerPersona: 15,
    maxSteps: 60,
    seed: 10,
  });
  assert.equal(clean.passed, true);
  assert.equal(clean.personas.noop.win_rate, 0);
  assert.ok(clean.personas.greedy.win_rate > 0.8);

  const crashed = await runSimulation({
    createGameFn: (s) => brokenGame(s, { crash: true }),
    runsPerPersona: 5,
    maxSteps: 20,
    personas: ["random"],
  });
  assert.equal(crashed.passed, false);
  assert.ok(crashed.red_flags.some((f) => f.code === "CRASH_DETECTED" && f.severity === "P0"));

  const locked = await runSimulation({
    createGameFn: (s) => brokenGame(s, { softLock: true }),
    runsPerPersona: 5,
    maxSteps: 20,
    personas: ["greedy"],
  });
  assert.equal(locked.passed, false);
  assert.ok(locked.red_flags.some((f) => f.code === "SOFT_LOCK_DETECTED" && f.severity === "P0"));

  const noopWin = await runSimulation({
    createGameFn: (s) => brokenGame(s, { noopWins: true }),
    runsPerPersona: 5,
    maxSteps: 10,
    personas: ["noop", "greedy"],
  });
  assert.ok(noopWin.red_flags.some((f) => f.code === "NOOP_WINS_GAME"));
});

test("compareSimBaseline detects win-rate regressions", async () => {
  const baseline = await runSimulation({ createGameFn: balancedGame, runsPerPersona: 10, maxSteps: 60 });
  const worse = await runSimulation({
    createGameFn: (s) => brokenGame(s, { softLock: true }),
    runsPerPersona: 10,
    maxSteps: 60,
  });
  const cmp = compareSimBaseline(baseline, worse);
  assert.equal(cmp.passed, false);
  assert.ok(cmp.regressions.length > 0);
});
