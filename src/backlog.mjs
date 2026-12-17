/** Ideas set aside for later, and what became of them. */

import { getStageDefinition } from "./stages.mjs";
import { updateState } from "./state.mjs";

export const BACKLOG_STATUSES = ["deferred", "promoted", "done", "cut"];
export const PRIORITIES = ["high", "normal", "low"];

const filled = (value) => typeof value === "string" && value.trim() !== "";

/** Checks only the fields that are given. */
function checkItem({ title, priority, status, target_stage }) {
  if (title !== undefined && !filled(title)) throw new Error("A backlog item needs a title that says what it is.");
  if (priority !== undefined && !PRIORITIES.includes(priority)) throw new Error(`Unknown priority "${priority}". Use ${PRIORITIES.join(", ")}.`);
  if (status !== undefined && !BACKLOG_STATUSES.includes(status)) throw new Error(`Unknown status "${status}". Use ${BACKLOG_STATUSES.join(", ")}.`);
  if (target_stage !== undefined) getStageDefinition(target_stage);
}

export function addBacklogItem(projectDir, item) {
  checkItem({ ...item, title: item.title ?? "" });
  return updateState(projectDir, (state) => {
    const record = {
      id: item.id || `BL-${String(state.backlog.length + 1).padStart(3, "0")}`,
      title: item.title.trim(),
      category: item.category || "deferred_feature",
      target_stage: item.target_stage ?? 8,
      priority: item.priority || "normal",
      rationale: item.rationale || "Deferred to protect current stage scope.",
      status: item.status || "deferred",
    };
    state.backlog.push(record);
    return { state, record };
  });
}

/** Changes an item, or says that it was promoted, done or cut. Nothing is deleted, so old decisions can be looked up. */
export function updateBacklogItem(projectDir, id, { reason, ...given } = {}) {
  const changes = Object.fromEntries(Object.entries(given).filter(([, value]) => value !== undefined));
  checkItem(changes);
  if (!Object.keys(changes).length) throw new Error("Say what to change, for example --status done or --priority high.");
  if (changes.status === "cut" && !filled(reason)) throw new Error("Cutting an item needs a --reason, so nobody has to decide it again.");
  if (!id) throw new Error("Say which item, for example: ludic backlog-update BL-001 --status done. The IDs are in ludic/BACKLOG.md.");
  return updateState(projectDir, (state) => {
    const record = state.backlog.find((b) => b.id === id);
    if (!record) throw new Error(`There is no backlog item "${id}". See ludic/BACKLOG.md.`);
    Object.assign(record, changes, { updated_at: new Date().toISOString() });
    if (changes.status) record.status_reason = reason || null;
    return { state, record };
  });
}

/** Older versions of Ludic could save an item without a title. */
export const titleOf = (item) => (filled(item.title) ? item.title : "(no title; add one with ludic backlog-update ID --title TEXT)");

/** Open items first, the most important at the top. */
export function sortBacklog(backlog) {
  const rank = (b) => (b.status === "deferred" ? 0 : 10 * BACKLOG_STATUSES.indexOf(b.status)) + PRIORITIES.indexOf(b.priority || "normal");
  return [...backlog].sort((a, b) => rank(a) - rank(b));
}

/** Items that were set aside until the present stage. */
export const dueBacklog = (state) => sortBacklog(state.backlog).filter((b) => b.status === "deferred" && b.target_stage <= state.lifecycle.current_stage);
