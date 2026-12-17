import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { scaffoldToy } from "../src/scaffold.mjs";
import { checkDrift, initProject } from "../src/state.mjs";
import { findTuningFiles } from "../src/tuning-path.mjs";
import { initTuningConfig, loadTuningConfig, promoteVariant } from "../src/tuning.mjs";

const PLACES = {
  "web-canvas": path.join("ludic", "ludic.tuning.json"),
  godot: "ludic.tuning.json",
  unity: path.join("Assets", "StreamingAssets", "ludic.tuning.json"),
};

function project(t, template) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-tuning-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  scaffoldToy(dir, { template, name: "Toy" });
  initProject(dir, { name: "Toy" });
  return dir;
}

for (const [template, place] of Object.entries(PLACES)) {
  test(`every tool uses the one tuning file that a ${template} game reads`, (t) => {
    const dir = project(t, template);
    assert.equal(initTuningConfig(dir).created, false);
    promoteVariant(dir, "B");
    const file = path.join(dir, place);
    assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).params.moveSpeed.default, 290);
    assert.deepEqual(findTuningFiles(dir), [file]);
    assert.match(fs.readFileSync(path.join(dir, "ludic", "STATE.json"), "utf8"), /Promote tuning variant/);
    assert.equal(checkDrift(dir).issues.some((i) => /tuning/.test(i)), false);

    const extra = path.join(dir, template === "web-canvas" ? "" : "ludic", "ludic.tuning.json");
    fs.copyFileSync(file, extra);
    assert.match(checkDrift(dir).issues.join(), /More than one tuning file/);

    // A project from before this change may have only the file the game never reads.
    fs.rmSync(file);
    assert.throws(() => loadTuningConfig(dir), /Run "ludic tuning-init" to move it/);
    assert.match(checkDrift(dir).issues.join(), /tuning-init/);
    assert.equal(initTuningConfig(dir).moved_from, extra);
    assert.deepEqual(findTuningFiles(dir), [file]);
  });
}
