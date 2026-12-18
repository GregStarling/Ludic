import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { requirePerson } from "../src/person.mjs";
import { createStudioServer } from "../src/studio.mjs";
import { scaffoldToy } from "../src/scaffold.mjs";
import { initProject } from "../src/state.mjs";

function makeTempDir(prefix = "ludic-studio-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("Ludic Studio serves UI, state/probe/tuning/telemetry APIs, runtime assets, and blocks path traversal", async () => {
  const dir = makeTempDir();
  initProject(dir, { name: "Studio Toy", genre: "action" });
  scaffoldToy(dir, { template: "web-canvas", name: "Studio Toy", force: true });

  const srv = createStudioServer({ projectDir: dir, port: 0, host: "127.0.0.1" });
  const { url } = await srv.start();
  try {
    const htmlRes = await fetch(`${url}/`);
    assert.equal(htmlRes.status, 200);
    assert.ok((await htmlRes.text()).includes("Ludic Studio"));

    const stateRes = await fetch(`${url}/api/state`);
    assert.equal(stateRes.status, 200);
    const stateBody = await stateRes.json();
    assert.equal(stateBody.initialized, true);
    assert.equal(stateBody.has_web_entry, true);

    const probeRes = await fetch(`${url}/api/probe`);
    assert.equal(probeRes.status, 200);
    const probeBody = await probeRes.json();
    assert.equal(probeBody.detected.engine, "web");

    const promptGet = await fetch(`${url}/api/prompt?q=${encodeURIComponent("jumping near ledges feels unfair")}&dimension=2d`);
    assert.equal(promptGet.status, 200);
    const promptBody = await promptGet.json();
    assert.equal(promptBody.context.pulled_from_state, true);
    assert.equal(promptBody.context.genre, "action");
    assert.ok(promptBody.matched_terms.some((t) => t.id === "VOC-001"));
    assert.match(promptBody.prompt_text, /Coyote Time/i);

    const promptPost = await fetch(`${url}/api/prompt`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: url },
      body: JSON.stringify({ query: "global illumination", dimension: "2d" }),
    });
    assert.equal(promptPost.status, 200);
    const promptPostBody = await promptPost.json();
    assert.ok(promptPostBody.guardrails.length >= 1);

    const tuningGet = await fetch(`${url}/api/tuning`);
    const tuningJson = await tuningGet.json();
    assert.equal(tuningJson.exists, true);
    tuningJson.config.params.moveSpeed.default = 350;
    const tuningPost = await fetch(`${url}/api/tuning`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: url, "If-Match": tuningGet.headers.get("etag") },
      body: JSON.stringify(tuningJson.config),
    });
    assert.equal(tuningPost.status, 200);

    const telPost = await fetch(`${url}/api/telemetry`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        session_id: "SES-LIVE-1",
        tester: "Maya",
        event: { type: "attempt_start", t_ms: 10 },
      }),
    });
    assert.equal(telPost.status, 200);
    assert.equal((await telPost.json()).buffered_events, 1);

    const telGet = await fetch(`${url}/api/telemetry`);
    const telBody = await telGet.json();
    assert.equal(telBody.live_analysis.attempts_started, 1);

    const notePost = await fetch(`${url}/api/playtests/note`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: url },
      body: JSON.stringify({
        observer: "Maya",
        scene: "Room 1",
        inputs: "Jump near ledge",
        expected_experience: "Crisp takeoff",
        observations: ["Missed ledge jump twice by a hair"],
        diagnoses: ["Missing coyote time"],
      }),
    });
    assert.equal(notePost.status, 200);
    const noteBody = await notePost.json();
    assert.equal(noteBody.record.id, "PT-001");

    const taskPost = await fetch(`${url}/api/playtests/task`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: url },
      body: JSON.stringify({ playtest_id: "PT-001", max_attempts: 2 }),
    });
    assert.equal(taskPost.status, 200);
    const taskBody = await taskPost.json();
    assert.equal(taskBody.context.scene, "Room 1");
    assert.equal(taskBody.bounded_contract.max_attempts, 2);
    assert.match(taskBody.task_prompt, /Scoped Playtest Iteration Task \(PT-001\)/);

    // Nobody can confirm a person's decision through Studio, because any program can send it a request.
    assert.throws(() => requirePerson({ name: "Maya", at: new Date().toISOString(), via: "studio" }), /Only a person can do this/);

    const rtRes = await fetch(`${url}/runtime/ludic-runtime.js`);
    assert.equal(rtRes.status, 200);
    assert.ok((await rtRes.text()).includes("createLudicRuntime"));

    const traversalStatus = await new Promise((resolve, reject) => {
      const parsed = new URL(url);
      const req = http.get(
        { host: parsed.hostname, port: parsed.port, path: "/runtime/../../etc/passwd" },
        (res) => {
          res.resume();
          resolve(res.statusCode);
        }
      );
      req.on("error", reject);
    });
    assert.equal(traversalStatus, 403);
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/** Runs the page's own script with just enough of a browser to move a slider. Its requests go to the real Studio. */
async function openLab(url) {
  const html = fs.readFileSync(new URL("../studio/index.html", import.meta.url), "utf8");
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) {
      const listeners = {};
      const el = { dataset: {}, innerHTML: "", textContent: "", classList: { toggle() {} }, addEventListener: (type, fn) => (listeners[type] = fn), fire: (type) => listeners[type]() };
      const found = new Map();
      el.querySelector = (selector) => (selector === "iframe" && el.innerHTML.includes("<iframe") ? found.get("iframe") || found.set("iframe", { loads: 0, set src(v) { this.loads += 1; } }).get("iframe") : null);
      el.querySelectorAll = (selector) =>
        selector !== "input[data-param]" ? [] : [...el.innerHTML.matchAll(/data-param="(\w+)"[^>]* value="([^"]*)"/g)].map(([, param, value]) => Object.assign(element("slider-" + param), { dataset: { param }, value }));
      elements.set(id, el);
    }
    return elements.get(id);
  };
  const posts = [];
  const page = {
    document: { getElementById: element, querySelectorAll: () => [], hidden: true },
    navigator: { serviceWorker: { getRegistrations: async () => [] } },
    location: new URL(url), sessionStorage: { getItem: () => null }, setInterval() {}, URL, Blob, console,
    fetch: async (target, options) => {
      const res = await fetch(url + target, options && { ...options, headers: { ...options.headers, Origin: url } });
      if (options?.body) posts.push(res.status);
      return res;
    },
  };
  const script = html.match(/<script>([\s\S]*)<\/script>/)[1].replace(/^ {4}\(async \(\) => \{/m, "globalThis.ready = $&");
  vm.runInNewContext(script, page);
  await page.ready;
  return { element, posts, choose(variant) { element("edit-variant").onchange({ target: { value: variant } }); } };
}

test("the sliders show and change the value that a new game uses", async (t) => {
  const dir = makeTempDir("ludic-slider-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  scaffoldToy(dir, { template: "web-canvas", name: "Toy" });
  const file = path.join(dir, "ludic", "ludic.tuning.json");
  const speeds = () => {
    const { params, variants, active_variant: active } = JSON.parse(fs.readFileSync(file, "utf8"));
    return { active, normal: params.moveSpeed.default, A: variants.A.moveSpeed, B: variants.B.moveSpeed, inUse: active === "default" ? params.moveSpeed.default : variants[active].moveSpeed };
  };
  const start = speeds();
  assert.equal(start.active, "A");
  assert.notEqual(start.A, start.normal);

  const srv = createStudioServer({ projectDir: dir, port: 0, gamePort: 0 });
  const { url } = await srv.start();
  t.after(() => srv.stop());
  const lab = await openLab(url);
  const move = async (value) => {
    const saved = lab.posts.length;
    Object.assign(lab.element("slider-moveSpeed"), { value: String(value) }).fire("input");
    lab.element("slider-moveSpeed").fire("change");
    for (let i = 0; i < 100 && lab.posts.length === saved; i++) await new Promise((r) => setTimeout(r, 20));
    await new Promise((r) => setTimeout(r, 50));
  };
  assert.match(lab.element("tuning-panel").innerHTML, /The game uses variant A\. Moving a slider saves/);
  assert.equal(lab.element("slider-moveSpeed").value, String(start.A));
  await move(110);
  assert.deepEqual(speeds(), { ...start, A: 110, inUse: 110 });
  assert.equal(lab.element("tab-lab").querySelector("iframe").loads, 1);

  lab.choose("B");
  assert.match(lab.element("tuning-panel").innerHTML, /The game uses variant A, so what you change here does not show/);
  assert.equal(lab.element("slider-moveSpeed").value, String(start.B));
  await move(200);
  assert.deepEqual(speeds(), { ...start, A: 110, B: 200, inUse: 110 });
  await lab.element("use-variant-btn").onclick();
  assert.equal(speeds().inUse, 200);

  lab.choose("default");
  await move(300);
  assert.deepEqual(speeds(), { active: "B", normal: 300, A: 110, B: 200, inUse: 200 });
  assert.ok(lab.posts.every((status) => status === 200));
});
