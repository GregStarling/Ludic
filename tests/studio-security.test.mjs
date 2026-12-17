import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createStudioServer } from "../src/studio.mjs";
import { gameFileRefusal, parseServeOptions } from "../src/studio-guard.mjs";

async function startStudio(t, options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-guard-"));
  fs.mkdirSync(path.join(dir, "ludic"));
  fs.writeFileSync(path.join(dir, "index.html"), "<p>game</p>");
  fs.writeFileSync(path.join(dir, ".env"), "PRIVATE=1");
  const srv = createStudioServer({ projectDir: dir, port: 0, gamePort: 0, ...options });
  const started = await srv.start();
  t.after(async () => {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const gamePort = Number(new URL(started.gameUrl).port);
  const to = (port) => (method, url, headers = {}, body = "") =>
    new Promise((resolve, reject) => {
      // Studio closes an idle connection after 5 seconds, and on a busy computer this test can pause for longer.
      const req = http.request({ host: "127.0.0.1", port, method, path: url, headers, agent: false }, (res) => {
        let text = "";
        res.on("data", (c) => (text += c)).on("end", () => resolve({ status: res.statusCode, headers: res.headers, text }));
      });
      req.on("error", reject);
      req.end(body);
    });
  return { dir, send: to(started.port), play: to(gamePort), gameOrigin: `http://127.0.0.1:${gamePort}`, own: `http://127.0.0.1:${started.port}`, matrix: path.join(dir, "ludic", "interaction-matrix.json"), started };
}

const JSON_TYPE = { "Content-Type": "application/json" };
const EMPTY = JSON.stringify({ mechanics: [], cells: {} });
const BODY = JSON.stringify({ mechanics: ["Jump"], cells: {} });

const serves = (file, serve = []) => gameFileRefusal(file, parseServeOptions(serve)) === null;

test("changes from another site are refused and write nothing", async (t) => {
  const { send, own, matrix } = await startStudio(t);
  const attempts = [
    { "Content-Type": "text/plain", Origin: "https://evil.example" },
    { ...JSON_TYPE, Origin: "https://evil.example" },
    { ...JSON_TYPE, Origin: "http://localhost:5173" },
    { ...JSON_TYPE, Origin: "null" },
    { ...JSON_TYPE },
    { "Content-Type": "text/plain", Origin: own },
    { ...JSON_TYPE, Origin: "http://evil.example", Host: "evil.example" },
  ];
  for (const headers of attempts) {
    const res = await send("POST", "/api/matrix", headers, BODY);
    assert.ok([403, 415].includes(res.status), JSON.stringify(headers));
    assert.equal(fs.existsSync(matrix), false);
  }
  assert.equal((await send("OPTIONS", "/api/matrix", { Origin: "https://evil.example" })).status, 403);
  assert.equal((await send("POST", "/api/matrix", { ...JSON_TYPE, Origin: own, "If-Match": '"none"' }, BODY)).status, 200);
  assert.ok(fs.existsSync(matrix));
});

test("a look-alike address cannot read project records", async (t) => {
  const { send } = await startStudio(t);
  assert.equal((await send("GET", "/api/state", { Host: "evil.example" })).status, 403);
  assert.equal((await send("GET", "/api/state")).status, 200);
});

test("play data is accepted from engines and named game addresses only", async (t) => {
  const { send } = await startStudio(t, { gameOrigins: ["http://localhost:5173/"] });
  const event = JSON.stringify({ event: { type: "attempt_start", t_ms: 1 } });
  const post = (headers) => send("POST", "/api/telemetry", { ...JSON_TYPE, ...headers }, event);
  assert.equal((await post({})).status, 200);
  const game = await post({ Origin: "http://localhost:5173" });
  assert.equal(game.status, 200);
  assert.equal(game.headers["access-control-allow-origin"], "http://localhost:5173");
  assert.equal((await post({ Origin: "http://localhost:9999" })).status, 403);
  assert.equal((await post({ "Sec-Fetch-Site": "cross-site" })).status, 403);
  assert.equal((await send("POST", "/api/matrix", { ...JSON_TYPE, Origin: "http://localhost:5173" }, BODY)).status, 403);
  assert.equal((await send("GET", "/api/state", { Origin: "http://localhost:5173" })).headers["access-control-allow-origin"], undefined);
});

test("only game files are served", async (t) => {
  const { dir, play: send } = await startStudio(t);
  fs.mkdirSync(path.join(dir, ".git"));
  fs.writeFileSync(path.join(dir, ".git", "config.json"), "{}");
  fs.writeFileSync(path.join(dir, "ludic", "STATE.json"), "{}");
  fs.writeFileSync(path.join(dir, "ludic", "ludic.tuning.json"), "{}");
  fs.symlinkSync(path.join(dir, ".env"), path.join(dir, "hero.png"));
  fs.symlinkSync(os.tmpdir(), path.join(dir, "outside"));
  fs.writeFileSync(path.join(os.tmpdir(), `${path.basename(dir)}.json`), "{}");
  t.after(() => fs.rmSync(path.join(os.tmpdir(), `${path.basename(dir)}.json`), { force: true }));
  for (const file of [".env", "%2eenv", ".git/config.json", "ludic/STATE.json", "LUDIC/state.json", "hero.png", `outside/${path.basename(dir)}.json`]) {
    const res = await send("GET", `/game/${file}`);
    assert.ok([403, 404].includes(res.status), `${file}: ${res.status}`);
    assert.equal(res.text.includes("PRIVATE"), false);
  }
  assert.equal((await send("GET", "/game/")).status, 200);
  assert.equal((await send("GET", "/game/ludic/ludic.tuning.json")).status, 200);

  for (const ok of [
    "game.js", "art/hero.glb", "node_modules/three/three.module.js", "node_modules/.pnpm/three@1/three.js", "sounds/jump.ogg",
    "levels/1.ldtk", "levels/secret-room.json", "levels/token-hunt.json", "data/password_puzzle.json",
    "Build/g.data.unityweb", "Build/g.wasm.br", "Build/g.framework.js.gz", "archive/a.arcd0", "archive/game0.arcd", "archive/game0.projectc", "archive/game0.dmanifest", "archive/game.public.der0",
    "env.hdr", "textures/env/px.jpg", "assets/secrets/door.png", "assets/auth.png", "src/env.js", "src/auth.js", "fx/a.efkefc", "aa/x.bundle",
    "src/ludic/ludic-runtime.js", "dist/ludic/ludic.tuning.json", "img/hero.png_", "level.xml",
  ]) {
    assert.equal(serves(ok), true, ok);
  }
  for (const no of [
    "server.pem", "google-service-account.json", "notes.md", "save.sqlite", "a\\.env", "", "secrets/prod.json", "credentials/aws.json",
    "secrets.js", "server/credentials.js", "config/api-keys.json", "apikey.json", "auth.json", "env.json", "x-firebase-adminsdk-abc.json",
    "accessKeys.csv", "rootkey.csv", "token.json", "aws_secret_access_key.txt", "github-token.txt", "id_rsa.txt", "recovery-codes.txt",
    "ludic/playtests/a.txt", "sub/ludic/STATE.json", ".pnpm/x.js", "dump.sql.gz",
  ]) {
    assert.equal(serves(no), false, no);
  }
});

test("other devices need confirmation and the token", async (t) => {
  assert.throws(() => createStudioServer({ host: "0.0.0.0" }), /--allow-remote/);
  const { send, started } = await startStudio(t, { host: "0.0.0.0", allowRemote: true });
  assert.equal((await send("GET", "/api/state")).status, 401);
  assert.equal((await send("GET", "/api/state", { "X-Ludic-Token": "wrong" })).status, 401);
  assert.equal((await send("POST", "/api/telemetry", JSON_TYPE, "{}")).status, 401);
  const opened = await send("GET", `/${started.openUrls[0].split("/").pop()}`);
  assert.equal(opened.status, 200);
  assert.equal(opened.headers["set-cookie"][0].includes(started.token), false);
  assert.match(opened.headers["set-cookie"][0], /HttpOnly; SameSite=Strict/);
  assert.equal((await send("GET", "/api/state", { Cookie: opened.headers["set-cookie"][0].split(";")[0] })).status, 200);
});

test("links out of the project are refused for reading and writing", async (t) => {
  const { dir, send, own } = await startStudio(t);
  const outside = path.join(os.tmpdir(), `${path.basename(dir)}-outside.json`);
  fs.writeFileSync(outside, '{"mine":"VICTIM"}');
  t.after(() => fs.rmSync(outside, { force: true }));
  for (const name of ["interaction-matrix.json", "ludic.tuning.json", "PLAYTESTS.md", "dangling.json"]) {
    const link = path.join(dir, "ludic", name);
    fs.symlinkSync(name === "dangling.json" ? `${outside}.new` : outside, link);
    const read = await send("GET", "/api/matrix");
    const write = await send("POST", "/api/matrix", { ...JSON_TYPE, Origin: own, "If-Match": '"none"' }, BODY);
    assert.equal(read.status, 400, name);
    assert.equal(write.status, 400, name);
    assert.equal(read.text.includes("VICTIM"), false);
    fs.rmSync(link);
  }
  assert.equal(fs.readFileSync(outside, "utf8"), '{"mine":"VICTIM"}');
  assert.equal(fs.existsSync(`${outside}.new`), false);
});

test("saving over a newer change is refused", async (t) => {
  const { send, own, matrix } = await startStudio(t);
  const save = (etag, body) => send("POST", "/api/matrix", { ...JSON_TYPE, Origin: own, ...(etag ? { "If-Match": etag } : {}) }, body);
  const loaded = (await send("GET", "/api/matrix")).headers.etag;
  const first = await save(loaded, BODY);
  assert.equal(first.status, 200);
  assert.equal((await save(loaded, EMPTY)).status, 409);
  assert.equal((await save(null, EMPTY)).status, 409);
  assert.equal(JSON.parse(fs.readFileSync(matrix, "utf8")).mechanics[0], "Jump");
  assert.equal((await save(first.headers.etag, BODY)).status, 200);
});

test("private keys under ordinary names, and unusable play data, are refused", async (t) => {
  const { dir, send, play } = await startStudio(t, { serve: [".lvl", "data/level1", "data/secrets.json"] });
  fs.writeFileSync(path.join(dir, "gcp.json"), '{"private_key": "abc"}');
  fs.writeFileSync(path.join(dir, "KEY.JSON"), '{"private_key": "abc"}');
  fs.writeFileSync(path.join(dir, "notes.txt"), `-----BEGIN RSA PRIVATE KEY-----\n${"Ab1+".repeat(16)}\n`);
  fs.writeFileSync(path.join(dir, "reader.js"), "const START = '-----BEGIN PRIVATE KEY-----'; export const isKey = (t) => t.startsWith(START);");
  fs.writeFileSync(path.join(dir, "data.gz"), "x");
  fs.writeFileSync(path.join(dir, "one.lvl"), "level");
  fs.mkdirSync(path.join(dir, "data"));
  fs.writeFileSync(path.join(dir, "data", "level1"), "x");
  fs.writeFileSync(path.join(dir, "data", "secrets.json"), "{}");
  fs.writeFileSync(path.join(dir, "sw.js"), "");
  fs.writeFileSync(path.join(dir, "g.wasm.br"), "x");
  assert.equal((await play("GET", "/game/gcp.json")).status, 403);
  for (const bad of ["KEY.JSON", "notes.txt"]) assert.equal((await play("GET", `/game/${bad}`)).status, 403, bad);
  for (const ok of ["one.lvl", "data/level1", "data/secrets.json", "sw.js", "reader.js"]) assert.equal((await play("GET", `/game/${ok}`)).status, 200, ok);
  assert.equal((await play("GET", "/game/data.gz")).headers["content-encoding"], undefined);
  const packed = await play("GET", "/game/g.wasm.br");
  assert.equal(packed.headers["content-encoding"], "br");
  assert.equal(packed.headers["content-type"], "application/wasm");
  assert.equal((await send("POST", "/api/telemetry", JSON_TYPE, '{"events":[null]}')).status, 400);
  assert.equal((await send("GET", "/api/telemetry")).status, 200);
});

test("a busy project makes Studio wait briefly, not freeze", async (t) => {
  const { dir, send, own } = await startStudio(t);
  fs.writeFileSync(path.join(dir, "ludic", ".state.lock"), JSON.stringify({ pid: process.pid, host: os.hostname(), id: "x" }));
  const started = Date.now();
  const res = await send("POST", "/api/matrix", { ...JSON_TYPE, Origin: own, "If-Match": '"none"' }, BODY);
  assert.equal(res.status, 400);
  assert.match(res.text, /Nothing was saved/);
  assert.ok(Date.now() - started < 5_000);
});

test("promoting over a newer change is refused, and a shared or locked record does not stop Studio", { skip: process.platform === "win32" }, async (t) => {
  const { dir, send, own } = await startStudio(t);
  const post = (url, body, etag) => send("POST", url, { ...JSON_TYPE, Origin: own, "If-Match": etag }, JSON.stringify(body));
  await post("/api/tuning", { init: true }, '"none"');
  const loaded = (await send("GET", "/api/tuning")).headers.etag;
  const file = path.join(dir, "ludic", "ludic.tuning.json");
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace('"default": 320', '"default": 330'));
  const before = fs.readFileSync(file, "utf8");
  assert.equal((await post("/api/tuning/promote", { variant: "A" }, loaded)).status, 409);
  assert.equal(fs.readFileSync(file, "utf8"), before);

  fs.symlinkSync("someone@computer.123", path.join(dir, "ludic", ".#DECISIONS.md"));
  assert.equal((await send("GET", "/api/state")).status, 200);
  const shared = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-shared-"));
  t.after(() => fs.rmSync(shared, { recursive: true, force: true }));
  const state = path.join(dir, "ludic", "STATE.json");
  if (fs.existsSync(state)) fs.renameSync(state, path.join(shared, "STATE.json"));
  else fs.writeFileSync(path.join(shared, "STATE.json"), "{}");
  fs.symlinkSync(path.join(shared, "STATE.json"), state);
  assert.match((await send("GET", "/api/state")).text, /--shared-state/);
  const sharing = createStudioServer({ projectDir: dir, port: 0, gamePort: 0, sharedState: true });
  const { url } = await sharing.start();
  t.after(() => sharing.stop());
  assert.doesNotMatch(await (await fetch(`${url}/api/state`)).text(), /--shared-state|links outside/);
});

test("live play data keeps bots apart, survives many snapshots and names refused games", async (t) => {
  const { send } = await startStudio(t);
  const telemetry = (body, headers = {}) => send("POST", "/api/telemetry", { ...JSON_TYPE, ...headers }, JSON.stringify(body));
  await telemetry({ session_id: "B", source: "bot", event: { type: "attempt_start", t_ms: 1 } });
  assert.equal(JSON.parse((await send("GET", "/api/telemetry")).text).live_bundle.source, "bot");
  const snapshot = "x".repeat(1_500_000);
  for (let i = 0; i < 40; i++) await telemetry({ session_id: "H", snapshot });
  assert.equal((await telemetry({ session_id: "H", event: { type: "attempt_start", t_ms: 1 } })).status, 200);
  assert.equal((await telemetry({ event: { type: "attempt_fail", cause: { toString: 1 } } })).status, 400);
  assert.equal((await telemetry({ event: { type: "x" } }, { Origin: "http://localhost:4373" })).status, 403);
  const data = JSON.parse((await send("GET", "/api/telemetry")).text);
  assert.equal(data.live_bundle.source, "unverified");
  assert.deepEqual(data.live_bundle.sessions.map((s) => s.session_id), ["H"]);
  assert.deepEqual(data.refused_games, ["http://localhost:4373"]);
  assert.equal((await send("POST", "/api/matrix", { ...JSON_TYPE, Origin: "http://127.0.0.1" }, "{}")).status, 403);
});

test("a game can reach its own files and send play data, but not Studio or another project", async (t) => {
  const { dir, send, play, own, gameOrigin, matrix } = await startStudio(t);
  fs.writeFileSync(path.join(dir, "sw.js"), "self.mine = 1");
  const event = JSON.stringify({ event: { type: "attempt_start", t_ms: 1 } });
  for (const url of ["/api/state", "/api/telemetry", "/api/tuning", "/"]) assert.equal((await play("GET", url)).status, 404, url);
  assert.equal((await play("POST", "/api/matrix", { ...JSON_TYPE, Origin: gameOrigin, "If-Match": '"none"' }, BODY)).status, 404);
  assert.equal((await send("POST", "/api/matrix", { ...JSON_TYPE, Origin: gameOrigin, "If-Match": '"none"' }, BODY)).status, 403);
  assert.equal(fs.existsSync(matrix), false);
  assert.equal((await send("GET", "/api/state", { Origin: gameOrigin })).headers["access-control-allow-origin"], undefined);
  assert.equal((await play("POST", "/api/telemetry", { ...JSON_TYPE, Origin: gameOrigin }, event)).status, 200);
  assert.equal((await play("POST", "/api/telemetry", { ...JSON_TYPE, Origin: "https://evil.example" }, event)).status, 403);
  assert.equal((await send("POST", "/api/telemetry", { ...JSON_TYPE, Origin: gameOrigin }, event)).status, 200);
  assert.equal((await play("GET", "/game/", { Host: "evil.example" })).status, 403);
  assert.match((await play("GET", "/game/")).headers["content-security-policy"], new RegExp(own));

  // A worker from the game stays at the game's address. One that an older Studio allowed removes itself.
  assert.equal((await play("GET", "/game/sw.js", { "Service-Worker": "script" })).text, "self.mine = 1");
  assert.match((await send("GET", "/game/sw.js", { "Service-Worker": "script" })).text, /unregister/);
  const moved = await send("GET", "/game/index.html?x=1");
  assert.deepEqual([moved.status, moved.headers.location], [307, `${gameOrigin}/game/index.html?x=1`]);

  const ports = [];
  for (const projectDir of [dir, dir, os.tmpdir()]) {
    const studio = createStudioServer({ projectDir, port: 0 });
    ports.push(new URL((await studio.start()).gameUrl).port);
    await studio.stop();
  }
  assert.equal(ports[0], ports[1]);
  assert.notEqual(ports[0], ports[2]);
});

test("a page left open from another project cannot save here", async (t) => {
  const { send, own, matrix } = await startStudio(t);
  const save = (id) => send("POST", "/api/matrix", { ...JSON_TYPE, Origin: own, "If-Match": '"none"', "X-Ludic-Project": id }, BODY);
  const { project_id: id } = JSON.parse((await send("GET", "/api/state")).text);
  assert.equal((await save("another")).status, 409);
  assert.equal(fs.existsSync(matrix), false);
  assert.equal((await save(id)).status, 200);
});

test("damaged records are named and explained", async (t) => {
  const { dir, send, matrix } = await startStudio(t);
  const { initProject } = await import("../src/state.mjs");
  initProject(dir, { name: "Toy" });
  const file = path.join(dir, "ludic", "STATE.json");
  const good = JSON.parse(fs.readFileSync(file, "utf8"));
  const shown = async (url = "/api/state") => JSON.parse((await send("GET", url)).text).error || "";
  for (const change of [(s) => delete s.lifecycle, (s) => delete s.handoff, (s) => (s.lifecycle.current_stage = 99)]) {
    const bad = structuredClone(good);
    change(bad);
    fs.writeFileSync(file, JSON.stringify(bad));
    assert.match(await shown(), /^ludic\/STATE\.json is damaged: /);
  }
  fs.rmSync(file);
  assert.match(await shown(), /STATE\.json is missing, but the other project records are there/);
  fs.writeFileSync(matrix, "null");
  assert.match(await shown("/api/matrix"), /interaction-matrix\.json must hold/);
  fs.writeFileSync(path.join(dir, "ludic", "ludic.tuning.json"), "{bad");
  assert.match(await shown("/api/tuning"), /ludic\.tuning\.json is not valid JSON/);
  fs.mkdirSync(path.join(dir, "ludic", "playtests"), { recursive: true });
  fs.writeFileSync(path.join(dir, "ludic", "playtests", "PT-1.json"), "{bad");
  const { archived } = JSON.parse((await send("GET", "/api/telemetry")).text);
  assert.equal(archived[0].file, "PT-1.json");
  assert.ok(archived[0].error);
});

test("advice for a refused file works, and keeps what was already allowed", () => {
  const follow = (file, given = []) => {
    const advice = gameFileRefusal(file, parseServeOptions(given));
    const values = [...advice.matchAll(/--serve "([^"]*)"/g)].map((m) => m[1]);
    assert.deepEqual(values.slice(0, given.length), given);
    assert.equal(serves(file, values), true, advice);
  };
  follow("game.unx");
  follow("audiogroup1.dat", [".unx"]);
  follow("lev,el");
  follow("data/a,b", [".dat"]);
  follow("secrets.js");
  assert.equal(serves("a.unx", [".unx,.dat"]) && serves("a.dat", [".unx,.dat"]), true);
  assert.equal(serves("src/ludic/levels.json"), true);
});

test("copies and other spellings of private names are refused, and game data is not", () => {
  for (const no of [
    "rootkey (1).csv", "credentials (1).json", "Credentials - Copy (2).json", "credentials copy 2.json", "Copy of credentials.json", "my passwords.txt",
    "my secrets/a.json", "env.txt", "env (1).json", "env-prod.json", "env-2.json", "prod.env.txt", "auth.txt", "token (1).json", "github-tokens.json",
    "accessTokens.json", "serviceAccountKey.json", "client_secret_1.apps.googleusercontent.com.json", "secrets-2.js", "new_user_credentials.csv",
    "passwords2.txt", "id_rsa copy.txt", "credentials.json.gz",
  ]) {
    assert.equal(serves(no), false, no);
  }
  for (const ok of [
    "keys.json", "tokens.json", "token-2.json", "hero-token-2.json", "secret-level.json", "secret-level (1).json", "password-door.png", "password-door.json",
    "level (1).json", "level-2.json", "boss-key.json", "env2.json", "envmap.json", "credits.json", "author.json", "copy.json", "(1).json", "config.json",
  ]) {
    assert.equal(serves(ok), true, ok);
  }
  assert.equal(serves("secrets.yaml", [".yaml"]), false);
  assert.equal(serves("level.yaml", [".yaml"]), true);
});

test("keys inside files are refused whatever the file is called, and Studio shows why", async (t) => {
  const { dir, send, play } = await startStudio(t, { serve: ["allowed.json"] });
  // Put together here, so that no scanner takes this test for a leak.
  const token = ["ghp", "a1B2".repeat(9)].join("_");
  const files = {
    "keys.json": JSON.stringify({ stripe: ["sk", "live", "a1B2".repeat(6)].join("_") }),
    "page.html": token,
    "end.txt": " ".repeat(3 * 1024 * 1024 - 20) + token,
    "windows.txt": Buffer.from("﻿" + token, "utf16le"),
    "cookies.txt": "# Netscape HTTP Cookie File\n",
  };
  for (const [name, text] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), text);
    assert.equal((await play("GET", "/game/" + name)).status, 403, name);
  }
  const fine = { "allowed.json": token, "bindings.json": '{"jump":"Space"}', "firebase.js": "const apiKey = 'AIza" + "a1B2".repeat(9) + "'", "aws.js": "AKIAIOSFODNN7EXAMPLE", "art.png": Buffer.concat([Buffer.from([0x89, 0, 1]), Buffer.from(token)]) };
  for (const [name, text] of Object.entries(fine)) {
    fs.writeFileSync(path.join(dir, name), text);
    assert.equal((await play("GET", "/game/" + name)).status, 200, name);
  }

  await play("GET", "/game/.env");
  await play("GET", "/game/not-there.json");
  const shown = JSON.parse((await send("GET", "/api/refused-files")).text);
  assert.deepEqual(shown.map((r) => r.file), [...Object.keys(files), ".env"]);
  assert.match(shown[0].reason, /keys\.json seems to hold a private key or an access token.*--serve "allowed\.json" --serve "keys\.json"/);
  for (let i = 0; i < 40; i++) {
    fs.writeFileSync(path.join(dir, i + "x".repeat(200) + ".bad"), "");
    await play("GET", "/game/" + i + "x".repeat(200) + ".bad");
  }
  const many = JSON.parse((await send("GET", "/api/refused-files")).text);
  assert.ok(many.length <= 20 && many.every((r) => r.file.length <= 200));
  assert.equal((await play("GET", "/api/refused-files")).status, 404);
});

test("a game cannot lock people out with cookies", async (t) => {
  const { send, play } = await startStudio(t);
  // Chrome sends up to about 180 cookies of 4 KB.
  const Cookie = Array.from({ length: 180 }, (_, i) => "b" + i + "=" + "x".repeat(4090)).join("; ");
  assert.equal((await send("GET", "/api/state", { Cookie })).status, 200);
  assert.equal((await play("GET", "/game/", { Cookie })).status, 200);

  const remote = await startStudio(t, { host: "0.0.0.0", allowRemote: true });
  const opened = await remote.send("GET", "/" + remote.started.openUrls[0].split("/").pop());
  const own = opened.headers["set-cookie"][0].split(";")[0];
  const fake = own.split("=")[0] + "=junk";
  assert.equal((await remote.send("GET", "/api/state", { Cookie: fake + "; " + own })).status, 200);
  assert.equal((await remote.send("GET", "/api/state", { Cookie: fake })).status, 401);
  // When the browser drops the cookie, the open page still has the session.
  const session = opened.text.match(/setItem\("ludic", "([^"]+)"\)/)[1];
  assert.equal((await remote.send("GET", "/api/state", { "X-Ludic-Token": session })).status, 200);
});

test("the private token never reaches the game's address", async (t) => {
  const { send, play, started } = await startStudio(t, { host: "0.0.0.0", allowRemote: true });
  const token = new URL(started.openUrls[0]).searchParams.get("token");
  const first = await send("GET", "/game/index.html?a=%201&token=" + token + "&b=<x>");
  assert.equal(first.status, 200);
  assert.equal(first.text.includes(token), false);
  assert.match(first.text, /url=\/game\/index\.html\?a=%201&#38;b=%3Cx%3E"/);
  const Cookie = first.headers["set-cookie"][0].split(";")[0];
  const moved = await send("GET", "/game/index.html?a=%201&b=x", { Cookie });
  assert.equal(moved.status, 307);
  assert.match(moved.headers.location, /\/game\/index\.html\?a=%201&b=x$/);
  assert.equal((await play("GET", "/game/index.html", { Cookie })).text, "<p>game</p>");

  const direct = await play("GET", "/game/index.html?token=" + token);
  assert.equal(direct.text.includes(token) || direct.text.includes("<p>game</p>") || direct.text.includes("sessionStorage"), false);
  // A game may have a parameter of the same name.
  assert.equal((await play("GET", "/game/index.html?token=level2", { Cookie })).text, "<p>game</p>");
});

test("play data has limits on texts, depth and sessions", async (t) => {
  const { send } = await startStudio(t);
  const telemetry = (body) => send("POST", "/api/telemetry", JSON_TYPE, typeof body === "string" ? body : JSON.stringify(body));
  const event = { type: "x", t_ms: 1 };
  const long = "s".repeat(1_900_000);
  for (const bad of [
    { session_id: long, events: [] }, { tester: long, event }, { tester: "A", tester_confirmed_at: long, source: "human", event },
    { event: { ...event, notes: long } }, { event: { ...event, [long]: 1 } }, { build: { platform: long } }, { tuning: { variant: long, values: {} } },
    '{"event":{"a":' + "[".repeat(500_000) + "]".repeat(500_000) + "}}",
  ]) {
    assert.equal((await telemetry(bad)).status, 400, JSON.stringify(bad).slice(0, 60));
  }
  // Small in text, but very large in memory.
  assert.equal((await telemetry({ events: Array(600_000).fill({}) })).status, 413);
  assert.equal((await telemetry({ snapshot: { state: Array(600_000).fill({}) } })).status, 413);
  assert.deepEqual(JSON.parse((await send("GET", "/api/telemetry")).text).live_bundle.sessions, []);

  for (let i = 0; i < 1_000; i++) assert.equal((await telemetry({ session_id: i + 1, event })).status, 200);
  assert.equal((await telemetry({ session_id: "one too many", event })).status, 413);
  assert.equal((await telemetry({ session_id: 7, event })).status, 200);
});

test("hidden files in the playtest folder are not read", { skip: process.platform === "win32" }, async (t) => {
  const { dir, send } = await startStudio(t);
  const outside = path.join(os.tmpdir(), path.basename(dir) + "-hidden.json");
  fs.writeFileSync(outside, '{"analysis":{"source":"OUTSIDE"}}');
  t.after(() => fs.rmSync(outside, { force: true }));
  fs.mkdirSync(path.join(dir, "ludic", "playtests"));
  fs.symlinkSync(outside, path.join(dir, "ludic", "playtests", ".b.json"));
  const res = await send("GET", "/api/telemetry");
  assert.equal(res.status, 200);
  assert.deepEqual(JSON.parse(res.text).archived, []);
});
