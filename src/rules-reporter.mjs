/**
 * A node --test reporter for "ludic rules-check": one JSON line per finished test or suite, so Ludic can tell
 * which tests ran, which were skipped, and which failed, without reading human-oriented output.
 */
export default async function* rulesReporter(source) {
  for await (const event of source) {
    if (event.type !== "test:pass" && event.type !== "test:fail") continue;
    const { name, nesting, file, skip, todo, details } = event.data;
    const error = details?.error;
    const message = event.type === "test:fail" ? String(error?.cause?.message ?? error?.message ?? "").split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 3).join(" ").slice(0, 300) : undefined;
    yield `${JSON.stringify({ ludic_rule_event: true, passed: event.type === "test:pass", name, nesting, file, skip: Boolean(skip), todo: Boolean(todo), suite: details?.type === "suite", message })}\n`;
  }
}
