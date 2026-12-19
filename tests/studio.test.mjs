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

    // Studio confirmations are accepted when made by a verified person in Studio; agent/unknown sources are refused.
    assert.equal(requirePerson({ name: "Maya", at: new Date().toISOString(), via: "studio" }).via, "studio");
    assert.throws(() => requirePerson({ name: "Agent", at: new Date().toISOString(), via: "mcp" }), /Only a person can do this/);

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

/** Runs the Playtable script in a lightweight mock DOM against a real Studio server. */
async function openPlaytable(url) {
  const html = await (await fetch(`${url}/`)).text();
  const proof = html.match(/<meta name="ludic-human-proof" content="([^"]+)"/)?.[1] || "";
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) {
      const listeners = {};
      const el = {
        id,
        dataset: {},
        innerHTML: "",
        textContent: "",
        value: "",
        hidden: false,
        classList: { toggle() {} },
        setAttribute() {},
        getAttribute() { return ""; },
        addEventListener: (type, fn) => (listeners[type] = fn),
        fire: (type, arg) => listeners[type]?.(arg),
        closest: () => null,
      };
      const found = new Map();
      el.querySelector = (selector) => (selector === "iframe" && el.innerHTML.includes("<iframe") ? found.get("iframe") || found.set("iframe", { loads: 0, set src(v) { this.loads += 1; } }).get("iframe") : null);
      el.querySelectorAll = (selector) => {
        if (selector === "input[data-param]") {
          return [...el.innerHTML.matchAll(/data-param="(\w+)"[^>]* value="([^"]*)"/g)].map(([, param, value]) => Object.assign(element("slider-" + param), { dataset: { param }, value }));
        }
        if (selector === ".slot-btn") {
          return [...el.innerHTML.matchAll(/data-slot="(\d+)"/g)].map(([, slot]) => Object.assign(element("slot-" + slot), { dataset: { slot } }));
        }
        return [];
      };
      elements.set(id, el);
    }
    return elements.get(id);
  };
  const posts = [];
  const store = new Map();
  const page = {
    document: {
      documentElement: { setAttribute() {}, getAttribute: () => "daylight" },
      getElementById: element,
      querySelector: (sel) => (sel.includes("ludic-human-proof") ? { content: proof } : null),
      querySelectorAll: () => [],
      hidden: true,
    },
    window: { addEventListener() {}, removeEventListener() {} },
    history: { replaceState() {} },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) },
    navigator: { webdriver: false, serviceWorker: { getRegistrations: async () => [] } },
    location: new URL(url),
    sessionStorage: { getItem: () => null },
    setInterval() {},
    setTimeout,
    clearTimeout,
    URL,
    Blob,
    console,
    fetch: async (target, options) => {
      const res = await fetch(url + target, options && { ...options, headers: { ...options.headers, Origin: url } });
      if (options?.body) posts.push(res.status);
      return res;
    },
  };
  const script = html.match(/<script>([\s\S]*)<\/script>/)[1].replace(/\n {4}boot\(\);/, "\n    globalThis.ready = boot();");
  vm.runInNewContext(script, page);
  await page.ready;
  return { element, posts, page };
}

test("the Playtable sliders show and change the active variant values after revealing blindfold", async (t) => {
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
  const ui = await openPlaytable(url);

  // Starts blindfolded so values stay hidden until revealed
  assert.match(ui.element("rail-controls").innerHTML, /Blindfold Active/);
  ui.element("toggle-blind-btn").onclick();
  await new Promise((r) => setTimeout(r, 80));

  assert.match(ui.element("rail-controls").innerHTML, /Feel Sliders/);
  assert.equal(ui.element("slider-moveSpeed").value, String(start.A));
  const savedBefore = ui.posts.length;
  Object.assign(ui.element("slider-moveSpeed"), { value: "110" }).fire("input");
  ui.element("slider-moveSpeed").fire("change");
  for (let i = 0; i < 100 && ui.posts.length === savedBefore; i++) await new Promise((r) => setTimeout(r, 20));
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(speeds(), { ...start, A: 110, inUse: 110 });
  assert.ok(ui.posts.every((status) => status === 200));
});
