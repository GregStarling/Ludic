/**
 * The content list: what a game will contain, frozen when production starts.
 * After that, new files that no item on the list covers are reported, so scope cannot grow unnoticed.
 */

import fs from "node:fs";
import path from "node:path";
import { covers, isLudicFile, slashed } from "./places.mjs";
import { FEATURES, featuresIn } from "./scope-words.mjs";
import { getLudicDir, updateState } from "./state.mjs";
import { undoOnFailure, withProjectLock, writeJsonAtomic } from "./store.mjs";

export const TIERS = ["must", "should", "cut"];
export const CONTENT_STATUSES = ["planned", "in_progress", "done"];

/** Engines write these beside other files, and documents are not content. */
const NOT_CONTENT = /(\.(meta|import|uid|md|lock|log|sln|csproj)|(^|\/)(package(-lock)?\.json|project\.godot|export_presets\.cfg))$|(^|\/)\.|(^|\/)(ProjectSettings\/|Packages\/[^/]+\.json$)/i;
/** Ludic's own build stamp, tuning file and Unity editor scripts. */
const OWN = /(^|\/)ludic\.(build|tuning)\.json$|^Assets\/Ludic\//;
const isContent = (file) => !NOT_CONTENT.test(file) && !OWN.test(file) && !isLudicFile(file);

const filled = (value) => typeof value === "string" && value.trim() !== "";
const filesPath = (projectDir) => path.join(getLudicDir(projectDir), "content-files.json");

export const emptyContent = () => ({ frozen_at: null, items: [] });
const contentOf = (state) => (state.content ??= emptyContent());

const isCovered = (item, file) => (item.paths || []).some((place) => covers(place, file));

function checkItem({ title, tier, status, paths }) {
  if (title !== undefined && !filled(title)) throw new Error("An item on the content list needs a title.");
  if (tier !== undefined && !TIERS.includes(tier)) throw new Error(`Unknown tier "${tier}". Use ${TIERS.join(", ")}.`);
  if (status !== undefined && !CONTENT_STATUSES.includes(status)) throw new Error(`Unknown status "${status}". Use ${CONTENT_STATUSES.join(", ")}.`);
  for (const place of paths || []) {
    if (path.isAbsolute(place) || place.split(/[\\/]/).includes("..") || !/[^*./\\]/.test(place)) {
      throw new Error(`"${place}" is not a file or folder inside the project, such as levels/forest.`);
    }
  }
}

/** Once the list is frozen, a change of scope is a decision that somebody has to explain. */
function recordScopeChange(state, title, reason) {
  if (!contentOf(state).frozen_at) return;
  if (!filled(reason)) throw new Error("The content list is frozen, so this change of scope needs a --reason.");
  state.decisions.push({
    id: `DEC-${String(state.decisions.length + 1).padStart(3, "0")}`,
    date: new Date().toISOString().slice(0, 10),
    title: "Scope change",
    decision: title,
    rationale: reason,
    status: "accepted",
  });
}

export function addContentItem(projectDir, { title, tier = "should", status = "planned", paths = [], reason, exemplar_ref, variation } = {}) {
  checkItem({ title: title ?? "", tier, status, paths });
  return updateState(projectDir, (state) => {
    const { items } = contentOf(state);
    const record = {
      id: `CT-${String(items.length + 1).padStart(3, "0")}`,
      title: title.trim(),
      tier,
      status,
      paths,
      ...(filled(exemplar_ref) ? { exemplar_ref: exemplar_ref.trim() } : {}),
      ...(filled(variation) ? { variation: variation.trim() } : {}),
    };
    recordScopeChange(state, `Added ${record.id} (${tier}): ${record.title}`, reason);
    items.push(record);
    return { state, record };
  });
}

/** `paths` are added to the ones that the item already has. */
export function updateContentItem(projectDir, id, { paths = [], reason, ...given } = {}) {
  const changes = Object.fromEntries(Object.entries(given).filter(([, value]) => value !== undefined));
  checkItem({ ...changes, paths });
  if (!Object.keys(changes).length && !paths.length) throw new Error("Say what to change, for example --status done or --tier cut.");
  if (!id) throw new Error("Say which item, for example: ludic content-update CT-001 --status done. The IDs are in ludic/CONTENT.md.");
  return updateState(projectDir, (state) => {
    const record = contentOf(state).items.find((item) => item.id === id);
    if (!record) throw new Error(`There is no item "${id}" on the content list. See ludic/CONTENT.md.`);
    const added = paths.filter((place) => !(record.paths || []).includes(place));
    if (changes.tier && changes.tier !== record.tier) recordScopeChange(state, `Moved ${id} from ${record.tier} to ${changes.tier}: ${record.title}`, reason);
    if (changes.title && changes.title !== record.title) recordScopeChange(state, `Renamed ${id} from "${record.title}" to "${changes.title}"`, reason);
    // Saying where an agreed item is happens all the time, so it is recorded but needs no explanation.
    if (added.length) recordScopeChange(state, `${id} (${changes.title ?? record.title}) now also covers ${added.join(", ")}`, reason || "No reason given.");
    if (changes.exemplar_ref !== undefined) changes.exemplar_ref = String(changes.exemplar_ref).trim() || undefined;
    if (changes.variation !== undefined) changes.variation = String(changes.variation).trim() || undefined;
    Object.assign(record, changes, { paths: [...new Set([...(record.paths || []), ...paths])] });
    return { state, record };
  });
}

/** Runs a change that freezes the list. `gameFiles` is every file the game has now, which counts as agreed with what is in it. */
export function freezeWith(projectDir, gameFiles, change) {
  const file = filesPath(projectDir);
  return withProjectLock(projectDir, () =>
    undoOnFailure([file], () => {
      const result = change();
      const files = gameFiles.map(slashed).filter(isContent).sort();
      const features = Object.fromEntries(files.map((f) => [f, featuresIn(f, path.join(projectDir, f)).map((one) => one.name)]).filter(([, found]) => found.length));
      writeJsonAtomic(file, { about: "Files the game had when its content list was frozen, and the large features in them. ludic scope-check compares with it.", files, features });
      return result;
    })
  );
}

/** Accepts the game as it is now as the agreed scope, for a project that joined in production or after a large cleanup. */
export function freezeContent(projectDir, gameFiles, reason) {
  return freezeWith(projectDir, gameFiles, () =>
    updateState(projectDir, (state) => {
      const content = contentOf(state);
      if (!content.items.some((item) => item.tier !== "cut")) throw new Error('The content list is empty. Add what the game will contain with "ludic content --title TEXT --tier must".');
      recordScopeChange(state, "Accepted every file that the game has now as agreed scope", reason);
      content.frozen_at = new Date().toISOString();
      return content;
    })
  );
}

/** New files, named by the highest folder that is new as a whole. */
function groupNewFiles(files, before) {
  const oldFolders = new Set(before.flatMap((f) => f.split("/").slice(0, -1).map((_, i, all) => all.slice(0, i + 1).join("/"))));
  const groups = new Map();
  for (const file of files) {
    const folders = file.split("/").slice(0, -1).map((_, i, all) => all.slice(0, i + 1).join("/"));
    const place = folders.find((f) => !oldFolders.has(f));
    const key = place ? `${place}/` : file;
    groups.set(key, [...(groups.get(key) || []), file]);
  }
  return groups;
}

/** The files that the game had when its list was frozen, or null when that record is missing or damaged. */
function readFrozenFiles(projectDir) {
  try {
    const { files, features = {} } = JSON.parse(fs.readFileSync(filesPath(projectDir), "utf8"));
    return Array.isArray(files) ? { files, features } : null;
  } catch {
    return null;
  }
}

/** For "ludic check": what is wrong with the record of the frozen files, or nothing. */
export const frozenFilesProblem = (projectDir, state) =>
  contentOf(state).frozen_at && !readFrozenFiles(projectDir)
    ? 'ludic/content-files.json is missing or damaged, so new files cannot be noticed. Restore it, or run "ludic content-freeze --reason TEXT".'
    : null;

/** What scope-check says about the content list, given every file that the game has now. */
export function checkContent(projectDir, state, gameFiles) {
  const { frozen_at, items } = contentOf(state);
  const stage = state.lifecycle.current_stage;
  const agreed = items.filter((item) => item.tier !== "cut");
  const now = gameFiles.map(slashed).filter(isContent);
  const notes = [];
  const warnings = [];
  const add = (category, file, match, recommendation) => warnings.push({ category, file, match, stage, recommendation });

  if (stage >= 8 && !frozen_at) {
    add("no_content_list", "ludic/CONTENT.md", "none", 'Production needs an agreed content list. Add items with "ludic content --title TEXT --tier must", then run "ludic content-freeze".');
  }
  const frozen = frozen_at ? readFrozenFiles(projectDir) : null;
  if (frozen_at && !frozen) {
    add("no_content_list", "ludic/content-files.json", "missing or damaged", frozenFilesProblem(projectDir, state));
  } else if (frozen || (stage >= 5 && items.length)) {
    // Before the list is frozen, the items themselves say what is agreed.
    const before = frozen ? frozen.files : now.filter((f) => items.some((item) => isCovered(item, f)));
    const known = new Set(before);
    const unlisted = now.filter((f) => !known.has(f) && !items.some((item) => isCovered(item, f)));
    const later = frozen ? "" : " Everything that the game has when production starts counts as agreed, so decide before then.";
    for (const [place, files] of groupNewFiles(unlisted, before)) {
      add("unlisted_content", place, files.length > 1 ? `${files.length} files, such as ${files[0]}` : files[0], `Nothing on the content list covers this. If it belongs to an item, run "ludic content-update ID --path ${place}". If it is new, decide whether the game needs it, then add it with "ludic content" or move it to the backlog.${later}`);
    }
  } else if (stage >= 5 && stage < 8) {
    notes.push('Files were not compared, because the content list is empty. Start it with "ludic content --title TEXT --tier must --path FILE_OR_FOLDER".');
  }
  for (const item of items) {
    const found = now.filter((f) => isCovered(item, f));
    if (item.tier === "cut" && found.length) add("cut_but_present", found[0], item.id, `${item.id} (${item.title}) was cut, but ${found.length} of its files are still in the game. Remove them, or put it back on the list.`);
    if (item.tier !== "cut" && item.status === "done" && item.paths?.length && !found.length) add("done_but_missing", item.paths[0], item.id, `${item.id} (${item.title}) is marked done, but nothing is at ${item.paths.join(", ")}.`);
  }

  // Advisory exemplar check when scaling content (never breaks existing workflows)
  if (agreed.length >= 3 && state.vertical_slice?.variation_axes?.length) {
    const withoutVariation = agreed.filter((item) => !filled(item.variation));
    if (withoutVariation.length) {
      notes.push(
        `${withoutVariation.length} content item(s) (${withoutVariation.slice(0, 4).map((i) => i.id).join(", ")}) do not note how they meaningfully vary from exemplar "${state.vertical_slice.name}" (use --variation to avoid cosmetic reskins).`
      );
    }
  }

  const done = agreed.filter((item) => item.status === "done");
  /** In the title, or in the path that the item was given: src/achievements is about achievements. */
  const namesFeature = (item, feature) => {
    const { title, code } = FEATURES.find((f) => f.name === feature);
    return title.test(item.title) || (item.paths || []).some((place) => code.test(place) || title.test(place));
  };
  return {
    warnings,
    notes,
    content: {
      frozen_at,
      finished: done.length,
      remaining: agreed.length - done.length,
      by_tier: Object.fromEntries(["must", "should"].map((tier) => {
        const all = agreed.filter((item) => item.tier === tier);
        return [tier, { finished: all.filter((item) => item.status === "done").length, total: all.length }];
      })),
      to_do: agreed.filter((item) => item.status !== "done").map(({ id, title, tier, status }) => ({ id, title, tier, status })),
    },
    /** Whether a large feature in this file was agreed: it was there when the list was frozen, or an item is about it. */
    isAgreed: (file, feature) => {
      const name = slashed(file);
      const about = agreed.filter((item) => isCovered(item, name));
      if (about.some((item) => namesFeature(item, feature))) return true;
      if (!frozen) return about.length > 0;
      if (frozen.files.includes(name)) return (frozen.features[name] || []).includes(feature);
      // An item for exactly this new file was written with the file in mind. One for a whole folder was not.
      return about.some((item) => item.paths.some((place) => place.replace(/^\.\//, "") === name));
    },
  };
}

/** Why a stage cannot be left yet because of the content list. */
export function contentProblem(state) {
  const { frozen_at, items } = contentOf(state);
  const stage = state.lifecycle.current_stage;
  if ([7, 8].includes(stage) && !items.some((item) => item.tier !== "cut")) {
    return { id: "content-list", title: "What the game will contain", reason: 'empty; add items with "ludic content --title TEXT --tier must"' };
  }
  if (stage === 8 && !frozen_at) return { id: "content-list", title: "What the game will contain", reason: 'not agreed yet; run "ludic content-freeze"' };
  const open = items.filter((item) => item.tier === "must" && item.status !== "done");
  if (stage === 8 && open.length) return { id: "content-list", title: "Everything the game must contain", reason: `${open.map((item) => item.id).join(", ")} not done` };
  return null;
}
