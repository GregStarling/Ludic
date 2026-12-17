/** Matching of project files. Paths use / on every system. */

import path from "node:path";

export const slashed = (file) => file.split(path.sep).join("/");

/** The parts of Ludic that a game carries. They follow Ludic's rules, not the game's. */
export const isLudicFile = (rel) => /(^|\/)(ludic-(runtime|sfx)\.js|LudicBridge(\.(gd|cs|[A-Za-z]+\.cs|tscn|uplugin))?)(\/|$)/.test(slashed(rel));

/** "levels/forest" covers everything in that folder. A * stands for any part of one name, and ** for any folders. */
export function covers(place, file) {
  const clean = place.replace(/^\.\//, "").replace(/\/+$/, "");
  const pattern = clean
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*\/|\*\*|\*/g, (stars) => ({ "**/": "(.*/)?", "**": ".*" })[stars] ?? "[^/]*");
  return new RegExp(`^${pattern}(/|$)`, "i").test(file);
}
