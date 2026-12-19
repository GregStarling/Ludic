/**
 * Rules of the top-down starter: cross the arena to the exit, past two guards on patrol, and dash through the laser
 * fence in front of the exit. They run the same in Node (Ludic's bots and tests, "ludic sim sim.mjs") and in the
 * browser, so this file imports only the physics library: never three.js or the page.
 *
 * Coordinates are metres on the floor: x to the right, z down the screen; y is up and stays 0.
 * Rapier (Apache-2.0) keeps the player out of the walls, sliding along them, and its sensors say when a guard or the
 * laser fence touches the player. A dash makes the player untouchable while it lasts.
 *
 * The three versions in ludic/ludic.tuning.json ask how moving and dashing should feel: A is tight, starting and stopping
 * at once with a short quick dash; B is weighty, slower to turn with a long dash and a long wait for the next;
 * C is slippery, fast but sliding on after you let go.
 */

import RAPIER from "./vendor/rapier/rapier.mjs";

await RAPIER.init();

export const FIXED_DT = 1 / 60;

/** The value of each setting when ludic/ludic.tuning.json has none. Keep these equal to the "default" values there. */
export const DEFAULTS = {
  moveSpeed: 7,
  acceleration: 50,
  deceleration: 50,
  dashSpeed: 20,
  dashFrames: 10,
  dashCooldownFrames: 30,
  guardSpeed: 5,
};

export const LEVEL = {
  width: 36,
  depth: 20,
  start: { x: 4, z: 6 },
  goal: { x: 33, z: 10, r: 1.2 },
  /** Each wall: left x, top z, width w, depth d. */
  walls: [
    { x: 10, z: 0, w: 1, d: 13 },
    { x: 21, z: 7, w: 1, d: 13 },
  ],
  /** Hazards that end the run unless you dash through them. */
  lasers: [{ x: 29, z: 0, w: 0.6, d: 20 }],
  /** Guards walk up and down a line at x, between z from and z to. speed scales guardSpeed. */
  guards: [
    { x: 16, from: 2, to: 18, speed: 1 },
    { x: 25.5, from: 2, to: 18, speed: 0.8 },
  ],
};

const PLAYER_RADIUS = 0.5;
const GUARD_RADIUS = 0.7;

/** An arena. getParam(name, fallback) reads the tuning; in the browser it is ludic.getParam. Call free() when done with it. */
export function createWorld(getParam = (name, fallback) => fallback) {
  const param = (name) => getParam(name, DEFAULTS[name]);
  const player = { x: 0, z: 0, vx: 0, vz: 0, dashing: false, dashHeld: false, faceX: 1, faceZ: 0 };
  const run = { phase: "ready", frames: 0, dashLeft: 0, cooldown: 0 };
  let world = null;
  let body = null;
  let collider = null;
  let guards = [];
  const hazards = new Set(); // collider handles that end the run

  function free() {
    world?.free();
    world = null;
  }

  /** Where each guard is at a frame of the run: they walk back and forth on the game's own clock. */
  function guardZ(guard, frames) {
    const length = guard.to - guard.from;
    const walked = (frames * FIXED_DT * param("guardSpeed") * guard.speed) % (2 * length);
    return guard.from + (walked < length ? walked : 2 * length - walked);
  }

  function reset() {
    free();
    world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = FIXED_DT;
    hazards.clear();
    const box = ({ x, z, w, d }) => RAPIER.ColliderDesc.cuboid(w / 2, 1, d / 2).setTranslation(x + w / 2, 0, z + d / 2);
    const { width, depth } = LEVEL;
    for (const wall of [...LEVEL.walls, { x: -1, z: 0, w: 1, d: depth }, { x: width, z: 0, w: 1, d: depth }, { x: 0, z: -1, w: width, d: 1 }, { x: 0, z: depth, w: width, d: 1 }]) {
      world.createCollider(box(wall).setFriction(0));
    }
    for (const laser of LEVEL.lasers) hazards.add(world.createCollider(box(laser).setSensor(true)).handle);
    guards = LEVEL.guards.map((guard) => {
      const guardBody = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(guard.x, 0, guard.from));
      hazards.add(world.createCollider(RAPIER.ColliderDesc.ball(GUARD_RADIUS).setSensor(true), guardBody).handle);
      return { ...guard, body: guardBody, z: guard.from };
    });
    const { x, z } = LEVEL.start;
    body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, 0, z).enabledTranslations(true, false, true).lockRotations());
    collider = world.createCollider(RAPIER.ColliderDesc.ball(PLAYER_RADIUS).setFriction(0).setRestitution(0), body);
    Object.assign(player, { x, z, vx: 0, vz: 0, dashing: false, dashHeld: false, faceX: 1, faceZ: 0 });
    Object.assign(run, { phase: "ready", frames: 0, dashLeft: 0, cooldown: 0 });
  }

  const guardPoses = () => guards.map(({ x, z }) => ({ x, z }));
  const canDash = () => run.cooldown === 0 && run.dashLeft === 0;

  /** Moves the arena on by FIXED_DT. move_x and move_y are -1 to 1 (move_y 1 is down the screen); dash is 1 while held. */
  function step({ move_x = 0, move_y = 0, dash = 0 } = {}) {
    const events = [];
    if (run.phase === "won" || run.phase === "caught") return events;
    if (run.phase === "ready") {
      if (!move_x && !move_y && !dash) return events; // the clock starts with the first move
      run.phase = "playing";
      events.push("start");
    }
    const dt = FIXED_DT;
    const length = Math.hypot(move_x, move_y);
    const dirX = length ? move_x / length : 0;
    const dirZ = length ? move_y / length : 0;
    if (length) Object.assign(player, { faceX: dirX, faceZ: dirZ });

    const v = body.linvel();
    let { x: vx, z: vz } = v;
    const pressed = dash > 0 && !player.dashHeld; // holding the key does not dash again
    player.dashHeld = dash > 0;
    if (pressed && canDash()) {
      run.dashLeft = param("dashFrames");
      run.cooldown = param("dashCooldownFrames");
      events.push("dash");
    }
    if (run.dashLeft > 0) {
      run.dashLeft -= 1;
      vx = player.faceX * param("dashSpeed");
      vz = player.faceZ * param("dashSpeed");
    } else {
      if (run.cooldown > 0) run.cooldown -= 1;
      // Speed up towards where the keys point, or slow down when none are held.
      const wantX = dirX * param("moveSpeed");
      const wantZ = dirZ * param("moveSpeed");
      const change = (length ? param("acceleration") : param("deceleration")) * dt;
      const dx = wantX - vx;
      const dz = wantZ - vz;
      const gap = Math.hypot(dx, dz);
      if (gap <= change) [vx, vz] = [wantX, wantZ];
      else [vx, vz] = [vx + (dx / gap) * change, vz + (dz / gap) * change];
    }
    player.dashing = run.dashLeft > 0;
    body.setLinvel({ x: vx, y: 0, z: vz }, true);

    run.frames += 1;
    for (const guard of guards) {
      guard.z = guardZ(guard, run.frames);
      guard.body.setNextKinematicTranslation({ x: guard.x, y: 0, z: guard.z });
    }
    const wasDashing = player.dashing; // Rapier finds contacts where things stood when the step began
    world.step();

    const at = body.translation();
    const after = body.linvel();
    Object.assign(player, { x: at.x, z: at.z, vx: after.x, vz: after.z });
    let touched = false;
    world.intersectionPairsWith(collider, (other) => {
      if (hazards.has(other.handle)) touched = true;
    });
    if (touched && !wasDashing && !player.dashing) {
      run.phase = "caught";
      events.push("fail");
    } else if (Math.hypot(player.x - LEVEL.goal.x, player.z - LEVEL.goal.z) < LEVEL.goal.r) {
      run.phase = "won";
      events.push("win");
    }
    return events;
  }

  reset();
  return { player, run, reset, step, free, guardPoses, canDash };
}
