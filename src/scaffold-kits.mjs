/**
 * Additional curated Web Starter Chassis (B+ model) for Ludic Playtable.
 * Each kit shares the pure rules.mjs + sim.mjs + ludic-runtime.js + 3-variant ludic.tuning.json contract
 * so AI agents in Codex, Claude Code, or Antigravity can adapt rules.mjs to any hook in one turn.
 */

export const EXTRA_WEB_TEMPLATES = ["web-top-down", "web-physics-toy", "web-tactical-grid"];

export const EXTRA_TUNING_PRESETS = {
  "top-down": {
    schema_version: "1.0.0",
    game: "Top-Down Action Toy",
    active_variant: "A",
    params: {
      moveSpeed: { label: "Move Speed", group: "Movement", min: 100, max: 520, step: 10, default: 260, unit: "px/s" },
      acceleration: { label: "Acceleration", group: "Movement", min: 400, max: 4000, step: 100, default: 2400, unit: "px/s^2" },
      deceleration: { label: "Deceleration", group: "Movement", min: 300, max: 4000, step: 100, default: 2200, unit: "px/s^2" },
      dashSpeed: { label: "Dash Speed", group: "Dash", min: 300, max: 1100, step: 25, default: 680, unit: "px/s" },
      dashDurationMs: { label: "Dash Duration", group: "Dash", min: 60, max: 280, step: 10, default: 120, unit: "ms" },
      dashCooldownMs: { label: "Dash Cooldown", group: "Dash", min: 120, max: 1200, step: 20, default: 420, unit: "ms" },
      hitstopMs: { label: "Impact Hitstop", group: "Impact", min: 0, max: 120, step: 5, default: 25, unit: "ms" },
      screenShakeScale: { label: "Screen Shake", group: "Impact", min: 0, max: 2, step: 0.1, default: 0.6, unit: "x" },
      retryDelayMs: { label: "Retry Delay", group: "Loop", min: 0, max: 1500, step: 50, default: 250, unit: "ms" },
    },
    variants: {
      A: { moveSpeed: 280, acceleration: 2800, deceleration: 2800, dashSpeed: 740, dashDurationMs: 110, dashCooldownMs: 360, hitstopMs: 25 },
      B: { moveSpeed: 230, acceleration: 1500, deceleration: 1600, dashSpeed: 620, dashDurationMs: 180, dashCooldownMs: 520, hitstopMs: 65, screenShakeScale: 1.0 },
      C: { moveSpeed: 310, acceleration: 1100, deceleration: 700, dashSpeed: 840, dashDurationMs: 100, dashCooldownMs: 240, hitstopMs: 10 },
    },
  },
  "physics-toy": {
    schema_version: "1.0.0",
    game: "Physics Ripple Toy",
    active_variant: "A",
    params: {
      impulseStrength: { label: "Wave Push", group: "Feel", min: 80, max: 700, step: 10, default: 320, unit: "px/s" },
      waveRadius: { label: "Wave Reach", group: "Feel", min: 60, max: 280, step: 10, default: 160, unit: "px" },
      waterDrag: { label: "Water Drag", group: "Physics", min: 0.4, max: 5.0, step: 0.1, default: 1.8, unit: "1/s" },
      bounceRestitution: { label: "Wall Bounce", group: "Physics", min: 0.1, max: 1.0, step: 0.05, default: 0.65, unit: "x" },
      pulseCooldownMs: { label: "Pulse Cooldown", group: "Timing", min: 60, max: 600, step: 20, default: 180, unit: "ms" },
      retryDelayMs: { label: "Reset Delay", group: "Loop", min: 0, max: 1500, step: 50, default: 200, unit: "ms" },
    },
    variants: {
      A: { impulseStrength: 300, waveRadius: 170, waterDrag: 2.0, bounceRestitution: 0.6, pulseCooldownMs: 180 },
      B: { impulseStrength: 460, waveRadius: 120, waterDrag: 2.8, bounceRestitution: 0.5, pulseCooldownMs: 120 },
      C: { impulseStrength: 340, waveRadius: 210, waterDrag: 0.9, bounceRestitution: 0.9, pulseCooldownMs: 220 },
    },
  },
  "tactical-grid": {
    schema_version: "1.0.0",
    game: "Tactical Grid Toy",
    active_variant: "A",
    params: {
      stepDurationMs: { label: "Step Transition", group: "Feel", min: 40, max: 320, step: 10, default: 110, unit: "ms" },
      telegraphTurns: { label: "Enemy Telegraph", group: "Clarity", min: 1, max: 3, step: 1, default: 1, unit: "turns" },
      knockbackTiles: { label: "Strike Push", group: "Mechanics", min: 1, max: 3, step: 1, default: 1, unit: "tiles" },
      inputBufferMs: { label: "Input Buffer", group: "Responsiveness", min: 0, max: 250, step: 10, default: 110, unit: "ms" },
      retryDelayMs: { label: "Reset Delay", group: "Loop", min: 0, max: 1200, step: 50, default: 200, unit: "ms" },
    },
    variants: {
      A: { stepDurationMs: 95, telegraphTurns: 1, knockbackTiles: 1, inputBufferMs: 120 },
      B: { stepDurationMs: 190, telegraphTurns: 2, knockbackTiles: 2, inputBufferMs: 90 },
      C: { stepDurationMs: 55, telegraphTurns: 1, knockbackTiles: 2, inputBufferMs: 160 },
    },
  },
};

function buildTuningJson(name, presetKey) {
  const base = JSON.parse(JSON.stringify(EXTRA_TUNING_PRESETS[presetKey]));
  base.game = name;
  return JSON.stringify(base, null, 2) + "\n";
}

function buildHtml(name, hint) {
  const safe = String(name).replace(/[<>&"]/g, "");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${safe} — Ludic Playable Toy</title>
  <style>
    html, body { margin: 0; background: #141311; color: #f6f3ec; font: 14px/1.4 system-ui, sans-serif; display: grid; place-items: center; min-height: 100vh; }
    canvas { border: 1px solid #2e2b26; border-radius: 10px; box-shadow: 0 20px 50px rgba(0,0,0,0.45); max-width: 100%; height: auto; }
    #status { margin-top: 8px; text-align: center; color: #b7afa3; font-size: 13px; }
  </style>
</head>
<body>
  <main>
    <canvas id="game" width="800" height="420"></canvas>
    <div id="status">${hint}</div>
  </main>
  <script type="module" src="./game.js"></script>
</body>
</html>
`;
}

// ---------- 1. TOP-DOWN ACTION CHASSIS ----------

function topDownRules() {
  return `/**
 * Pure headless rules for the Top-Down Action Toy.
 * Edit this file to adapt the movement, dash, and arena verb to your own game hook.
 */
export const FIXED_DT = 1 / 60;
export const LEVEL = {
  width: 800,
  height: 420,
  start: { x: 90, y: 210 },
  goal: { x: 710, y: 210, r: 24 },
  hazards: [
    { x: 355, y: 80, w: 32, h: 120 },
    { x: 355, y: 230, w: 32, h: 120 },
    { x: 520, y: 145, w: 32, h: 130 },
  ],
};

export function createWorld(getParam) {
  const player = { x: 0, y: 0, vx: 0, vy: 0, r: 14, dashing: false };
  let dashMs = 0;
  let cooldownMs = 0;
  let hitstopMs = 0;
  let retryMs = 0;
  let failed = false;
  let lastDir = { x: 1, y: 0 };

  function reset() {
    Object.assign(player, LEVEL.start, { vx: 0, vy: 0, dashing: false });
    dashMs = 0;
    cooldownMs = 0;
    hitstopMs = 0;
    retryMs = 0;
    failed = false;
    lastDir = { x: 1, y: 0 };
  }

  function step({ dx = 0, dy = 0, dash = false } = {}) {
    const dt = FIXED_DT;
    const events = [];
    if (failed) {
      retryMs -= dt * 1000;
      if (retryMs <= 0) events.push("retry");
      return events;
    }
    if (hitstopMs > 0) {
      hitstopMs -= dt * 1000;
      return events;
    }
    cooldownMs = Math.max(0, cooldownMs - dt * 1000);
    const mag = Math.hypot(dx, dy);
    const nx = mag > 0 ? dx / mag : 0;
    const ny = mag > 0 ? dy / mag : 0;
    if (mag > 0) lastDir = { x: nx, y: ny };

    if (dash && cooldownMs <= 0 && dashMs <= 0) {
      dashMs = getParam("dashDurationMs", 120);
      cooldownMs = getParam("dashCooldownMs", 420);
      hitstopMs = getParam("hitstopMs", 25);
      const speed = getParam("dashSpeed", 680);
      player.vx = lastDir.x * speed;
      player.vy = lastDir.y * speed;
      player.dashing = true;
      events.push("dash");
    } else if (dashMs > 0) {
      dashMs = Math.max(0, dashMs - dt * 1000);
      player.dashing = dashMs > 0;
    } else {
      player.dashing = false;
      const maxSpeed = getParam("moveSpeed", 260);
      const accel = (mag > 0 ? getParam("acceleration", 2400) : getParam("deceleration", 2200)) * dt;
      const tx = nx * maxSpeed;
      const ty = ny * maxSpeed;
      const dvx = tx - player.vx;
      const dvy = ty - player.vy;
      const dist = Math.hypot(dvx, dvy);
      if (dist <= accel) {
        player.vx = tx;
        player.vy = ty;
      } else {
        player.vx += (dvx / dist) * accel;
        player.vy += (dvy / dist) * accel;
      }
    }

    player.x = Math.max(player.r, Math.min(LEVEL.width - player.r, player.x + player.vx * dt));
    player.y = Math.max(player.r, Math.min(LEVEL.height - player.r, player.y + player.vy * dt));

    if (!player.dashing) {
      for (const h of LEVEL.hazards) {
        const cx = Math.max(h.x, Math.min(player.x, h.x + h.w));
        const cy = Math.max(h.y, Math.min(player.y, h.y + h.h));
        if (Math.hypot(player.x - cx, player.y - cy) < player.r) {
          failed = true;
          retryMs = getParam("retryDelayMs", 250);
          events.push("fail");
          return events;
        }
      }
    }
    if (Math.hypot(player.x - LEVEL.goal.x, player.y - LEVEL.goal.y) < player.r + LEVEL.goal.r) {
      events.push("win");
    }
    return events;
  }

  reset();
  return { player, reset, step, canDash: () => !failed && cooldownMs <= 0 && dashMs <= 0, hasFailed: () => failed };
}
`;
}

function topDownSim() {
  return `import { FIXED_DT, LEVEL, createWorld } from "./rules.mjs";
const ACTIONS = {
  right: { dx: 1, dy: 0 },
  up_right: { dx: 1, dy: -0.7 },
  down_right: { dx: 1, dy: 0.7 },
  dash_right: { dx: 1, dy: 0, dash: true },
  wait: {},
};
export function createGame(seed = 42, config = {}) {
  let s = (Number(seed) >>> 0) || 1;
  const rand = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const world = createWorld((k, f) => config[k] ?? f);
  let seconds = 0; let done = false; let won = false;
  return {
    getLegalActions() {
      const nearHazard = LEVEL.hazards.some((h) => Math.abs(world.player.x - h.x) < 60);
      return [
        { id: "right", scoreHint: nearHazard ? 4 : 8 },
        { id: "up_right", scoreHint: 6 },
        { id: "down_right", scoreHint: 6 },
        { id: "dash_right", scoreHint: nearHazard && world.canDash() ? 10 : 5 },
        { id: "wait", scoreHint: 0 },
      ];
    },
    step(action) {
      const a = ACTIONS[action?.id ?? action] ?? {};
      const hold = 5 + Math.floor(rand() * 4);
      for (let i = 0; i < hold && !done; i += 1) {
        const ev = world.step({ dx: a.dx || 0, dy: a.dy || 0, dash: Boolean(a.dash && i === 0) });
        seconds += FIXED_DT;
        won = ev.includes("win");
        done = won || ev.includes("fail") || seconds >= 15;
      }
    },
    getState: () => ({ x: Math.round(world.player.x), y: Math.round(world.player.y), dashing: world.player.dashing }),
    isDone: () => done,
    getResult: () => ({ won, score: won ? Math.max(10, Math.round(500 - seconds * 40)) : 0 }),
  };
}
`;
}

function topDownGame(name) {
  return `import { createLudicRuntime } from "./ludic-runtime.js";
import { createLudicSfx } from "./ludic-sfx.js";
import { LEVEL, createWorld } from "./rules.mjs";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const statusEl = document.getElementById("status");
const sfx = createLudicSfx();
const ludic = createLudicRuntime({ game: ${JSON.stringify(name)}, bridgeUrl: window.location.port ? window.location.origin : null, buildUrl: "./ludic/ludic.build.json" });
ludic.registerCanvas(canvas);
await ludic.loadTuningFromUrl("./ludic/ludic.tuning.json").catch(() => {});

const keys = new Set();
let dashTapped = false; let restartTapped = false; let dashHeld = false; let hasWon = false; let shakeMs = 0;
const reducedMotion = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const world = createWorld((k, f) => ludic.getParam(k, f));

function resetRun(reason) {
  world.reset(); dashTapped = false; dashHeld = true; hasWon = false;
  if (reason === "player") sfx.playClick();
  ludic.track("attempt_start", reason ? { reason } : {});
}

const KEYS = { left: ["ArrowLeft", "KeyA"], right: ["ArrowRight", "KeyD"], up: ["ArrowUp", "KeyW"], down: ["ArrowDown", "KeyS"], dash: ["Space", "ShiftLeft"], restart: ["KeyR"] };
window.addEventListener("keydown", (e) => {
  if (!Object.values(KEYS).flat().includes(e.code) || e.repeat) return;
  keys.add(e.code);
  if (KEYS.restart.includes(e.code)) restartTapped = true;
  else ludic.markInputActivity({ key: e.code });
  if (KEYS.dash.includes(e.code)) dashTapped = true;
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
ludic.mountOverlay(document.body);
const held = (arr) => (arr.some((c) => keys.has(c)) ? 1 : 0);

function readInputs() {
  const inp = { move_x: held(KEYS.right) - held(KEYS.left), move_y: held(KEYS.down) - held(KEYS.up), dash: held(KEYS.dash) || Number(dashTapped), restart: Number(restartTapped) };
  dashTapped = false; restartTapped = false;
  return inp;
}

function step({ move_x = 0, move_y = 0, dash = 0, restart = 0 }) {
  if (restart) return resetRun("player");
  const newDash = dash > 0 && !dashHeld;
  dashHeld = dash > 0;
  if (hasWon) { if (newDash) resetRun("player"); return; }
  ludic.tickIdleCheck({ x: Math.round(world.player.x), y: Math.round(world.player.y) });
  const ev = world.step({ dx: move_x, dy: move_y, dash: newDash });
  if (ev.includes("dash")) sfx.playJump();
  if (ev.includes("fail")) { shakeMs = 140; sfx.playFail(); ludic.track("attempt_fail", { cause: "hazard", x: Math.round(world.player.x), y: Math.round(world.player.y) }); }
  if (ev.includes("win")) { hasWon = true; sfx.playWin(); ludic.track("attempt_win"); }
  if (ev.includes("retry")) resetRun("auto");
}

function draw() {
  const shake = reducedMotion ? 0 : ludic.getParam("screenShakeScale", 0.6);
  let ox = 0, oy = 0;
  if (shakeMs > 0 && shake > 0) { shakeMs = Math.max(0, shakeMs - 16); ox = (Math.random() - 0.5) * 8 * shake; oy = (Math.random() - 0.5) * 8 * shake; }
  ctx.save(); ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#181613"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(ox, oy);
  ctx.fillStyle = "#c65d47";
  for (const h of LEVEL.hazards) ctx.fillRect(h.x, h.y, h.w, h.h);
  ctx.fillStyle = "#3d9970"; ctx.beginPath(); ctx.arc(LEVEL.goal.x, LEVEL.goal.y, LEVEL.goal.r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = world.hasFailed() ? "#ef4444" : world.player.dashing ? "#f59e0b" : "#f6f3ec";
  ctx.beginPath(); ctx.arc(world.player.x, world.player.y, world.player.r, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  statusEl.textContent = hasWon ? "Beacon reached! Space/R to play again." : \`Variant: \${ludic.getActiveVariant()} · WASD/Arrows Move · Space Dash through hazards · R Reset\`;
}

const state = () => ({ x: Math.round(world.player.x), y: Math.round(world.player.y), dashing: world.player.dashing, failed: world.hasFailed(), won: hasWon });
const actions = { move_x: [-1, 0, 1], move_y: [-1, 0, 1], dash: [0, 1] };
ludic.runGame({ step, draw, state, readInputs, actions, reset: () => resetRun() });
`;
}

// ---------- 2. PHYSICS RIPPLE TOY CHASSIS ----------

function physicsToyRules() {
  return `/**
 * Pure headless rules for the Physics Ripple / Impulse Sandbox Toy.
 * Click/tap/pulse behind the floating orb to steer waves around the barrier into the goal ring.
 */
export const FIXED_DT = 1 / 60;
export const LEVEL = {
  width: 800,
  height: 420,
  start: { x: 140, y: 210 },
  goal: { x: 675, y: 210, r: 30 },
  barrier: { x: 400, y: 120, w: 28, h: 180 },
};

export function createWorld(getParam) {
  const orb = { x: 0, y: 0, vx: 0, vy: 0, r: 16 };
  const ripples = [];
  let cooldownMs = 0;

  function reset() {
    Object.assign(orb, LEVEL.start, { vx: 0, vy: 0 });
    ripples.length = 0;
    cooldownMs = 0;
  }

  function step({ pulseX = null, pulseY = null, nudgeX = 0, nudgeY = 0 } = {}) {
    const dt = FIXED_DT;
    const events = [];
    cooldownMs = Math.max(0, cooldownMs - dt * 1000);
    const strength = getParam("impulseStrength", 320);
    const radius = getParam("waveRadius", 160);

    if (pulseX !== null && pulseY !== null && cooldownMs <= 0) {
      cooldownMs = getParam("pulseCooldownMs", 180);
      ripples.push({ x: pulseX, y: pulseY, r: 8, maxR: radius });
      const dx = orb.x - pulseX;
      const dy = orb.y - pulseY;
      const d = Math.hypot(dx, dy);
      if (d > 1 && d < radius) {
        const factor = (1 - d / radius) * strength;
        orb.vx += (dx / d) * factor;
        orb.vy += (dy / d) * factor;
        events.push("pulse");
      }
    } else if ((nudgeX !== 0 || nudgeY !== 0) && cooldownMs <= 0) {
      cooldownMs = getParam("pulseCooldownMs", 180);
      const m = Math.hypot(nudgeX, nudgeY);
      const px = orb.x - (nudgeX / m) * 42;
      const py = orb.y - (nudgeY / m) * 42;
      ripples.push({ x: px, y: py, r: 8, maxR: radius });
      orb.vx += (nudgeX / m) * strength * 0.7;
      orb.vy += (nudgeY / m) * strength * 0.7;
      events.push("pulse");
    }

    const drag = Math.exp(-getParam("waterDrag", 1.8) * dt);
    orb.vx *= drag;
    orb.vy *= drag;
    orb.x += orb.vx * dt;
    orb.y += orb.vy * dt;

    const bounce = getParam("bounceRestitution", 0.65);
    if (orb.x < orb.r) { orb.x = orb.r; orb.vx = Math.abs(orb.vx) * bounce; }
    if (orb.x > LEVEL.width - orb.r) { orb.x = LEVEL.width - orb.r; orb.vx = -Math.abs(orb.vx) * bounce; }
    if (orb.y < orb.r) { orb.y = orb.r; orb.vy = Math.abs(orb.vy) * bounce; }
    if (orb.y > LEVEL.height - orb.r) { orb.y = LEVEL.height - orb.r; orb.vy = -Math.abs(orb.vy) * bounce; }

    const b = LEVEL.barrier;
    const cx = Math.max(b.x, Math.min(orb.x, b.x + b.w));
    const cy = Math.max(b.y, Math.min(orb.y, b.y + b.h));
    const bx = orb.x - cx;
    const by = orb.y - cy;
    const bd = Math.hypot(bx, by);
    if (bd < orb.r && bd > 0) {
      const nx = bx / bd; const ny = by / bd;
      orb.x = cx + nx * orb.r;
      orb.y = cy + ny * orb.r;
      const dot = orb.vx * nx + orb.vy * ny;
      if (dot < 0) {
        orb.vx -= (1 + bounce) * dot * nx;
        orb.vy -= (1 + bounce) * dot * ny;
      }
    }

    for (let i = ripples.length - 1; i >= 0; i -= 1) {
      ripples[i].r += 240 * dt;
      if (ripples[i].r >= ripples[i].maxR) ripples.splice(i, 1);
    }

    if (Math.hypot(orb.x - LEVEL.goal.x, orb.y - LEVEL.goal.y) < LEVEL.goal.r) {
      events.push("win");
    }
    return events;
  }

  reset();
  return { orb, ripples, reset, step, hasFailed: () => false };
}
`;
}

function physicsToySim() {
  return `import { FIXED_DT, LEVEL, createWorld } from "./rules.mjs";
const ACTIONS = {
  push_right: { nudgeX: 1, nudgeY: 0 },
  push_up_right: { nudgeX: 0.8, nudgeY: -0.6 },
  push_down_right: { nudgeX: 0.8, nudgeY: 0.6 },
  wait: {},
};
export function createGame(seed = 42, config = {}) {
  let s = (Number(seed) >>> 0) || 1;
  const rand = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const world = createWorld((k, f) => config[k] ?? f);
  let seconds = 0; let done = false; let won = false;
  return {
    getLegalActions() {
      const blocked = world.orb.x < LEVEL.barrier.x + 20 && world.orb.y > LEVEL.barrier.y - 25 && world.orb.y < LEVEL.barrier.y + LEVEL.barrier.h + 25;
      return [
        { id: "push_up_right", scoreHint: blocked ? 10 : 6 },
        { id: "push_right", scoreHint: blocked ? 2 : 9 },
        { id: "push_down_right", scoreHint: blocked ? 8 : 5 },
        { id: "wait", scoreHint: 0 },
      ];
    },
    step(action) {
      const a = ACTIONS[action?.id ?? action] ?? {};
      const hold = 8 + Math.floor(rand() * 5);
      for (let i = 0; i < hold && !done; i += 1) {
        const ev = world.step(i === 0 ? a : {});
        seconds += FIXED_DT;
        won = ev.includes("win");
        done = won || seconds >= 18;
      }
    },
    getState: () => ({ x: Math.round(world.orb.x), y: Math.round(world.orb.y) }),
    isDone: () => done,
    getResult: () => ({ won, score: won ? Math.max(10, Math.round(500 - seconds * 25)) : 0 }),
  };
}
`;
}

function physicsToyGame(name) {
  return `import { createLudicRuntime } from "./ludic-runtime.js";
import { createLudicSfx } from "./ludic-sfx.js";
import { LEVEL, createWorld } from "./rules.mjs";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const statusEl = document.getElementById("status");
const sfx = createLudicSfx();
const ludic = createLudicRuntime({ game: ${JSON.stringify(name)}, bridgeUrl: window.location.port ? window.location.origin : null, buildUrl: "./ludic/ludic.build.json" });
ludic.registerCanvas(canvas);
await ludic.loadTuningFromUrl("./ludic/ludic.tuning.json").catch(() => {});

const keys = new Set();
let pendingPulse = null; let restartTapped = false; let hasWon = false;
const world = createWorld((k, f) => ludic.getParam(k, f));

function resetRun(reason) {
  world.reset(); pendingPulse = null; hasWon = false;
  if (reason === "player") sfx.playClick();
  ludic.track("attempt_start", reason ? { reason } : {});
}

canvas.addEventListener("pointerdown", (e) => {
  const rect = canvas.getBoundingClientRect();
  pendingPulse = { x: ((e.clientX - rect.left) / rect.width) * canvas.width, y: ((e.clientY - rect.top) / rect.height) * canvas.height };
  ludic.markInputActivity({ pointer: true });
  if (hasWon) resetRun("player");
});
window.addEventListener("keydown", (e) => {
  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "KeyW", "KeyA", "KeyS", "KeyD", "KeyR"].includes(e.code)) {
    keys.add(e.code);
    if (e.code === "KeyR") restartTapped = true;
    else ludic.markInputActivity({ key: e.code });
  }
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
ludic.mountOverlay(document.body);
const held = (a) => (a.some((c) => keys.has(c)) ? 1 : 0);

function readInputs() {
  const inp = { nudge_x: held(["ArrowRight", "KeyD"]) - held(["ArrowLeft", "KeyA"]), nudge_y: held(["ArrowDown", "KeyS"]) - held(["ArrowUp", "KeyW"]), pulse_x: pendingPulse ? pendingPulse.x : -1, pulse_y: pendingPulse ? pendingPulse.y : -1, restart: Number(restartTapped) };
  pendingPulse = null; restartTapped = false;
  return inp;
}

function step({ nudge_x = 0, nudge_y = 0, pulse_x = -1, pulse_y = -1, restart = 0 }) {
  if (restart) return resetRun("player");
  if (hasWon) return;
  ludic.tickIdleCheck({ x: Math.round(world.orb.x), y: Math.round(world.orb.y) });
  const ev = world.step({ pulseX: pulse_x >= 0 ? pulse_x : null, pulseY: pulse_y >= 0 ? pulse_y : null, nudgeX: nudge_x, nudgeY: nudge_y });
  if (ev.includes("pulse")) sfx.playJump();
  if (ev.includes("win")) { hasWon = true; sfx.playWin(); ludic.track("attempt_win"); }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#10232b"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (const r of world.ripples) {
    ctx.strokeStyle = \`rgba(167, 226, 232, \${Math.max(0, 1 - r.r / r.maxR)})\`;
    ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.fillStyle = "#8a7254"; ctx.fillRect(LEVEL.barrier.x, LEVEL.barrier.y, LEVEL.barrier.w, LEVEL.barrier.h);
  ctx.strokeStyle = "#4ade80"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(LEVEL.goal.x, LEVEL.goal.y, LEVEL.goal.r, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = "#f29e6d"; ctx.beginPath(); ctx.arc(world.orb.x, world.orb.y, world.orb.r, 0, Math.PI * 2); ctx.fill();
  statusEl.textContent = hasWon ? "Orb reached the ring! Click or press R to reset." : \`Variant: \${ludic.getActiveVariant()} · Click/tap pond to send ripples (or WASD) · R Reset\`;
}

const state = () => ({ x: Math.round(world.orb.x), y: Math.round(world.orb.y), won: hasWon });
const actions = { nudge_x: [-1, 0, 1], nudge_y: [-1, 0, 1] };
ludic.runGame({ step, draw, state, readInputs, actions, reset: () => resetRun() });
`;
}

// ---------- 3. TACTICAL GRID CHASSIS ----------

function tacticalGridRules() {
  return `/**
 * Pure headless rules for the Turn-Based Tactical Grid Toy.
 * Move on a 6x5 grid, read the sentinel's telegraphed strike lane, and reach the exit tile.
 */
export const FIXED_DT = 1 / 60;
export const LEVEL = { cols: 6, rows: 5, start: { x: 0, y: 2 }, goal: { x: 5, y: 2 } };

export function createWorld(getParam) {
  const player = { x: 0, y: 2 };
  const sentinel = { x: 3, y: 2, row: 2, charge: 0 };
  let stepCooldownMs = 0;
  let retryMs = 0;
  let failed = false;
  let turns = 0;

  function reset() {
    Object.assign(player, LEVEL.start);
    Object.assign(sentinel, { x: 3, y: 2, row: 2, charge: 0 });
    stepCooldownMs = 0;
    retryMs = 0;
    failed = false;
    turns = 0;
  }

  function step({ dx = 0, dy = 0 } = {}) {
    const dt = FIXED_DT;
    const events = [];
    if (failed) {
      retryMs -= dt * 1000;
      if (retryMs <= 0) events.push("retry");
      return events;
    }
    if (stepCooldownMs > 0) {
      stepCooldownMs = Math.max(0, stepCooldownMs - dt * 1000);
      return events;
    }
    if (dx === 0 && dy === 0) return events;
    stepCooldownMs = getParam("stepDurationMs", 110);
    turns += 1;
    player.x = Math.max(0, Math.min(LEVEL.cols - 1, player.x + Math.sign(dx)));
    player.y = Math.max(0, Math.min(LEVEL.rows - 1, player.y + Math.sign(dy)));
    events.push("move");

    if (player.x === LEVEL.goal.x && player.y === LEVEL.goal.y) {
      events.push("win");
      return events;
    }

    const telegraphTurns = Math.max(1, Math.round(getParam("telegraphTurns", 1)));
    sentinel.charge += 1;
    if (sentinel.charge > telegraphTurns) {
      sentinel.charge = 0;
      if (player.y === sentinel.row && player.x === sentinel.x) {
        failed = true;
        retryMs = getParam("retryDelayMs", 200);
        events.push("fail");
        return events;
      }
      sentinel.row = player.y;
    }
    return events;
  }

  reset();
  return { player, sentinel, reset, step, getTurns: () => turns, hasFailed: () => failed };
}
`;
}

function tacticalGridSim() {
  return `import { FIXED_DT, LEVEL, createWorld } from "./rules.mjs";
const ACTIONS = { right: { dx: 1, dy: 0 }, up: { dx: 0, dy: -1 }, down: { dx: 0, dy: 1 }, left: { dx: -1, dy: 0 } };
export function createGame(seed = 42, config = {}) {
  const world = createWorld((k, f) => config[k] ?? f);
  let steps = 0; let done = false; let won = false;
  return {
    getLegalActions() {
      const danger = world.player.x + 1 === world.sentinel.x && world.player.y === world.sentinel.row;
      return [
        { id: "right", scoreHint: danger ? 2 : 10 },
        { id: "up", scoreHint: danger ? 9 : 4 },
        { id: "down", scoreHint: danger ? 9 : 4 },
        { id: "left", scoreHint: 1 },
      ];
    },
    step(action) {
      const a = ACTIONS[action?.id ?? action] ?? ACTIONS.right;
      for (let i = 0; i < 16 && !done; i += 1) {
        const ev = world.step(i === 0 ? a : {});
        steps += 1;
        won = ev.includes("win");
        done = won || ev.includes("fail") || steps >= 600;
      }
    },
    getState: () => ({ x: world.player.x, y: world.player.y, turns: world.getTurns() }),
    isDone: () => done,
    getResult: () => ({ won, score: won ? Math.max(10, 200 - world.getTurns() * 15) : 0 }),
  };
}
`;
}

function tacticalGridGame(name) {
  return `import { createLudicRuntime } from "./ludic-runtime.js";
import { createLudicSfx } from "./ludic-sfx.js";
import { LEVEL, createWorld } from "./rules.mjs";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const statusEl = document.getElementById("status");
const sfx = createLudicSfx();
const ludic = createLudicRuntime({ game: ${JSON.stringify(name)}, bridgeUrl: window.location.port ? window.location.origin : null, buildUrl: "./ludic/ludic.build.json" });
ludic.registerCanvas(canvas);
await ludic.loadTuningFromUrl("./ludic/ludic.tuning.json").catch(() => {});

let queued = null; let restartTapped = false; let hasWon = false;
const world = createWorld((k, f) => ludic.getParam(k, f));

function resetRun(reason) {
  world.reset(); queued = null; hasWon = false;
  if (reason === "player") sfx.playClick();
  ludic.track("attempt_start", reason ? { reason } : {});
}

const DIR = { ArrowRight: [1, 0], KeyD: [1, 0], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] };
window.addEventListener("keydown", (e) => {
  if (e.code === "KeyR") { restartTapped = true; return; }
  if (DIR[e.code]) { queued = DIR[e.code]; ludic.markInputActivity({ key: e.code }); }
});
ludic.mountOverlay(document.body);

function readInputs() {
  const inp = { dx: queued ? queued[0] : 0, dy: queued ? queued[1] : 0, restart: Number(restartTapped) };
  queued = null; restartTapped = false;
  return inp;
}

function step({ dx = 0, dy = 0, restart = 0 }) {
  if (restart) return resetRun("player");
  if (hasWon) { if (dx || dy) resetRun("player"); return; }
  ludic.tickIdleCheck({ x: world.player.x, y: world.player.y });
  const ev = world.step({ dx, dy });
  if (ev.includes("move")) sfx.playClick();
  if (ev.includes("fail")) { sfx.playFail(); ludic.track("attempt_fail", { cause: "sentinel", x: world.player.x, y: world.player.y }); }
  if (ev.includes("win")) { hasWon = true; sfx.playWin(); ludic.track("attempt_win"); }
  if (ev.includes("retry")) resetRun("auto");
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#1b1917"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  const cell = 64, ox = 208, oy = 50;
  for (let r = 0; r < LEVEL.rows; r += 1) {
    for (let c = 0; c < LEVEL.cols; c += 1) {
      const x = ox + c * cell, y = oy + r * cell;
      ctx.fillStyle = c === world.sentinel.x && r === world.sentinel.row ? "rgba(217,79,48,0.35)" : "#282521";
      ctx.fillRect(x + 3, y + 3, cell - 6, cell - 6);
      if (c === LEVEL.goal.x && r === LEVEL.goal.y) { ctx.fillStyle = "#2e7d5b"; ctx.fillRect(x + 12, y + 12, cell - 24, cell - 24); }
      if (c === world.player.x && r === world.player.y) { ctx.fillStyle = world.hasFailed() ? "#ef4444" : "#f6f3ec"; ctx.beginPath(); ctx.arc(x + cell / 2, y + cell / 2, 18, 0, Math.PI * 2); ctx.fill(); }
    }
  }
  statusEl.textContent = hasWon ? "Reached goal! Press any direction or R to replay." : \`Variant: \${ludic.getActiveVariant()} · Arrow/WASD step · Watch red telegraph tile · R Reset\`;
}

const state = () => ({ x: world.player.x, y: world.player.y, turns: world.getTurns(), failed: world.hasFailed(), won: hasWon });
const actions = { dx: [-1, 0, 1], dy: [-1, 0, 1] };
ludic.runGame({ step, draw, state, readInputs, actions, reset: () => resetRun() });
`;
}

const DRIVES = {
  "web-top-down": JSON.stringify({ schema_version: "1.0.0", seed: 7, steps: [{ frames: 45, inputs: { move_x: 1 } }, { frames: 15, inputs: { move_x: 1, dash: 1 } }, { frames: 60, inputs: { move_x: 1 } }] }, null, 2) + "\n",
  "web-physics-toy": JSON.stringify({ schema_version: "1.0.0", seed: 7, steps: [{ frames: 20, inputs: { nudge_x: 1, nudge_y: -1 } }, { frames: 40, inputs: { nudge_x: 1 } }, { frames: 40, inputs: { nudge_x: 1, nudge_y: 1 } }] }, null, 2) + "\n",
  "web-tactical-grid": JSON.stringify({ schema_version: "1.0.0", seed: 7, steps: [{ frames: 12, inputs: { dx: 1 } }, { frames: 12, inputs: { dy: -1 } }, { frames: 12, inputs: { dx: 1 } }] }, null, 2) + "\n",
};

export function buildExtraWebEntries(template, name, runtimeJs, sfxJs) {
  const specs = {
    "web-top-down": { preset: "top-down", rules: topDownRules(), sim: topDownSim(), game: topDownGame(name), hint: "WASD/Arrows Move · Space Dash · R Reset" },
    "web-physics-toy": { preset: "physics-toy", rules: physicsToyRules(), sim: physicsToySim(), game: physicsToyGame(name), hint: "Click/tap pond to ripple · WASD Nudge · R Reset" },
    "web-tactical-grid": { preset: "tactical-grid", rules: tacticalGridRules(), sim: tacticalGridSim(), game: tacticalGridGame(name), hint: "Arrows/WASD step · Avoid telegraphed red tile · R Reset" },
  };
  const spec = specs[template];
  if (!spec) return null;
  return [
    { rel: "ludic/ludic.tuning.json", content: buildTuningJson(name, spec.preset) },
    { rel: "ludic-runtime.js", content: runtimeJs },
    { rel: "ludic-sfx.js", content: sfxJs },
    { rel: "rules.mjs", content: spec.rules },
    { rel: "sim.mjs", content: spec.sim },
    { rel: "game.js", content: spec.game },
    { rel: "index.html", content: buildHtml(name, spec.hint) },
    { rel: "ludic/drive.json", content: DRIVES[template] },
    { rel: "ludic/ludic.build.json", content: '{ "schema_version": "1.0.0", "commit": null }\n' },
  ];
}
