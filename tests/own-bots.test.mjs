// The Neon Mile trial: on a 50-second race, the search bot of "ludic play-bots" found no win in 20 s on any version,
// while a lane-picking bot written beside the game's rules won 20 of 20. A game can now give runGame() bots of its own,
// which play-bots lets play, and whose winning inputs are a drive file that plays the same way again.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findBrowser } from "../src/browser.mjs";
import { playBotsInGame } from "../src/play-checks.mjs";
import { playSteps } from "../src/play-host.mjs";
import { scaffoldToy } from "../src/scaffold.mjs";
import { playBots } from "../runtime/web/ludic-bots.js";
import { createLudicRuntime } from "../runtime/web/ludic-runtime.js";

let noBrowser = false;
try {
  findBrowser();
} catch (err) {
  noBrowser = err.message;
}

const LENGTH = 3000; // frames at full speed: a 50-second race
const CLOCK = 3300; // the race is lost after 55 seconds
const GAP = 20; // a car blocks one of three lanes every third of a second

/** A long night race in the form a game's rules.mjs would have: no drawing, no DOM. */
function createRace() {
  let seed = 1;
  let lane = 1;
  let distance = 0;
  let cooldown = 0;
  let over = false;
  const blockedLane = (index) => {
    let h = (Math.imul(seed ^ 0x9e3779b9, 2654435761) + Math.imul(index + 1, 40503)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    return (h ^ (h >>> 13)) % 3;
  };
  const nextIndex = () => Math.floor(distance / GAP) + 1;
  return {
    reset(newSeed) {
      seed = newSeed;
      lane = 1;
      distance = 0;
      cooldown = 0;
      over = false;
    },
    /** Returns "win", "fail" or nothing. */
    step({ steer = 0 } = {}) {
      if (over) return null;
      if (cooldown > 0) cooldown -= 1;
      else if (steer) {
        lane = Math.max(0, Math.min(2, lane + Math.sign(steer)));
        cooldown = 8;
      }
      const before = distance;
      distance += 1;
      // Passing a car in its lane is a crash.
      if (Math.floor(distance / GAP) > Math.floor(before / GAP) && distance >= 2 * GAP && blockedLane(Math.floor(distance / GAP)) === lane) {
        over = true;
        return "fail";
      }
      if (distance >= LENGTH) {
        over = true;
        return "win";
      }
      return null;
    },
    state: () => ({ lane, distance, cooldown, next_blocked: blockedLane(nextIndex()), to_next: nextIndex() * GAP - distance }),
  };
}

/** The bot the game would write beside its rules: change lanes away from the next car. */
const lanes = (state) => {
  if (state.next_blocked !== state.lane) return { steer: 0 };
  return { steer: state.lane === 2 ? -1 : state.lane === 0 ? 1 : state.next_blocked === 1 ? 1 : -1 };
};

function startRace({ bots, frames = { count: 0 } } = {}) {
  const race = createRace();
  const ludic = createLudicRuntime({ game: "Night Race" });
  let shown = 0;
  ludic.runGame({
    actions: { steer: [-1, 0, 1] },
    reset: (seed) => race.reset(seed),
    step(inputs) {
      frames.count += 1;
      const outcome = race.step(inputs) ?? (ludic.state().frame >= CLOCK ? "fail" : null);
      if (outcome) ludic.track(outcome === "win" ? "attempt_win" : "attempt_fail");
    },
    draw: () => (shown += 1),
    state: race.state,
    ...(bots ? { bots } : {}),
  });
  return ludic;
}

test("the search alone cannot win a long race, and the game's own bot wins every run", () => {
  // Without a bot of its own, the search plays as before and finds no way to the end in its time. Measured on an idle
  // computer, it needed about 40 s of searching for this race; the game's own bot wins in a few milliseconds.
  const alone = playBots(startRace(), { runs: 5, seconds: 3, policies: ["random", "search"] });
  assert.equal(alone.error, null);
  assert.equal(alone.policies.random.wins, 0);
  assert.equal(alone.policies.search.won, false);
  assert.equal(alone.way_to_win, undefined);

  const report = playBots(startRace({ bots: { lanes } }), { runs: 5, seconds: 2 });
  assert.equal(report.error, null);
  assert.deepEqual(report.policies.lanes, { kind: "game", runs: 5, wins: 5, fails: 0, unfinished: 0 });
  assert.match(report.policies.search.skipped, /"lanes" already found a way to win/, "the slow search is not needed then");
  assert.equal(report.policies.random.wins, 0);
  assert.equal(report.way_to_win.policy, "lanes");
  assert.ok(report.way_to_win.steps.reduce((sum, s) => sum + s.frames, 0) >= LENGTH, "the whole race was played");
});

test("what the game's bot did is a drive file that wins again", () => {
  const ludic = startRace({ bots: { lanes } });
  const { way_to_win: won } = playBots(ludic, { runs: 1, policies: ["lanes"] });
  assert.ok(won.steps.every((s) => Number.isInteger(s.frames) && s.frames > 0 && Number.isFinite(s.inputs.steer)));
  const again = ludic.rehearse((run) => run({ seed: won.seed, steps: won.steps, stop_at: ["attempt_win", "attempt_fail"] }));
  assert.deepEqual(again.events.map((e) => e.type), ["attempt_win"]);
  // And the game plays on as before afterwards.
  assert.equal(ludic.state().distance, 0);
});

test("the search still runs when asked for by name, and policies may name the game's bots", () => {
  const ludic = startRace({ bots: { lanes } });
  const report = playBots(ludic, { runs: 1, seconds: 0.2, policies: ["lanes", "search"] });
  assert.equal(report.policies.lanes.wins, 1);
  assert.equal(typeof report.policies.search.won, "boolean");
  assert.equal(report.policies.random, undefined);
  assert.throws(() => playBots(ludic, { policies: ["bogus"] }), /There is no bot "bogus"\. There are: random, search, lanes\./);
});

test("a game bot runs no longer than its time, and its inputs may be true or false", () => {
  const frames = { count: 0 };
  const honking = startRace({ bots: { lanes: (state) => ({ ...lanes(state), honk: state.to_next < 5 }) }, frames });
  const report = playBots(honking, { runs: 100_000, seconds: 0.3, policies: ["lanes"] });
  assert.ok(report.policies.lanes.runs >= 1 && report.policies.lanes.runs < 100_000, `stopped by time after ${report.policies.lanes.runs} runs`);
  assert.equal(report.error, null);
  assert.ok(report.way_to_win.steps.every((s) => [0, 1].includes(s.inputs.honk)));
  assert.ok(report.way_to_win.steps.some((s) => s.inputs.honk === 1));
});

test("a broken bot is reported as the bot's fault, with the inputs up to there", () => {
  const broken = startRace({ bots: { lanes: (state) => (state.distance > 100 ? { steer: "left" } : { steer: 0 }) } });
  const report = playBots(broken, { runs: 2, policies: ["lanes"] });
  assert.equal(report.error.in_bot, true);
  assert.equal(report.error.policy, "lanes");
  assert.match(report.error.message, /The bot "lanes" gave steer = "left"/);
  assert.equal(report.error.replay.steps.reduce((sum, s) => sum + s.frames, 0), 101);
});

test("runGame refuses bots that are not functions or that take a bot's name", () => {
  const ludic = createLudicRuntime({ game: "Refused" });
  const game = { step() {}, actions: { steer: [-1, 0, 1] } };
  assert.throws(() => ludic.runGame({ ...game, bots: { lanes: "fast" } }), /bots must be functions.*: lanes\./);
  assert.throws(() => ludic.runGame({ ...game, bots: { search: lanes } }), /other than random, search or script: search\./);
});

test("a game with bots but no list of actions is played by its bots, and an input left undefined is not pressed", () => {
  const race = createRace();
  const ludic = createLudicRuntime({ game: "No Actions" });
  ludic.runGame({
    reset: (seed) => race.reset(seed),
    step(inputs) {
      const outcome = race.step(inputs) ?? (ludic.state().frame >= CLOCK ? "fail" : null);
      if (outcome) ludic.track(outcome === "win" ? "attempt_win" : "attempt_fail");
    },
    state: race.state,
    bots: { lanes: (state) => ({ ...lanes(state), boost: undefined }) },
  });
  assert.deepEqual(ludic.getActions(), {});
  const report = playBots(ludic, { runs: 2, seconds: 1 });
  assert.equal(report.error, null);
  assert.deepEqual(Object.keys(report.policies), ["lanes"]);
  assert.equal(report.policies.lanes.wins, 2);
  assert.ok(report.way_to_win.steps.every((s) => !("boost" in s.inputs)));
  assert.throws(() => playBots(ludic, { policies: ["search"] }), /does not know what a player can do/);
});

test("when the search is asked for too, way_to_win stays with the bot that won first", () => {
  // A short race that the search wins at once.
  const ludic = createLudicRuntime({ game: "Short" });
  let distance = 0;
  ludic.runGame({
    actions: { go: [0, 1] },
    reset: () => (distance = 0),
    step({ go = 0 }) {
      distance += go;
      if (distance === 10) ludic.track("attempt_win");
    },
    state: () => ({ distance }),
    bots: { floor_it: () => ({ go: 1 }) },
  });
  const report = playBots(ludic, { runs: 1, seconds: 1, policies: ["floor_it", "search"] });
  assert.equal(report.policies.floor_it.wins, 1);
  assert.equal(report.policies.search.won, true);
  assert.equal(report.way_to_win.policy, "floor_it");
});

test("a game on an older runtime, without bots of its own, plays as before", () => {
  const ludic = startRace();
  const old = { ...ludic, getBots: undefined };
  const report = playBots(old, { runs: 2, seconds: 0.2 });
  assert.deepEqual(Object.keys(report.policies), ["random", "search"]);
});

test("play-bots passes on the real web game when the game's own bot wins", { skip: noBrowser }, async (t) => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ludic-own-bots-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  scaffoldToy(dir, { template: "web-canvas", name: "Own Bots" });
  fs.rmSync(path.join(dir, "ludic", "drive.json"));
  const file = path.join(dir, "game.js");
  const call = "ludic.runGame({ step, draw, state, readInputs, actions, reset: () => resetRun() });";
  const text = fs.readFileSync(file, "utf8");
  assert.ok(text.includes(call));
  const runner = "const bots = { runner: ({ x }) => ({ move: 1, jump: x >= 240 && x < 300 }) };\n";
  fs.writeFileSync(file, text.replace(call, `${runner}${call.replace("actions,", "actions, bots,")}`));

  const result = await playBotsInGame(dir, { runs: 2, policies: ["runner"] });
  assert.deepEqual(result.problems, []);
  assert.equal(result.passed, true);
  assert.equal(result.policies.runner.wins, 2);
  assert.equal(result.way_to_win.policy, "runner");
  const again = await playSteps(dir, { look: "none", seed: result.way_to_win.seed, steps: result.way_to_win.steps });
  assert.ok(again.events.some((e) => e.type === "attempt_win"));

  await assert.rejects(playBotsInGame(dir, { policies: ["bogus"] }), /no bot "bogus".*random, search, runner/);
  const impossible = await playBotsInGame(dir, { values: { jumpVelocity: 200 }, runs: 2, seconds: 1 });
  assert.equal(impossible.passed, false);
  assert.match(impossible.problems.join(), /No bot won/);
  assert.doesNotMatch(impossible.problems.join(), /give runGame\(\) one/, "the game has a bot already");
});
