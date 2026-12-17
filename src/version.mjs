import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const VERSION_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "VERSION");

export function getLudicVersion() {
  return fs.existsSync(VERSION_PATH) ? fs.readFileSync(VERSION_PATH, "utf8").trim() : "1.0.0";
}
