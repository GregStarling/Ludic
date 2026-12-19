/**
 * The rules of this 3D toy: roll a ball along a floating course, jump the gaps, reach the green beacon.
 * Rapier (vendor/rapier, Apache-2.0) does every contact. These rules decide what a contact means.
 * game.js draws them with three.js, and sim.mjs lets bots and tests play them in Node, so both always agree.
 *
 * Keep everything that decides the outcome here, and nothing that needs a browser: no three.js, no DOM.
 * The same inputs give the same result: a fixed step, no Math.random, no clock, no Math.sin or Math.cos
 * (they can differ between computers), and a reset builds the whole world again in the same order.
 */

import RAPIER from "./vendor/rapier/rapier.mjs";

// Loads Rapier once, before anything runs. Pages show "Starting the engine…" meanwhile.
await RAPIER.init();

export const FIXED_DT = 1 / 60;

/** Studio's ghost replay draws a top-down map: x runs toward the goal, y across the course, 10 units a metre. */
const MAP_SCALE = 10;
const MAP_OFFSET_X = 4;

/** Everything is in metres. Blocks and crates give their centre and half sizes. The course runs along +x. */
export const LEVEL = {
  width: 800,
  height: 240,
  start: { x: 0, y: 0.6, z: 0 },
  ballRadius: 0.5,
  fallY: -6,
  goal: { x: 70, z: 0, radius: 1.6 },
  blocks: [
    { x: 8, y: -0.5, z: 0, hx: 10, hy: 0.5, hz: 4 },
    { x: 25.5, y: -0.5, z: 0, hx: 5, hy: 0.5, hz: 1.6 },
    { x: 39, y: -0.5, z: 0, hx: 6, hy: 0.5, hz: 4 },
    { x: 60.25, y: -0.5, z: 0, hx: 12.75, hy: 0.5, hz: 4 },
  ],
  /** Loose boxes beside the path, for knocking over. */
  crates: [
    { x: 37, y: 0.4, z: -2.6, h: 0.4 },
    { x: 37, y: 0.4, z: 2.6, h: 0.4 },
    { x: 39.5, y: 1.2, z: 2.6, h: 0.4 },
    { x: 39.5, y: 0.4, z: 2.6, h: 0.4 },
  ],
  /**
   * Blocks that slide in from the edges of the last platform and can push a wandering ball off. They move by the
   * rules, not by forces. side is 1 or -1; reach is how far in from the edge they come; the middle line stays clear.
   */
  pushers: [
    { x: 53, y: 0.5, hx: 0.6, hy: 0.5, hz: 1.2, side: 1, reach: 2.2, speed: 1.6, phase: 0 },
    { x: 58, y: 0.5, hx: 0.6, hy: 0.5, hz: 1.2, side: -1, reach: 2.2, speed: 1.6, phase: 0.5 },
  ],
};

/** Where one block ends and the next starts more than half a metre later: the jumps. */
export const GAPS = LEVEL.blocks.slice(0, -1).map((b, i) => ({ from: b.x + b.hx, to: LEVEL.blocks[i + 1].x - LEVEL.blocks[i + 1].hx })).filter((g) => g.to - g.from > 0.5);

const round = (n) => Math.round(n * 1000) / 1000;
/** Math.sqrt gives the same answer everywhere; Math.hypot need not. */
const length = (x, z) => Math.sqrt(x * x + z * z);

export function createWorld(getParam) {
  let world = null;
  let ball = null;
  let ballCollider = null;
  let crates = [];
  let pushers = [];
  let tick = 0;
  let coyoteMs = 0;
  let jumpBufferMs = 0;
  let airFrames = 0;
  let grounded = false;
  let over = null; // "win" or "fail": the world stops until it is reset
  let lastHit = 0;

  /** What Studio, the HUD and bots read. x/y is the top-down map position; the rest is in metres. */
  const player = { x: 0, y: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, speed: 0, grounded: false };

  function build() {
    world?.free();
    world = new RAPIER.World({ x: 0, y: -getParam("gravity", 20), z: 0 });
    world.timestep = FIXED_DT;
    for (const b of LEVEL.blocks) {
      world.createCollider(RAPIER.ColliderDesc.cuboid(b.hx, b.hy, b.hz).setTranslation(b.x, b.y, b.z).setFriction(1));
    }
    const { start, ballRadius } = LEVEL;
    ball = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(start.x, start.y, start.z).setCcdEnabled(true));
    ballCollider = world.createCollider(
      RAPIER.ColliderDesc.ball(ballRadius).setDensity(1).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max),
      ball,
    );
    crates = LEVEL.crates.map((c) => {
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(c.x, c.y, c.z));
      world.createCollider(RAPIER.ColliderDesc.cuboid(c.h, c.h, c.h).setDensity(0.4).setFriction(0.8), body);
      return body;
    });
    pushers = LEVEL.pushers.map((p) => {
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, p.y, pusherZ(p)));
      world.createCollider(RAPIER.ColliderDesc.cuboid(p.hx, p.hy, p.hz).setFriction(0.2), body);
      return body;
    });
  }

  function reset() {
    tick = 0; // first, because the pushers are placed by it
    build();
    coyoteMs = 0;
    jumpBufferMs = 0;
    airFrames = 0;
    grounded = true;
    over = null;
    lastHit = 0;
    readPlayer();
  }

  function readPlayer() {
    const p = ball.translation();
    const v = ball.linvel();
    Object.assign(player, {
      x: round((p.x + MAP_OFFSET_X) * MAP_SCALE),
      y: round(p.z * MAP_SCALE + LEVEL.height / 2),
      px: p.x, py: p.y, pz: p.z, vx: v.x, vy: v.y, vz: v.z,
      speed: length(v.x, v.z),
      grounded,
    });
  }

  /** In and out in a straight line (a triangle wave), so it needs no Math.sin. Returns the pusher's centre across the course. */
  function pusherZ(p) {
    const edge = LEVEL.blocks[LEVEL.blocks.length - 1].hz;
    const cycle = (2 * p.reach) / p.speed;
    const t = (tick * FIXED_DT + p.phase * cycle) % cycle;
    const inward = t < cycle / 2 ? t * p.speed : p.reach - (t - cycle / 2) * p.speed;
    return p.side * (edge + p.hz - inward);
  }

  function isOnGround() {
    const p = ball.translation();
    const ray = new RAPIER.Ray({ x: p.x, y: p.y, z: p.z }, { x: 0, y: -1, z: 0 });
    const hit = world.castRay(ray, LEVEL.ballRadius + 0.12, true, undefined, undefined, undefined, ball);
    return hit !== null;
  }

  /**
   * Moves the game on by one FIXED_DT. dx pushes toward the goal (-1 back, 1 forward), dy across it (-1 left, 1 right),
   * and jump is true on the step where jump was pressed. Returns what happened: any of "jump", "land", "bump", "fail" and "win".
   */
  function step({ dx = 0, dy = 0, jump = false } = {}) {
    const events = [];
    if (over) return events;
    const dt = FIXED_DT;
    tick += 1;

    // Values are read every step, so Studio's sliders and variants change the game while it runs.
    world.gravity = { x: 0, y: -getParam("gravity", 20), z: 0 };
    ballCollider.setRestitution(getParam("bounce", 0.1));
    ballCollider.setFriction(getParam("grip", 0.9));
    ball.setLinearDamping(getParam("rollDrag", 0.4));
    ball.setAngularDamping(0.8);

    LEVEL.pushers.forEach((p, i) => pushers[i].setNextKinematicTranslation({ x: p.x, y: p.y, z: pusherZ(p) }));

    // Coyote time and a jump buffer forgive a jump pressed a moment after leaving an edge, or a moment before landing.
    grounded = isOnGround();
    coyoteMs = grounded ? getParam("coyoteTimeMs", 100) : Math.max(0, coyoteMs - dt * 1000);
    if (jump) jumpBufferMs = getParam("jumpBufferMs", 100);
    else jumpBufferMs = Math.max(0, jumpBufferMs - dt * 1000);

    const mass = ball.mass();
    const before = ball.linvel();
    const push = getParam("rollAccel", 18) * (grounded ? 1 : getParam("airControl", 0.35)) * mass * dt;
    const top = getParam("maxSpeed", 9);
    const ix = Math.sign(dx) && before.x * Math.sign(dx) < top ? Math.sign(dx) * push : 0;
    const iz = Math.sign(dy) && before.z * Math.sign(dy) < top ? Math.sign(dy) * push : 0;
    if (ix || iz) ball.applyImpulse({ x: ix, y: 0, z: iz }, true);

    if (jumpBufferMs > 0 && coyoteMs > 0) {
      const v = ball.linvel();
      ball.setLinvel({ x: v.x, y: getParam("jumpSpeed", 7), z: v.z }, true);
      coyoteMs = 0;
      jumpBufferMs = 0;
      grounded = false;
      events.push("jump");
    }

    const expected = ball.linvel();
    world.step();
    const after = ball.linvel();

    // A hit is how much the contacts changed the ball's speed along the ground in this step. Gravity and landing count for nothing.
    const hit = length(after.x - expected.x, after.z - expected.z);
    if (hit > 2.5 && tick - lastHit > 20) {
      lastHit = tick;
      events.push("bump");
    }

    const nowGrounded = isOnGround();
    if (nowGrounded && !grounded && airFrames > 8) events.push("land");
    airFrames = nowGrounded ? 0 : airFrames + 1;
    grounded = nowGrounded;
    readPlayer();

    const { goal } = LEVEL;
    if (player.py < LEVEL.fallY) {
      over = "fail";
      events.push("fail");
    } else if (length(player.px - goal.x, player.pz - goal.z) < goal.radius && player.py > -0.5) {
      over = "win";
      events.push("win");
    }
    return events;
  }

  /** Positions and rotations of everything that moves, for drawing. Plain numbers, so it needs no three.js. */
  function view() {
    const pose = (body) => ({ p: body.translation(), q: body.rotation() });
    return { ball: pose(ball), crates: crates.map(pose), pushers: pushers.map(pose) };
  }

  /** Frees Rapier's memory. Bots make hundreds of worlds. */
  function dispose() {
    world?.free();
    world = null;
  }

  reset();
  return {
    player,
    reset,
    step,
    view,
    dispose,
    isOver: () => over,
    hasFailed: () => over === "fail",
    canJump: () => !over && (grounded || coyoteMs > FIXED_DT * 1000),
    frame: () => tick,
  };
}
