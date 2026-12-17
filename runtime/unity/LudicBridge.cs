using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using UnityEngine;
using UnityEngine.Networking;
#if ENABLE_INPUT_SYSTEM && !ENABLE_LEGACY_INPUT_MANAGER
using UnityEngine.InputSystem;
#endif

namespace Ludic
{
    /// <summary>
    /// Ludic Bridge for Unity (v2.0.0).
    /// Loads Assets/StreamingAssets/ludic.tuning.json and reloads it when it changes, tracks behavioral
    /// playtest events, detects hesitation, and exports schema-compliant playtest bundles.
    /// The class goes on in LudicBridge.Drive.cs, LudicBridge.Studio.cs, LudicBridge.Tester.cs and LudicBridge.Replay.cs. Copy all five files.
    /// A build made by "ludic build --release" is compiled with LUDIC_RELEASE. Nothing in the running game can undo that.
    /// </summary>
    [DefaultExecutionOrder(-1000)]
    public partial class LudicBridge : MonoBehaviour
    {
#if LUDIC_RELEASE
        private const string Mode = "LUDIC_MODE_RELEASE"; // "ludic release-check" looks for these texts in finished builds
        private const string StudioUrl = "";
        /// <summary>True in a build for players. Use it to hide your own cheats and test menus too.</summary>
        public static bool IsRelease => true;
#else
        private const string Mode = "LUDIC_MODE_DEVELOPMENT";
        private const string StudioUrl = "http://127.0.0.1:4173/api/telemetry";
        public static bool IsRelease => false;
#endif
        /// <summary>Why an attempt started. Pass one to TrackAttemptStart.</summary>
        public const string ByPlayer = "player", ByItself = "auto";
        private static readonly string[] Reasons = { "first", ByPlayer, ByItself, "program", "unknown" };
        private const float ChangeWaitSec = 0.4f;

        public static LudicBridge Instance { get; private set; }

        [Header("Ludic Studio Bridge")]
        public string tuningFileName = "ludic.tuning.json";
        public string bridgeUrl = StudioUrl;
        [Tooltip("Sends play data and pictures to Ludic Studio while it runs. Without Studio, the data waits and is saved when the game closes.")]
        public bool syncToStudio = true;
        public float hesitationThresholdSec = 3.0f;
        [Tooltip("How often to look for a changed tuning file. 0 turns this off. Released web and Android builds never look.")]
        public float reloadCheckSec = 0.5f;
        [Tooltip("In a build for testers, asks at the start who is playing, and records nothing until the tester answers. Play counts as human only after that. Turn this off for players who are not testers.")]
        public bool askTester = true;
        [Tooltip("Saves the playtest in the game's data folder when the game closes, so nothing is lost when Studio was not running.")]
        public bool savePlaytestOnQuit = true;

        /// <summary>Raised after tuning loads, reloads, or switches variant.</summary>
        public event Action TuningChanged;

        /// <summary>False until the tuning file was read, or found to be missing or invalid.</summary>
        public bool Ready { get; private set; }
        public string ActiveVariant => _activeVariant;

        /// <summary>The file that the last save at closing wrote, or null.</summary>
        public static string LastSavedPlaytest { get; private set; }

        private readonly Dictionary<string, float> _values = new Dictionary<string, float>();
        private readonly HashSet<string> _missingKeys = new HashSet<string>();
        private readonly List<string> _eventJsons = new List<string>();
        /// <summary>The playtests this run saved, which are removed when the tester says not to record their play.</summary>
        private readonly List<string> _savedFiles = new List<string>();
        private TuningData _tuning;
        private string _lastRaw;
        private float _nextReloadCheck;
        private bool _fetching;
        private readonly List<string> _tuningJsons = new List<string>();
        private int _eventsAtLastTuning;
        private string _stampJson = "null";
        private bool _isBot;
        private string _testerName = "unity-player";
        private string _confirmedAt;
        private string _gameName = "Unity Prototype";
        private string _activeVariant = "default";
        private string _sessionId;
        private string _startedAt;
        private float _startTime;
        private float _lastInputTime;
        private float _lastEndTime = -1f;
        private bool _inActivePlay;
        private bool _firstActionSent;
        private bool _hesitationLogged;
        private int _attempts;
        /// <summary>True while Ludic starts the level, so the attempt that the game reports then was started by a program.</summary>
        private bool _startingLevel;
        /// <summary>Values that somebody changed, by who changed them, with the value before. Kept back for a moment, because a slider passes many.</summary>
        private readonly Dictionary<string, Dictionary<string, float?>> _changes = new Dictionary<string, Dictionary<string, float?>>();
        private float _changesDue;

        /// <summary>A release records nothing, except in the copy that "ludic build" measures.</summary>
        private bool IsRecording => !IsRelease || _isCapture;

        private string TuningPath => Path.Combine(Application.streamingAssetsPath, tuningFileName);

        /// <summary>Web and Android builds keep this folder behind an address, not on a disk the game can open.</summary>
        private bool TuningIsRemote => TuningPath.Contains("://");

        /// <summary>"human" only after the tester confirmed it, "bot" when a program plays, otherwise "unverified".</summary>
        public string PlaySource => _isBot ? "bot" : _confirmedAt != null ? "human" : "unverified";

        private void Awake()
        {
            if (Instance != null && Instance != this)
            {
                Destroy(gameObject);
                return;
            }
            Instance = this;
            DontDestroyOnLoad(gameObject);

            _startTime = Time.realtimeSinceStartup;
            _lastInputTime = _startTime;
            _startedAt = DateTime.UtcNow.ToString("o");
            _sessionId = "SES-UNITY-" + DateTimeOffset.UtcNow.ToUnixTimeSeconds() + "-" + Guid.NewGuid().ToString("N").Substring(0, 8);
            _isBot = Application.isBatchMode;
            // -ludicStudio=URL sends to a Studio at another address, such as one started on another port.
            string studio = IsRelease ? null : Argument("ludicStudio");
            if (!string.IsNullOrEmpty(studio)) bridgeUrl = studio;
            // A run that Ludic starts is not play by a tester: it goes to Studio only when Ludic names one.
            else if (!Application.isEditor && !string.IsNullOrEmpty(Argument("ludicResult"))) syncToStudio = false;
            // In the editor the maker plays, so play is recorded at once as unverified. A build for testers asks first,
            // before anything is recorded, and a run that Ludic starts is a program's.
            if (askTester && !Application.isEditor && string.IsNullOrEmpty(Argument("ludicResult"))) AskTester();
            StartMeasuring();
            StartCoroutine(LoadStamp());
            LoadTuning();
        }

        private void Update()
        {
            NoteFrame();
            NoteShownEffect();
            if (IsRelease) return;
            TakeFinishedPictures();
            if (_changes.Count > 0 && Time.realtimeSinceStartup >= _changesDue) NoteChanges();
            if (HasNews) RequestSend();
            if (reloadCheckSec > 0f && Time.realtimeSinceStartup >= _nextReloadCheck && (!TuningIsRemote || Debug.isDebugBuild))
                LoadTuning();
            NotePressForRecording();

            // Holding a key is playing, and nobody can play while the game is paused.
            if (LudicInput.AnyHeld || Time.timeScale == 0f) _lastInputTime = Time.realtimeSinceStartup;
            if (LudicInput.AnyPressed)
            {
                // Only a new press of a key of the game is the player acting: not Ludic's own keys, and not a key held since before.
                if (LudicInput.PlayPressed) MarkInputActivity();
                else NoteAlive();
                NotePress();
                if (LudicInput.VariantPressed(1)) ApplyVariant("A", "overlay");
                if (LudicInput.VariantPressed(2)) ApplyVariant("B", "overlay");
                if (LudicInput.VariantPressed(3)) ApplyVariant("C", "overlay");
                if (LudicInput.RecordPressed) ToggleRecording();
            }

            if (_inActivePlay && !_askingTester && !_hesitationLogged && (Time.realtimeSinceStartup - _lastInputTime) >= hesitationThresholdSec)
            {
                _hesitationLogged = true;
                int idleMs = Mathf.RoundToInt((Time.realtimeSinceStartup - _lastInputTime) * 1000f);
                TrackEvent("hesitation", "\"idle_ms\":" + idleMs);
            }
        }

        /// <summary>Call this when a program plays the game. It cannot be undone for this session.</summary>
        public void MarkAsBot()
        {
            _isBot = true;
            if (!_askingTester) return;
            CloseTesterPrompt();
            StartAfterAnswer();
        }

        /// <summary>Reads what "ludic build" wrote. In the editor it may be old, so it is not used there.</summary>
        private IEnumerator LoadStamp()
        {
            if (!Application.isEditor) yield return ReadStamp();
            if (IsRelease) MarkReady();
            PlayFromCommandLine();
        }

        private IEnumerator ReadStamp()
        {
            string path = Path.Combine(Application.streamingAssetsPath, "ludic.build.json");
            string raw = null;
            if (path.Contains("://"))
            {
                using (UnityWebRequest req = UnityWebRequest.Get(path))
                {
                    yield return req.SendWebRequest();
                    if (req.result == UnityWebRequest.Result.Success) raw = req.downloadHandler.text;
                }
            }
            else if (File.Exists(path)) raw = File.ReadAllText(path);
            if (raw == null) yield break;
            try
            {
                var stamp = LudicJson.Parse(raw) as Dictionary<string, object>;
                _stampJson = raw.TrimStart('﻿').Trim();
                _buildSent = false;
                if (stamp == null) yield break;
                if (stamp.TryGetValue("capture", out object capture) && capture is bool isCapture && isCapture)
                {
                    _isCapture = true;
                    syncToStudio = false;
                    MarkAsBot();
                }
                if (IsRelease) UseStampedTuning(stamp);
            }
            catch (FormatException e)
            {
                Debug.LogWarning("Ludic: ignored ludic.build.json. " + e.Message);
            }
        }

        /// <summary>A release has its values in the stamp, so a tuning file that somebody adds does nothing.</summary>
        private void UseStampedTuning(Dictionary<string, object> stamp)
        {
            if (!(stamp.TryGetValue("tuning", out object found) && found is Dictionary<string, object> tuning)) return;
            if (tuning.TryGetValue("variant", out object variant) && variant is string name) _activeVariant = name;
            if (tuning.TryGetValue("values", out object list) && list is Dictionary<string, object> values)
                foreach (KeyValuePair<string, object> v in values)
                    if (v.Value is double number) _values[v.Key] = (float)number;
            TuningChanged?.Invoke();
        }

        private string BuildJson =>
            "{\"engine\":" + LudicJson.Quote("Unity " + Application.unityVersion) + ",\"platform\":" + LudicJson.Quote(Application.platform.ToString()) +
            ",\"app_version\":" + LudicJson.Quote(Application.version) + ",\"live\":" + (Application.isEditor ? "true" : "false") + ",\"mode\":" + LudicJson.Quote(Mode) + ",\"stamp\":" + _stampJson + "}";

        private string TesterJson =>
            "\"tester\":" + LudicJson.Quote(_testerName) + ",\"tester_confirmed_at\":" + (_confirmedAt == null ? "null" : LudicJson.Quote(_confirmedAt));

        private string ValuesJson => "{" + string.Join(",", _values.Select(v => LudicJson.Quote(v.Key) + ":" + LudicJson.Number(v.Value))) + "}";

        /// <summary>Keeps the values each part of the session was played with, so old results can be told from new ones.</summary>
        private void NoteTuning()
        {
            if (_recording != null) _recording.TuningChanged = true;
            // Dragging a slider makes many steps. Only values that something happened with are kept.
            if (_tuningJsons.Count > 0 && _eventsAtLastTuning == _eventJsons.Count)
            {
                _tuningJsons.RemoveAt(_tuningJsons.Count - 1);
                _tuningSent = Math.Min(_tuningSent, _tuningJsons.Count);
            }
            _eventsAtLastTuning = _eventJsons.Count;
            _tuningJsons.Add("{\"t_ms\":" + NowMs + ",\"variant\":" + LudicJson.Quote(_activeVariant) + ",\"values\":" + ValuesJson + "}");
        }

        private int NowMs => Mathf.RoundToInt((Time.realtimeSinceStartup - _startTime) * 1000f);

        /// <summary>Reads the tuning file. Does nothing when it has not changed.</summary>
        public void LoadTuning()
        {
            if (IsRelease || _rehearsal != null) return;
            _nextReloadCheck = Time.realtimeSinceStartup + Mathf.Max(reloadCheckSec, 0.1f);
            if (TuningIsRemote)
            {
                if (!_fetching) StartCoroutine(FetchTuning());
                return;
            }
            try
            {
                UseTuning(File.ReadAllText(TuningPath));
            }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException)
            {
                // Another program may be saving the file right now; the next check tries again.
                if (!Ready) Debug.LogWarning("Ludic: no tuning loaded, so the game uses its built-in values. " + e.Message);
            }
            MarkReady();
        }

        private IEnumerator FetchTuning()
        {
            _fetching = true;
            using (UnityWebRequest req = UnityWebRequest.Get(TuningPath))
            {
                req.SetRequestHeader("Cache-Control", "no-cache");
                yield return req.SendWebRequest();
                if (req.result == UnityWebRequest.Result.Success && _rehearsal == null) UseTuning(req.downloadHandler.text);
                else if (!Ready) Debug.LogWarning("Ludic: no tuning loaded, so the game uses its built-in values. " + req.error);
            }
            _fetching = false;
            MarkReady();
        }

        private void MarkReady()
        {
            if (Ready) return;
            Ready = true;
            TrackEvent("session_start", "\"engine\":\"unity\"");
        }

        private void UseTuning(string raw)
        {
            if (raw == _lastRaw) return;
            _lastRaw = raw;
            TuningData next;
            try
            {
                next = TuningData.Parse(raw);
            }
            catch (FormatException e)
            {
                Debug.LogWarning("Ludic: ignored " + tuningFileName + " and kept the previous values. " + e.Message);
                return;
            }

            // Editing a value must not move the tester to another variant, but choosing one in Studio must.
            TuningData before = _tuning;
            _tuning = next;
            _gameName = next.Game;
            if (before == null || before.ActiveVariant != next.ActiveVariant || !next.HasVariant(_activeVariant))
            {
                NoteChanges();
                SetVariant(next.ActiveVariant);
                if (before != null) TrackEvent("variant_switch", "\"by\":\"file\"");
                return;
            }
            // Values that somebody tries out in the game stay, unless the file changed them too.
            Dictionary<string, float> was = before.Resolve(_activeVariant), now = next.Resolve(_activeVariant);
            bool changed = false;
            foreach (KeyValuePair<string, float> v in now)
            {
                if (was.TryGetValue(v.Key, out float old) && old == v.Value) continue;
                bool has = _values.TryGetValue(v.Key, out float current);
                if (has && current == v.Value) continue;
                NoteChange(v.Key, has ? current : (float?)null, "file");
                _values[v.Key] = v.Value;
                changed = true;
            }
            foreach (string gone in _values.Keys.Where(k => !now.ContainsKey(k)).ToList())
            {
                _values.Remove(gone);
                changed = true;
            }
            if (!changed) return;
            NoteTuning();
            TuningChanged?.Invoke();
        }

        private void SetVariant(string variantName)
        {
            _activeVariant = variantName;
            _values.Clear();
            foreach (KeyValuePair<string, float> v in _tuning.Resolve(variantName)) _values[v.Key] = v.Value;
            _missingKeys.Clear();
            NoteTuning();
            TuningChanged?.Invoke();
        }

        /// <summary>Changes one value until the next reload or variant switch. Values stay inside the parameter's limits.</summary>
        public void SetParam(string key, float value) => SetParam(key, value, "game");

        /// <summary>The same, and says who changed it: "game", "overlay", "studio" or "file".</summary>
        public void SetParam(string key, float value, string by)
        {
            if (IsRelease) return;
            float next = _tuning == null ? value : _tuning.Clamp(key, value);
            bool has = _values.TryGetValue(key, out float before);
            if (has && before == next) return;
            NoteChange(key, has ? before : (float?)null, by);
            _values[key] = next;
            NoteTuning();
            TuningChanged?.Invoke();
        }

        private void NoteChange(string key, float? from, string by)
        {
            if (!IsRecording || _rehearsal != null) return;
            if (!_changes.TryGetValue(by, out Dictionary<string, float?> keys)) _changes[by] = keys = new Dictionary<string, float?>();
            if (!keys.ContainsKey(key)) keys[key] = from;
            _changesDue = Time.realtimeSinceStartup + ChangeWaitSec;
        }

        /// <summary>Records the values that really changed, one event for each who changed them.</summary>
        private void NoteChanges()
        {
            if (_changes.Count == 0) return;
            var noted = _changes.ToList();
            _changes.Clear();
            foreach (KeyValuePair<string, Dictionary<string, float?>> by in noted)
            {
                var changed = new List<string>();
                foreach (KeyValuePair<string, float?> k in by.Value)
                {
                    bool has = _values.TryGetValue(k.Key, out float to);
                    if (has ? k.Value == to : k.Value == null) continue;
                    changed.Add(LudicJson.Quote(k.Key) + ":{\"from\":" + (k.Value.HasValue ? LudicJson.Number(k.Value.Value) : "null") + ",\"to\":" + (has ? LudicJson.Number(to) : "null") + "}");
                }
                if (changed.Count > 0) TrackEvent("tuning_change", "\"changed\":{" + string.Join(",", changed) + "},\"by\":" + LudicJson.Quote(by.Key));
            }
        }

        public float GetParam(string key, float fallback = 0f)
        {
            if (_values.TryGetValue(key, out float v)) return v;
            if (_tuning != null && _missingKeys.Add(key))
                Debug.LogWarning("Ludic: " + tuningFileName + " has no \"" + key + "\", so the game uses " + fallback + ".");
            return fallback;
        }

        /// <summary>Switches variant. Returns false, and changes nothing, when the tuning file has no such variant.</summary>
        public bool ApplyVariant(string variantName) => ApplyVariant(variantName, "game");

        /// <summary>The same, and says who switched: "game", "overlay" (also the keys 1, 2 and 3), "studio" or "file".</summary>
        public bool ApplyVariant(string variantName, string by)
        {
            if (IsRelease) return variantName == _activeVariant;
            if (_tuning == null || !_tuning.HasVariant(variantName))
            {
                Debug.LogWarning("Ludic: " + tuningFileName + " has no variant \"" + variantName + "\".");
                return false;
            }
            NoteChanges();
            SetVariant(variantName);
            TrackEvent("variant_switch", "\"by\":" + LudicJson.Quote(by));
            return true;
        }

        public void MarkInputActivity()
        {
            if (_rehearsal != null) return;
            NoteAlive();
            if (_inActivePlay && !_firstActionSent)
            {
                _firstActionSent = true;
                TrackEvent("first_action");
            }
        }

        /// <summary>
        /// Reports a new attempt and why it started: ByPlayer when the player chose to play again (a restart key, a "play again" button),
        /// ByItself when the game restarted on its own. Leave it null when you do not know. Ludic then says "first" for the first one,
        /// "program" when Ludic started the level, and otherwise "unknown", never the player.
        /// </summary>
        private void NoteAlive()
        {
            _lastInputTime = Time.realtimeSinceStartup;
            _hesitationLogged = false;
        }

        public void TrackAttemptStart(string reason = null) =>
            TrackEvent("attempt_start", string.IsNullOrEmpty(reason) ? "" : "\"reason\":" + LudicJson.Quote(Array.IndexOf(Reasons, reason) >= 0 ? reason : "unknown"));

        public void TrackEvent(string eventType, string extraJsonProps = "")
        {
            _run?.NoteEvent(eventType);
            if (_rehearsal != null)
            {
                // A replay or a trial: what happens there is not play.
                _rehearsal.Add(new Outcome { Type = eventType, Frame = _frame });
                return;
            }
            // The game or the player started again, so the recording starts again from here.
            if (eventType == "attempt_start" && _recording != null && !_recordAtLevelStart) RestartRecording();
            if (eventType == "attempt_win" || eventType == "attempt_fail") _recording?.Outcomes.Add(new Outcome { Type = eventType, Frame = _frame - _recording.FirstFrame });
            if (!IsRecording || _notRecorded) return;
            string extra = AsText(extraJsonProps ?? "");
            if (_askingTester && eventType.StartsWith("attempt_", StringComparison.Ordinal))
            {
                // The game goes on behind the question, but that says nothing about the tester.
                _heldStart = eventType == "attempt_start" ? extra : null;
                return;
            }
            int tMs = NowMs;
            string variant = ",\"variant\":" + LudicJson.Quote(_activeVariant);
            if (eventType == "attempt_start")
            {
                NoteChanges();
                _attempts++;
                _inActivePlay = true;
                _firstActionSent = false;
                _lastInputTime = Time.realtimeSinceStartup;
                _hesitationLogged = false;
                if (!HasField(extra, "reason")) extra = Join("\"reason\":" + LudicJson.Quote(_startingLevel ? "program" : _attempts == 1 ? "first" : "unknown"), extra);
                if (!HasField(extra, "values")) extra = Join(extra, "\"values\":" + ValuesJson);
                if (_lastEndTime >= 0f)
                {
                    int retryMs = Mathf.RoundToInt((Time.realtimeSinceStartup - _lastEndTime) * 1000f);
                    Record("{\"type\":\"retry_start\",\"t_ms\":" + tMs + variant + ",\"retry_delay_ms\":" + retryMs + ",\"attempt\":" + _attempts + "}");
                    _lastEndTime = -1f; // a later start is no retry of this one
                }
            }
            else if (eventType == "attempt_fail" || eventType == "attempt_win")
            {
                _inActivePlay = false;
                _lastEndTime = Time.realtimeSinceStartup;
            }

            Record("{\"type\":" + LudicJson.Quote(eventType) + ",\"t_ms\":" + tMs + variant + (extra.Length == 0 ? "" : "," + extra) + "}");
            string picture = eventType == "attempt_win" ? "win" : eventType == "attempt_fail" ? "fail" : eventType == "hesitation" ? "hesitation" : null;
            // Also while the first message is on its way, because a driven game can win before Studio has answered.
            // Kept while the tester has not answered yet, and sent after that.
            if (picture != null && (ConnectionState == "connected" || ConnectionState == "connecting" || IsWaitingForAnswer)) TakePicture(picture, tMs);
            RequestSend();
        }

        private static readonly string[] TextOnlyFields = { "cause", "zone", "state", "chosen_variant" };
        private bool _warnedAboutObjects;

        /// <summary>Studio takes only text, numbers and true or false in these fields, so an object becomes its JSON text.</summary>
        private string AsText(string extra)
        {
            if (extra.IndexOf('{') < 0 && extra.IndexOf('[') < 0) return extra;
            Dictionary<string, object> map;
            try
            {
                map = LudicJson.Parse("{" + extra + "}") as Dictionary<string, object>;
            }
            catch (FormatException)
            {
                return extra;
            }
            if (map == null || !TextOnlyFields.Any(k => map.TryGetValue(k, out object v) && (v is Dictionary<string, object> || v is List<object>))) return extra;
            if (!_warnedAboutObjects)
            {
                _warnedAboutObjects = true;
                Debug.LogWarning("Ludic: " + string.Join(", ", TextOnlyFields) + " must be text, so an object given there is sent as its JSON text.");
            }
            return string.Join(",", map.Select(f => LudicJson.Quote(f.Key) + ":" +
                (Array.IndexOf(TextOnlyFields, f.Key) >= 0 && (f.Value is Dictionary<string, object> || f.Value is List<object>) ? LudicJson.Quote(LudicJson.Write(f.Value)) : LudicJson.Write(f.Value))));
        }

        private static string Join(string a, string b) => a.Length == 0 ? b : b.Length == 0 ? a : a + "," + b;

        /// <summary>Whether the game already gave this field itself.</summary>
        private static bool HasField(string extra, string name)
        {
            if (extra.IndexOf("\"" + name + "\"", StringComparison.Ordinal) < 0) return false;
            try
            {
                return LudicJson.Parse("{" + extra + "}") is Dictionary<string, object> map && map.ContainsKey(name);
            }
            catch (FormatException)
            {
                return false;
            }
        }

        private void Record(string eventJson) => _eventJsons.Add(eventJson);

        /// <summary>Saves the session and returns the path of the file, or null in a release. No name is saved: the tester is the made-up ID.</summary>
        public string ExportPlaytestBundle(string testerName = null)
        {
            if (IsRelease || _notRecorded || IsWaitingForAnswer) return null;
            NoteChanges();
            ReportFrames();
            string endedAt = DateTime.UtcNow.ToString("o");
            string times = "\"started_at\":\"" + _startedAt + "\",\"ended_at\":\"" + endedAt + "\",";
            var sb = new StringBuilder();
            sb.Append("{\"schema_version\":\"1.2.0\",\"source\":" + LudicJson.Quote(PlaySource) + ",");
            sb.Append("\"game\":").Append(LudicJson.Quote(_gameName)).Append(",").Append(times);
            sb.Append("\"sessions\":[{");
            sb.Append("\"session_id\":").Append(LudicJson.Quote(_sessionId)).Append(",");
            sb.Append(TesterJson).Append(",").Append(times);
            sb.Append("\"build\":").Append(BuildJson).Append(",");
            sb.Append("\"tuning\":[").Append(string.Join(",", _tuningJsons)).Append("],");
            sb.Append("\"active_variant\":").Append(LudicJson.Quote(_activeVariant)).Append(",");
            sb.Append("\"events\":[").Append(string.Join(",", _eventJsons)).Append("]");
            sb.Append("}]}");

            string outPath = Path.Combine(Application.persistentDataPath, "ludic-playtest-" + DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + ".json");
            File.WriteAllText(outPath, sb.ToString());
            _savedFiles.Add(outPath);
            return outPath;
        }

        /// <summary>Studio may not have been running, so the play is saved here too.</summary>
        private void OnApplicationQuit()
        {
            if (Instance != this || !savePlaytestOnQuit || IsRelease || _eventJsons.Count == 0 || _notRecorded || IsWaitingForAnswer) return;
            try
            {
                LastSavedPlaytest = ExportPlaytestBundle();
                Debug.Log("Ludic: saved this playtest in " + LastSavedPlaytest);
            }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException)
            {
                Debug.LogWarning("Ludic: could not save this playtest. " + e.Message);
            }
        }
    }


    /// <summary>Reads input through whichever of Unity's two input systems the project has turned on.</summary>
    public static class LudicInput
    {
        /// <summary>The name a tester types must not move the player.</summary>
        private static bool Listening => !LudicBridge.IsAskingTester;
        private static bool IsDriven => LudicBridge.IsDriven;

        // While a program plays, only its inputs count, so a hand on the keyboard cannot change the run.
        public static bool AnyPressed => IsDriven ? LudicBridge.AnyDrivenPress : OwnAnyPressed;
        public static bool AnyHeld => IsDriven ? LudicBridge.AnyDrivenInput : OwnAnyHeld;
        /// <summary>A key, button or click that went down in this frame and is not one of Ludic's own keys (1, 2, 3 and F8).</summary>
        public static bool PlayPressed => IsDriven ? LudicBridge.AnyDrivenPress : OwnPlayPressed;
        public static bool JumpPressed => ActionPressed("jump", OwnJumpPressed);
        public static bool RestartPressed => ActionPressed("restart", OwnRestartPressed);
        public static float Horizontal => Action("move", OwnHorizontal);
        public static bool VariantPressed(int number) => !IsDriven && OwnVariantPressed(number);
        /// <summary>F8 starts and stops a recording of the player's inputs.</summary>
        public static bool RecordPressed => !IsDriven && OwnRecordPressed;

        /// <summary>For actions of your own: pass what your input system says, and get what counts now.</summary>
        public static float Action(string name, float own)
        {
            if (IsDriven) return LudicBridge.DrivenValue(name);
            LudicBridge.NoteOwnInput(name, own);
            return own;
        }

        /// <summary>The same for a press, which is true in one frame only.</summary>
        public static bool ActionPressed(string name, bool own)
        {
            if (IsDriven) return LudicBridge.DrivenPress(name);
            if (own) LudicBridge.NoteOwnInput(name, 1f);
            return own;
        }

        /// <summary>What a recording of a person holds for each step, before the game asks for anything.</summary>
        internal static float OwnMove => OwnHorizontal;
        internal static bool OwnJumpNow => OwnJumpHeld || OwnJumpPressed;

#if ENABLE_LEGACY_INPUT_MANAGER
        private static bool OwnAnyPressed => Listening && Input.anyKeyDown;
        private static bool OwnAnyHeld => Listening && Input.anyKey;
        private static bool OwnJumpPressed => Listening && Input.GetKeyDown(KeyCode.Space);
        private static bool OwnRestartPressed => Listening && Input.GetKeyDown(KeyCode.R);
        private static float OwnHorizontal => Listening ? Input.GetAxisRaw("Horizontal") : 0f;
        private static bool OwnVariantPressed(int number) => Listening && Input.GetKeyDown(KeyCode.Alpha0 + number);
        private static bool OwnJumpHeld => Listening && Input.GetKey(KeyCode.Space);
        private static bool OwnRecordPressed => Listening && Input.GetKeyDown(KeyCode.F8);
        private static KeyCode[] _allKeys;
        private static bool OwnPlayPressed
        {
            get
            {
                if (!OwnAnyPressed) return false;
                _allKeys ??= (KeyCode[])Enum.GetValues(typeof(KeyCode));
                foreach (KeyCode key in _allKeys)
                    if (key != KeyCode.None && !IsLudicKey(key) && Input.GetKeyDown(key)) return true;
                return false;
            }
        }
        private static bool IsLudicKey(KeyCode key) => key == KeyCode.F8 || key == KeyCode.Alpha1 || key == KeyCode.Alpha2 || key == KeyCode.Alpha3;
#elif ENABLE_INPUT_SYSTEM
        private static bool Pressed(Key key) => Listening && Keyboard.current != null && Keyboard.current[key].wasPressedThisFrame;
        private static Gamepad Pad => Listening ? Gamepad.current : null;
        private static bool Held(Key key) => Listening && Keyboard.current != null && Keyboard.current[key].isPressed;

        private static bool OwnAnyPressed => Listening && (
            (Keyboard.current != null && Keyboard.current.anyKey.wasPressedThisFrame) ||
            (Pointer.current != null && Pointer.current.press.wasPressedThisFrame) ||
            (Pad != null && (Pad.buttonSouth.wasPressedThisFrame || Pad.startButton.wasPressedThisFrame)));
        private static bool OwnAnyHeld => Listening && (
            (Keyboard.current != null && Keyboard.current.anyKey.isPressed) ||
            (Pointer.current != null && Pointer.current.press.isPressed) ||
            (Pad != null && (Pad.buttonSouth.isPressed || Pad.leftStick.ReadValue().sqrMagnitude > 0.04f)));
        private static bool OwnJumpPressed =>
            Pressed(Key.Space) || (Pad != null && Pad.buttonSouth.wasPressedThisFrame);
        private static bool OwnRestartPressed =>
            Pressed(Key.R) || (Pad != null && Pad.startButton.wasPressedThisFrame);
        private static float OwnHorizontal
        {
            get
            {
                float keys = (Held(Key.RightArrow) || Held(Key.D) ? 1f : 0f) - (Held(Key.LeftArrow) || Held(Key.A) ? 1f : 0f);
                float stick = Pad != null ? Pad.leftStick.x.ReadValue() : 0f;
                return Mathf.Clamp(keys + stick, -1f, 1f);
            }
        }
        private static bool OwnVariantPressed(int number) => Pressed(Key.Digit1 + (number - 1));
        private static bool OwnJumpHeld => Held(Key.Space) || (Pad != null && Pad.buttonSouth.isPressed);
        private static bool OwnRecordPressed => Pressed(Key.F8);
        // Not the keyboard's "any key", which does not go down again while another key is held.
        private static bool OwnPlayPressed => Listening && (
            (Keyboard.current != null && Keyboard.current.allKeys.Any(k => k != null && k.wasPressedThisFrame && !IsLudicKey(k.keyCode))) ||
            (Pointer.current != null && Pointer.current.press.wasPressedThisFrame) ||
            (Pad != null && Pad.allControls.OfType<UnityEngine.InputSystem.Controls.ButtonControl>().Any(b => b.wasPressedThisFrame)));
        private static bool IsLudicKey(Key key) => key == Key.F8 || key == Key.Digit1 || key == Key.Digit2 || key == Key.Digit3;
#else
        private static bool OwnAnyPressed => false;
        private static bool OwnAnyHeld => false;
        private static bool OwnJumpPressed => false;
        private static bool OwnRestartPressed => false;
        private static float OwnHorizontal => 0f;
        private static bool OwnVariantPressed(int number) => false;
        private static bool OwnJumpHeld => false;
        private static bool OwnRecordPressed => false;
        private static bool OwnPlayPressed => false;
#endif
    }

    /// <summary>A checked tuning file. Parse throws FormatException when the file cannot be used.</summary>
    internal sealed class TuningData
    {
        private struct Param { public float Min, Max, Default; }

        public string Game { get; private set; }
        public string ActiveVariant { get; private set; }
        private readonly Dictionary<string, Param> _params = new Dictionary<string, Param>();
        private readonly Dictionary<string, Dictionary<string, float>> _variants = new Dictionary<string, Dictionary<string, float>>();

        public bool HasVariant(string name) => name == "default" || (name != null && _variants.ContainsKey(name));

        public float Clamp(string key, float value) =>
            _params.TryGetValue(key, out Param p) ? Mathf.Clamp(value, p.Min, p.Max) : value;

        public Dictionary<string, float> Resolve(string variant)
        {
            var resolved = new Dictionary<string, float>();
            foreach (KeyValuePair<string, Param> p in _params) resolved[p.Key] = p.Value.Default;
            if (_variants.TryGetValue(variant, out Dictionary<string, float> changes))
                foreach (KeyValuePair<string, float> c in changes) resolved[c.Key] = c.Value;
            return resolved;
        }

        public static TuningData Parse(string json)
        {
            Dictionary<string, object> root = AsMap(LudicJson.Parse(json), "The file");
            if (!(Get(root, "schema_version") is string version) || version != "1.0.0")
                throw new FormatException("schema_version must be \"1.0.0\".");
            var data = new TuningData { Game = Get(root, "game") as string, ActiveVariant = Get(root, "active_variant") as string };
            if (string.IsNullOrWhiteSpace(data.Game)) throw new FormatException("game must be a name.");

            foreach (KeyValuePair<string, object> entry in AsMap(Get(root, "params"), "params"))
            {
                Dictionary<string, object> def = AsMap(entry.Value, entry.Key);
                var p = new Param
                {
                    Min = AsNumber(Get(def, "min"), entry.Key + ".min"),
                    Max = AsNumber(Get(def, "max"), entry.Key + ".max"),
                    Default = AsNumber(Get(def, "default"), entry.Key + ".default"),
                };
                RequireInRange(p, p.Default, entry.Key + ".default");
                if (AsNumber(Get(def, "step"), entry.Key + ".step") <= 0f) throw new FormatException(entry.Key + ".step must be above 0.");
                foreach (string text in new[] { "label", "group" })
                    if (!(Get(def, text) is string name) || name.Length == 0) throw new FormatException(entry.Key + "." + text + " is missing.");
                data._params[entry.Key] = p;
            }

            foreach (KeyValuePair<string, object> entry in AsMap(Get(root, "variants"), "variants"))
            {
                if (entry.Key == "default") throw new FormatException("a variant cannot be named \"default\".");
                var changes = new Dictionary<string, float>();
                foreach (KeyValuePair<string, object> change in AsMap(entry.Value, "Variant " + entry.Key))
                {
                    string name = entry.Key + "." + change.Key;
                    if (!data._params.TryGetValue(change.Key, out Param p)) throw new FormatException(name + " is not in params.");
                    float value = AsNumber(change.Value, name);
                    RequireInRange(p, value, name);
                    changes[change.Key] = value;
                }
                data._variants[entry.Key] = changes;
            }
            if (!data.HasVariant(data.ActiveVariant))
                throw new FormatException("active_variant \"" + data.ActiveVariant + "\" is not in variants.");
            return data;
        }

        private static object Get(Dictionary<string, object> map, string key) => map.TryGetValue(key, out object v) ? v : null;

        private static Dictionary<string, object> AsMap(object value, string name) =>
            value as Dictionary<string, object> ?? throw new FormatException(name + " must be an object.");

        private static float AsNumber(object value, string name) =>
            value is double d ? (float)d : throw new FormatException(name + " must be a number.");

        private static void RequireInRange(Param p, float value, string name)
        {
            if (value < p.Min || value > p.Max) throw new FormatException(name + " is outside " + p.Min + " to " + p.Max + ".");
        }
    }

    /// <summary>A small JSON reader, because Unity's own cannot read objects whose keys are not known in advance.</summary>
    internal sealed class LudicJson
    {
        private const int MaxDepth = 64;
        private readonly string _text;
        private int _at;
        private int _depth;

        private LudicJson(string text) { _text = text; }

        /// <summary>Returns a Dictionary, List, string, double, bool or null.</summary>
        public static object Parse(string text)
        {
            var reader = new LudicJson(text.TrimStart('﻿'));
            object value = reader.ReadValue();
            if (reader.Peek() != '\0') throw reader.Error();
            return value;
        }

        /// <summary>Always uses a point for decimals, whatever the player's computer language is.</summary>
        public static string Number(float value) => value.ToString("R", CultureInfo.InvariantCulture);

        /// <summary>Text that is JSON already.</summary>
        public sealed class Raw
        {
            public readonly string Text;
            public Raw(string text) { Text = text; }
        }

        /// <summary>Writes null, texts, numbers, yes or no, vectors, dictionaries and lists.</summary>
        public static string Write(object value)
        {
            switch (value)
            {
                case null: return "null";
                case Raw raw: return raw.Text;
                case string text: return Quote(text);
                case bool yes: return yes ? "true" : "false";
                case float f: return float.IsNaN(f) || float.IsInfinity(f) ? "null" : Number(f);
                case double d: return double.IsNaN(d) || double.IsInfinity(d) ? "null" : d.ToString("R", CultureInfo.InvariantCulture);
                case Vector2 v: return Write(new[] { v.x, v.y });
                case Vector3 v: return Write(new[] { v.x, v.y, v.z });
                case IDictionary map: return "{" + Fields(map) + "}";
                case IEnumerable list:
                    var items = new List<string>();
                    foreach (object item in list) items.Add(Write(item));
                    return "[" + string.Join(",", items) + "]";
                case Enum name: return Quote(name.ToString());
                case IFormattable number: return number.ToString(null, CultureInfo.InvariantCulture);
                default: return Quote(value.ToString());
            }
        }

        /// <summary>The inside of an object, without its brackets.</summary>
        public static string Fields(IDictionary map)
        {
            var fields = new List<string>();
            foreach (DictionaryEntry entry in map) fields.Add(Quote(entry.Key.ToString()) + ":" + Write(entry.Value));
            return string.Join(",", fields);
        }

        public static string Quote(string text)
        {
            var sb = new StringBuilder("\"");
            foreach (char c in text ?? "")
            {
                if (c == '"' || c == '\\') sb.Append('\\').Append(c);
                else if (c < ' ') sb.Append("\\u").Append(((int)c).ToString("x4"));
                else sb.Append(c);
            }
            return sb.Append('"').ToString();
        }

        private FormatException Error() => new FormatException("Invalid JSON near character " + _at + ".");

        private char Peek()
        {
            while (_at < _text.Length && " \t\r\n".IndexOf(_text[_at]) >= 0) _at++;
            return _at < _text.Length ? _text[_at] : '\0';
        }

        private void Expect(char c)
        {
            if (Peek() != c) throw Error();
            _at++;
        }

        private object ReadValue()
        {
            switch (Peek())
            {
                case '{': return ReadObject();
                case '[': return ReadList();
                case '"': return ReadString();
                case 't': return ReadWord("true", true);
                case 'f': return ReadWord("false", false);
                case 'n': return ReadWord("null", null);
                default: return ReadNumber();
            }
        }

        private Dictionary<string, object> ReadObject()
        {
            var map = new Dictionary<string, object>();
            ReadItems('{', '}', () =>
            {
                if (Peek() != '"') throw Error();
                string key = ReadString();
                Expect(':');
                map[key] = ReadValue();
            });
            return map;
        }

        private List<object> ReadList()
        {
            var list = new List<object>();
            ReadItems('[', ']', () => list.Add(ReadValue()));
            return list;
        }

        private void ReadItems(char open, char close, Action readItem)
        {
            Expect(open);
            if (++_depth > MaxDepth) throw Error();
            if (Peek() != close)
            {
                readItem();
                while (Peek() == ',')
                {
                    _at++;
                    readItem();
                }
            }
            Expect(close);
            _depth--;
        }

        private string ReadString()
        {
            _at++;
            var sb = new StringBuilder();
            while (_at < _text.Length)
            {
                char c = _text[_at++];
                if (c == '"') return sb.ToString();
                if (c != '\\')
                {
                    sb.Append(c);
                    continue;
                }
                if (_at >= _text.Length) break;
                char code = _text[_at++];
                int simple = "\"\\/bfnrt".IndexOf(code);
                if (simple >= 0) sb.Append("\"\\/\b\f\n\r\t"[simple]);
                else if (code == 'u' && _at + 4 <= _text.Length &&
                         int.TryParse(_text.Substring(_at, 4), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out int unicode))
                {
                    sb.Append((char)unicode);
                    _at += 4;
                }
                else throw Error();
            }
            throw Error();
        }

        private object ReadWord(string word, object value)
        {
            if (string.CompareOrdinal(_text, _at, word, 0, word.Length) != 0) throw Error();
            _at += word.Length;
            return value;
        }

        private object ReadNumber()
        {
            int start = _at;
            while (_at < _text.Length && "+-.0123456789eE".IndexOf(_text[_at]) >= 0) _at++;
            string text = _text.Substring(start, _at - start);
            string digits = text.TrimStart('-');
            bool isJson = digits.Length > 0 && char.IsDigit(digits[0]) && !(digits.Length > 1 && digits[0] == '0' && char.IsDigit(digits[1])) && char.IsDigit(digits[digits.Length - 1]) && !digits.Contains(".e") && !digits.Contains(".E");
            // Always use a point for decimals, whatever the player's computer language is.
            if (!isJson || !double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out double number) ||
                double.IsInfinity(number)) throw Error();
            return number;
        }
    }
}
