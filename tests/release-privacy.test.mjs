import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkRelease } from "../src/release-check.mjs";
import { declarePrivacy } from "../src/privacy.mjs";
import { adoptProject } from "../src/state.mjs";
import { maya } from "./people.mjs";

function webRelease(t, files) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ludic-release-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  adoptProject(root, { stage: 9, name: "Toy" });
  const game = path.join(root, "ludic-builds", "1-abc", "game");
  fs.mkdirSync(game, { recursive: true });
  const stamp = { schema_version: "1.0.0", commit: "abc", uncommitted_changes: false, source_tree: "x", number: 1, release: true, capture: false };
  for (const [name, text] of Object.entries({ "index.html": "<p>game</p>", "ludic.build.json": JSON.stringify(stamp), ...files })) fs.writeFileSync(path.join(game, name), text);
  return { root, game };
}

test("a release that sends data to its own server gets a note that asks whether a privacy declaration is needed", (t) => {
  const clean = checkRelease(webRelease(t, { "game.js": "fetch('data/level1.json');\n" }).game);
  assert.equal(clean.status, "passed");
  assert.doesNotMatch(clean.notes.join(" "), /privacy/);

  const cases = {
    'navigator.sendBeacon("https://stats.mygame.example/collect", JSON.stringify({ player: localStorage.id }));': /game\.js sends data with sendBeacon to https:\/\/stats\.mygame\.example\/collect\. /,
    'const ws = new WebSocket("wss://telemetry.mygame.example/live");': /game\.js sends data with new WebSocket to wss:\/\/telemetry\.mygame\.example\/live\. /,
    "navigator.sendBeacon(url, body);": /game\.js sends data with sendBeacon\. /,
  };
  for (const [code, said] of Object.entries(cases)) {
    const res = checkRelease(webRelease(t, { "game.js": code }).game);
    assert.equal(res.status, "passed", code);
    assert.match(res.notes.join(" "), said, code);
    assert.match(res.notes.join(" "), /If it sends anything about players, a person declares it with "ludic privacy-declare/, code);
  }
});

test("a known analytics service loaded from its CDN needs a privacy declaration", (t) => {
  for (const html of ['<script src="https://cdn.amplitude.com/libs/analytics-browser-2.0.0-min.js.gz"></script>', '<script type="module">import * as amplitude from "https://esm.sh/@amplitude/analytics-browser";</script>']) {
    const res = checkRelease(webRelease(t, { "index.html": html }).game);
    assert.equal(res.status, "open", html);
    assert.match(res.open[0].why, /amplitude/i, html);
  }
});

test("a privacy declaration that no person confirmed in a terminal is not accepted", (t) => {
  const { root, game } = webRelease(t, { "index.html": '<script src="https://www.googletagmanager.com/gtag/js"></script>' });
  const answers = { collects: "page views", sent_to: "Google Analytics", how_to_delete: "mail us" };
  fs.writeFileSync(path.join(root, "ludic", "PRIVACY.json"), JSON.stringify({ schema_version: "1.0.0", ...answers, declared_by: "Greg" }));
  const typed = checkRelease(game);
  assert.equal(typed.status, "open");
  assert.match(typed.open[0].why, /no person confirmed ludic\/PRIVACY\.json in a terminal/);
  assert.doesNotMatch(typed.notes.join(" "), /undefined/);

  declarePrivacy(root, answers, maya());
  const declared = checkRelease(game);
  assert.equal(declared.status, "passed");
  assert.match(declared.notes.join(" "), /Maya declared what it collects in ludic\/PRIVACY\.json on \d{4}-\d\d-\d\d/);
});
