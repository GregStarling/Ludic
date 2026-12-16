import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { installLudic, uninstallLudic } from "../src/install.mjs";

test("install, upgrade, and uninstall preserve existing AGENTS.md and CLAUDE.md user instructions", () => {
  const projDir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-inst-proj-"));
  const homeDir = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-inst-home-"));
  try {
    fs.writeFileSync(path.join(projDir, "AGENTS.md"), "# Existing Project Rules\nKeep this untouched.\n");
    fs.writeFileSync(path.join(projDir, "CLAUDE.md"), "# Claude Rules\nAlso keep this.\n");

    installLudic({ target: "all", scope: "project", projectDir: projDir, homeDir });
    // Upgrade / second install should be idempotent (only 1 LUDIC:START marker)
    installLudic({ target: "all", scope: "project", projectDir: projDir, homeDir });

    const agents = fs.readFileSync(path.join(projDir, "AGENTS.md"), "utf8");
    assert.ok(agents.includes("Keep this untouched."));
    assert.equal(agents.split("<!-- LUDIC:START -->").length - 1, 1);

    assert.ok(fs.existsSync(path.join(projDir, ".agents", "skills", "ludic", "SKILL.md")));
    assert.ok(fs.existsSync(path.join(projDir, ".claude", "skills", "ludic", "SKILL.md")));
    assert.ok(fs.existsSync(path.join(projDir, ".codex", "skills", "ludic", "SKILL.md")));
    assert.ok(fs.existsSync(path.join(projDir, ".cursor", "rules", "ludic.mdc")));
    assert.ok(fs.existsSync(path.join(projDir, ".github", "copilot-instructions.md")));

    uninstallLudic({ target: "all", scope: "project", projectDir: projDir, homeDir });

    const agentsAfter = fs.readFileSync(path.join(projDir, "AGENTS.md"), "utf8");
    assert.equal(agentsAfter.trim(), "# Existing Project Rules\nKeep this untouched.");
    assert.equal(fs.existsSync(path.join(projDir, ".agents", "skills", "ludic")), false);
    assert.equal(fs.existsSync(path.join(projDir, ".cursor", "rules", "ludic.mdc")), false);
    assert.equal(fs.existsSync(path.join(projDir, ".github", "copilot-instructions.md")), false);
  } finally {
    fs.rmSync(projDir, { recursive: true, force: true });
    fs.rmSync(homeDir, { recursive: true, force: true });
  }
});
