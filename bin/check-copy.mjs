/** Stops with clear advice when files of Ludic itself are missing. It uses nothing from src/, which may be among them. */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let files = ["src/cli.mjs", "src/mcp.mjs", "starter", "handbook", "runtime", "package.json"];
try {
  // An installed copy lists every file it needs.
  files = [...new Set([...files, ...JSON.parse(fs.readFileSync(path.join(root, "installed.json"), "utf8")).files.map(String)])];
} catch {
  // This is a clone of the repository, or an older install.
}
const missing = files.filter((file) => !fs.existsSync(path.join(root, file)));
if (missing.length) {
  const shown = missing.slice(0, 5).join(", ") + (missing.length > 5 ? ` and ${missing.length - 5} more` : "");
  const folder = path.dirname(root);
  const place = folder === os.homedir() ? "--scope user" : `--dir "${folder}"`;
  console.error(`Error: This copy of Ludic is incomplete (missing: ${shown}).`);
  if (path.basename(root) === ".ludic") {
    console.error(`To repair it, get a complete copy from https://github.com/GregStarling/Ludic and run:
  node /path/to/Ludic/bin/ludic.mjs upgrade ${place}
If the project came from someone else, a rule in .gitignore probably left the files out. That command then names the rule.`);
  } else console.error(`Get a complete copy from https://github.com/GregStarling/Ludic.`);
  process.exit(1);
}
