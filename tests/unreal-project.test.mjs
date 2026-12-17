/** Uses a tiny stand-in for an Unreal installation. tests/engines/unreal-game.mjs does the same with a real one. */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { probeGameProject } from "../src/probe.mjs";
import { scaffoldToy } from "../src/scaffold.mjs";
import { checkDrift, initProject } from "../src/state.mjs";
import { TUNING_GENRE_PRESETS, initTuningConfig, loadTuningConfig, projectDirForTuning, promoteVariant } from "../src/tuning.mjs";
import { editorOf, engineCommand, NO_UPLOADS } from "../src/unreal.mjs";

const RULES = `﻿[/Script/GameProjectGeneration.TemplateProjectDefs]
FoldersToIgnore=Binaries
FilesToIgnore="Config/TemplateDefs.ini"
FilesToIgnore="%TEMPLATENAME%.uproject"
FolderRenames=(From="Source/%TEMPLATENAME%",To="Source/%PROJECTNAME%")
FilenameReplacements=(Extensions=("cpp","h","cs"),From="%TEMPLATENAME%",To="%PROJECTNAME%",bCaseSensitive=False)
ReplacementsInFiles=(Extensions=("cpp","h","cs"),From="%TEMPLATENAME_UPPERCASE%",To="%PROJECTNAME_UPPERCASE%",bCaseSensitive=True)
ReplacementsInFiles=(Extensions=("cpp","h","cs"),From="%TEMPLATENAME%",To="%PROJECTNAME%",bCaseSensitive=False)
SharedContentPacks=(MountName="Characters",DetailLevels=(Standard,High))
`;

function fakeEngine(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-fake-unreal-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const engine = path.join(home, "UE_5.8");
  const write = (file, text) => {
    const to = path.isAbsolute(file) ? file : path.join(engine, file);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, text);
  };
  write(editorOf(engine), "");
  write("Engine/Build/Build.version", '{ "MajorVersion": 5, "MinorVersion": 8, "PatchVersion": 2 }');
  write("Engine/Source/Runtime/Engine/Engine.Build.cs", "");
  for (const name of ["TP_ThirdPerson", "TP_FirstPerson"]) {
    const at = `Templates/${name}`;
    write(`${at}/Config/TemplateDefs.ini`, RULES);
    write(`${at}/Config/DefaultEngine.ini`, "[/Script/Engine.Engine]\nKeep=1\n[/Script/Engine.RendererSettings]\nr.ReflectionMethod=0\n");
    write(`${at}/Config/DefaultGame.ini`, "[/Script/EngineSettings.GeneralProjectSettings]\nProjectID=OLD\n");
    write(`${at}/Binaries/old.dll`, "x");
    write(`${at}/Content/Map.umap`, name);
    write(`${at}/${name}.uproject`, JSON.stringify({ FileVersion: 3, EpicSampleNameHash: "1", Modules: [{ Name: name, Type: "Runtime" }] }));
    write(`${at}/Source/${name}/${name}Character.h`, `#include "${name}Character.generated.h"\nclass ${name.toUpperCase()}_API A${name}Character {};\n`);
  }
  write("Templates/TemplateResources/High/Characters/FeaturePack/manifest.json", JSON.stringify({ Ident: "CharactersHigh", AdditionalFiles: { AdditionalFilesList: ["Templates/TemplateResources/High/Characters/Content/*.*"] } }));
  write("Templates/TemplateResources/High/Characters/Content/Manny.uasset", "manny");
  return { engine, home, write };
}

test("an Unreal starter is the user's own template with new names, tuning and the plugin", (t) => {
  const { engine, home } = fakeEngine(t);
  const dir = path.join(home, "game");
  const read = (...parts) => fs.readFileSync(path.join(dir, ...parts), "utf8");
  const made = scaffoldToy(dir, { template: "unreal-third-person", name: "Sky Runner!", unreal: engine });
  assert.ok(made.files.includes("SkyRunner.uproject"));

  const project = JSON.parse(read("SkyRunner.uproject"));
  assert.equal(project.EngineAssociation, "5.8");
  assert.equal(project.Modules[0].Name, "SkyRunner");
  assert.deepEqual(project.Plugins, [{ Name: "LudicBridge", Enabled: true }]);
  assert.equal(read("Source", "SkyRunner", "SkyRunnerCharacter.h"), '#include "SkyRunnerCharacter.generated.h"\nclass SKYRUNNER_API ASkyRunnerCharacter {};\n');
  const ini = read("Config", "DefaultEngine.ini");
  assert.match(ini, /Keep=1/);
  assert.match(ini, /\nr\.ReflectionMethod=1\n/);
  assert.match(ini, /OldClassName="TP_ThirdPersonCharacter",NewClassName="SkyRunnerCharacter"/);
  assert.match(read("Config", "DefaultGame.ini"), /ProjectID=[0-9A-F]{32}\n/);
  assert.match(read("Config", "DefaultGame.ini"), /\n\[\/Script\/LudicBridge\.LudicBridgeSubsystem\]\n(;.*\n)+bTrackAttempts=True\n/);
  assert.equal(read("Content", "Characters", "Manny.uasset"), "manny");
  assert.ok(fs.existsSync(path.join(dir, "Plugins", "LudicBridge", "LudicBridge.uplugin")));
  // Without this line, Unreal leaves the plugin out of a packaged Blueprint game and still says "Success".
  assert.equal(JSON.parse(read("Plugins", "LudicBridge", "LudicBridge.uplugin")).EnabledByDefault, false);
  for (const gone of ["Binaries", "TP_ThirdPerson.uproject", path.join("Config", "TemplateDefs.ini")]) assert.equal(fs.existsSync(path.join(dir, gone)), false, gone);
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.startsWith(".ludic-new")), []);

  // Every tool uses the file that the game reads.
  const file = path.join(dir, "Content", "Ludic", "ludic.tuning.json");
  const { config } = loadTuningConfig(dir);
  assert.equal(config.game, "Sky Runner!");
  assert.ok(config.params.cameraArmLength && config.params.fieldOfView && config.params.lookSensitivity);
  assert.equal(projectDirForTuning(file), dir);
  initProject(dir, { name: "Sky Runner" });
  promoteVariant(dir, "B");
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).params.moveSpeed.default, config.variants.B.moveSpeed);
  assert.equal(checkDrift(dir).issues.some((i) => /tuning/.test(i)), false);

  // The plugin and the engine's own folders are not the user's game.
  fs.mkdirSync(path.join(dir, "Intermediate"));
  fs.writeFileSync(path.join(dir, "Intermediate", "Made.cpp"), "");
  const { detected } = probeGameProject(dir);
  assert.equal(detected.engine, "unreal");
  assert.equal(detected.script_count, 1);
});

test("an Unreal starter never mixes with other files and leaves nothing behind when it fails", (t) => {
  const { engine, home, write } = fakeEngine(t);
  const dir = path.join(home, "game");
  const make = (options) => scaffoldToy(dir, { template: "unreal-first-person", name: "Toy", unreal: engine, ...options });

  write(path.join(dir, "Config", "Mine.ini"), "mine");
  assert.throws(() => make({ force: true }), /Refusing to mix a new Unreal project with existing files: Config/);
  fs.rmSync(path.join(dir, "Config"), { recursive: true });

  write(path.join(dir, "notes.txt"), "mine");
  fs.rmSync(path.join(engine, "Templates", "TemplateResources"), { recursive: true });
  assert.throws(() => make(), /no shared content named CharactersHigh/);
  assert.deepEqual(fs.readdirSync(dir), ["notes.txt"]);

  fs.rmSync(path.join(engine, "Templates"), { recursive: true });
  assert.throws(() => make(), /turn on "Templates and Feature Packs"/);
  assert.throws(() => make({ unreal: path.join(home, "nowhere") }), /There is no Unreal Engine in/);
  assert.throws(() => make({ name: "日本" }), /Choose another --name/);
});

test("an Unreal project does not take the name of a module or program of the engine or its plugins", (t) => {
  const { engine, home, write } = fakeEngine(t);
  write("Engine/Source/Runtime/Experimental/Chaos/Chaos.Build.cs", "");
  write("Engine/Plugins/Water/Source/Runtime/Water.Build.cs", "");
  write("Engine/Plugins/Runtime/Zlib/Source/zlib/zlib.Build.cs", "");
  write("Engine/Source/UnrealEditor.Target.cs", "");
  write("Engine/Source/UnrealGame.Target.cs", "");
  const names = {
    Engine: "EngineGame.uproject", "Ludic Bridge": "LudicBridgeGame.uproject",
    Chaos: "ChaosGame.uproject", water: "WaterGame.uproject", ZLIB: "ZLIBGame.uproject",
    Unreal: "UnrealGame2.uproject", "Sky Water": "SkyWater.uproject",
  };
  for (const [name, file] of Object.entries(names)) {
    assert.ok(scaffoldToy(path.join(home, name), { template: "unreal-first-person", name, unreal: engine }).files.includes(file), name);
  }
});

test("tuning for an Unreal project starts in centimetres", (t) => {
  const { home } = fakeEngine(t);
  fs.writeFileSync(path.join(home, "Mine.uproject"), "{}");
  const made = initTuningConfig(home);
  assert.equal(made.path, path.join(home, "Content", "Ludic", "ludic.tuning.json"));
  assert.equal(made.config.params.moveSpeed.unit, "cm/s");
});

test("Windows starts the engine's .bat files from a folder with a space in its name", () => {
  const bat = "C:\\Program Files\\Epic Games\\UE_5.8\\Engine\\Build\\BatchFiles\\Build.bat";
  const { program, args, options } = engineCommand(bat, ["ToyEditor", "Win64", "-project=C:\\My Games\\Toy.uproject", NO_UPLOADS, "C:\\My Games\\", "-WaitMutex"]);
  assert.equal(program, "cmd.exe");
  assert.deepEqual(args, ["/d", "/s", "/c", `""${bat}" ToyEditor Win64 "-project=C:\\My Games\\Toy.uproject" "${NO_UPLOADS}" "C:\\My Games\\\\" -WaitMutex"`]);
  assert.equal(options.windowsVerbatimArguments, true);

  const other = ["/Engine Folder/UnrealEditor-Cmd", ["-game"]];
  assert.deepEqual(engineCommand(...other), { program: other[0], args: other[1], options: {} });
});

/** Read from the source, because these engines are not part of the fast tests. */
test("games that start in the same second do not share a session name", () => {
  const randomPart = {
    "godot/LudicBridge.gd": /_session_id = "SES-GODOT-.*generate_random_bytes/,
    "unity/LudicBridge.cs": /_sessionId = "SES-UNITY-".*Guid\.NewGuid/,
    "unreal/LudicBridge/Source/LudicBridge/Private/LudicBridgeSubsystem.cpp": /SessionId = .*SES-UNREAL-.*FGuid::NewGuid/,
  };
  for (const [file, pattern] of Object.entries(randomPart)) assert.match(fs.readFileSync(new URL(`../runtime/${file}`, import.meta.url), "utf8"), pattern, file);
});

test("values tuned before Unreal was chosen are kept only when they fit a 3D game", (t) => {
  const { engine, home } = fakeEngine(t);
  const place = path.join("Content", "Ludic", "ludic.tuning.json");
  const make = (name, genre, change) => {
    const dir = path.join(home, name);
    const { path: file, config } = initTuningConfig(dir, { genre, game: "G" });
    if (change) fs.writeFileSync(file, JSON.stringify({ ...config, variants: { ...config.variants, A: { ...config.variants.A, moveSpeed: 410 } } }));
    const run = () => scaffoldToy(dir, { template: "unreal-third-person", name: "Sky", unreal: engine });
    return { dir, file, run, read: () => JSON.parse(fs.readFileSync(path.join(dir, place), "utf8")) };
  };

  const fits = make("fits", "third-person", true);
  assert.equal(fits.run().tuning_moved_from, path.join("ludic", "ludic.tuning.json"));
  assert.equal(fits.read().variants.A.moveSpeed, 410);

  // The values of a 2D toy that nobody changed are in pixels and have no camera.
  const plain = make("plain", "action", false);
  assert.equal(plain.run().tuning_replaced, path.join("ludic", "ludic.tuning.json"));
  assert.deepEqual(plain.read().params, TUNING_GENRE_PRESETS["third-person"].params);
  assert.equal(fs.existsSync(plain.file), false);

  const mine = make("mine", "action", true);
  assert.throws(mine.run, /made for another kind of game: it has no .*cameraArmLength.*Move it out of this folder/);
  assert.equal(JSON.parse(fs.readFileSync(mine.file, "utf8")).variants.A.moveSpeed, 410);
  assert.deepEqual(fs.readdirSync(mine.dir), ["ludic"]);
});
