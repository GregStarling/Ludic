/** How well the game ran during recorded play: errors, frame times and input delay. The handbook explains the events in LUDIC-M08. */

import { FRAME_LIMITS_MS } from "../runtime/web/ludic-runtime.js";

const isCount = (n) => Number.isInteger(n) && n >= 0;
const isTime = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0;
const isHistogram = (h) => Array.isArray(h) && h.length === FRAME_LIMITS_MS.length + 1 && h.every(isCount);

/** The limit that this share of the counted times stayed within. Times above the last limit are only known by the worst one. */
function fromHistogram(counts, share, worst) {
  const total = counts.reduce((a, b) => a + b, 0);
  if (!total) return null;
  let left = Math.ceil(total * share);
  const at = counts.findIndex((n) => (left -= n) <= 0);
  return Math.min(FRAME_LIMITS_MS[at] ?? Infinity, worst ?? Infinity);
}

const addUp = (histograms) => histograms.reduce((sum, h) => sum.map((n, i) => n + h[i]), new Array(FRAME_LIMITS_MS.length + 1).fill(0));

/** Null when the play has none of these events, as in files from older versions of Ludic. */
export function summarizeSpeed(sessions) {
  const reports = [];
  const delays = [];
  const errors = new Map();
  let errorCount = 0;
  let unreadable = 0;
  let found = false;
  for (const session of sessions) {
    let seen = 0;
    let counted = 0;
    for (const event of session.events) {
      if (event?.type === "error") {
        found = true;
        seen += 1;
        const key = `${event.message} (${event.where})`;
        const known = errors.get(key) ?? { message: String(event.message ?? "unknown"), where: String(event.where ?? "unknown"), sessions: 0 };
        known.sessions += 1;
        errors.set(key, known);
      } else if (event?.type === "frame_report") {
        found = true;
        if (isCount(event.errors)) counted += event.errors;
        if (!event.frames) continue;
        if (isHistogram(event.histogram) && isTime(event.worst_ms)) reports.push({ ...event, tester: session.tester, session_id: session.session_id });
        else unreadable += 1;
      } else if (event?.type === "input_delay") {
        found = true;
        if (isHistogram(event.histogram)) delays.push(event.histogram);
        else unreadable += 1;
      }
    }
    errorCount += Math.max(seen, counted);
  }
  if (!found) return null;
  const frames = addUp(reports.map((r) => r.histogram));
  const worst = reports.reduce((a, b) => (!a || b.worst_ms > a.worst_ms ? b : a), null);
  const delay = addUp(delays);
  const presses = delay.reduce((a, b) => a + b, 0);
  return {
    frames: frames.reduce((a, b) => a + b, 0),
    p50_ms: fromHistogram(frames, 0.5, worst?.worst_ms),
    p95_ms: fromHistogram(frames, 0.95, worst?.worst_ms),
    p99_ms: fromHistogram(frames, 0.99, worst?.worst_ms),
    long_frames: reports.reduce((sum, r) => sum + (isCount(r.long_frames) ? r.long_frames : 0), 0),
    worst_moment: worst && { ms: worst.worst_ms, at_ms: isTime(worst.worst_at_ms) ? worst.worst_at_ms : null, tester: worst.tester, session_id: worst.session_id },
    errors: errorCount,
    different_errors: [...errors.values()].sort((a, b) => b.sessions - a.sessions).slice(0, 10),
    input_delay: presses ? { presses, p50_ms: fromHistogram(delay, 0.5), p95_ms: fromHistogram(delay, 0.95) } : null,
    ...(unreadable ? { unreadable_reports: unreadable } : {}),
  };
}
