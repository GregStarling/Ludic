/**
 * Ludic Zero-Dependency Procedural Web Audio SFX Synthesizer.
 * Provides crisp placeholder feedback for Stage 4-5 prototypes without requiring sound files.
 */

export function createLudicSfx(options = {}) {
  let ctx = null;
  let muted = Boolean(options.muted);
  let volume = typeof options.volume === "number" ? Math.max(0, Math.min(1, options.volume)) : 0.35;

  function ensureContext() {
    if (muted || typeof globalThis === "undefined") return null;
    if (!ctx) {
      const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (ctx && ctx.state === "suspended" && typeof ctx.resume === "function") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone({ type = "sine", freqStart = 440, freqEnd = 440, duration = 0.08, gainScale = 1 } = {}) {
    const audio = ensureContext();
    if (!audio) return false;
    const now = audio.currentTime;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freqStart), now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }
    const peak = Math.max(0.0001, volume * gainScale * 0.4);
    gain.gain.setValueAtTime(peak, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
    return true;
  }

  return {
    playJump: () => tone({ type: "triangle", freqStart: 240, freqEnd: 560, duration: 0.11, gainScale: 0.9 }),
    playHit: () => tone({ type: "sawtooth", freqStart: 180, freqEnd: 65, duration: 0.09, gainScale: 1.0 }),
    playWin: () => {
      tone({ type: "triangle", freqStart: 523.25, freqEnd: 659.25, duration: 0.12, gainScale: 0.85 });
      setTimeout(() => tone({ type: "triangle", freqStart: 783.99, freqEnd: 1046.5, duration: 0.18, gainScale: 0.85 }), 90);
    },
    playFail: () => tone({ type: "sawtooth", freqStart: 280, freqEnd: 95, duration: 0.24, gainScale: 0.95 }),
    playClick: () => tone({ type: "sine", freqStart: 620, freqEnd: 480, duration: 0.04, gainScale: 0.5 }),
    setMuted(flag) {
      muted = Boolean(flag);
    },
    isMuted: () => muted,
    setVolume(v) {
      volume = Math.max(0, Math.min(1, Number(v) || 0));
    },
    getVolume: () => volume,
  };
}
