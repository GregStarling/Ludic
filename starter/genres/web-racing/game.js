// Draws the race with three.js (MIT) and reads the keys. The rules, physics included, are in rules.mjs.
import * as THREE from "three";
import { createLudicRuntime } from "./ludic-runtime.js";
import { createLudicSfx } from "./ludic-sfx.js";
import { LEVEL, createWorld, polePositions, turnOfRoad } from "./rules.mjs";

const stage = document.getElementById("stage");
const hud = { time: document.getElementById("time"), speed: document.getElementById("speed"), message: document.getElementById("message") };
const statusEl = document.getElementById("status");
const sfx = createLudicSfx();
const ludic = createLudicRuntime({ game: "__GAME_NAME__", bridgeUrl: window.location.port ? window.location.origin : null, buildUrl: "./ludic/ludic.build.json" });
await ludic.loadTuningFromUrl("./ludic/ludic.tuning.json").catch(() => {});
const game = createWorld((key, fallback) => ludic.getParam(key, fallback));

// ---------- The bent road: rules.mjs keeps the road straight, the picture follows its curves ----------

const BEND_STEP = 2;
const bend = [{ x: 0, z: 0, angle: 0 }];
for (let d = BEND_STEP; d <= LEVEL.length + 200; d += BEND_STEP) {
  const prev = bend.at(-1);
  const angle = prev.angle + turnOfRoad(d) * BEND_STEP;
  bend.push({ x: prev.x + Math.sin(angle) * BEND_STEP, z: prev.z + Math.cos(angle) * BEND_STEP, angle });
}
function roadAt(d) {
  if (d < 0) return { x: 0, z: d, angle: 0 }; // straight behind the start line
  const i = Math.max(0, Math.min(bend.length - 2, Math.floor(d / BEND_STEP)));
  const a = bend[i], b = bend[i + 1], t = Math.max(0, Math.min(1, d / BEND_STEP - i));
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, angle: a.angle + (b.angle - a.angle) * t };
}
/** A point of the rules (x right of the centre line, z along the road) in the scene, where the road runs towards -z. */
function toScene(x, z, y = 0, out = new THREE.Vector3()) {
  const r = roadAt(z);
  return out.set(r.x + Math.cos(r.angle) * x, y, -(r.z - Math.sin(r.angle) * x));
}
const sceneYaw = (yaw, z) => -(yaw + roadAt(z).angle);

// ---------- Scene ----------

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
stage.prepend(renderer.domElement);
ludic.registerCanvas(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color("#070a18");
scene.fog = new THREE.Fog("#070a18", 60, 260);
const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 600);
scene.add(new THREE.HemisphereLight("#6b7cff", "#120c1c", 0.9));
const moon = new THREE.DirectionalLight("#9fb4ff", 0.6);
moon.position.set(-40, 80, 20);
scene.add(moon);

/** A strip along the whole road between two points of its cross-section, [x, y] each: a lane, a kerb or a wall. */
function ribbon([x1, y1], [x2, y2], colorAt, step = 4) {
  const positions = [], colors = [], index = [];
  for (let d = -40, i = 0; d <= LEVEL.length + 180; d += step, i += 1) {
    const color = new THREE.Color(colorAt(d));
    for (const [x, y] of [[x1, y1], [x2, y2]]) {
      positions.push(...toScene(x, d, y).toArray());
      colors.push(color.r, color.g, color.b);
    }
    if (i > 0) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  // Both sides, so the road shows whichever way its triangles were wound.
  return new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
}

const half = LEVEL.roadHalfWidth;
scene.add(ribbon([-60, -0.05], [60, -0.05], () => "#0b0f1a"));
scene.add(ribbon([-half, 0], [half, 0], () => "#262a36"));
for (const side of [-1, 1]) scene.add(ribbon([side * LEVEL.wallX, 0], [side * LEVEL.wallX, 1.1], () => "#3f3f52"));

/** Many copies of one shape along the road, drawn at once. Each place is { x, z, y }. */
function along(geometry, material, places) {
  const mesh = new THREE.InstancedMesh(geometry, material, places.length);
  const dummy = new THREE.Object3D();
  places.forEach(({ x, z, y = 0 }, i) => {
    toScene(x, z, y, dummy.position);
    dummy.rotation.y = sceneYaw(0, z);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  scene.add(mesh);
}
const every = (step, fn) => Array.from({ length: Math.floor((LEVEL.length + 160) / step) }, (_, i) => fn(i * step));
const kerb = new THREE.BoxGeometry(1, 0.05, 2);
for (const [color, offset] of [["#dc2626", 0], ["#e5e7eb", 2]]) {
  along(kerb, new THREE.MeshBasicMaterial({ color }), every(4, (d) => [{ x: -half - 0.5, z: d + offset }, { x: half + 0.5, z: d + offset }]).flat());
}
along(new THREE.BoxGeometry(0.15, 0.02, 3), new THREE.MeshBasicMaterial({ color: "#e5e7eb" }), every(12, (d) => [{ x: -1.8, z: d, y: 0.02 }, { x: 1.8, z: d, y: 0.02 }]).flat());
along(new THREE.CylinderGeometry(LEVEL.poles.radius, LEVEL.poles.radius, 7, 10), new THREE.MeshLambertMaterial({ color: "#52525b" }), polePositions().map((p) => ({ ...p, y: 3.5 })));
along(new THREE.SphereGeometry(0.45, 12, 8), new THREE.MeshBasicMaterial({ color: "#fde68a" }), polePositions().map((p) => ({ x: p.x * 0.85, z: p.z, y: 7 })));
for (const [i, z] of [...LEVEL.checkpoints, LEVEL.length].entries()) {
  const color = i === LEVEL.checkpoints.length ? "#f8fafc" : "#22d3ee";
  const gate = new THREE.Mesh(new THREE.BoxGeometry(2 * half + 2, 0.4, 0.4), new THREE.MeshBasicMaterial({ color }));
  toScene(0, z, 5, gate.position);
  gate.rotation.y = sceneYaw(0, z);
  const line = new THREE.Mesh(new THREE.BoxGeometry(2 * half, 0.03, 1.2), new THREE.MeshBasicMaterial({ color }));
  toScene(0, z, 0.03, line.position);
  line.rotation.y = sceneYaw(0, z);
  scene.add(gate, line);
}

function carMesh(paint) {
  const car = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.7, 4.2), new THREE.MeshLambertMaterial({ color: paint, emissive: paint, emissiveIntensity: 0.35 }));
  body.position.y = 0.55;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 2), new THREE.MeshLambertMaterial({ color: "#111827" }));
  cabin.position.set(0, 1.1, 0.3);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.18, 0.05), new THREE.MeshBasicMaterial({ color: "#ff2d55" }));
  tail.position.set(0, 0.7, 2.11);
  car.add(body, cabin, tail);
  return car;
}
const player = carMesh("#f97316");
const headlights = new THREE.SpotLight("#fff7d6", 60, 70, 0.5, 0.5);
headlights.position.set(0, 1, -2);
headlights.target.position.set(0, 0, -20);
player.add(headlights, headlights.target);
scene.add(player);
const trafficMeshes = LEVEL.traffic.map((_, i) => carMesh(["#38bdf8", "#a3e635", "#e879f9", "#facc15"][i % 4]));
scene.add(...trafficMeshes);

// ---------- Camera: chases the car on the game's clock, and never rolls ----------

const chase = { yaw: 0, position: new THREE.Vector3(), look: new THREE.Vector3() };
const carPoint = new THREE.Vector3();
function followCar(snap) {
  const { x, z, yaw } = game.carPose();
  const heading = yaw + roadAt(z).angle;
  chase.yaw = snap ? heading : chase.yaw + (heading - chase.yaw) * 0.12;
  toScene(x, z, 0, carPoint);
  const ahead = new THREE.Vector3(Math.sin(chase.yaw), 0, -Math.cos(chase.yaw));
  const want = carPoint.clone().addScaledVector(ahead, -7.5).setY(2.8);
  chase.position.copy(snap ? want : chase.position.lerp(want, 0.2));
  chase.look.copy(carPoint).addScaledVector(ahead, 8).setY(0.9);
}

// ---------- Keys ----------

const KEYS = { left: ["ArrowLeft", "KeyA"], right: ["ArrowRight", "KeyD"], gas: ["ArrowUp", "KeyW"], brake: ["ArrowDown", "KeyS", "Space"] };
const keys = new Set();
let restartTapped = false;
let paused = false;
let shakeFrames = 0;
const isOver = () => game.race.phase === "finished" || game.race.phase === "out_of_time";

window.addEventListener("keydown", (e) => {
  if (e.code === "KeyP" || e.code === "Escape") {
    if (game.race.phase === "racing") paused = !paused;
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
  const inputs = { steer: held(KEYS.right) - held(KEYS.left), gas: held(KEYS.gas), brake: held(KEYS.brake), restart: Number(restartTapped) };
  restartTapped = false;
  return inputs;
}

/** reason says who started this try: the "player", or nobody (a program, or a new version from Studio). */
function resetRun(reason) {
  game.reset();
  keys.clear();
  paused = false;
  followCar(true);
  if (reason === "player") sfx.playClick();
  ludic.track("attempt_start", reason ? { reason } : {});
}

// Studio can swap in another version while the page runs: go back to the start line, so no clock carries over.
let playedVersion = ludic.getActiveVariant();
ludic.onTuningChange(({ variant }) => {
  if (variant === playedVersion) return;
  playedVersion = variant;
  resetRun();
});

/** Moves the game on by one step of 1/60 s. Ludic's bots call this too, with the same inputs that readInputs gives. */
function step({ steer = 0, gas = 0, brake = 0, restart = 0 }) {
  if (restart) return resetRun("player");
  if (paused || isOver()) return;
  ludic.tickIdleCheck({ z: Math.round(game.carPose().z) });
  for (const event of game.step({ steer: Math.sign(steer), gas: gas > 0 ? 1 : 0, brake: brake > 0 ? 1 : 0 })) {
    if (event === "checkpoint") sfx.playClick();
    if (event === "hit" || event === "crash") {
      shakeFrames = event === "crash" ? 18 : 8;
      if (event === "crash") sfx.playFail();
      ludic.track("hit", { with: game.race.lastHit.with, lost_speed: Math.round(game.race.lastHit.lost) });
    }
    if (event === "win") {
      sfx.playWin();
      ludic.track("attempt_win", { time_left: Math.round(game.race.timeLeft * 10) / 10 });
    }
    if (event === "fail") {
      sfx.playFail();
      ludic.track("attempt_fail", { cause: "time", z: Math.round(game.carPose().z) });
    }
  }
  if (shakeFrames > 0) shakeFrames -= 1;
  followCar(false);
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
  const { x, z, yaw } = game.carPose();
  toScene(x, z, 0, player.position);
  player.rotation.y = sceneYaw(yaw, z);
  game.trafficPoses().forEach((t, i) => {
    toScene(t.x, t.z, 0, trafficMeshes[i].position);
    trafficMeshes[i].rotation.y = sceneYaw(0, t.z);
  });
  const shake = reducedMotion ? 0 : shakeFrames * 0.02;
  camera.position.copy(chase.position).add(new THREE.Vector3(Math.sin(shakeFrames * 2.1) * shake, Math.cos(shakeFrames * 1.7) * shake, 0));
  camera.up.set(0, 1, 0);
  camera.lookAt(chase.look);
  renderer.render(scene, camera);

  const { phase, timeLeft, speed } = game.race;
  hud.time.textContent = timeLeft.toFixed(1);
  hud.time.classList.toggle("low", phase === "racing" && timeLeft < 5);
  hud.speed.textContent = `${Math.round(speed * 2.237)} mph`;
  hud.message.textContent =
    phase === "ready" ? "Hold ↑ to start" :
    phase === "finished" ? "Finish! Press Enter to race again" :
    phase === "out_of_time" ? "Out of time. Press Enter to try again" :
    paused ? "Paused. P or Esc to go on" : "";
  statusEl.textContent = document.hasFocus() ? "↑ gas · ↓ brake · ← → steer · P pause · R restart" : "Click the game so it can hear your keys";
}

ludic.mountOverlay(document.body);
const state = () => {
  const { x, z } = game.carPose();
  return { z: Math.round(z * 10) / 10, x: Math.round(x * 100) / 100, speed: Math.round(game.race.speed * 10) / 10, time_left: Math.round(game.race.timeLeft * 10) / 10, won: game.race.phase === "finished", failed: game.race.phase === "out_of_time" };
};
const actions = { steer: [-1, 0, 1], gas: [0, 1], brake: [0, 1] };
followCar(true);
ludic.runGame({ step, draw, state, readInputs, actions, reset: () => resetRun() });
