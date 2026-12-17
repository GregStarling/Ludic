/** Evaluates a scorecard, names the game version it describes, and saves it when there is a project to save it in. */

import fs from "node:fs";
import { describeBuild } from "./build-info.mjs";
import { evaluateScorecard } from "./scorecard.mjs";
import { addScorecard, getStatePath, isConfirmedPlaytest, loadState } from "./state.mjs";

/** What a score may cite as evidence about people, and the notes that nobody confirmed. Nothing when the records cannot be read; saving then says why. */
export function listPlaytests(projectDir) {
  try {
    const all = loadState(projectDir).playtests;
    return {
      playtests: all.filter(isConfirmedPlaytest).flatMap((pt) => [pt.id, pt.bundle].filter(Boolean)),
      unconfirmed: all.filter((pt) => !isConfirmedPlaytest(pt)).map((pt) => pt.id),
    };
  } catch {
    return { playtests: [], unconfirmed: [] };
  }
}

export function scoreProject(projectDir, input, { save = true } = {}) {
  const hasProject = fs.existsSync(getStatePath(projectDir));
  const result = { ...evaluateScorecard(input, hasProject ? listPlaytests(projectDir) : {}), build: describeBuild(projectDir) };
  if (!save || !hasProject) return { ...result, saved: false };
  try {
    return addScorecard(projectDir, result).record;
  } catch (err) {
    return { ...result, saved: false, not_saved_because: err.message };
  }
}
