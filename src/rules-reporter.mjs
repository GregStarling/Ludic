/**
 * A node --test reporter for "ludic rules-check": one JSON line per finished test or suite, so Ludic can tell
 * which tests ran, which were skipped, and which failed, without reading human-oriented output. A line marked
 * "started" is written when a test begins, so a test cut short (the file exits mid-run) is never taken as passed.
 */
export default async function* rulesReporter(source) {
  let stderr = "";
  for await (const event of source) {
    if (event.type === "test:stderr") {
      stderr += event.data.message ?? "";
      continue;
    }
    if (event.type === "test:dequeue") {
      const { name, nesting, file } = event.data;
      yield `${JSON.stringify({ ludic_rule_event: true, started: true, name, nesting, file })}\n`;
      continue;
    }
    if (event.type !== "test:pass" && event.type !== "test:fail") continue;
    const { name, nesting, file, skip, todo, details } = event.data;
    const error = details?.error;
    let message = event.type === "test:fail" ? String(error?.cause?.message ?? error?.message ?? "").split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 3).join(" ").slice(0, 300) : undefined;
    // A whole file that failed says only "test failed"; its own error, if any, went to stderr.
    if (message === "test failed" && error?.exitCode != null) {
      const why = stderr.split("\n").map((l) => l.trim()).find((l) => /^\w*Error\b/.test(l));
      message = (why ?? `it exited with code ${error.exitCode}`).slice(0, 300);
    }
    yield `${JSON.stringify({ ludic_rule_event: true, passed: event.type === "test:pass", name, nesting, file, skip: Boolean(skip), todo: Boolean(todo), suite: details?.type === "suite", message })}\n`;
  }
}
