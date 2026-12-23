/**
 * Lightweight WebAudio procedural synthesizer (zero external audio files).
 * Includes DynamicsCompressor + Master Gain so phone speakers sound crisp and loud without clipping.
 */
export function createSynth() {
  let ctx = null;
  let masterGain = null;
  let muted = false;
  let lastPinAt = 0;

  function ensureContext() {
    if (muted) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.004;
      comp.release.value = 0.12;

      masterGain = ctx.createGain();
      masterGain.gain.value = 3.5;
      masterGain.connect(comp);
      comp.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone({ type = 'triangle', freq = 440, endFreq = null, duration = 0.08, gain = 0.1, delay = 0 }) {
    const c = ensureContext();
    if (!c || !masterGain) return;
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
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function noiseBurst({ duration = 0.12, gain = 0.08, cutoff = 1400 }) {
    const c = ensureContext();
    if (!c || !masterGain) return;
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
    g.connect(masterGain);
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
      tone({ type: 'square', freq: 240 + pct * 3.8, duration: 0.028, gain: 0.065 });
    },
    launch() {
      tone({ type: 'sawtooth', freq: 145, endFreq: 410, duration: 0.12, gain: 0.12 });
      noiseBurst({ duration: 0.07, gain: 0.08, cutoff: 1900 });
    },
    pinHit(impact = 120) {
      const now = performance.now();
      if (now - lastPinAt < 28) return;
      lastPinAt = now;
      const intensity = Math.min(1, Math.max(0.2, impact / 300));
      tone({
        type: 'triangle',
        freq: 640 + intensity * 380,
        endFreq: 440 + intensity * 180,
        duration: 0.055,
        gain: 0.055 + intensity * 0.065
      });
    },
    padHit() {
      tone({ type: 'sine', freq: 280, endFreq: 540, duration: 0.1, gain: 0.14 });
    },
    valveOpen() {
      tone({ type: 'sawtooth', freq: 330, endFreq: 700, duration: 0.15, gain: 0.1 });
      noiseBurst({ duration: 0.15, gain: 0.1, cutoff: 2600 });
    },
    furnaceEnter() {
      tone({ type: 'sine', freq: 360, endFreq: 780, duration: 0.17, gain: 0.14 });
      tone({ type: 'triangle', freq: 540, endFreq: 1080, duration: 0.19, gain: 0.095, delay: 0.04 });
    },
    goldDrop() {
      tone({ type: 'sine', freq: 980, endFreq: 1340, duration: 0.1, gain: 0.09 });
    },
    slotScore(slotVal = 1, combo = 1, isHighFever = false) {
      const step = Math.min(10, Math.max(0, combo - 1));
      const baseFreq = isHighFever ? 520 : slotVal >= 15 ? 480 : 340;
      tone({
        type: isHighFever ? 'triangle' : 'sine',
        freq: baseFreq * Math.pow(1.06, step),
        endFreq: baseFreq * Math.pow(1.06, step) * 1.15,
        duration: slotVal >= 15 ? 0.17 : 0.1,
        gain: slotVal >= 15 ? 0.15 : 0.1
      });
    },
    burstHit() {
      noiseBurst({ duration: 0.25, gain: 0.18, cutoff: 950 });
      tone({ type: 'sawtooth', freq: 185, endFreq: 65, duration: 0.29, gain: 0.17 });
    },
    bossHit() {
      tone({ type: 'square', freq: 155, endFreq: 72, duration: 0.09, gain: 0.095 });
    },
    armorBreak() {
      noiseBurst({ duration: 0.28, gain: 0.2, cutoff: 2200 });
      tone({ type: 'sawtooth', freq: 520, endFreq: 140, duration: 0.24, gain: 0.16 });
      tone({ type: 'triangle', freq: 880, endFreq: 320, duration: 0.22, gain: 0.13, delay: 0.05 });
    },
    highFeverAwaken() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => {
        tone({ type: 'triangle', freq: f, duration: 0.24, gain: 0.14, delay: i * 0.07 });
      });
    },
    stageClear() {
      const notes = [440, 554.37, 659.25, 880];
      notes.forEach((f, i) => {
        tone({ type: 'triangle', freq: f, duration: 0.22, gain: 0.13, delay: i * 0.08 });
      });
    }
  };
}
