import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { commitFlightPrediction, resolveFlightPrediction, summarizeCalibration } from "../src/calibration.mjs";
import { computeGhostReplay } from "../src/ghost-replay.mjs";
import { scaffoldToy } from "../src/scaffold.mjs";
import { initProject } from "../src/state.mjs";
import { createStudioServer } from "../src/studio.mjs";
import { runLiveXray } from "../src/xray.mjs";

function tmpDir(t, prefix = "ludic-p2-") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function snapshotTree(dir) {
  const out = [];
  const walk = (cur) => {
    for (const entry of fs.readdirSync(cur, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(cur, entry.name);
      const rel = path.relative(dir, full);
      if (entry.isDirectory()) {
        out.push(`${rel}/`);
        walk(full);
      } else {
        out.push(`${rel}:${fs.readFileSync(full, "utf8").length}`);
      }
    }
  };
  walk(dir);
  return out;
}

test("Phase 2: Time-Travel Ghost Replay simulates A/B/C counterfactual trajectories across all 4 starter kits", async (t) => {
  for (const template of ["web-canvas", "web-top-down", "web-physics-toy", "web-tactical-grid", "web-3d"]) {
    const dir = tmpDir(t, `ludic-ghost-${template}-`);
    scaffoldToy(dir, { template, name: template });
    const res = await computeGhostReplay(dir);
    assert.equal(res.supported, true, template);
    assert.deepEqual(res.runs.map((r) => r.variant), ["A", "B", "C"], template);
    for (const run of res.runs) {
      assert.ok(run.points.length >= 2, `${template} variant ${run.variant} recorded points`);
    }
  }
});

test("Phase 2: Continuous Taste Calibration commits hashed guesses before blind picks and computes binomial significance", async (t) => {
  const tasteHome = tmpDir(t, "ludic-cal-home-");
  const oldTaste = process.env.LUDIC_TASTE;
  process.env.LUDIC_TASTE = path.join(tasteHome, "taste.json");
  t.after(() => {
    if (oldTaste === undefined) delete process.env.LUDIC_TASTE;
    else process.env.LUDIC_TASTE = oldTaste;
  });

  // 5/5 hits on 3-variant flights => p = (1/3)^5 = 0.0041 <= 0.05 => calibrated
  for (let i = 0; i < 5; i += 1) {
    const commit = commitFlightPrediction({ about: "feel", variants: ["A", "B", "C"], predictedVariant: "B" });
    assert.equal("predicted_variant" in commit, false, "commit must not expose predicted_variant");
    assert.ok(commit.prediction_hash.length === 64);
    const resolved = resolveFlightPrediction(commit.flight_id, "B");
    assert.equal(resolved.hit, true);
    assert.equal(resolved.hash_valid, true);
  }
  const summary = summarizeCalibration();
  assert.equal(summary.total_trials, 5);
  assert.equal(summary.total_hits, 5);
  assert.equal(summary.topics.feel.calibrated, true);
  assert.ok(summary.topics.feel.p_value <= 0.05);

  // End-to-end through Studio /api/calibration/commit + /api/tasting/pick + /api/ghost-replay
  const dir = tmpDir(t, "ludic-cal-studio-");
  initProject(dir, { name: "Cal Toy", stage: 4, progressive: true, scale: "lightweight" });
  scaffoldToy(dir, { template: "web-canvas", name: "Cal Toy", force: true });
  const srv = createStudioServer({ projectDir: dir, port: 0, gamePort: 0, host: "127.0.0.1", keepLive: false });
  const { url } = await srv.start();
  t.after(() => srv.stop());

  const html = await (await fetch(`${url}/`)).text();
  const scriptText = html.match(/<script>([\s\S]*?)<\/script>/)?.[1] || "";
  assert.doesNotThrow(() => new vm.Script(scriptText), "Phase 2 studio/index.html compiles cleanly");
  assert.match(html, /mountFeelPill/);
  assert.match(html, /Ghost Replay/);
  assert.match(html, /Run Live X-Ray/);
  assert.match(html, /AI Taste Calibration/);
  assert.match(html, /blindOrder\.includes\(cfg\.active_variant\)/);
  assert.match(html, /lx\.feel\?\.input_to_motion_frames/);
  assert.match(html, /const ghostHeadline = blindMode/);

  const proof = html.match(/<meta name="ludic-human-proof" content="([^"]+)"/)?.[1];
  const commitRes = await fetch(`${url}/api/calibration/commit`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: url },
    body: JSON.stringify({ about: "feel", variants: ["A", "B", "C"], predicted_variant: "A" }),
  });
  assert.equal(commitRes.status, 200);
  const committed = await commitRes.json();
  assert.equal("predicted_variant" in committed, false);

  const pickRes = await fetch(`${url}/api/tasting/pick`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: url,
      "Sec-Fetch-Site": "same-origin",
      "User-Agent": "Mozilla/5.0 Safari/605.1.15",
      "X-Ludic-Human-Proof": proof,
    },
    body: JSON.stringify({
      variant: "A",
      reason: "Crisp ledge jump",
      flight_id: committed.flight_id,
      trusted_click: true,
      webdriver: false,
      confirm_name: "Greg",
    }),
  });
  assert.equal(pickRes.status, 200, await pickRes.clone().text());
  const pickJson = await pickRes.json();
  assert.equal(pickJson.calibration.hit, true);

  const ghostRes = await fetch(`${url}/api/ghost-replay`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: url },
    body: JSON.stringify({ variants: ["A", "B", "C"] }),
  });
  assert.equal(ghostRes.status, 200);
  assert.equal((await ghostRes.json()).supported, true);
});

test("Phase 2: Live Zero-Write X-Ray captures 4 real PNG screenshots in OS temp and leaves uninstrumented game untouched (even on forget/legacy telemetry)", async (t) => {
  const dir = tmpDir(t, "ludic-livexray-");
  fs.writeFileSync(
    path.join(dir, "index.html"),
    `<!doctype html><html><body style="margin:0;background:#111"><canvas id="c" width="320" height="180"></canvas><script>
      const ctx = document.getElementById("c").getContext("2d");
      let x = 20;
      const draw = () => { ctx.fillStyle = "#111"; ctx.fillRect(0,0,320,180); ctx.fillStyle = "#e85d3f"; ctx.fillRect(x, 70, 30, 30); };
      window.addEventListener("keydown", () => { x += 40; draw(); });
      draw();
    </script></body></html>`
  );
  const before = snapshotTree(dir);

  // Studio /api/xray/live invokes runLiveXray() end-to-end, serves frames from OS temp, blocks traversal, and writes zero files
  const srv = createStudioServer({ projectDir: dir, port: 0, gamePort: 0, host: "127.0.0.1" });
  const { url } = await srv.start();
  t.after(() => srv.stop());

  const apiLive = await fetch(`${url}/api/xray/live`, { method: "POST", headers: { "Content-Type": "application/json", Origin: url }, body: "{}" });
  assert.equal(apiLive.status, 200);
  const apiJson = await apiLive.json();
  assert.equal(apiJson.read_only, true);
  assert.equal(apiJson.live_capture.supported, true);
  assert.equal(apiJson.live_capture.frames.length, 4);
  assert.equal(apiJson.live_capture.errors.length, 0);
  assert.equal(apiJson.live_capture.state_changed, null, "uninstrumented game must report state_changed: null");
  assert.equal("temp_dir" in apiJson.live_capture, false, "temp_dir path must not leak to browser JSON");

  const imgRes = await fetch(`${url}/api/xray/frame/01-start.png`);
  assert.equal(imgRes.status, 200);
  assert.equal((await imgRes.arrayBuffer()).byteLength > 100, true);
  assert.equal((await fetch(`${url}/api/xray/frame/..%2Findex.html`)).status, 404);

  // Legacy plain-text tester + forget: true must still leave target repo byte-for-byte untouched
  await fetch(`${url}/api/telemetry`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session_id: "SES-LEGACY", tester: "Alice", event: { type: "attempt_start", t_ms: 5 } }),
  });
  await fetch(`${url}/api/telemetry`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session_id: "SES-LEGACY", forget: true }),
  });

  assert.deepEqual(snapshotTree(dir), before, "Zero files may be written to target repo during Live X-Ray or read-only audit");
});

test("Phase 2 security & zero-write regressions: Ghost Replay sanitization/symlink guard, instrumented Live X-Ray zero-write + feel frames, and readOnly tuning-values block", async (t) => {
  // 1. Symlinked rules.mjs outside project must be refused
  const outside = tmpDir(t, "ludic-outside-");
  const evilRules = path.join(outside, "evil.mjs");
  fs.writeFileSync(evilRules, "export const LEVEL = {}; export function createState(){ return {}; } export function step(s){ return s; }\n");
  const symDir = tmpDir(t, "ludic-sym-");
  scaffoldToy(symDir, { template: "web-canvas", name: "Sym" });
  fs.unlinkSync(path.join(symDir, "rules.mjs"));
  fs.symlinkSync(evilRules, path.join(symDir, "rules.mjs"));
  await assert.rejects(() => computeGhostReplay(symDir), /links outside this project/i);

  // 2. Malicious string coordinates in LEVEL must be stripped to finite numbers (zero SVG injection)
  const xssDir = tmpDir(t, "ludic-xss-");
  scaffoldToy(xssDir, { template: "web-canvas", name: "XSS" });
  fs.writeFileSync(
    path.join(xssDir, "rules.mjs"),
    `export const LEVEL = {
      width: '800"><script>alert(1)</script>',
      height: 420,
      platforms: [{ x: '0" onload="alert(1)', y: 360, w: 800, h: 60 }],
      goal: { x: 700, y: 200, w: 32, h: 56 }
    };
    export function createWorld() {
      const player = { x: 40, y: 300, w: 24, h: 32 };
      return { player, step() { player.x += 5; return []; } };
    }\n`
  );
  const xssRes = await computeGhostReplay(xssDir);
  assert.equal(xssRes.supported, true);
  assert.equal(typeof xssRes.width, "number");
  assert.equal(xssRes.level.platforms[0].x, 0);
  assert.equal(JSON.stringify(xssRes).includes("<script>"), false);

  // 3. Instrumented Ludic toy (has ludic/ + ludic.tuning.json): runLiveXray writes ZERO files and reports input_to_motion_frames
  const toyDir = tmpDir(t, "ludic-toy-xray-");
  initProject(toyDir, { name: "Toy XRay", stage: 4, progressive: true, scale: "lightweight" });
  scaffoldToy(toyDir, { template: "web-canvas", name: "Toy XRay", force: true });
  const beforeToy = snapshotTree(toyDir);
  const live = await runLiveXray(toyDir);
  try {
    assert.equal(live.live_capture.supported, true);
    assert.equal(live.live_capture.frames.length, 4);
    assert.equal(live.live_capture.state_changed, true);
    assert.equal(typeof live.live_capture.feel?.input_to_motion_frames, "number");
  } finally {
    if (live.live_capture?.temp_dir) fs.rmSync(live.live_capture.temp_dir, { recursive: true, force: true });
  }
  assert.deepEqual(snapshotTree(toyDir), beforeToy, "runLiveXray must write ZERO files even on a full Ludic project with ludic/");

  // 4. Studio started with readOnly: true must block game /api/tuning-values writes
  const roSrv = createStudioServer({ projectDir: toyDir, port: 0, gamePort: 0, host: "127.0.0.1", readOnly: true });
  const { gameUrl } = await roSrv.start();
  t.after(() => roSrv.stop());
  const gameOrigin = new URL(gameUrl).origin;
  const tvRes = await fetch(`${gameOrigin}/api/tuning-values`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: gameOrigin },
    body: JSON.stringify({ variant: "A", values: { jump_velocity: -500 } }),
  });
  assert.equal(tvRes.status, 403);
  assert.deepEqual(snapshotTree(toyDir), beforeToy, "readOnly Studio must leave ludic.tuning.json untouched");
});
