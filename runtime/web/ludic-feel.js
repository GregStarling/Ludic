/**
 * Measures how the real game answers to inputs, in steps of 1/60 s. "ludic feel" loads this into the page.
 * The numbers come from what state() says, so they describe the game's rules and not the speed of the computer.
 */

const CLOCKS = new Set(["frame", "time_ms", "seed"]);
const STEP_MS = 1000 / 60;
const round = (n, digits = 2) => (n === null ? null : Number(n.toFixed(digits)));
const isStill = (a, b) => Object.keys(a).every((k) => CLOCKS.has(k) || JSON.stringify(a[k]) === JSON.stringify(b[k]));

/** The names that this project uses. ludic/feel.json can replace each. */
export const USUAL_SETUP = {
  x: "x", y: "y", up: -1,
  move: { move: 1 }, jump: { jump: 1 },
  fail: [{ frames: 900, inputs: { move: 1 } }],
  settle_frames: 30, run_frames: 60,
};

export function measureFeel(ludic, setup = {}) {
  const { x, y, up, move, jump, fail, settle_frames: settle, run_frames: runFrames } = { ...USUAL_SETUP, ...setup };
  const seed = setup.seed ?? 7;
  const metrics = {};
  const notes = [];
  const set = (name, value, unit, meaning) => (metrics[name] = { value: round(value), unit, meaning });

  ludic.rehearse((run) => {
    const play = (steps, stop_at) => {
      const result = run({ seed, steps: [{ frames: settle, inputs: {} }, ...steps], stop_at }, { trace: true });
      if (result.error) throw new Error(`The game reported an error while it was measured: ${result.error.message} (${result.error.where})`);
      return result;
    };
    const start = play([]).state;
    for (const name of [x, y]) if (typeof start[name] !== "number") throw new Error(`state() has no number named "${name}". Write the right names into ludic/feel.json, for example { "x": "playerX", "y": "playerY" }.`);

    // Running, until something ends the run.
    const running = play([{ frames: runFrames, inputs: move }], ["attempt_fail", "attempt_win"]).states.slice(settle);
    const speed = running.slice(1).map((s, i) => Math.abs(s[x] - running[i][x]));
    const top = Math.max(...speed);
    if (top > 0) {
      const toFull = speed.findIndex((v) => v >= top * 0.95) + 1;
      set("input_to_motion", speed.findIndex((v) => v > 0) + 1, "frames", "from the input to the first movement");
      set("to_full_speed", toFull, "frames", "from the input to 95% of the highest speed");
      set("top_speed", top * 60, "units/s", "highest speed while running");
      const stopping = play([{ frames: toFull + 2, inputs: move }, { frames: 180, inputs: {} }]).states.slice(settle + toFull + 2);
      const stopAt = stopping.findIndex((s, i) => i > 0 && s[x] === stopping[i - 1][x]);
      set("stop_frames", stopAt < 0 ? null : stopAt - 1, "frames", "from letting go to standing still");
      set("stop_distance", stopAt < 0 ? null : Math.abs(stopping[stopAt][x] - stopping[0][x]), "units", "how far the player slides after letting go");
    } else notes.push("The move input did not move anything, so running was not measured.");

    const jumping = play([{ frames: 1, inputs: jump }, { frames: 240, inputs: {} }]).states.slice(settle);
    const height = jumping.map((s) => (s[y] - jumping[0][y]) * up);
    const highest = Math.max(...height);
    if (highest > 0) {
      const apex = height.indexOf(highest);
      const landed = height.findIndex((h, i) => i > apex && h <= 0);
      set("jump_to_motion", height.findIndex((h) => h > 0), "frames", "from the press to leaving the ground");
      set("jump_apex", apex * STEP_MS, "ms", "from the press to the highest point");
      set("jump_height", highest, "units", "height of a jump from a short press");
      set("jump_air_time", landed < 0 ? null : landed * STEP_MS, "ms", "from the press to the landing");
      const flight = jumping.slice(0, landed < 0 ? undefined : landed);
      set("jump_freeze", flight.slice(1).filter((s, i) => i > 0 && isStill(flight[i], s)).length, "frames", "steps in which the whole game stood still during the jump");
    } else notes.push("The jump input did not lift anything, so jumping was not measured.");

    const failing = play([...fail, { frames: 300, inputs: {} }], ["attempt_start"]);
    const failedAt = failing.events.find((e) => e.type === "attempt_fail")?.frame;
    const again = failing.events.find((e) => e.type === "attempt_start" && e.frame > failedAt)?.frame;
    if (failedAt !== undefined) set("retry_time", again === undefined ? null : (again - failedAt) * STEP_MS, "ms", "from the failure to the next try");
    else notes.push("The steps under \"fail\" did not end in a failure, so the time to the next try was not measured.");
  });
  return { metrics, notes };
}
