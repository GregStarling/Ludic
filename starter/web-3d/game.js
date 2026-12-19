import * as THREE from "three";
import { createLudicRuntime } from "./ludic-runtime.js";
import { createLudicSfx } from "./ludic-sfx.js";
// Waits until Rapier has started. index.html says "Starting the engine…" meanwhile.
import { LEVEL, createWorld } from "./rules.mjs";

const GAME_NAME = "Ludic 3D Toy";

const stage = document.getElementById("stage");
const hudEl = document.getElementById("hud");
const messageEl = document.getElementById("message");
const statusEl = document.getElementById("status");

const sfx = createLudicSfx();
const ludic = createLudicRuntime({
  game: GAME_NAME,
  bridgeUrl: window.location.port ? window.location.origin : null,
  buildUrl: "./ludic/ludic.build.json",
});
await ludic.loadTuningFromUrl("./ludic/ludic.tuning.json").catch(() => {});

const world = createWorld((key, fallback) => ludic.getParam(key, fallback));
const { player } = world;
const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

// --- The picture: three.js draws what the rules say. Nothing here changes the outcome. ---

let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch {
  // The rules, bots and Studio still work. Only the picture is missing.
}
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x060914);
scene.fog = new THREE.Fog(0x060914, 30, 95);
const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 220);

scene.add(new THREE.HemisphereLight(0x9db8ff, 0x1b1030, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(20, 30, 14);
sun.target.position.set(35, 0, 0);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 1024);
Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 14, bottom: -14, near: 1, far: 90 });
scene.add(sun, sun.target);

const blockMaterial = new THREE.MeshStandardMaterial({ color: 0x27304d, roughness: 0.85 });
const edgeMaterial = new THREE.LineBasicMaterial({ color: 0x38bdf8 });
for (const b of LEVEL.blocks) {
  const geometry = new THREE.BoxGeometry(b.hx * 2, b.hy * 2, b.hz * 2);
  const block = new THREE.Mesh(geometry, blockMaterial);
  block.position.set(b.x, b.y, b.z);
  block.receiveShadow = true;
  block.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry), edgeMaterial));
  scene.add(block);
}
const floorGrid = new THREE.GridHelper(240, 60, 0x1e293b, 0x111827);
floorGrid.position.set(35, LEVEL.fallY - 2, 0);
scene.add(floorGrid);

const ball = new THREE.Group();
const ballBody = new THREE.Mesh(
  new THREE.SphereGeometry(LEVEL.ballRadius, 32, 16),
  new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35, emissive: 0x0c2a3a }),
);
const band = new THREE.Mesh(new THREE.TorusGeometry(LEVEL.ballRadius * 1.002, 0.06, 8, 32), new THREE.MeshStandardMaterial({ color: 0xf8fafc }));
ballBody.castShadow = true;
ball.add(ballBody, band); // the band shows the ball rolling
scene.add(ball);

const crateMeshes = LEVEL.crates.map((c) => {
  const crate = new THREE.Mesh(new THREE.BoxGeometry(c.h * 2, c.h * 2, c.h * 2), new THREE.MeshStandardMaterial({ color: 0xc0843f, roughness: 0.7 }));
  crate.castShadow = true;
  crate.receiveShadow = true;
  scene.add(crate);
  return crate;
});

const pusherMaterial = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x5b0f0f, roughness: 0.5 });
const pusherMeshes = LEVEL.pushers.map((p) => {
  const pusher = new THREE.Mesh(new THREE.BoxGeometry(p.hx * 2, p.hy * 2, p.hz * 2), pusherMaterial);
  pusher.castShadow = true;
  scene.add(pusher);
  return pusher;
});

const { goal } = LEVEL;
const goalPad = new THREE.Mesh(new THREE.CylinderGeometry(goal.radius, goal.radius, 0.06, 40), new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x0f5132 }));
goalPad.position.set(goal.x, 0.03, goal.z);
const beam = new THREE.Mesh(
  new THREE.CylinderGeometry(goal.radius * 0.7, goal.radius, 14, 32, 1, true),
  new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
);
beam.position.set(goal.x, 7, goal.z);
scene.add(goalPad, beam);

if (renderer) {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  stage.prepend(renderer.domElement);
  ludic.registerCanvas(renderer.domElement);
  const fit = () => {
    const width = Math.max(1, stage.clientWidth);
    const height = Math.max(1, stage.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  fit();
  new ResizeObserver(fit).observe(stage);
}

// --- Keys ---

const KEYS = {
  forward: ["KeyW", "ArrowUp"],
  back: ["KeyS", "ArrowDown"],
  left: ["KeyA", "ArrowLeft"],
  right: ["KeyD", "ArrowRight"],
  jump: ["Space"],
  again: ["Enter", "NumpadEnter"],
  restart: ["KeyR"],
  pause: ["KeyP", "Escape"],
};
const ALL_KEYS = Object.values(KEYS).flat();
const keys = new Set();
let jumpTapped = false;
let restartTapped = false;
let againTapped = false;
let pauseTapped = false;

window.addEventListener("keydown", (e) => {
  // Typing in a text field, such as Ludic's panel or the tester's questions, is not playing.
  if (!ALL_KEYS.includes(e.code) || e.target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName)) return;
  e.preventDefault(); // arrows and Space must not scroll the page or Studio around it
  if (e.repeat) return;
  keys.add(e.code);
  if (KEYS.restart.includes(e.code)) restartTapped = true;
  else if (KEYS.pause.includes(e.code)) pauseTapped = true;
  else ludic.markInputActivity({ key: e.code });
  if (KEYS.jump.includes(e.code)) jumpTapped = true;
  if (KEYS.again.includes(e.code)) againTapped = true;
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => keys.clear());
// A click gives the game the keys, also inside Studio's frame.
stage.addEventListener("pointerdown", () => {
  window.focus();
  stage.focus();
});

ludic.mountOverlay(document.body);

const held = (codes) => (codes.some((code) => keys.has(code)) ? 1 : 0);

/** Turns keys into actions. A program that plays the game gives these actions itself. */
function readInputs() {
  const inputs = {
    move_x: held(KEYS.forward) - held(KEYS.back),
    move_y: held(KEYS.right) - held(KEYS.left),
    jump: held(KEYS.jump) || Number(jumpTapped), // a short tap can end before the next step
    // Enter starts again only after a win or a fall. The decision is made here, so a recording holds it.
    restart: Number(restartTapped || (againTapped && Boolean(world.isOver()))),
    pause: Number(pauseTapped),
  };
  jumpTapped = false;
  restartTapped = false;
  againTapped = false;
  pauseTapped = false;
  return inputs;
}

// --- The game loop: Ludic calls step() 60 times a second and draw() for each picture ---

let jumpWasHeld = false;
let paused = false;
let frames = 0;
let shakeFrames = 0;
const cam = { x: 0, y: 0, z: 0 };

/** The chase camera moves in step(), not draw(), so pictures taken after a fast run still show the ball. */
function followCamera(snap) {
  const distance = ludic.getParam("cameraDistance", 7);
  const height = ludic.getParam("cameraHeight", 3.25);
  const target = { x: player.px - distance, y: Math.max(player.py, -1) + height, z: player.pz * 0.6 };
  const share = snap ? 1 : 0.12;
  cam.x += (target.x - cam.x) * share;
  cam.y += (target.y - cam.y) * share;
  cam.z += (target.z - cam.z) * share;
}

/** reason says who started this try: the "player", or nobody (Ludic, at the start). Only the first shows that somebody wants to play again. */
function resetRun(reason) {
  world.reset();
  paused = false;
  frames = 0;
  shakeFrames = 0;
  jumpWasHeld = true; // a jump key that is still down does not count again
  followCamera(true);
  if (reason === "player") sfx.playClick();
  ludic.track("attempt_start", reason ? { reason } : {});
}

/** Moves the game on by one step. Restart and pause are inputs too, so recordings and replays hold them. */
function step({ move_x = 0, move_y = 0, jump = 0, restart = 0, pause = 0 }) {
  if (restart) return resetRun("player");
  const isNewJump = jump > 0 && !jumpWasHeld;
  jumpWasHeld = jump > 0;
  if (pause && !world.isOver()) paused = !paused;
  if (paused) return;
  // Nothing starts again by itself: after a win or a fall, the game waits for the player.
  if (world.isOver()) {
    if (isNewJump) resetRun("player");
    return;
  }
  ludic.tickIdleCheck({ x: Math.round(player.px), z: Math.round(player.pz) });
  const events = world.step({ dx: Math.sign(move_x), dy: Math.sign(move_y), jump: isNewJump });
  frames += 1;
  shakeFrames = Math.max(0, shakeFrames - 1);

  if (events.includes("jump")) sfx.playJump();
  if (events.includes("land")) shakeFrames = Math.max(shakeFrames, 5);
  if (events.includes("bump")) {
    sfx.playHit();
    shakeFrames = 12;
  }
  if (events.includes("fail")) {
    sfx.playFail();
    ludic.track("attempt_fail", { cause: "fell", x: Math.round(player.px), z: Math.round(player.pz) });
  }
  if (events.includes("win")) {
    sfx.playWin();
    ludic.track("attempt_win", { seconds: Math.round(frames / 6) / 10 });
  }
  followCamera(false);
}

let lastStatus = "";
function draw() {
  const view = world.view();
  ball.position.set(view.ball.p.x, view.ball.p.y, view.ball.p.z);
  ball.quaternion.set(view.ball.q.x, view.ball.q.y, view.ball.q.z, view.ball.q.w);
  view.crates.forEach(({ p, q }, i) => {
    crateMeshes[i].position.set(p.x, p.y, p.z);
    crateMeshes[i].quaternion.set(q.x, q.y, q.z, q.w);
  });
  view.pushers.forEach(({ p }, i) => pusherMeshes[i].position.set(p.x, p.y, p.z));
  beam.material.opacity = 0.18 + 0.08 * Math.sin(frames * 0.08);

  // A short shake on hits, and none for players who asked for less motion. The camera never rolls.
  const shake = reducedMotion ? 0 : (shakeFrames / 12) * 0.18 * ludic.getParam("screenShakeScale", 0.5);
  camera.position.set(cam.x, cam.y + shake * Math.sin(shakeFrames * 2.1), cam.z + shake * Math.cos(shakeFrames * 1.7));
  camera.lookAt(player.px + 4, Math.max(player.py, -1) * 0.5 + 0.4, player.pz * 0.8);
  renderer?.render(scene, camera);

  const over = world.isOver();
  hudEl.textContent = `Time  ${(frames / 60).toFixed(1)} s\nSpeed ${Math.round(player.speed * 3.6)} km/h`;
  messageEl.textContent =
    over === "win" ? `You made it in ${(frames / 60).toFixed(1)} s!\nSpace or Enter to play again`
    : over === "fail" ? "You fell off.\nSpace or Enter to try again"
    : paused ? "Paused\nP or Esc to go on"
    : !renderer ? "This browser can't draw 3D here. The game still runs."
    : "";
  const status = document.hasFocus()
    ? "WASD or arrows to roll · Space to jump · R to restart · P or Esc to pause · F9 Ludic Lab"
    : "Click the game so it can hear your keys";
  if (status !== lastStatus) statusEl.textContent = lastStatus = status;
}

/** What matters to the outcome, in metres. x grows toward the goal. Ludic adds the time. */
const round2 = (n) => Math.round(n * 100) / 100;
const state = () => ({
  x: round2(player.px),
  z: round2(player.pz),
  height: round2(player.py),
  speed: round2(player.speed),
  grounded: player.grounded,
  failed: world.isOver() === "fail",
  won: world.isOver() === "win",
  paused,
});

const actions = { move_x: [-1, 0, 1], move_y: [-1, 0, 1], jump: [0, 1] };
ludic.runGame({ step, draw, state, readInputs, actions, reset: () => resetRun() });
