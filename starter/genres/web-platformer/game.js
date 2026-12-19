// Draws the level from the side with three.js (MIT) and reads the keys. The rules, physics included, are in rules.mjs.
import * as THREE from "three";
import { createLudicRuntime } from "./ludic-runtime.js";
import { createLudicSfx } from "./ludic-sfx.js";
import { LEVEL, createWorld } from "./rules.mjs";

const stage = document.getElementById("stage");
const hud = { time: document.getElementById("time"), message: document.getElementById("message") };
const statusEl = document.getElementById("status");
const sfx = createLudicSfx();
const ludic = createLudicRuntime({ game: "__GAME_NAME__", bridgeUrl: window.location.port ? window.location.origin : null, buildUrl: "./ludic/ludic.build.json" });
await ludic.loadTuningFromUrl("./ludic/ludic.tuning.json").catch(() => {});
const world = createWorld((key, fallback) => ludic.getParam(key, fallback));
const { player, run } = world;

// ---------- Scene ----------

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
stage.prepend(renderer.domElement);
ludic.registerCanvas(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color("#8ec5ff");
scene.fog = new THREE.Fog("#8ec5ff", 30, 90);
const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 200);
scene.add(new THREE.HemisphereLight("#ffffff", "#5b6b4a", 1.6));
const sun = new THREE.DirectionalLight("#fff4d6", 1.8);
sun.position.set(-10, 20, 15);
scene.add(sun);

const dirt = new THREE.MeshLambertMaterial({ color: "#8b5e34" });
const grass = new THREE.MeshLambertMaterial({ color: "#4caf50" });
for (const { x, w, y, h } of LEVEL.ledges) {
  const block = new THREE.Mesh(new THREE.BoxGeometry(w, h, 3), dirt);
  block.position.set(x + w / 2, y - h / 2, 0);
  const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.25, 3.1), grass);
  top.position.set(x + w / 2, y - 0.1, 0);
  scene.add(block, top);
}
const hills = new THREE.MeshLambertMaterial({ color: "#6fa86b" });
for (let x = -10; x < 120; x += 14) {
  const hill = new THREE.Mesh(new THREE.SphereGeometry(9 + (x % 5), 16, 10), hills);
  hill.position.set(x, -6, -25);
  scene.add(hill);
}
const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4, 8), new THREE.MeshLambertMaterial({ color: "#e5e7eb" }));
pole.position.set(LEVEL.goal.x, LEVEL.goal.y + 2, 0);
const flag = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.8, 0.05), new THREE.MeshLambertMaterial({ color: "#ef4444" }));
flag.position.set(LEVEL.goal.x + 0.6, LEVEL.goal.y + 3.5, 0);
scene.add(pole, flag);

const hero = new THREE.Group();
const heroBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.9, 6, 12), new THREE.MeshLambertMaterial({ color: "#f97316" }));
const visor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.18, 0.5), new THREE.MeshLambertMaterial({ color: "#1e293b" }));
visor.position.set(0.22, 0.35, 0);
hero.add(heroBody, visor);
scene.add(hero);

// ---------- Camera: follows on the game's clock, from the side, and never rolls ----------

const follow = { x: 0, y: 0 };
function followPlayer(snap) {
  const t = snap ? 1 : 0.1;
  follow.x += (player.x + 3 - follow.x) * t;
  follow.y += (Math.max(1.5, player.y + 1) - follow.y) * t;
}

// ---------- Keys ----------

const KEYS = { left: ["ArrowLeft", "KeyA"], right: ["ArrowRight", "KeyD"], jump: ["Space", "ArrowUp", "KeyW"] };
const keys = new Set();
let restartTapped = false;
let paused = false;
let squash = 0;
const isOver = () => run.phase === "won" || run.phase === "fell";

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
  const inputs = { move: held(KEYS.right) - held(KEYS.left), jump: held(KEYS.jump), restart: Number(restartTapped) };
  restartTapped = false;
  return inputs;
}

/** reason says who started this try: the "player", or nobody (a program, or a new version from Studio). */
function resetRun(reason) {
  world.reset();
  keys.clear();
  paused = false;
  followPlayer(true);
  if (reason === "player") sfx.playClick();
  ludic.track("attempt_start", reason ? { reason } : {});
}

// Studio can swap in another version while the page runs: go back to the start, so no clock carries over.
let playedVersion = ludic.getActiveVariant();
ludic.onTuningChange(({ variant }) => {
  if (variant === playedVersion) return;
  playedVersion = variant;
  resetRun();
});

/** Moves the game on by one step of 1/60 s. Ludic's bots call this too, with the same inputs that readInputs gives. */
function step({ move = 0, jump = 0, restart = 0 }) {
  if (restart) return resetRun("player");
  if (paused || isOver()) return;
  ludic.tickIdleCheck({ x: Math.round(player.x), y: Math.round(player.y) });
  for (const event of world.step({ move: Math.sign(move), jump: jump > 0 ? 1 : 0 })) {
    if (event === "jump") sfx.playJump();
    if (event === "land") squash = 8;
    if (event === "win") {
      sfx.playWin();
      ludic.track("attempt_win", { seconds: Math.round(run.seconds * 10) / 10 });
    }
    if (event === "fail") {
      sfx.playFail();
      ludic.track("attempt_fail", { cause: "fell", x: Math.round(player.x) });
    }
  }
  if (squash > 0) squash -= 1;
  followPlayer(false);
}

// ---------- Drawing ----------

function fitStage() {
  const { clientWidth: w, clientHeight: h } = stage;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(fitStage).observe(stage);
fitStage();

function draw() {
  hero.position.set(player.x, player.y, 0);
  hero.scale.set(1 + squash * 0.02, 1 - squash * 0.03, 1);
  if (player.vx) hero.rotation.y = player.vx > 0 ? 0 : Math.PI;
  flag.rotation.y = Math.sin(run.seconds * 4) * 0.2;
  camera.position.set(follow.x, follow.y + 1.5, 16);
  camera.up.set(0, 1, 0);
  camera.lookAt(follow.x, follow.y, 0);
  renderer.render(scene, camera);

  hud.time.textContent = run.seconds.toFixed(1);
  hud.message.textContent =
    run.phase === "ready" ? "Press → to run, Space to jump" :
    run.phase === "won" ? `Flag reached in ${run.seconds.toFixed(1)} s! Press Enter to play again` :
    run.phase === "fell" ? "You fell. Press Enter to try again" :
    paused ? "Paused. P or Esc to go on" : "";
  statusEl.textContent = document.hasFocus() ? "← → run · Space jump (hold for higher) · P pause · R restart" : "Click the game so it can hear your keys";
}

ludic.mountOverlay(document.body);
const state = () => ({ x: Math.round(player.x * 100) / 100, y: Math.round(player.y * 100) / 100, vy: Math.round(player.vy * 10) / 10, grounded: player.grounded, won: run.phase === "won", failed: run.phase === "fell" });
const actions = { move: [-1, 0, 1], jump: [0, 1] };
followPlayer(true);
ludic.runGame({ step, draw, state, readInputs, actions, reset: () => resetRun() });
