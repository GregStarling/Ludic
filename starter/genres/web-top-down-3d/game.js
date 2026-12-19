// Draws the arena from above with three.js (MIT) and reads the keys. The rules, physics included, are in rules.mjs.
import * as THREE from "three";
import { createLudicRuntime } from "./ludic-runtime.js";
import { createLudicSfx } from "./ludic-sfx.js";
import { LEVEL, createWorld } from "./rules.mjs";

const stage = document.getElementById("stage");
const hud = { dash: document.getElementById("dash"), message: document.getElementById("message") };
const statusEl = document.getElementById("status");
const sfx = createLudicSfx();
const ludic = createLudicRuntime({ game: "__GAME_NAME__", bridgeUrl: window.location.port ? window.location.origin : null, buildUrl: "./ludic/ludic.build.json" });
await ludic.loadTuningFromUrl("./ludic/ludic.tuning.json").catch(() => {});
const world = createWorld((key, fallback) => ludic.getParam(key, fallback));
const { player, run } = world;

// ---------- Scene: the whole arena in view, from above and in front ----------

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
stage.prepend(renderer.domElement);
ludic.registerCanvas(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color("#0f172a");
const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 200);
camera.position.set(LEVEL.width / 2, 30, LEVEL.depth + 14);
camera.lookAt(LEVEL.width / 2, 0, LEVEL.depth / 2 + 1);
scene.add(new THREE.HemisphereLight("#e0f2fe", "#1e293b", 1.4));
const sun = new THREE.DirectionalLight("#ffffff", 1.6);
sun.position.set(10, 30, 20);
scene.add(sun);

const floor = new THREE.Mesh(new THREE.PlaneGeometry(LEVEL.width, LEVEL.depth), new THREE.MeshLambertMaterial({ color: "#334155" }));
floor.rotation.x = -Math.PI / 2;
floor.position.set(LEVEL.width / 2, 0, LEVEL.depth / 2);
scene.add(floor);
const grid = new THREE.GridHelper(Math.max(LEVEL.width, LEVEL.depth), Math.max(LEVEL.width, LEVEL.depth), "#475569", "#3b4a5f");
grid.position.set(LEVEL.width / 2, 0.01, LEVEL.depth / 2);
scene.add(grid);

function block({ x, z, w, d }, height, material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, height, d), material);
  mesh.position.set(x + w / 2, height / 2, z + d / 2);
  scene.add(mesh);
  return mesh;
}
const wallMaterial = new THREE.MeshLambertMaterial({ color: "#94a3b8" });
const { width, depth } = LEVEL;
for (const wall of [...LEVEL.walls, { x: -1, z: -1, w: 1, d: depth + 2 }, { x: width, z: -1, w: 1, d: depth + 2 }, { x: 0, z: -1, w: width, d: 1 }, { x: 0, z: depth, w: width, d: 1 }]) {
  block(wall, 1.2, wallMaterial);
}
const laserMaterial = new THREE.MeshBasicMaterial({ color: "#ef4444", transparent: true, opacity: 0.6 });
const lasers = LEVEL.lasers.map((laser) => block(laser, 1.5, laserMaterial));
const goal = new THREE.Mesh(new THREE.TorusGeometry(LEVEL.goal.r, 0.15, 8, 32), new THREE.MeshBasicMaterial({ color: "#4ade80" }));
goal.rotation.x = -Math.PI / 2;
goal.position.set(LEVEL.goal.x, 0.1, LEVEL.goal.z);
scene.add(goal);
const guardMeshes = LEVEL.guards.map(() => {
  const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 1.6, 20), new THREE.MeshLambertMaterial({ color: "#f43f5e", emissive: "#7f1d1d" }));
  scene.add(guard);
  return guard;
});

const hero = new THREE.Group();
const heroMaterial = new THREE.MeshLambertMaterial({ color: "#22d3ee", emissive: "#0e7490" });
const heroBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.5, 0.6, 6, 16), heroMaterial);
heroBody.position.y = 0.8;
const nose = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.6, 12), new THREE.MeshLambertMaterial({ color: "#f8fafc" }));
nose.rotation.z = -Math.PI / 2;
nose.position.set(0.6, 0.9, 0);
hero.add(heroBody, nose);
scene.add(hero);

// ---------- Keys ----------

const KEYS = { left: ["ArrowLeft", "KeyA"], right: ["ArrowRight", "KeyD"], up: ["ArrowUp", "KeyW"], down: ["ArrowDown", "KeyS"], dash: ["Space", "ShiftLeft", "ShiftRight"] };
const keys = new Set();
let restartTapped = false;
let paused = false;
let shakeFrames = 0;
const isOver = () => run.phase === "won" || run.phase === "caught";

window.addEventListener("keydown", (e) => {
  if (e.code === "KeyP" || e.code === "Escape") {
    if (run.phase === "playing") paused = !paused;
    return;
  }
  if (e.code === "KeyR" || (e.code === "Enter" && isOver())) restartTapped = true;
  if (!Object.values(KEYS).flat().includes(e.code)) return;
  e.preventDefault();
  keys.add(e.code);
  ludic.markInputActivity({ key: e.code });
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => keys.clear());
const held = (codes) => (codes.some((code) => keys.has(code)) ? 1 : 0);

function readInputs() {
  const inputs = { move_x: held(KEYS.right) - held(KEYS.left), move_y: held(KEYS.down) - held(KEYS.up), dash: held(KEYS.dash), restart: Number(restartTapped) };
  restartTapped = false;
  return inputs;
}

/** reason says who started this try: the "player", or nobody (a program, or a new version from Studio). */
function resetRun(reason) {
  world.reset();
  keys.clear();
  paused = false;
  shakeFrames = 0;
  if (reason === "player") sfx.playClick();
  ludic.track("attempt_start", reason ? { reason } : {});
}

// Studio can swap in another version while the page runs: go back to the start, so nothing carries over.
let playedVersion = ludic.getActiveVariant();
ludic.onTuningChange(({ variant }) => {
  if (variant === playedVersion) return;
  playedVersion = variant;
  resetRun();
});

/** Moves the game on by one step of 1/60 s. Ludic's bots call this too, with the same inputs that readInputs gives. */
function step({ move_x = 0, move_y = 0, dash = 0, restart = 0 }) {
  if (restart) return resetRun("player");
  if (paused || isOver()) return;
  ludic.tickIdleCheck({ x: Math.round(player.x), z: Math.round(player.z) });
  for (const event of world.step({ move_x: Math.sign(move_x), move_y: Math.sign(move_y), dash: dash > 0 ? 1 : 0 })) {
    if (event === "dash") sfx.playJump();
    if (event === "win") {
      sfx.playWin();
      ludic.track("attempt_win", { seconds: Math.round(run.frames / 6) / 10 });
    }
    if (event === "fail") {
      shakeFrames = 14;
      sfx.playFail();
      ludic.track("attempt_fail", { cause: "touched", x: Math.round(player.x), z: Math.round(player.z) });
    }
  }
  if (shakeFrames > 0) shakeFrames -= 1;
}

// ---------- Drawing ----------

const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
function fitStage() {
  const { clientWidth: w, clientHeight: h } = stage;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(fitStage).observe(stage);
fitStage();

function draw() {
  hero.position.set(player.x, 0, player.z);
  hero.rotation.y = Math.atan2(-player.faceZ, player.faceX);
  heroMaterial.color.set(player.dashing ? "#fde047" : run.phase === "caught" ? "#ef4444" : "#22d3ee");
  hero.scale.set(player.dashing ? 1.4 : 1, 1, player.dashing ? 0.8 : 1);
  world.guardPoses().forEach(({ x, z }, i) => guardMeshes[i].position.set(x, 0.8, z));
  for (const laser of lasers) laser.material.opacity = 0.45 + 0.2 * Math.sin(run.frames * 0.3);
  goal.rotation.z = run.frames * 0.03;
  const shake = reducedMotion ? 0 : shakeFrames * 0.03;
  scene.position.set(Math.sin(shakeFrames * 2.3) * shake, 0, Math.cos(shakeFrames * 1.9) * shake);
  renderer.render(scene, camera);

  hud.dash.textContent = world.canDash() ? "Dash ready" : "Dash recharging";
  hud.message.textContent =
    run.phase === "ready" ? "Reach the green ring. Dash through the red fence" :
    run.phase === "won" ? "Out! Press Enter to play again" :
    run.phase === "caught" ? "Caught. Press Enter to try again" :
    paused ? "Paused. P or Esc to go on" : "";
  statusEl.textContent = document.hasFocus() ? "WASD or arrows move · Space dash · P pause · R restart" : "Click the game so it can hear your keys";
}

ludic.mountOverlay(document.body);
const state = () => ({ x: Math.round(player.x * 100) / 100, z: Math.round(player.z * 100) / 100, dashing: player.dashing, won: run.phase === "won", failed: run.phase === "caught" });
const actions = { move_x: [-1, 0, 1], move_y: [-1, 0, 1], dash: [0, 1] };
ludic.runGame({ step, draw, state, readInputs, actions, reset: () => resetRun() });
