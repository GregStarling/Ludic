/**
 * Versions of the ludic/STATE.json format and the steps between them.
 * To change the format: raise STATE_SCHEMA_VERSION and add one entry to MIGRATIONS.
 */

export const STATE_SCHEMA_VERSION = "1.1.0";

const MIGRATIONS = [
  {
    from: "1.0.0",
    to: "1.1.0",
    note: "Added a list of recorded checks and a content list. Lightweight projects now also review their release (S09-C4). Completed criteria that lack evidence are kept and marked legacy_unverified.",
    apply(state) {
      state.checks = [];
      state.content = { frozen_at: null, items: [] };
      for (const stage of Object.values(state.stages || {})) {
        for (const c of stage.criteria || []) {
          if (c.status === "complete" && !(c.evidence_type && c.summary && c.ref)) c.legacy_unverified = true;
        }
      }
      const last = state.stages?.["9"];
      if (last?.criteria && last.status !== "completed" && !last.criteria.some((c) => c.id === "S09-C4")) {
        last.criteria.push({
          id: "S09-C4", title: "Release readiness review and retrospective schedule prepared", status: "pending", required: true, human_only: false,
          evidence_type: null, observer: null, date: null, summary: null, ref: null,
        });
      }
    },
  },
];

function parseVersion(value) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(value ?? ""));
  return match ? match.slice(1).map(Number) : null;
}

export function compareVersions(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  for (let i = 0; i < 3; i += 1) {
    if (left[i] !== right[i]) return left[i] < right[i] ? -1 : 1;
  }
  return 0;
}

/** Returns "current" or "older"; throws for formats this version of Ludic cannot read safely. */
export function checkStateFormat(state, where = "ludic/STATE.json") {
  const version = state && typeof state === "object" ? state.schema_version : undefined;
  if (!parseVersion(version)) {
    throw new Error(`${where} has no readable schema_version (found ${JSON.stringify(version) ?? "nothing"}). Nothing was changed.`);
  }
  if (compareVersions(version, STATE_SCHEMA_VERSION) > 0) {
    throw new Error(
      `${where} uses format ${version}, which is newer than this version of Ludic understands (${STATE_SCHEMA_VERSION}). ` +
        "Update Ludic, then try again. Nothing was changed."
    );
  }
  return version === STATE_SCHEMA_VERSION ? "current" : "older";
}

/** Returns an upgraded copy; the input is not modified. */
export function migrateState(state, where) {
  checkStateFormat(state, where);
  const next = JSON.parse(JSON.stringify(state));
  const steps = [];
  while (next.schema_version !== STATE_SCHEMA_VERSION) {
    const step = MIGRATIONS.find((m) => m.from === next.schema_version);
    if (!step) {
      throw new Error(`No upgrade path from format ${next.schema_version} to ${STATE_SCHEMA_VERSION}. Nothing was changed.`);
    }
    step.apply(next);
    next.schema_version = step.to;
    steps.push({ from: step.from, to: step.to, note: step.note });
  }
  return { state: next, steps };
}
