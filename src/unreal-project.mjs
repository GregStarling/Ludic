/**
 * Makes an Unreal project from a template in the user's own Unreal installation, the way the Unreal editor does.
 * Ludic has none of Epic's files in it. The rules follow GameProjectUtils::CreateProjectFromTemplate in Unreal 5.8.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { unrealVersion } from "./unreal.mjs";

const withoutMark = (text) => text.replace(/^﻿/, "");
const readText = (file) => withoutMark(fs.readFileSync(file, "utf8"));
const replaceAll = (text, from, to, isExact) =>
  text.replace(new RegExp(from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), isExact ? "g" : "gi"), () => to);

function filesUnder(dir, inside = "") {
  return fs.readdirSync(path.join(dir, inside), { withFileTypes: true }).flatMap((entry) => {
    const name = path.posix.join(inside, entry.name);
    return entry.isDirectory() ? filesUnder(dir, name) : entry.isFile() ? [name] : [];
  });
}

function copy(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  fs.chmodSync(to, 0o644); // An installed engine may be read-only.
}

/** TemplateDefs.ini repeats a key for each list entry, so every line of a key counts, in order. */
function readTemplateRules(file) {
  const lines = readText(file).split(/\r?\n/);
  const all = (key) => lines.filter((l) => l.startsWith(key + "=")).map((l) => l.slice(key.length + 1).trim());
  const unquote = (v) => v.replace(/^"(.*)"$/, "$1");
  const field = (v, name) => v.match(new RegExp(`\\b${name}=(?:"([^"]*)"|([^,()]+))`))?.slice(1).find((x) => x !== undefined);
  const rule = (v) => ({
    kinds: [...(v.match(/Extensions=\(([^)]*)\)/)?.[1] || "").matchAll(/"([^"]+)"/g)].map((m) => m[1].toLowerCase()),
    from: field(v, "From"),
    to: field(v, "To"),
    isExact: field(v, "bCaseSensitive")?.toLowerCase() === "true",
  });
  // Both orders occur, and the levels are not always in quotes.
  const packs = (v) =>
    [...v.matchAll(/\((?:MountName="([^"]+)",DetailLevels=\(([^)]*)\)|DetailLevels=\(([^)]*)\),MountName="([^"]+)")\)/g)].map((m) => ({
      mount: m[1] ?? m[4],
      levels: (m[2] ?? m[3]).split(",").map((x) => x.trim().replace(/"/g, "")),
    }));
  return {
    foldersToIgnore: all("FoldersToIgnore").map(unquote),
    filesToIgnore: all("FilesToIgnore").map(unquote),
    folderRenames: all("FolderRenames").map((v) => ({ from: field(v, "From"), to: field(v, "To") })),
    fileNames: all("FilenameReplacements").map(rule),
    texts: all("ReplacementsInFiles").map(rule),
    sharedPacks: all("SharedContentPacks").flatMap(packs),
  };
}

/** Sets one value like the editor does: at its key or the end of its section, or else in a new section. */
function setConfig(file, section, key, value, isReplaced = true) {
  if (!fs.existsSync(file)) return; // The editor skips files that the template does not have.
  const lines = readText(file).split(/\r?\n/).map((l) => l.trim());
  let current = "", found = false, out = "";
  lines.forEach((line, i) => {
    let keep = true;
    if (!found && line && !line.startsWith(";")) {
      if (line.startsWith("[")) {
        if (current === section) {
          out += `${key}=${value}\n\n`;
          found = true;
        }
        current = line.slice(1, -1);
      } else if (current === section && line.includes("=") && line.slice(0, line.indexOf("=")) === key) {
        out += `${key}=${value}\n`;
        keep = !isReplaced;
        found = true;
      }
    }
    if (keep) out += i < lines.length - 1 ? line + "\n" : line;
  });
  if (!found) {
    if (out && !out.endsWith("\n")) out += "\n";
    if (current !== section) out += `\n[${section}]\n`;
    out += `${key}=${value}\n`;
  }
  fs.writeFileSync(file, out);
}

/** Copies content that several templates share, such as the character and its animations. */
function copySharedPack(engine, pack, dest) {
  // The editor prefers High on a desktop computer, and takes the first level listed when there is no High.
  const wanted = pack.mount + (pack.levels.includes("High") ? "High" : pack.levels[0]);
  const root = path.join(engine, "Templates", "TemplateResources");
  for (const level of ["High", "Standard"]) {
    for (const name of fs.existsSync(path.join(root, level)) ? fs.readdirSync(path.join(root, level)) : []) {
      const manifestFile = path.join(root, level, name, "FeaturePack", "manifest.json");
      if (!fs.existsSync(manifestFile)) continue;
      const manifest = JSON.parse(readText(manifestFile));
      if (manifest.Ident !== wanted) continue;
      for (const pattern of manifest.AdditionalFiles.AdditionalFilesList) {
        if (path.posix.basename(pattern) !== "*.*") throw new Error(`Ludic cannot read the pattern ${pattern} in ${manifestFile}.`);
        const folder = path.posix.dirname(pattern);
        if (!fs.existsSync(path.join(engine, folder))) continue;
        for (const file of filesUnder(path.join(engine, folder))) {
          const full = `${folder}/${file}`;
          const external = full.match(/(__ExternalActors__|__ExternalObjects__)\/(.*)$/);
          const to = external ? `Content/${external[1]}/${pack.mount}/${external[2]}` : `Content/${pack.mount}/${full.slice(full.indexOf("Content/") + 8)}`;
          copy(path.join(engine, full), path.join(dest, to));
        }
      }
      return;
    }
  }
  throw new Error(`This Unreal installation has no shared content named ${wanted}.`);
}

/**
 * The names of every module and program in the engine and its plugins, in small letters.
 * No module lies below the folders that are skipped, and they hold nearly all of the engine's files.
 */
function engineNames(engine) {
  const names = new Set();
  const skipped = /^(Binaries|Classes|Content|Intermediate|Internal|Private|Public|Resources|Shaders)$/i;
  const look = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!skipped.test(entry.name)) look(path.join(dir, entry.name));
      } else {
        const name = entry.name.match(/^(.+)\.(?:Build|Target)\.cs$/i)?.[1];
        if (name) names.add(name.toLowerCase());
      }
    }
  };
  for (const folder of ["Source", "Plugins", "Platforms"]) {
    const dir = path.join(engine, "Engine", folder);
    if (fs.existsSync(dir)) look(dir);
  }
  return names;
}

/** Names that Unreal's build files use themselves. */
const BUILD_WORDS = ["System", "Object", "String", "Math", "Console", "Environment", "Type", "List", "Dictionary", "Path", "File", "Directory", "Target", "Game", "Editor"];

/** The headers and log names that the engine and its plugins already have, in small letters. */
function engineHeaders(engine) {
  const headers = new Set();
  const logs = new Set();
  const look = (dir, isBasic) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!/^(Binaries|Content|Intermediate|Resources|Shaders|ThirdParty)$/i.test(entry.name)) look(full, isBasic);
      } else if (/\.h$/i.test(entry.name)) {
        headers.add(entry.name.toLowerCase());
        // Every game includes these modules, so their log names are taken too.
        if (isBasic) for (const [, log] of fs.readFileSync(full, "utf8").matchAll(/DE(?:CLARE|FINE)_LOG_CATEGORY\w*\(\s*(\w+)/g)) logs.add(log.toLowerCase());
      }
    }
  };
  const basic = ["Core", "CoreUObject", "Engine"].map((name) => path.join(engine, "Engine", "Source", "Runtime", name));
  for (const dir of basic) if (fs.existsSync(dir)) look(dir, true);
  for (const folder of [["Source", "Runtime"], ["Source", "Editor"], ["Source", "Developer"], ["Plugins"]]) {
    const dir = path.join(engine, "Engine", ...folder);
    if (fs.existsSync(dir)) look(dir, false);
  }
  return { headers, logs };
}

/** Two modules, headers or log names that are the same do not build, so "Water" becomes "WaterGame". */
export function freeProjectName(engine, project, template) {
  const taken = engineNames(engine).add("ludicbridge");
  for (const word of BUILD_WORDS) taken.add(word.toLowerCase());
  const { headers, logs } = engineHeaders(engine);
  const source = path.join(engine, "Templates", template ?? "", "Source");
  const made = template && fs.existsSync(source) ? filesUnder(source).map((f) => path.posix.basename(f)).filter((f) => f.startsWith(template) && f.endsWith(".h")).map((f) => f.slice(template.length).toLowerCase()) : [];
  const isFree = (name) => {
    const small = name.toLowerCase();
    return !taken.has(small) && !taken.has(`${small}editor`) && !logs.has(`log${small}`) && !made.some((rest) => headers.has(small + rest));
  };
  for (let n = 1, name = project; ; n++) {
    if (isFree(name)) return name;
    name = `${project.slice(0, 15)}Game${n > 1 ? n : ""}`;
  }
}

/** A game's name as Unreal accepts it for a project: letters and digits, at most 20 of them. */
export function unrealProjectName(name) {
  const words = String(name || "").normalize("NFKD").replace(/[^\x20-\x7e]/g, "").split(/[^A-Za-z0-9]+/).filter(Boolean);
  const joined = words.map((w) => w[0].toUpperCase() + w.slice(1)).join("").replace(/^\d+/, "").slice(0, 20);
  if (!joined) throw new Error(`Unreal needs a project name with a letter from A to Z in it, and "${name}" has none. Choose another --name.`);
  return joined;
}

/** Copies a template into an empty folder and gives it the project's name. */
export function createUnrealProject(dest, { engine, template, name }) {
  const src = path.join(engine, "Templates", template);
  const rulesFile = path.join(src, "Config", "TemplateDefs.ini");
  if (!fs.existsSync(rulesFile)) {
    throw new Error(`The Unreal Engine in ${engine} has no template ${template}. In the Epic Games Launcher, choose Options for this engine and turn on "Templates and Feature Packs".`);
  }
  const rules = readTemplateRules(rulesFile);
  const fill = (s) => {
    for (const [word, value] of [["TEMPLATENAME", template], ["PROJECTNAME", name]]) {
      s = s.replaceAll(`%${word}%`, value).replaceAll(`%${word}_UPPERCASE%`, value.toUpperCase()).replaceAll(`%${word}_LOWERCASE%`, value.toLowerCase());
    }
    return s;
  };
  const fillRule = (r) => ({ ...r, from: fill(r.from), to: fill(r.to) });
  const ignoredFiles = new Set(rules.filesToIgnore.map((f) => fill(f).toLowerCase()));
  const ignoredFolders = rules.foldersToIgnore.map((f) => fill(f).toLowerCase() + "/");
  const folderRenames = rules.folderRenames.map(fillRule);
  const fileNames = rules.fileNames.map(fillRule);
  const texts = rules.texts.map(fillRule);
  const renamedClasses = [];

  fs.mkdirSync(path.join(dest, "Content"), { recursive: true });
  for (const file of filesUnder(src)) {
    const lower = file.toLowerCase();
    if (ignoredFiles.has(lower) || ignoredFolders.some((f) => lower.startsWith(f))) continue;
    let folder = path.posix.dirname(file) + "/";
    for (const r of folderRenames) if (lower.startsWith(r.from.toLowerCase() + "/")) folder = r.to + folder.slice(r.from.length);
    const ext = path.posix.extname(file);
    const kind = ext.slice(1).toLowerCase();
    const oldBase = path.posix.basename(file, ext);
    const base = fileNames.filter((r) => r.kinds.includes(kind)).reduce((s, r) => replaceAll(s, r.from, r.to, r.isExact), oldBase);
    const to = path.join(dest, folder, base + ext);
    copy(path.join(src, file), to);

    const changes = texts.filter((r) => r.kinds.includes(kind));
    if (!changes.length) continue;
    // Two passes, so one rule never changes what another rule just wrote.
    let text = readText(to);
    changes.forEach((r, i) => (text = replaceAll(text, r.from, `{{{REPLACE:${i}}}}`, r.isExact)));
    changes.forEach((r, i) => (text = text.replaceAll(`{{{REPLACE:${i}}}}`, r.to)));
    fs.writeFileSync(to, text);
    if (kind === "h" && base !== oldBase && /\.generated\.h"/i.test(text)) renamedClasses.push([oldBase, base]);
  }

  // What the editor sets for a desktop project with the best graphics.
  const engineIni = path.join(dest, "Config", "DefaultEngine.ini");
  const gameIni = path.join(dest, "Config", "DefaultGame.ini");
  const set = (section, values, isReplaced) => {
    for (const [key, value] of Object.entries(values)) setConfig(engineIni, section, key, value, isReplaced);
  };
  const renderer = "/Script/Engine.RendererSettings";
  set("/Script/HardwareTargeting.HardwareTargetingSettings", { TargetedHardwareClass: "EHardwareClass::Desktop", DefaultGraphicsPerformance: "EGraphicsPreset::Maximum" });
  set(renderer, { "r.GenerateMeshDistanceFields": "True", "r.DynamicGlobalIlluminationMethod": "1", "r.ReflectionMethod": "1" });
  set("/Script/WindowsTargetPlatform.WindowsTargetSettings", { DefaultGraphicsRHI: "DefaultGraphicsRHI_DX12" }, false);
  set(renderer, {
    "r.SkinCache.CompileShaders": "True", "r.RayTracing": "True", "r.RayTracing.RayTracingProxies.ProjectEnabled": "True",
    "r.Substrate": "True", "r.Substrate.ProjectGBufferFormat": "0",
  }, false);
  set(renderer, { "r.Shadow.Virtual.Enable": "1" });
  set(renderer, {
    "r.DefaultFeature.AutoExposure.ExtendDefaultLuminanceRange": "True",
    "r.DefaultFeature.LocalExposure.HighlightContrastScale": "0.8", "r.DefaultFeature.LocalExposure.ShadowContrastScale": "0.8",
  }, false);
  for (const key of ["CheckKeyboardFocusAndParentage", "DisallowUserFocusedWidgetForPendingFocusRecipient", "FallbackToDesiredOnAutoRestoreFailure"]) {
    setConfig(gameIni, "ConsoleVariables", `CommonUI.${key}`, "1");
  }
  setConfig(gameIni, "/Script/EngineSettings.GeneralProjectSettings", "ProjectID", crypto.randomUUID().replaceAll("-", "").toUpperCase());
  // Levels and Blueprints in the template still use the template's class names. These lines send them to the new ones.
  const core = "/Script/Engine.Engine";
  setConfig(engineIni, core, "+ActiveGameNameRedirects", `(OldGameName="/Script/${template}",NewGameName="/Script/${name}")`, false);
  setConfig(engineIni, core, "+ActiveGameNameRedirects", `(OldGameName="${template}",NewGameName="/Script/${name}")`, false);
  for (const [from, to] of renamedClasses) setConfig(engineIni, core, "+ActiveClassRedirects", `(OldClassName="${from}",NewClassName="${to}")`, false);

  // So that the game's own code can report a win or read a value without changing this file.
  const build = path.join(dest, "Source", name, `${name}.Build.cs`);
  if (fs.existsSync(build)) fs.writeFileSync(build, readText(build).replace(/(PublicDependencyModuleNames\.AddRange\(new string\[\]\s*\{)/, '$1 "LudicBridge",'));

  for (const pack of rules.sharedPacks) copySharedPack(engine, pack, dest);

  const project = JSON.parse(readText(path.join(src, template + ".uproject")));
  delete project.EpicSampleNameHash;
  project.EngineAssociation = unrealVersion(engine).association;
  for (const module of project.Modules ?? []) module.Name = replaceAll(module.Name, template, name);
  (project.Plugins ??= []).push({ Name: "LudicBridge", Enabled: true });
  fs.writeFileSync(path.join(dest, name + ".uproject"), JSON.stringify(project, null, "\t") + "\n");
}
