/**
 * Context and token budget measurement for Ludic progressive disclosure.
 * Reports exact bytes, lines, words, and two transparent token heuristics:
 *   - chars/4 (standard ~4 chars/token English+Markdown heuristic)
 *   - words*1.3 (token-to-word heuristic)
 */

import fs from "node:fs";
import path from "node:path";
import { parseFrontmatter } from "./handbook.mjs";
import { lookupVocabulary, formatVocabulary, buildVocabularyIndex, formatVocabularyIndex } from "./vocab.mjs";

function measureText(text) {
  const bytes = Buffer.byteLength(text, "utf8");
  const lines = text.length === 0 ? 0 : text.split("\n").length;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return {
    bytes,
    lines,
    words,
    est_tokens_chars4: Math.ceil(text.length / 4),
    est_tokens_words13: Math.ceil(words * 1.3),
  };
}

function readFilesTotal(repoRoot, relPaths) {
  let combined = "";
  const missing = [];
  for (const rel of relPaths) {
    const p = path.join(repoRoot, rel);
    if (!fs.existsSync(p)) {
      missing.push(rel);
      continue;
    }
    combined += fs.readFileSync(p, "utf8") + "\n";
  }
  return { ...measureText(combined), file_count: relPaths.length - missing.length, missing };
}

function walkHandbook(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkHandbook(full));
    else if (entry.name.endsWith(".md")) out.push(full);
  }
  return out;
}

export function measureContextCosts(repoRoot) {
  const skillPath = path.join(repoRoot, "skills", "ludic", "SKILL.md");
  let discoveryText = "";
  if (fs.existsSync(skillPath)) {
    const meta = parseFrontmatter(fs.readFileSync(skillPath, "utf8"));
    discoveryText = meta ? `${meta.name || ""}\n${meta.description || ""}` : "";
  }

  const allHandbookRel = walkHandbook(path.join(repoRoot, "handbook")).map((f) =>
    path.relative(repoRoot, f)
  );

  const workflows = [
    {
      name: "always_loaded_skill_discovery",
      label: "Always-loaded discovery (SKILL.md frontmatter only)",
      stats: { ...measureText(discoveryText), file_count: 1, missing: [] },
    },
    {
      name: "bare_ludic_orientation",
      label: "Bare /ludic orientation (SKILL.md + starter STATE/HANDOFF summary)",
      stats: readFilesTotal(repoRoot, [
        "skills/ludic/SKILL.md",
        "starter/project/STATE.template.json",
      ]),
    },
    {
      name: "stage4_interactive_toy",
      label: "Stage 4 Interactive Toy workflow (SKILL + prototype ref + S04 + P03 + P08)",
      stats: readFilesTotal(repoRoot, [
        "skills/ludic/SKILL.md",
        "skills/ludic/references/ludic-prototype.md",
        "handbook/lifecycle/S04-interactive-toy.md",
        "handbook/principles/P03-toy-before-game.md",
        "handbook/principles/P08-fidelity-vs-feel.md",
      ]),
    },
    {
      name: "audit_quick",
      label: "/ludic audit quick (SKILL + audit ref + P02 + P12)",
      stats: readFilesTotal(repoRoot, [
        "skills/ludic/SKILL.md",
        "skills/ludic/references/ludic-audit.md",
        "handbook/principles/P02-next-ten-seconds.md",
        "handbook/principles/P12-diagnose-before-prescribing.md",
      ]),
    },
    {
      name: "audit_full",
      label: "/ludic audit full (SKILL + audit ref + M04 audit + M02 scorecard)",
      stats: readFilesTotal(repoRoot, [
        "skills/ludic/SKILL.md",
        "skills/ludic/references/ludic-audit.md",
        "handbook/methods/ludic-audit.md",
        "handbook/methods/ludic-scorecard.md",
      ]),
    },
    {
      name: "critique",
      label: "/ludic critique (SKILL + critique ref + M03 critic)",
      stats: readFilesTotal(repoRoot, [
        "skills/ludic/SKILL.md",
        "skills/ludic/references/ludic-critique.md",
        "handbook/methods/ludic-critic.md",
      ]),
    },
    {
      name: "vocab_targeted_lookup",
      label: "/ludic vocab targeted retrieval (SKILL + vocab ref + 3 retrieved concepts)",
      stats: (() => {
        const base = readFilesTotal(repoRoot, [
          "skills/ludic/SKILL.md",
          "skills/ludic/references/ludic-vocab.md",
        ]);
        let retrieved = "";
        try {
          retrieved = formatVocabulary(
            lookupVocabulary("jumping off a ledge feels unfair", { limit: 3, repoRoot })
          );
        } catch {
          retrieved = "";
        }
        const extra = measureText(retrieved);
        return {
          bytes: base.bytes + extra.bytes,
          lines: base.lines + extra.lines,
          words: base.words + extra.words,
          est_tokens_chars4: base.est_tokens_chars4 + extra.est_tokens_chars4,
          est_tokens_words13: base.est_tokens_words13 + extra.est_tokens_words13,
          file_count: base.file_count,
          missing: base.missing,
        };
      })(),
    },
    {
      name: "vocab_index_pick",
      label: "/ludic vocab index pick (SKILL + vocab ref + whole index + 2 entries opened by id)",
      stats: (() => {
        const base = readFilesTotal(repoRoot, [
          "skills/ludic/SKILL.md",
          "skills/ludic/references/ludic-vocab.md",
        ]);
        let retrieved = "";
        try {
          retrieved = [
            formatVocabularyIndex(buildVocabularyIndex({ repoRoot })),
            formatVocabulary(lookupVocabulary("", { id: "VOC-001", repoRoot })),
            formatVocabulary(lookupVocabulary("", { id: "VOC-082", repoRoot })),
          ].join("\n");
        } catch {
          retrieved = "";
        }
        const extra = measureText(retrieved);
        return {
          bytes: base.bytes + extra.bytes,
          lines: base.lines + extra.lines,
          words: base.words + extra.words,
          est_tokens_chars4: base.est_tokens_chars4 + extra.est_tokens_chars4,
          est_tokens_words13: base.est_tokens_words13 + extra.est_tokens_words13,
          file_count: base.file_count,
          missing: base.missing,
        };
      })(),
    },
    {
      name: "full_handbook_baseline",
      label: "Baseline: Loading entire Ludic Handbook at once",
      stats: readFilesTotal(repoRoot, allHandbookRel),
    },
  ];

  return {
    methodology:
      "Measured from actual repository files on disk; est_tokens_chars4 = ceil(chars / 4), est_tokens_words13 = ceil(words * 1.3).",
    workflows,
  };
}
