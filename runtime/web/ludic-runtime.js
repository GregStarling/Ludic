/**
 * Ludic Web Runtime SDK (v2.0.0)
 * Drop-in zero-dependency module for live tuning, blind comparison of variants, recording and replaying input,
 * play data, live control from Ludic Studio, and an overlay for makers and testers.
 */

/**
 * "ludic build" puts the build's stamp here as text, so a release does not depend on a file that could be missing or changed.
 * Without it, this is the game in its project folder.
 */
const BUILD_SLOT = "LUDIC_BUILD_SLOT";
const built = BUILD_SLOT.startsWith("{") ? JSON.parse(BUILD_SLOT) : null;

const STEP_MS = 1000 / 60;
const REPORT_MS = 10_000;
const LONG_FRAME_MS = 100;
const MAX_ERRORS = 20;
/** Where Studio listens unless told otherwise. In two parts, because a finished game must not hold an address on the maker's computer. */
const USUAL_STUDIO = "http://" + "127.0.0.1:4173";
const MAX_EVENTS_AT_ONCE = 500;
const MAX_WAITING_PICTURES = 5;
const MAX_PICTURE_WIDTH = 1280;
/** Studio accepts up to 4 MB. Larger pictures are made smaller. */
const MAX_PICTURE_CHARS = 1_500_000;
const PICTURE_EVENTS = { attempt_win: "win", attempt_fail: "fail", hesitation: "hesitation" };
/** Shown before anything is saved under a player's ID. The handbook explains the details in LUDIC-M09. */
/** The same text as in the handbook (LUDIC-M12, Testers' privacy) and in the other engines. */
export const consentNote = (code) =>
  `This test version records how you play: when you start, act, fail and win, where you pause, what you answer, how smoothly the game runs, and pictures of the game at some of those moments. It does not ask for your name. You are known by a code, ${code}, which stays on this device. The people who asked you to test get this data, to improve the game. To have it deleted, give them your code. You can stop at any time by closing the game.`;
/** A press that changes nothing within this time did nothing. */
const MAX_INPUT_WAIT_MS = 1_000;
/** Upper limits of the histogram in every frame_report, the same in all engines. One more count holds everything above. */
export const FRAME_LIMITS_MS = [4, 6, 8, 9, 10, 12, 14, 16, 17, 18, 20, 22, 25, 28, 30, 33, 34, 36, 40, 45, 50, 60, 75, 100, 150, 200, 300, 500, 1000];

const round = (n, digits = 1) => Number(n.toFixed(digits));

/** The value that this share of the numbers stays within. */
export function percentile(numbers, share) {
  if (!numbers.length) return null;
  const sorted = [...numbers].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)];
}

function histogramOf(numbers) {
  const counts = new Array(FRAME_LIMITS_MS.length + 1).fill(0);
  for (const n of numbers) {
    const at = FRAME_LIMITS_MS.findIndex((limit) => n <= limit);
    counts[at < 0 ? FRAME_LIMITS_MS.length : at] += 1;
  }
  return counts;
}

/** Why a drive file cannot be used, or an empty list. The handbook describes the format in LUDIC-M08. */
export function drivePlanProblems(plan) {
  if (!plan || typeof plan !== "object" || !Array.isArray(plan.steps) || !plan.steps.length) return ['it needs a list named "steps"'];
  const problems = [];
  if (plan.schema_version !== "1.0.0") problems.push('schema_version must be "1.0.0"');
  if (plan.seed !== undefined && !(Number.isInteger(plan.seed) && plan.seed >= 0 && plan.seed <= 0x7fffffff)) problems.push("seed must be a whole number from 0 to 2147483647");
  const isCount = (n) => Number.isInteger(n) && n > 0;
  plan.steps.forEach((step, i) => {
    const name = `step ${i + 1}`;
    if (!step || typeof step !== "object") return problems.push(`${name} must be an object`);
    const { until } = step;
    if (until === undefined ? !isCount(step.frames) : !isCount(step.max_frames)) problems.push(`${name} needs ${until === undefined ? "frames, or until with max_frames" : "max_frames"}, a whole number above 0`);
    if (until !== undefined && step.frames !== undefined) problems.push(`${name} has both frames and until`);
    if (until !== undefined && !(typeof until === "string" && until)) {
      const tests = ["equals", "at_least", "at_most"].filter((k) => until?.[k] !== undefined);
      if (typeof until?.state !== "string" || tests.length !== 1) problems.push(`${name}: until must be the name of an event, or { "state": NAME } with one of equals, at_least and at_most`);
      else if (tests[0] !== "equals" && !Number.isFinite(until[tests[0]])) problems.push(`${name}: ${tests[0]} must be a number`);
    }
    for (const [key, value] of Object.entries(step.inputs ?? {})) if (!Number.isFinite(value)) problems.push(`${name}: the input "${key}" must be a number`);
  });
  return problems;
}

const EVENT_NAMES = { win: ["attempt_win"], fail: ["attempt_fail"], end: ["attempt_win", "attempt_fail"] };
const EVENTS_OF_A_RUN = new Set(EVENT_NAMES.end);

/** Chance that does not come from the game's own seed. */
function trueRandom() {
  if (typeof crypto === "undefined" || !crypto.getRandomValues) return Math.random();
  return crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
}

const laterOn = (fn, ms) => {
  const timer = setTimeout(fn, ms);
  timer.unref?.(); // in Node, waiting must not keep a finished program open
  return timer;
};

/** Adds one step's inputs to a list of { frames, inputs }, the form that drive files have. */
function addInputs(steps, inputs) {
  const last = steps.at(-1);
  const text = JSON.stringify(inputs);
  if (last && JSON.stringify(last.inputs) === text) last.frames += 1;
  else steps.push({ frames: 1, inputs: JSON.parse(text) });
}

const CLOCKS = new Set(["frame", "time_ms", "seed"]);
const isSame = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** The parts of the state that differ, as { name: [first, second] }. */
function differences(a, b) {
  const names = new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})]);
  return Object.fromEntries([...names].filter((k) => !CLOCKS.has(k) && !isSame(a?.[k], b?.[k])).map((k) => [k, [a?.[k] ?? null, b?.[k] ?? null]]));
}

export function createSeededRng(seed = 42) {
  let state = (Number(seed) >>> 0) || 1;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createLudicRuntime(options = {}) {
  const game = options.game || "Ludic Prototype";
  let tester = "unconfirmed-player";
  // Play counts as human only after the tester confirms it in the prompt. Browsers run by a program are bots.
  const isCapture = built?.capture === true;
  let isBot = isCapture || options.source === "bot" || (typeof navigator !== "undefined" && navigator.webdriver === true);
  // The build decides this. Nothing that runs later can change it.
  const isRelease = built?.release === true;
  const isRecording = !isRelease || isCapture;
  let confirmedAt = null;
  let isRefused = false; // the player does not want to be recorded
  const hasPage = typeof document !== "undefined" && typeof location !== "undefined";
  const isMakersComputer = hasPage && /^(localhost|127\.0\.0\.1|\[::1\]|.*\.localhost)$/.test(location.hostname);
  // On the maker's own computer the maker usually plays. Anywhere else a tester is asked before anything leaves the page.
  const asksFirst = hasPage && isRecording && !isBot && (options.askFirst ?? !isMakersComputer);
  const mayKeep = () => !isRefused && (!asksFirst || isBot || confirmedAt !== null);
  const bridges = options.bridgeUrl && !isRelease && !isCapture ? [...new Set([String(options.bridgeUrl).replace(/\/+$/, ""), USUAL_STUDIO])] : [];
  let bridgeUrl = bridges[0] ?? null;
  const hesitationThresholdMs = options.hesitationThresholdMs ?? 3000;
  const sessionId = `SES-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const startMs = Date.now();
  const startedAt = new Date(startMs).toISOString();

  let seed = options.seed ?? 42;
  let rng = createSeededRng(seed);
  let tuning = normalizeTuning(isRelease ? null : options.tuning);
  let currentVariant = isRelease ? built.tuning?.variant ?? "default" : tuning.active_variant || "default";
  let values = isRelease ? { ...built.tuning?.values } : resolveValues(tuning, currentVariant);
  const listeners = new Set();

  let stateProvider = null;
  let canvasEl = null;
  const events = [];
  const tuningUsed = [];
  let eventsAtLastTuning = 0;
  const build = { engine: "web", platform: "web", app_version: options.appVersion || built?.app_version || null, stamp: built };
  let inActivePlay = false;
  let firstActionSent = false;
  let lastActionTime = startMs;
  let hesitationLoggedForIdle = false;
  let lastEndTime = null;
  let attemptCount = 0;

  let recording = null; // what startRecording() has collected
  let rehearsal = null; // events of a replay or a trial, which are not part of the session
  let attemptInputs = []; // rolling RLE input ring for the active attempt (Phase 3 Rewind Last Fail)
  let attemptInputFrames = 0;
  let pendingRecentInputs = null;
  let lastRunInputs = null;
  const MAX_ATTEMPT_INPUT_FRAMES = 420;

  function noteAttemptInput(inputs) {
    if (rehearsal || !isRecording || isRelease || isRefused) return;
    addInputs(attemptInputs, inputs && typeof inputs === "object" ? inputs : {});
    attemptInputFrames += 1;
    while (attemptInputFrames > MAX_ATTEMPT_INPUT_FRAMES && attemptInputs.length > 0) {
      const oldest = attemptInputs[0];
      if (oldest.frames > 1) {
        const drop = Math.min(oldest.frames - 1, attemptInputFrames - MAX_ATTEMPT_INPUT_FRAMES);
        oldest.frames -= drop;
        attemptInputFrames -= drop;
      } else {
        attemptInputs.shift();
        attemptInputFrames -= 1;
      }
    }
  }

  function clearAttemptInputs() {
    attemptInputs = [];
    attemptInputFrames = 0;
  }

  // Blind A/B state
  let blindState = null;

  // Studio's blind tasting flight (LUDIC-M06). Studio names the slot, never the variant: in the address
  // (?ludic_blind=2, also when the game is popped out) and in its messages. The game must then not show the variant.
  let studioSlot = null;
  const asSlot = (n) => (Number.isInteger(Number(n)) && Number(n) > 0 ? Number(n) : null);
  if (hasPage && !isRelease) {
    try {
      const said = new URL(location.href).searchParams.get("ludic_blind");
      // "?" is a page that Studio switched while it was popped out: it is blind, and cannot know its slot.
      if (said !== null) studioSlot = asSlot(said) ?? "?";
    } catch {
      // No address to read.
    }
  }
  const inStudioFrame = hasPage && !isRelease && typeof window !== "undefined" && Boolean(window.parent) && window.parent !== window;
  const restarters = new Set(); // what ludic.onRestart() registered
  // Studio switched the slot, and the game went back to its start line. The next attempt_start is the first of the new
  // version, also when the game starts it later from a start screen, and whatever reason the game gives it.
  let isSwitchPending = false;

  function normalizeTuning(raw) {
    if (raw && raw.params && raw.variants) {
      return JSON.parse(JSON.stringify(raw));
    }
    return {
      schema_version: "1.0.0",
      game,
      active_variant: "default",
      params: {},
      variants: { A: {}, B: {}, C: {} },
    };
  }

  function resolveValues(cfg, variantName) {
    const out = {};
    const overrides = variantName && variantName !== "default" ? cfg.variants?.[variantName] || {} : {};
    for (const [k, def] of Object.entries(cfg.params || {})) {
      out[k] = k in overrides ? overrides[k] : def.default;
    }
    return out;
  }

  function playSource() {
    if (isBot) return "bot";
    return confirmedAt ? "human" : "unverified";
  }

  /** Keeps the values each part of the session was played with, so old results can be told from new ones. */
  function noteTuning() {
    // Dragging a slider makes many steps. Only values that something happened with are kept.
    if (tuningUsed.length && eventsAtLastTuning === events.length) {
      tuningUsed.pop();
      tuningSent = Math.min(tuningSent, tuningUsed.length);
    }
    eventsAtLastTuning = events.length;
    tuningUsed.push({ t_ms: Date.now() - startMs, variant: currentVariant, values: { ...values } });
  }

  function tellListeners() {
    for (const fn of listeners) {
      try {
        fn({ variant: getActiveVariant(), values: { ...values }, tuning });
      } catch {
        // Ignore subscriber errors so gameplay loop stays safe
      }
    }
  }

  function notifyTuning() {
    if (recording) recording.tuning_changed = true;
    noteTuning();
    sendToStudio();
    tellListeners();
    tellNews();
  }

  // --- Sending play data to Studio. Nothing is dropped: what did not arrive is sent again. ---

  let eventsSent = 0;
  let tuningSent = 0;
  let isBuildSent = false;
  const pictures = []; // waiting to be sent
  let picturesInWork = 0;
  let picturesLost = 0; // their state was kept
  let isSending = false;
  let hasSent = false; // Studio may hold something of this session
  let isRetrying = false;
  let retryMs = 1_000;
  let hasWarned = false;
  let connection = { state: bridgeUrl ? "connecting" : "none", reason: null };
  const watchers = new Set();

  function setConnection(state, reason = null) {
    if (connection.state === state && connection.reason === reason) return;
    connection = { state, reason };
    for (const fn of watchers) fn();
  }

  const getConnection = () => ({ ...connection, studio: bridgeUrl, events: events.length, waiting: bridgeUrl ? Math.max(0, events.length - eventsSent) : events.length, pictures_waiting: pictures.length + picturesInWork, pictures_lost: picturesLost });

  function post(endpoint, payload, more = {}, base = bridgeUrl) {
    const headers = { "Content-Type": "application/json" };
    if (options.bridgeToken) headers["X-Ludic-Token"] = options.bridgeToken;
    return fetch(`${base}${endpoint}`, { method: "POST", headers, body: JSON.stringify(payload), ...more });
  }

  const whoPlays = () => ({ session_id: sessionId, game, tester, source: playSource(), tester_confirmed_at: confirmedAt });

  function nextMessage() {
    return {
      ...whoPlays(),
      from: eventsSent,
      events: events.slice(eventsSent, eventsSent + MAX_EVENTS_AT_ONCE),
      ...(isBuildSent ? {} : { build }),
      ...(tuningSent < tuningUsed.length ? { tuning: tuningUsed.slice(tuningSent) } : {}),
      ...(pictures.length ? { snapshot: pictures[0] } : {}),
      ...(pendingRecentInputs ? { recent_inputs: pendingRecentInputs } : {}),
    };
  }

  function warnOnce(text) {
    if (!hasWarned) console.warn(text);
    hasWarned = true;
  }

  function tryLater(state, reason) {
    setConnection(state, reason);
    isRetrying = true;
    laterOn(() => {
      isRetrying = false;
      // The game may run on an ordinary web server while Studio runs at its usual address.
      if (bridges.length > 1) bridgeUrl = bridges[(bridges.indexOf(bridgeUrl) + 1) % bridges.length];
      sendToStudio();
    }, retryMs);
    retryMs = Math.min(15_000, retryMs * 2);
  }

  async function sendToStudio() {
    if (!bridgeUrl || typeof fetch !== "function" || isSending || isRetrying || !mayKeep()) return;
    isSending = true;
    let hasMore = false;
    hasSent = true;
    const message = nextMessage();
    try {
      const res = await post("/api/telemetry", message);
      if (res.ok) {
        const reply = await res.json();
        if (reply.ok !== true) return tryLater("waiting", "The server at this address is not Ludic Studio.");
        retryMs = 1_000;
        if (isRefused) return;
        if (message.snapshot && reply.snapshot_saved !== false) pictures.shift();
        if (message.recent_inputs && reply.recent_inputs_saved !== false && pendingRecentInputs === message.recent_inputs) pendingRecentInputs = null;
        eventsSent = reply.have ?? message.from + message.events.length;
        if (message.tuning) tuningSent += message.tuning.length;
        isBuildSent = true;
        // Studio was restarted, or never got the beginning.
        if (reply.send_details || (reply.have ?? Infinity) < message.from) {
          isBuildSent = false;
          tuningSent = eventsSent === 0 ? 0 : Math.max(0, tuningUsed.length - 1);
        }
        setConnection("connected");
        if (reply.link) followStudio();
        hasMore = eventsSent < events.length || pictures.length > 0 || !isBuildSent || tuningSent < tuningUsed.length || Boolean(pendingRecentInputs);
        return;
      }
      const refusal = [400, 403, 413].includes(res.status) ? await res.json().then((body) => body.error, () => null) : null;
      if (message.snapshot && res.status === 413) {
        pictures.shift();
        picturesLost += 1;
      }
      if (refusal) warnOnce(`Play data was not saved: ${refusal}`);
      tryLater(refusal ? "refused" : "waiting", refusal ?? "Ludic Studio is not running.");
    } catch {
      const fromDisk = typeof location !== "undefined" && location.protocol === "file:";
      const here = fromDisk
        ? " Browsers do not let a game opened from disk do this. Open it in Studio, or from a local web server."
        : typeof location === "undefined" ? "" : ` If Studio is running, restart it with --game-origin ${location.origin}`;
      if (bridges.indexOf(bridgeUrl) === bridges.length - 1) warnOnce(`Ludic could not send play data to Studio. It is kept in this page and sent when Studio runs.${here}`);
      tryLater("waiting", "Ludic Studio is not running, or does not know this game.");
    } finally {
      isSending = false;
      if (hasMore) sendToStudio();
    }
  }

  /** The last words of a page that is being closed. Studio leaves out what it has already. */
  function sendLast() {
    if (!bridgeUrl || connection.state !== "connected" || typeof fetch !== "function" || !mayKeep()) return;
    const message = nextMessage();
    delete message.snapshot;
    post("/api/telemetry", message, { keepalive: true }).catch(() => {});
  }

  // --- Taking orders from Studio: new values, pause, step, restart, pictures ---

  let isFollowing = false;
  let followsFile = false; // the game read the project's tuning file, so changes to it count
  let fileVersion = null;
  let answers = [];

  async function followStudio() {
    if (isFollowing) return;
    isFollowing = true;
    while (connection.state === "connected") {
      const sent = answers;
      answers = [];
      try {
        const res = await post("/api/link", { ...whoPlays(), tuning_version: followsFile ? fileVersion : "own", status: describeNow(), answers: sent });
        if (!res.ok) throw new Error("refused");
        const { orders = [], tuning: file } = await res.json();
        if (file) {
          fileVersion = file.version;
          useFile(file.config);
        }
        for (const order of orders) answers.push({ id: order.id, ...obey(order) });
      } catch {
        answers = sent;
        isFollowing = false;
        // Sending finds out when Studio is back, and then starts this again.
        if (connection.state === "connected") tryLater("waiting", "The connection to Ludic Studio was lost.");
        return;
      }
    }
    isFollowing = false;
  }

  let newsTimer = null;
  /** Lets Studio show the present values and whether the game is paused, without waiting for the open question to end. */
  function tellNews() {
    if (!isFollowing || newsTimer) return;
    newsTimer = laterOn(() => {
      newsTimer = null;
      if (isFollowing) post("/api/link", { session_id: sessionId, news: true }).catch(() => {});
    }, 100);
  }

  const describeNow = () => ({
    variant: getActiveVariant(),
    values: hidesVariant() ? null : { ...values },
    paused: isPaused,
    can_drive: Boolean(hooks),
    frame,
  });

  function obey({ do: what, values: wanted = {}, variant, frames, inputs, seed: newSeed, label }) {
    try {
      if (["set", "variant"].includes(what) && blindState && !blindState.revealed) throw new Error("A blind test is running, so the values stay as they are until the vote.");
      if (what === "set") return { ok: true, result: Object.fromEntries(Object.entries(wanted).map(([k, v]) => [k, setParam(k, v, "studio")])) };
      if (what === "variant") {
        if (!applyVariant(variant, "studio")) throw new Error(`There is no variant ${variant}.`);
        return { ok: true, result: { variant } };
      }
      if (what === "snapshot") {
        savePicture(label || "snapshot");
        return { ok: true, result: { state: state() } };
      }
      if (!hooks) throw new Error("This game was not started with runGame(), so Ludic can only change its values.");
      if (what === "pause") hold(true);
      else if (what === "resume") hold(false);
      else if (what === "step") return { ok: true, result: { state: step(frames, inputs) } };
      else if (what === "reset") return { ok: true, result: { state: reset(newSeed) } };
      else throw new Error(`This version of the game does not know "${what}".`);
      return { ok: true, result: { paused: isPaused } };
    } catch (err) {
      return { ok: false, error: String(err?.message ?? err).slice(0, 300) };
    }
  }

  /** A pause from Studio. Nobody plays meanwhile, so it says nothing about who plays. */
  function hold(paused) {
    if (isPaused === paused) return;
    isPaused = paused;
    accumulator = 0;
    lastActionTime = Date.now();
    leaveOutNext = "paused";
    track(paused ? "paused" : "resumed");
    tellNews();
  }

  // --- Events ---

  /** Studio refuses events in which one of these is an object, and then everything after them would wait. */
  function asPlain(data) {
    const wrong = ["cause", "zone", "state", "chosen_variant"].filter((k) => data[k] !== null && typeof data[k] === "object");
    if (!wrong.length) return data;
    console.warn(`Ludic: ${wrong.join(", ")} of an event must be a text or a number. It was turned into a text.`);
    return { ...data, ...Object.fromEntries(wrong.map((k) => [k, JSON.stringify(data[k]).slice(0, 300)])) };
  }

  function track(type, data = {}) {
    const now = Date.now();
    const evt = {
      type,
      t_ms: now - startMs,
      variant: currentVariant,
      ...asPlain(data),
    };
    if (awaited?.includes(type) && !awaitedState) {
      awaitedState = state();
      awaitedEvent = type.replace(/^attempt_(win|fail)$/, "$1");
    }
    if (rehearsal) {
      rehearsal.push({ ...evt, frame });
      return evt;
    }
    if (type === "attempt_start" && recording && !isStepping && !isStartedByProgram) beginAgain();
    if (EVENTS_OF_A_RUN.has(type)) recording?.outcomes.push({ type, frame });
    if (!isRecording || isRefused) return evt;
    const added = [evt];
    if (type === "attempt_start") {
      clearAttemptInputs();
      noteChanges();
      isLoaded = true;
      attemptCount += 1;
      inActivePlay = true;
      firstActionSent = false;
      hesitationLoggedForIdle = false;
      lastActionTime = now;
      if (isSwitchPending) evt.reason = "switch";
      isSwitchPending = false;
      evt.reason ??= isStartedByProgram ? "program" : attemptCount === 1 ? "first" : "unknown";
      evt.values = { ...values };
      // Studio switched to another version: a new start, and no retry of the last one.
      if (evt.reason === "switch") lastEndTime = null;
      if (lastEndTime !== null) {
        added.unshift({
          type: "retry_start",
          t_ms: evt.t_ms,
          variant: currentVariant,
          retry_delay_ms: now - lastEndTime,
          attempt: attemptCount,
        });
        lastEndTime = null; // a later start is no retry of this one
      }
    } else if (type === "attempt_fail" || type === "attempt_win") {
      inActivePlay = false;
      lastEndTime = now;
      if (attemptInputs.length) {
        const slicedSteps = attemptInputs.slice(-80).map((s) => ({ frames: s.frames, inputs: { ...s.inputs } }));
        lastRunInputs = {
          kind: type,
          variant: currentVariant,
          frames: slicedSteps.reduce((sum, s) => sum + s.frames, 0),
          steps: slicedSteps,
        };
        pendingRecentInputs = lastRunInputs;
      }
    }
    events.push(...added);
    if (PICTURE_EVENTS[type] && connection.state === "connected") savePicture(PICTURE_EVENTS[type], evt);
    sendToStudio();
    return evt;
  }

  /** Values that somebody changed, kept back for a moment, because a slider passes many on its way. */
  let changes = {};
  let changesTimer = null;
  function noteChange(key, from, by) {
    if (!isRecording || rehearsal) return;
    (changes[by] ??= {})[key] ??= from;
    clearTimeout(changesTimer);
    changesTimer = laterOn(noteChanges, 400);
  }

  function noteChanges() {
    const noted = changes;
    changes = {};
    clearTimeout(changesTimer);
    for (const [by, keys] of Object.entries(noted)) {
      const changed = Object.fromEntries(Object.entries(keys).filter(([k, from]) => values[k] !== from).map(([k, from]) => [k, { from, to: values[k] }]));
      if (Object.keys(changed).length) track("tuning_change", { changed, by });
    }
  }

  /** The player did something. A key that is still held down, and the keys of Ludic's own panel, start nothing new. */
  function markInputActivity(contextData = {}) {
    if (rehearsal) return;
    const now = Date.now();
    lastActionTime = now;
    hesitationLoggedForIdle = false;
    const press = typeof window === "undefined" ? null : window.event;
    if (press?.type === "keydown" && (press.repeat || panelKeys.has(press.key))) return;
    if (inActivePlay && !firstActionSent) {
      firstActionSent = true;
      track("first_action", contextData);
    }
  }

  function tickIdleCheck(extra = {}) {
    if (!inActivePlay || hesitationLoggedForIdle || asking || rehearsal) return;
    const idleMs = Date.now() - lastActionTime;
    if (idleMs >= hesitationThresholdMs) {
      hesitationLoggedForIdle = true;
      track("hesitation", { idle_ms: idleMs, ...extra });
    }
  }

  // --- The loop, and driving it (LUDIC-M08) ---

  let hooks = null;
  let isPaused = false;
  let frame = 0;
  let accumulator = 0;
  let lastTick = 0;
  let run = null; // the drive file that is being played at normal speed
  let awaited = null; // the events that end a driven step
  let awaitedState = null;
  let awaitedEvent = null;
  let isStartedByProgram = false;
  let isStepping = false;
  const panelKeys = new Set(); // filled when the panel is shown

  function state() {
    const own = hooks?.state ?? stateProvider;
    return { ...(typeof own === "function" ? own() : {}), frame, time_ms: round(frame * STEP_MS, 3), seed };
  }

  function playStep(inputs) {
    frame += 1;
    if (recording) addInputs(recording.steps, inputs);
    noteAttemptInput(inputs);
    isStepping = true;
    try {
      hooks.step(inputs);
    } finally {
      isStepping = false;
    }
  }

  /** The level was started again from outside its own steps. A recording can only begin at such a start, so it begins again. */
  function beginAgain() {
    rng = createSeededRng(seed);
    frame = 0;
    recording = { ...newRecording(), restarted: true };
  }

  function startLevel(newSeed, isProgram = true) {
    seed = newSeed;
    rng = createSeededRng(seed);
    frame = 0;
    accumulator = 0;
    clearAttemptInputs();
    if (recording?.steps.length) recording = { ...newRecording(), restarted: true };
    isStartedByProgram = isProgram;
    try {
      hooks.reset?.(seed);
    } finally {
      isStartedByProgram = false;
    }
  }

  const meets = ({ state: key, equals, at_least, at_most }, now) =>
    equals !== undefined ? now[key] === equals : typeof now[key] === "number" && (at_least !== undefined ? now[key] >= at_least : now[key] <= at_most);

  /** Walks through the steps of a drive file. Call inputs() before each step of the game and stepped() after it. */
  function followPlan({ steps }) {
    const done = [];
    let frames = 0;
    let failed = false;
    const finish = (endedBy, reached, at, more = {}) => {
      const { until } = steps[done.length];
      done.push({ step: done.length + 1, frames, ended_by: endedBy, ...(until === undefined ? {} : { reached }), ...more, state: at });
      frames = 0;
      failed ||= !reached;
      begin();
    };
    const begin = () => {
      awaitedState = null;
      const next = failed ? null : steps[done.length];
      awaited = typeof next?.until === "string" ? EVENT_NAMES[next.until] ?? [next.until] : null;
      if (typeof next?.until === "object" && meets(next.until, state())) finish("state", true, state());
    };
    begin();
    return {
      done,
      isOver: () => failed || done.length === steps.length,
      isComplete: () => !failed && done.length === steps.length,
      inputs: () => steps[done.length].inputs ?? {},
      /** The game threw an error in this step. */
      fail: (error) => finish("error", false, state(), { error }),
      stepped() {
        frames += 1;
        const { until, frames: wanted, max_frames: limit } = steps[done.length];
        if (until === undefined) { if (frames >= wanted) finish("frames", true, state()); }
        else if (awaitedState) finish(awaitedEvent, true, awaitedState);
        else if (typeof until === "object" && meets(until, state())) finish("state", true, state());
        else if (frames >= limit) finish("max_frames", false, state());
      },
    };
  }

  /** Every call that plays the game goes through here, so a session that a program played is never a person's. */
  function driving(work) {
    if (isRelease) return null;
    if (!hooks) throw new Error("Ludic can only drive a game that was started with runGame().");
    isBot = true;
    const result = work();
    tellNews();
    leaveOutNext = "paused";
    return result;
  }

  function playPlan(plan) {
    const problems = drivePlanProblems(plan);
    if (problems.length) throw new Error(`This is not a usable drive file: ${problems.join("; ")}.`);
    isPaused = true;
    const follow = followPlan(plan);
    try {
      while (!follow.isOver()) {
        playStep(follow.inputs());
        follow.stepped();
      }
      hooks.draw?.();
    } catch (err) {
      const error = { message: String(err?.message ?? err).slice(0, 300), where: placeOf(err?.stack) };
      noteError(error.message, err?.stack);
      if (!follow.isOver()) follow.fail(error);
      else follow.done.at(-1).error = error;
    }
    awaited = null;
    return follow;
  }

  /** What one driven step did. Throws the game's own error, with the step's result in "step". */
  function playOne(wanted) {
    const result = playPlan({ schema_version: "1.0.0", steps: [wanted] }).done[0];
    if (result.error) throw Object.assign(new Error(`${result.error.message} (${result.error.where})`), { step: result });
    return result;
  }

  // --- Recording and replaying (LUDIC-M09) ---

  /** Starts the level again and writes down the inputs of every step from there. The result is also a drive file. */
  function startRecording(newSeed = Math.floor(trueRandom() * 0x7fffffff)) {
    if (isRelease) return null;
    if (!hooks) throw new Error("Ludic can only record a game that was started with runGame().");
    recording = newRecording();
    startLevel(newSeed);
    return seed;
  }

  const newRecording = () => ({ steps: [], outcomes: [], tuning_changed: false, variant: currentVariant, values: { ...values } });

  function stopRecording() {
    if (!recording) return null;
    const { steps, outcomes, tuning_changed, restarted, variant, values: used } = recording;
    recording = null;
    return {
      schema_version: "1.0.0",
      kind: "ludic-recording",
      game,
      source: playSource(),
      seed,
      variant,
      values: used,
      steps,
      outcomes,
      end_state: state(),
      ...(tuning_changed ? { tuning_changed } : {}),
      ...(restarted ? { restarted } : {}),
      build: { ...build },
    };
  }

  /**
   * Lets a program try things out without touching the session: nothing that happens is recorded as play.
   * work gets run(plan, { values, trace }), which plays from the start of the level and says what happened.
   * plan.draw_every draws every so many steps and at the end, so errors in the drawing are found too.
   * Instead of steps, plan.decide(state) may choose the inputs of each step, for up to plan.max_frames steps.
   * The result then holds the steps it chose, which play the same way again.
   * Afterwards the level starts again with the values from before.
   */
  function rehearse(work) {
    if (isRelease) return null;
    if (!hooks) throw new Error("Ludic can only play a game that was started with runGame().");
    const before = { values, seed, isPaused, recording };
    recording = null;
    isPaused = true;
    const run = (plan, { values: wanted = before.values, trace = false } = {}) => {
      rehearsal = [];
      values = { ...wanted };
      tellListeners();
      startLevel(plan.seed ?? before.seed);
      const atStart = rehearsal.length;
      const states = trace ? [state()] : null;
      const decide = typeof plan.decide === "function" ? plan.decide : null;
      const chosen = decide ? [] : null;
      let isDeciding = false;
      const choose = () => {
        isDeciding = true;
        const inputs = { ...(decide(state()) ?? {}) };
        isDeciding = false;
        addInputs(chosen, inputs);
        return inputs;
      };
      let error = null;
      try {
        play: for (const { frames, inputs: given = {} } of decide ? [{ frames: plan.max_frames ?? 0 }] : plan.steps) {
          for (let i = 0; i < frames; i += 1) {
            const inputs = decide ? choose() : given;
            playStep(inputs);
            states?.push(state());
            if (plan.draw_every && frame % plan.draw_every === 0) hooks.draw?.();
            if (plan.stop_at && rehearsal.length > atStart && rehearsal.slice(atStart).some((e) => plan.stop_at.includes(e.type))) break play;
          }
        }
        if (plan.draw_every) hooks.draw?.();
      } catch (err) {
        error = { message: String(err?.message ?? err).slice(0, 300), where: placeOf(err?.stack), frame, ...(isDeciding ? { in_bot: true } : {}) };
      }
      return describe();

      function describe() {
        return { state: state(), frames: frame, events: rehearsal, error, ...(trace ? { states } : {}), ...(chosen ? { steps: chosen } : {}) };
      }
    };
    try {
      return work(run);
    } finally {
      values = before.values;
      rehearsal = [];
      tellListeners();
      rehearsal = null;
      recording = before.recording;
      startLevel(before.seed);
      hooks.draw?.();
      isPaused = before.isPaused;
      leaveOutNext = "paused";
    }
  }

  const outcomesOf = (events) => events.filter((e) => EVENTS_OF_A_RUN.has(e.type)).map(({ type, frame: at }) => ({ type, frame: at }));

  function recordingProblem(made) {
    if (made?.kind !== "ludic-recording" || !made.end_state || !made.values) return "This is not a recording that Ludic made.";
    const problems = drivePlanProblems(made);
    if (problems.length) return `This recording cannot be played: ${problems.join("; ")}.`;
    return made.steps.every((s) => s.until === undefined) ? null : "A recording has steps with a number of frames only.";
  }

  /** Plays a recording again, as fast as possible, and says whether it ends the same way. */
  function replay(made) {
    const problem = recordingProblem(made);
    if (problem) throw new Error(problem);
    return rehearse((run) => {
      const again = run(made, { values: made.values });
      const differs = differences(made.end_state, again.state);
      const outcomes = outcomesOf(again.events);
      return {
        kind: "ludic-replay",
        same: !again.error && !Object.keys(differs).length && isSame(outcomes, made.outcomes),
        frames: again.frames,
        end_state: again.state,
        outcomes,
        differs,
        error: again.error,
        ...(made.tuning_changed ? { note: "The values were changed while this was recorded, so it cannot end the same way for certain." } : {}),
      };
    });
  }

  /** Plays the same inputs with other values, and says from when on and how the two runs differ. */
  function compareReplay(made, variant, other = null) {
    const problem = recordingProblem(made);
    if (problem) throw new Error(problem);
    if (!other && variant !== "default" && !(variant in (tuning.variants ?? {}))) throw new Error(`There is no variant ${variant}.`);
    return rehearse((run) => {
      const [first, second] = [made.values, other ?? resolveValues(tuning, variant)].map((v) => run(made, { values: v, trace: true }));
      const at = first.states.findIndex((s, i) => !second.states[i] || Object.keys(differences(s, second.states[i])).length);
      const sum = (r) => ({ outcomes: outcomesOf(r.events), end_state: r.state, error: r.error });
      return {
        kind: "ludic-replay-comparison",
        recorded_with: made.variant,
        compared_with: other ? "own values" : variant,
        changed_values: differences(made.values, other ?? resolveValues(tuning, variant)),
        same: at < 0,
        first_difference: at < 0 ? null : { frame: at, time_ms: round(at * STEP_MS), state: differences(first.states[at], second.states[at]) },
        recorded: sum(first),
        compared: sum(second),
        same_outcome: isSame(outcomesOf(first.events), outcomesOf(second.events)),
      };
    });
  }

  /** Shows a recording at normal speed. The player watches, so nothing of it counts as play. */
  function watchReplay(made, onDone = () => {}) {
    const problem = recordingProblem(made) ?? (hooks && canTick && !run ? null : "This game cannot show a recording now.");
    if (problem) throw new Error(problem);
    const before = { values, seed };
    rehearsal = [];
    values = { ...made.values };
    tellListeners();
    startLevel(made.seed);
    const follow = followPlan(made);
    const stop = () => {
      if (!run) return;
      run = null;
      values = before.values;
      tellListeners();
      rehearsal = null;
      startLevel(before.seed);
      onDone();
    };
    run = {
      step() {
        if (follow.isOver()) return stop();
        playStep(follow.inputs());
        follow.stepped();
      },
      fail: stop,
    };
    return stop;
  }

  const pause = () => driving(() => { isPaused = true; });
  const resume = () => driving(() => { isPaused = false; accumulator = 0; });
  const step = (frames = 1, inputs = {}) => driving(() => playOne({ frames, inputs }).state);
  const reset = (newSeed = seed) => driving(() => { startLevel(newSeed); hooks.draw?.(); return state(); });
  const runUntil = (until, maxFrames = 3600, inputs = {}) =>
    driving(() => {
      const { ended_by, reached, frames, state: at } = playOne({ until, max_frames: maxFrames, inputs });
      return { reached, ended_by, frames, state: at };
    });

  /** Plays a drive file as fast as possible and returns its result. */
  const drive = (plan) =>
    driving(() => {
      const problems = drivePlanProblems(plan);
      if (problems.length) throw new Error(`This is not a usable drive file: ${problems.join("; ")}.`);
      startLevel(plan.seed ?? seed);
      return describeRun(playPlan(plan), "fast");
    });

  function describeRun(follow, pace) {
    return {
      schema_version: "1.0.0",
      kind: "ludic-drive-result",
      source: "bot",
      game,
      pace,
      seed,
      passed: Boolean(follow?.isComplete()) && !errorList.length,
      steps: follow?.done ?? [],
      final_state: follow?.done.at(-1)?.state ?? null,
      errors: errorList.map((e) => ({ ...e })),
      build: { ...build },
      tuning: { variant: currentVariant, values: { ...values } },
    };
  }

  /**
   * Runs the game: step(inputs) moves it on by 1/60 s, reset(seed) starts the level, draw() shows it,
   * readInputs() turns keys into actions, state() returns what matters to the outcome, and actions lists the values
   * that each action can have, for programs that play. bots names the game's own players, such as
   * { lanes: (state, rng) => inputs }, which "ludic play-bots" lets play besides its own (LUDIC-M09).
   */
  function runGame(game) {
    if (typeof game?.step !== "function") throw new Error("runGame needs a function named step.");
    const notBots = Object.entries(game.bots ?? {}).filter(([name, bot]) => typeof bot !== "function" || !/^[A-Za-z][\w-]*$/.test(name) || ["random", "search", "script"].includes(name));
    if (notBots.length) throw new Error(`runGame's bots must be functions (state, rng) => inputs, each under a name of its own other than random, search or script: ${notBots.map(([name]) => name).join(", ")}.`);
    hooks = game;
    isLoaded = true;
    lastTick = performance.now();
    hooks.reset?.(seed);
    if (isCapture) startCapture();
    else if (!isTicking) requestTick();
    tellStudio({ ludic: "ready", can_restart: canRestart() });
  }

  // --- How well the game runs ---

  const errorList = [];
  let moreErrors = 0; // since the last report
  let period = { ms: [], startMs: null, worst: 0, worstAt: 0, long: 0, leftOut: {}, delays: [] };
  const newPeriod = () => (period = { ms: [], startMs: null, worst: 0, worstAt: 0, long: 0, leftOut: {}, delays: [] });
  let isTicking = false;
  let isLoaded = false;
  let lastFrame = null;
  let leaveOutNext = null;
  let lastLongFrame = -Infinity;
  let press = null;
  let stateBefore = null;
  let measured = null; // every frame of a capture
  const isHidden = () => typeof document !== "undefined" && document.hidden === true;
  const canTick = typeof requestAnimationFrame === "function";

  /** "game.js:12:5", without the address, which can hold the name of a person's folder. */
  function placeOf(stack) {
    const line = String(stack ?? "").split("\n").find((l) => /:\d+:\d+\)?$/.test(l.trim()));
    const found = line?.trim().match(/([^/\\\s(@]+:\d+:\d+)\)?$/);
    return found ? found[1].replace(/\?[^:]*/, "") : "unknown";
  }

  function noteError(message, stack) {
    if (!isRecording) return;
    moreErrors += 1;
    const text = String(message).slice(0, 300);
    const where = placeOf(stack);
    const known = errorList.find((e) => e.message === text && e.where === where);
    if (known) known.count += 1;
    else if (errorList.length < MAX_ERRORS) {
      errorList.push({ message: text, where, count: 1 });
      track("error", { message: text, where, count: 1 });
    }
    run?.fail();
  }

  function noteFrame(now) {
    const ms = lastFrame === null ? null : now - lastFrame;
    lastFrame = now;
    if (ms === null) return;
    const reason = leaveOutNext ?? (isHidden() ? "hidden" : !isLoaded ? "loading" : isPaused || asking ? "paused" : null);
    leaveOutNext = isHidden() ? "hidden" : null;
    if (reason) {
      period.leftOut[reason] = (period.leftOut[reason] ?? 0) + ms;
      press = null;
      return;
    }
    const at = Date.now() - startMs;
    period.startMs ??= at;
    period.ms.push(ms);
    measured?.note(ms);
    if (ms > period.worst) Object.assign(period, { worst: ms, worstAt: at });
    if (ms > LONG_FRAME_MS) {
      period.long += 1;
      if (now - lastLongFrame >= 1_000) {
        lastLongFrame = now;
        track("long_frame", { ms: round(ms) });
      }
    }
    if (at - period.startMs >= REPORT_MS) reportFrames();
  }

  /** Sums up what happened since the last report. */
  function reportFrames() {
    const { ms, worst, worstAt, long, leftOut, delays } = period;
    if (!isRecording || (!ms.length && !moreErrors)) return;
    const errors = moreErrors;
    moreErrors = 0;
    newPeriod();
    track("frame_report", {
      seconds: round(ms.reduce((a, b) => a + b, 0) / 1000, 2),
      frames: ms.length,
      p50_ms: ms.length ? round(percentile(ms, 0.5)) : null,
      p95_ms: ms.length ? round(percentile(ms, 0.95)) : null,
      p99_ms: ms.length ? round(percentile(ms, 0.99)) : null,
      worst_ms: ms.length ? round(worst) : null,
      worst_at_ms: ms.length ? worstAt : null,
      long_frames: long,
      errors,
      histogram: histogramOf(ms),
      left_out_ms: Object.fromEntries(Object.entries(leftOut).map(([k, v]) => [k, Math.round(v)])),
    });
    if (delays.length) track("input_delay", { count: delays.length, p50_ms: round(percentile(delays, 0.5)), p95_ms: round(percentile(delays, 0.95)), histogram: histogramOf(delays) });
  }

  const ownState = () => {
    const own = hooks?.state ?? stateProvider;
    return typeof own === "function" ? JSON.stringify(own()) : null;
  };

  /** A press counts from when the browser got it to the frame after the one that drew its effect. */
  function notePress(e) {
    if (press || asking || e.repeat || stateBefore === null || !stateBefore.still) return;
    press = { at: e.timeStamp || performance.now(), state: stateBefore.text, isSeen: false };
  }

  function noteEffect(now) {
    if (!isRecording || isCapture) return;
    if (press?.isSeen) {
      if (now >= press.at) period.delays.push(now - press.at);
      press = null;
    }
    const text = ownState();
    if (text === null) return;
    if (press && text !== press.state) press.isSeen = true;
    else if (press && now - press.at > MAX_INPUT_WAIT_MS) press = null;
    stateBefore = { text, still: stateBefore?.text === text };
  }

  const requestTick = () => {
    if (!canTick) return;
    isTicking = true;
    requestAnimationFrame(tick);
  };

  function tick(now) {
    // First, because an error in the game must not stop every frame after it.
    requestTick();
    noteFrame(now);
    if (hooks) {
      const passed = Math.min(now - lastTick, 50);
      lastTick = now;
      if (!isPaused && !asking) accumulator += passed;
      while (!isPaused && !asking && accumulator >= STEP_MS) {
        accumulator -= STEP_MS;
        if (run) run.step();
        else playStep(hooks.readInputs?.() ?? {});
      }
      hooks.draw?.();
    }
    noteEffect(now);
  }

  // --- Measuring a build: only in the copy that "ludic build" makes for its test run ---

  function describeDevice() {
    const nav = typeof navigator === "undefined" ? {} : navigator;
    let graphics = null;
    try {
      const gl = document.createElement("canvas").getContext("webgl");
      const info = gl?.getExtension("WEBGL_debug_renderer_info");
      graphics = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : null;
    } catch {
      // Not every browser tells.
    }
    return { browser: nav.userAgent ?? null, graphics, width: window.innerWidth, height: window.innerHeight, pixel_ratio: window.devicePixelRatio };
  }

  async function startCapture() {
    const loadMs = performance.now();
    isPaused = true;
    if (!isTicking) requestTick();
    const plan = await fetch("./ludic.drive.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const worst = [];
    const all = [];
    let runMs = 0;
    measured = {
      note(ms) {
        all.push(ms);
        runMs += ms;
        if (worst.length < 5 || ms > worst.at(-1).ms) {
          worst.push({ ms: round(ms), at_ms: Math.round(runMs), step: plan && follow ? Math.min(follow.done.length + 1, plan.steps.length) : null, frame });
          worst.sort((a, b) => b.ms - a.ms).splice(5);
        }
      },
    };
    let follow = null;
    let isSent = false;
    const send = () => {
      if (isSent) return;
      isSent = true;
      isPaused = true;
      const memory = performance.memory?.usedJSHeapSize;
      const result = {
        ...describeRun(follow, "normal"),
        played: Boolean(plan),
        device: describeDevice(),
        performance: {
          seconds: round(runMs / 1000, 2),
          frames: all.length,
          p50_ms: all.length ? round(percentile(all, 0.5), 2) : null,
          p95_ms: all.length ? round(percentile(all, 0.95), 2) : null,
          p99_ms: all.length ? round(percentile(all, 0.99), 2) : null,
          worst,
          histogram: histogramOf(all),
          load_ms: Math.round(loadMs),
          memory_mb: memory ? round(memory / 1024 / 1024) : null,
        },
        notes: ["memory_mb is the memory of the game's JavaScript. Pictures and sounds that the browser holds are not in it."],
      };
      if (!plan) result.passed = !errorList.length && all.length > 0;
      fetch("./ludic.capture", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(result) }).catch(() => {});
    };
    run = { step() {}, fail: () => setTimeout(send) };
    if (errorList.length) return send();
    if (plan) {
      const problems = drivePlanProblems(plan);
      if (!hooks) problems.push("the game never called runGame(), so Ludic cannot play it");
      if (problems.length) return noteError(`The drive file cannot be played: ${problems.join("; ")}.`);
      startLevel(plan.seed ?? seed);
      follow = followPlan(plan);
      run.step = () => {
        if (follow.isOver()) return send();
        playStep(follow.inputs());
        follow.stepped();
        if (follow.isOver()) send();
      };
    } else {
      if (hooks) run.step = () => playStep({});
      setTimeout(send, 2_000);
    }
    leaveOutNext = "loading";
    lastTick = performance.now();
    isPaused = false;
  }

  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    if (isRecording) {
      window.addEventListener("error", (e) => {
        if (e.error || e.message) noteError(e.message || e.error?.message, e.error?.stack ?? `${e.filename}:${e.lineno}:${e.colno}`);
      });
      window.addEventListener("unhandledrejection", (e) => noteError(e.reason?.message ?? String(e.reason), e.reason?.stack));
      for (const type of ["keydown", "pointerdown"]) window.addEventListener(type, notePress, true);
      window.addEventListener("pagehide", () => {
        noteChanges();
        reportFrames();
        sendLast();
      });
      // A hidden page gets no frames at all, so the first one afterwards would count the whole time away.
      if (typeof document !== "undefined") document.addEventListener?.("visibilitychange", () => (leaveOutNext = "hidden"));
      requestTick();
    }
    // A game that keeps its own loop never calls runGame(). Its test run only watches it.
    if (isCapture) setTimeout(() => hooks || startCapture(), 5_000);
  }

  if (Object.keys(values).length) noteTuning();
  track("session_start", { game, variant: currentVariant });

  async function loadTuningFromUrl(url = "./ludic/ludic.tuning.json") {
    if (isRelease) {
      // Games that take their values from onTuningChange need to hear them once.
      notifyTuning();
      return tuning;
    }
    if (typeof fetch !== "function") return tuning;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch tuning from ${url}: ${res.status}`);
    const loaded = await res.json();
    followsFile = true;
    // "ludic build-stamp" writes it beside the tuning file. Pass buildUrl: null for a game without one.
    const buildUrl = built ? null : options.buildUrl === undefined ? String(url).replace(/[^/?#]*([?#].*)?$/, "ludic.build.json") : options.buildUrl;
    if (buildUrl) {
      build.stamp = await fetch(buildUrl, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      isBuildSent = false;
    }
    tuning = normalizeTuning(loaded);
    currentVariant = tuning.active_variant || "default";
    values = resolveValues(tuning, currentVariant);
    notifyTuning();
    return tuning;
  }

  function getParam(key, fallback = 0) {
    return key in values ? values[key] : fallback;
  }

  /** by says where the change comes from: the "overlay", "studio", the "file", or the "game" itself. */
  function setParam(key, val, by = "game") {
    if (isRelease) return values[key];
    const num = Number(val);
    if (!Number.isFinite(num)) return;
    const def = tuning.params?.[key];
    const clamped = def ? Math.max(def.min, Math.min(def.max, num)) : num;
    if (values[key] === clamped) return clamped;
    noteChange(key, values[key] ?? null, by);
    values[key] = clamped;
    notifyTuning();
    return clamped;
  }

  function applyVariant(name, by = "game") {
    if (isRelease) return name === currentVariant;
    if (name !== "default" && !(name in (tuning.variants || {}))) {
      return false;
    }
    noteChanges();
    currentVariant = name;
    values = resolveValues(tuning, name);
    track("variant_switch", { variant: name, by });
    notifyTuning();
    for (const fn of watchers) fn();
    return true;
  }

  let fileAfterVote = null;

  /** Takes over a tuning file that was changed while the game runs. Values that somebody tries out in the game stay, unless the file changed them too. */
  function useFile(config) {
    const next = normalizeTuning(config);
    const [was, now] = [resolveValues(tuning, currentVariant), resolveValues(next, currentVariant)];
    const isOtherVariant = (next.active_variant || "default") !== (tuning.active_variant || "default");
    const isBlind = blindState && !blindState.revealed;
    const isGone = currentVariant !== "default" && !(currentVariant in (next.variants ?? {}));
    if (isBlind) {
      fileAfterVote = config; // now, the vote would compare something else than it began with
      return;
    }
    tuning = next;
    // Studio's restart may have brought the new variant already.
    if ((isOtherVariant && currentVariant !== (next.active_variant || "default")) || isGone) {
      if (studioSlot !== null && !inStudioFrame) return switchOutsideStudio(next.active_variant || "default");
      applyVariant(next.active_variant || "default", "file");
      return;
    }
    const changed = Object.keys(now).filter((k) => now[k] !== was[k] && values[k] !== now[k]);
    for (const k of changed) {
      noteChange(k, values[k] ?? null, "file");
      values[k] = now[k];
    }
    if (changed.length) notifyTuning();
    for (const fn of watchers) fn();
  }

  // --- The blind test ---

  const isBlind = () => Boolean(blindState && !blindState.revealed);
  /** Nothing on screen may name the variant: during the overlay's blind test, or in a blind flight of Studio. */
  const hidesVariant = () => isBlind() || studioSlot !== null;
  /** During a blind test, and in a blind flight of Studio, this only says which slot is being played, such as "#2". */
  function getActiveVariant() {
    if (isBlind()) return `#${blindState.activeSlot}`;
    return studioSlot !== null ? `#${studioSlot}` : currentVariant;
  }

  function startBlindAB(variantA = "A", variantB = "B") {
    if (isRelease) return null;
    for (const v of [variantA, variantB]) if (v !== "default" && !(v in (tuning.variants ?? {}))) throw new Error(`There is no variant ${v}.`);
    if (variantA === variantB) throw new Error("A blind test needs two different variants.");
    // Not from the game's own seed, which would give every player the same order.
    const isSwapped = trueRandom() < 0.5;
    blindState = {
      slot1: isSwapped ? variantB : variantA,
      slot2: isSwapped ? variantA : variantB,
      activeSlot: 1,
      played: new Set([1]),
      revealed: false,
      winner: null,
    };
    applyVariant(blindState.slot1);
    return { activeSlot: 1, revealed: false };
  }

  function selectBlindSlot(slot) {
    if (!isBlind()) return null;
    const s = slot === 2 ? 2 : 1;
    blindState.activeSlot = s;
    blindState.played.add(s);
    applyVariant(s === 1 ? blindState.slot1 : blindState.slot2);
    return s;
  }

  function submitBlindVote(preferredSlot, notes = "") {
    if (!isBlind()) return null;
    if (blindState.played.size < 2) throw new Error("Play both before you choose.");
    const s = preferredSlot === 2 ? 2 : 1;
    const chosenVariant = s === 1 ? blindState.slot1 : blindState.slot2;
    blindState.revealed = true;
    blindState.winner = chosenVariant;
    track("blind_ab_vote", {
      preferred_slot: s,
      chosen_variant: chosenVariant,
      slot1_variant: blindState.slot1,
      slot2_variant: blindState.slot2,
      order_source: "crypto",
      notes,
    });
    if (fileAfterVote) useFile(fileAfterVote);
    fileAfterVote = null;
    for (const fn of watchers) fn();
    const { slot1, slot2, winner } = blindState;
    return { activeSlot: s, slot1, slot2, revealed: true, winner };
  }

  // --- In Studio's frame: a slot switch starts at the start line, and Studio learns whether the game hears the keys ---

  /** Tells Studio around the game. Nothing secret goes out: no values, no variant. */
  function tellStudio(message) {
    if (!inStudioFrame) return;
    try {
      window.parent.postMessage(message, "*");
    } catch {
      // Studio is gone.
    }
  }

  /** The game can go back to its start line without loading again: through runGame()'s reset, or ludic.onRestart(). */
  function canRestart() {
    return Boolean(hooks?.reset) || restarters.size > 0;
  }

  function setStudioSlot(slot) {
    const next = asSlot(slot);
    if (next === studioSlot) return;
    studioSlot = next;
    for (const fn of watchers) fn();
  }

  /**
   * Studio switched the slot of its flight. The new variant starts at the start line, so the clock and the place of the last
   * one never carry over. A person asked for it, so the session stays theirs. Without a way to restart, Studio loads the game again.
   */
  function restartForStudio({ variant, slot } = {}) {
    if (isRelease) return { ok: false, reason: "A release build takes no orders." };
    if (slot !== undefined) setStudioSlot(slot);
    // Changes wait for the vote of that test, so Studio must not load the game again either, also when the game has no restart.
    if (isBlind()) return { ok: false, keep: true, reason: "A blind test of the overlay is running." };
    if (!canRestart()) return { ok: false, reason: "The game has no restart: it calls neither runGame() with reset nor ludic.onRestart()." };
    if (typeof variant === "string" && variant !== currentVariant && !applyVariant(variant, "studio")) return { ok: false, reason: `There is no variant ${variant}.` };
    // The last attempt ended with the switch: what starts next is no retry of it.
    lastEndTime = null;
    isSwitchPending = true;
    try {
      if (hooks?.reset) startLevel(seed, false);
      for (const fn of restarters) fn({ variant: getActiveVariant() });
    } catch (err) {
      isSwitchPending = false;
      return { ok: false, reason: String(err?.message ?? err).slice(0, 300) };
    }
    for (const fn of watchers) fn();
    return { ok: true, frame };
  }

  /**
   * A game popped out of Studio during a blind flight hears of a slot switch only through the tuning file. The new variant
   * starts at the start line there too. Which slot it is cannot be known, so the page says "#?".
   */
  function switchOutsideStudio(variant) {
    studioSlot = "?";
    if (canRestart() && restartForStudio({ variant }).ok) return;
    try {
      const url = new URL(location.href);
      url.searchParams.set("ludic_blind", "?");
      location.replace(url.href);
    } catch {
      applyVariant(variant, "file");
    }
  }

  if (inStudioFrame) {
    // Only the page around the game, from this computer or the game's own address, may restart it.
    const isNear = (origin) => {
      try {
        const { hostname } = new URL(origin);
        return hostname === location.hostname || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(hostname);
      } catch {
        return false;
      }
    };
    window.addEventListener("message", (e) => {
      if (e.source !== window.parent || !isNear(e.origin) || !e.data || typeof e.data !== "object") return;
      if (e.data.ludic === "restart") {
        e.source.postMessage({ ludic: "restarted", id: e.data.id ?? null, ...restartForStudio(e.data) }, e.origin);
      } else if (e.data.ludic === "blind") {
        setStudioSlot(e.data.slot);
      }
    });
    // Keys go where the focus is. Studio shows a cue while the game does not have it.
    const sayFocus = () => tellStudio({ ludic: "focus", has: document.hasFocus() });
    window.addEventListener("focus", sayFocus);
    window.addEventListener("blur", sayFocus);
    tellStudio({ ludic: "hello", has: document.hasFocus() });
  }

  // --- Pictures ---

  let isDrawing = false;

  /** A copy of what the game shows at this moment. The game's own canvas may be cleared right after. */
  function copyPicture() {
    if (!canvasEl || typeof document === "undefined") return null;
    if (hooks?.draw && !isDrawing) {
      isDrawing = true;
      try {
        hooks.draw();
      } finally {
        isDrawing = false;
      }
    }
    const scale = Math.min(1, MAX_PICTURE_WIDTH / canvasEl.width);
    const copy = document.createElement("canvas");
    copy.width = Math.max(1, Math.round(canvasEl.width * scale));
    copy.height = Math.max(1, Math.round(canvasEl.height * scale));
    copy.getContext("2d").drawImage(canvasEl, 0, 0, copy.width, copy.height);
    return copy;
  }

  /** Makes the picture smaller until it fits, in place of losing it. */
  async function asText(picture) {
    for (let from = picture; ;) {
      const blob = await new Promise((done) => from.toBlob(done, "image/webp", 0.85));
      if (!blob) return null;
      if (blob.size * 1.4 < MAX_PICTURE_CHARS || from.width < 64) {
        return new Promise((done) => {
          const reader = new FileReader();
          reader.onload = () => done(reader.result);
          reader.onerror = () => done(null);
          reader.readAsDataURL(blob);
        });
      }
      const half = document.createElement("canvas");
      half.width = Math.round(from.width / 2);
      half.height = Math.max(1, Math.round(from.height / 2));
      half.getContext("2d").drawImage(from, 0, 0, half.width, half.height);
      from = half;
    }
  }

  /** Keeps the picture and the state of this moment for Studio. Turning the picture into a file does not hold up the game. */
  async function savePicture(label, evt = null) {
    const snap = { t_ms: evt?.t_ms ?? Date.now() - startMs, label, variant: currentVariant, state: state(), screenshot_data_url: null };
    picturesInWork += 1;
    if (JSON.stringify(snap.state).length > 200_000) snap.state = { too_large: "state() returns too much to save with a picture." };
    try {
      const picture = copyPicture();
      if (picture) snap.screenshot_data_url = await asText(picture);
      else snap.no_picture = "The game did not call registerCanvas().";
    } catch (err) {
      snap.no_picture = `The browser does not give out this picture: ${err?.message ?? err}`;
    }
    picturesInWork -= 1;
    if (isRefused) return snap;
    pictures.push(snap);
    const withPicture = pictures.filter((p) => p.screenshot_data_url);
    if (withPicture.length > MAX_WAITING_PICTURES) {
      Object.assign(withPicture[0], { screenshot_data_url: null, no_picture: "Too many moments at once." });
      picturesLost += 1;
    }
    sendToStudio();
    return snap;
  }

  /** Takes a picture by hand. Resolves to it, and sends it to Studio when the game is connected. */
  function captureSnapshot(label = "snapshot") {
    return isRelease ? null : savePicture(label);
  }

  function exportBundle(exitSurvey = null) {
    if (!isRecording || !mayKeep()) return null;
    noteChanges();
    reportFrames();
    if (exitSurvey) {
      track("exit_survey", exitSurvey);
    }
    const endedAt = new Date().toISOString();
    return {
      schema_version: "1.2.0",
      source: playSource(),
      game,
      started_at: startedAt,
      ended_at: endedAt,
      sessions: [
        {
          session_id: sessionId,
          tester,
          tester_confirmed_at: confirmedAt,
          build,
          tuning: [...tuningUsed],
          started_at: startedAt,
          ended_at: endedAt,
          active_variant: currentVariant,
          events: [...events],
        },
      ],
    };
  }

  function downloadBundle(filename = `ludic-playtest-${Date.now()}.json`, exitSurvey = null) {
    const bundle = exportBundle(exitSurvey);
    if (bundle) download(filename, bundle);
    return bundle;
  }

  function download(filename, data) {
    if (typeof document === "undefined" || typeof Blob === "undefined") return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  // --- Who is playing ---

  let asking = false;
  const PLAYER_KEY = `ludic.player:${game}`;

  /** The player's made-up ID and the days on which they played this game. Kept on their own device only. */
  function readPlayer() {
    try {
      const saved = JSON.parse(localStorage.getItem(PLAYER_KEY));
      return /^P-[0-9A-Z]{6}$/.test(saved?.id) && Array.isArray(saved.days) ? saved : null;
    } catch {
      return null;
    }
  }

  function newPlayer() {
    const letters = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // without those that look alike
    return { id: `P-${Array.from({ length: 6 }, () => letters[Math.floor(trueRandom() * letters.length)]).join("")}`, days: [] };
  }

  const dayOf = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

  function confirmPlayer(player, prompted) {
    const today = dayOf(new Date());
    const last = player.days.filter((d) => d < today).at(-1) ?? null;
    if (!player.days.includes(today)) player.days.push(today);
    try {
      localStorage.setItem(PLAYER_KEY, JSON.stringify(player));
    } catch {
      // Without storage, the next visit counts as a new player.
    }
    tester = player.id;
    confirmedAt = new Date().toISOString();
    track("tester_confirmed");
    track("visit", { visit: player.days.length, days_since_last: last ? Math.round((Date.parse(today) - Date.parse(last)) / 86_400_000) : null, prompted });
  }

  /** Stops recording and deletes what this page recorded, here and in Studio. Only opening the page again starts anew. */
  async function refusePlayData() {
    isRefused = true;
    events.length = 0;
    pictures.length = 0;
    recording = null;
    clearAttemptInputs();
    pendingRecentInputs = null;
    lastRunInputs = null;
    // First noted as waiting for Studio, so the panel says so when it is drawn again.
    if (hasSent) askToForget(sessionId);
    for (const fn of watchers) fn();
  }

  const FORGET_KEY = `ludic.forget:${game}`;

  /** The sessions that Studio may still hold, although their player refused. Kept for the next visit, because Studio may not be running now. */
  function sessionsToForget(change = (ids) => ids) {
    try {
      const ids = change(JSON.parse(localStorage.getItem(FORGET_KEY) ?? "[]").filter((id) => typeof id === "string"));
      if (ids.length) localStorage.setItem(FORGET_KEY, JSON.stringify(ids));
      else localStorage.removeItem(FORGET_KEY);
      return ids;
    } catch {
      return [];
    }
  }

  async function askToForget(id) {
    sessionsToForget((ids) => [...new Set([...ids, id])]);
    if (!bridges.length || typeof fetch !== "function") return;
    for (let wait = 1_000; ; wait = Math.min(15_000, wait * 2)) {
      // Nothing else is sent after a refusal, so this tries every address where Studio may run, each time.
      for (const base of [bridgeUrl, ...bridges.filter((b) => b !== bridgeUrl)]) {
        try {
          const res = await post("/api/telemetry", { session_id: id, forget: true }, {}, base);
          if (res.ok && (await res.json()).forgotten === true) {
            bridgeUrl = base;
            sessionsToForget((ids) => ids.filter((other) => other !== id));
            for (const fn of watchers) fn();
            return;
          }
        } catch {
          // Studio is not running at this address now.
        }
      }
      await new Promise((done) => laterOn(done, wait));
    }
  }

  // --- Small helpers for the overlay. Text is never read as HTML, because a shared tuning file must not run as code. ---

  const LOOKS = {
    plain: "background:#1e293b;color:#e2e8f0;border:1px solid #475569;",
    main: "background:#4f46e5;color:#fff;border:1px solid #4f46e5;",
    link: "background:none;color:#cbd5e1;border:0;text-decoration:underline;",
  };
  function make(tag, { style = "", text, ...props } = {}, ...children) {
    const el = document.createElement(tag);
    el.style.cssText = style;
    if (text !== undefined) el.textContent = text;
    for (const [k, v] of Object.entries(props)) k in el ? (el[k] = v) : el.setAttribute(k, v);
    el.append(...children.filter(Boolean));
    return el;
  }
  const button = (text, onclick, look = "plain") => make("button", { type: "button", text, onclick, style: `${LOOKS[look]}border-radius:4px;padding:4px 8px;cursor:pointer;font:inherit;` });
  const FIELD = "width:100%;box-sizing:border-box;background:#0b0f19;color:#eef2ff;border:1px solid #475569;border-radius:4px;padding:5px 7px;font:inherit;";
  const row = (...children) => make("div", { style: "display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;" }, ...children);

  /** A box in front of the game. Keys typed in it do not reach the game, and the time it is open is not play. */
  function openDialog(title, fill) {
    asking = true;
    return new Promise((resolve) => {
      const box = make("div", {
        role: "dialog", "aria-label": title, tabIndex: -1,
        style: "outline:none;position:fixed;left:50%;top:22%;transform:translateX(-50%);width:min(360px,90vw);background:#0f121a;color:#eef2ff;font:14px/1.45 system-ui,sans-serif;padding:16px;border:1px solid #475569;border-radius:10px;z-index:100000;",
      });
      for (const type of ["keydown", "keyup", "keypress"]) box.addEventListener(type, (e) => e.stopPropagation());
      const close = (answer) => {
        box.remove();
        lastActionTime = Date.now();
        asking = false;
        track("tester_prompt_closed");
        resolve(answer);
      };
      document.body.appendChild(box);
      const show = (...children) => {
        box.replaceChildren(make("strong", { text: title, style: "display:block;margin-bottom:8px;" }), ...children);
        // Not a button: the player may press the jump key just now, and that is no answer.
        (box.querySelector("textarea") ?? box).focus();
      };
      fill(show, close);
    });
  }

  /** The browser marks clicks made by a script. Those do not count as an answer by a person. */
  const ifReal = (fn) => (e) => e.isTrusted && fn();

  /** Asks who is playing. Resolves when they answer or choose not to. */
  function askTester() {
    if (isRelease || typeof document === "undefined" || confirmedAt || isRefused || asking) return Promise.resolve(playSource());
    if (isBot) {
      // A program played this session, so it is nobody's play. Whoever sits here can still have it deleted.
      return openDialog("Who is playing?", (show, close) => show(
        make("p", { text: "A program played this session, so it does not count as anybody's play.", style: "margin:0 0 6px;" }),
        row(button("Close", () => close(playSource()), "plain"), button("Do not record my play", () => {
          refusePlayData();
          close(playSource());
        }, "link")),
      )).then(() => playSource());
    }
    const known = readPlayer();
    const note = ({ id }) => make("p", { text: consentNote(id), style: "margin:0 0 6px;" });
    return openDialog("Who is playing?", (show, close) => {
      const confirm = (player, prompted = null) => {
        confirmPlayer(player, prompted);
        close(playSource());
      };
      const skip = () => button("Do not record my play", () => {
        refusePlayData();
        close(playSource());
      }, "link");
      const askNew = () => {
        const player = newPlayer();
        show(note(player), row(button("I am a person, and that is fine", ifReal(() => confirm(player)), "main"), skip()));
      };
      if (!known) return askNew();
      const today = dayOf(new Date());
      const again = ifReal(() => {
        if (known.days.includes(today)) return confirm(known);
        show(
          make("p", { text: "Why did you play again today?", style: "margin:0;" }),
          row(
            button("I wanted to", ifReal(() => confirm(known, "own")), "plain"),
            button("Somebody asked or reminded me", ifReal(() => confirm(known, "reminded")), "plain"),
            button("No answer", ifReal(() => confirm(known)), "link"),
          ),
        );
      });
      show(note(known), make("p", { text: `This game was played here before, by ${known.id}.`, style: "margin:0;" }), row(button("That was me", again, "main"), button("I am someone else", askNew), skip()));
    }).then(() => playSource());
  }

  /** Three questions after playing. What the player remembers comes first and alone, so nothing puts words in their mouth. */
  function askAfterPlay() {
    if (isRelease || typeof document === "undefined" || asking) return Promise.resolve(null);
    return openDialog("After playing", (show, close) => {
      const area = (label) => make("textarea", { rows: 3, "aria-label": label, style: FIELD });
      const first = area("What do you remember most from the game?");
      const ask = (text, field, ...buttons) => show(make("p", { text, style: "margin:0 0 6px;" }), field, row(...buttons));
      ask("What do you remember most from the game?", first, button("Next", () => {
        const stood_out = first.value.trim();
        const second = area("Was anything confusing or annoying?");
        ask("Was anything confusing or annoying?", second, button("Next", () => {
          const end = (wouldReplay) => () => close({ stood_out, confusedBy: second.value.trim(), wouldReplay, notes: "" });
          show(make("p", { text: "Would you play it again if nobody asked you to?", style: "margin:0;" }), row(button("Yes", end(true)), button("No", end(false)), button("I don't know", end(null))));
        }, "main"));
      }, "main"), button("Skip", () => close(null), "link"));
    });
  }

  /** The player is done: asks who played and what they thought, and hands over the play data. */
  async function finishPlaytest({ download = connection.state !== "connected" } = {}) {
    await askTester();
    if (isRefused) return null;
    const answers = await askAfterPlay();
    if (answers) track("exit_survey", answers);
    return download ? downloadBundle() : exportBundle();
  }

  // --- The overlay ---

  function mountOverlay(container = null) {
    if (isRelease || typeof document === "undefined") return null;
    // Studio's Pop out adds ?studio=<its address>. Only a local address is followed, so a link can't send the player elsewhere.
    const studioReturn = (() => {
      try {
        const from = new URL(location.href).searchParams.get("studio");
        if (!from) return null;
        const url = new URL(from);
        return /^https?:$/.test(url.protocol) && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ? url.origin : null;
      } catch {
        return null;
      }
    })();
    const panel = make("aside", {
      id: "ludic-tuning-overlay",
      style: "position:fixed;top:12px;right:12px;width:290px;max-height:88vh;overflow:auto;background:rgba(15,18,26,0.92);color:#eef2ff;font:12px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;padding:10px 12px;border:1px solid #334155;border-radius:10px;z-index:99999;box-shadow:0 12px 30px rgba(0,0,0,0.45);",
    });
    let collapsed = true; // an open panel would hide a part of the game
    let lastRecording = null;
    let stopWatching = null;
    let message = "";
    let pair = null;
    const statusLine = make("div", { role: "status", style: "margin-bottom:8px;color:#94a3b8;" });
    const shortStatus = make("span", { role: "status", style: "color:#94a3b8;" });

    function showStatus() {
      const { state: now, reason, waiting } = getConnection();
      if (isRefused) {
        shortStatus.textContent = " ○ not recorded";
        statusLine.textContent = sessionsToForget().includes(sessionId)
          ? "○ Nothing more is recorded. What Ludic Studio saved before is deleted when it runs while this game is open."
          : "○ Nothing is recorded or sent.";
        return;
      }
      const kept = `${waiting} event${waiting === 1 ? "" : "s"} kept here`;
      shortStatus.textContent = now === "connected" ? " ● connected" : " ○ not connected";
      statusLine.textContent = {
        connected: "● Connected to Ludic Studio. Play data is saved there.",
        connecting: "○ Looking for Ludic Studio …",
        waiting: `○ Not connected to Ludic Studio. ${kept}, and sent when it runs.`,
        refused: `○ Ludic Studio refused the play data: ${reason} ${kept}.`,
        none: "○ Not connected to Ludic Studio. Play data stays in this page until you finish the playtest.",
      }[now];
      if (picturesLost) statusLine.textContent += ` ${picturesLost} picture${picturesLost === 1 ? " was" : "s were"} left out, because too many moments came at once.`;
    }

    /** Runs what a button does, and shows why it did not work. */
    const act = (fn) => async () => {
      message = "";
      try {
        message = (await fn()) || "";
      } catch (err) {
        message = err.message;
      }
      render();
    };

    async function saveValues() {
      const own = resolveValues(tuning, currentVariant);
      const changed = Object.fromEntries(Object.entries(values).filter(([k, v]) => own[k] !== undefined && own[k] !== v));
      const res = await post("/api/tuning-values", { session_id: sessionId, variant: currentVariant, values: changed });
      const reply = await res.json();
      if (!res.ok) throw new Error(reply.error);
      noteChanges();
      for (const [k, v] of Object.entries(changed)) {
        if (currentVariant === "default") tuning.params[k].default = v;
        else tuning.variants[currentVariant][k] = v;
      }
      track("tuning_saved", { values: changed });
      return `Saved in ${currentVariant === "default" ? "the defaults" : `variant ${currentVariant}`}.`;
    }

    function variantButtons() {
      return row(...["default", ...Object.keys(tuning.variants || {})].map((v) => button(v, () => { applyVariant(v, "overlay"); render(); }, v === currentVariant ? "main" : "plain")));
    }

    function sliders() {
      const own = resolveValues(tuning, currentVariant);
      const overrides = currentVariant === "default" ? {} : tuning.variants?.[currentVariant] ?? {};
      const unsaved = () => Object.keys(own).some((k) => own[k] !== values[k]);
      const save = button("Save these values", act(saveValues), "main");
      const showSave = () => {
        save.disabled = !unsaved() || connection.state !== "connected" || !followsFile;
        save.title = connection.state === "connected" ? "" : "Open the game through Ludic Studio to save values.";
        save.style.opacity = save.disabled ? 0.5 : 1;
      };
      const list = Object.entries(tuning.params || {}).map(([k, def]) => {
        const said = () => `${getParam(k, def.default)}${def.unit ? ` ${def.unit}` : ""}`;
        const value = make("span", { text: said() });
        const input = make("input", { type: "range", min: String(def.min), max: String(def.max), step: String(def.step), "aria-label": def.label, style: "width:100%;" });
        input.value = String(getParam(k, def.default));
        input.oninput = () => {
          setParam(k, Number(input.value), "overlay");
          value.textContent = said();
          showSave();
        };
        const name = make("span", { text: def.label, title: k in overrides ? `Variant ${currentVariant} has its own value` : "Comes from the defaults" });
        if (k in overrides) name.append(" •");
        return make("div", { style: "margin-top:6px;" }, make("div", { style: "display:flex;justify-content:space-between;" }, name, value), input);
      });
      showSave();
      return [...list, row(save)];
    }

    function blindTest() {
      const names = ["default", ...Object.keys(tuning.variants || {})];
      if (!isBlind() && studioSlot !== null) {
        return [make("p", { text: `Blind flight in Studio: you are playing ${studioSlot === "?" ? "the slot chosen in Studio" : `#${studioSlot}`}. Which version it is stays hidden until you pick in Studio.`, style: "margin:0;" })];
      }
      if (isBlind()) {
        const slot = blindState.activeSlot;
        const hasBoth = blindState.played.size === 2;
        const choose = (s) => act(() => {
          const { winner } = submitBlindVote(s);
          return `You chose variant ${winner}. One vote does not settle it: ask more people.`;
        });
        return [
          make("p", { text: `Blind test: you are playing #${slot}. Which one it is stays hidden until you choose.`, style: "margin:0;" }),
          row(...[1, 2].map((s) => button(`Play #${s}`, () => { selectBlindSlot(s); restart(); render(); }, s === slot ? "main" : "plain"))),
          hasBoth ? row(...[1, 2].map((s) => button(`#${s} is better`, choose(s)))) : make("p", { text: "Play both before you choose.", style: "margin:6px 0 0;" }),
        ];
      }
      if (names.length < 3) return [];
      pair ??= [names[1], names[2] ?? names[0]];
      const pick = (i) => {
        const select = make("select", { "aria-label": `Variant ${i + 1} of the blind test`, style: FIELD.replace("100%", "auto") }, ...names.map((v) => make("option", { text: v, value: v })));
        select.value = pair[i];
        select.onchange = () => (pair[i] = select.value);
        return select;
      };
      return [row(pick(0), pick(1), button("Blind test", act(() => { startBlindAB(...pair); restart(); })))];
    }

    /** A person asked for this, so the session stays theirs. */
    const restart = () => hooks && startLevel(seed, false);

    function recorder() {
      if (!hooks) return null;
      if (recording) return button("Stop recording", act(() => { lastRecording = stopRecording(); return `Recorded ${lastRecording.steps.reduce((sum, s) => sum + s.frames, 0)} steps${lastRecording.restarted ? ", from the last restart on" : ""}.`; }), "main");
      return button("Record", act(() => { startRecording(); return "Recording from the start of the level."; }));
    }

    function replayer() {
      if (!lastRecording || recording) return null;
      if (stopWatching) return row(button("Stop replay", () => stopWatching()));
      const { outcomes, seed: used } = lastRecording;
      const others = ["default", ...Object.keys(tuning.variants || {})].filter((v) => v !== lastRecording.variant);
      return row(
        button("Replay", act(() => {
          const end = () => { stopWatching = null; render(); };
          stopWatching = watchReplay(lastRecording, end);
        })),
        button("Check", act(() => (replay(lastRecording).same ? "Ends the same way again." : "Ends differently. Something in the game does not come from its seed, inputs and values."))),
        ...others.slice(0, 3).map((v) => button(`Try on ${v}`, act(() => {
          const { same, first_difference: at, compared } = compareReplay(lastRecording, v);
          const ended = compared.outcomes.at(-1)?.type.replace("attempt_", "") ?? "nothing";
          return same ? `${v}: no difference.` : `${v}: differs from step ${at.frame} on (${at.time_ms} ms) and ends with ${ended}.`;
        }))),
        button("Download", () => download(`ludic-recording-${used}-${outcomes.length}.json`, lastRecording), "link"),
      );
    }

    function render() {
      isOld = false;
      showStatus();
      const top = make("div", { style: `display:flex;justify-content:space-between;align-items:center;gap:8px;${collapsed ? "" : "margin-bottom:8px;"}` },
        make("span", {}, make("strong", { text: "Ludic Lab" }), " F9", ...(collapsed ? [shortStatus] : [])),
        make("span", { style: "display:flex;gap:6px;" },
          // Opened with Studio's Pop out: a way back that does not need the browser's own controls.
          studioReturn ? button("← Studio", () => { if (window.opener) window.close(); location.href = `${studioReturn}/`; }) : null,
          button(collapsed ? "Open" : "Hide", () => { collapsed = !collapsed; render(); })));
      // Whoever sits at the game can have the play deleted, also after a program played it.
      const who = isBot && isRefused ? make("div", { text: "Played by a program (bot). Nothing is recorded." })
        : isBot ? row(make("div", { text: "Played by a program (bot)" }), button("Do not record my play", act(async () => { refusePlayData(); }), "link"))
        : confirmedAt ? make("div", { text: `Player: ${tester}` })
        : isRefused ? make("div", { text: "Your play is not recorded. To change this, load the page again." })
        : button("Who is playing?", act(async () => { await askTester(); }), "main");
      if (collapsed) return panel.replaceChildren(top, ...(isBot || confirmedAt || isRefused ? [] : [who]));
      const blind = hidesVariant();
      panel.replaceChildren(...[
        top, statusLine, who,
        ...(blind ? [] : [variantButtons(), ...sliders()]),
        make("hr", { style: "border:0;border-top:1px solid #334155;margin:10px 0;" }),
        ...blindTest(),
        ...(blind ? [] : [row(recorder(), button("Finish playtest", act(async () => { return (await finishPlaytest()) ? "Thank you. The play data is saved." : "Nothing about this play was kept."; }))), replayer()]),
        message ? make("p", { text: message, role: "status", style: "margin:8px 0 0;color:#fde68a;" }) : null,
      ].filter(Boolean));
    }

    for (const key of ["F9", "1", "2", "3"]) panelKeys.add(key);
    window.addEventListener("keydown", (e) => {
      if (e.key === "F9") {
        collapsed = !collapsed;
        render();
      } else if (["1", "2", "3"].includes(e.key) && !asking && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName)) {
        // Inside Studio's frame, Studio owns the blind order: pass the key up instead of switching here,
        // or the game would play one variant while Studio shows another.
        if (typeof window !== "undefined" && window.parent && window.parent !== window) {
          window.parent.postMessage({ ludic: "slot-key", key: e.key }, "*");
        } else if (!hidesVariant()) {
          applyVariant("ABC"[e.key - 1], "overlay");
          render();
        }
      }
    });
    // New buttons under a pressed mouse would swallow the click, so the panel is drawn again after it.
    let isPressed = false;
    let isOld = false;
    panel.addEventListener("pointerdown", () => (isPressed = true));
    for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, () => setTimeout(() => {
      isPressed = false;
      if (isOld) render();
    }), true);
    watchers.add(() => {
      const isSliding = panel.contains(document.activeElement) && document.activeElement.type === "range";
      if (isPressed) isOld = true;
      if (isPressed || isSliding) showStatus();
      else render();
    });

    render();
    (container || document.body).appendChild(panel);
    return panel;
  }

  if (hasPage && bridgeUrl && !isRelease) for (const id of sessionsToForget()) askToForget(id);

  if (asksFirst) {
    const ask = () => askTester();
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ask);
    else ask();
  }

  const api = {
    sessionId,
    isRelease,
    canDrive: () => Boolean(hooks),
    /** The actions that the game knows and the values a program may try, such as { move: [-1, 0, 1], jump: [0, 1] }. */
    getActions: () => ({ ...(hooks?.actions ?? Object.fromEntries(Object.keys(hooks?.readInputs?.() ?? {}).map((k) => [k, [-1, 0, 1]]))) }),
    /** The names of the inputs that step() gets, from the list of actions and from the game's own keys. */
    getInputNames: () => [...new Set([...Object.keys(hooks?.actions ?? {}), ...Object.keys(hooks?.readInputs?.() ?? {})])],
    /** The game's own bots, by name: functions (state, rng) => inputs that runGame() was given. */
    getBots: () => ({ ...(hooks?.bots ?? {}) }),
    getEvents: (from = 0) => events.slice(from).map((e) => ({ ...e })),
    getErrors: () => errorList.map((e) => ({ ...e })),
    runGame,
    pause,
    resume,
    step,
    reset,
    runUntil,
    run_until: runUntil,
    state,
    drive,
    random: () => rng(),
    loadTuningFromUrl,
    getTuning: () => tuning,
    getActiveVariant,
    /** True during the overlay's blind test and in a blind flight of Studio: then show no variant on screen. */
    isBlind: hidesVariant,
    /**
     * For a game with its own loop: fn takes the game back to its start line, as when Studio switches the slot of a flight.
     * A game started with runGame() needs none, because its reset does this.
     */
    onRestart(fn) {
      restarters.add(fn);
      tellStudio({ ludic: "ready", can_restart: true });
      return () => restarters.delete(fn);
    },
    canRestart,
    getParam,
    setParam,
    getValues: () => ({ ...values }),
    applyVariant,
    onTuningChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    startBlindAB,
    selectBlindSlot,
    submitBlindVote,
    startRecording,
    stopRecording,
    getLastRunInputs: () => (lastRunInputs ? JSON.parse(JSON.stringify(lastRunInputs)) : null),
    replay,
    compareReplay,
    watchReplay,
    rehearse,
    getConnection,
    track,
    markInputActivity,
    tickIdleCheck,
    registerStateProvider(fn) {
      stateProvider = fn;
    },
    registerCanvas(el) {
      canvasEl = el;
    },
    captureSnapshot,
    exportBundle,
    downloadBundle,
    askTester,
    finishPlaytest,
    mountOverlay,
  };

  if (typeof window !== "undefined" && isRecording) {
    window.LudicRuntime = api;
    window.ludic = api;
  }

  return api;
}
