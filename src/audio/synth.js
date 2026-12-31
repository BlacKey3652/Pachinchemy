/**
 * Lightweight WebAudio procedural synthesizer (zero external audio files).
 * Inspired by reference/original/arcade.js throttling and layered metallic chimes.
 * Uses DynamicsCompressor + Master Gain so mobile speakers sound loud and crisp.
 */
export function createSynth() {
  let ctx = null;
  let masterGain = null;
  let muted = false;
  let lastPinAt = 0;
  let lastBallAt = 0;
  let lastMapTickAt = 0;
  let lastSnapAt = 0;
  let lastCreakAt = 0;
  let lastHopAt = 0;
  let lastSteamAt = 0;
  let lastForgedAt = 0;

  function ensureContext() {
    if (muted) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 18;
      comp.ratio.value = 4.5;
      comp.attack.value = 0.004;
      comp.release.value = 0.08;

      masterGain = ctx.createGain();
      masterGain.gain.value = 3.0;
      masterGain.connect(comp);
      comp.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone({ type = 'triangle', freq = 440, endFreq = null, duration = 0.08, gain = 0.1, delay = 0, attack = 0.005 }) {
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
    g.gain.linearRampToValueAtTime(gain, now + Math.min(attack, duration * 0.4));
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function bandpassNoise({ duration = 0.14, gain = 0.14, startFreq = 1500, endFreq = 360, q = 2.4, delay = 0 }) {
    const c = ensureContext();
    if (!c || !masterGain) return;
    const now = c.currentTime + delay;
    const length = Math.max(1, Math.floor(c.sampleRate * duration));
    const buf = c.createBuffer(1, length, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / length) * Math.PI);
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(80, startFreq), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, endFreq), now + duration);
    const g = c.createGain();
    g.gain.setValueAtTime(gain, now);
    src.connect(filter);
    filter.connect(g);
    g.connect(masterGain);
    src.start(now);
  }

  function noiseBurst({ duration = 0.12, gain = 0.08, cutoff = 1400, delay = 0 }) {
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
    src.start(c.currentTime + delay);
  }

  function playDrawerCreakTick(progress = 0.5, dir = 1, { delay = 0, railGainScale = 1, clickGainScale = 1 } = {}) {
    const p = Math.max(0, Math.min(1, progress));
    // Layer 1: metallic brass rail friction
    const railFreq = (dir >= 0 ? 1150 : 1550) + p * 380;
    bandpassNoise({
      startFreq: railFreq,
      endFreq: railFreq * (dir >= 0 ? 1.14 : 0.88),
      duration: 0.062,
      gain: 0.042 * railGainScale,
      q: 5.5,
      delay
    });
    bandpassNoise({
      startFreq: 520 + p * 140,
      endFreq: 460 + p * 120,
      duration: 0.055,
      gain: 0.032 * railGainScale,
      q: 3.2,
      delay
    });
    // Layer 2: crisp micro-ratchet tooth tick
    const clickFreq = (dir >= 0 ? 1480 : 1260) + p * 260;
    tone({
      type: 'triangle',
      freq: clickFreq,
      endFreq: clickFreq * 0.62,
      duration: 0.016,
      gain: 0.038 * clickGainScale,
      delay,
      attack: 0.001
    });
    tone({
      type: 'sine',
      freq: 2600 + p * 300,
      endFreq: 1900,
      duration: 0.012,
      gain: 0.018 * clickGainScale,
      delay,
      attack: 0.001
    });
  }

  function pocketDropVoice(freq, { duration = 0.11, gain = 0.095, delay = 0, rich = false, scoop = 1.14 } = {}) {
    tone({ type: 'sine', freq, endFreq: freq * scoop, duration, gain, delay, attack: 0.003 });
    tone({
      type: 'triangle',
      freq: freq * 1.5,
      endFreq: freq * 1.5 * (1 + (scoop - 1) * 0.7),
      duration: duration * 0.68,
      gain: gain * (rich ? 0.36 : 0.24),
      delay,
      attack: 0.003
    });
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
      tone({ type: 'sawtooth', freq: 165, endFreq: 420, duration: 0.12, gain: 0.12 });
      tone({ type: 'triangle', freq: 720, endFreq: 560, duration: 0.09, gain: 0.06, delay: 0.005 });
      noiseBurst({ duration: 0.065, gain: 0.08, cutoff: 1950 });
    },
    spawn(kind = 'gold', outletIdx = 1) {
      if (kind === 'gold') {
        const notes = [880, 1046.5, 1318.5];
        const f = notes[outletIdx % 3] ?? 1046.5;
        tone({ type: 'sine', freq: f, endFreq: f * 1.18, duration: 0.09, gain: 0.095 });
        tone({ type: 'triangle', freq: f * 1.5, duration: 0.065, gain: 0.045, delay: 0.015 });
      } else if (kind === 'red_stone') {
        tone({ type: 'triangle', freq: 520, endFreq: 780, duration: 0.12, gain: 0.11 });
        tone({ type: 'sine', freq: 1040, duration: 0.14, gain: 0.06, delay: 0.02 });
      } else if (kind === 'core') {
        tone({ type: 'sawtooth', freq: 240, endFreq: 110, duration: 0.13, gain: 0.11 });
        tone({ type: 'triangle', freq: 480, endFreq: 260, duration: 0.1, gain: 0.07 });
      }
    },
    pinHit(impact = 120, x = 200, pitchMult = 1.0) {
      const now = performance.now();
      if (now - lastPinAt < 24) return;
      lastPinAt = now;
      const v = Math.min(1, Math.max(0.18, impact / 380));
      const pos = Math.max(0, Math.min(1, x / 400));
      const metal = (920 + pos * 260) * pitchMult;
      const amp = 0.032 + Math.sqrt(v) * 0.042;
      tone({ type: 'sine', freq: metal * 1.05, endFreq: metal, duration: 0.052, gain: amp, attack: 0.0025 });
      tone({ type: 'triangle', freq: metal * 1.95, endFreq: metal * 1.88, duration: 0.032, gain: amp * 0.28, attack: 0.0025 });
    },
    ballHit(impact = 140) {
      const now = performance.now();
      if (now - lastBallAt < 45) return;
      lastBallAt = now;
      const v = Math.min(1, Math.max(0.22, impact / 360));
      const amp = 0.036 + v * 0.032;
      tone({ type: 'sine', freq: 740 + v * 200, endFreq: 520, duration: 0.042, gain: amp, attack: 0.0025 });
      tone({ type: 'triangle', freq: 1240 + v * 160, endFreq: 880, duration: 0.022, gain: amp * 0.3, attack: 0.0025 });
    },
    padHit() {
      tone({ type: 'sine', freq: 280, endFreq: 540, duration: 0.1, gain: 0.14 });
    },
    valveOpen() {
      tone({ type: 'sawtooth', freq: 330, endFreq: 700, duration: 0.15, gain: 0.1 });
      noiseBurst({ duration: 0.15, gain: 0.1, cutoff: 2600 });
    },
    furnaceEnter(isGold = false, chain = 0) {
      // Deep low-frequency suction inspired by early version + soft rising fifth confirmation
      const step = isGold ? Math.min(6, Math.max(0, chain - 1)) : 0;
      const mult = Math.pow(1.05, step);
      tone({ type: 'sine', freq: 195 * mult, endFreq: 78 * mult, duration: 0.19, gain: 0.22, attack: 0.004 });
      tone({ type: 'triangle', freq: 260 * mult, endFreq: 118 * mult, duration: 0.17, gain: 0.15, attack: 0.004 });
      bandpassNoise({ startFreq: 780, endFreq: 200, duration: 0.15, gain: 0.11, q: 1.8 });
      tone({ type: 'sine', freq: 340 * mult, endFreq: 510 * mult, duration: 0.14, gain: 0.08, delay: 0.025, attack: 0.004 });
    },
    furnaceEnterStone(isForbidden = false) {
      // FB-102: Heavy 3-stage deep plunge when Philosopher's / Forbidden stone enters furnace
      const s1 = isForbidden ? 118 : 132;
      const s1End = isForbidden ? 52 : 58;
      // Stage 1: heavy rim drop + muffled inhalation
      tone({ type: 'sine', freq: s1, endFreq: s1End, duration: 0.24, gain: 0.26, attack: 0.004 });
      tone({ type: 'triangle', freq: isForbidden ? 176 : 196, endFreq: isForbidden ? 82 : 94, duration: 0.21, gain: 0.16, attack: 0.004 });
      bandpassNoise({ startFreq: 520, endFreq: 130, duration: 0.20, gain: 0.14, q: 1.5 });
      // Stage 2: mid-shaft dense impact + ignition rumble
      tone({ type: 'sine', freq: isForbidden ? 92 : 104, endFreq: 42, duration: 0.24, gain: 0.25, delay: 0.085, attack: 0.004 });
      noiseBurst({ duration: 0.16, gain: 0.12, cutoff: 420, delay: 0.085 });
      // Stage 3: deep chamber lock-in + resonant harmonic confirmation
      tone({ type: 'sine', freq: isForbidden ? 76 : 84, endFreq: 40, duration: 0.32, gain: 0.28, delay: 0.175, attack: 0.004 });
      tone({ type: 'triangle', freq: isForbidden ? 152 : 168, endFreq: isForbidden ? 114 : 126, duration: 0.26, gain: 0.15, delay: 0.175, attack: 0.004 });
      tone({ type: 'sine', freq: isForbidden ? 236 : 262, endFreq: isForbidden ? 334 : 392, duration: 0.24, gain: 0.09, delay: 0.195, attack: 0.006 });
    },
    goldScore(combo = 1) {
      // Bright higher-pitched two-step ascending coin chime (B5 -> E6 + shimmer overtone)
      const step = Math.min(10, Math.max(0, combo - 1));
      const base = 987.77 * Math.pow(1.055, step);
      tone({ type: 'triangle', freq: base, endFreq: base * 1.02, duration: 0.068, gain: 0.095, attack: 0.002 });
      tone({ type: 'triangle', freq: base * 1.3348, endFreq: base * 1.345, duration: 0.105, gain: 0.105, delay: 0.048, attack: 0.002 });
      tone({ type: 'sine', freq: base * 2.6696, duration: 0.072, gain: 0.048, delay: 0.048, attack: 0.002 });
    },
    goldDrop() {
      tone({ type: 'sine', freq: 980, endFreq: 1340, duration: 0.085, gain: 0.055, delay: 0.022 });
    },
    mapTick() {
      const now = performance.now();
      if (now - lastMapTickAt < 35) return;
      lastMapTickAt = now;
      tone({ type: 'triangle', freq: 680, endFreq: 460, duration: 0.018, gain: 0.038, attack: 0.001 });
      tone({ type: 'sine', freq: 1360, endFreq: 980, duration: 0.014, gain: 0.018, attack: 0.001 });
    },
    cardSwipe() {
      bandpassNoise({ startFreq: 760, endFreq: 1350, duration: 0.058, gain: 0.022, q: 1.6 });
      tone({ type: 'triangle', freq: 380, endFreq: 500, duration: 0.04, gain: 0.018, attack: 0.002 });
    },
    tabSwitch(toBackpack = true) {
      if (toBackpack) {
        tone({ type: 'triangle', freq: 440, endFreq: 590, duration: 0.048, gain: 0.042, attack: 0.002 });
        tone({ type: 'sine', freq: 880, endFreq: 1040, duration: 0.042, gain: 0.024, delay: 0.018, attack: 0.002 });
      } else {
        tone({ type: 'triangle', freq: 560, endFreq: 420, duration: 0.048, gain: 0.042, attack: 0.002 });
        tone({ type: 'sine', freq: 980, endFreq: 780, duration: 0.042, gain: 0.024, delay: 0.018, attack: 0.002 });
      }
    },
    cardOpen() {
      tone({ type: 'triangle', freq: 370, endFreq: 554, duration: 0.085, gain: 0.052, attack: 0.003 });
      tone({ type: 'sine', freq: 740, endFreq: 932, duration: 0.095, gain: 0.036, delay: 0.022, attack: 0.003 });
    },
    cardClose() {
      tone({ type: 'triangle', freq: 480, endFreq: 310, duration: 0.075, gain: 0.046, attack: 0.003 });
      tone({ type: 'sine', freq: 720, endFreq: 520, duration: 0.07, gain: 0.028, delay: 0.018, attack: 0.003 });
    },
    cardNudge() {
      bandpassNoise({ startFreq: 980, endFreq: 1240, duration: 0.024, gain: 0.032, q: 2.8 });
      tone({ type: 'triangle', freq: 520, endFreq: 620, duration: 0.025, gain: 0.032, attack: 0.002 });
    },
    cardPickup() {
      bandpassNoise({ startFreq: 760, endFreq: 1550, duration: 0.045, gain: 0.05, q: 2.0 });
      tone({ type: 'triangle', freq: 340, endFreq: 510, duration: 0.045, gain: 0.05, attack: 0.002 });
    },
    cardSnap() {
      const now = performance.now();
      if (now - lastSnapAt < 40) return;
      lastSnapAt = now;
      tone({ type: 'triangle', freq: 1180, endFreq: 720, duration: 0.018, gain: 0.042, attack: 0.001 });
      tone({ type: 'sine', freq: 1950, endFreq: 1300, duration: 0.014, gain: 0.024, attack: 0.001 });
    },
    rerollChargeTick(progress = 0) {
      const p = Math.max(0, Math.min(1, progress));
      const f = 320 + p * 460;
      tone({ type: 'triangle', freq: f, endFreq: f * 1.08, duration: 0.026, gain: 0.036 + p * 0.024, attack: 0.002 });
      tone({ type: 'sine', freq: f * 2, endFreq: f * 2.08, duration: 0.020, gain: 0.016 + p * 0.014, attack: 0.002 });
    },
    cardDrop() {
      // Crisp double-latch lock-in derived from cardSnap()
      tone({ type: 'triangle', freq: 1140, endFreq: 680, duration: 0.020, gain: 0.048, attack: 0.001 });
      tone({ type: 'sine', freq: 1860, endFreq: 1220, duration: 0.016, gain: 0.028, attack: 0.001 });
      tone({ type: 'triangle', freq: 820, endFreq: 520, duration: 0.034, gain: 0.056, delay: 0.022, attack: 0.001 });
      tone({ type: 'sine', freq: 1480, endFreq: 980, duration: 0.024, gain: 0.026, delay: 0.022, attack: 0.001 });
      tone({ type: 'sine', freq: 360, endFreq: 240, duration: 0.038, gain: 0.042, delay: 0.020, attack: 0.002 });
    },
    cardReturn() {
      tone({ type: 'triangle', freq: 420, endFreq: 270, duration: 0.065, gain: 0.042, attack: 0.002 });
    },
    cardDenied() {
      tone({ type: 'triangle', freq: 155, endFreq: 110, duration: 0.065, gain: 0.075, attack: 0.002 });
      tone({ type: 'triangle', freq: 130, endFreq: 95, duration: 0.065, gain: 0.075, delay: 0.075, attack: 0.002 });
    },
    packRip() {
      bandpassNoise({ startFreq: 1800, endFreq: 420, duration: 0.14, gain: 0.075, q: 1.6 });
      [587.33, 880, 1174.66].forEach((f, i) => {
        tone({ type: 'triangle', freq: f, duration: 0.12, gain: 0.065, delay: 0.04 + i * 0.04, attack: 0.002 });
      });
    },
    cardFlyArrive() {
      tone({ type: 'triangle', freq: 660, endFreq: 990, duration: 0.07, gain: 0.06, attack: 0.002 });
      tone({ type: 'sine', freq: 1320, duration: 0.06, gain: 0.038, delay: 0.02, attack: 0.002 });
    },
    drawerCreak(progress = 0.5, dir = 1) {
      // Brass rail slide friction + fine mechanical ratchet click
      const now = performance.now();
      if (now - lastCreakAt < 52) return;
      lastCreakAt = now;
      playDrawerCreakTick(progress, dir);
    },
    drawerSlideBurst(dir = 1, { startP = null, remaining = 1 } = {}) {
      const rem = Math.max(0, Math.min(1, remaining));
      if (rem <= 0.12) return;
      const count = Math.max(2, Math.min(5, Math.round(rem * 5)));
      const sP = startP !== null ? Math.max(0, Math.min(1, startP)) : (dir >= 0 ? 0.08 : 0.92);
      const eP = dir >= 0 ? 0.95 : 0.05;
      const baseDelay = startP !== null ? 0.036 : 0;
      for (let i = 0; i < count; i++) {
        const frac = count === 1 ? 1 : (i + (startP !== null ? 1 : 0)) / (count - (startP !== null ? 0 : 1));
        const prog = sP + (eP - sP) * Math.min(1, frac);
        const delay = baseDelay + i * (0.038 + i * 0.004);
        const taper = i === count - 1 ? 0.72 : 1;
        playDrawerCreakTick(prog, dir, {
          delay,
          railGainScale: 0.68 * taper,
          clickGainScale: 1.0 * taper
        });
      }
    },
    plungerOverdriveTick(power = 50) {
      const p = Math.max(0, Math.min(65, power - 35));
      const freq = 285 + p * 2.1;
      tone({ type: 'square', freq, endFreq: freq * 0.88, duration: 0.026, gain: 0.048 + Math.min(0.024, p * 0.00036), attack: 0.001 });
    },
    elementLit(element) {
      if (element === 'fire') {
        noiseBurst({ duration: 0.08, gain: 0.075, cutoff: 1850 });
        tone({ type: 'sawtooth', freq: 587.33, endFreq: 740, duration: 0.09, gain: 0.07 });
        tone({ type: 'triangle', freq: 880, duration: 0.14, gain: 0.085, delay: 0.025 });
      } else if (element === 'water') {
        tone({ type: 'sine', freq: 587.33, endFreq: 987.77, duration: 0.11, gain: 0.1 });
        tone({ type: 'sine', freq: 1318.5, duration: 0.12, gain: 0.055, delay: 0.03 });
      } else if (element === 'air') {
        noiseBurst({ duration: 0.12, gain: 0.045, cutoff: 3400 });
        tone({ type: 'sine', freq: 659.25, duration: 0.09, gain: 0.07 });
        tone({ type: 'sine', freq: 987.77, duration: 0.1, gain: 0.07, delay: 0.03 });
        tone({ type: 'sine', freq: 1318.5, duration: 0.14, gain: 0.06, delay: 0.06 });
      } else if (element === 'earth') {
        tone({ type: 'triangle', freq: 196, endFreq: 146.83, duration: 0.16, gain: 0.13 });
        tone({ type: 'triangle', freq: 392, endFreq: 329.63, duration: 0.09, gain: 0.07, delay: 0.015 });
      }
    },
    resonance() {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
        tone({ type: 'triangle', freq: f, duration: 0.28, gain: 0.1, delay: i * 0.045 });
      });
    },
    slotScore(slotVal = 1, combo = 1, isHighFever = false) {
      const step = Math.min(10, Math.max(0, combo - 1));
      const baseFreq = isHighFever ? 293.66 : slotVal >= 15 ? 255 : 215;
      const f = baseFreq * Math.pow(1.055, step);
      pocketDropVoice(f, {
        duration: slotVal >= 15 ? 0.14 : 0.105,
        gain: slotVal >= 15 ? 0.115 : 0.092,
        rich: isHighFever
      });
    },
    cascadeHop(wave = 2, isHighFever = false, isSignFlip = false) {
      const now = performance.now();
      if (now - lastHopAt < 42) return;
      lastHopAt = now;
      if (isSignFlip) {
        tone({ type: 'triangle', freq: 360, endFreq: 255, duration: 0.11, gain: 0.09, attack: 0.002 });
      } else if (wave === 2) {
        tone({ type: 'triangle', freq: 784, endFreq: 987.77, duration: 0.075, gain: 0.075, attack: 0.002 });
        tone({ type: 'sine', freq: 1568, duration: 0.055, gain: 0.032, attack: 0.002 });
      } else {
        tone({ type: 'triangle', freq: 1046.5, endFreq: 1396.9, duration: 0.095, gain: 0.088, attack: 0.002 });
        tone({ type: 'sine', freq: 2093, duration: 0.075, gain: 0.042, attack: 0.002 });
        if (isHighFever) {
          tone({ type: 'sine', freq: 1567.98, duration: 0.08, gain: 0.036, delay: 0.025, attack: 0.002 });
        }
      }
    },
    burstHit() {
      noiseBurst({ duration: 0.25, gain: 0.18, cutoff: 950 });
      tone({ type: 'sawtooth', freq: 185, endFreq: 65, duration: 0.29, gain: 0.17 });
    },
    jackpotHit(baseSlotValue = 15, isHighFever = false, combo = 1) {
      const step = Math.min(10, Math.max(0, combo - 1));
      const root = (isHighFever ? 293.66 : 230) * Math.pow(1.055, step);
      if (baseSlotValue >= 50) {
        // FB-127: High jackpot (50 / 100) — heavy sub-bass/brass chord + coin chime fanfare rivaling burstHit
        const isTop100 = baseSlotValue >= 100;
        tone({ type: 'triangle', freq: 130, endFreq: 52, duration: 0.28, gain: isTop100 ? 0.22 : 0.17, attack: 0.003 });
        tone({ type: 'sine', freq: 64, endFreq: 48, duration: 0.34, gain: isTop100 ? 0.21 : 0.15, attack: 0.004 });
        // Warm brass/bell power chord
        [root, root * 1.25, root * 1.5].forEach((freq, i) => {
          tone({ type: 'triangle', freq, duration: isTop100 ? 0.56 : 0.42, gain: isTop100 ? 0.11 : 0.088, delay: 0.015 + i * 0.012, attack: 0.006 });
        });
        // Ascending pocket-drop coin arpeggio
        [1.0, 1.25, 1.5, 2.0].forEach((ratio, i) => {
          pocketDropVoice(root * ratio, {
            delay: i * 0.058,
            duration: i === 3 ? 0.28 : 0.14,
            gain: i === 3 ? 0.13 : 0.115,
            rich: true,
            scoop: i === 3 ? 1.12 : 1.14
          });
        });
        if (isTop100) {
          noiseBurst({ duration: 0.16, gain: 0.075, cutoff: 3600, delay: 0.01 });
          [2.0, 2.5, 3.0, 4.0].forEach((ratio, i) => {
            tone({ type: 'sine', freq: root * ratio, duration: 0.38, gain: 0.068, delay: 0.11 + i * 0.048, attack: 0.003 });
          });
        }
      } else {
        // Regular jackpot (15 / 20): 2-step ascending pocket-drop double bounce
        pocketDropVoice(root, { delay: 0, duration: 0.125, gain: 0.11, rich: isHighFever });
        pocketDropVoice(root * 1.5, { delay: 0.068, duration: 0.175, gain: 0.11, rich: true, scoop: 1.15 });
      }
    },
    bossHit(tier = 1) {
      if (tier >= 3) {
        noiseBurst({ duration: 0.16, gain: 0.14, cutoff: 1450 });
        tone({ type: 'sawtooth', freq: 135, endFreq: 48, duration: 0.18, gain: 0.14 });
        tone({ type: 'triangle', freq: 290, endFreq: 95, duration: 0.14, gain: 0.09, delay: 0.01 });
      } else if (tier === 2) {
        tone({ type: 'square', freq: 165, endFreq: 64, duration: 0.13, gain: 0.115 });
        tone({ type: 'triangle', freq: 340, endFreq: 140, duration: 0.1, gain: 0.07 });
      } else {
        tone({ type: 'square', freq: 155, endFreq: 72, duration: 0.09, gain: 0.095 });
      }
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
    nudge() {
      noiseBurst({ duration: 0.06, gain: 0.09, cutoff: 820 });
      tone({ type: 'triangle', freq: 140, endFreq: 72, duration: 0.09, gain: 0.14 });
    },
    rewind() {
      [783.99, 659.25, 523.25, 440, 392].forEach((f, i) => {
        tone({ type: 'triangle', freq: f, endFreq: f * 0.9, duration: 0.11, gain: 0.09, delay: i * 0.075 });
      });
      noiseBurst({ duration: 0.35, gain: 0.055, cutoff: 1900, delay: 0.02 });
    },
    stageClear() {
      const notes = [440, 554.37, 659.25, 880];
      notes.forEach((f, i) => {
        tone({ type: 'triangle', freq: f, duration: 0.22, gain: 0.13, delay: i * 0.08 });
      });
    },
    iceShatter() {
      // FB-122: Crisp crystalline chime shards + tight high-Q crackle
      bandpassNoise({ startFreq: 3800, endFreq: 2100, duration: 0.11, gain: 0.09, q: 3.4 });
      [2637, 3520, 4186].forEach((f, i) => {
        tone({ type: 'sine', freq: f, endFreq: f * 0.92, duration: 0.075, gain: 0.06, delay: i * 0.018, attack: 0.0015 });
      });
      tone({ type: 'triangle', freq: 1980, endFreq: 1320, duration: 0.085, gain: 0.045, delay: 0.01, attack: 0.002 });
    },
    steamJetWhoosh(isSlotBlast = false) {
      // FB-122: Pressurized steam hiss/whoosh (throttled 70ms)
      const now = performance.now();
      if (now - lastSteamAt < 70) return;
      lastSteamAt = now;
      if (isSlotBlast) {
        bandpassNoise({ startFreq: 2100, endFreq: 780, duration: 0.22, gain: 0.13, q: 2.2 });
        bandpassNoise({ startFreq: 950, endFreq: 420, duration: 0.18, gain: 0.09, q: 1.8, delay: 0.02 });
      } else {
        bandpassNoise({ startFreq: 1900, endFreq: 850, duration: 0.18, gain: 0.1, q: 2.6 });
        tone({ type: 'sine', freq: 520, endFreq: 340, duration: 0.11, gain: 0.035 });
      }
    },
    flintSpark() {
      // FB-128: Crisp metallic flint-strike crackle + bright spark ping + warm ignition puff
      bandpassNoise({ startFreq: 4200, endFreq: 1900, duration: 0.06, gain: 0.11, q: 3.6 });
      tone({ type: 'triangle', freq: 2480, endFreq: 1480, duration: 0.055, gain: 0.07, attack: 0.001 });
      tone({ type: 'sine', freq: 3320, endFreq: 2100, duration: 0.045, gain: 0.045, delay: 0.012, attack: 0.001 });
      noiseBurst({ duration: 0.08, gain: 0.055, cutoff: 1350, delay: 0.015 });
    },
    forgedClang(impact = 160) {
      // FB-122: Metallic anvil hammer strike (throttled 55ms)
      const now = performance.now();
      if (now - lastForgedAt < 55) return;
      lastForgedAt = now;
      const v = Math.min(1, Math.max(0.3, impact / 340));
      const g = 0.055 + v * 0.055;
      tone({ type: 'triangle', freq: 1380 + v * 140, endFreq: 1320, duration: 0.13, gain: g, attack: 0.0015 });
      tone({ type: 'sine', freq: 2420 + v * 220, endFreq: 2350, duration: 0.11, gain: g * 0.65, attack: 0.0015 });
      tone({ type: 'sine', freq: 3580, endFreq: 3400, duration: 0.075, gain: g * 0.4, attack: 0.0015 });
      bandpassNoise({ startFreq: 2900, endFreq: 1600, duration: 0.045, gain: g * 0.75, q: 4.0 });
    }
  };
}
