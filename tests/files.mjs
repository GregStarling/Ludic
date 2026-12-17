import fs from "node:fs";
import path from "node:path";

/** The paths of everything under a folder, seen from it. readdirSync can do this too, but not in Node 20.0 and before 18.17. */
export const namesUnder = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => [e.name, ...(e.isDirectory() ? namesUnder(path.join(dir, e.name)).map((n) => path.join(e.name, n)) : [])]);
