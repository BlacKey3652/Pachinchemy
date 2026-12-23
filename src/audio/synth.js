/**
 * Lightweight WebAudio procedural synthesizer (zero external audio files).
 * Automatically unlocks on first user gesture and respects mute toggle.
 */
export function createSynth() {
  let ctx = null;
  let muted = false;
  let lastPinAt = 0;

  function ensureContext() {
    if (muted) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone({ type = 'triangle', freq = 440, endFreq = null, duration = 0.08, gain = 0.08, delay = 0 }) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freq), now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function noiseBurst({ duration = 0.12, gain = 0.06, cutoff = 1200 }) {
    const c = ensureContext();
    if (!c) return;
    const length = Math.max(1, Math.floor(c.sampleRate * duration));
    const buf = c.createBuffer(1, length, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const g = c.createGain();
    g.gain.value = gain;
    src.connect(filter);
    filter.connect(g);
    g.connect(c.destination);
    src.start();
  }

  return {
    unlock() {
      ensureContext();
    },
    setMuted(flag) {
      muted = Boolean(flag);
    },
    isMuted: () => muted,
    tick(pct = 50) {
      tone({ type: 'square', freq: 240 + pct * 3.8, duration: 0.024, gain: 0.03 });
    },
    launch() {
      tone({ type: 'sawtooth', freq: 140, endFreq: 380, duration: 0.11, gain: 0.06 });
      noiseBurst({ duration: 0.06, gain: 0.04, cutoff: 1800 });
    },
    pinHit(impact = 120) {
      const now = performance.now();
      if (now - lastPinAt < 28) return;
      lastPinAt = now;
      const intensity = Math.min(1, Math.max(0.15, impact / 320));
      tone({
        type: 'triangle',
        freq: 620 + intensity * 380,
        endFreq: 420 + intensity * 180,
        duration: 0.045,
        gain: 0.022 + intensity * 0.03
      });
    },
    padHit() {
      tone({ type: 'sine', freq: 280, endFreq: 520, duration: 0.09, gain: 0.07 });
    },
    valveOpen() {
      tone({ type: 'sawtooth', freq: 320, endFreq: 680, duration: 0.14, gain: 0.05 });
      noiseBurst({ duration: 0.14, gain: 0.05, cutoff: 2600 });
    },
    furnaceEnter() {
      tone({ type: 'sine', freq: 360, endFreq: 760, duration: 0.16, gain: 0.07 });
      tone({ type: 'triangle', freq: 540, endFreq: 1080, duration: 0.18, gain: 0.045, delay: 0.04 });
    },
    goldDrop() {
      tone({ type: 'sine', freq: 980, endFreq: 1320, duration: 0.09, gain: 0.04 });
    },
    slotScore(slotVal = 1, combo = 1, isHighFever = false) {
      const step = Math.min(10, Math.max(0, combo - 1));
      const baseFreq = isHighFever ? 520 : slotVal >= 15 ? 480 : 340;
      tone({
        type: isHighFever ? 'triangle' : 'sine',
        freq: baseFreq * Math.pow(1.06, step),
        endFreq: baseFreq * Math.pow(1.06, step) * 1.15,
        duration: slotVal >= 15 ? 0.16 : 0.09,
        gain: slotVal >= 15 ? 0.075 : 0.045
      });
    },
    burstHit() {
      noiseBurst({ duration: 0.24, gain: 0.11, cutoff: 900 });
      tone({ type: 'sawtooth', freq: 180, endFreq: 65, duration: 0.28, gain: 0.09 });
    },
    bossHit() {
      tone({ type: 'square', freq: 150, endFreq: 70, duration: 0.08, gain: 0.04 });
    },
    armorBreak() {
      noiseBurst({ duration: 0.28, gain: 0.12, cutoff: 2200 });
      tone({ type: 'sawtooth', freq: 520, endFreq: 140, duration: 0.24, gain: 0.09 });
      tone({ type: 'triangle', freq: 880, endFreq: 320, duration: 0.22, gain: 0.07, delay: 0.05 });
    },
    highFeverAwaken() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => {
        tone({ type: 'triangle', freq: f, duration: 0.22, gain: 0.07, delay: i * 0.07 });
      });
    },
    stageClear() {
      const notes = [440, 554.37, 659.25, 880];
      notes.forEach((f, i) => {
        tone({ type: 'triangle', freq: f, duration: 0.2, gain: 0.065, delay: i * 0.08 });
      });
    }
  };
}
