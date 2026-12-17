using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using Ludic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

/// <summary>Writes what Unity made of each model, then how far a model moves with two tuning values.</summary>
public static class LudicEngineTest
{
    [Serializable] private class Bone { public string name; public Vector3 position; }
    [Serializable] private class Moment { public float seconds; public List<Vector3> points; public List<Bone> bones; }
    [Serializable] private class Clip { public string name; public float seconds; public List<Moment> moments; }
    [Serializable] private class Part { public string name, parent, material, texture; public float volume; }
    [Serializable] private class Model
    {
        public string name;
        public Vector3 scale, rotation;
        public List<string> objectsNotAtScaleOne = new List<string>();
        public List<Part> parts;
        /// <summary>For each corner of each triangle: place, normal and UV, as eight numbers.</summary>
        public List<float> corners = new List<float>();
        public List<Bone> bones;
        public List<Clip> clips = new List<Clip>();
    }
    [Serializable] private class Variant { public string name; public bool accepted; public List<float> values; }
    [Serializable] private class Report
    {
        public string unity;
        public List<Model> models = new List<Model>();
        public List<string> errors = new List<string>();
        public List<Variant> variants = new List<Variant>();
        public float speedBefore, speedAfter;
        public string playData;
        public string connectionWithoutStudio, connectionAtEnd, storedPlayer, quitSaved;
        public bool sentEverything, recordingKeptPerson, untilEndReached;
        public int replayAddedEvents = -1;
        public string recording, replay, compare, driveFail, driveWin;
        public bool askedInEditor;
        public string firstActions, restartRecording, restartReplay, driveError;
        public bool refusalAsked, refusalFilesGone, refusalExportRefused, forgotten, savedAfterRefusal;
        public int refusalEventsLeft = -1, refusalPicturesLeft = -1;
    }

    private static readonly Report Result = new Report();
    private static string TuningFile => Path.Combine(Application.streamingAssetsPath, "ludic.tuning.json");
    private static Transform _mover;
    private static float _measureFrom, _startX, _waitFrom;
    private static int _step, _count;
    private static string _studioUrl;
    private static bool _replayDone;
    private static string _exported, _saved;
    private const BindingFlags Hidden = BindingFlags.NonPublic | BindingFlags.Instance;

    public static void Run()
    {
        Application.logMessageReceived += (message, stack, type) =>
        {
            // Unity's own search index fails when there is no window; that is not about this project.
            // The error that the test throws on purpose in a driven step is not one.
            if ((type == LogType.Error || type == LogType.Exception) && !stack.Contains("UnityEditor.Search") && !message.Contains("test explosion on purpose")) Result.errors.Add(message);
        };
        Result.unity = Application.unityVersion;
        foreach (string path in AssetDatabase.FindAssets("t:Model", new[] { "Assets/Models" }).Select(AssetDatabase.GUIDToAssetPath).Distinct())
            Result.models.Add(Describe(path));

        EditorSettings.enterPlayModeOptionsEnabled = true;
        EditorSettings.enterPlayModeOptions = EnterPlayModeOptions.DisableDomainReload;
        EditorSceneManager.NewScene(NewSceneSetup.DefaultGameObjects);
        LudicBridge bridge = new GameObject("Ludic").AddComponent<LudicBridge>();
        bridge.syncToStudio = true;
        // Nothing listens here, so the first events must wait in the game until Studio is there.
        bridge.bridgeUrl = "http://127.0.0.1:9/api/telemetry";
        _studioUrl = File.ReadAllText("ludic-engine-studio.txt");
        new GameObject("Runner").AddComponent<LudicTestRunner>();
        var ship = (GameObject)PrefabUtility.InstantiatePrefab(AssetDatabase.LoadAssetAtPath<GameObject>("Assets/Models/SM_Ship.fbx"));
        ship.AddComponent<LudicTestMover>();
        EditorApplication.update += Measure;
        EditorApplication.isPlaying = true;
    }

    private static Model Describe(string path)
    {
        if (Path.GetFileName(path).StartsWith("Usual_"))
        {
            // As in a game without Ludic's importer, so the test sees what Blender's usual settings really do.
            var importer = (ModelImporter)AssetImporter.GetAtPath(path);
            importer.preserveHierarchy = false;
            importer.SaveAndReimport();
        }
        GameObject go = UnityEngine.Object.Instantiate(AssetDatabase.LoadAssetAtPath<GameObject>(path));
        var skins = go.GetComponentsInChildren<SkinnedMeshRenderer>();
        var model = new Model
        {
            name = Path.GetFileNameWithoutExtension(path),
            scale = go.transform.localScale,
            rotation = go.transform.localEulerAngles,
            bones = Bones(skins),
            objectsNotAtScaleOne = go.GetComponentsInChildren<Transform>().Where(t => (t.localScale - Vector3.one).magnitude > 0.001f).Select(t => t.name).ToList(),
            parts = go.GetComponentsInChildren<Renderer>().Select(r => DescribePart(r, go.transform)).ToList(),
        };
        foreach (Renderer r in go.GetComponentsInChildren<Renderer>()) AddCorners(r, model.corners);
        foreach (AnimationClip clip in AssetDatabase.LoadAllAssetsAtPath(path).OfType<AnimationClip>().Where(c => !c.name.StartsWith("__preview")))
        {
            var moments = new List<Moment>();
            foreach (float seconds in new[] { 0f, 0.25f, 0.5f, clip.length })
            {
                clip.SampleAnimation(go, seconds);
                moments.Add(new Moment { seconds = seconds, points = Points(go), bones = Bones(skins) });
            }
            model.clips.Add(new Clip { name = clip.name, seconds = clip.length, moments = moments });
        }
        UnityEngine.Object.DestroyImmediate(go);
        return model;
    }

    private static Part DescribePart(Renderer r, Transform root)
    {
        Texture texture = r.sharedMaterial != null ? r.sharedMaterial.mainTexture : null;
        Mesh mesh = r is SkinnedMeshRenderer skin ? skin.sharedMesh : r.GetComponent<MeshFilter>().sharedMesh;
        Vector3[] p = mesh.vertices.Select(r.transform.TransformPoint).ToArray();
        int[] t = mesh.triangles;
        float volume = 0f;
        // Positive when the faces point outwards, so an inside-out or mirrored model shows.
        for (int i = 0; i < t.Length; i += 3) volume += Vector3.Dot(p[t[i]], Vector3.Cross(p[t[i + 1]], p[t[i + 2]])) / 6f;
        return new Part
        {
            name = r.name, parent = r.transform.parent == root || r.transform == root ? "" : r.transform.parent.name,
            material = string.Join(", ", r.sharedMaterials.Select(m => m == null ? "" : m.name)),
            texture = texture == null ? "" : texture.width.ToString(), volume = volume,
        };
    }

    /// <summary>The mesh as it shows now, with its bones applied.</summary>
    private static Mesh Shown(Renderer r)
    {
        if (!(r is SkinnedMeshRenderer skin)) return r.GetComponent<MeshFilter>().sharedMesh;
        var mesh = new Mesh();
        skin.BakeMesh(mesh, true);
        return mesh;
    }

    private static List<Vector3> Points(GameObject go) =>
        go.GetComponentsInChildren<Renderer>().SelectMany(r => Shown(r).vertices.Select(r.transform.TransformPoint)).ToList();

    private static List<Bone> Bones(SkinnedMeshRenderer[] skins) =>
        skins.SelectMany(s => s.bones).Distinct().Select(b => new Bone { name = b.name, position = b.position }).ToList();

    private static void AddCorners(Renderer r, List<float> corners)
    {
        Mesh mesh = Shown(r);
        Vector3[] points = mesh.vertices, normals = mesh.normals;
        Vector2[] uvs = mesh.uv;
        Matrix4x4 turn = r.transform.localToWorldMatrix.inverse.transpose;
        foreach (int i in mesh.triangles)
        {
            Vector3 p = r.transform.TransformPoint(points[i]), n = turn.MultiplyVector(normals[i]).normalized;
            Vector2 uv = uvs.Length > 0 ? uvs[i] : Vector2.zero;
            corners.AddRange(new[] { p.x, p.y, p.z, n.x, n.y, n.z, uv.x, uv.y });
        }
    }

    private static void Measure()
    {
        if (_step == 7)
        {
            if (!EditorApplication.isPlaying) Finish();
            return;
        }
        if (!EditorApplication.isPlaying || LudicBridge.Instance == null || !LudicBridge.Instance.Ready) return;
        LudicBridge b = LudicBridge.Instance;
        if (_mover == null)
        {
            // In the editor the maker plays: nothing asks, and play is recorded at once.
            Result.askedInEditor = LudicBridge.IsAskingTester;
            for (int i = 1; i <= 5; i++) LudicBridge.Instance.TrackEvent("test_early", "\"n\":" + i);
            foreach (string name in new[] { "default", "B", "C", "A", "no-such-variant" })
                Result.variants.Add(new Variant { name = name, accepted = b.ApplyVariant(name), values = File.ReadAllLines("ludic-engine-keys.txt").Select(key => b.GetParam(key, -1f)).ToList() });
            _mover = UnityEngine.Object.FindAnyObjectByType<LudicTestMover>().transform;
            Mark();
            return;
        }
        if (Time.realtimeSinceStartup - _waitFrom < 1f) return;
        float speed = (_mover.position.x - _startX) / Mathf.Max(0.001f, Time.time - _measureFrom);
        if (_step == 0)
        {
            Result.connectionWithoutStudio = b.ConnectionState;
            b.bridgeUrl = _studioUrl;
            Result.speedBefore = speed;
            Count(20);
            string text = File.ReadAllText(TuningFile);
            File.WriteAllText(TuningFile, text.Replace("\"moveSpeed\": 340", "\"moveSpeed\": 170"));
            Mark();
            _step = 1;
        }
        else if (_step == 1)
        {
            // The first second after the edit includes the moment before the game noticed it.
            Count(20);
            Mark();
            _step = 2;
        }
        else if (_step == 2)
        {
            Result.speedAfter = speed;
            LudicBridge.Instance.TrackEvent("attempt_start");
            LudicBridge.Instance.TrackEvent("attempt_fail");
            LudicBridge.Instance.TrackEvent("attempt_start");
            Count(20);
            // Studio needs a moment to receive them.
            Mark();
            _step = 3;
        }
        else if (_step == 3)
        {
            // The tester question, answered as a person would: a new code, no name.
            string key = (string)typeof(LudicBridge).GetProperty("PlayerKey", Hidden).GetValue(b);
            PlayerPrefs.DeleteKey(key);
            typeof(LudicBridge).GetMethod("OfferNewPlayer", Hidden).Invoke(b, null);
            object offered = typeof(LudicBridge).GetField("_offered", Hidden).GetValue(b);
            typeof(LudicBridge).GetMethod("Answer", Hidden).Invoke(b, new[] { offered, null });
            Result.storedPlayer = PlayerPrefs.GetString(key, "");
            PlayerPrefs.DeleteKey(key);
            PlayerPrefs.Save();
            b.TrackAttemptStart(LudicBridge.ByPlayer);
            // A slider passes many values: one change is recorded, from the first to the last.
            float gravity = b.GetParam("gravity");
            b.SetParam("gravity", gravity + 10f);
            b.SetParam("gravity", gravity + 20f);
            b.hesitationThresholdSec = 0.3f;
            Mark();
            _step = 4;
        }
        else if (_step == 4)
        {
            // A hesitation has happened by now. A picture of each of these goes to Studio.
            b.TrackEvent("attempt_fail");
            b.TrackAttemptStart();
            b.TrackEvent("attempt_win");
            // Studio takes only text in these fields.
            b.TrackEvent("test_object", "\"cause\":{\"kind\":\"pit\",\"n\":1},\"zone\":[1,2],\"n\":3");
            b.StartCoroutine(RecordAndReplay(b));
            Mark();
            _step = 5;
        }
        else if (_step == 5)
        {
            if (!_replayDone) return;
            Result.sentEverything = b.EventsWaiting == 0 && b.PicturesWaiting == 0 && b.ConnectionState == "connected";
            if (!Result.sentEverything && Time.realtimeSinceStartup - _waitFrom < 30f) return;
            Result.connectionAtEnd = b.ConnectionState;
            _exported = b.ExportPlaytestBundle("A script");
            Result.playData = File.ReadAllText(_exported);
            // What the game saves when it closes.
            typeof(LudicBridge).GetMethod("OnApplicationQuit", Hidden).Invoke(b, null);
            _saved = LudicBridge.LastSavedPlaytest;
            Result.quitSaved = _saved != null && File.Exists(_saved) ? File.ReadAllText(_saved) : null;

            // Somebody opens the question in the editor and chooses not to be recorded.
            typeof(LudicBridge).GetField("_isBot", Hidden).SetValue(b, false);
            typeof(LudicBridge).GetField("_confirmedAt", Hidden).SetValue(b, null);
            b.AskTester();
            Result.refusalAsked = LudicBridge.IsAskingTester;
            typeof(LudicBridge).GetMethod("DoNotRecord", Hidden).Invoke(b, null);
            b.TrackEvent("after_refusal");
            b.TrackEvent("attempt_fail");
            var events = (List<string>)typeof(LudicBridge).GetField("_eventJsons", Hidden).GetValue(b);
            Result.refusalFilesGone = !File.Exists(_exported) && (_saved == null || !File.Exists(_saved));
            Result.refusalEventsLeft = events.Count + b.EventsWaiting;
            Result.refusalPicturesLeft = b.PicturesWaiting;
            Result.refusalExportRefused = b.ExportPlaytestBundle() == null;
            Mark();
            _step = 6;
        }
        else if (_step == 6)
        {
            // Studio is asked to delete the session until it says it did.
            if (!b.IsForgotten && Time.realtimeSinceStartup - _waitFrom < 30f) return;
            Result.forgotten = b.IsForgotten;
            // Leaving play mode closes the game, which would save the playtest by itself, but not now.
            _step = 7;
            EditorApplication.isPlaying = false;
        }
    }

    private static void Finish()
    {
        string saved = LudicBridge.LastSavedPlaytest;
        Result.savedAfterRefusal = saved != null && File.Exists(saved);
        foreach (string file in new[] { saved, _saved, _exported })
            if (file != null && File.Exists(file)) File.Delete(file);
        EditorApplication.update -= Measure;
        File.WriteAllText("ludic-engine-test.json", JsonUtility.ToJson(Result));
        EditorApplication.Exit(0);
    }

    private static Dictionary<string, float> Inputs(float move, float jump = 0f) => new Dictionary<string, float> { ["move"] = move, ["jump"] = jump };

    /// <summary>Records a run, plays it again, and plays it with variant B.</summary>
    private static IEnumerator RecordAndReplay(LudicBridge b)
    {
        // A person who records stays a person. This session is a bot's, because Unity runs without a window, so look at the flag itself.
        FieldInfo bot = typeof(LudicBridge).GetField("_isBot", Hidden);
        b.syncToStudio = false;
        bot.SetValue(b, false);
        yield return b.StartRecording(7);
        Result.recordingKeptPerson = !(bool)bot.GetValue(b);
        bot.SetValue(b, true);
        b.syncToStudio = true;
        yield return b.Step(20, Inputs(1f));
        yield return b.Step(10, Inputs(1f, 1f));
        yield return b.Step(5, Inputs(1f));
        yield return b.Step(5, Inputs(1f, 1f));
        yield return b.RunUntil("end", 600, Inputs(1f), (reached, state) => Result.untilEndReached = reached);
        string file = b.StopRecording();
        Result.recording = File.ReadAllText(file);
        File.Delete(file);
        var events = (List<string>)typeof(LudicBridge).GetField("_eventJsons", Hidden).GetValue(b);
        int before = events.Count;
        yield return b.Replay(Result.recording, r => Result.replay = r);
        Result.replayAddedEvents = events.Count - before;
        yield return b.CompareReplay(Result.recording, "B", r => Result.compare = r);
        yield return b.Drive("{\"schema_version\":\"1.0.0\",\"seed\":3,\"steps\":[{\"until\":\"end\",\"max_frames\":600,\"inputs\":{\"move\":-1}}]}", r => Result.driveFail = r);
        yield return b.Drive("{\"schema_version\":\"1.0.0\",\"seed\":3,\"steps\":[{\"until\":\"end\",\"max_frames\":600,\"inputs\":{\"move\":1}}]}", r => Result.driveWin = r);

        // One fall while holding left, the game's own restart, and nothing else: one attempt in which the player acted.
        int from = events.Count;
        yield return b.Drive("{\"schema_version\":\"1.0.0\",\"seed\":5,\"steps\":[{\"until\":\"fail\",\"max_frames\":600,\"inputs\":{\"move\":-1}},{\"frames\":35,\"inputs\":{\"move\":-1}}]}", r => { });
        Result.firstActions = "[" + string.Join(",", events.GetRange(from, events.Count - from)) + "]";

        // The game starts again by itself while recording, so the recording starts again there.
        b.syncToStudio = false;
        bot.SetValue(b, false);
        yield return b.StartRecording(9);
        bot.SetValue(b, true);
        b.syncToStudio = true;
        yield return b.RunUntil("fail", 600, Inputs(-1f));
        yield return b.Step(40, Inputs(0f));
        yield return b.Step(10, Inputs(1f, 1f));
        yield return b.RunUntil("end", 600, Inputs(1f));
        file = b.StopRecording();
        Result.restartRecording = File.ReadAllText(file);
        File.Delete(file);
        yield return b.Replay(Result.restartRecording, r => Result.restartReplay = r);

        // An error in a driven step comes back in that step, with its place. Last, because the session keeps the error.
        LudicTestRunner.Explode = true;
        yield return b.Drive("{\"schema_version\":\"1.0.0\",\"seed\":3,\"steps\":[{\"until\":\"end\",\"max_frames\":600,\"inputs\":{\"move\":1}}]}", r => Result.driveError = r);
        LudicTestRunner.Explode = false;
        _replayDone = true;
    }

    /// <summary>Sends numbered events, many in one frame, to show whether they arrive in order.</summary>
    private static void Count(int events)
    {
        for (int i = 0; i < events; i++) LudicBridge.Instance.TrackEvent("test_count", "\"count\":" + ++_count);
    }

    private static void Mark()
    {
        _waitFrom = Time.realtimeSinceStartup;
        _measureFrom = Time.time;
        _startX = _mover.position.x;
    }
}
