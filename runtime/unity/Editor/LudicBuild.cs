using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace Ludic
{
    /// <summary>"ludic build" runs this without a window. It tells Ludic what went wrong in lines that start with "LUDIC:".</summary>
    public static class LudicBuild
    {
        public static void Run()
        {
            try
            {
                string problem = Build(Environment.GetEnvironmentVariable("LUDIC_BUILD_OUT"), Environment.GetEnvironmentVariable("LUDIC_BUILD_RELEASE") == "1");
                if (problem != null) Debug.Log("LUDIC: " + problem);
                EditorApplication.Exit(problem == null ? 0 : 1);
            }
            catch (Exception e)
            {
                Debug.Log("LUDIC: " + e.Message);
                EditorApplication.Exit(1);
            }
        }

        private static string Build(string folder, bool isRelease)
        {
            if (string.IsNullOrEmpty(folder)) return "Start this with \"ludic build\".";
            string[] scenes = EditorBuildSettings.scenes.Where(s => s.enabled).Select(s => s.path).ToArray();
            if (scenes.Length == 0)
            {
                string[] all = AssetDatabase.FindAssets("t:Scene", new[] { "Assets" }).Select(AssetDatabase.GUIDToAssetPath).ToArray();
                if (all.Length != 1)
                    return all.Length == 0 ? "The project has no scene." : "The project has several scenes, and none is in the list for builds. Add yours in File > Build Profiles.";
                scenes = all;
            }
            // Also finds it in a prefab that a scene uses.
            if (!AssetDatabase.GetDependencies(scenes, true).Any(path => Path.GetFileName(path) == "LudicBridge.cs"))
                return "None of the scenes in the build has a LudicBridge, so Ludic could not test the game. Add the LudicBridge component to an empty object of its own in the first scene, or add the right scene in File > Build Profiles.";
            BuildTarget target = EditorUserBuildSettings.selectedStandaloneTarget;
            string name = string.Concat(Application.productName.Split(Path.GetInvalidFileNameChars())).Trim();
            if (name.Length == 0) name = "Game";
            string suffix = target == BuildTarget.StandaloneOSX ? ".app" : target == BuildTarget.StandaloneLinux64 ? ".x86_64" : ".exe";
            // A build for testers sends play data to Studio on this computer, which has a plain http address.
            InsecureHttpOption http = PlayerSettings.insecureHttpOption;
            if (!isRelease) PlayerSettings.insecureHttpOption = InsecureHttpOption.AlwaysAllowed;
            BuildReport report;
            try
            {
                report = BuildPlayer(scenes, Path.Combine(folder, name + suffix), target, isRelease);
            }
            finally
            {
                PlayerSettings.insecureHttpOption = http;
            }
            if (report.summary.result != BuildResult.Succeeded)
                return "Unity could not build the game: " + string.Join(" ", report.steps.SelectMany(s => s.messages)
                    .Where(m => m.type == LogType.Error || m.type == LogType.Exception).Select(m => m.content).Distinct().Take(5));
            return null;
        }

        private static BuildReport BuildPlayer(string[] scenes, string location, BuildTarget target, bool isRelease) =>
            BuildPipeline.BuildPlayer(new BuildPlayerOptions
            {
                scenes = scenes,
                locationPathName = location,
                target = target,
                targetGroup = BuildTargetGroup.Standalone,
                // Unity keeps parts of earlier builds, such as scenes with the maker's settings in them.
                options = isRelease ? BuildOptions.CleanBuildCache : BuildOptions.None,
                extraScriptingDefines = isRelease ? new[] { "LUDIC_RELEASE" } : new string[0],
            });
    }

    /// <summary>Takes the maker's settings out of release builds. The scenes in the project stay as they are.</summary>
    internal sealed class LudicSceneCleaner : IProcessSceneWithReport
    {
        public int callbackOrder => 0;

        public void OnProcessScene(Scene scene, BuildReport report)
        {
            // Without a report, somebody pressed Play.
            if (report == null || Environment.GetEnvironmentVariable("LUDIC_BUILD_RELEASE") != "1") return;
            foreach (LudicBridge bridge in scene.GetRootGameObjects().SelectMany(o => o.GetComponentsInChildren<LudicBridge>(true)))
            {
                bridge.bridgeUrl = "";
                bridge.syncToStudio = false;
                bridge.askTester = false;
            }
        }
    }
}
