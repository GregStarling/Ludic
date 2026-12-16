using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using UnityEngine;
using UnityEngine.Networking;

namespace Ludic
{
    /// <summary>
    /// Ludic Bridge for Unity (v2.0.0).
    /// Loads StreamingAssets/ludic.tuning.json, tracks behavioral playtest events,
    /// detects hesitation, and exports schema-compliant playtest bundles.
    /// </summary>
    public class LudicBridge : MonoBehaviour
    {
        public static LudicBridge Instance { get; private set; }

        [Header("Ludic Studio Bridge")]
        public string tuningFileName = "ludic.tuning.json";
        public string bridgeUrl = "http://127.0.0.1:4173/api/telemetry";
        public bool syncToStudio = false;
        public float hesitationThresholdSec = 3.0f;

        [Serializable]
        public class ParamEntry { public float value; }

        private readonly Dictionary<string, float> _values = new Dictionary<string, float>();
        private readonly List<string> _eventJsons = new List<string>();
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
            _sessionId = "SES-UNITY-" + DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            LoadTuning();
            TrackEvent("session_start", "\"engine\":\"unity\"");
        }

        private void Update()
        {
            if (Input.anyKeyDown)
            {
                MarkInputActivity();
                if (Input.GetKeyDown(KeyCode.Alpha1)) ApplyVariant("A");
                if (Input.GetKeyDown(KeyCode.Alpha2)) ApplyVariant("B");
                if (Input.GetKeyDown(KeyCode.Alpha3)) ApplyVariant("C");
            }

            if (_inActivePlay && !_hesitationLogged && (Time.realtimeSinceStartup - _lastInputTime) >= hesitationThresholdSec)
            {
                _hesitationLogged = true;
                int idleMs = Mathf.RoundToInt((Time.realtimeSinceStartup - _lastInputTime) * 1000f);
                TrackEvent("hesitation", "\"idle_ms\":" + idleMs);
            }
        }

        public void LoadTuning()
        {
            string path = Path.Combine(Application.streamingAssetsPath, tuningFileName);
            if (!File.Exists(path)) return;
            // Lightweight defaults loader; projects using Newtonsoft/System.Text.Json can hydrate full variant maps.
            string raw = File.ReadAllText(path);
            if (raw.Contains("\"game\""))
            {
                int idx = raw.IndexOf("\"game\"", StringComparison.Ordinal);
                int q1 = raw.IndexOf('"', idx + 7);
                int q2 = q1 >= 0 ? raw.IndexOf('"', q1 + 1) : -1;
                if (q1 >= 0 && q2 > q1) _gameName = raw.Substring(q1 + 1, q2 - q1 - 1);
            }
        }

        public void SetParam(string key, float value)
        {
            _values[key] = value;
        }

        public float GetParam(string key, float fallback = 0f)
        {
            return _values.TryGetValue(key, out float v) ? v : fallback;
        }

        public void ApplyVariant(string variantName)
        {
            _activeVariant = variantName;
            TrackEvent("variant_switch", "\"variant\":\"" + variantName + "\"");
        }

        public void MarkInputActivity()
        {
            _lastInputTime = Time.realtimeSinceStartup;
            _hesitationLogged = false;
            if (_inActivePlay && !_firstActionSent)
            {
                _firstActionSent = true;
                TrackEvent("first_action");
            }
        }

        public void TrackEvent(string eventType, string extraJsonProps = "")
        {
            int tMs = Mathf.RoundToInt((Time.realtimeSinceStartup - _startTime) * 1000f);
            if (eventType == "attempt_start")
            {
                _inActivePlay = true;
                _firstActionSent = false;
                _lastInputTime = Time.realtimeSinceStartup;
                _hesitationLogged = false;
                if (_lastEndTime >= 0f)
                {
                    int retryMs = Mathf.RoundToInt((Time.realtimeSinceStartup - _lastEndTime) * 1000f);
                    _eventJsons.Add("{\"type\":\"retry_start\",\"t_ms\":" + tMs + ",\"variant\":\"" + _activeVariant + "\",\"retry_delay_ms\":" + retryMs + "}");
                }
            }
            else if (eventType == "attempt_fail" || eventType == "attempt_win")
            {
                _inActivePlay = false;
                _lastEndTime = Time.realtimeSinceStartup;
            }

            string extra = string.IsNullOrEmpty(extraJsonProps) ? "" : "," + extraJsonProps;
            string evtJson = "{\"type\":\"" + eventType + "\",\"t_ms\":" + tMs + ",\"variant\":\"" + _activeVariant + "\"" + extra + "}";
            _eventJsons.Add(evtJson);

            if (syncToStudio)
            {
                string body = "{\"session_id\":\"" + _sessionId + "\",\"game\":\"" + _gameName + "\",\"tester\":\"unity-player\",\"source\":\"human\",\"event\":" + evtJson + "}";
                var req = new UnityWebRequest(bridgeUrl, "POST");
                req.uploadHandler = new UploadHandlerRaw(Encoding.UTF8.GetBytes(body));
                req.downloadHandler = new DownloadHandlerBuffer();
                req.SetRequestHeader("Content-Type", "application/json");
                req.SendWebRequest();
            }
        }

        public string ExportPlaytestBundle(string testerName = "unity-player")
        {
            string endedAt = DateTime.UtcNow.ToString("o");
            var sb = new StringBuilder();
            sb.Append("{");
            sb.Append("\"schema_version\":\"1.0.0\",");
            sb.Append("\"source\":\"human\",");
            sb.Append("\"game\":\"").Append(_gameName).Append("\",");
            sb.Append("\"started_at\":\"").Append(_startedAt).Append("\",");
            sb.Append("\"ended_at\":\"").Append(endedAt).Append("\",");
            sb.Append("\"sessions\":[{");
            sb.Append("\"session_id\":\"").Append(_sessionId).Append("\",");
            sb.Append("\"tester\":\"").Append(testerName).Append("\",");
            sb.Append("\"started_at\":\"").Append(_startedAt).Append("\",");
            sb.Append("\"ended_at\":\"").Append(endedAt).Append("\",");
            sb.Append("\"active_variant\":\"").Append(_activeVariant).Append("\",");
            sb.Append("\"events\":[").Append(string.Join(",", _eventJsons)).Append("]");
            sb.Append("}]}");

            string outPath = Path.Combine(Application.persistentDataPath, "ludic-playtest-" + DateTimeOffset.UtcNow.ToUnixTimeSeconds() + ".json");
            File.WriteAllText(outPath, sb.ToString());
            return outPath;
        }
    }
}
