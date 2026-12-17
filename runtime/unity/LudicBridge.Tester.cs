using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using UnityEngine;

namespace Ludic
{
    /// <summary>
    /// Asks who is playing, without asking for a name: a tester gets a made-up code that stays on their device.
    /// The handbook explains this in LUDIC-M12. Belongs to LudicBridge.cs.
    /// </summary>
    public partial class LudicBridge
    {
        /// <summary>The same text as in the handbook and in the other engines. {code} is the player's code.</summary>
        private const string Consent =
            "This test version records how you play: when you start, act, fail and win, where you pause, what you answer, how smoothly the game runs, and pictures of the game at some of those moments. It does not ask for your name. You are known by a code, {code}, which stays on this device. The people who asked you to test get this data, to improve the game. To have it deleted, give them your code. You can stop at any time by closing the game.";
        /// <summary>Without the letters and digits that look alike.</summary>
        private const string CodeLetters = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
        private static readonly Regex CodeForm = new Regex("^P-[0-9A-Z]{6}$");

        private enum Page { None, New, Known, Why }

        /// <summary>The player's code and the days on which they played this game. Kept on this device only.</summary>
        private sealed class Player
        {
            public string Id;
            public List<string> Days = new List<string>();
        }

        private bool _askingTester;
        private string _heldStart; // Nobody plays while the question is open, so the attempt starts with the answer. Null: no attempt waits.
        private CursorLockMode _cursorBefore;
        private bool _cursorWasVisible;
        private Page _page;
        private Player _known, _offered;
        private int _hideGuiFrame = -1;

        private bool _notRecorded;

        /// <summary>True after the tester chose "Do not record my play": nothing of this run is kept, sent or saved.</summary>
        public bool IsNotRecorded => _notRecorded;

        /// <summary>In a build, nothing goes to Studio or to the disk before the tester has answered. Play waits in memory.</summary>
        private bool IsWaitingForAnswer => _askingTester && !Application.isEditor;

        /// <summary>True while the tester answers the question, so the game can ignore those keys.</summary>
        public static bool IsAskingTester => Instance != null && Instance._askingTester;

        private string PlayerKey => "ludic.player:" + _gameName;

        /// <summary>Shows the question "Who is playing?". Only an answer given there makes the session human.</summary>
        public void AskTester()
        {
            if (IsRelease || _isBot || _confirmedAt != null || _askingTester || _notRecorded) return;
            _askingTester = true;
            _page = Page.None;
            _heldStart = _inActivePlay ? "" : null;
            _inActivePlay = false;
            _cursorBefore = Cursor.lockState;
            _cursorWasVisible = Cursor.visible;
        }

        private void CloseTesterPrompt()
        {
            if (!_askingTester) return;
            _askingTester = false;
            Cursor.lockState = _cursorBefore;
            Cursor.visible = _cursorWasVisible;
        }

        private void OnGUI()
        {
            // A picture of this moment shows the game, not Ludic.
            if (Time.frameCount == _hideGuiFrame) return;
            float scale = Mathf.Max(1f, Screen.height / 720f);
            GUI.matrix = Matrix4x4.Scale(new Vector3(scale, scale, 1f));
            if (_recording != null && !IsDriven) GUI.Label(new Rect(12f, 8f, 320f, 24f), "Recording your inputs. F8 stops.");
            // The game's name, and so the player's code, comes with the tuning file.
            if (!_askingTester || !Ready) return;
            if (Cursor.lockState != CursorLockMode.None)
            {
                // The game may take the mouse after this opened. Give it back when the tester has answered.
                _cursorBefore = Cursor.lockState;
                _cursorWasVisible = Cursor.visible;
            }
            Cursor.lockState = CursorLockMode.None;
            Cursor.visible = true;
            if (_page == Page.None)
            {
                _known = ReadPlayer();
                if (_known == null) OfferNewPlayer();
                else _page = Page.Known;
            }

            var area = new Rect((Screen.width / scale - 380f) / 2f, 40f, 380f, 300f);
            GUI.Box(area, GUIContent.none);
            GUILayout.BeginArea(new Rect(area.x + 12f, area.y + 8f, area.width - 24f, area.height - 16f));
            GUILayout.Label("Who is playing?");
            if (_page == Page.Why) AskWhy();
            else AskWho();
            GUILayout.Label(ConnectionText);
            GUILayout.EndArea();
        }

        private void AskWho()
        {
            Player shown = _page == Page.Known ? _known : _offered;
            GUILayout.Label(Consent.Replace("{code}", shown.Id));
            if (_page == Page.Known) GUILayout.Label("This game was played here before, by " + _known.Id + ".");
            GUILayout.BeginHorizontal();
            if (_page == Page.New && GUILayout.Button("I am a person, and that is fine")) Answer(_offered, null);
            if (_page == Page.Known && GUILayout.Button("That was me"))
            {
                if (_known.Days.Contains(Today)) Answer(_known, null);
                else _page = Page.Why;
            }
            if (_page == Page.Known && GUILayout.Button("I am someone else")) OfferNewPlayer();
            if (GUILayout.Button("Do not record my play")) DoNotRecord();
            GUILayout.EndHorizontal();
        }

        private void AskWhy()
        {
            GUILayout.Label("Why did you play again today?");
            if (GUILayout.Button("I wanted to")) Answer(_known, "own");
            if (GUILayout.Button("Somebody asked or reminded me")) Answer(_known, "reminded");
            if (GUILayout.Button("No answer")) Answer(_known, null);
        }

        private void OfferNewPlayer()
        {
            _offered = new Player { Id = NewCode() };
            _page = Page.New;
        }

        private void Answer(Player player, string prompted)
        {
            if (player != null) ConfirmPlayer(player, prompted);
            CloseTesterPrompt();
            _lastInputTime = Time.realtimeSinceStartup;
            TrackEvent("tester_prompt_closed");
            StartAfterAnswer();
        }

        /// <summary>
        /// The tester does not want their play recorded: what was kept is thrown away, the playtests this run saved are removed,
        /// no question follows, and Studio is asked to delete what it got.
        /// </summary>
        private void DoNotRecord()
        {
            _notRecorded = true;
            CloseTesterPrompt();
            _heldStart = null;
            _recording = null;
            _recordAtLevelStart = false;
            _eventJsons.Clear();
            _tuningJsons.Clear();
            _pictures.Clear();
            _picturesForThisFrame.Clear();
            while (_picturesDone.TryDequeue(out _)) { }
            _picturesInWork = 0;
            _changes.Clear();
            foreach (string file in _savedFiles)
            {
                try
                {
                    if (System.IO.File.Exists(file)) System.IO.File.Delete(file);
                }
                catch (Exception e) when (e is System.IO.IOException || e is UnauthorizedAccessException)
                {
                    Debug.LogWarning("Ludic: could not remove " + System.IO.Path.GetFileName(file) + ". " + e.Message);
                }
            }
            _savedFiles.Clear();
            _forgetDue = syncToStudio && !string.IsNullOrEmpty(bridgeUrl) && !IsRelease;
            _retryAt = 0f;
            _retrySec = 1f;
        }

        private void StartAfterAnswer()
        {
            _lastEndTime = -1f;
            string held = _heldStart;
            _heldStart = null;
            if (held != null) TrackEvent("attempt_start", held);
        }

        private static string Today => DateTime.Now.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

        private static string NewCode()
        {
            var bytes = new byte[6];
            // Not UnityEngine.Random, which belongs to the game's seed and would give every player the same code.
            using (var random = RandomNumberGenerator.Create()) random.GetBytes(bytes);
            return "P-" + new string(bytes.Select(b => CodeLetters[b % CodeLetters.Length]).ToArray());
        }

        private Player ReadPlayer()
        {
            try
            {
                if (!(LudicJson.Parse(PlayerPrefs.GetString(PlayerKey, "null")) is Dictionary<string, object> saved)) return null;
                if (!(saved.TryGetValue("id", out object id) && id is string code && CodeForm.IsMatch(code))) return null;
                if (!(saved.TryGetValue("days", out object days) && days is List<object> list)) return null;
                return new Player { Id = code, Days = list.OfType<string>().ToList() };
            }
            catch (FormatException)
            {
                return null;
            }
        }

        /// <summary>The person said that they play. Saves their code and today, and records the visit.</summary>
        private void ConfirmPlayer(Player player, string prompted)
        {
            string today = Today;
            string last = player.Days.Where(d => string.CompareOrdinal(d, today) < 0).OrderBy(d => d, StringComparer.Ordinal).LastOrDefault();
            if (!player.Days.Contains(today)) player.Days.Add(today);
            PlayerPrefs.SetString(PlayerKey, "{\"id\":" + LudicJson.Quote(player.Id) + ",\"days\":" + LudicJson.Write(player.Days) + "}");
            PlayerPrefs.Save();
            _testerName = player.Id;
            _confirmedAt = DateTime.UtcNow.ToString("o");
            TrackEvent("tester_confirmed");
            string since = last == null ? "null" : ((int)Math.Round((DateTime.ParseExact(today, "yyyy-MM-dd", CultureInfo.InvariantCulture) -
                DateTime.ParseExact(last, "yyyy-MM-dd", CultureInfo.InvariantCulture)).TotalDays)).ToString(CultureInfo.InvariantCulture);
            TrackEvent("visit", "\"visit\":" + player.Days.Count + ",\"days_since_last\":" + since + ",\"prompted\":" + (prompted == null ? "null" : LudicJson.Quote(prompted)));
        }
    }
}
