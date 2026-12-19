/**
 * Ludic Stage 4 Interactive Toy Scaffolds.
 * Generates self-contained greybox prototypes wired with live tuning, fixed-timestep feel,
 * procedural SFX, behavioral telemetry, and headless simulation support.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { TUNING_GENRE_PRESETS, loadTuningConfig } from "./tuning.mjs";
import { EXTRA_WEB_TEMPLATES, buildExtraWebEntries } from "./scaffold-kits.mjs";
import { VENDORED_TEMPLATES, buildVendoredEntries, recordVendoredAssets } from "./scaffold-3d.mjs";
import { GENRE_TEMPLATES, buildGenreEntries } from "./scaffold-genres.mjs";
import { findTuningFiles } from "./tuning-path.mjs";
import { findUnreal } from "./unreal.mjs";
import { createUnrealProject, freeProjectName, unrealProjectName } from "./unreal-project.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

/** The Unreal starters are made from Epic's templates in the user's own installation. */
const UNREAL_STARTERS = {
  "unreal-third-person": { preset: "third-person", epic: "TP_ThirdPerson" },
  "unreal-first-person": { preset: "first-person", epic: "TP_FirstPerson" },
};

export const SCAFFOLD_TEMPLATES = ["web-canvas", ...EXTRA_WEB_TEMPLATES, ...VENDORED_TEMPLATES, ...GENRE_TEMPLATES, "godot", "unity", ...Object.keys(UNREAL_STARTERS)];

/**
 * Files each engine makes again by itself, which do not belong in version control.
 * /build/ is anchored, because vendor/three/build/ holds three.js, in the game and in Ludic's own copy in .ludic/.
 */
const GITIGNORES = {
  "web-canvas": ["ludic.build.json", "node_modules/", "/dist/", "/build/", ".env", ".DS_Store"],
  "web-top-down": ["ludic.build.json", "node_modules/", "/dist/", "/build/", ".env", ".DS_Store"],
  "web-physics-toy": ["ludic.build.json", "node_modules/", "/dist/", "/build/", ".env", ".DS_Store"],
  "web-tactical-grid": ["ludic.build.json", "node_modules/", "/dist/", "/build/", ".env", ".DS_Store"],
  // The last rule keeps three.js even when the folder's own .gitignore already leaves out every build/ folder.
  ...Object.fromEntries(["web-3d", ...GENRE_TEMPLATES].map((t) => [t, ["ludic.build.json", "node_modules/", "/dist/", "/build/", ".env", ".DS_Store", "!/vendor/three/build/"]])),
  godot: ["ludic.build.json", ".godot/", ".import/", "export/", "/build/", "*.translation", ".DS_Store"],
  unity: [
    "ludic.build.json", "ludic.build.json.meta", "/[Ll]ibrary/", "/[Tt]emp/", "/[Oo]bj/", "/[Bb]uild/", "/[Bb]uilds/", "/[Ll]ogs/", "/[Uu]ser[Ss]ettings/",
    "/[Mm]emoryCaptures/", "*.csproj", "*.sln", "*.slnx", ".vs/", ".idea/", ".DS_Store",
  ],
  unreal: [
    "ludic.build.json", "Binaries/", "DerivedDataCache/", "Intermediate/", "/Saved/", "*.xcworkspace/", "*.xcodeproj/", "*.sln", "*.slnx", ".vs/", ".vscode/", ".idea/", ".DS_Store",
  ],
};

function buildTuningPayload(name, preset = "action") {
  const base = JSON.parse(JSON.stringify(TUNING_GENRE_PRESETS[preset]));
  base.game = name;
  return JSON.stringify(base, null, 2) + "\n";
}

function buildWebRulesSource() {
  return `/**
 * The rules of this toy. game.js draws them and sim.mjs lets bots play them, so both always agree.
 * Keep everything that decides the outcome here, and nothing that needs a browser.
 */

export const FIXED_DT = 1 / 60;

export const LEVEL = {
  width: 800,
  height: 420,
  start: { x: 60, y: 296 },
  goal: { x: 700, y: 276, w: 32, h: 56 },
  platforms: [
    { x: 0, y: 332, w: 290, h: 120 },
    { x: 505, y: 332, w: 295, h: 120 },
  ],
};

export function createWorld(getParam) {
  const { goal, platforms } = LEVEL;
  const player = { x: 0, y: 0, vx: 0, vy: 0, w: 28, h: 36, grounded: true };
  let coyoteMs = 0;
  let jumpBufferMs = 0;
  let hitstopMs = 0;
  let retryMs = 0;
  let failed = false;

  function reset() {
    Object.assign(player, LEVEL.start, { vx: 0, vy: 0, grounded: true });
    coyoteMs = 0;
    jumpBufferMs = 0;
    hitstopMs = 0;
    retryMs = 0;
    failed = false;
  }

  /**
   * Moves the game on by one FIXED_DT. direction is -1, 0 or 1. jump is true on the step where jump was pressed.
   * Returns what happened: any of "jump", "fail", "retry" and "win".
   */
  function step({ direction = 0, jump = false } = {}) {
    const dt = FIXED_DT;
    const events = [];
    if (jump) jumpBufferMs = getParam("jumpBufferMs", 120);

    if (failed) {
      retryMs -= dt * 1000;
      if (retryMs <= 0) events.push("retry");
      return events;
    }
    if (hitstopMs > 0) {
      hitstopMs -= dt * 1000;
      return events;
    }

    if (direction !== 0) {
      const target = direction * getParam("moveSpeed", 340);
      const change = getParam("acceleration", 2600) * dt;
      player.vx = player.vx < target ? Math.min(target, player.vx + change) : Math.max(target, player.vx - change);
    } else {
      const change = getParam("deceleration", 3000) * dt;
      player.vx = Math.abs(player.vx) <= change ? 0 : player.vx - Math.sign(player.vx) * change;
    }

    coyoteMs = player.grounded ? getParam("coyoteTimeMs", 120) : Math.max(0, coyoteMs - dt * 1000);
    if (jump || jumpBufferMs > 0) {
      jumpBufferMs = Math.max(0, jumpBufferMs - dt * 1000);
      if (player.grounded || coyoteMs > 0) {
        player.vy = -getParam("jumpVelocity", 540);
        coyoteMs = 0;
        jumpBufferMs = 0;
        hitstopMs = getParam("hitstopMs", 20);
        events.push("jump");
      }
    }

    player.vy += getParam("gravity", 1600) * dt;
    player.x = Math.max(0, Math.min(LEVEL.width - player.w, player.x + player.vx * dt));
    player.y += player.vy * dt;
    player.grounded = false;
    for (const plat of platforms) {
      const above = player.x + player.w > plat.x && player.x < plat.x + plat.w;
      const feet = player.y + player.h;
      if (above && player.vy >= 0 && feet >= plat.y && feet <= plat.y + 24) {
        player.y = plat.y - player.h;
        player.vy = 0;
        player.grounded = true;
      }
    }

    // The player is still on the screen here, so people see why the try is over.
    if (player.y > LEVEL.height - player.h) {
      failed = true;
      retryMs = getParam("retryDelayMs", 250);
      events.push("fail");
    } else if (
      player.x + player.w > goal.x &&
      player.x < goal.x + goal.w &&
      player.y + player.h > goal.y &&
      player.y < goal.y + goal.h
    ) {
      events.push("win");
    }
    return events;
  }

  /** True while a jump works, which includes a short moment after leaving a ledge. */
  const canJump = () => !failed && (player.grounded || coyoteMs > FIXED_DT * 1000);

  reset();
  return { player, reset, step, canJump, hasFailed: () => failed };
}
`;
}

function buildWebSimSource() {
  return `/**
 * Lets bots play the real rules without a screen ("ludic sim sim.mjs").
 * config holds the values from ludic.tuning.json. To change the game, edit rules.mjs, not this file.
 */

import { FIXED_DT, LEVEL, createWorld } from "./rules.mjs";

const TIME_LIMIT_S = 15;
const EDGE_X = LEVEL.platforms[0].x + LEVEL.platforms[0].w;
const ACTIONS = {
  move_right: { direction: 1 },
  move_left: { direction: -1 },
  jump_right: { direction: 1, jump: true },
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

  // scoreHint is what a player who understands the level would prefer.
  function getLegalActions() {
    const actions = [
      { id: "move_right", scoreHint: 8 },
      { id: "move_left", scoreHint: 1 },
      { id: "wait", scoreHint: 0 },
    ];
    // Bots may try a jump at any time. The best one starts at the edge of the first platform.
    const isGoodSpot = player.x > EDGE_X - 45 && player.x < LEVEL.platforms[1].x && player.vy >= 0 && world.canJump();
    actions.push({ id: "jump_right", scoreHint: isGoodSpot ? 10 : 5 });
    return actions;
  }

  /** Holds one choice for 4 to 8 steps, because people do not decide 60 times a second. */
  function step(action) {
    const { direction = 0, jump = false } = ACTIONS[action?.id ?? action] ?? {};
    const holdSteps = 4 + Math.floor(rand() * 5);
    for (let i = 0; i < holdSteps && !done; i += 1) {
      const events = world.step({ direction, jump: jump && i === 0 });
      seconds += FIXED_DT;
      won = events.includes("win");
      done = won || events.includes("fail") || seconds >= TIME_LIMIT_S;
    }
  }

  return {
    step,
    getLegalActions,
    getState: () => ({ x: Math.round(player.x), y: Math.round(player.y), grounded: player.grounded }),
    isDone: () => done,
    getResult: () => ({ won, score: won ? Math.max(10, Math.round(500 - seconds * 50)) : 0 }),
  };
}
`;
}

function buildWebGameSource(name) {
  return `import { createLudicRuntime } from "./ludic-runtime.js";
import { createLudicSfx } from "./ludic-sfx.js";
import { LEVEL, createWorld } from "./rules.mjs";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const statusEl = document.getElementById("status");

const sfx = createLudicSfx();
const ludic = createLudicRuntime({
  game: ${JSON.stringify(name)},
  bridgeUrl: window.location.port ? window.location.origin : null,
  buildUrl: "./ludic/ludic.build.json",
});

ludic.registerCanvas(canvas);
await ludic.loadTuningFromUrl("./ludic/ludic.tuning.json").catch(() => {});

const keys = new Set();
let jumpTapped = false;
let restartTapped = false;
let jumpWasHeld = false;
let hasWon = false;
let shakeTimerMs = 0;

const reducedMotion =
  typeof window !== "undefined" &&
  window.matchMedia &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const world = createWorld((key, fallback) => ludic.getParam(key, fallback));
const { player } = world;
const { goal, platforms } = LEVEL;

/** reason says who started this try: the "player", or the game by itself ("auto"). Only the first shows that somebody wants to play again. */
function resetRun(reason) {
  world.reset();
  jumpTapped = false;
  jumpWasHeld = true; // a jump key that is still down does not count again
  hasWon = false;
  if (reason === "player") sfx.playClick();
  ludic.track("attempt_start", reason ? { reason } : {});
}

const KEYS = { left: ["ArrowLeft", "KeyA"], right: ["ArrowRight", "KeyD"], jump: ["Space", "ArrowUp", "KeyW"], restart: ["KeyR"] };

window.addEventListener("keydown", (e) => {
  if (!Object.values(KEYS).flat().includes(e.code) || e.repeat) return;
  keys.add(e.code);
  if (KEYS.restart.includes(e.code)) restartTapped = true;
  else ludic.markInputActivity({ key: e.code });
  if (KEYS.jump.includes(e.code)) jumpTapped = true;
});

window.addEventListener("keyup", (e) => {
  keys.delete(e.code);
});

ludic.mountOverlay(document.body);

const held = (codes) => (codes.some((code) => keys.has(code)) ? 1 : 0);

/** Turns keys into actions. A program that plays the game gives these actions itself. */
function readInputs() {
  const inputs = {
    move: held(KEYS.right) - held(KEYS.left),
    jump: held(KEYS.jump) || Number(jumpTapped), // a short tap can end before the next step
    restart: Number(restartTapped),
  };
  jumpTapped = false;
  restartTapped = false;
  return inputs;
}

/** Moves the game on by one FIXED_DT. */
function step({ move = 0, jump = 0, restart = 0 }) {
  // Here and not where the key is pressed, so that a recording holds it.
  if (restart) return resetRun("player");
  const isNewJump = jump > 0 && !jumpWasHeld;
  jumpWasHeld = jump > 0;
  if (hasWon) {
    if (isNewJump) resetRun("player");
    return;
  }
  ludic.tickIdleCheck({ x: Math.round(player.x), y: Math.round(player.y) });
  const events = world.step({ direction: Math.sign(move), jump: isNewJump });

  if (events.includes("jump")) sfx.playJump();
  if (events.includes("fail")) {
    shakeTimerMs = 140;
    sfx.playFail();
    ludic.track("attempt_fail", { cause: "pit", x: Math.round(player.x), y: Math.round(player.y) });
  }
  if (events.includes("win")) {
    hasWon = true;
    sfx.playWin();
    ludic.track("attempt_win");
  }
  if (events.includes("retry")) resetRun("auto");
}

function draw() {
  const shakeScale = reducedMotion ? 0 : ludic.getParam("screenShakeScale", 0.6);
  let ox = 0;
  let oy = 0;
  if (shakeTimerMs > 0 && shakeScale > 0) {
    shakeTimerMs = Math.max(0, shakeTimerMs - 16);
    ox = (Math.random() - 0.5) * 8 * shakeScale;
    oy = (Math.random() - 0.5) * 8 * shakeScale;
  }

  ctx.save();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#0b1120";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(ox, oy);

  // Platforms
  ctx.fillStyle = "#334155";
  for (const plat of platforms) {
    ctx.fillRect(plat.x, plat.y, plat.w, plat.h);
  }

  // Goal beacon
  ctx.fillStyle = "#22c55e";
  ctx.fillRect(goal.x, goal.y, goal.w, goal.h);

  // Player greybox
  ctx.fillStyle = world.hasFailed() ? "#ef4444" : "#38bdf8";
  ctx.fillRect(player.x, player.y, player.w, player.h);
  ctx.restore();

  const controls = hasWon ? "You made it! Press Space to play again" : "A/D or Arrows to Move | Space to Jump | R to Instant Retry";
  // Never the variant: it would unblind a tasting flight (LUDIC-M06).
  statusEl.textContent = ludic.isRelease ? controls : \`\${controls} | 1/2/3 Variants | F9 HUD\`;
}

/** What matters to the outcome. Ludic adds the time. */
const state = () => ({
  x: Math.round(player.x * 100) / 100,
  y: Math.round(player.y * 100) / 100,
  vx: Math.round(player.vx * 100) / 100,
  vy: Math.round(player.vy * 100) / 100,
  grounded: player.grounded,
  failed: world.hasFailed(),
  won: hasWon,
});

// Ludic calls step() 60 times a second and draw() for each picture. It can also pause the game and play it by itself.
const actions = { move: [-1, 0, 1], jump: [0, 1] };
ludic.runGame({ step, draw, state, readInputs, actions, reset: () => resetRun() });
`;
}

/** One good run through the toy: to the edge, over the gap, to the goal. "ludic build" plays it. */
const WEB_DRIVE = `{
  "schema_version": "1.0.0",
  "seed": 7,
  "steps": [
    { "until": { "state": "x", "at_least": 240 }, "max_frames": 300, "inputs": { "move": 1 } },
    { "frames": 12, "inputs": { "move": 1, "jump": 1 } },
    { "until": "win", "max_frames": 600, "inputs": { "move": 1 } }
  ]
}
`;

function buildWebHtml(name) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <link rel="icon" href="data:," />
  <title>${name} — Ludic Stage 4 Interactive Toy</title>
  <style>
    body { margin: 0; background: #020617; color: #e2e8f0; font-family: system-ui, sans-serif; display: grid; place-items: center; min-height: 100vh; }
    main { display: flex; flex-direction: column; align-items: center; gap: 10px; }
    canvas { border: 1px solid #334155; border-radius: 8px; background: #0b1120; max-width: 96vw; }
    #status { font: 13px/1.4 ui-monospace, monospace; color: #94a3b8; }
  </style>
</head>
<body>
  <main>
    <canvas id="game" width="800" height="420"></canvas>
    <div id="status">Loading Ludic Toy...</div>
  </main>
  <script type="module" src="./game.js"></script>
</body>
</html>
`;
}

function buildGodotFiles(name) {
  return [
    {
      rel: "project.godot",
      content: `; Engine configuration file.\nconfig_version=5\n\n[application]\nconfig/name=${JSON.stringify(name)}\nrun/main_scene="res://scenes/ToyArena.tscn"\n\n[autoload]\nLudicBridge="*res://scripts/LudicBridge.gd"\n`,
    },
    { rel: "ludic.tuning.json", content: buildTuningPayload(name) },
    {
      rel: "scripts/LudicBridge.gd",
      content: fs.readFileSync(path.join(REPO_ROOT, "runtime", "godot", "LudicBridge.gd"), "utf8"),
    },
    {
      rel: "scripts/ToyPlayer.gd",
      content: `extends CharacterBody2D
## Stage 4 Interactive Toy: walk, jump over the pit, reach the green goal. R starts again.

const START := Vector2(120, 400)
const GOAL_X := 900.0
## Below the ground, but still on the screen, so the player sees why the try is over.
const FAIL_Y := 560.0

var coyote_timer: float = 0.0
var jump_buffer_timer: float = 0.0
var won: bool = false
var failed: bool = false

func _ready() -> void:
\t_block(self, Vector2.ZERO, Vector2(32, 48), Color(0.22, 0.74, 0.97))
\t_ground(Vector2(235, 464), Vector2(470, 80))
\t_ground(Vector2(861, 464), Vector2(582, 80))
\tvar goal := ColorRect.new()
\tgoal.position = Vector2(GOAL_X, 360)
\tgoal.size = Vector2(16, 64)
\tgoal.color = Color(0.13, 0.77, 0.37)
\tget_parent().add_child.call_deferred(goal)
\tposition = START
\t# What matters to the outcome, so a program can play the toy and check the result.
\tLudicBridge.state_provider = _ludic_state
\tLudicBridge.reset_requested.connect(_on_reset_requested)
\tLudicBridge.track_attempt_start()

func _ludic_state() -> Dictionary:
\treturn {"x": position.x, "y": position.y, "vx": velocity.x, "vy": velocity.y, "grounded": is_on_floor(), "failed": failed, "won": won}

func _ground(place: Vector2, size: Vector2) -> void:
\tvar ground := StaticBody2D.new()
\tground.position = place
\t_block(ground, Vector2.ZERO, size, Color(0.2, 0.25, 0.33))
\tget_parent().add_child.call_deferred(ground)

func _block(body: Node, place: Vector2, size: Vector2, color: Color) -> void:
\tvar shape := CollisionShape2D.new()
\tvar box := RectangleShape2D.new()
\tbox.size = size
\tshape.shape = box
\tshape.position = place
\tbody.add_child(shape)
\tvar picture := ColorRect.new()
\tpicture.size = size
\tpicture.position = place - size / 2.0
\tpicture.color = color
\tbody.add_child(picture)

## Ludic starts the level: for a program, for a recording, or by its own timer after a failure. It reports why.
func _on_reset_requested(_seed_value: int) -> void:
\t_restart("")

## reason "player" says that the player chose to play again. Only such a start shows that somebody wants another try.
func _restart(reason: String) -> void:
\tposition = START
\tvelocity = Vector2.ZERO
\tcoyote_timer = 0.0
\tjump_buffer_timer = 0.0
\twon = false
\tfailed = false
\tLudicBridge.track_attempt_start(reason)

func _unhandled_input(event: InputEvent) -> void:
\tvar key := event as InputEventKey
\tif key != null and key.pressed and not key.echo and key.keycode == KEY_R and not LudicBridge.is_asking_tester():
\t\t_restart("player")

func _physics_process(delta: float) -> void:
\tif failed:
\t\treturn # stays where it fell until Ludic starts the level again
\tvar playing := not LudicBridge.is_asking_tester()
\tvar jump_pressed := playing and Input.is_action_just_pressed("ui_accept")
\tif won:
\t\tif jump_pressed:
\t\t\t_restart("player")
\t\treturn

\tvar move_speed := LudicBridge.get_param("moveSpeed", 340.0)
\tvar accel := LudicBridge.get_param("acceleration", 2600.0)
\tvar decel := LudicBridge.get_param("deceleration", 3000.0)
\tvar jump_vel := LudicBridge.get_param("jumpVelocity", 540.0)
\tvar gravity := LudicBridge.get_param("gravity", 1600.0)

\tif is_on_floor():
\t\tcoyote_timer = LudicBridge.get_param("coyoteTimeMs", 120.0) / 1000.0
\telse:
\t\tcoyote_timer = maxf(0.0, coyote_timer - delta)
\t\tvelocity.y += gravity * delta

\tif jump_pressed:
\t\tjump_buffer_timer = LudicBridge.get_param("jumpBufferMs", 120.0) / 1000.0
\telse:
\t\tjump_buffer_timer = maxf(0.0, jump_buffer_timer - delta)

\tif jump_buffer_timer > 0.0 and coyote_timer > 0.0:
\t\tvelocity.y = -jump_vel
\t\tcoyote_timer = 0.0
\t\tjump_buffer_timer = 0.0

\tvar dir := Input.get_axis("ui_left", "ui_right") if playing else 0.0
\tif dir != 0.0:
\t\tvelocity.x = move_toward(velocity.x, dir * move_speed, accel * delta)
\telse:
\t\tvelocity.x = move_toward(velocity.x, 0.0, decel * delta)

\tmove_and_slide()
\tif position.y > FAIL_Y:
\t\tfailed = true
\t\tLudicBridge.track_event("attempt_fail", {"cause": "pit", "x": roundi(position.x), "y": roundi(position.y)})
\t\tLudicBridge.restart_after(LudicBridge.get_param("retryDelayMs", 250.0) / 1000.0)
\telif position.x >= GOAL_X:
\t\twon = true
\t\tLudicBridge.track_event("attempt_win", {})
`,
    },
    {
      rel: "scenes/ToyArena.tscn",
      content: `[gd_scene load_steps=2 format=3]\n\n[ext_resource type="Script" path="res://scripts/ToyPlayer.gd" id="1"]\n\n[node name="ToyArena" type="Node2D"]\n\n[node name="Player" type="CharacterBody2D" parent="."]\nposition = Vector2(120, 400)\nscript = ExtResource("1")\n`,
    },
    { rel: "ludic/drive.json", content: TOY_DRIVE(400) },
  ];
}

/** Unity finds a script in a scene by the ID in the file beside it, so the starter's scene brings these along. */
const unityMeta = (guid, importer) => `fileFormatVersion: 2\nguid: ${guid}\n${importer}:\n  externalObjects: {}\n`;

/** One good run through a toy: walk, jump, land, reach the goal. "ludic build" plays it. */
const TOY_DRIVE = (jumpAt) => `{
  "schema_version": "1.0.0",
  "seed": 7,
  "steps": [
    { "until": { "state": "x", "at_least": ${jumpAt} }, "max_frames": 300, "inputs": { "move": 1 } },
    { "frames": 12, "inputs": { "move": 1, "jump": 1 } },
    { "until": "win", "max_frames": 600, "inputs": { "move": 1 } }
  ]
}
`;

/** LudicBridge.cs and the files that hold the rest of its class. */
export const UNITY_BRIDGE_FILES = fs.readdirSync(path.join(REPO_ROOT, "runtime", "unity")).filter((f) => /^LudicBridge(\.[A-Za-z]+)?\.cs$/.test(f)).sort();

function buildUnityFiles(name) {
  const runtime = (...parts) => fs.readFileSync(path.join(REPO_ROOT, "runtime", "unity", ...parts), "utf8");
  return [
    { rel: "Assets/StreamingAssets/ludic.tuning.json", content: buildTuningPayload(name) },
    { rel: "Assets/Scripts/LudicBridge.cs.meta", content: unityMeta("1ad1c000000000000000000000000001", "MonoImporter") },
    ...UNITY_BRIDGE_FILES.map((file) => ({ rel: `Assets/Scripts/${file}`, content: runtime(file) })),
    { rel: "Assets/Ludic/Editor/LudicModelImport.cs", content: runtime("Editor", "LudicModelImport.cs") },
    { rel: "Assets/Ludic/Editor/LudicBuild.cs", content: runtime("Editor", "LudicBuild.cs") },
    { rel: "Assets/Scenes/Toy.unity", content: fs.readFileSync(path.join(REPO_ROOT, "starter", "unity", "Toy.unity"), "utf8") },
    { rel: "Assets/Scripts/ToyController.cs.meta", content: unityMeta("1ad1c000000000000000000000000002", "MonoImporter") },
    { rel: "ludic/drive.json", content: TOY_DRIVE(3) },
    {
      rel: "Assets/Scripts/ToyController.cs",
      content: `using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace Ludic
{
    /// <summary>Stage 4 Interactive Toy: walk, jump over the pit, reach the green goal.</summary>
    public class ToyController : MonoBehaviour
    {
        private const float GoalX = 8f;
        private const float PitStart = 4f, PitEnd = 5.5f;
        /// <summary>Low enough to be lost, high enough to still be seen, because Ludic takes a picture at this moment.</summary>
        private const float FailY = -1f;
        private const float RestartAfterSec = 1f;

        private float _coyoteTimer;
        private float _jumpBufferTimer;
        private float _vy;
        private bool _grounded = true;
        private bool _won;
        private bool _failed;
        private float _restartTimer;

        /// <summary>The whole player is above the pit, so they fall into it where they can be seen.</summary>
        private static bool OverPit(float x) => x - 0.5f >= PitStart && x + 0.5f <= PitEnd;

        private static float Tuned(string key, float fallback) =>
            LudicBridge.Instance != null ? LudicBridge.Instance.GetParam(key, fallback) : fallback;

        private void Awake()
        {
            // Cubes made here get a material that fits the project's render pipeline.
            Block("Player", transform, new Vector3(0f, 0.5f, 0f), Vector3.one, new Color(0.22f, 0.74f, 0.97f));
            Block("Ground", null, new Vector3((PitStart - 3f) / 2f, -0.5f, 0f), new Vector3(PitStart + 3f, 1f, 1f), new Color(0.2f, 0.25f, 0.33f));
            Block("Ground", null, new Vector3((PitEnd + 11f) / 2f, -0.5f, 0f), new Vector3(11f - PitEnd, 1f, 1f), new Color(0.2f, 0.25f, 0.33f));
            Block("Goal", null, new Vector3(GoalX, 1f, 1f), new Vector3(0.5f, 2f, 1f), new Color(0.13f, 0.77f, 0.37f));
        }

        private static void Block(string label, Transform parent, Vector3 place, Vector3 size, Color color)
        {
            GameObject block = GameObject.CreatePrimitive(PrimitiveType.Cube);
            Destroy(block.GetComponent<Collider>());
            block.name = label;
            block.transform.SetParent(parent, false);
            block.transform.localPosition = place;
            block.transform.localScale = size;
            block.GetComponent<Renderer>().material.color = color;
        }

        private IEnumerator Start()
        {
            LudicBridge ludic = LudicBridge.Instance;
            if (ludic == null) yield break;
            // What matters to the outcome, so a program can play the toy and check the result.
            ludic.StateProvider = () => new Dictionary<string, object> { ["x"] = transform.position.x, ["y"] = transform.position.y, ["vy"] = _vy, ["grounded"] = _grounded, ["won"] = _won, ["failed"] = _failed };
            ludic.ResetRequested += ResetRun;
            // Web and Android builds load the tuning file a moment after the game starts.
            while (!ludic.Ready) yield return null;
            ludic.TrackAttemptStart();
        }

        private void OnDestroy()
        {
            if (LudicBridge.Instance != null) LudicBridge.Instance.ResetRequested -= ResetRun;
        }

        /// <summary>Ludic starts the level, and says so itself.</summary>
        private void ResetRun(int seed) => Restart(null);

        /// <summary>reason says who started this try: the player (LudicBridge.ByPlayer), or the game by itself (LudicBridge.ByItself).</summary>
        private void Restart(string reason)
        {
            transform.position = Vector3.zero;
            _coyoteTimer = _jumpBufferTimer = _vy = _restartTimer = 0f;
            _grounded = true;
            _won = _failed = false;
            if (LudicBridge.Instance != null) LudicBridge.Instance.TrackAttemptStart(reason);
        }

        private void Update()
        {
            bool jump = LudicInput.JumpPressed;
            if (LudicInput.RestartPressed || (_won && jump)) Restart(LudicBridge.ByPlayer);
            else if (jump) _jumpBufferTimer = Tuned("jumpBufferMs", 120f) / 1000f;
        }

        private void FixedUpdate()
        {
            float dt = Time.fixedDeltaTime;
            if (_failed)
            {
                // The player stays where they fell for a moment, then the toy starts again by itself.
                _restartTimer += dt;
                if (_restartTimer >= RestartAfterSec) Restart(LudicBridge.ByItself);
                return;
            }
            // The tuning file counts in pixels. Here, 60 of them are one metre.
            float speed = Tuned("moveSpeed", 340f) / 60f;
            float gravity = Tuned("gravity", 1600f) / 60f;

            _coyoteTimer = _grounded ? Tuned("coyoteTimeMs", 120f) / 1000f : Mathf.Max(0f, _coyoteTimer - dt);
            _jumpBufferTimer = Mathf.Max(0f, _jumpBufferTimer - dt);

            if (_jumpBufferTimer > 0f && _coyoteTimer > 0f && !_won)
            {
                _vy = Tuned("jumpVelocity", 540f) / 60f;
                _grounded = false;
                _coyoteTimer = 0f;
                _jumpBufferTimer = 0f;
            }

            // In the pit, the walls hold the player, so they stay in view.
            float move = _won || transform.position.y < 0f ? 0f : LudicInput.Horizontal;
            Vector3 place = transform.position;
            _grounded = _grounded && !OverPit(place.x);
            if (!_grounded) _vy -= gravity * dt;
            place += new Vector3(move * speed * dt, _vy * dt, 0f);
            if (place.y <= 0f && !OverPit(place.x) && transform.position.y >= 0f)
            {
                place.y = 0f;
                _vy = 0f;
                _grounded = true;
            }
            transform.position = place;
            if (place.y <= FailY)
            {
                _failed = true;
                if (LudicBridge.Instance != null) LudicBridge.Instance.TrackEvent("attempt_fail", "\\"cause\\":\\"pit\\"");
                return;
            }
            if (_won || place.x < GoalX) return;
            _won = true;
            if (LudicBridge.Instance != null) LudicBridge.Instance.TrackEvent("attempt_win");
        }
    }
}
`,
    },
  ];
}

/** Adds the rules that are missing. Lines that are there already, usually the user's own, stay as they are. */
const writeIgnore = (dir, kind) => {
  const file = path.join(dir, ".gitignore");
  const before = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  const there = new Set(before.split(/\r?\n/).map((line) => line.trim()));
  const missing = GITIGNORES[kind].filter((rule) => !there.has(rule));
  if (missing.length) fs.writeFileSync(file, `${before}${before && !before.endsWith("\n") ? "\n" : ""}${before ? "\n# Added by ludic scaffold: files that the engine or Ludic makes again\n" : ""}${missing.join("\n")}\n`);
  return missing;
};

const UNREAL_SETTINGS = `
[/Script/LudicBridge.LudicBridgeSubsystem]
; Each new character is an attempt, and losing it is a failed one. An attempt goes on in the next level.
; A dead body that stays for a while hides when the player died, as in Epic's Combat and Shooter levels. Report TrackEvent("attempt_fail") at that moment.
; Do the same if your game reloads the level after a death.
; If it uses the same character again, report TrackEvent("attempt_fail") and then TrackEvent("attempt_start").
; Report a win with TrackEvent("attempt_win").
; When the player chooses to start again, such as with a restart key or a "Play again" button, call NotePlayerRestart() first.
; That attempt then counts as the player's choice. A character that the plugin brings back counts as an automatic restart.
bTrackAttempts=True
; Playtests are saved in Saved/Ludic when the game ends.
bSavePlaytestAtEnd=True
; The keys 1, 2 and 3 switch to variant A, B and C. Set this to False when your game uses them.
bVariantKeys=True
; The plugin asks at the start who is playing. If your game has a start menu, set this to False and call AskTester() when play begins.
bAskTester=True
`;

/** Values that somebody tuned before the engine was chosen. They move to where that engine reads them. */
function earlierTuning(dir, place) {
  const file = findTuningFiles(dir)[0];
  return file && file !== path.join(dir, place) ? { file, content: JSON.stringify(loadTuningConfig(file).config, null, 2) + "\n" } : null;
}

/**
 * Earlier values for an Unreal starter. Those for a 2D toy are in pixels and have no camera, so they must not replace the starter's own.
 * A file that nobody changed gives way. One with somebody's values in it is never thrown away.
 */
function earlierUnrealTuning(dir, preset) {
  const earlier = earlierTuning(dir, path.join("Content", "Ludic", "ludic.tuning.json"));
  if (!earlier) return null;
  const config = JSON.parse(earlier.content);
  const missing = Object.keys(TUNING_GENRE_PRESETS[preset].params).filter((key) => !config.params[key]);
  if (!missing.length) return earlier;
  const isUntouched = Object.values(TUNING_GENRE_PRESETS).some((p) => isDeepStrictEqual({ ...p, game: "" }, { ...config, game: "" }));
  if (isUntouched) return { file: earlier.file, replaced: true };
  throw new Error(`${path.relative(dir, earlier.file)} was made for another kind of game: it has no ${missing.join(", ")}. Move it out of this folder, scaffold again, then copy the values you want to keep into Content/Ludic/ludic.tuning.json. Unreal measures in centimetres.`);
}

/** Proves that the player walks, jumps and turns, wherever the level puts the start. */
const UNREAL_DRIVE = {
  schema_version: "1.0.0",
  seed: 7,
  steps: [
    { frames: 60, inputs: {} },
    { until: { state: "speed", at_least: 100 }, max_frames: 60, inputs: { forward: 1 } },
    { until: { state: "rising", at_least: 100 }, max_frames: 30, inputs: { forward: 1, jump: 1 } },
    { frames: 120, inputs: { forward: 1, look_yaw: 1 } },
    { frames: 60, inputs: { move: 1 } },
  ],
};

function scaffoldUnreal(dir, { template, name, unreal }) {
  const { preset, epic } = UNREAL_STARTERS[template];
  const taken = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^(Config|Content|Plugins|Source)$|\.uproject$/i.test(f)) : [];
  if (taken.length) throw new Error(`Refusing to mix a new Unreal project with existing files: ${taken.join(", ")}. Choose an empty folder.`);
  const earlier = earlierUnrealTuning(dir, preset);
  const engine = findUnreal(unreal);
  const project = freeProjectName(engine, unrealProjectName(name), epic);

  fs.mkdirSync(dir, { recursive: true });
  // Made beside the final place, so a failure leaves no half project behind.
  const draft = fs.mkdtempSync(path.join(dir, ".ludic-new-"));
  try {
    createUnrealProject(draft, { engine, template: epic, name: project });
    fs.mkdirSync(path.join(draft, "Content", "Ludic"), { recursive: true });
    fs.writeFileSync(path.join(draft, "Content", "Ludic", "ludic.tuning.json"), earlier?.content ?? buildTuningPayload(name, preset));
    fs.cpSync(path.join(REPO_ROOT, "runtime", "unreal", "LudicBridge"), path.join(draft, "Plugins", "LudicBridge"), { recursive: true });
    fs.appendFileSync(path.join(draft, "Config", "DefaultGame.ini"), UNREAL_SETTINGS);
    for (const entry of fs.readdirSync(draft)) fs.renameSync(path.join(draft, entry), path.join(dir, entry));
    fs.mkdirSync(path.join(dir, "ludic"), { recursive: true });
    if (!fs.existsSync(path.join(dir, "ludic", "drive.json"))) fs.writeFileSync(path.join(dir, "ludic", "drive.json"), `${JSON.stringify(UNREAL_DRIVE, null, 2)}\n`);
  } finally {
    fs.rmSync(draft, { recursive: true, force: true });
  }
  if (earlier) fs.unlinkSync(earlier.file);
  writeIgnore(dir, "unreal");
  return {
    template,
    name,
    targetDir: dir,
    engine,
    files: [".gitignore", `${project}.uproject`, "Config/", "Content/", "Content/Ludic/ludic.tuning.json", "Plugins/LudicBridge/", "Source/", "ludic/drive.json"],
    ...(earlier ? { [earlier.replaced ? "tuning_replaced" : "tuning_moved_from"]: path.relative(dir, earlier.file) } : {}),
    next: `Open ${project}.uproject and choose Yes when Unreal offers to build the missing modules. This needs Xcode on a Mac, or Visual Studio with C++ on Windows.`,
  };
}

export function scaffoldToy(targetDir, { template = "web-canvas", name = "Ludic Toy", force = false, unreal } = {}) {
  if (!SCAFFOLD_TEMPLATES.includes(template)) {
    throw new Error(`Unknown scaffold template "${template}". Expected one of: ${SCAFFOLD_TEMPLATES.join(", ")}`);
  }
  const absDir = path.resolve(targetDir || ".");
  if (UNREAL_STARTERS[template]) return scaffoldUnreal(absDir, { template, name, unreal });
  let entries = [];

  if (template === "web-canvas") {
    entries = [
      { rel: "ludic/ludic.tuning.json", content: buildTuningPayload(name) },
      {
        rel: "ludic-runtime.js",
        content: fs.readFileSync(path.join(REPO_ROOT, "runtime", "web", "ludic-runtime.js"), "utf8"),
      },
      {
        rel: "ludic-sfx.js",
        content: fs.readFileSync(path.join(REPO_ROOT, "runtime", "web", "ludic-sfx.js"), "utf8"),
      },
      { rel: "rules.mjs", content: buildWebRulesSource() },
      { rel: "sim.mjs", content: buildWebSimSource() },
      { rel: "game.js", content: buildWebGameSource(name) },
      { rel: "index.html", content: buildWebHtml(name) },
      { rel: "ludic/drive.json", content: WEB_DRIVE },
    ];
  } else if (EXTRA_WEB_TEMPLATES.includes(template)) {
    const runtimeJs = fs.readFileSync(path.join(REPO_ROOT, "runtime", "web", "ludic-runtime.js"), "utf8");
    const sfxJs = fs.readFileSync(path.join(REPO_ROOT, "runtime", "web", "ludic-sfx.js"), "utf8");
    entries = buildExtraWebEntries(template, name, runtimeJs, sfxJs);
  } else if (VENDORED_TEMPLATES.includes(template)) {
    const runtimeJs = fs.readFileSync(path.join(REPO_ROOT, "runtime", "web", "ludic-runtime.js"), "utf8");
    const sfxJs = fs.readFileSync(path.join(REPO_ROOT, "runtime", "web", "ludic-sfx.js"), "utf8");
    entries = buildVendoredEntries(template, name, runtimeJs, sfxJs);
  } else if (GENRE_TEMPLATES.includes(template)) {
    const runtimeJs = fs.readFileSync(path.join(REPO_ROOT, "runtime", "web", "ludic-runtime.js"), "utf8");
    const sfxJs = fs.readFileSync(path.join(REPO_ROOT, "runtime", "web", "ludic-sfx.js"), "utf8");
    entries = buildGenreEntries(template, name, runtimeJs, sfxJs);
  } else if (template === "godot") {
    entries = buildGodotFiles(name);
  } else if (template === "unity") {
    entries = buildUnityFiles(name);
  }

  // Filled in by "ludic build-stamp", and by Studio while it is running.
  if (template === "web-canvas") entries.push({ rel: "ludic/ludic.build.json", content: '{ "schema_version": "1.0.0", "commit": null }\n' });

  if (!force) {
    const conflicts = entries
      .map((e) => path.join(absDir, e.rel))
      .filter((p) => fs.existsSync(p));
    if (conflicts.length > 0) {
      throw new Error(
        `Refusing to overwrite existing file(s) without --force: ${conflicts.map((c) => path.relative(absDir, c)).join(", ")}`
      );
    }
  }

  const tuning = entries.find((e) => path.basename(e.rel) === "ludic.tuning.json");
  const earlier = earlierTuning(absDir, tuning.rel);
  if (earlier) tuning.content = earlier.content;

  const written = [];
  for (const e of entries) {
    const dest = path.join(absDir, e.rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    // Vendored libraries are copied byte for byte.
    if (e.from) fs.copyFileSync(e.from, dest);
    else fs.writeFileSync(dest, e.content, "utf8");
    written.push(dest);
  }
  if (earlier) fs.unlinkSync(earlier.file);
  const hadIgnore = fs.existsSync(path.join(absDir, ".gitignore"));
  const ignored = writeIgnore(absDir, template);
  if (ignored.length) written.push(path.join(absDir, ".gitignore"));
  const assetRecords = recordVendoredAssets(absDir, template);

  return {
    template,
    name,
    targetDir: absDir,
    files: written.map((w) => path.relative(absDir, w)),
    ...(hadIgnore && ignored.length ? { added_to_gitignore: ignored } : {}),
    ...(earlier ? { tuning_moved_from: path.relative(absDir, earlier.file) } : {}),
    ...(assetRecords.length ? { asset_records: assetRecords } : {}),
  };
}
