/** Scene assignments, examples and visual tests live in the handbook. No network or model calls. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

function rows(markdown, heading) {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`| ${heading} |`));
  const cells = (line) => line.slice(1, -1).split("|").map((s) => s.trim());
  if (start < 0) throw new Error(`Missing ${heading} table in the scene handbook.`);
  const width = cells(lines[start]).length;
  const seen = new Set();
  const result = [];
  for (const line of lines.slice(start + 2)) {
    if (!line.startsWith("|")) break;
    const row = cells(line);
    if (!line.endsWith("|") || row.length !== width || row.some((s) => !s) ||
        !/^[a-z][a-z-]*$/.test(row[0]) || seen.has(row[0])) {
      throw new Error(`Invalid or duplicate ${heading} row "${row[0]}" in the scene handbook.`);
    }
    seen.add(row[0]);
    result.push(row);
  }
  if (!result.length) throw new Error(`Empty ${heading} table in the scene handbook.`);
  return result;
}

export function loadSceneCatalog(repoRoot = ROOT) {
  const md = fs.readFileSync(path.join(repoRoot, "handbook/methods/scene-targets.md"), "utf8");
  const recipes = rows(md, "Recipe").map(([id, output, direction, evidence]) => ({ id, output, direction, evidence }));
  const targets = rows(md, "Target").map(([id, cues, study, idea, test, captures, source]) => ({
    id, cues: cues.split(", "), study, idea, test,
    captures: captures.split(",").map(Number),
    sources: Array.from(source.matchAll(/\[([^\]]+)\]\((https:\/\/[^)]+)\)/g), ([, credit, url]) => ({ credit, url })),
  }));
  return { handbook_id: "LUDIC-M22", recipes, targets };
}

export function sceneIndex(repoRoot) {
  const { handbook_id, recipes, targets } = loadSceneCatalog(repoRoot);
  return {
    handbook_id,
    recipes: recipes.map(({ id, output, direction }) => ({ id, output, summary: direction.split(". ")[0] })),
    targets: targets.map(({ id, cues, sources }) => ({ id, cues, sources })),
  };
}

export function formatSceneIndex({ recipes, targets }) {
  return [
    "Choose an assignment with --scene or describe a world in plain English.",
    ...recipes.map(({ id, summary }) => `  ${id.padEnd(10)} ${summary}`),
    "", "Choose one or two references with --target (for example harbor,street).",
    ...targets.map(({ id, cues }) => `  ${id.padEnd(10)} ${cues.join(", ")}`),
    "", "Use --target none for your own reference or --scene off for a vocabulary prompt.",
  ].join("\n");
}

const normalize = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function suggestedTarget(query, targets) {
  // Prefer a specific phrase ("rainy city") to an incidental word ("city").
  const text = ` ${normalize(query)} `;
  let best = null;
  let score = 0;
  for (const target of targets) {
    for (const cue of target.cues) {
      const phrase = normalize(cue);
      if (!text.includes(` ${phrase} `) || ["no", "without", "avoid"].some((word) => text.includes(` ${word} ${phrase} `))) continue;
      const weight = phrase.split(" ").length;
      if (weight > score) {
        best = target;
        score = weight;
      }
    }
  }
  return best;
}

// Split only on travel language. A compound place name ("harbor town")
// still gets one study. Keep the creator's full sentence in the prompt.
function journeyLegs(q) {
  const legs = q.split(/\b(?:eventually (?:reach|arrive|find|get to)|before (?:reaching|arriving|entering)|(?:then|finally) (?:reach|enter|arrive|walk|head|emerge|discover|find|visit|run|climb|go)|on the way to|leads? (?:down |up )?(?:to|into)|opens? (?:onto|into))\b/);
  if (legs.length > 1) return legs;
  return q.match(/\bfrom (.+?) to (.+)$/)?.slice(1);
}

const VISUAL = /\b(beautiful|gorgeous|stunning|nice|pretty|immersive|cinematic|lush|atmospheric|photoreal\w*|realistic|painterly|visually|visuals|graphics|art direction|concept art|high quality|detailed|sense of place|lived in|great looking|looks? (?:like|flat|empty|fake|cheap|bland|generic|plastic|beautiful|great|amazing)|feel(?:s)? (?:more )?(?:dead|empty|lifeless|alive))\b/;
const PLACE = /\b(worlds?|scenes?|environments?|landscapes?|city|cities|village|town|harbou?r|streets?|island|forest|valley|neighbou?rhood|mountains?|ruins|architecture|skyline|district|alley|pool|level design)\b/;
const SPATIAL = /\b(3d|walkable|explore|exploring|wander|roam|first person|third person|fly through|open world)\b/;
const WEB = /\b(web|webgl2?|webgpu|browser|html5?|three js|threejs)\b/;

const ISSUES = {
  boxes: /\b(looks? like (?:a bunch of )?(?:boxes|blocks|cubes)|boxy|just (?:boxes|blocks|cubes))\b/,
  empty: /\b(feels?|looks?|seems?|is) (?:too |so )?(dead|empty|lifeless|sterile)\b/,
  plastic: /\b(looks?|feels?) (?:like )?plastic\b/,
  lost: /\b(get lost|lose sight|can t find|hard to navigate)\b/,
  reverse: /\b(only looks good|looks good only|falls apart when i turn)\b/,
  stutter: /\b(stutters?|stuttering|hitches|hitching)\b/,
  flat: /\b(looks?|feels?|is|why is (?:this|the|my) \w+) (?:too |so )?flat\b/,
  repetition: /\b(repetitive|all looks the same|copy pasted|same building)\b/,
};

function isWorldRequest(q, context, issue) {
  if (context.dimension === "2d" || /\b(2d|pixel art|side scroller)\b/.test(q)) return false;
  if (/\b(inventory|pathfinding|dialogue|save system|object pool|xp|netcode|matchmaking|skill tree|loot table|spawn rate|jump timing|economy|scene graph|scene transition)\b/.test(q)) return false;
  const place = PLACE.test(q);
  const spatial = SPATIAL.test(q) || context.dimension === "3d";
  if (issue && ["boxes", "plastic", "reverse", "flat"].includes(issue) && /\bgame looks?\b/.test(q)) return true;
  if ((VISUAL.test(q) || issue) && (place || /\b(browser game|web game|3d game)\b/.test(q))) return true;
  if (/\b(beautiful|gorgeous|stunning|immersive|photorealistic|cinematic|graphics)\b/.test(q) && spatial) return true;
  if (place && /\b(walkable|explore|exploring|wander|roam)\b/.test(q)) return true;
  return place && (spatial || WEB.test(q)) && /\b(build|make|create|design|render|show|want|craft|stage|light|model)\b/.test(q);
}

function inferRecipe(q) {
  if (/\b(trailer|gameplay video)\b/.test(q)) return "trailer";
  if (/\b(seamless loop|looping animation)\b/.test(q)) return "loop";
  if (/\b(film|short movie|cutscene)\b/.test(q)) return "film";
  if (/\b(continuous shot|single shot)\b/.test(q)) return "shot";
  if (/\b(still image|still render|concept image)\b/.test(q)) return "still";
  if (/\b(racing|driving game|street race)\b/.test(q)) return "race";
  return "world";
}

export function resolveScene(query, context, { scene = "auto", target, minutes, repoRoot } = {}) {
  const q = normalize(query);
  const key = String(scene).trim().toLowerCase();
  if (key === "off") {
    if (target !== undefined || minutes !== undefined) throw new Error("--scene off cannot use --target or --minutes.");
    return null;
  }
  const issueId = Object.keys(ISSUES).find((id) => ISSUES[id].test(q));
  if (key === "auto" && target === undefined && minutes === undefined && !isWorldRequest(q, context, issueId)) return null;
  if (minutes !== undefined && (!/^\d+$/.test(String(minutes)) || !Number.isSafeInteger(Number(minutes)) || Number(minutes) < 1)) {
    throw new Error("Give --minutes a positive whole number for the work budget.");
  }
  const catalog = loadSceneCatalog(repoRoot);
  const recipeId = key === "auto" ? inferRecipe(q) : key;
  const recipe = catalog.recipes.find((item) => item.id === recipeId);
  if (!recipe) throw new Error(`Unknown scene "${scene}". See ludic prompt --scene list.`);
  const ids = target === undefined ? [] : String(target).toLowerCase().split(",").map((id) => id.trim());
  if (ids.length > 2 || new Set(ids).size !== ids.length) throw new Error("Choose one or two different visual targets.");
  const ownReference = /\b(concept art|reference (?:image|photo|frame)|(?:attached|provided|supplied|my|this|these) (?:reference|image|screenshot|photo|picture)s?)\b/.test(q);
  const legs = recipeId === "world" && journeyLegs(q);
  let targets = [];
  if (!ids.length && !ownReference && !issueId) {
    const places = (legs || [query]).map((part) => suggestedTarget(part, catalog.targets)).filter(Boolean);
    if (places.length) targets = [...new Set([places[0], places.at(-1)])];
  } else if (ids.length && !(ids.length === 1 && ids[0] === "none")) {
    targets = ids.map((id) => {
      const item = catalog.targets.find((t) => t.id === id);
      if (!item) throw new Error(`Unknown visual target "${id}". See ludic prompt --scene list.`);
      return item;
    });
  }
  let issue;
  if (issueId) {
    const md = fs.readFileSync(path.join(repoRoot || ROOT, "handbook/methods/scene-direction.md"), "utf8");
    const row = rows(md, "Issue").find(([key]) => key === issueId);
    if (!row) throw new Error(`Missing issue "${issueId}" in LUDIC-M21.`);
    const [id, , causes, experiment, check] = row;
    issue = { id, causes, experiment, check };
  }
  return {
    handbook_ids: ["LUDIC-M21", catalog.handbook_id],
    recipe: recipe.id, output: recipe.output, direction: recipe.direction, evidence: recipe.evidence,
    targets, selection: targets.length ? (ids.length ? "explicit" : "suggested") : "none",
    ...(legs ? { journey: true } : {}),
    ...(ownReference ? { use_creator_reference: true } : {}),
    ...(issue ? { issue } : {}),
    ...(minutes !== undefined ? { work_minutes: Number(minutes) } : {}),
  };
}

export function sceneMode(query, plan) {
  if (plan.output === "review" || /\b(review|audit|critique|read.only|what.s missing|what am i missing)\b/i.test(query)) return "audit";
  if (/\b(teach me|explain|what is|what does|how does|how (do|can|should) (i|we))\b/i.test(query)) return "learn";
  if (plan.issue || /\b(diagnose|why|wrong|looks? (fake|cheap|bland|generic)|feels? off|keeps? (clipping|sliding))\b/i.test(query)) return "diagnose";
  return "build";
}

function platformNotes(query, context) {
  const engine = normalize(context.engine || "");
  const platform = normalize(context.platform || "");
  const text = normalize(query);
  const web = WEB.test(platform || engine || text) || (!platform && WEB.test(text));
  const lines = [];
  if (web) {
    if (context.dimension !== "2d" && (!engine || engine === "web") && !/\b(2d|unity|unreal|godot|babylon|webgl|three js|threejs|no libraries|from scratch)\b/.test(text)) {
      lines.push("For a new 3D browser project consider Three.js.");
    }
    lines.push("Reuse distant forms and give the closest surfaces distinctive detail. Test a fresh browser load, narrow viewport and fast turn. Report device, resolution and frame times.");
  } else if (/\bunreal\b/.test(engine || text)) {
    lines.push("Check the selected actor and capture player start, wide and close views with frame timings. Separate editor footage from play.");
  } else {
    lines.push("Check frame pacing on the intended device in the busiest view.");
  }
  return lines.join(" ");
}

/** Keep the requested mode authoritative. Review and teaching never inherit implementation instructions. */
export function sceneParagraphs(query, plan, mode, context) {
  const { targets, output, direction, evidence, issue } = plan;
  const [primary, accent] = targets;
  const study = targets.map((t) => t.study).join(" ");
  const reference = [
    plan.use_creator_reference && "Inspect the creator's reference first. Match its horizon, depth, scale and light direction to a player view. Flag missing images.",
    study && `Borrow only fitting details for an original design. ${study}`,
  ].filter(Boolean).join(" ");
  const test = targets.map((t) => t.test).join(" ");
  if (mode === "learn") {
    return [
      "Explain in plain language without editing anything. Show how the player's viewpoint changes the effect.",
      reference, "Give one original example, a case where it fails and a way to check the difference.",
      test && `Discuss this test as a thought experiment. “${test}”`,
    ].filter(Boolean);
  }
  if (mode === "audit" || mode === "diagnose" || output === "review") {
    return [
      "Work read-only. Use available frames or a real run, name missing views and separate observations from guesses.",
      reference,
      mode === "diagnose"
        ? "Compare two plausible causes. Propose one reversible change. Keep the camera, exposure, seed and inputs fixed except for the variable under test."
        : output === "review" ? direction : "Rank the most important failures by harm. Give each a timestamp or view, an observation and the expected behavior.",
      issue && `Could the cause be ${issue.causes.toLowerCase()}? Explain what this proposed test would reveal. “${issue.experiment} ${issue.check}”`,
      test && `Describe the following check without changing the project. “${test}”`,
      output === "review" && evidence,
      "Recommend a first fix and state what needs a human judgment. Do not edit files.",
    ].filter(Boolean);
  }
  if (output === "plan") return ["Plan only. Leave the project unchanged.", direction, reference, evidence].filter(Boolean);

  const lines = [];
  if (output === "play") {
    lines.push(`Keep existing tools and controls. ${direction}`);
    if (plan.journey) lines.push("Keep the creator's stops and actions in order. Show what draws the player on, what rewards a stop and what opens up on arrival.");
    const idea = primary && !accent && !plan.journey && !plan.use_creator_reference && plan.recipe === "world"
      ? `One possible beat is “${primary.idea}”` : "";
    lines.push([reference, idea].filter(Boolean).join(" "));
    if (!reference && !plan.journey && plan.recipe === "world") {
      lines.push("Propose a place and first action in two sentences. If the feeling is open, offer a choice in everyday words, like coming home, discovering a secret or escaping danger.");
    }
    lines.push("Use a familiar object for scale. Give the place evidence of use, light reaching a second surface and sound tied to motion. Compare three compositions in the game camera. Recommend one or none with reasons.");
    if (plan.journey) {
      lines.push("Reach each stop with player controls. Save the approach, a close discovery and the arrival. Try the other way if there is one. Revisit the weakest stop after improving it.");
    } else if (context.stage <= 4) lines.push("Prove the defining view and action. Keep the rest in blockout.");
    lines.push([evidence, test && `Adapt this check to the scene. ${test}`].filter(Boolean).join(" "));
    lines.push(`${platformNotes(query, context)} Replay the same inputs, seed and camera after one change. Leave enjoyment to human playtesting.`);
  } else {
    lines.push(direction, reference);
    if (output === "film") lines.push("Use a seeded clock for picture and sound. Check a low-cost motion preview before export. Label authored footage separately from live play.");
    if (output === "object" && /\bblender\b/i.test(context.engine || query)) lines.push("Rebuild from an empty working file with rerunnable bpy layers. Inspect 960 px previews before export.");
    lines.push(evidence, test);
  }
  lines.push("Use cleared assets. No paid generation without an approved cap. Report only verified results.");
  return lines.filter(Boolean);
}
