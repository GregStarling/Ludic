using System;
using System.Collections;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using UnityEngine;
using UnityEngine.Experimental.Rendering;
using UnityEngine.Networking;
using UnityEngine.Rendering;

namespace Ludic
{
    /// <summary>
    /// Sends play data and pictures of important moments to Ludic Studio. Nothing is dropped: what did not arrive is sent again,
    /// from where Studio says it stopped. Belongs to LudicBridge.cs.
    /// </summary>
    public partial class LudicBridge
    {
        private const int MaxEventsAtOnce = 500;
        private const int MaxWaitingPictures = 5;
        private const int MaxPictureWidth = 1280;
        /// <summary>Larger pictures are made smaller until they fit, never left out.</summary>
        private const int MaxPictureChars = 900000;
        private const int MaxStateChars = 200000;
        private const string JpegStart = "data:image/jpeg;base64,";

        private int _eventsSent, _tuningSent;
        private bool _buildSent;
        private bool _sending;
        private float _retryAt;
        private float _retrySec = 1f;
        private bool _hasWarned;
        private string _connection = "connecting";
        private readonly List<string> _pictures = new List<string>();
        private readonly ConcurrentQueue<string> _picturesDone = new ConcurrentQueue<string>();
        private const string TooManyMoments = "Too many moments at once.";
        private readonly List<string> _picturesForThisFrame = new List<string>();
        private int _picturesInWork, _picturesLost;

        private bool CanSend => syncToStudio && !string.IsNullOrEmpty(bridgeUrl) && !IsRelease && !_notRecorded && !IsWaitingForAnswer;
        /// <summary>Studio is to delete this session, because the tester said not to record their play. Asked until Studio says it did.</summary>
        private bool _forgetDue;

        /// <summary>True once Studio said that it deleted this session.</summary>
        public bool IsForgotten { get; private set; }

        /// <summary>"none" (not sending), "connecting", "connected", "waiting" (Studio is not there, so play data is kept and sent later) or "refused".</summary>
        public string ConnectionState => CanSend || _forgetDue ? _connection : "none";

        /// <summary>Why the last message did not arrive, or null.</summary>
        public string ConnectionReason { get; private set; }

        /// <summary>Events that Studio does not have yet. Without Studio, all of them: they are in the playtest saved at closing.</summary>
        public int EventsWaiting => CanSend ? _eventJsons.Count - _eventsSent : _eventJsons.Count;

        /// <summary>Moments that are being made or wait to be sent, and the pictures left out because too many waited or Studio refused them.</summary>
        public int PicturesWaiting => _pictures.Count + _picturesInWork;
        public int PicturesLost => _picturesLost;

        private string ConnectionText
        {
            get
            {
                if (IsWaitingForAnswer) return "Nothing is sent or saved until you answer.";
                int waiting = EventsWaiting;
                string kept = waiting + (waiting == 1 ? " event" : " events") + " kept here";
                switch (ConnectionState)
                {
                    case "connected": return "Connected to Ludic Studio. Play data is saved there.";
                    case "connecting": return "Looking for Ludic Studio.";
                    case "waiting": return "Not connected to Ludic Studio. " + kept + ", and sent when it runs.";
                    case "refused": return "Ludic Studio refused the play data: " + ConnectionReason + " " + kept + ".";
                    default: return "Not sending to Ludic Studio. The playtest is saved on this computer when the game closes.";
                }
            }
        }

        private bool HasNews => _forgetDue || CanSend && (_eventsSent < _eventJsons.Count || _pictures.Count > 0 || _tuningSent < _tuningJsons.Count);

        private void RequestSend()
        {
            if (_sending || Time.realtimeSinceStartup < _retryAt || !isActiveAndEnabled) return;
            if (_forgetDue) StartCoroutine(AskToForget());
            else if (CanSend) StartCoroutine(SendWaiting());
        }

        private void OnDisable() => _sending = false;

        private string WhoPlays =>
            "\"session_id\":" + LudicJson.Quote(_sessionId) + ",\"game\":" + LudicJson.Quote(_gameName) + "," + TesterJson + ",\"source\":" + LudicJson.Quote(PlaySource);

        private IEnumerator AskToForget()
        {
            _sending = true;
            using (var req = new UnityWebRequest(bridgeUrl, "POST"))
            {
                req.uploadHandler = new UploadHandlerRaw(Encoding.UTF8.GetBytes("{\"session_id\":" + LudicJson.Quote(_sessionId) + ",\"forget\":true}"));
                req.downloadHandler = new DownloadHandlerBuffer();
                req.SetRequestHeader("Content-Type", "application/json");
                req.timeout = 10;
                yield return req.SendWebRequest();
                Dictionary<string, object> reply = ReadReply(req);
                if (req.result == UnityWebRequest.Result.Success && reply != null && reply.TryGetValue("forgotten", out object done) && done is bool yes && yes)
                {
                    _forgetDue = false;
                    IsForgotten = true;
                    SetConnection("connected", null);
                }
                else TryLater("waiting", "Ludic Studio has not deleted this session yet.");
            }
            _sending = false;
        }

        /// <summary>Sends one message at a time, each from where Studio stopped, so Studio receives everything in order.</summary>
        private IEnumerator SendWaiting()
        {
            _sending = true;
            bool more = true;
            while (more && CanSend)
            {
                int from = Math.Min(_eventsSent, _eventJsons.Count);
                int count = Math.Min(MaxEventsAtOnce, _eventJsons.Count - from);
                int tuningFrom = Math.Min(_tuningSent, _tuningJsons.Count);
                int tuningCount = _tuningJsons.Count - tuningFrom;
                string picture = _pictures.Count > 0 ? _pictures[0] : null;
                var body = new StringBuilder("{").Append(WhoPlays).Append(",\"from\":").Append(from)
                    .Append(",\"events\":[").Append(string.Join(",", _eventJsons.GetRange(from, count))).Append("]");
                if (!_buildSent) body.Append(",\"build\":").Append(BuildJson);
                if (tuningCount > 0) body.Append(",\"tuning\":[").Append(string.Join(",", _tuningJsons.GetRange(tuningFrom, tuningCount))).Append("]");
                if (picture != null) body.Append(",\"snapshot\":").Append(picture);
                body.Append("}");

                using (var req = new UnityWebRequest(bridgeUrl, "POST"))
                {
                    req.uploadHandler = new UploadHandlerRaw(Encoding.UTF8.GetBytes(body.ToString()));
                    req.downloadHandler = new DownloadHandlerBuffer();
                    req.SetRequestHeader("Content-Type", "application/json");
                    req.timeout = 10;
                    yield return req.SendWebRequest();
                    Dictionary<string, object> reply = ReadReply(req);
                    if (req.result == UnityWebRequest.Result.Success)
                    {
                        if (reply == null || !(reply.TryGetValue("ok", out object ok) && ok is bool isOk && isOk))
                        {
                            TryLater("waiting", "The server at this address is not Ludic Studio.");
                            break;
                        }
                        _retrySec = 1f;
                        // A moment leaves the queue only when Studio says it saved it. Otherwise it is sent again, a little later.
                        bool saved = reply.TryGetValue("snapshot_saved", out object s) && s is bool isSaved && isSaved;
                        if (picture != null && saved && _pictures.Count > 0 && ReferenceEquals(_pictures[0], picture)) _pictures.RemoveAt(0);
                        int have = reply.TryGetValue("have", out object h) && h is double d ? (int)d : from + count;
                        _eventsSent = Mathf.Clamp(have, 0, _eventJsons.Count);
                        _tuningSent = tuningFrom + tuningCount;
                        _buildSent = true;
                        // Studio was restarted, or never got the beginning.
                        if (reply.ContainsKey("send_details") || have < from)
                        {
                            _buildSent = false;
                            _tuningSent = _eventsSent == 0 ? 0 : Math.Max(0, _tuningJsons.Count - 1);
                        }
                        SetConnection("connected", null);
                        if (picture != null && !saved)
                        {
                            _retryAt = Time.realtimeSinceStartup + _retrySec;
                            _retrySec = Mathf.Min(15f, _retrySec * 2f);
                            more = false;
                            continue;
                        }
                        more = HasNews || !_buildSent;
                        continue;
                    }
                    if (!_hasWarned && (req.error ?? "").IndexOf("nsecure", StringComparison.Ordinal) >= 0)
                    {
                        _hasWarned = true;
                        Debug.LogWarning("Ludic: Unity does not let this game send play data to Studio's http address. In Player Settings, set Allow downloads over HTTP to Always allowed for builds for testers. \"ludic build\" does this by itself.");
                    }
                    long status = req.responseCode;
                    string refusal = (status == 400 || status == 403 || status == 413) && reply != null && reply.TryGetValue("error", out object e) ? e as string : null;
                    if (picture != null && status == 413 && _pictures.Count > 0 && ReferenceEquals(_pictures[0], picture) && picture.Contains(JpegStart))
                    {
                        // Studio refused the picture as too large: the moment still goes, without it.
                        _pictures[0] = DropPicture(picture, "Studio refused the picture because it was too large.");
                        _picturesLost++;
                    }
                    if (refusal != null && !_hasWarned) Debug.LogWarning("Ludic: play data was not saved: " + refusal);
                    _hasWarned |= refusal != null;
                    TryLater(refusal != null ? "refused" : "waiting", refusal ?? "Ludic Studio is not running.");
                    more = false;
                }
            }
            _sending = false;
        }

        private static Dictionary<string, object> ReadReply(UnityWebRequest req)
        {
            try
            {
                string text = req.downloadHandler?.text;
                return string.IsNullOrEmpty(text) ? null : LudicJson.Parse(text) as Dictionary<string, object>;
            }
            catch (FormatException)
            {
                return null;
            }
        }

        private void SetConnection(string state, string reason)
        {
            _connection = state;
            ConnectionReason = reason;
        }

        /// <summary>Waits longer after each failure, up to 15 seconds. Update tries again.</summary>
        private void TryLater(string state, string reason)
        {
            SetConnection(state, reason);
            _retryAt = Time.realtimeSinceStartup + _retrySec;
            _retrySec = Mathf.Min(15f, _retrySec * 2f);
        }

        // --- Pictures of important moments ---

        /// <summary>Keeps the state of this moment now, and the picture of this same frame when it has been drawn.</summary>
        private void TakePicture(string label, int tMs)
        {
            string state = LudicJson.Write(State());
            if (state.Length > MaxStateChars) state = "{\"too_large\":\"state() returns too much to save with a picture.\"}";
            string head = "{\"t_ms\":" + tMs + ",\"label\":" + LudicJson.Quote(label) + ",\"variant\":" + LudicJson.Quote(_activeVariant) + ",\"state\":" + state;
            _picturesInWork++;
            if (SystemInfo.graphicsDeviceType == GraphicsDeviceType.Null)
                _picturesDone.Enqueue(WithoutPicture(head, "The game runs without graphics, so there is no picture."));
            else if (Application.isBatchMode)
                _picturesDone.Enqueue(WithoutPicture(head, "The game runs in batch mode, where Unity shows no screen to take a picture of."));
            else
            {
                _hideGuiFrame = Time.frameCount;
                _picturesForThisFrame.Add(head);
                if (_picturesForThisFrame.Count == 1) StartCoroutine(PictureAtEndOfFrame());
            }
        }

        private static string WithoutPicture(string head, string reason) =>
            head + ",\"screenshot_data_url\":null,\"no_picture\":" + LudicJson.Quote(reason) + "}";

        private const string PictureField = ",\"screenshot_data_url\":\"";

        /// <summary>The same moment without its picture. The picture is the last field, so the state before it stays as it is.</summary>
        private static string DropPicture(string snapshot, string reason)
        {
            int at = snapshot.LastIndexOf(PictureField, StringComparison.Ordinal);
            return at < 0 ? snapshot : WithoutPicture(snapshot.Substring(0, at), reason);
        }

        /// <summary>Copies the screen on the graphics card. Reading it back and making a file of it happen later, so the game does not wait.</summary>
        private IEnumerator PictureAtEndOfFrame()
        {
            yield return new WaitForEndOfFrame();
            var heads = new List<string>(_picturesForThisFrame);
            _picturesForThisFrame.Clear();
            int width = Screen.width, height = Screen.height;
            float scale = Mathf.Min(1f, (float)MaxPictureWidth / Mathf.Max(1, width));
            int w = Mathf.Max(1, Mathf.RoundToInt(width * scale)), h = Mathf.Max(1, Mathf.RoundToInt(height * scale));
            RenderTexture full = RenderTexture.GetTemporary(width, height, 0, RenderTextureFormat.ARGB32);
            RenderTexture small = RenderTexture.GetTemporary(w, h, 0, RenderTextureFormat.ARGB32);
            try
            {
                ScreenCapture.CaptureScreenshotIntoRenderTexture(full);
                // Some graphics cards keep the rows the other way round.
                if (SystemInfo.graphicsUVStartsAtTop) Graphics.Blit(full, small, new Vector2(1f, -1f), new Vector2(0f, 1f));
                else Graphics.Blit(full, small);
            }
            catch (Exception e)
            {
                RenderTexture.ReleaseTemporary(small);
                foreach (string head in heads) _picturesDone.Enqueue(WithoutPicture(head, "Unity did not give the picture: " + e.Message));
                yield break;
            }
            finally
            {
                RenderTexture.ReleaseTemporary(full);
            }
            if (SystemInfo.supportsAsyncGPUReadback)
            {
                AsyncGPUReadback.Request(small, 0, TextureFormat.RGBA32, done =>
                {
                    RenderTexture.ReleaseTemporary(small);
                    if (done.hasError) foreach (string head in heads) _picturesDone.Enqueue(WithoutPicture(head, "Unity could not read the picture back."));
                    else MakeFiles(heads, done.GetData<byte>().ToArray(), w, h);
                });
                yield break;
            }
            // Web builds cannot read back later. The picture is small, so this is short.
            var texture = new Texture2D(w, h, TextureFormat.RGBA32, false);
            RenderTexture before = RenderTexture.active;
            RenderTexture.active = small;
            texture.ReadPixels(new Rect(0, 0, w, h), 0, 0, false);
            RenderTexture.active = before;
            byte[] pixels = texture.GetRawTextureData();
            Destroy(texture);
            RenderTexture.ReleaseTemporary(small);
            MakeFiles(heads, pixels, w, h);
        }

        private void MakeFiles(List<string> heads, byte[] pixels, int w, int h)
        {
            void Work()
            {
                string url = null, problem = null;
                try
                {
                    url = AsDataUrl(pixels, w, h);
                }
                catch (Exception e)
                {
                    problem = "Unity could not make a file of the picture: " + e.Message;
                }
                foreach (string head in heads)
                    _picturesDone.Enqueue(url != null ? head + ",\"screenshot_data_url\":" + LudicJson.Quote(url) + "}" : WithoutPicture(head, problem));
            }
#if UNITY_WEBGL && !UNITY_EDITOR
            Work();
#else
            System.Threading.Tasks.Task.Run(Work);
#endif
        }

        /// <summary>Halves the picture until it fits, in place of losing it.</summary>
        private static string AsDataUrl(byte[] pixels, int w, int h)
        {
            while (true)
            {
                byte[] jpeg = ImageConversion.EncodeArrayToJPG(pixels, GraphicsFormat.R8G8B8A8_UNorm, (uint)w, (uint)h, 0, 80);
                if (JpegStart.Length + (jpeg.Length + 2) / 3 * 4 <= MaxPictureChars || w < 64 || h < 2) return JpegStart + Convert.ToBase64String(jpeg);
                pixels = Half(pixels, w, h);
                w /= 2;
                h /= 2;
            }
        }

        private static byte[] Half(byte[] pixels, int w, int h)
        {
            int hw = w / 2, hh = h / 2;
            var half = new byte[hw * hh * 4];
            for (int y = 0; y < hh; y++)
                for (int x = 0; x < hw; x++)
                    for (int c = 0; c < 4; c++)
                    {
                        int at(int dx, int dy) => pixels[((y * 2 + dy) * w + x * 2 + dx) * 4 + c];
                        half[(y * hw + x) * 4 + c] = (byte)((at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4);
                    }
            return half;
        }

        /// <summary>Moments that are done wait here for Studio. When too many pictures wait, a new moment goes without its picture.</summary>
        private void TakeFinishedPictures()
        {
            while (_picturesDone.TryDequeue(out string snapshot))
            {
                _picturesInWork = Math.Max(0, _picturesInWork - 1);
                if (_notRecorded) continue;
                if (snapshot.Contains(PictureField) && _pictures.Count(p => p.Contains(PictureField)) >= MaxWaitingPictures)
                {
                    snapshot = DropPicture(snapshot, TooManyMoments);
                    _picturesLost++;
                }
                _pictures.Add(snapshot);
            }
        }
    }
}
