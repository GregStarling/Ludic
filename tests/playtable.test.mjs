import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { MCP_TOOLS } from "../src/mcp.mjs";
import { addVersion, lookAtVersion, recommendVersion, startOptions } from "../src/options.mjs";
import { playSteps } from "../src/play-host.mjs";
import { checkScopeCreep } from "../src/probe.mjs";
import { runProjectSimulation } from "../src/project-sim.mjs";
import { scaffoldToy } from "../src/scaffold.mjs";
import { advanceStage, checkDrift, initProject, loadState } from "../src/state.mjs";
import { createStudioServer } from "../src/studio.mjs";
import { loadTuningConfig, validateTuningConfig } from "../src/tuning.mjs";
import { runXray } from "../src/xray.mjs";
import { maya, writeTestBar } from "./people.mjs";

const CLI = path.resolve("bin", "ludic.mjs");

function tmpDir(t, prefix = "ludic-playtable-") {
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

test("all 5 curated web starter kits scaffold cleanly with 3 distinct A/B/C variants and pass headless bot sim", async (t) => {
  for (const template of ["web-canvas", "web-top-down", "web-physics-toy", "web-tactical-grid", "web-3d"]) {
    const dir = tmpDir(t, `ludic-kit-${template}-`);
    const res = scaffoldToy(dir, { template, name: `Test ${template}` });
    assert.equal(res.template, template);
    assert.ok(fs.existsSync(path.join(dir, "rules.mjs")));
    assert.ok(fs.existsSync(path.join(dir, "sim.mjs")));
    assert.ok(fs.existsSync(path.join(dir, "index.html")));
    const gameSrc = fs.readFileSync(path.join(dir, "game.js"), "utf8");
    assert.match(gameSrc, /ludic\.runGame\(/, `${template} game.js must call ludic.runGame`);
    assert.doesNotMatch(gameSrc, /connectPlay/, `${template} game.js must not reference non-existent connectPlay`);

    const { config } = loadTuningConfig(path.join(dir, "ludic", "ludic.tuning.json"));
    assert.equal(validateTuningConfig(config).valid, true, template);
    const variants = Object.keys(config.variants || {});
    assert.deepEqual(variants, ["A", "B", "C"], template);
    const serialized = new Set(variants.map((v) => JSON.stringify(config.variants[v])));
    assert.equal(serialized.size, 3, `${template} variants A/B/C must be distinct`);

    const sim = await runProjectSimulation(path.join(dir, "sim.mjs"), { dir, runsPerPersona: 2, maxSteps: 120, seed: 7 });
    assert.ok(sim.personas.greedy, `${template} greedy persona ran`);
  }
});

test("ludic new creates a progressive Stage 4 toy workspace with zero upfront production bloat and clean drift check", (t) => {
  const dir = tmpDir(t, "ludic-new-");
  const res = spawnSync(process.execPath, [CLI, "new", "--dir", dir, "--name", "Pond Toy", "--template", "web-physics-toy", "--platform", "browser", "--taste-declined", "test project"], { encoding: "utf8", env: { ...process.env, LUDIC_TASTE: path.join(dir, "..", `${path.basename(dir)}-taste.json`) } });
  assert.equal(res.status, 0, res.stderr);
  const state = loadState(dir);
  assert.equal(state.lifecycle.current_stage, 4);
  assert.equal(state.project.progressive, true);
  assert.ok(fs.existsSync(path.join(dir, "ludic", "VISION.md")));
  assert.equal(fs.existsSync(path.join(dir, "ludic", "ART.md")), false);
  assert.equal(fs.existsSync(path.join(dir, "ludic", "BUDGET.json")), false);
  assert.equal(checkDrift(dir).clean, true);

  // Adding premature menu/shop files in Stage 4 without a Bar triggers bar_graduation nudge
  fs.writeFileSync(path.join(dir, "shop-menu.js"), "export const battlePass = true;\n");
  const scope = checkScopeCreep(dir);
  assert.ok(scope.warnings.some((w) => w.category === "bar_graduation"));

  // Progressive init materializes DESIGN.md when advancing to Stage 5 and ART.md/STYLE.json/BUDGET.json at Stage 8
  const progDir = tmpDir(t, "ludic-prog-adv-");
  initProject(progDir, { name: "Prog", scale: "lightweight", progressive: true, stage: 1 });
  assert.equal(fs.existsSync(path.join(progDir, "ludic", "DESIGN.md")), false);
  assert.equal(checkDrift(progDir).clean, true);
  for (const s of [1, 2, 3]) advanceStage(progDir, { override: true, rationale: "fast forward" });
  assert.equal(loadState(progDir).lifecycle.current_stage, 4);
  assert.equal(checkDrift(progDir).warnings.some((w) => /Bar for great/.test(w)), false);
  writeTestBar(progDir, { returns: undefined });
  advanceStage(progDir, { override: true, rationale: "enter loop" });
  assert.equal(loadState(progDir).lifecycle.current_stage, 5);
  assert.equal(fs.existsSync(path.join(progDir, "ludic", "DESIGN.md")), true);
  assert.equal(fs.existsSync(path.join(progDir, "ludic", "ART.md")), false);
  assert.equal(checkDrift(progDir).clean, true);
});

test("Door B: ludic xray and Studio Tier-0 Playtable leave an existing uninitialized game byte-for-byte untouched", async (t) => {
  const dir = tmpDir(t, "ludic-xray-");
  fs.cpSync(path.resolve("tests/fixtures/existing-undocumented-game"), dir, { recursive: true });
  const before = snapshotTree(dir);

  const report = runXray(dir);
  assert.equal(report.read_only, true);
  assert.equal(report.mode, "existing_audit");
  assert.equal(report.tier, 0);
  assert.equal(report.human_proof.validated, false);

  const cliRes = spawnSync(process.execPath, [CLI, "xray", "--dir", dir], { encoding: "utf8" });
  assert.equal(cliRes.status, 0, cliRes.stderr);
  assert.equal(JSON.parse(cliRes.stdout).mode, "existing_audit");

  // Default keepLive=true must STILL write zero files in Door B read-only existing game mode
  const srv = createStudioServer({ projectDir: dir, port: 0, gamePort: 0, host: "127.0.0.1" });
  const { url } = await srv.start();
  t.after(() => srv.stop());
  const ptRes = await fetch(`${url}/api/playtable`);
  assert.equal(ptRes.status, 200);
  const pt = await ptRes.json();
  assert.equal(pt.xray.mode, "existing_audit");
  assert.equal(pt.xray.tier, 0);

  // Incoming telemetry + snapshot stay in memory and write nothing; bundle ingest is refused
  const telRes = await fetch(`${url}/api/telemetry`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      session_id: "SES-XRAY-1",
      event: { type: "attempt_start", t_ms: 10 },
      snapshot: { label: "fail", t_ms: 20, state: { x: 1 } },
    }),
  });
  assert.equal(telRes.status, 200);
  const ingestRes = await fetch(`${url}/api/playtests/ingest`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: url },
    body: JSON.stringify({ bundle: { schema_version: "1.2.0", source: "human", game: "X", sessions: [] } }),
  });
  assert.equal(ingestRes.status, 403);

  assert.deepEqual(snapshotTree(dir), before, "Door B X-Ray must never write files to target repo even under live telemetry/uploads");
});

test("Studio-native human confirmation enforces same-origin, RAM proof, non-headless, trusted click, and deliberate phrases — and MCP exposes zero confirm tools", async (t) => {
  // Zero confirmation tools in MCP
  const confirmMcp = MCP_TOOLS.filter((tool) => /confirm|override|spend_cap|taste_pick/i.test(tool.name));
  assert.deepEqual(confirmMcp, []);

  const dir = tmpDir(t, "ludic-confirm-");
  const tasteHome = tmpDir(t, "ludic-taste-home-");
  const oldTaste = process.env.LUDIC_TASTE;
  process.env.LUDIC_TASTE = path.join(tasteHome, "taste.json");
  t.after(() => {
    if (oldTaste === undefined) delete process.env.LUDIC_TASTE;
    else process.env.LUDIC_TASTE = oldTaste;
  });

  initProject(dir, { name: "Confirm Game", stage: 4, progressive: true, scale: "lightweight" });
  scaffoldToy(dir, { template: "web-top-down", name: "Confirm Game", force: true });

  const srv = createStudioServer({ projectDir: dir, port: 0, gamePort: 0, host: "127.0.0.1", keepLive: false });
  const { url } = await srv.start();
  t.after(() => srv.stop());

  const html = await (await fetch(`${url}/`)).text();
  assert.match(html, /data-theme="daylight"/);
  assert.doesNotMatch(html, /window\.prompt\s*\(/);
  const scriptText = html.match(/<script>([\s\S]*?)<\/script>/)?.[1] || "";
  assert.doesNotThrow(() => new vm.Script(scriptText), "studio/index.html JS compiles cleanly");

  const proof = html.match(/<meta name="ludic-human-proof" content="([^"]+)"/)?.[1];
  assert.ok(proof && proof.length >= 20, "Studio injects ephemeral RAM human proof into HTML only");

  // Playtable JSON API must never leak humanProof
  const ptText = await (await fetch(`${url}/api/playtable`)).text();
  assert.equal(ptText.includes(proof), false);

  const post = (endpoint, body, extraHeaders = {}) =>
    fetch(`${url}${endpoint}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: url,
        "Sec-Fetch-Site": "same-origin",
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X) Safari/605.1.15",
        "X-Ludic-Human-Proof": proof,
        ...extraHeaders,
      },
      body: JSON.stringify(body),
    });

  // Blocked without same-origin fetch metadata
  assert.equal((await post("/api/tasting/pick", { variant: "B", trusted_click: true, webdriver: false, confirm_name: "Greg" }, { "Sec-Fetch-Site": "cross-site" })).status, 403);
  // Blocked with headless browser UA
  assert.equal((await post("/api/tasting/pick", { variant: "B", trusted_click: true, webdriver: false, confirm_name: "Greg" }, { "User-Agent": "HeadlessChrome/120.0" })).status, 403);
  // Blocked with wrong proof
  assert.equal((await post("/api/tasting/pick", { variant: "B", trusted_click: true, webdriver: false, confirm_name: "Greg" }, { "X-Ludic-Human-Proof": "forged" })).status, 403);
  // Blocked with webdriver=true, omitted webdriver, or trusted_click=false
  assert.equal((await post("/api/tasting/pick", { variant: "B", trusted_click: false, webdriver: false, confirm_name: "Greg" })).status, 403);
  assert.equal((await post("/api/tasting/pick", { variant: "B", trusted_click: true, webdriver: true, confirm_name: "Greg" })).status, 403);
  assert.equal((await post("/api/tasting/pick", { variant: "B", trusted_click: true, confirm_name: "Greg" })).status, 403);

  // Succeeds with genuine Studio confirmation: promotes variant B + confirms taste entry
  const pickRes = await post("/api/tasting/pick", {
    variant: "B",
    reason: "Heavy dash hitstop felt super punchy",
    trusted_click: true,
    webdriver: false,
    confirm_name: "Greg",
  });
  assert.equal(pickRes.status, 200, await pickRes.clone().text());
  const pickBody = await pickRes.json();
  assert.equal(pickBody.confirmed.via, "studio");
  assert.equal(pickBody.taste.entry.confirmed.via, "studio");

  // Save a playtest note, confirm it in Studio, then confirm S04-C4 human_only criterion in Studio
  const noteRes = await post("/api/playtests/note", { observer: "Greg", findings: "Testers smiled dashing through lasers." });
  assert.equal(noteRes.status, 200);
  const ptId = (await noteRes.json()).record.id;

  const confirmPtRes = await post("/api/playtests/confirm", { playtest_id: ptId, trusted_click: true, webdriver: false, confirm_name: "Greg" });
  assert.equal(confirmPtRes.status, 200);
  assert.equal((await confirmPtRes.json()).record.confirmed.via, "studio");

  // High-stakes criterion requires deliberate phrase "confirm"
  assert.equal((await post("/api/criteria/confirm", { stage: 4, criterion_id: "S04-C4", ref: ptId, summary: "Fun without rewards", trusted_click: true, webdriver: false, confirm_name: "Greg", confirm_phrase: "wrong" })).status, 400);
  const critOk = await post("/api/criteria/confirm", { stage: 4, criterion_id: "S04-C4", ref: ptId, summary: "Fun without rewards", trusted_click: true, webdriver: false, confirm_name: "Greg", confirm_phrase: "confirm" });
  assert.equal(critOk.status, 200, await critOk.clone().text());
  assert.equal((await critOk.json()).criterion.confirmed.via, "studio");

  // High-stakes spend cap rejects empty/null limit_usd and requires exact dollar phrase
  assert.equal((await post("/api/spend/cap", { limit_usd: "", reason: "Empty", trusted_click: true, webdriver: false, confirm_name: "Greg", confirm_phrase: "$0.00" })).status, 400);
  assert.equal((await post("/api/spend/cap", { limit_usd: null, reason: "Null", trusted_click: true, webdriver: false, confirm_name: "Greg", confirm_phrase: "$0.00" })).status, 400);
  assert.equal((await post("/api/spend/cap", { limit_usd: 5, reason: "Test cap", trusted_click: true, webdriver: false, confirm_name: "Greg", confirm_phrase: "yes" })).status, 400);
  const capOk = await post("/api/spend/cap", { limit_usd: 5, reason: "Test cap", trusted_click: true, webdriver: false, confirm_name: "Greg", confirm_phrase: "$5.00" });
  assert.equal(capOk.status, 200, await capOk.clone().text());
  assert.equal((await capOk.json()).status.cap_micro, 5_000_000);

  // Comparisons route serves raster PNGs only and blocks HTML/SVG XSS and outside symlinks
  const cmpDir = path.join(dir, "ludic", "comparisons", "CMP-TEST-1");
  fs.mkdirSync(cmpDir, { recursive: true });
  fs.writeFileSync(path.join(cmpDir, "compare.html"), "<script>alert(1)</script>");
  fs.writeFileSync(path.join(cmpDir, "vector.svg"), "<svg onload=alert(1)></svg>");
  fs.writeFileSync(path.join(cmpDir, "frame.png"), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const outside = tmpDir(t, "ludic-outside-");
  fs.writeFileSync(path.join(outside, "leak.png"), Buffer.from([137, 80, 78, 71]));
  fs.symlinkSync(outside, path.join(dir, "ludic", "comparisons", "CMP-ESCAPE"));

  assert.equal((await fetch(`${url}/api/comparisons/CMP-TEST-1/compare.html`)).status, 403);
  assert.equal((await fetch(`${url}/api/comparisons/CMP-TEST-1/vector.svg`)).status, 403);
  assert.equal((await fetch(`${url}/api/comparisons/CMP-ESCAPE/leak.png`)).status, 403);
  assert.equal((await fetch(`${url}/api/comparisons/CMP-TEST-1/frame.png`)).status, 200);

  // Recommended options appear in Judge pending_decisions and can be chosen directly in Studio
  const optSet = startOptions(dir, { question: "Dash pacing", about: "feel", atLeast: 2 });
  const shot1 = path.join(dir, "ludic", "moments", "shot1.png");
  const shot2 = path.join(dir, "ludic", "moments", "shot2.png");
  fs.mkdirSync(path.dirname(shot1), { recursive: true });
  fs.writeFileSync(shot1, Buffer.from([137, 80, 78, 71, 1]));
  fs.writeFileSync(shot2, Buffer.from([137, 80, 78, 71, 2]));
  addVersion(dir, optSet.id, { name: "Snappy", idea: "short dash", variant: "A" });
  addVersion(dir, optSet.id, { name: "Heavy", idea: "long dash", variant: "B" });
  lookAtVersion(dir, optSet.id, "V1", { saw: "fast", ref: "ludic/moments/shot1.png" });
  lookAtVersion(dir, optSet.id, "V2", { saw: "punchy", ref: "ludic/moments/shot2.png" });
  recommendVersion(dir, optSet.id, "V2", { why: "Clearest telegraph and landing punch." });

  const ptAfterOpt = await (await fetch(`${url}/api/playtable`)).json();
  const pendingOpt = ptAfterOpt.pending_decisions.find((p) => p.kind === "option" && p.id === optSet.id);
  assert.ok(pendingOpt, "recommended option must appear in pending_decisions");
  assert.equal(pendingOpt.version, "V2");

  const chooseRes = await post("/api/options/choose", {
    option_id: optSet.id,
    version_id: "V2",
    trusted_click: true,
    webdriver: false,
    confirm_name: "Greg",
  });
  assert.equal(chooseRes.status, 200, await chooseRes.clone().text());
  assert.equal((await chooseRes.json()).confirmed.via, "studio");

  // Stage 4 Bar override works via Studio even when no Bar is written yet
  const ovRes = await post("/api/bar/override", {
    reason: "48h jam build",
    trusted_click: true,
    webdriver: false,
    confirm_name: "Greg",
    confirm_phrase: "override",
  });
  assert.equal(ovRes.status, 200, await ovRes.clone().text());
  assert.equal(advanceStage(dir, { override: true, rationale: "jam" }).lifecycle.current_stage, 5);
});

test("all 4 new web starter kits boot and run steps cleanly in a real browser with zero errors", async (t) => {
  const cases = [
    { template: "web-top-down", steps: [{ frames: 20, inputs: { move_x: 1 } }, { frames: 10, inputs: { move_x: 1, dash: 1 } }] },
    { template: "web-physics-toy", steps: [{ frames: 20, inputs: { nudge_x: 1, nudge_y: -1 } }] },
    { template: "web-tactical-grid", steps: [{ frames: 15, inputs: { dx: 1 } }] },
    { template: "web-3d", steps: [{ frames: 30, inputs: { move_x: 1 } }, { frames: 10, inputs: { move_x: 1, jump: 1 } }] },
  ];
  for (const c of cases) {
    const dir = tmpDir(t, `ludic-livekit-${c.template}-`);
    scaffoldToy(dir, { template: c.template, name: c.template });
    const res = await playSteps(dir, { steps: c.steps, look: "none" });
    assert.equal(res.errors?.length || 0, 0, `${c.template} had runtime errors: ${JSON.stringify(res.errors)}`);
    assert.ok(res.steps.length === c.steps.length, `${c.template} ran all steps`);
    assert.ok(res.steps.at(-1).state.x > res.start.state.x, `${c.template} moved player state in browser`);
  }
});

test("ludic ship resolves release build directory under --dir and prepares --store profile cleanly", (t) => {
  const dir = tmpDir(t, "ludic-ship-");
  const created = spawnSync(process.execPath, [CLI, "new", "--dir", dir, "--name", "Ship Toy", "--template", "web-canvas", "--platform", "browser", "--taste-declined", "test project"], { encoding: "utf8", env: { ...process.env, LUDIC_TASTE: path.join(dir, "..", `${path.basename(dir)}-taste.json`) } });
  assert.equal(created.status, 0, created.stderr);
  const res = spawnSync(process.execPath, [CLI, "ship", "--dir", dir, "--store", "itch"], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stderr);
  const payload = JSON.parse(res.stdout);
  assert.equal(payload.build.passed, true);
  assert.equal(payload.release_check.status, "passed");
  assert.equal(payload.store.store, "itch");
  assert.ok(fs.existsSync(path.join(dir, "ludic", "release", "itch.md")));
});
