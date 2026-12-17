using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using UnityEngine;

namespace Ludic
{
    /// <summary>
    /// Records the inputs of every fixed step, and plays them again to see whether the game ends the same way, also with other values.
    /// The handbook describes this in LUDIC-M09. Belongs to LudicBridge.cs.
    /// </summary>
    public partial class LudicBridge
    {
        private static readonly HashSet<string> Clocks = new HashSet<string> { "frame", "time_ms", "seed" };

        private struct Outcome { public string Type; public int Frame; }

        /// <summary>What startRecording collects: one entry for each run of steps with the same inputs.</summary>
        private sealed class Recording
        {
            public int Seed;
            public string Variant, ValuesJson;
            public readonly List<string> Steps = new List<string>();
            public readonly List<int> Frames = new List<int>();
            public readonly List<Outcome> Outcomes = new List<Outcome>();
            public bool TuningChanged;
            /// <summary>The frame at which this recording starts, and whether that was a restart of the game while recording.</summary>
            public int FirstFrame;
            public double FirstSeconds;
            public bool Restarted;
            /// <summary>The inputs of the latest step. A press that the game sees after the step still belongs to it.</summary>
            public Dictionary<string, float> Step;

            public void Commit()
            {
                if (Step == null) return;
                string text = LudicJson.Write(new SortedDictionary<string, float>(Step, StringComparer.Ordinal));
                Step = null;
                if (Steps.Count > 0 && Steps[Steps.Count - 1] == text) Frames[Frames.Count - 1]++;
                else
                {
                    Steps.Add(text);
                    Frames.Add(1);
                }
            }
        }

        private Recording _recording;
        private bool _recordAtLevelStart;
        private readonly Dictionary<string, float> _ownInputs = new Dictionary<string, float>();
        private List<Outcome> _rehearsal; // what happens in a replay, which is not part of the session
        private Dictionary<string, object> _rehearsalError;
        private List<Dictionary<string, object>> _trace;

        /// <summary>True while a recording runs.</summary>
        public bool IsRecordingInputs => _recording != null;

        /// <summary>The last recording that StopRecording saved, as JSON.</summary>
        public string LastRecording { get; private set; }

        /// <summary>
        /// Starts the level again with this seed, or a new one, and writes down the inputs of every fixed step from there.
        /// A person who records stays a person. Returns null in a release.
        /// </summary>
        public Coroutine StartRecording(int? seed = null)
        {
            if (IsRelease || _notRecorded) return null;
            RefuseWhileBusy();
            return StartCoroutine(BeginRecording(seed ?? NewSeed()));
        }

        private IEnumerator BeginRecording(int seed)
        {
            NoteChanges();
            _recordAtLevelStart = true;
            yield return StartLevel(seed);
            if (_run != null) yield break;
            _paused = false;
            Time.timeScale = 1f;
        }

        /// <summary>Saves the recording in the game's data folder and returns the file, or null when nothing was recorded.</summary>
        public string StopRecording()
        {
            string json = FinishRecording();
            if (json == null) return null;
            string path = Path.Combine(Application.persistentDataPath, "ludic-recording-" + DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + ".json");
            File.WriteAllText(path, json);
            return path;
        }

        private string FinishRecording()
        {
            Recording made = _recording;
            if (made == null) return null;
            made.Commit();
            _recording = null;
            var fields = new List<string>
            {
                "\"schema_version\":\"1.0.0\"",
                "\"kind\":\"ludic-recording\"",
                "\"game\":" + LudicJson.Quote(_gameName),
                "\"source\":" + LudicJson.Quote(PlaySource),
                "\"seed\":" + made.Seed,
                "\"variant\":" + LudicJson.Quote(made.Variant),
                "\"values\":" + made.ValuesJson,
                "\"steps\":[" + string.Join(",", made.Steps.Select((inputs, i) => "{\"frames\":" + made.Frames[i] + ",\"inputs\":" + inputs + "}")) + "]",
                "\"outcomes\":" + OutcomesJson(made.Outcomes),
                "\"end_state\":" + LudicJson.Write(EndState(made)),
            };
            if (made.TuningChanged) fields.Add("\"tuning_changed\":true");
            if (made.Restarted) fields.Add("\"restarted\":true");
            fields.Add("\"build\":" + BuildJson);
            LastRecording = "{" + string.Join(",", fields) + "}";
            return LastRecording;
        }

        /// <summary>The state now, with the clocks counted from where the recording starts, as a replay counts them.</summary>
        private Dictionary<string, object> EndState(Recording made)
        {
            Dictionary<string, object> state = State();
            state["frame"] = _frame - made.FirstFrame;
            state["time_ms"] = Math.Round((_gameSeconds - made.FirstSeconds) * 1000.0, 3);
            return state;
        }

        private void ToggleRecording()
        {
            if (_recording != null) Debug.Log("Ludic: saved the recording in " + StopRecording());
            else if (_run == null && _rehearsal == null && !_recordAtLevelStart && !_notRecorded) StartRecording();
        }

        private static string OutcomesJson(List<Outcome> outcomes) =>
            "[" + string.Join(",", outcomes.Select(o => "{\"type\":" + LudicJson.Quote(o.Type) + ",\"frame\":" + o.Frame + "}")) + "]";

        private static int NewSeed()
        {
            var bytes = new byte[4];
            using (var random = RandomNumberGenerator.Create()) random.GetBytes(bytes);
            return (int)(BitConverter.ToUInt32(bytes, 0) & 0x7fffffff);
        }

        private void RefuseWhileBusy()
        {
            if (_run != null || _recording != null || _rehearsal != null || _recordAtLevelStart)
                throw new InvalidOperationException("Ludic is still playing or recording. Wait until that is done.");
        }

        /// <summary>Called when the level has started again. A recording starts here, at frame 0.</summary>
        private void StartRecordingHere()
        {
            if (!_recordAtLevelStart) return;
            _recordAtLevelStart = false;
            _recording = new Recording { Seed = _seed, Variant = _activeVariant, ValuesJson = ValuesJson };
        }

        /// <summary>
        /// The game or the player started the level again while recording. What came before does not lead to the end any more,
        /// so the recording starts again here, with a new seed, as a replay starts the level.
        /// </summary>
        private void RestartRecording()
        {
            int seed = NewSeed();
            _seed = seed;
            UnityEngine.Random.InitState(seed);
            _recording = new Recording { Seed = seed, Variant = _activeVariant, ValuesJson = ValuesJson, FirstFrame = _frame, FirstSeconds = _gameSeconds, Restarted = true };
        }

        /// <summary>Each fixed step, the inputs that the game gets in it. The game's own reads may still change them.</summary>
        private void RecordStep()
        {
            if (_recording == null) return;
            _recording.Commit();
            Dictionary<string, float> inputs;
            if (_run != null) inputs = new Dictionary<string, float>(_inputs);
            else if (_paused) inputs = new Dictionary<string, float>();
            else
            {
                inputs = new Dictionary<string, float>(_ownInputs) { ["move"] = LudicInput.OwnMove, ["jump"] = LudicInput.OwnJumpNow ? 1f : 0f };
            }
            _recording.Step = inputs;
        }

        /// <summary>What LudicInput gave the game from the player's own keys, so a recording holds the game's own actions too.</summary>
        internal static void NoteOwnInput(string action, float value)
        {
            LudicBridge me = Instance;
            if (me == null || me._recording == null) return;
            if (action != "restart" && action != "jump") me._ownInputs[action] = value;
            if (me._recording.Step != null) me._recording.Step[action] = value;
        }

        /// <summary>A short press between two steps belongs to the step before it, because the game uses it in the next one.</summary>
        private void NotePressForRecording()
        {
            if (_recording?.Step == null || IsDriven) return;
            if (LudicInput.OwnJumpNow) _recording.Step["jump"] = 1f;
        }

        // --- Playing a recording again ---

        /// <summary>Plays a recording again, as fast as possible, and says whether it ends the same way. Nothing of it counts as play.</summary>
        public Coroutine Replay(string recordingJson, Action<string> done)
        {
            if (IsRelease) return null;
            Dictionary<string, object> made = ReadRecording(recordingJson, out List<PlanStep> steps);
            RefuseWhileBusy();
            return StartCoroutine(Rehearse(made, steps, new[] { ValuesOf(made) }, false, runs =>
            {
                Run again = runs[0];
                Dictionary<string, object> differs = Differences(made["end_state"] as Dictionary<string, object>, again.State);
                var result = new Dictionary<string, object>
                {
                    ["kind"] = "ludic-replay",
                    ["same"] = again.Error == null && differs.Count == 0 && SameOutcomes(made["outcomes"], again.Outcomes),
                    ["frames"] = again.Frames,
                    ["end_state"] = again.State,
                    ["outcomes"] = new LudicJson.Raw(OutcomesJson(again.Outcomes)),
                    ["differs"] = differs,
                    ["error"] = again.Error,
                };
                if (made.TryGetValue("tuning_changed", out object changed) && changed is bool yes && yes)
                    result["note"] = "The values were changed while this was recorded, so it cannot end the same way for certain.";
                done?.Invoke(LudicJson.Write(result));
            }));
        }

        /// <summary>Plays the same inputs with the values of another variant, and says from which step on and how the two runs differ.</summary>
        public Coroutine CompareReplay(string recordingJson, string variant, Action<string> done)
        {
            if (IsRelease) return null;
            Dictionary<string, object> made = ReadRecording(recordingJson, out List<PlanStep> steps);
            if (_tuning == null || !_tuning.HasVariant(variant)) throw new ArgumentException("There is no variant " + variant + ".");
            RefuseWhileBusy();
            Dictionary<string, float> recorded = ValuesOf(made), other = _tuning.Resolve(variant);
            return StartCoroutine(Rehearse(made, steps, new[] { recorded, other }, true, runs =>
            {
                Run first = runs[0], second = runs[1];
                int at = -1;
                for (int i = 0; i < first.States.Count && at < 0; i++)
                    if (i >= second.States.Count || Differences(first.States[i], second.States[i]).Count > 0) at = i;
                Dictionary<string, object> Sum(Run r) => new Dictionary<string, object>
                {
                    ["outcomes"] = new LudicJson.Raw(OutcomesJson(r.Outcomes)), ["end_state"] = r.State, ["error"] = r.Error,
                };
                var result = new Dictionary<string, object>
                {
                    ["kind"] = "ludic-replay-comparison",
                    ["recorded_with"] = made.TryGetValue("variant", out object v) ? v : null,
                    ["compared_with"] = variant,
                    ["changed_values"] = Differences(recorded.ToDictionary(e => e.Key, e => (object)e.Value), other.ToDictionary(e => e.Key, e => (object)e.Value)),
                    ["same"] = at < 0,
                    ["first_difference"] = at < 0 ? null : new Dictionary<string, object>
                    {
                        ["frame"] = at, ["time_ms"] = Math.Round(at * StepSeconds * 1000.0, 1), ["state"] = Differences(first.States[at], at < second.States.Count ? second.States[at] : null),
                    },
                    ["recorded"] = Sum(first),
                    ["compared"] = Sum(second),
                    ["same_outcome"] = OutcomesJson(first.Outcomes) == OutcomesJson(second.Outcomes),
                };
                done?.Invoke(LudicJson.Write(result));
            }));
        }

        private sealed class Run
        {
            public Dictionary<string, object> State, Error;
            public int Frames;
            public List<Outcome> Outcomes;
            public List<Dictionary<string, object>> States;
        }

        /// <summary>Throws FormatException when this is not a recording that Ludic made.</summary>
        private static Dictionary<string, object> ReadRecording(string json, out List<PlanStep> steps)
        {
            if (!(LudicJson.Parse(json ?? "null") is Dictionary<string, object> made) || !(made.TryGetValue("kind", out object kind) && kind as string == "ludic-recording") ||
                !(made.TryGetValue("end_state", out object end) && end is Dictionary<string, object>) || !(made.TryGetValue("values", out object values) && values is Dictionary<string, object>))
                throw new FormatException("This is not a recording that Ludic made.");
            steps = PlanStep.ParseFile(json, out _);
            if (steps.Any(s => s.Events != null || s.Condition != null)) throw new FormatException("A recording has steps with a number of frames only.");
            return made;
        }

        private static Dictionary<string, float> ValuesOf(Dictionary<string, object> made) =>
            ((Dictionary<string, object>)made["values"]).Where(v => v.Value is double).ToDictionary(v => v.Key, v => (float)(double)v.Value);

        private static bool SameOutcomes(object recorded, List<Outcome> again)
        {
            var list = recorded as List<object> ?? new List<object>();
            return list.Count == again.Count && list.Select((o, i) =>
                o is Dictionary<string, object> m && m.TryGetValue("type", out object t) && t as string == again[i].Type &&
                m.TryGetValue("frame", out object f) && f is double d && (int)d == again[i].Frame).All(same => same);
        }

        /// <summary>
        /// Plays the recording once with each set of values, from the start of the level, and afterwards starts the level again
        /// with the values from before. Events, errors and pictures of these runs stay out of the session.
        /// </summary>
        private IEnumerator Rehearse(Dictionary<string, object> made, List<PlanStep> steps, Dictionary<string, float>[] valueSets, bool trace, Action<List<Run>> done)
        {
            NoteChanges();
            var before = new Dictionary<string, float>(_values);
            int seedBefore = _seed;
            bool pausedBefore = _paused;
            int seed = made.TryGetValue("seed", out object s) && s is double d ? (int)d : _seed;
            var runs = new List<Run>();
            try
            {
                foreach (Dictionary<string, float> values in valueSets)
                {
                    _rehearsal = new List<Outcome>();
                    _rehearsalError = null;
                    _trace = trace ? new List<Dictionary<string, object>>() : null;
                    UseValues(values);
                    yield return Play(steps, seed, false, _ => { });
                    runs.Add(new Run { State = State(), Frames = _frame, Outcomes = _rehearsal.Where(o => o.Type == "attempt_win" || o.Type == "attempt_fail").ToList(), Error = _rehearsalError, States = _trace });
                }
                _rehearsal = new List<Outcome>();
                _trace = null;
                UseValues(before);
                yield return StartLevel(seedBefore);
            }
            finally
            {
                _rehearsal = null;
                _trace = null;
                _paused = pausedBefore;
                Time.timeScale = pausedBefore ? 0f : 1f;
            }
            done(runs);
        }

        private void UseValues(Dictionary<string, float> values)
        {
            _values.Clear();
            foreach (KeyValuePair<string, float> v in values) _values[v.Key] = v.Value;
            TuningChanged?.Invoke();
        }

        /// <summary>The parts of two states that differ, as { name: [first, second] }. Numbers count as the same when they agree to 4 decimals.</summary>
        private static Dictionary<string, object> Differences(Dictionary<string, object> a, Dictionary<string, object> b)
        {
            a = a ?? new Dictionary<string, object>();
            b = b ?? new Dictionary<string, object>();
            var differs = new Dictionary<string, object>();
            foreach (string key in a.Keys.Concat(b.Keys).Distinct())
            {
                if (Clocks.Contains(key)) continue;
                a.TryGetValue(key, out object x);
                b.TryGetValue(key, out object y);
                if (Rounded(x) != Rounded(y)) differs[key] = new List<object> { x, y };
            }
            return differs;
        }

        private static string Rounded(object value)
        {
            switch (value)
            {
                case null: return "null";
                case string text: return LudicJson.Quote(text);
                case bool yes: return yes ? "true" : "false";
                case IDictionary map:
                    var fields = new List<string>();
                    foreach (DictionaryEntry e in map) fields.Add(LudicJson.Quote(e.Key.ToString()) + ":" + Rounded(e.Value));
                    fields.Sort(StringComparer.Ordinal);
                    return "{" + string.Join(",", fields) + "}";
                case Vector2 v: return Rounded(new List<object> { v.x, v.y });
                case Vector3 v: return Rounded(new List<object> { v.x, v.y, v.z });
                case IEnumerable list:
                    var items = new List<string>();
                    foreach (object item in list) items.Add(Rounded(item));
                    return "[" + string.Join(",", items) + "]";
                case IConvertible number when !(value is Enum) && !(value is char):
                    double n = Math.Round(Convert.ToDouble(number, CultureInfo.InvariantCulture), 4);
                    if (n == 0) n = 0; // no -0
                    return double.IsNaN(n) || double.IsInfinity(n) ? "null" : n.ToString("R", CultureInfo.InvariantCulture);
                default: return LudicJson.Write(value);
            }
        }
    }
}
