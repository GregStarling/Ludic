using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using Unity.Profiling;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace Ludic
{
    /// <summary>
    /// Lets a program play the game, and measures how well it runs. The handbook describes both in LUDIC-M08.
    /// Belongs to LudicBridge.cs.
    /// </summary>
    public partial class LudicBridge
    {
        private const float StepSeconds = 1f / 60f;
        private const float ReportSeconds = 10f;
        private const float LongFrameMs = 100f;
        private const int MaxErrors = 20;
        private const float MaxInputWaitMs = 1000f;

        /// <summary>Return what matters to the outcome, such as the player's place. Leave clocks out, because Ludic adds them.</summary>
        public Func<Dictionary<string, object>> StateProvider;

        /// <summary>Start the level again when this is raised, with the seed it gives. Without a listener, Ludic loads the scene again.</summary>
        public event Action<int> ResetRequested;

        /// <summary>True while a program plays or holds the game. LudicInput then gives the program's inputs.</summary>
        public static bool IsDriven => Instance != null && (Instance._run != null || Instance._paused);

        private Follow _run;
        private bool _paused;
        private bool _fast;
        private bool _stepPending;
        private int _seed = 42;
        private int _frame;
        private double _gameSeconds;
        private Dictionary<string, float> _inputs = new Dictionary<string, float>();
        private readonly Dictionary<string, int> _pressedAt = new Dictionary<string, int>();

        // --- Driving the game ---

        /// <summary>Stops game time. The picture and Ludic keep running.</summary>
        public void Pause()
        {
            if (!StartDriving()) return;
            _paused = true;
            Time.timeScale = 0f;
        }

        public void Resume()
        {
            if (!StartDriving()) return;
            _paused = false;
            Time.timeScale = 1f;
        }

        /// <summary>Runs exactly this many fixed steps of 1/60 s with these inputs held, then pauses. `done` gets the state.</summary>
        public Coroutine Step(int frames, Dictionary<string, float> inputs = null, Action<Dictionary<string, object>> done = null) =>
            StartPlaying(new List<PlanStep> { new PlanStep { Frames = frames, Inputs = inputs ?? new Dictionary<string, float>() } }, null,
                follow => done?.Invoke(follow.LastState));

        /// <summary>Steps as fast as possible until the game reports this event ("win", "fail", "end" for either, or any other name). `done` gets whether it did.</summary>
        public Coroutine RunUntil(string gameEvent, int maxFrames = 3600, Dictionary<string, float> inputs = null, Action<bool, Dictionary<string, object>> done = null) =>
            StartPlaying(new List<PlanStep> { new PlanStep { Events = PlanStep.EventNames(gameEvent), Max = maxFrames, Inputs = inputs ?? new Dictionary<string, float>() } }, null,
                follow => done?.Invoke(!follow.Failed, follow.LastState));

        /// <summary>Steps as fast as possible until the state meets a condition. `done` gets whether it did.</summary>
        public Coroutine RunUntil(Func<Dictionary<string, object>, bool> condition, int maxFrames = 3600, Dictionary<string, float> inputs = null, Action<bool, Dictionary<string, object>> done = null) =>
            StartPlaying(new List<PlanStep> { new PlanStep { Condition = condition, Max = maxFrames, Inputs = inputs ?? new Dictionary<string, float>() } }, null,
                follow => done?.Invoke(!follow.Failed, follow.LastState));

        /// <summary>Starts the level again. Unity's Random starts from this seed.</summary>
        public Coroutine ResetLevel(int seed, Action<Dictionary<string, object>> done = null) =>
            StartPlaying(new List<PlanStep>(), seed, follow => done?.Invoke(State()));

        /// <summary>Plays a drive file as fast as possible. `done` gets the result as JSON.</summary>
        public Coroutine Drive(string planJson, Action<string> done)
        {
            List<PlanStep> steps = PlanStep.ParseFile(planJson, out int? seed);
            return StartPlaying(steps, seed ?? _seed, follow => done?.Invoke(LudicJson.Write(DescribeRun(follow, "fast"))));
        }

        /// <summary>What matters to the outcome, as the game reports it, with the frame, the time and the seed.</summary>
        public Dictionary<string, object> State()
        {
            Dictionary<string, object> own = StateProvider?.Invoke();
            var state = own == null ? new Dictionary<string, object>() : new Dictionary<string, object>(own);
            state["frame"] = _frame;
            state["time_ms"] = Math.Round(_gameSeconds * 1000.0, 3);
            state["seed"] = _seed;
            return state;
        }

        internal static float DrivenValue(string action) =>
            Instance._run != null && Instance._inputs.TryGetValue(action, out float value) ? value : 0f;

        /// <summary>An input that goes from 0 to something counts as one press.</summary>
        internal static bool DrivenPress(string action) =>
            Instance._pressedAt.TryGetValue(action, out int at) && at == Time.frameCount;

        internal static bool AnyDrivenPress => Instance._pressedAt.ContainsValue(Time.frameCount);
        internal static bool AnyDrivenInput => Instance._run != null && Instance._inputs.Values.Any(v => v != 0f);

        /// <summary>A session that a program played is never a person's.</summary>
        private bool StartDriving()
        {
            if (IsRelease && !_isCapture) return false;
            if (_run != null) throw new InvalidOperationException("Ludic is still playing. Wait until that is done.");
            MarkAsBot();
            return true;
        }

        private Coroutine StartPlaying(List<PlanStep> steps, int? seed, Action<Follow> done) =>
            StartDriving() ? StartCoroutine(Play(steps, seed, false, done)) : null;

        private IEnumerator Play(List<PlanStep> steps, int? seed, bool atNormalSpeed, Action<Follow> done)
        {
            float fixedBefore = Time.fixedDeltaTime;
            int syncBefore = QualitySettings.vSyncCount, rateBefore = Application.targetFrameRate;
            _fast = !atNormalSpeed;
            Time.fixedDeltaTime = StepSeconds;
            if (_fast)
            {
                QualitySettings.vSyncCount = 0;
                Application.targetFrameRate = -1;
            }
            if (seed.HasValue) yield return StartLevel(seed.Value);
            _trace?.Add(State());

            _leaveOutNext = "paused";
            _pressedAt.Clear();
            _inputs = new Dictionary<string, float>();
            var follow = new Follow(this, steps);
            _run = follow;
            follow.Begin();
            if (!follow.IsOver)
            {
                _paused = false;
                Time.timeScale = 1f;
                if (_fast) Time.captureDeltaTime = NextFrameSeconds();
                while (!follow.IsOver)
                {
                    yield return null;
                    if (_fast) Time.captureDeltaTime = StepSeconds;
                }
            }
            EndRun();
            _run = null;
            Time.captureDeltaTime = 0f;
            Time.fixedDeltaTime = fixedBefore;
            QualitySettings.vSyncCount = syncBefore;
            Application.targetFrameRate = rateBefore;
            _leaveOutNext = "paused";
            _fast = false;
            done?.Invoke(follow);
        }

        private void EndRun()
        {
            Time.timeScale = 0f;
            _paused = true;
        }

        /// <summary>
        /// Unity runs a fixed step whenever enough game time has passed. Half a step away from that moment, each frame gets exactly
        /// one fixed step. At the moment itself, rounding would give some frames none and others two.
        /// </summary>
        private static float NextFrameSeconds()
        {
            float waiting = (float)(Time.timeAsDouble - Time.fixedTimeAsDouble);
            return Mathf.Abs(waiting - StepSeconds / 2f) < StepSeconds / 5f ? StepSeconds : Mathf.Max(StepSeconds * 1.5f - waiting, StepSeconds / 10f);
        }

        private IEnumerator StartLevel(int seed)
        {
            if (_fast)
            {
                // Puts the clock in the same place before every level, while the old one is still there.
                Time.captureDeltaTime = NextFrameSeconds();
                Time.timeScale = 1f;
                yield return null;
            }
            Time.timeScale = 0f;
            _paused = true;
            Time.captureDeltaTime = _fast ? StepSeconds : 0f;
            yield return null;
            _seed = seed;
            UnityEngine.Random.InitState(seed);
            // The attempt that the game reports now was started by a program, also in the new scene's Start methods.
            _startingLevel = true;
            try
            {
                if (ResetRequested != null) ResetRequested.Invoke(seed);
                else
                {
                    Scene scene = SceneManager.GetActiveScene();
                    if (scene.buildIndex >= 0) SceneManager.LoadScene(scene.buildIndex);
                    else Debug.LogWarning("Ludic: this scene is not in the build's list, so it could not be loaded again. Listen to ResetRequested, or add the scene.");
                }
                // The new scene's Start methods run in these frames.
                yield return null;
                yield return null;
            }
            finally
            {
                _startingLevel = false;
            }
            UnityEngine.Random.InitState(seed);
            _frame = 0;
            _gameSeconds = 0;
            StartRecordingHere();
        }

        private void FixedUpdate()
        {
            SettleStep();
            _frame++;
            _gameSeconds += Time.fixedDeltaTime;
            if (_run != null && !_run.IsOver)
            {
                foreach (KeyValuePair<string, float> input in _run.Inputs)
                    if (input.Value != 0f && !(_inputs.TryGetValue(input.Key, out float before) && before != 0f)) _pressedAt[input.Key] = Time.frameCount;
                _inputs = _run.Inputs;
                _stepPending = true;
            }
            RecordStep();
        }

        private void LateUpdate()
        {
            SettleStep();
            NoteEffect();
        }

        /// <summary>After each fixed step, when its physics are done too.</summary>
        private void SettleStep()
        {
            if (!_stepPending || _run == null) return;
            _stepPending = false;
            _trace?.Add(State());
            _run.Stepped();
            if (_run.IsOver) EndRun();
        }

        private Dictionary<string, object> DescribeRun(Follow follow, string pace) => new Dictionary<string, object>
        {
            ["schema_version"] = "1.0.0",
            ["kind"] = "ludic-drive-result",
            ["source"] = "bot",
            ["game"] = _gameName,
            ["pace"] = pace,
            ["seed"] = _seed,
            ["passed"] = follow != null && follow.IsComplete && _errors.Count == 0,
            ["steps"] = follow == null ? new List<object>() : follow.Done,
            ["final_state"] = follow?.LastState,
            ["errors"] = _errors.Select(e => (object)new Dictionary<string, object> { ["message"] = e.Message, ["where"] = e.Where, ["count"] = e.Count }).ToList(),
            ["build"] = new LudicJson.Raw(BuildJson),
            ["tuning"] = new Dictionary<string, object> { ["variant"] = _activeVariant, ["values"] = new Dictionary<string, float>(_values) },
        };

        /// <summary>One step of a drive file.</summary>
        private sealed class PlanStep
        {
            public int Frames, Max;
            /// <summary>The events that end this step, or null.</summary>
            public string[] Events;
            public Func<Dictionary<string, object>, bool> Condition;
            public Dictionary<string, float> Inputs = new Dictionary<string, float>();

            public static string[] EventNames(string name) =>
                name == "win" ? new[] { "attempt_win" } : name == "fail" ? new[] { "attempt_fail" } : name == "end" ? new[] { "attempt_win", "attempt_fail" } : new[] { name };

            /// <summary>What ended_by says: "win", "fail" or the name of the event.</summary>
            public static string Said(string eventName) => eventName == "attempt_win" ? "win" : eventName == "attempt_fail" ? "fail" : eventName;

            public static List<PlanStep> ParseFile(string json, out int? seed)
            {
                if (!(LudicJson.Parse(json) is Dictionary<string, object> plan) || !(Get(plan, "schema_version") is string version) || version != "1.0.0" ||
                    !(Get(plan, "steps") is List<object> list) || list.Count == 0)
                    throw new FormatException("This is not a usable drive file: it needs \"schema_version\": \"1.0.0\" and a list named \"steps\".");
                seed = Get(plan, "seed") is double s ? (int)s : (int?)null;
                return list.Select((step, i) => ParseStep(step as Dictionary<string, object>, i + 1)).ToList();
            }

            private static object Get(Dictionary<string, object> map, string key) => map.TryGetValue(key, out object v) ? v : null;

            private static PlanStep ParseStep(Dictionary<string, object> map, int number)
            {
                FormatException Wrong(string what) => new FormatException("This is not a usable drive file: step " + number + " " + what + ".");
                if (map == null) throw Wrong("must be an object");
                var step = new PlanStep();
                object until = Get(map, "until");
                if (!(Get(map, until == null ? "frames" : "max_frames") is double count) || count < 1) throw Wrong("needs frames, or until with max_frames");
                if (until == null) step.Frames = (int)count;
                else step.Max = (int)count;
                if (until is string name) step.Events = EventNames(name);
                else if (until is Dictionary<string, object> test)
                {
                    if (!(Get(test, "state") is string key)) throw Wrong("has an until without the name of a state");
                    if (test.TryGetValue("equals", out object same)) step.Condition = state => IsSame(Get(state, key), same);
                    else if (Get(test, "at_least") is double least) step.Condition = state => TryNumber(Get(state, key), out double v) && v >= least;
                    else if (Get(test, "at_most") is double most) step.Condition = state => TryNumber(Get(state, key), out double v) && v <= most;
                    else throw Wrong("has an until without equals, at_least or at_most");
                }
                else if (until != null) throw Wrong("has an until that is neither an event nor a state");
                if (Get(map, "inputs") is Dictionary<string, object> inputs)
                    foreach (KeyValuePair<string, object> input in inputs)
                        step.Inputs[input.Key] = input.Value is double v ? (float)v : throw Wrong("has an input that is not a number");
                return step;
            }

            private static bool TryNumber(object value, out double number)
            {
                number = 0;
                if (value == null || value is string || value is bool || !(value is IConvertible)) return false;
                number = Convert.ToDouble(value, CultureInfo.InvariantCulture);
                return true;
            }

            private static bool IsSame(object a, object b) =>
                TryNumber(a, out double x) && TryNumber(b, out double y) ? (float)x == (float)y : Equals(a?.ToString(), b?.ToString()) && (a is bool) == (b is bool);
        }

        /// <summary>Walks through the steps of a drive file.</summary>
        private sealed class Follow
        {
            public readonly List<object> Done = new List<object>();
            public Dictionary<string, object> LastState { get; private set; }
            public bool Failed { get; private set; }
            public bool IsOver => Failed || Done.Count == _steps.Count;
            public bool IsComplete => !Failed && Done.Count == _steps.Count;
            public Dictionary<string, float> Inputs => _steps[Done.Count].Inputs;
            public int StepNumber => Mathf.Min(Done.Count + 1, _steps.Count);

            private readonly LudicBridge _bridge;
            private readonly List<PlanStep> _steps;
            private int _frames;
            private Dictionary<string, object> _atEvent;
            private string _eventSeen;

            public Follow(LudicBridge bridge, List<PlanStep> steps)
            {
                _bridge = bridge;
                _steps = steps;
            }

            public void Stop() => Failed = true;

            /// <summary>The game threw an error in this step. The step ends there, and says what and where.</summary>
            public void Stop(string message, string where)
            {
                if (IsOver) return;
                Dictionary<string, object> state;
                try
                {
                    state = _bridge.State();
                }
                catch (Exception)
                {
                    state = null;
                }
                Done.Add(new Dictionary<string, object>
                {
                    ["step"] = Done.Count + 1, ["frames"] = _frames, ["ended_by"] = "error",
                    ["error"] = new Dictionary<string, object> { ["message"] = message, ["where"] = where }, ["state"] = state,
                });
                if (state != null) LastState = state;
                Failed = true;
            }

            /// <summary>The state at the event itself, before the game starts the next round.</summary>
            public void NoteEvent(string name)
            {
                if (IsOver || _atEvent != null || _steps[Done.Count].Events == null || Array.IndexOf(_steps[Done.Count].Events, name) < 0) return;
                _atEvent = _bridge.State();
                _eventSeen = name;
            }

            public void Begin()
            {
                _atEvent = null;
                if (IsOver || _steps[Done.Count].Condition == null) return;
                Dictionary<string, object> now = _bridge.State();
                if (_steps[Done.Count].Condition(now)) Finish("state", true, now);
            }

            public void Stepped()
            {
                if (IsOver) return;
                _frames++;
                PlanStep step = _steps[Done.Count];
                if (_atEvent != null)
                {
                    Finish(PlanStep.Said(_eventSeen), true, _atEvent);
                    return;
                }
                if (step.Condition == null && _frames < (step.Events == null ? step.Frames : step.Max)) return;
                Dictionary<string, object> now = _bridge.State();
                if (step.Events == null && step.Condition == null) Finish("frames", null, now);
                else if (step.Condition != null && step.Condition(now)) Finish("state", true, now);
                else if (_frames >= step.Max) Finish("max_frames", false, now);
            }

            private void Finish(string endedBy, bool? reached, Dictionary<string, object> state)
            {
                var entry = new Dictionary<string, object> { ["step"] = Done.Count + 1, ["frames"] = _frames, ["ended_by"] = endedBy };
                if (reached.HasValue) entry["reached"] = reached.Value;
                entry["state"] = state;
                Done.Add(entry);
                LastState = state;
                _frames = 0;
                if (reached == false) Failed = true;
                Begin();
            }
        }

        // --- How well the game runs ---

        private sealed class SeenError { public string Message, Where; public int Count; }
        private sealed class WorstFrame { public float Ms; public int AtMs, Frame; public int? Step; }

        private readonly List<SeenError> _errors = new List<SeenError>();
        private int _moreErrors;
        private readonly List<float> _periodMs = new List<float>();
        private readonly List<float> _periodDelays = new List<float>();
        private readonly Dictionary<string, float> _leftOut = new Dictionary<string, float>();
        private float _periodStart, _worstMs;
        private int _worstAtMs, _longFrames;
        private double _lastFrameAt = -1;
        private float _lastLongFrame = -10f;
        private string _leaveOutNext = "loading";
        private double _pressAt = -1;
        private bool _pressSeen;
        private string _pressState, _stateBefore;
        private bool _stateStoodStill;
        private Capture _capture;

        private void StartMeasuring()
        {
            Application.logMessageReceived += NoteLog;
            SceneManager.sceneLoaded += NoteSceneLoaded;
        }

        private void OnDestroy()
        {
            if (Instance != this) return;
            Application.logMessageReceived -= NoteLog;
            SceneManager.sceneLoaded -= NoteSceneLoaded;
        }

        private void NoteSceneLoaded(Scene scene, LoadSceneMode mode) => _leaveOutNext = "loading";

        private void OnApplicationFocus(bool hasFocus)
        {
            if (hasFocus && !Application.runInBackground) _leaveOutNext = "hidden";
        }

        private void NoteLog(string message, string stack, LogType type)
        {
            if (type != LogType.Exception || !IsRecording) return;
            if (_rehearsal != null)
            {
                // An error in a replay belongs to its result, not to the session.
                _rehearsalError ??= new Dictionary<string, object> { ["message"] = message.Length > 300 ? message.Substring(0, 300) : message, ["where"] = PlaceOf(stack), ["frame"] = _frame };
                _run?.Stop();
                return;
            }
            _moreErrors++;
            string text = message.Length > 300 ? message.Substring(0, 300) : message;
            string where = PlaceOf(stack);
            SeenError known = _errors.Find(e => e.Message == text && e.Where == where);
            if (known != null) known.Count++;
            else if (_errors.Count < MaxErrors)
            {
                _errors.Add(new SeenError { Message = text, Where = where, Count = 1 });
                TrackEvent("error", "\"message\":" + LudicJson.Quote(text) + ",\"where\":" + LudicJson.Quote(where) + ",\"count\":1");
            }
            _run?.Stop(text, where);
        }

        /// <summary>"ToyController.cs:12", or the method in a build without line numbers. Never a folder, which may hold a person's name.</summary>
        private static string PlaceOf(string stack)
        {
            string line = (stack ?? "").Split('\n').FirstOrDefault(l => l.Trim().Length > 0);
            if (line == null) return "unknown";
            int at = line.LastIndexOf("(at ", StringComparison.Ordinal);
            if (at < 0) return line.Trim();
            string place = line.Substring(at + 4).TrimEnd(')', ' ', '\r');
            return place.StartsWith("<", StringComparison.Ordinal) ? line.Substring(0, at).Trim() : place.Substring(place.LastIndexOfAny(new[] { '/', '\\' }) + 1);
        }

        /// <summary>The time between two frames, taken at the start of each.</summary>
        private void NoteFrame()
        {
            double now = Time.realtimeSinceStartupAsDouble;
            float ms = (float)((now - _lastFrameAt) * 1000.0);
            bool isFirst = _lastFrameAt < 0;
            _lastFrameAt = now;
            if (isFirst || !IsRecording) return;
            string reason = _leaveOutNext ?? (_paused || _fast ? "paused" : null);
            _leaveOutNext = null;
            if (reason != null)
            {
                _leftOut[reason] = (_leftOut.TryGetValue(reason, out float sum) ? sum : 0f) + ms;
                _pressAt = -1;
                return;
            }
            if (_periodMs.Count == 0) _periodStart = Time.realtimeSinceStartup;
            _periodMs.Add(ms);
            _capture?.Note(ms, _run?.StepNumber, _frame);
            if (ms > _worstMs)
            {
                _worstMs = ms;
                _worstAtMs = NowMs;
            }
            if (ms > LongFrameMs)
            {
                _longFrames++;
                if (Time.realtimeSinceStartup - _lastLongFrame >= 1f)
                {
                    _lastLongFrame = Time.realtimeSinceStartup;
                    TrackEvent("long_frame", "\"ms\":" + LudicJson.Number((float)Math.Round(ms, 1)));
                }
            }
            if (Time.realtimeSinceStartup - _periodStart >= ReportSeconds) ReportFrames();
        }

        /// <summary>Sums up what happened since the last report.</summary>
        private void ReportFrames()
        {
            if (!IsRecording || (_periodMs.Count == 0 && _moreErrors == 0)) return;
            bool any = _periodMs.Count > 0;
            var report = new Dictionary<string, object>
            {
                ["seconds"] = Math.Round(_periodMs.Sum() / 1000.0, 2),
                ["frames"] = _periodMs.Count,
                ["p50_ms"] = LudicFrames.Percentile(_periodMs, 0.5),
                ["p95_ms"] = LudicFrames.Percentile(_periodMs, 0.95),
                ["p99_ms"] = LudicFrames.Percentile(_periodMs, 0.99),
                ["worst_ms"] = any ? Math.Round(_worstMs, 1) : (object)null,
                ["worst_at_ms"] = any ? _worstAtMs : (object)null,
                ["long_frames"] = _longFrames,
                ["errors"] = _moreErrors,
                ["histogram"] = LudicFrames.Histogram(_periodMs),
                ["left_out_ms"] = _leftOut.ToDictionary(e => e.Key, e => (object)Mathf.RoundToInt(e.Value)),
            };
            var delay = _periodDelays.Count == 0 ? null : new Dictionary<string, object>
            {
                ["count"] = _periodDelays.Count,
                ["p50_ms"] = LudicFrames.Percentile(_periodDelays, 0.5),
                ["p95_ms"] = LudicFrames.Percentile(_periodDelays, 0.95),
                ["histogram"] = LudicFrames.Histogram(_periodDelays),
            };
            _periodMs.Clear();
            _periodDelays.Clear();
            _leftOut.Clear();
            _worstMs = 0f;
            _longFrames = 0;
            _moreErrors = 0;
            TrackEvent("frame_report", LudicJson.Fields(report));
            if (delay != null) TrackEvent("input_delay", LudicJson.Fields(delay));
        }

        /// <summary>
        /// Counts from the frame in which Unity reported the key to the frame after the one that drew its effect.
        /// Only while the state stood still, because in a moving game nobody can tell what the key changed.
        /// </summary>
        private void NotePress()
        {
            if (_pressAt >= 0 || !_stateStoodStill || IsDriven) return;
            _pressAt = Time.realtimeSinceStartupAsDouble;
            _pressState = _stateBefore;
            _pressSeen = false;
        }

        private void NoteShownEffect()
        {
            if (!_pressSeen || _pressAt < 0) return;
            _periodDelays.Add((float)((Time.realtimeSinceStartupAsDouble - _pressAt) * 1000.0));
            _pressAt = -1;
            _pressSeen = false;
        }

        private void NoteEffect()
        {
            if (StateProvider == null || !IsRecording || _isBot) return;
            string now = LudicJson.Write(StateProvider());
            if (_pressAt >= 0 && now != _pressState) _pressSeen = true;
            else if (_pressAt >= 0 && (Time.realtimeSinceStartupAsDouble - _pressAt) * 1000.0 > MaxInputWaitMs) _pressAt = -1;
            _stateStoodStill = now == _stateBefore;
            _stateBefore = now;
        }

        // --- Started from the command line, or as the copy that "ludic build" measures ---

        private bool _isCapture;

        private static string Argument(string name)
        {
            string start = "-" + name + "=";
            string found = Environment.GetCommandLineArgs().FirstOrDefault(a => a.StartsWith(start, StringComparison.Ordinal));
            return found?.Substring(start.Length);
        }

        /// <summary>
        /// Plays a drive file if this game was started for that, writes the result and quits. With -ludicRecord=FILE it also records the run.
        /// -ludicReplay=FILE plays a recording again instead, and with -ludicVariant=NAME compares it with that variant.
        /// </summary>
        private void PlayFromCommandLine()
        {
            string resultFile = Argument("ludicResult");
            if (Application.isEditor || string.IsNullOrEmpty(resultFile)) return;
            // Ludic wrote down the play of this run already.
            savePlaytestOnQuit = false;
            string replayFile = _isCapture || IsRelease ? null : Argument("ludicReplay");
            if (replayFile != null)
            {
                MarkAsBot();
                Application.runInBackground = true;
                StartCoroutine(ReplayAndQuit(replayFile, Argument("ludicVariant"), resultFile));
                return;
            }
            string planFile = _isCapture ? Path.Combine(Application.streamingAssetsPath, "ludic.drive.json") : IsRelease ? null : Argument("ludicDrive");
            if (planFile == null) return;
            MarkAsBot();
            Application.runInBackground = true;
            StartCoroutine(PlayAndQuit(File.Exists(planFile) ? File.ReadAllText(planFile) : null, resultFile));
        }

        private IEnumerator PlayAndQuit(string planJson, string resultFile)
        {
            while (!Ready) yield return null;
            // The first frames belong to the loading of the game.
            yield return null;
            yield return null;
            float loadMs = Time.realtimeSinceStartup * 1000f;
            List<PlanStep> steps = null;
            int? seed = null;
            Follow follow = null;
            if (planJson != null)
            {
                try
                {
                    steps = PlanStep.ParseFile(planJson, out seed);
                }
                catch (FormatException e)
                {
                    Debug.LogException(e);
                }
            }
            else if (!_isCapture) Debug.LogException(new FileNotFoundException("The drive file was not found."));

            float ownStep = Time.fixedDeltaTime;
            if (_isCapture) _capture = new Capture();
            string recordFile = _isCapture || IsRelease ? null : Argument("ludicRecord");
            _recordAtLevelStart = recordFile != null && steps != null;
            if (steps != null && _errors.Count == 0) yield return Play(steps, seed ?? _seed, _isCapture, f => follow = f);
            _recordAtLevelStart = false;
            string recording = FinishRecording();
            if (recordFile != null && recording != null) WriteWhole(recordFile, recording);
            else if (_isCapture && planJson == null)
                for (float end = Time.realtimeSinceStartup + 2f; Time.realtimeSinceStartup < end && _errors.Count == 0;) yield return null;

            Dictionary<string, object> result = DescribeRun(follow, _isCapture ? "normal" : "fast");
            if (_isCapture)
            {
                result["played"] = planJson != null;
                if (planJson == null) result["passed"] = _errors.Count == 0 && _capture.Frames > 0;
                result["device"] = new Dictionary<string, object>
                {
                    ["graphics"] = SystemInfo.graphicsDeviceName, ["graphics_api"] = SystemInfo.graphicsDeviceType.ToString(),
                    ["width"] = Screen.width, ["height"] = Screen.height, ["quality"] = QualitySettings.names.Length > 0 ? QualitySettings.names[QualitySettings.GetQualityLevel()] : null,
                    ["vsync"] = QualitySettings.vSyncCount > 0,
                };
                result["performance"] = _capture.Describe(loadMs);
                if (Mathf.Abs(ownStep - StepSeconds) > 0.0001f)
                    result["notes"] = new List<object> { "Physics ran 60 times a second, as it does whenever a drive file plays. The game's own setting is " + LudicJson.Number((float)Math.Round(1f / ownStep, 1)) + "." };
            }
            try
            {
                WriteWhole(resultFile, LudicJson.Write(result));
                yield return LetStudioCatchUp();
            }
            finally { Application.Quit(); }
        }

        /// <summary>Pictures and events of the last moments still go to Studio before the game closes, for a few seconds at most.</summary>
        private IEnumerator LetStudioCatchUp()
        {
            for (float end = Time.realtimeSinceStartup + 5f; Time.realtimeSinceStartup < end && (ConnectionState == "connected" || ConnectionState == "connecting") && (EventsWaiting > 0 || PicturesWaiting > 0);)
                yield return null;
        }

        /// <summary>Whoever waits for this file must never read half of it.</summary>
        private static void WriteWhole(string file, string text)
        {
            File.WriteAllText(file + ".part", text);
            File.Delete(file); // Left by an earlier run.
            File.Move(file + ".part", file);
        }

        private IEnumerator ReplayAndQuit(string recordingFile, string variant, string resultFile)
        {
            while (!Ready) yield return null;
            yield return null;
            yield return null;
            string result = null;
            Coroutine running = null;
            try
            {
                string json = File.ReadAllText(recordingFile);
                running = variant == null ? Replay(json, r => result = r) : CompareReplay(json, variant, r => result = r);
            }
            catch (Exception e) when (e is IOException || e is FormatException || e is ArgumentException || e is UnauthorizedAccessException)
            {
                result = LudicJson.Write(new Dictionary<string, object> { ["kind"] = variant == null ? "ludic-replay" : "ludic-replay-comparison", ["error"] = new Dictionary<string, object> { ["message"] = e.Message } });
            }
            if (running != null) yield return running;
            try
            {
                WriteWhole(resultFile, result ?? "{\"error\":{\"message\":\"The replay did not finish.\"}}");
                yield return LetStudioCatchUp();
            }
            finally { Application.Quit(); }
        }

        /// <summary>Every frame of a measured run.</summary>
        private sealed class Capture
        {
            private readonly List<float> _ms = new List<float>(8192);
            private readonly List<WorstFrame> _worst = new List<WorstFrame>();
            private ProfilerRecorder _memory = ProfilerRecorder.StartNew(ProfilerCategory.Memory, "System Used Memory");
            private double _runMs;
            private long _mostMemory;

            public int Frames => _ms.Count;

            public void Note(float ms, int? step, int frame)
            {
                _ms.Add(ms);
                _runMs += ms;
                if (_memory.Valid && _memory.LastValue > _mostMemory) _mostMemory = _memory.LastValue;
                if (_worst.Count == 5 && ms <= _worst[4].Ms) return;
                _worst.Add(new WorstFrame { Ms = ms, AtMs = (int)_runMs, Step = step, Frame = frame });
                _worst.Sort((a, b) => b.Ms.CompareTo(a.Ms));
                if (_worst.Count > 5) _worst.RemoveAt(5);
            }

            public Dictionary<string, object> Describe(float loadMs)
            {
                _memory.Dispose();
                return new Dictionary<string, object>
                {
                    ["seconds"] = Math.Round(_runMs / 1000.0, 2),
                    ["frames"] = _ms.Count,
                    ["p50_ms"] = LudicFrames.Percentile(_ms, 0.5, 2),
                    ["p95_ms"] = LudicFrames.Percentile(_ms, 0.95, 2),
                    ["p99_ms"] = LudicFrames.Percentile(_ms, 0.99, 2),
                    ["worst"] = _worst.Select(w => (object)new Dictionary<string, object> { ["ms"] = Math.Round(w.Ms, 1), ["at_ms"] = w.AtMs, ["step"] = w.Step, ["frame"] = w.Frame }).ToList(),
                    ["histogram"] = LudicFrames.Histogram(_ms),
                    ["load_ms"] = Mathf.RoundToInt(loadMs),
                    ["memory_mb"] = _mostMemory > 0 ? Math.Round(_mostMemory / 1048576.0, 1) : (object)null,
                };
            }
        }
    }

    internal static class LudicFrames
    {
        /// <summary>Upper limits of the histogram in every frame_report, the same in all engines. One more count holds everything above.</summary>
        private static readonly float[] Limits = { 4, 6, 8, 9, 10, 12, 14, 16, 17, 18, 20, 22, 25, 28, 30, 33, 34, 36, 40, 45, 50, 60, 75, 100, 150, 200, 300, 500, 1000 };

        public static List<object> Histogram(List<float> numbers)
        {
            var counts = new int[Limits.Length + 1];
            foreach (float n in numbers)
            {
                int at = Array.FindIndex(Limits, limit => n <= limit);
                counts[at < 0 ? Limits.Length : at]++;
            }
            return counts.Select(c => (object)c).ToList();
        }

        /// <summary>The value that this share of the numbers stays within, or null without numbers.</summary>
        public static object Percentile(List<float> numbers, double share, int digits = 1)
        {
            if (numbers.Count == 0) return null;
            float[] sorted = numbers.ToArray();
            Array.Sort(sorted);
            return Math.Round(sorted[Math.Max(0, (int)Math.Ceiling(sorted.Length * share) - 1)], digits);
        }
    }
}
