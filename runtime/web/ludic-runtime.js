/**
 * Ludic Web Runtime SDK (v2.0.0)
 * Drop-in zero-dependency module for live tuning, A/B variant switching, blind A/B testing,
 * deterministic input record/replay, behavioral telemetry, and collapsible HUD overlay.
 */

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
  const tester = options.tester || "local-player";
  const source = options.source || "human";
  const bridgeUrl = options.bridgeUrl ? String(options.bridgeUrl).replace(/\/+$/, "") : null;
  const hesitationThresholdMs = options.hesitationThresholdMs ?? 3000;
  const sessionId = `SES-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const startMs = Date.now();
  const startedAt = new Date(startMs).toISOString();

  let rng = createSeededRng(options.seed ?? 42);
  let tuning = normalizeTuning(options.tuning);
  let currentVariant = tuning.active_variant || "default";
  let values = resolveValues(tuning, currentVariant);
  const listeners = new Set();

  let stateProvider = null;
  let canvasEl = null;
  const events = [];
  let inActivePlay = false;
  let firstActionSent = false;
  let lastActionTime = startMs;
  let hesitationLoggedForIdle = false;
  let lastEndTime = null;
  let attemptCount = 0;

  // Input recorder / replay state
  let recording = false;
  let recordedInputs = [];
  let recordingSeed = options.seed ?? 42;
  let replayData = null;
  let replayCursor = 0;
  let replayHandler = null;

  // Blind A/B state
  let blindState = null;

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

  function notifyTuning() {
    for (const fn of listeners) {
      try {
        fn({ variant: currentVariant, values: { ...values }, tuning });
      } catch {
        // Ignore subscriber errors so gameplay loop stays safe
      }
    }
  }

  function pushBridge(endpoint, payload) {
    if (!bridgeUrl || typeof fetch !== "function") return;
    fetch(`${bridgeUrl}${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).catch(() => {});
  }

  function track(type, data = {}) {
    const now = Date.now();
    const evt = {
      type,
      t_ms: now - startMs,
      variant: currentVariant,
      ...data,
    };
    if (type === "attempt_start") {
      attemptCount += 1;
      inActivePlay = true;
      firstActionSent = false;
      hesitationLoggedForIdle = false;
      lastActionTime = now;
      if (lastEndTime !== null) {
        events.push({
          type: "retry_start",
          t_ms: evt.t_ms,
          variant: currentVariant,
          retry_delay_ms: now - lastEndTime,
          attempt: attemptCount,
        });
      }
    } else if (type === "attempt_fail" || type === "attempt_win") {
      inActivePlay = false;
      lastEndTime = now;
    }
    events.push(evt);
    pushBridge("/api/telemetry", {
      session_id: sessionId,
      game,
      tester,
      source,
      event: evt,
    });
    return evt;
  }

  function markInputActivity(contextData = {}) {
    const now = Date.now();
    lastActionTime = now;
    hesitationLoggedForIdle = false;
    if (inActivePlay && !firstActionSent) {
      firstActionSent = true;
      track("first_action", contextData);
    }
  }

  function tickIdleCheck(extra = {}) {
    if (!inActivePlay || hesitationLoggedForIdle) return;
    const idleMs = Date.now() - lastActionTime;
    if (idleMs >= hesitationThresholdMs) {
      hesitationLoggedForIdle = true;
      track("hesitation", { idle_ms: idleMs, ...extra });
    }
  }

  track("session_start", { game, variant: currentVariant });

  async function loadTuningFromUrl(url = "./ludic/ludic.tuning.json") {
    if (typeof fetch !== "function") return tuning;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch tuning from ${url}: ${res.status}`);
    const loaded = await res.json();
    tuning = normalizeTuning(loaded);
    currentVariant = tuning.active_variant || "default";
    values = resolveValues(tuning, currentVariant);
    notifyTuning();
    return tuning;
  }

  function getParam(key, fallback = 0) {
    return key in values ? values[key] : fallback;
  }

  function setParam(key, val) {
    const num = Number(val);
    if (!Number.isFinite(num)) return;
    const def = tuning.params?.[key];
    const clamped = def ? Math.max(def.min, Math.min(def.max, num)) : num;
    values[key] = clamped;
    notifyTuning();
    return clamped;
  }

  function applyVariant(name) {
    if (name !== "default" && !(name in (tuning.variants || {}))) {
      return false;
    }
    currentVariant = name;
    values = resolveValues(tuning, name);
    track("variant_switch", { variant: name });
    notifyTuning();
    return true;
  }

  function startBlindAB(variantA = "A", variantB = "B") {
    const flip = rng() < 0.5;
    blindState = {
      slot1: flip ? variantA : variantB,
      slot2: flip ? variantB : variantA,
      activeSlot: 1,
      revealed: false,
      winner: null,
    };
    applyVariant(blindState.slot1);
    return { activeSlot: 1, revealed: false };
  }

  function selectBlindSlot(slot) {
    if (!blindState) return null;
    const s = slot === 2 ? 2 : 1;
    blindState.activeSlot = s;
    applyVariant(s === 1 ? blindState.slot1 : blindState.slot2);
    return s;
  }

  function submitBlindVote(preferredSlot, notes = "") {
    if (!blindState) return null;
    const s = preferredSlot === 2 ? 2 : 1;
    const chosenVariant = s === 1 ? blindState.slot1 : blindState.slot2;
    blindState.revealed = true;
    blindState.winner = chosenVariant;
    track("blind_ab_vote", {
      preferred_slot: s,
      chosen_variant: chosenVariant,
      slot1_variant: blindState.slot1,
      slot2_variant: blindState.slot2,
      notes,
    });
    return { ...blindState };
  }

  function startRecording(seed = Date.now() & 0xfffffff) {
    recordingSeed = seed;
    rng = createSeededRng(seed);
    recordedInputs = [];
    recording = true;
    track("recording_start", { seed });
    return seed;
  }

  function recordInput(frame, input) {
    markInputActivity({ frame });
    if (recording) {
      recordedInputs.push({ frame, input });
    }
  }

  function stopRecording() {
    recording = false;
    return {
      seed: recordingSeed,
      variant: currentVariant,
      params: { ...values },
      events: [...recordedInputs],
    };
  }

  function startReplay(data, onInput) {
    if (!data) return false;
    replayData = data;
    replayCursor = 0;
    replayHandler = onInput;
    rng = createSeededRng(data.seed ?? 42);
    if (data.params) {
      values = { ...values, ...data.params };
      notifyTuning();
    }
    return true;
  }

  function stepReplay(frame) {
    if (!replayData) return false;
    while (replayCursor < replayData.events.length && replayData.events[replayCursor].frame <= frame) {
      const item = replayData.events[replayCursor];
      if (typeof replayHandler === "function") {
        replayHandler(item.input, item.frame);
      }
      replayCursor += 1;
    }
    if (replayCursor >= replayData.events.length) {
      replayData = null;
      replayHandler = null;
      return false;
    }
    return true;
  }

  function captureSnapshot(label = "snapshot") {
    const state = typeof stateProvider === "function" ? stateProvider() : null;
    let screenshot = null;
    if (canvasEl && typeof canvasEl.toDataURL === "function") {
      try {
        screenshot = canvasEl.toDataURL("image/png");
      } catch {
        screenshot = null;
      }
    }
    const snap = {
      t_ms: Date.now() - startMs,
      label,
      variant: currentVariant,
      state,
      screenshot_data_url: screenshot,
    };
    pushBridge("/api/telemetry", {
      session_id: sessionId,
      game,
      tester,
      source,
      snapshot: snap,
    });
    return snap;
  }

  function exportBundle(exitSurvey = null) {
    if (exitSurvey) {
      track("exit_survey", exitSurvey);
    }
    const endedAt = new Date().toISOString();
    return {
      schema_version: "1.0.0",
      source,
      game,
      started_at: startedAt,
      ended_at: endedAt,
      sessions: [
        {
          session_id: sessionId,
          tester,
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
    if (typeof document === "undefined" || typeof Blob === "undefined") return bundle;
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return bundle;
  }

  function mountOverlay(container = null) {
    if (typeof document === "undefined") return null;
    const host = container || document.body;
    const panel = document.createElement("aside");
    panel.id = "ludic-tuning-overlay";
    panel.style.cssText = [
      "position:fixed",
      "top:12px",
      "right:12px",
      "width:290px",
      "max-height:88vh",
      "overflow:auto",
      "background:rgba(15,18,26,0.92)",
      "color:#eef2ff",
      "font:12px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace",
      "padding:10px 12px",
      "border:1px solid #334155",
      "border-radius:10px",
      "z-index:99999",
      "box-shadow:0 12px 30px rgba(0,0,0,0.45)",
    ].join(";");

    let collapsed = false;
    let lastRecording = null;

    function render() {
      const variantKeys = Object.keys(tuning.variants || {});
      panel.innerHTML = "";

      const header = document.createElement("div");
      header.style.cssText = "display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;";
      header.innerHTML = `<strong>Ludic Lab</strong> <span style="opacity:.7">F9</span>`;
      const toggleBtn = document.createElement("button");
      toggleBtn.textContent = collapsed ? "Expand" : "Hide";
      toggleBtn.style.cssText = "background:#1e293b;color:#e2e8f0;border:1px solid #475569;border-radius:4px;padding:2px 6px;cursor:pointer;";
      toggleBtn.onclick = () => {
        collapsed = !collapsed;
        render();
      };
      header.appendChild(toggleBtn);
      panel.appendChild(header);
      if (collapsed) return;

      // Variant buttons
      const varRow = document.createElement("div");
      varRow.style.cssText = "display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px;";
      for (const v of ["default", ...variantKeys]) {
        const b = document.createElement("button");
        b.textContent = v;
        b.style.cssText = `padding:3px 7px;border-radius:4px;cursor:pointer;border:1px solid #475569;background:${
          currentVariant === v ? "#4f46e5" : "#1e293b"
        };color:#fff;`;
        b.onclick = () => {
          applyVariant(v);
          render();
        };
        varRow.appendChild(b);
      }
      panel.appendChild(varRow);

      // Sliders
      for (const [k, def] of Object.entries(tuning.params || {})) {
        const row = document.createElement("div");
        row.style.marginBottom = "6px";
        const val = getParam(k, def.default);
        const top = document.createElement("div");
        top.style.cssText = "display:flex;justify-content:space-between;";
        top.innerHTML = `<span>${def.label}</span><span>${val}${def.unit ? " " + def.unit : ""}</span>`;
        const input = document.createElement("input");
        input.type = "range";
        input.min = String(def.min);
        input.max = String(def.max);
        input.step = String(def.step);
        input.value = String(val);
        input.style.width = "100%";
        input.oninput = (e) => {
          const next = setParam(k, Number(e.target.value));
          top.lastChild.textContent = `${next}${def.unit ? " " + def.unit : ""}`;
        };
        row.appendChild(top);
        row.appendChild(input);
        panel.appendChild(row);
      }

      // Action row: Blind A/B, Record/Replay, Export
      const actions = document.createElement("div");
      actions.style.cssText = "display:flex;flex-wrap:wrap;gap:5px;margin-top:8px;padding-top:8px;border-top:1px solid #334155;";

      const recBtn = document.createElement("button");
      recBtn.textContent = recording ? "Stop Rec" : "Rec Input";
      recBtn.style.cssText = "background:#1e293b;color:#e2e8f0;border:1px solid #475569;border-radius:4px;padding:3px 7px;cursor:pointer;";
      recBtn.onclick = () => {
        if (recording) {
          lastRecording = stopRecording();
        } else {
          startRecording();
        }
        render();
      };
      actions.appendChild(recBtn);

      if (lastRecording && typeof options.onReplayRequested === "function") {
        const playBtn = document.createElement("button");
        playBtn.textContent = "Replay";
        playBtn.style.cssText = "background:#0f766e;color:#fff;border:0;border-radius:4px;padding:3px 7px;cursor:pointer;";
        playBtn.onclick = () => options.onReplayRequested(lastRecording);
        actions.appendChild(playBtn);
      }

      const blindBtn = document.createElement("button");
      blindBtn.textContent = blindState && !blindState.revealed ? "Vote #1/#2" : "Blind A/B";
      blindBtn.style.cssText = "background:#1e293b;color:#e2e8f0;border:1px solid #475569;border-radius:4px;padding:3px 7px;cursor:pointer;";
      blindBtn.onclick = () => {
        if (!blindState || blindState.revealed) {
          startBlindAB(variantKeys[0] || "A", variantKeys[1] || "B");
        } else {
          const next = blindState.activeSlot === 1 ? 2 : 1;
          selectBlindSlot(next);
        }
        render();
      };
      actions.appendChild(blindBtn);

      if (blindState && !blindState.revealed) {
        for (const s of [1, 2]) {
          const vote = document.createElement("button");
          vote.textContent = `Pick #${s}`;
          vote.style.cssText = "background:#0369a1;color:#fff;border:0;border-radius:4px;padding:3px 7px;cursor:pointer;";
          vote.onclick = () => {
            const res = submitBlindVote(s);
            alert(`Blind winner: Variant ${res.winner} (Slot 1=${res.slot1}, Slot 2=${res.slot2})`);
            render();
          };
          actions.appendChild(vote);
        }
      }

      const expBtn = document.createElement("button");
      expBtn.textContent = "Export Playtest";
      expBtn.style.cssText = "background:#4f46e5;color:#fff;border:0;border-radius:4px;padding:3px 7px;cursor:pointer;";
      expBtn.onclick = () => downloadBundle();
      actions.appendChild(expBtn);

      panel.appendChild(actions);
    }

    if (typeof window !== "undefined") {
      window.addEventListener("keydown", (e) => {
        if (e.key === "F9") {
          collapsed = !collapsed;
          render();
        } else if (e.key === "1") {
          applyVariant("A");
          render();
        } else if (e.key === "2") {
          applyVariant("B");
          render();
        } else if (e.key === "3") {
          applyVariant("C");
          render();
        }
      });
    }

    render();
    host.appendChild(panel);
    return panel;
  }

  const api = {
    sessionId,
    random: () => rng(),
    loadTuningFromUrl,
    getTuning: () => tuning,
    getActiveVariant: () => currentVariant,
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
    recordInput,
    stopRecording,
    startReplay,
    stepReplay,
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
    mountOverlay,
  };

  if (typeof window !== "undefined") {
    window.LudicRuntime = api;
  }

  return api;
}
