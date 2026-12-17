import fs from "node:fs";
import path from "node:path";

/** Answers every question in a new project's direction files. `change` gets the rules to set the ones a test is about. */
export function decideStyle(dir, change = () => {}) {
  const ludic = path.join(dir, "ludic");
  const style = JSON.parse(fs.readFileSync(path.join(ludic, "STYLE.json"), "utf8"));
  style.feelings = ["calm"];
  for (const part of ["visual", "audio", "ui"]) {
    for (const [key, value] of Object.entries(style[part])) if (value === null) style[part][key] = "any";
  }
  change(style);
  fs.writeFileSync(path.join(ludic, "STYLE.json"), JSON.stringify(style, null, 2));
  for (const name of ["ART.md", "AUDIO.md", "UI.md"]) {
    const file = path.join(ludic, name);
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace(/^_.+_$/gm, "Decided."));
  }
  return style;
}
