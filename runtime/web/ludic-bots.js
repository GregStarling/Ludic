/**
 * Programs that play the real game, on its own clock and as fast as possible. "ludic play-bots" loads this into the page.
 * Every run starts at the beginning of the level and only gives inputs, so whatever a bot finds can be played again.
 */

import { createSeededRng } from "./ludic-runtime.js";

const CLOCKS = new Set(["frame", "time_ms", "seed"]);
const ENDS = ["attempt_win", "attempt_fail"];
const GROUPS = 24;

/** Every combination of the values that the game's actions can have. */
function combinations(actions) {
  let all = [{}];
  for (const [name, values] of Object.entries(actions)) all = all.flatMap((c) => values.map((v) => ({ ...c, [name]: v })));
  return all.slice(0, 200);
}

const ended = (result) => result.events.find((e) => ENDS.includes(e.type))?.type ?? null;
const total = (steps) => steps.reduce((sum, s) => sum + s.frames, 0);

/** Holds random inputs, the way somebody plays who does not know the game. */
function randomSteps(moves, rng, frames) {
  const steps = [];
  for (let left = frames; left > 0;) {
    const n = Math.min(left, 4 + Math.floor(rng() * 40));
    steps.push({ frames: n, inputs: moves[Math.floor(rng() * moves.length)] });
    left -= n;
  }
  return steps;
}

/** Sorts states into groups that look alike, with limits that follow what was seen so far. */
function createMap() {
  const ranges = new Map();
  return {
    learn(state) {
      for (const [k, v] of Object.entries(state)) {
        if (CLOCKS.has(k) || typeof v !== "number") continue;
        const r = ranges.get(k);
        if (!r) ranges.set(k, [v, v]);
        else if (v < r[0]) r[0] = v;
        else if (v > r[1]) r[1] = v;
      }
    },
    key: (state) => Object.entries(state).filter(([k]) => !CLOCKS.has(k)).map(([k, v]) => {
      if (typeof v !== "number") return JSON.stringify(v);
      const [low, high] = ranges.get(k) ?? [v, v];
      return high > low ? Math.floor(((v - low) / (high - low)) * GROUPS) : 0;
    }).join("|"),
  };
}

/**
 * Looks for a way to win without knowing anything about the game: it goes back to the places it has seen least
 * and tries something new from there.
 */
function search(run, { moves, rng, seed, until, maxFrames }) {
  const map = createMap();
  const places = new Map();
  let played = 0;
  let fails = 0;
  const add = (state, steps) => {
    const key = map.key(state);
    const known = places.get(key);
    const frames = total(steps);
    if (!known) places.set(key, { steps, frames, visits: 0 });
    else if (frames < known.frames) Object.assign(known, { steps, frames });
  };
  // A few wild tries first, to learn how far each value goes.
  for (let i = 0; i < 12; i += 1) {
    const result = run({ seed, steps: randomSteps(moves, rng, 300), stop_at: ENDS }, { trace: true });
    result.states.forEach(map.learn);
    played += result.frames;
    if (result.error) return { error: result.error, steps: result.steps, played };
  }
  add(run({ seed, steps: [] }).state, []);
  while (Date.now() < until) {
    const all = [...places.values()];
    let best = null;
    for (let i = 0; i < 6; i += 1) {
      const place = all[Math.floor(rng() * all.length)];
      if (!best || place.visits < best.visits) best = place;
    }
    best.visits += 1;
    const steps = [...best.steps];
    for (let i = 1 + Math.floor(rng() * 4); i > 0; i -= 1) steps.push({ frames: 2 + Math.floor(rng() * 28), inputs: moves[Math.floor(rng() * moves.length)] });
    if (total(steps) > maxFrames) continue;
    const result = run({ seed, steps, stop_at: ENDS }, { trace: true });
    played += result.frames;
    if (result.error) return { error: result.error, steps, played, places: places.size };
    const end = ended(result);
    if (end === "attempt_win") {
      const won = cut(steps, result.frames);
      // Once more with pictures, so that an error in the drawing or in the win screen is found.
      const { error } = run({ seed, steps: won, draw_every: 6 });
      return { ...(error ? { error } : {}), won: true, steps: won, played, places: places.size, fails };
    }
    if (end === "attempt_fail") {
      fails += 1;
      continue;
    }
    for (let at = best.frames; at <= result.frames; at += 6) add(result.states[at], cut(steps, at));
  }
  return { won: false, played, places: places.size, fails };
}

/** The same steps, but only so many frames of them. */
function cut(steps, frames) {
  const kept = [];
  let left = frames;
  for (const s of steps) {
    if (left <= 0) break;
    kept.push({ frames: Math.min(left, s.frames), inputs: s.inputs });
    left -= s.frames;
  }
  return kept;
}

/** Plays with each kind of bot and returns what happened. ludic is the game's runtime. */
export function playBots(ludic, { seed = 42, runs = 30, seconds = 20, maxFrames = 3600, policies = ["random", "search"] } = {}) {
  const actions = ludic.getActions();
  if (!Object.keys(actions).length) throw new Error('Ludic does not know what a player can do in this game. Give runGame() a list of actions, for example actions: { move: [-1, 0, 1], jump: [0, 1] }.');
  const moves = combinations(actions);
  const rng = createSeededRng(seed);
  const report = { source: "bot", seed, actions, policies: {}, error: null };
  ludic.rehearse((run) => {
    if (policies.includes("random")) {
      const counts = { runs: 0, wins: 0, fails: 0, unfinished: 0 };
      for (let i = 0; i < runs && !report.error; i += 1) {
        const steps = randomSteps(moves, rng, maxFrames);
        const result = run({ seed: seed + i, steps, stop_at: ENDS, draw_every: 30 });
        counts.runs += 1;
        const end = ended(result);
        counts[end === "attempt_win" ? "wins" : end ? "fails" : "unfinished"] += 1;
        if (result.error) report.error = { ...result.error, policy: "random", replay: { schema_version: "1.0.0", seed: seed + i, steps: cut(steps, result.frames) } };
      }
      report.policies.random = counts;
    }
    if (policies.includes("search") && !report.error) {
      const started = Date.now();
      const { steps, error, ...found } = search(run, { moves, rng, seed, until: started + seconds * 1000, maxFrames });
      report.policies.search = { ...found, seconds: Math.round((Date.now() - started) / 100) / 10 };
      if (error) report.error = { ...error, policy: "search", replay: { schema_version: "1.0.0", seed, steps } };
      else if (found.won) report.way_to_win = { schema_version: "1.0.0", seed, steps };
    }
  });
  return report;
}
