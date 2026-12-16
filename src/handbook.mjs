/**
 * Handbook, cross-reference, frontmatter, and skill hygiene verifier.
 */

import fs from "node:fs";
import path from "node:path";

function walkFiles(dir, extFilter = null) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, extFilter));
    } else if (!extFilter || extFilter.some((e) => entry.name.endsWith(e))) {
      results.push(full);
    }
  }
  return results.sort();
}

export function parseFrontmatter(content) {
  if (!content.startsWith("---\n")) return null;
  const end = content.indexOf("\n---\n", 4);
  if (end === -1) return null;
  const raw = content.slice(4, end);
  const meta = {};
  let currentKey = null;
  let blockLines = [];

  const flushBlock = () => {
    if (currentKey !== null) {
      meta[currentKey] = blockLines.join(" ").replace(/\s+/g, " ").trim();
      currentKey = null;
      blockLines = [];
    }
  };

  for (const line of raw.split("\n")) {
    const m = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (m) {
      flushBlock();
      const key = m[1];
      const val = m[2].trim();
      if ([">-", ">", "|-", "|"].includes(val)) {
        currentKey = key;
        blockLines = [];
      } else {
        meta[key] = val.replace(/^["']|["']$/g, "").trim();
      }
    } else if (currentKey !== null && /^\s+/.test(line)) {
      blockLines.push(line.trim());
    } else if (currentKey !== null && line.trim() === "") {
      blockLines.push("");
    }
  }
  flushBlock();
  return meta;
}

function stripCodeFences(markdown) {
  return markdown.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]+`/g, "");
}

export function verifyHandbookRepo(repoRoot) {
  const errors = [];
  const warnings = [];
  const ids = new Map();

  const handbookDir = path.join(repoRoot, "handbook");
  const handbookFiles = walkFiles(handbookDir, [".md"]);

  for (const file of handbookFiles) {
    const rel = path.relative(repoRoot, file);
    const content = fs.readFileSync(file, "utf8");
    const meta = parseFrontmatter(content);
    if (!meta) {
      errors.push(`Handbook file missing YAML frontmatter: ${rel}`);
      continue;
    }
    for (const reqField of ["id", "title", "category", "license"]) {
      if (!meta[reqField]) {
        errors.push(`Handbook file ${rel} missing frontmatter field "${reqField}".`);
      }
    }
    if (meta.license && meta.license !== "CC-BY-4.0") {
      errors.push(`Handbook file ${rel} must use license CC-BY-4.0 (got "${meta.license}").`);
    }
    if (meta.id) {
      if (ids.has(meta.id)) {
        errors.push(`Duplicate handbook ID "${meta.id}" in ${rel} and ${ids.get(meta.id)}.`);
      }
      ids.set(meta.id, rel);
    }
  }

  // Verify relative Markdown links across handbook/, skills/, docs/, starter/, adapters/, README.md
  const checkDirs = ["handbook", "skills", "docs", "starter", "adapters"];
  const mdFiles = [
    path.join(repoRoot, "README.md"),
    path.join(repoRoot, "LICENSE.md"),
    path.join(repoRoot, "AGENTS.md"),
    ...checkDirs.flatMap((d) => walkFiles(path.join(repoRoot, d), [".md", ".mdc"])),
  ].filter((f) => fs.existsSync(f));

  const linkRegex = /\[[^\]]+\]\(([^)]+)\)/g;
  for (const file of mdFiles) {
    const relFile = path.relative(repoRoot, file);
    const content = stripCodeFences(fs.readFileSync(file, "utf8"));
    let match;
    while ((match = linkRegex.exec(content)) !== null) {
      const targetRaw = match[1].trim();
      if (
        !targetRaw ||
        targetRaw.startsWith("http://") ||
        targetRaw.startsWith("https://") ||
        targetRaw.startsWith("mailto:") ||
        targetRaw.startsWith("#") ||
        targetRaw.startsWith("file://")
      ) {
        continue;
      }
      const [cleanPath] = targetRaw.split("#");
      if (!cleanPath) continue;
      const resolved = path.resolve(path.dirname(file), cleanPath);
      if (!fs.existsSync(resolved)) {
        errors.push(`Broken relative link in ${relFile}: "${targetRaw}" -> ${path.relative(repoRoot, resolved)}`);
      }
    }
  }

  // Skill hygiene checks matching skill-audit rules
  const skillFile = path.join(repoRoot, "skills", "ludic", "SKILL.md");
  if (!fs.existsSync(skillFile)) {
    errors.push("Missing skills/ludic/SKILL.md");
  } else {
    const skillText = fs.readFileSync(skillFile, "utf8");
    const lineCount = skillText.split("\n").length;
    if (lineCount >= 500) {
      errors.push(`skills/ludic/SKILL.md must be under 500 lines (got ${lineCount}).`);
    }
    const refsDir = path.join(repoRoot, "skills", "ludic", "references");
    const refFiles = walkFiles(refsDir, [".md"]);
    for (const ref of refFiles) {
      const refName = path.basename(ref);
      if (!skillText.includes(`references/${refName}`)) {
        errors.push(`Orphaned skill reference not named in SKILL.md: references/${refName}`);
      }
      const refContent = fs.readFileSync(ref, "utf8");
      const refLines = refContent.split("\n").length;
      if (refLines > 100 && !/^## Contents\b/m.test(refContent)) {
        errors.push(`Skill reference over 100 lines missing "## Contents": references/${refName} (${refLines} lines)`);
      }
      // Check no reference-to-reference link
      const cleaned = stripCodeFences(refContent);
      let refMatch;
      while ((refMatch = linkRegex.exec(cleaned)) !== null) {
        const t = refMatch[1].trim();
        if (t.endsWith(".md") && !t.includes("handbook/") && !t.includes("starter/") && !t.includes("docs/")) {
          const resolvedRef = path.resolve(path.dirname(ref), t.split("#")[0]);
          if (resolvedRef.startsWith(refsDir)) {
            errors.push(`Reference-to-reference link disallowed in references/${refName}: "${t}"`);
          }
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    handbookFileCount: handbookFiles.length,
    uniqueIdsCount: ids.size,
    checkedMarkdownFiles: mdFiles.length,
    errors,
    warnings,
  };
}
