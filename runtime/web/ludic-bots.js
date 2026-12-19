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

/** Inputs as numbers, the form of drive files, so the steps a bot chose can be saved and played again. */
function asNumbers(name, inputs) {
  const out = {};
  for (const [key, value] of Object.entries(inputs ?? {})) {
    // An input left undefined is one the bot does not press, the same as leaving it out.
    if (value === undefined) continue;
    const number = typeof value === "boolean" ? Number(value) : value;
    if (!Number.isFinite(number)) throw new Error(`The bot "${name}" gave ${key} = ${JSON.stringify(value)}. Inputs must be numbers or true/false.`);
    out[key] = number;
  }
  return out;
}

/**
 * Lets each of the game's own bots play from the start, as often as `runs` and the time allow. A bot sees the state of
 * every step and knows the game, so it can finish a long level that a search without knowledge cannot.
 */
function playOwnBots(run, own, report, { seed, runs, until, maxFrames }) {
  for (const [name, bot] of Object.entries(own)) {
    const counts = { kind: "game", runs: 0, wins: 0, fails: 0, unfinished: 0 };
    for (let i = 0; i < runs && !report.error && (i === 0 || Date.now() < until); i += 1) {
      const botRng = createSeededRng((seed + i) ^ 0x5bd1e995);
      const decide = (state) => asNumbers(name, bot(state, botRng));
      const result = run({ seed: seed + i, decide, max_frames: maxFrames, stop_at: ENDS, draw_every: 30 });
      counts.runs += 1;
      const end = ended(result);
      counts[end === "attempt_win" ? "wins" : end ? "fails" : "unfinished"] += 1;
      const replay = { schema_version: "1.0.0", seed: seed + i, steps: result.steps };
      if (result.error) report.error = { ...result.error, policy: name, replay };
      else if (end === "attempt_win" && !report.way_to_win) report.way_to_win = { ...replay, policy: name };
    }
    report.policies[name] = counts;
  }
}

/** Plays with each kind of bot and returns what happened. ludic is the game's runtime. */
export function playBots(ludic, { seed = 42, runs = 30, seconds = 20, maxFrames = 3600, policies } = {}) {
  // A game started with an older runtime has no bots of its own.
  const own = typeof ludic.getBots === "function" ? ludic.getBots() : {};
  const known = ["random", "search", ...Object.keys(own)];
  const unknown = (policies ?? []).find((p) => !known.includes(p));
  if (unknown !== undefined) throw new Error(`There is no bot "${unknown}". There are: ${known.join(", ")}.`);
  const actions = ludic.getActions();
  // A game that names no actions but gives bots of its own is played by those bots alone.
  const chosen = policies ?? (Object.keys(actions).length || !Object.keys(own).length ? known : Object.keys(own));
  if (!Object.keys(actions).length && (chosen.includes("random") || chosen.includes("search"))) {
    throw new Error('Ludic does not know what a player can do in this game. Give runGame() a list of actions, for example actions: { move: [-1, 0, 1], jump: [0, 1] }.');
  }
  const moves = combinations(actions);
  const rng = createSeededRng(seed);
  const report = { source: "bot", seed, actions, ...(Object.keys(own).length ? { own_bots: Object.keys(own) } : {}), policies: {}, error: null };
  const ownChosen = Object.fromEntries(Object.entries(own).filter(([name]) => chosen.includes(name)));
  ludic.rehearse((run) => {
    if (Object.keys(ownChosen).length) playOwnBots(run, ownChosen, report, { seed, runs, until: Date.now() + seconds * 1000, maxFrames });
    // The search is slow on long levels. Once a bot of the game's own has won, it runs only when asked for by name.
    const searchSkipped = !policies && chosen.includes("search") && Boolean(report.way_to_win);
    if (searchSkipped) report.policies.search = { skipped: `the game's own bot "${report.way_to_win.policy}" already found a way to win` };
    if (chosen.includes("random")) {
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
    if (chosen.includes("search") && !searchSkipped && !report.error) {
      const started = Date.now();
      const { steps, error, ...found } = search(run, { moves, rng, seed, until: started + seconds * 1000, maxFrames });
      report.policies.search = { ...found, seconds: Math.round((Date.now() - started) / 100) / 10 };
      if (error) report.error = { ...error, policy: "search", replay: { schema_version: "1.0.0", seed, steps } };
      // The first bot that won keeps its way to win, so way_to_win.policy names the bot whose steps these are.
      else if (found.won && !report.way_to_win) report.way_to_win = { schema_version: "1.0.0", seed, steps };
    }
  });
  return report;
}
