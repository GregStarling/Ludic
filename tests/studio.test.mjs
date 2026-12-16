import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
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

    const tuningGet = await fetch(`${url}/api/tuning`);
    const tuningJson = await tuningGet.json();
    assert.equal(tuningJson.exists, true);
    tuningJson.config.params.moveSpeed.default = 350;
    const tuningPost = await fetch(`${url}/api/tuning`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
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
    assert.equal(telBody.live_analysis.total_attempts, 1);

    const rtRes = await fetch(`${url}/runtime/ludic-runtime.js`);
    assert.equal(rtRes.status, 200);
    assert.ok((await rtRes.text()).includes("createLudicRuntime"));

    const traversalStatus = await new Promise((resolve, reject) => {
      const parsed = new URL(url);
      const req = http.get(
        { host: parsed.hostname, port: parsed.port, path: "/game/../../etc/passwd" },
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
