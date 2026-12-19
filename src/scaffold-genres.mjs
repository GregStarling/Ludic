/**
 * Genre starters on the proven browser engines (LUDIC-M20): three.js draws, Rapier's deterministic build runs the physics.
 * Each starter lives as plain files in starter/genres/<template>/. Its rules.mjs and sim.mjs import only Rapier, so
 * Ludic's bots and tests play the same rules in Node that the page plays in the browser.
 * Third-party libraries are copied from starter/vendor/<name>/, with their licence, into the new project's vendor/.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GENRES_DIR = path.join(REPO_ROOT, "starter", "genres");
const VENDOR_DIR = path.join(REPO_ROOT, "starter", "vendor");

/** genre: what "ludic new" records in STATE.json. vendor: the libraries the starter loads. hud: its on-screen readouts. */
export const GENRE_STARTERS = {
  "web-racing": {
    genre: "racing",
    vendor: ["three", "rapier"],
    hud: '<div class="hud left"><span id="time" class="big">0.0</span><span class="small">seconds left</span></div><div class="hud bottom-right"><span id="speed" class="big">0 mph</span></div>',
  },
  "web-platformer": {
    genre: "platformer",
    vendor: ["three", "rapier"],
    hud: '<div class="hud left"><span id="time" class="big">0.0</span><span class="small">seconds</span></div>',
  },
  "web-top-down-3d": {
    genre: "action",
    vendor: ["three", "rapier"],
    hud: '<div class="hud left"><span id="dash" class="small">Dash ready</span></div>',
  },
};

export const GENRE_TEMPLATES = Object.keys(GENRE_STARTERS);

/** Every file below a vendored library's folder, relative to starter/vendor. */
function vendorFiles(name) {
  const walk = (rel) =>
    fs.readdirSync(path.join(VENDOR_DIR, rel), { withFileTypes: true }).flatMap((e) => {
      const child = path.posix.join(rel, e.name);
      return e.isDirectory() ? walk(child) : [child];
    });
  return walk(name);
}

const escapeHtml = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/**
 * The page: scaled to fit Studio's frame at 16:9 without scrolling, with the import map from the shared vendoring
 * contract, and "Starting the engine…" until game.js takes over.
 */
function buildPage(name, hud) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <link rel="icon" href="data:," />
  <title>${escapeHtml(name)}</title>
  <script type="importmap">
    { "imports": { "three": "./vendor/three/build/three.module.js", "three/addons/": "./vendor/three/addons/", "rapier": "./vendor/rapier/rapier.mjs" } }
  </script>
  <style>
    html, body { margin: 0; height: 100%; overflow: hidden; background: #05060d; color: #e5e7eb; font: 14px/1.4 system-ui, sans-serif; }
    body { display: grid; place-items: center; }
    #stage { position: relative; width: min(960px, 100vw, calc((100vh - 30px) * 16 / 9)); aspect-ratio: 16 / 9; overflow: hidden; background: #000; }
    #stage canvas { display: block; width: 100%; height: 100%; }
    .hud { position: absolute; top: 12px; display: flex; flex-direction: column; text-shadow: 0 2px 6px #000; pointer-events: none; }
    .hud.left { left: 16px; }
    .hud.bottom-right { top: auto; bottom: 12px; right: 16px; align-items: flex-end; } /* Ludic's Lab panel sits top right */
    .big { font: 700 32px/1 ui-monospace, monospace; }
    .big.low { color: #f87171; }
    .small { font-size: 12px; color: #cbd5e1; text-transform: uppercase; letter-spacing: 0.08em; }
    #message { position: absolute; inset: 0; display: grid; place-items: center; font: 600 22px/1.3 system-ui, sans-serif; text-align: center; text-shadow: 0 2px 8px #000; pointer-events: none; }
    #status { height: 30px; line-height: 30px; text-align: center; color: #94a3b8; font-size: 13px; }
  </style>
</head>
<body>
  <main>
    <div id="stage">
      ${hud}
      <div id="message">Starting the engine…</div>
    </div>
    <div id="status">Starting the engine…</div>
  </main>
  <script>
    addEventListener("error", (e) => { document.getElementById("message").textContent = "The game could not start: " + e.message; });
  </script>
  <script type="module" src="./game.js"></script>
</body>
</html>
`;
}

/** The files of a new project made from a genre starter, as { rel, content }. */
export function buildGenreEntries(template, name, runtimeJs, sfxJs) {
  const starter = GENRE_STARTERS[template];
  if (!starter) return null;
  const dir = path.join(GENRES_DIR, template);
  const read = (file) => fs.readFileSync(path.join(dir, file), "utf8");
  const inJs = JSON.stringify(String(name)).slice(1, -1);
  const tuning = JSON.parse(read("ludic.tuning.json"));
  tuning.game = String(name);
  return [
    { rel: "ludic/ludic.tuning.json", content: `${JSON.stringify(tuning, null, 2)}\n` },
    { rel: "ludic/drive.json", content: read("drive.json") },
    { rel: "ludic/ludic.build.json", content: '{ "schema_version": "1.0.0", "commit": null }\n' },
    { rel: "ludic-runtime.js", content: runtimeJs },
    { rel: "ludic-sfx.js", content: sfxJs },
    { rel: "rules.mjs", content: read("rules.mjs") },
    { rel: "sim.mjs", content: read("sim.mjs") },
    { rel: "game.js", content: read("game.js").replaceAll("__GAME_NAME__", inJs) },
    { rel: "index.html", content: buildPage(name, starter.hud) },
    ...starter.vendor.flatMap((lib) => vendorFiles(lib).map((rel) => ({ rel: `vendor/${rel}`, content: fs.readFileSync(path.join(VENDOR_DIR, rel)) }))),
  ];
}
