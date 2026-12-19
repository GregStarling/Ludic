/**
 * Makes a new project ready for checkpoints straight away: the Director saves one before every change (rule 8).
 * A folder outside any Git repository gets one of its own. A folder inside a repository keeps it as it is.
 * Nothing is committed: checkpoints live under refs/ludic/checkpoints and leave the branch alone.
 */

import path from "node:path";
import { saveCheckpoint } from "./checkpoint.mjs";
import { runGit } from "./git.mjs";
import { keepOutOfGit, PRIVATE_FOLDERS } from "./private-folders.mjs";

export const FIRST_CHECKPOINT = "untouched scaffold";

/** Whether the folder is inside a Git repository. Other Git problems, such as an untrusted owner, are thrown. */
function isInRepository(dir) {
  try {
    runGit(dir, ["rev-parse", "--show-prefix"]);
    return true;
  } catch (err) {
    if (/not a git repository/i.test(err.message)) return false;
    throw err;
  }
}

/**
 * Starts Git where needed, keeps what testers did out of it, and saves the first checkpoint.
 * Never throws: a game can be made without Git, and the result says what was not done and why.
 */
export function makeCheckpointReady(projectDir, label = FIRST_CHECKPOINT) {
  const dir = path.resolve(projectDir);
  let started = false;
  try {
    if (!isInRepository(dir)) {
      runGit(dir, ["init", "-q"]);
      started = true;
    }
    // Each private folder carries its own ignore rules, so they hold wherever the project is copied.
    for (const folder of PRIVATE_FOLDERS) keepOutOfGit(dir, folder);
    const { id } = saveCheckpoint(dir, label);
    return { git_started: started, checkpoint: id, label };
  } catch (err) {
    return { git_started: started, checkpoint: null, problem: err.message };
  }
}

/** One line for the person or agent who ran "ludic new". */
export function checkpointReadyNote(result) {
  if (!result.checkpoint) {
    return `No first checkpoint was saved, so "ludic checkpoint" will not work yet: ${result.problem} Install Git or run "git init" in the project, then "ludic checkpoint --label "${FIRST_CHECKPOINT}"".`;
  }
  const where = result.git_started ? "Started a Git repository for the project and saved" : "Saved";
  return `${where} checkpoint ${result.checkpoint} ("${result.label}"). Go back to it any time with "ludic checkpoint-restore ${result.checkpoint}".`;
}
