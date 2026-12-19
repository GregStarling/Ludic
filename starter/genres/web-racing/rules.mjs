/**
 * Rules of the racing starter: one car on a three-lane night road, with traffic, roadside poles, checkpoints and a clock.
 * They run the same in Node (Ludic's bots and tests, "ludic sim sim.mjs") and in the browser, so this file imports
 * only the physics library: never three.js or the page.
 *
 * Coordinates: z is metres along the road, x is metres right of the centre line, y is up. The road is straight here.
 * A curve turns the road under the car (turnOfRoad), so the driver has to steer into it; game.js bends the picture to match.
 *
 * Rapier (Apache-2.0) handles every contact. With no bounce and no friction, a square hit on a slower car leaves you
 * at its speed, and a square hit on a pole stops you. The car's corners are cut back, so a clip glances off instead.
 *
 * The three versions in ludic/ludic.tuning.json ask how the car should take a corner: A grips and goes where it points,
 * B slides wide and needs catching, C is heavy, slow to start and slow to turn, but fastest flat out. Each has its own
 * starting clock, so a careful driver finishes all three with about the same time to spare.
 */

import RAPIER from "./vendor/rapier/rapier.mjs";

await RAPIER.init();

export const FIXED_DT = 1 / 60;

/** The value of each setting when ludic/ludic.tuning.json has none. Keep these equal to the "default" values there. */
export const DEFAULTS = {
  topSpeed: 52,
  acceleration: 14,
  braking: 28,
  steerRate: 1.4,
  grip: 8,
  edgeDrag: 0.5,
  startSeconds: 16,
  checkpointSeconds: 6,
};

export const LEVEL = {
  length: 1000,
  lanes: [-3.6, 0, 3.6],
  roadHalfWidth: 5.4,
  wallX: 9.4,
  checkpoints: [250, 500, 750],
  /** bend is how sharply the road turns, in radians per metre; positive turns right. */
  curves: [
    { from: 120, to: 300, bend: 0.005 },
    { from: 400, to: 560, bend: -0.006 },
    { from: 660, to: 900, bend: 0.004 },
  ],
  /** Cars that share the road. lane is an index into lanes; speed is in metres per second. */
  traffic: [
    { lane: 1, z: 70, speed: 20 },
    { lane: 0, z: 130, speed: 18 },
    { lane: 2, z: 190, speed: 22 },
    { lane: 1, z: 250, speed: 19 },
    { lane: 0, z: 300, speed: 21 },
    { lane: 2, z: 360, speed: 17 },
    { lane: 1, z: 420, speed: 23 },
    { lane: 0, z: 470, speed: 20 },
    { lane: 2, z: 520, speed: 19 },
    { lane: 1, z: 580, speed: 18 },
    { lane: 2, z: 640, speed: 22 },
    { lane: 0, z: 690, speed: 17 },
    { lane: 1, z: 750, speed: 21 },
    { lane: 2, z: 800, speed: 20 },
  ],
  poles: { every: 40, x: 8.5, radius: 0.25 },
};

/** The car's outline seen from above, with the corners cut back at a shallow angle so that clipping a corner glances. */
const CAR = { halfWidth: 0.9, halfLength: 2.1, halfHeight: 0.6, cutX: 0.35, cutZ: 0.7 };

function carHull() {
  const { halfWidth: w, halfLength: l, halfHeight: h, cutX, cutZ } = CAR;
  const points = [];
  for (const y of [-h, h]) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) points.push(sx * w, y, sz * (l - cutZ), sx * (w - cutX), y, sz * l);
    }
  }
  return RAPIER.ColliderDesc.convexHull(new Float32Array(points));
}

/** How fast the road turns at z, in radians per metre. */
export function turnOfRoad(z) {
  return LEVEL.curves.find((c) => z >= c.from && z < c.to)?.bend ?? 0;
}

export function polePositions() {
  const out = [];
  for (let z = LEVEL.poles.every; z < LEVEL.length + 60; z += LEVEL.poles.every) out.push({ x: -LEVEL.poles.x, z }, { x: LEVEL.poles.x, z });
  return out;
}

const yawOf = (q) => 2 * Math.atan2(q.y, q.w);

/** A race. getParam(name, fallback) reads the tuning; in the browser it is ludic.getParam. Call free() when done with it. */
export function createWorld(getParam = (name, fallback) => fallback) {
  const param = (name) => getParam(name, DEFAULTS[name]);
  const race = { phase: "ready", seconds: 0, timeLeft: 0, nextCheckpoint: 0, edgeSeconds: 0, speed: 0, lastHit: null };
  let world = null;
  let car = null;
  let carCollider = null;
  let queue = null;
  let traffic = [];
  const kinds = new Map(); // collider handle -> "car", "pole" or "wall"

  const solid = (desc) => desc.setFriction(0).setRestitution(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min);

  function free() {
    queue?.free();
    world?.free();
    world = queue = null;
  }

  function reset() {
    free();
    world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = FIXED_DT;
    queue = new RAPIER.EventQueue(true);
    kinds.clear();

    car = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 0, 0).enabledTranslations(true, false, true).enabledRotations(false, true, false).setCcdEnabled(true));
    carCollider = world.createCollider(solid(carHull()).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), car);

    traffic = LEVEL.traffic.map(({ lane, z, speed }) => {
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(LEVEL.lanes[lane], 0, z));
      kinds.set(world.createCollider(solid(carHull()), body).handle, "car");
      return { body, speed };
    });
    for (const { x, z } of polePositions()) {
      kinds.set(world.createCollider(solid(RAPIER.ColliderDesc.cylinder(1, LEVEL.poles.radius)).setTranslation(x, 0, z)).handle, "pole");
    }
    const half = (LEVEL.length + 200) / 2;
    for (const side of [-1, 1]) {
      kinds.set(world.createCollider(solid(RAPIER.ColliderDesc.cuboid(0.5, 1, half)).setTranslation(side * (LEVEL.wallX + 0.5), 0, half - 50)).handle, "wall");
    }
    Object.assign(race, { phase: "ready", seconds: 0, timeLeft: param("startSeconds"), nextCheckpoint: 0, edgeSeconds: 0, speed: 0, lastHit: null });
  }

  /** Where the car is: x, z, and yaw, its angle to the road in radians (positive points right). */
  function carPose() {
    const { x, z } = car.translation();
    return { x, z, yaw: yawOf(car.rotation()) };
  }

  const trafficPoses = () => traffic.map(({ body }) => ({ ...body.translation(), yaw: 0 }));

  /** Moves the race on by FIXED_DT. steer is -1 (left) to 1 (right); gas and brake are 0 or 1. Returns what happened. */
  function step({ steer = 0, gas = 0, brake = 0 } = {}) {
    const events = [];
    if (race.phase === "finished" || race.phase === "out_of_time") return events;
    if (race.phase === "ready") {
      if (!gas) return events; // the clock starts with the first press of the gas
      race.phase = "racing";
      events.push("start");
    }
    const dt = FIXED_DT;
    const { x, z, yaw } = carPose();
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const v = car.linvel();
    let speed = v.x * fx + v.z * fz; // along the car
    let slip = v.x * fz - v.z * fx; // sideways; grip takes it away

    if (gas) speed += param("acceleration") * (1 - Math.max(0, speed) / param("topSpeed")) * dt;
    if (brake) speed = Math.max(0, speed - param("braking") * dt);
    speed = Math.max(0, speed - speed * 0.05 * dt);

    // The rumble strip at the edge: the longer you stay on it, the harder it drags.
    race.edgeSeconds = Math.abs(x) > LEVEL.roadHalfWidth ? race.edgeSeconds + dt : 0;
    if (race.edgeSeconds > 0) speed *= Math.exp(-param("edgeDrag") * (1 + race.edgeSeconds) * dt);
    slip *= Math.exp(-param("grip") * dt);

    // Steering needs a little speed to bite, but never so much that you cannot steer off a pole.
    const bite = Math.min(1, (speed + 4) / 15);
    car.setAngvel({ x: 0, y: steer * param("steerRate") * bite - turnOfRoad(z) * speed, z: 0 }, true);
    car.setLinvel({ x: fx * speed + fz * slip, y: 0, z: fz * speed - fx * slip }, true);
    for (const t of traffic) {
      const at = t.body.translation();
      t.body.setNextKinematicTranslation({ x: at.x, y: 0, z: at.z + t.speed * dt });
    }

    world.step(queue);
    let hitKind = null;
    queue.drainCollisionEvents((a, b, started) => {
      if (started) hitKind = kinds.get(a === carCollider.handle ? b : a) ?? hitKind;
    });

    const after = carPose();
    const nv = car.linvel();
    // A guard: a car wedged between two things must never be thrown out faster than it can drive.
    const fastest = param("topSpeed") * 1.2;
    if (Math.hypot(nv.x, nv.z) > fastest) car.setLinvel({ x: (nv.x * fastest) / Math.hypot(nv.x, nv.z), y: 0, z: (nv.z * fastest) / Math.hypot(nv.x, nv.z) }, true);
    race.speed = Math.max(0, nv.x * Math.sin(after.yaw) + nv.z * Math.cos(after.yaw));
    const lost = Math.max(0, speed - race.speed);
    if (hitKind && (hitKind !== "wall" || lost > 2)) {
      race.lastHit = { with: hitKind, lost, at: race.seconds };
      events.push(lost > speed * 0.3 ? "crash" : "hit");
    }

    race.seconds += dt;
    race.timeLeft = Math.max(0, race.timeLeft - dt);
    if (after.z >= LEVEL.checkpoints[race.nextCheckpoint]) {
      race.nextCheckpoint += 1;
      race.timeLeft += param("checkpointSeconds");
      events.push("checkpoint");
    }
    if (after.z >= LEVEL.length) {
      race.phase = "finished";
      events.push("win");
    } else if (race.timeLeft <= 0) {
      race.phase = "out_of_time";
      events.push("fail");
    }
    return events;
  }

  /** Puts the car somewhere, driving straight ahead: for tests, and for trying one moment of the race again. */
  function placeCar(x, z, speed = 0) {
    car.setTranslation({ x, y: 0, z }, true);
    car.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    car.setLinvel({ x: 0, y: 0, z: speed }, true);
    race.phase = "racing";
  }

  reset();
  return { race, reset, step, carPose, trafficPoses, placeCar, free };
}
