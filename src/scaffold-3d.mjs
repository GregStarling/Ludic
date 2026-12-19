/**
 * Starters built on proven libraries (LUDIC-M20): three.js draws, Rapier does the physics.
 * The template files live in starter/<template>/ as a working game. The libraries live once in starter/vendor/<name>/
 * with their LICENSE, and each new project gets a copy of only the ones its template needs, in its own vendor/ folder.
 * Pages load them through an import map; rules.mjs imports Rapier by its relative path, so Node runs the same rules.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const VENDOR_DIR = path.join(REPO_ROOT, "starter", "vendor");

/** Each template, the folder it is copied from, and the vendored libraries it needs. */
export const VENDORED_STARTERS = {
  "web-3d": { dir: path.join(REPO_ROOT, "starter", "web-3d"), vendor: ["three", "rapier"] },
};

export const VENDORED_TEMPLATES = Object.keys(VENDORED_STARTERS);

/** The name the starter files carry until a project gets its own. */
const STARTER_NAME = "Ludic 3D Toy";

function listFiles(dir, at = "") {
  return fs
    .readdirSync(path.join(dir, at), { withFileTypes: true })
    .filter((e) => !e.name.startsWith("."))
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((e) => (e.isDirectory() ? listFiles(dir, path.join(at, e.name)) : [path.join(at, e.name)]));
}

/** Every file of these vendored libraries, as entries that are copied byte for byte into the project's vendor/ folder. */
export function vendorEntries(libraries) {
  return libraries.flatMap((name) => {
    const from = path.join(VENDOR_DIR, name);
    if (!fs.existsSync(path.join(from, "LICENSE"))) throw new Error(`The vendored library ${name} is missing, or has no LICENSE in starter/vendor/${name}.`);
    return listFiles(from).map((rel) => ({ rel: path.join("vendor", name, rel), from: path.join(from, rel) }));
  });
}

const escapeHtml = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** Puts the project's name where the starter has its own. */
function named(rel, content, name) {
  if (rel === "game.js") return content.replace(`const GAME_NAME = ${JSON.stringify(STARTER_NAME)};`, `const GAME_NAME = ${JSON.stringify(name)};`);
  if (rel === "index.html") return content.replace(`<title>${STARTER_NAME}`, `<title>${escapeHtml(name)}`);
  if (path.basename(rel) === "ludic.tuning.json") return `${JSON.stringify({ ...JSON.parse(content), game: name }, null, 2)}\n`;
  return content;
}

/** The files of a starter on proven libraries, with Ludic's web runtime and the libraries it needs. */
export function buildVendoredEntries(template, name, runtimeJs, sfxJs) {
  const starter = VENDORED_STARTERS[template];
  if (!starter) return null;
  const own = listFiles(starter.dir).map((rel) => ({ rel, content: named(rel, fs.readFileSync(path.join(starter.dir, rel), "utf8"), name) }));
  return [
    ...own,
    { rel: "ludic-runtime.js", content: runtimeJs },
    { rel: "ludic-sfx.js", content: sfxJs },
    { rel: path.join("ludic", "ludic.build.json"), content: '{ "schema_version": "1.0.0", "commit": null }\n' },
    ...vendorEntries(starter.vendor),
  ];
}
