/**
 * Folders under ludic/ that hold what testers did: archived play data and pictures of the game.
 * Git leaves them out by default, so they do not travel with the project. The project's own .gitignore is not touched.
 */

import fs from "node:fs";
import path from "node:path";
import { runGit } from "./git.mjs";
import { writeFileAtomic } from "./store.mjs";

export const PRIVATE_FOLDERS = ["playtests", "moments", "comparisons", "spend"];

const RULES = [
  "# What testers did stays on this computer. To share it anyway, use git add -f. Handbook: LUDIC-M12, Testers' privacy.",
  "*",
  "!.gitignore",
  "",
].join("\n");

/** Writes a .gitignore into ludic/<folder> unless one is there already. Returns the folder. */
export function keepOutOfGit(projectDir, folder) {
  const dir = path.join(path.resolve(projectDir), "ludic", folder);
  fs.mkdirSync(dir, { recursive: true });
  const rules = path.join(dir, ".gitignore");
  if (!fs.existsSync(rules)) writeFileAtomic(rules, RULES);
  return dir;
}

/** Which of these project files Git leaves out, so that they exist only on this computer. Empty outside a repository. */
export function notKeptByGit(projectDir, files) {
  if (!files.length) return [];
  try {
    const out = runGit(path.resolve(projectDir), ["check-ignore", "-z", "--stdin"], { input: files.join("\0") + "\0", allow: [1] });
    return out.split("\0").filter(Boolean);
  } catch {
    return [];
  }
}

/** Says why a cited file may be missing: it was kept out of Git on the computer that saved it. */
export function whyMissing(ref) {
  const folder = PRIVATE_FOLDERS.find((name) => ref.startsWith(`ludic/${name}/`));
  return folder ? `${ref} no longer exists. Git leaves ludic/${folder}/ out, so it is only on the computer that saved it` : `${ref} no longer exists`;
}
