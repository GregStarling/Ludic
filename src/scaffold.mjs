/**
 * Ludic Stage 4 Interactive Toy Scaffolds.
 * Generates self-contained greybox prototypes wired with live tuning, fixed-timestep feel,
 * procedural SFX, behavioral telemetry, and headless simulation support.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TUNING_GENRE_PRESETS } from "./tuning.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

export const SCAFFOLD_TEMPLATES = ["web-canvas", "godot", "unity"];

function buildTuningPayload(name) {
  const base = JSON.parse(JSON.stringify(TUNING_GENRE_PRESETS.action));
  base.game = name;
  return JSON.stringify(base, null, 2) + "\n";
}

function buildWebSimSource() {
  return `/**
 * Headless fixed-timestep simulation for Ludic Toy ("ludic sim sim.mjs").
 * Exposes createGame(seed, config) for Monte Carlo persona testing and CI feel regression.
 */

export function createGame(seed = 42, config = {}) {
  let rngState = (Number(seed) >>> 0) || 1;
  const rand = () => {
    rngState = (rngState + 0x6d2b79f5) >>> 0;
    let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const dt = 0.1;
  const moveSpeed = config.moveSpeed ?? 340;
  const jumpVelocity = config.jumpVelocity ?? 540;
  const gravity = config.gravity ?? 1600;
  const goalX = 640 + Math.floor(rand() * 80);
  const gapStart = 280 + Math.floor(rand() * 40);
  const gapEnd = gapStart + 105;

  let x = 60;
  let y = 0;
  let vx = 0;
  let vy = 0;
  let grounded = true;
  let ticks = 0;
  let done = false;
  let won = false;
  let score = 0;
  let jumps = 0;

  function getLegalActions() {
    if (done) return [];
    if (!grounded) {
      return [
        { id: "move_right", scoreHint: 8 },
        { id: "move_left", scoreHint: 1 },
        { id: "wait", scoreHint: 0 },
      ];
    }
    return [
      { id: "jump_right", scoreHint: 10 },
      { id: "move_right", scoreHint: 6 },
      { id: "move_left", scoreHint: 1 },
      { id: "wait", scoreHint: 0 },
    ];
  }

  function step(action) {
    if (done) return;
    const act = typeof action === "object" && action !== null ? action.id : action;
    ticks += 1;

    if (act === "move_right") {
      vx = moveSpeed;
    } else if (act === "move_left") {
      vx = -moveSpeed * 0.6;
    } else if (act === "jump_right") {
      vx = moveSpeed;
      if (grounded) {
        vy = jumpVelocity;
        grounded = false;
        jumps += 1;
      }
    } else {
      vx = 0;
    }

    const overGap = x > gapStart && x < gapEnd;
    if (!grounded) {
      vy -= gravity * dt;
    }
    x = Math.max(0, x + vx * dt);
    y += vy * dt;

    if (y <= 0) {
      if (overGap) {
        done = true;
        won = false;
        return;
      }
      y = 0;
      vy = 0;
      grounded = true;
    }

    if (x >= goalX) {
      done = true;
      won = true;
      score = Math.max(10, Math.round(500 - ticks * 5 + jumps * 15));
      return;
    }

    if (ticks >= 80) {
      done = true;
      won = false;
    }
  }

  return {
    step,
    getLegalActions,
    getState: () => ({ x: Math.round(x), y: Math.round(y), grounded, ticks, jumps }),
    isDone: () => done,
    getResult: () => ({ won, score, ticks }),
  };
}
`;
}

function buildWebGameSource(name) {
  return `import { createLudicRuntime } from "./ludic-runtime.js";
import { createLudicSfx } from "./ludic-sfx.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const statusEl = document.getElementById("status");

const sfx = createLudicSfx();
const ludic = createLudicRuntime({
  game: ${JSON.stringify(name)},
  bridgeUrl: window.location.port ? window.location.origin : null,
});

ludic.registerCanvas(canvas);
await ludic.loadTuningFromUrl("./ludic/ludic.tuning.json").catch(() => {});

const keys = new Set();
let coyoteTimerMs = 0;
let jumpBufferMs = 0;
let hitstopMs = 0;
let shakeTimerMs = 0;
let retryTimerMs = 0;
let pendingFail = false;

const reducedMotion =
  typeof window !== "undefined" &&
  window.matchMedia &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const player = { x: 60, y: 296, vx: 0, vy: 0, w: 28, h: 36, grounded: true };
const goal = { x: 700, y: 276, w: 32, h: 56 };
const platforms = [
  { x: 0, y: 332, w: 290, h: 120 },
  { x: 405, y: 332, w: 395, h: 120 },
];

ludic.registerStateProvider(() => ({
  x: Math.round(player.x),
  y: Math.round(player.y),
  grounded: player.grounded,
  variant: ludic.getActiveVariant(),
}));

function resetRun(isRetry = false) {
  player.x = 60;
  player.y = 296;
  player.vx = 0;
  player.vy = 0;
  player.grounded = true;
  coyoteTimerMs = 0;
  jumpBufferMs = 0;
  hitstopMs = 0;
  pendingFail = false;
  retryTimerMs = 0;
  if (isRetry) sfx.playClick();
  ludic.track("attempt_start", { variant: ludic.getActiveVariant() });
}

window.addEventListener("keydown", (e) => {
  keys.add(e.code);
  ludic.markInputActivity({ key: e.code });
  if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
    jumpBufferMs = ludic.getParam("jumpBufferMs", 120);
  }
  if (e.code === "KeyR") {
    resetRun(true);
  }
});

window.addEventListener("keyup", (e) => {
  keys.delete(e.code);
});

ludic.mountOverlay(document.body);
resetRun(false);

const FIXED_DT = 1 / 60;
let accumulator = 0;
let lastTime = performance.now();

function stepPhysics(dt) {
  ludic.tickIdleCheck({ x: Math.round(player.x), y: Math.round(player.y) });

  if (pendingFail) {
    retryTimerMs -= dt * 1000;
    if (retryTimerMs <= 0) resetRun(false);
    return;
  }

  if (hitstopMs > 0) {
    hitstopMs -= dt * 1000;
    return;
  }

  const moveSpeed = ludic.getParam("moveSpeed", 340);
  const accel = ludic.getParam("acceleration", 2600);
  const decel = ludic.getParam("deceleration", 3000);
  const jumpVel = ludic.getParam("jumpVelocity", 540);
  const gravity = ludic.getParam("gravity", 1600);

  const dir = (keys.has("ArrowRight") || keys.has("KeyD") ? 1 : 0) - (keys.has("ArrowLeft") || keys.has("KeyA") ? 1 : 0);
  if (dir !== 0) {
    const target = dir * moveSpeed;
    const stepV = accel * dt;
    player.vx = player.vx < target ? Math.min(target, player.vx + stepV) : Math.max(target, player.vx - stepV);
  } else {
    const stepV = decel * dt;
    if (Math.abs(player.vx) <= stepV) player.vx = 0;
    else player.vx -= Math.sign(player.vx) * stepV;
  }

  if (player.grounded) {
    coyoteTimerMs = ludic.getParam("coyoteTimeMs", 120);
  } else {
    coyoteTimerMs = Math.max(0, coyoteTimerMs - dt * 1000);
  }

  if (jumpBufferMs > 0) {
    jumpBufferMs = Math.max(0, jumpBufferMs - dt * 1000);
    if (coyoteTimerMs > 0) {
      player.vy = -jumpVel;
      player.grounded = false;
      coyoteTimerMs = 0;
      jumpBufferMs = 0;
      hitstopMs = Math.min(20, ludic.getParam("hitstopMs", 45) * 0.4);
      sfx.playJump();
    }
  }

  player.vy += gravity * dt;
  player.x = Math.max(0, Math.min(canvas.width - player.w, player.x + player.vx * dt));
  player.y += player.vy * dt;
  player.grounded = false;

  for (const plat of platforms) {
    const withinX = player.x + player.w > plat.x && player.x < plat.x + plat.w;
    if (withinX && player.vy >= 0 && player.y + player.h >= plat.y && player.y + player.h <= plat.y + 24) {
      player.y = plat.y - player.h;
      player.vy = 0;
      player.grounded = true;
    }
  }

  // Pit fail
  if (player.y > canvas.height + 20) {
    pendingFail = true;
    retryTimerMs = ludic.getParam("retryDelayMs", 250);
    shakeTimerMs = 140;
    sfx.playFail();
    ludic.track("attempt_fail", { cause: "pit", x: Math.round(player.x), y: Math.round(player.y) });
    return;
  }

  // Goal win
  if (
    player.x + player.w > goal.x &&
    player.x < goal.x + goal.w &&
    player.y + player.h > goal.y &&
    player.y < goal.y + goal.h
  ) {
    hitstopMs = ludic.getParam("hitstopMs", 45);
    sfx.playWin();
    ludic.track("attempt_win", { variant: ludic.getActiveVariant() });
    resetRun(false);
  }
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
  ctx.fillStyle = pendingFail ? "#ef4444" : "#38bdf8";
  ctx.fillRect(player.x, player.y, player.w, player.h);
  ctx.restore();

  statusEl.textContent = \`Variant: \${ludic.getActiveVariant()} | A/D or Arrows to Move | Space to Jump | R to Instant Retry | 1/2/3 Variants | F9 HUD\`;
}

function frame(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  accumulator += dt;
  while (accumulator >= FIXED_DT) {
    stepPhysics(FIXED_DT);
    accumulator -= FIXED_DT;
  }
  draw();
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
`;
}

function buildWebHtml(name) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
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
      content: `; Engine configuration file.\nconfig_version=5\n\n[application]\nconfig/name="${name}"\nrun/main_scene="res://scenes/ToyArena.tscn"\n\n[autoload]\nLudicBridge="*res://scripts/LudicBridge.gd"\n`,
    },
    { rel: "ludic.tuning.json", content: buildTuningPayload(name) },
    {
      rel: "scripts/LudicBridge.gd",
      content: fs.readFileSync(path.join(REPO_ROOT, "runtime", "godot", "LudicBridge.gd"), "utf8"),
    },
    {
      rel: "scripts/ToyPlayer.gd",
      content: `extends CharacterBody2D
## Stage 4 Interactive Toy controller wired to LudicBridge live tuning.

var coyote_timer: float = 0.0
var jump_buffer_timer: float = 0.0

func _ready() -> void:
\tLudicBridge.track_event("attempt_start", {})

func _physics_process(delta: float) -> void:
\tvar move_speed := LudicBridge.get_param("moveSpeed", 340.0)
\tvar accel := LudicBridge.get_param("acceleration", 2600.0)
\tvar decel := LudicBridge.get_param("deceleration", 3000.0)
\tvar jump_vel := LudicBridge.get_param("jumpVelocity", 540.0)
\tvar gravity := LudicBridge.get_param("gravity", 1600.0)

\tif is_on_floor():
\t\tcoyote_timer = LudicBridge.get_param("coyoteTimeMs", 120.0) / 1000.0
\telse:
\t\tcoyote_timer = max(0.0, coyote_timer - delta)
\t\tvelocity.y += gravity * delta

\tif Input.is_action_just_pressed("ui_accept"):
\t\tjump_buffer_timer = LudicBridge.get_param("jumpBufferMs", 120.0) / 1000.0
\telse:
\t\tjump_buffer_timer = max(0.0, jump_buffer_timer - delta)

\tif jump_buffer_timer > 0.0 and coyote_timer > 0.0:
\t\tvelocity.y = -jump_vel
\t\tcoyote_timer = 0.0
\t\tjump_buffer_timer = 0.0

\tvar dir := Input.get_axis("ui_left", "ui_right")
\tif dir != 0.0:
\t\tvelocity.x = move_toward(velocity.x, dir * move_speed, accel * delta)
\telse:
\t\tvelocity.x = move_toward(velocity.x, 0.0, decel * delta)

\tmove_and_slide()
`,
    },
    {
      rel: "scenes/ToyArena.tscn",
      content: `[gd_scene load_steps=2 format=3]\n\n[ext_resource type="Script" path="res://scripts/ToyPlayer.gd" id="1"]\n\n[node name="ToyArena" type="Node2D"]\n\n[node name="Player" type="CharacterBody2D" parent="."]\nposition = Vector2(120, 220)\nscript = ExtResource("1")\n`,
    },
  ];
}

function buildUnityFiles(name) {
  return [
    { rel: "Assets/StreamingAssets/ludic.tuning.json", content: buildTuningPayload(name) },
    {
      rel: "Assets/Scripts/LudicBridge.cs",
      content: fs.readFileSync(path.join(REPO_ROOT, "runtime", "unity", "LudicBridge.cs"), "utf8"),
    },
    {
      rel: "Assets/Scripts/ToyController.cs",
      content: `using UnityEngine;

namespace Ludic
{
    public class ToyController : MonoBehaviour
    {
        private float _coyoteTimer;
        private float _jumpBufferTimer;
        private float _vy;
        private bool _grounded = true;

        private void Start()
        {
            if (LudicBridge.Instance != null)
                LudicBridge.Instance.TrackEvent("attempt_start");
        }

        private void Update()
        {
            if (Input.GetKeyDown(KeyCode.Space))
            {
                float bufMs = LudicBridge.Instance != null ? LudicBridge.Instance.GetParam("jumpBufferMs", 120f) : 120f;
                _jumpBufferTimer = bufMs / 1000f;
            }
            if (Input.GetKeyDown(KeyCode.R) && LudicBridge.Instance != null)
            {
                LudicBridge.Instance.TrackEvent("attempt_start");
                transform.position = Vector3.zero;
            }
        }

        private void FixedUpdate()
        {
            float dt = Time.fixedDeltaTime;
            float speed = LudicBridge.Instance != null ? LudicBridge.Instance.GetParam("moveSpeed", 340f) / 60f : 5.5f;
            float gravity = LudicBridge.Instance != null ? LudicBridge.Instance.GetParam("gravity", 1600f) / 60f : 26f;
            float jumpVel = LudicBridge.Instance != null ? LudicBridge.Instance.GetParam("jumpVelocity", 540f) / 60f : 9f;
            float coyoteMs = LudicBridge.Instance != null ? LudicBridge.Instance.GetParam("coyoteTimeMs", 120f) : 120f;

            _coyoteTimer = _grounded ? coyoteMs / 1000f : Mathf.Max(0f, _coyoteTimer - dt);
            _jumpBufferTimer = Mathf.Max(0f, _jumpBufferTimer - dt);

            if (_jumpBufferTimer > 0f && _coyoteTimer > 0f)
            {
                _vy = jumpVel;
                _grounded = false;
                _coyoteTimer = 0f;
                _jumpBufferTimer = 0f;
            }

            if (!_grounded) _vy -= gravity * dt;
            float h = Input.GetAxisRaw("Horizontal");
            transform.position += new Vector3(h * speed * dt, _vy * dt, 0f);
            if (transform.position.y <= 0f)
            {
                transform.position = new Vector3(transform.position.x, 0f, 0f);
                _vy = 0f;
                _grounded = true;
            }
        }
    }
}
`,
    },
  ];
}

export function scaffoldToy(targetDir, { template = "web-canvas", name = "Ludic Toy", force = false } = {}) {
  if (!SCAFFOLD_TEMPLATES.includes(template)) {
    throw new Error(`Unknown scaffold template "${template}". Expected one of: ${SCAFFOLD_TEMPLATES.join(", ")}`);
  }
  const absDir = path.resolve(targetDir || ".");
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
      { rel: "sim.mjs", content: buildWebSimSource() },
      { rel: "game.js", content: buildWebGameSource(name) },
      { rel: "index.html", content: buildWebHtml(name) },
    ];
  } else if (template === "godot") {
    entries = buildGodotFiles(name);
  } else if (template === "unity") {
    entries = buildUnityFiles(name);
  }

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

  const written = [];
  for (const e of entries) {
    const dest = path.join(absDir, e.rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, e.content, "utf8");
    written.push(dest);
  }

  return {
    template,
    name,
    targetDir: absDir,
    files: written.map((w) => path.relative(absDir, w)),
  };
}
