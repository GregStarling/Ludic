/**
 * A real Studio that is stopped and started again while a game sends to it, as happens when someone restarts it.
 * Afterwards Studio must have the build, the tuning and every event of the game once and in order.
 */

import { createStudioServer } from "../../src/studio.mjs";

const later = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function startRestartingStudio(projectDir) {
  let studio = createStudioServer({ projectDir, port: 0 });
  const { url } = await studio.start();
  const read = async () => (await (await fetch(`${url}/api/telemetry`)).json()).live_bundle.sessions[0];
  let stopped = false;
  let before = null;
  const watching = (async () => {
    while (!stopped && !before) {
      await later(50);
      const session = await read();
      if (session?.build && session.events.length) before = session;
    }
    if (!before) return;
    await studio.stop();
    studio = createStudioServer({ projectDir, port: Number(new URL(url).port) });
    await studio.start();
  })();

  return {
    url: `${url}/api/telemetry`,
    read,
    /** Stops Studio and says what was wrong with what it received. "seen" is an earlier read(), when the session is gone by now. */
    async finish(seen = null) {
      stopped = true;
      await watching;
      const after = before && (seen ?? (await read()));
      await studio.stop();
      if (!before) return ["Studio received no play data with a build"];
      if (!after) return ["Studio received nothing after it was restarted"];
      const counts = after.events.filter((e) => e.type === "test_count").map((e) => e.count);
      return [
        !after.build?.engine && "the build is missing after Studio was restarted",
        !after.tuning.length && "the tuning is missing after Studio was restarted",
        counts.some((n, i) => n !== i + 1) && `events are missing, doubled or out of order: ${counts.join(" ")}`,
        !after.events.some((e) => e.type === "retry_start") && "the time until the next attempt did not arrive",
        counts.at(-1) !== 60 && `the last event did not arrive: ${counts.join(" ")}`,
      ].filter(Boolean);
    },
  };
}
