/**
 * Rules of the platformer starter: run and jump across ledges and gaps to the flag, seen from the side.
 * They run the same in Node (Ludic's bots and tests, "ludic sim sim.mjs") and in the browser, so this file imports
 * only the physics library: never three.js or the page.
 *
 * Coordinates are metres: x to the right, y up, z towards the camera. The player stays at z = 0.
 * Rapier's character controller (Apache-2.0) keeps the player out of the level and says when they stand on something.
 * How the jump feels is yours, and lives here: coyote time (a jump still works for a few frames after running off an
 * edge), jump buffering (a jump pressed just before landing happens on landing), and a short hop when the key is let go.
 *
 * The three versions in ludic/ludic.tuning.json ask how a jump should feel: A is snappy, quick up and quick down;
 * B is floaty, with a long hang and the most forgiveness; C is heavy, slow to get going, high and hard to steer in the air.
 */

import RAPIER from "./vendor/rapier/rapier.mjs";

await RAPIER.init();

export const FIXED_DT = 1 / 60;

/** The value of each setting when ludic/ludic.tuning.json has none. Keep these equal to the "default" values there. */
export const DEFAULTS = {
  runSpeed: 7.5,
  acceleration: 60,
  airControl: 0.7,
  jumpVelocity: 10.5,
  gravity: 26,
  fallMultiplier: 1.5,
  shortHopMultiplier: 2.5,
  coyoteFrames: 6,
  jumpBufferFrames: 8,
};

export const LEVEL = {
  start: { x: 0, y: 0 }, // y is the top of the ledge the player starts on
  /** Each ledge: left edge x, width w, top surface y, thickness h. */
  ledges: [
    { x: -4, w: 18, y: 0, h: 6 },
    { x: 17, w: 8, y: 0, h: 6 },
    { x: 25, w: 6, y: 1.4, h: 7.4 },
    { x: 34, w: 6, y: 1.4, h: 7.4 },
    { x: 42, w: 6, y: 2.8, h: 8.8 },
    { x: 50, w: 14, y: 0.5, h: 6.5 },
    { x: 67, w: 4, y: 1.6, h: 1 },
    { x: 74, w: 4, y: 2.6, h: 1 },
    { x: 81, w: 16, y: 0, h: 6 },
  ],
  goal: { x: 93, y: 0 },
  fallY: -8,
};

const PLAYER = { radius: 0.35, halfHeight: 0.45 };
const STAND = PLAYER.halfHeight + PLAYER.radius; // from the player's middle to their feet

/** A level. getParam(name, fallback) reads the tuning; in the browser it is ludic.getParam. Call free() when done with it. */
export function createWorld(getParam = (name, fallback) => fallback) {
  const param = (name) => getParam(name, DEFAULTS[name]);
  const player = { x: 0, y: 0, vx: 0, vy: 0, grounded: false, jumpHeld: false };
  const run = { phase: "ready", seconds: 0 };
  let world = null;
  let body = null;
  let collider = null;
  let controller = null;
  let sinceGround = 0; // frames since the player last stood on something
  let buffered = 0; // frames left in which a pressed jump still happens
  let hasJumped = false;

  function free() {
    world?.free();
    world = null;
  }

  function reset() {
    free();
    world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = FIXED_DT;
    for (const { x, w, y, h } of LEVEL.ledges) world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, 1.5).setTranslation(x + w / 2, y - h / 2, 0));
    const { x, y } = LEVEL.start;
    body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y + STAND + 0.01, 0));
    collider = world.createCollider(RAPIER.ColliderDesc.capsule(PLAYER.halfHeight, PLAYER.radius), body);
    controller = world.createCharacterController(0.01);
    controller.enableSnapToGround(0.2);
    world.step(); // the character controller only sees the level after the first step
    Object.assign(player, { x, y: y + STAND + 0.01, vx: 0, vy: 0, grounded: true, jumpHeld: false });
    Object.assign(run, { phase: "ready", seconds: 0 });
    sinceGround = 0;
    buffered = 0;
    hasJumped = false;
  }

  /** Moves the level on by FIXED_DT. move is -1 (left) to 1 (right); jump is 1 while the key is held. Returns what happened. */
  function step({ move = 0, jump = 0 } = {}) {
    const events = [];
    if (run.phase === "won" || run.phase === "fell") return events;
    const pressed = jump > 0 && !player.jumpHeld;
    player.jumpHeld = jump > 0;
    if (run.phase === "ready") {
      if (!move && !pressed) return events; // the clock starts with the first move
      run.phase = "playing";
      events.push("start");
    }
    const dt = FIXED_DT;

    // Running: speed up towards the wanted speed, more slowly in the air.
    const wanted = Math.sign(move) * param("runSpeed");
    const accel = param("acceleration") * (player.grounded ? 1 : param("airControl")) * dt;
    player.vx += Math.max(-accel, Math.min(accel, wanted - player.vx));

    // Jumping: buffered presses, coyote time, and a short hop when the key is let go early.
    if (pressed) buffered = param("jumpBufferFrames") + 1;
    sinceGround = player.grounded ? 0 : sinceGround + 1;
    if (buffered > 0 && !hasJumped && sinceGround <= param("coyoteFrames")) {
      player.vy = param("jumpVelocity");
      buffered = 0;
      hasJumped = true;
      events.push("jump");
    }
    if (buffered > 0) buffered -= 1;
    const gravity = param("gravity") * (player.vy < 0 ? param("fallMultiplier") : player.jumpHeld ? 1 : param("shortHopMultiplier"));
    player.vy -= gravity * dt;

    const wantedMove = { x: player.vx * dt, y: player.vy * dt, z: 0 };
    controller.computeColliderMovement(collider, wantedMove);
    const moved = controller.computedMovement();
    const at = body.translation();
    body.setNextKinematicTranslation({ x: at.x + moved.x, y: at.y + moved.y, z: 0 });
    world.step();

    const wasGrounded = player.grounded;
    player.grounded = controller.computedGrounded();
    if (Math.abs(moved.x) < Math.abs(wantedMove.x) * 0.5) player.vx = moved.x / dt; // ran into a wall
    if (player.vy > 0 && moved.y < wantedMove.y * 0.5) player.vy = 0; // bumped a ceiling
    if (player.grounded) {
      if (player.vy < 0) player.vy = 0;
      if (!wasGrounded) events.push("land");
      hasJumped = false;
    }
    const now = body.translation();
    player.x = now.x;
    player.y = now.y;

    run.seconds += dt;
    if (player.y < LEVEL.fallY) {
      run.phase = "fell";
      events.push("fail");
    } else if (player.x >= LEVEL.goal.x && player.grounded) {
      run.phase = "won";
      events.push("win");
    }
    return events;
  }

  reset();
  return { player, run, reset, step, free, feetY: () => player.y - STAND };
}
