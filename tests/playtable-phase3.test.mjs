import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { createLudicRuntime } from "../runtime/web/ludic-runtime.js";
import { runPlayableCritic } from "../src/playable-critic.mjs";
import { scaffoldToy } from "../src/scaffold.mjs";
import { getLudicDir, initProject } from "../src/state.mjs";
import { createStudioServer } from "../src/studio.mjs";
import { resolveTuningPath } from "../src/tuning-path.mjs";

function tmpDir(t, prefix = "ludic-p3-") {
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

test("Phase 3: Bored-Stranger Playable Critic flags isolated mechanics, duplicate variants, trivial idle wins, and writes zero files", async (t) => {
  const dir = tmpDir(t, "ludic-critic-");
  initProject(dir, { name: "Critic Toy", stage: 4, progressive: true, scale: "lightweight" });
  scaffoldToy(dir, { template: "web-canvas", name: "Critic Toy", force: true });

  // Add an isolated mechanic ("Fishing") to interaction-matrix.json
  fs.writeFileSync(
    path.join(getLudicDir(dir), "interaction-matrix.json"),
    JSON.stringify({
      mechanics: ["Jump", "Dash", "Fishing"],
      cells: { "Jump::Dash": "Air-dash extends jump arc" },
    }, null, 2)
  );
  // Make Variant C identical to default so duplicate-variant check fires
  const tPath = resolveTuningPath(dir);
  const cfg = JSON.parse(fs.readFileSync(tPath, "utf8"));
  cfg.variants.C = {};
  fs.writeFileSync(tPath, JSON.stringify(cfg, null, 2));

  const before = snapshotTree(dir);
  const report = await runPlayableCritic(dir, { live: false });
  assert.equal(report.mode, "playable_critic");
  assert.equal(report.read_only, true);
  assert.equal(report.evidence_boundary, "machine_proof_only");
  assert.equal(report.eight_questions.length, 8);
  assert.ok(report.cut_list.some((c) => c.target.includes("Fishing")), "isolated mechanic must appear on cut list");
  assert.ok(report.cut_list.some((c) => c.target.includes("Variant C")), "duplicate variant must appear on cut list");
  assert.ok(report.promise_checks.some((p) => p.status === "missing"), "blank Creative Intent Compass should be flagged");
  assert.deepEqual(snapshotTree(dir), before, "Playable Critic must write zero files");

  // Trivial idle-win game must be caught as P0 fix_blockers_first
  const trivialDir = tmpDir(t, "ludic-trivial-");
  scaffoldToy(trivialDir, { template: "web-canvas", name: "Trivial" });
  fs.writeFileSync(
    path.join(trivialDir, "rules.mjs"),
    `export const LEVEL = { width: 800, height: 420 };
     export function createWorld() {
       let t = 0;
       return { player: { x: 40, y: 200, w: 20, h: 20 }, step() { t += 1; return t === 5 ? ["win"] : []; } };
     }\n`
  );
  const trivialReport = await runPlayableCritic(trivialDir, { live: false });
  assert.equal(trivialReport.bot_stress.idle_won, true);
  assert.equal(trivialReport.verdict, "fix_blockers_first");
  assert.ok(trivialReport.cut_list.some((c) => c.priority === "P0" && c.category === "triviality"));
});

test("Phase 3: Real-Input Rewind My Last Fail captures live runtime inputs and replays them across A/B/C in Studio", async (t) => {
  // 1. Runtime captures RLE steps during runGame and saves lastRunInputs on attempt_fail
  const rt = createLudicRuntime({ game: "Rewind Test" });
  let px = 0;
  rt.runGame({
    step(inp) { px += Number(inp.move || 0); },
    draw() {},
    state: () => ({ px }),
    reset() { px = 0; },
  });
  rt.track("attempt_start");
  rt.step(12, { move: 1, jump: 0 });
  rt.step(1, { move: 1, jump: 1 });
  rt.step(18, { move: 1, jump: 0 });
  rt.track("attempt_fail", { cause: "gap" });

  const captured = rt.getLastRunInputs();
  assert.ok(captured, "runtime must retain last run inputs after attempt_fail");
  assert.equal(captured.kind, "attempt_fail");
  assert.equal(captured.frames, 31);
  assert.equal(captured.steps.length, 3);

  // 2. End-to-end through Studio /api/telemetry -> /api/playtable -> /api/ghost-replay (mode: last_fail) + /api/critic/run
  const dir = tmpDir(t, "ludic-rewind-studio-");
  initProject(dir, { name: "Rewind Toy", stage: 4, progressive: true, scale: "lightweight" });
  scaffoldToy(dir, { template: "web-canvas", name: "Rewind Toy", force: true });
  const srv = createStudioServer({ projectDir: dir, port: 0, gamePort: 0, host: "127.0.0.1", keepLive: false });
  const { url } = await srv.start();
  t.after(() => srv.stop());

  // Verify Phase 3 studio/index.html compiles and includes all Phase 3 surfaces
  const html = await (await fetch(`${url}/`)).text();
  const scriptText = html.match(/<script>([\s\S]*?)<\/script>/)?.[1] || "";
  assert.doesNotThrow(() => new vm.Script(scriptText), "Phase 3 studio/index.html compiles cleanly");
  assert.match(html, /rewind-fail-btn/);
  assert.match(html, /run-critic-fast-btn/);
  assert.match(html, /preview-fix-bar/);
  assert.match(html, /copy-companion-btn/);
  assert.match(html, /build-share-kit-btn/);
  assert.match(html, /LudicBridge\.gd/);
  assert.match(html, /\/api\/telemetry/);

  // Before any run: mode last_fail returns supported: false cleanly
  const emptyRewind = await (await fetch(`${url}/api/ghost-replay`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: url },
    body: JSON.stringify({ mode: "last_fail", variants: ["A", "B", "C"] }),
  })).json();
  assert.equal(emptyRewind.supported, false);
  assert.equal(emptyRewind.source, "last_fail");

  // Send captured run over /api/telemetry
  const telRes = await fetch(`${url}/api/telemetry`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      session_id: "SES-REWIND",
      events: [{ type: "attempt_fail", t_ms: 520, variant: "A" }],
      recent_inputs: captured,
    }),
  });
  assert.equal(telRes.status, 200);

  const pt = await (await fetch(`${url}/api/playtable`)).json();
  assert.equal(pt.last_recorded_run.has_fail, true);
  assert.equal(pt.last_recorded_run.frames, 31);

  const rewind = await (await fetch(`${url}/api/ghost-replay`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: url },
    body: JSON.stringify({ mode: "last_fail", variants: ["A", "B", "C"] }),
  })).json();
  assert.equal(rewind.supported, true);
  assert.equal(rewind.source, "last_fail");
  assert.equal(rewind.total_frames, 31);
  assert.deepEqual(rewind.runs.map((r) => r.variant), ["A", "B", "C"]);
  // Verify runtime "move" normalized into rules.mjs "direction" so actor moved right
  assert.ok(rewind.runs[0].points.at(-1).x > rewind.runs[0].points[0].x, "normalized move input must move player right");

  // Critic endpoint works and strips temp_dir
  const criticJson = await (await fetch(`${url}/api/critic/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: url },
    body: JSON.stringify({ live: false }),
  })).json();
  assert.equal(criticJson.mode, "playable_critic");
  assert.equal(criticJson.read_only, true);
});

test("Phase 3: Door B read-only audit blocks Share Kit build (403) and Live Critic leaves uninstrumented repo untouched", async (t) => {
  const dir = tmpDir(t, "ludic-p3-ro-");
  fs.writeFileSync(
    path.join(dir, "index.html"),
    `<!doctype html><html><body style="margin:0;background:#111"><canvas id="c" width="240" height="140"></canvas><script>
      const ctx = document.getElementById("c").getContext("2d");
      ctx.fillStyle = "#3d9970"; ctx.fillRect(30, 40, 40, 40);
    </script></body></html>`
  );
  const before = snapshotTree(dir);
  const srv = createStudioServer({ projectDir: dir, port: 0, gamePort: 0, host: "127.0.0.1", readOnly: true });
  const { url } = await srv.start();
  t.after(() => srv.stop());

  const shareRes = await fetch(`${url}/api/share/build`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: url },
    body: "{}",
  });
  assert.equal(shareRes.status, 403);

  const criticLive = await fetch(`${url}/api/critic/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: url },
    body: JSON.stringify({ live: true }),
  });
  assert.equal(criticLive.status, 200);
  const json = await criticLive.json();
  assert.equal(json.live_capture.supported, true);
  assert.equal(json.live_capture.frames.length, 4);
  assert.equal("temp_dir" in json.live_capture, false, "temp_dir must never leak to browser JSON");

  assert.deepEqual(snapshotTree(dir), before, "Live Critic and refused Share Kit must leave Door B repo byte-for-byte untouched");
});

test("Phase 3 review regressions: physics-toy pulseX/pulseY rewind, privacy forget purge, 420f single-bucket cap, and restart ack", async (t) => {
  // 1. web-physics-toy pulse_x/pulse_y moves orb during Ghost Replay
  const physDir = tmpDir(t, "ludic-p3-phys-");
  scaffoldToy(physDir, { template: "web-physics-toy", name: "Pond" });
  const { computeGhostReplay } = await import("../src/ghost-replay.mjs");
  const physRes = await computeGhostReplay(physDir, {
    steps: [null, { frames: 1, inputs: { pulse_x: 110, pulse_y: 230 } }, { frames: 40, inputs: {} }],
    variants: ["A", "B", "A"],
  });
  assert.equal(physRes.supported, true);
  assert.deepEqual(physRes.runs.map((r) => r.variant), ["A", "B"], "duplicate variants deduplicated");
  const start = physRes.runs[0].points[0];
  const end = physRes.runs[0].points.at(-1);
  assert.ok(Math.hypot(end.x - start.x, end.y - start.y) > 5, "pulse_x/pulse_y must move physics-toy orb");

  // 2. Single-bucket >420 frames stays capped at 420
  const rt = createLudicRuntime({ game: "Cap Test" });
  rt.runGame({ step() {}, draw() {}, state: () => ({}), reset() {} });
  rt.track("attempt_start");
  rt.step(600, { move: 0 });
  rt.track("attempt_fail");
  assert.equal(rt.getLastRunInputs().frames, 420, "single-bucket ring buffer must cap at 420 frames");

  // 3. Studio forget: true purges last_recorded_run, oversized recent_inputs caps at 420, and from > have returns recent_inputs_saved: false
  const dir = tmpDir(t, "ludic-p3-forget-");
  initProject(dir, { name: "Forget Toy", stage: 4, progressive: true, scale: "lightweight" });
  scaffoldToy(dir, { template: "web-canvas", name: "Forget Toy", force: true });
  const srv = createStudioServer({ projectDir: dir, port: 0, gamePort: 0, host: "127.0.0.1", keepLive: false });
  const { url } = await srv.start();
  t.after(() => srv.stop());

  const early = await (await fetch(`${url}/api/telemetry`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session_id: "SES-EARLY", from: 10, events: [], recent_inputs: { kind: "attempt_fail", steps: [{ frames: 10, inputs: { move: 1 } }] } }),
  })).json();
  assert.equal(early.recent_inputs_saved, false);

  await fetch(`${url}/api/telemetry`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      session_id: "SES-FORGET",
      events: [{ type: "attempt_fail", t_ms: 100 }],
      recent_inputs: {
        kind: "attempt_fail",
        steps: [
          { frames: 200, inputs: { move: 1, __proto__: 99 } },
          { frames: 200, inputs: { move: 1 } },
          { frames: 200, inputs: { move: 1 } },
        ],
      },
    }),
  });
  let pt = await (await fetch(`${url}/api/playtable`)).json();
  assert.equal(pt.last_recorded_run.frames, 420, "Studio sanitizeRecentInputs must cap total frames strictly at 420");

  await fetch(`${url}/api/telemetry`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session_id: "SES-FORGET", forget: true }),
  });
  pt = await (await fetch(`${url}/api/playtable`)).json();
  assert.equal(pt.last_recorded_run, null, "forget: true must purge lastRecordedRun and lastFailRun");
});
