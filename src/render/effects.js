/**
 * Visual effects manager: 3-wave slot-score cascade popups (log font-size curve),
 * furnace vortex suction beams, element pin bursts, burst flash + screen shake,
 * and Boss popup-launched tiered energy beams targeting expected white drain center.
 */
export function computeScoreFontPx(val, wave = 1, stepRatio = 1, isSignFlip = false) {
  const v = Math.max(1, Math.abs(Number.isFinite(val) ? val : 1));
  const f = Math.max(0.92, Math.min(1.65, 0.92 + 0.145 * Math.log10(v)));
  let g = wave >= 3 ? 1.48 : wave === 2 ? 1.22 : 1.0;
  if (stepRatio < 1 && !isSignFlip) {
    g = 1.0 * Math.max(0.72, Math.min(1.0, Math.sqrt(Math.max(0.01, stepRatio))));
  }
  return Math.max(11, Math.min(34, 13 * f * g));
}

export function formatScoreText(val, combo = 1, isNull = false, showCombo = true, prefix = '') {
  if (isNull || val === 0) return '0';
  const rounded = Math.round(val);
  const base = rounded < 0 ? `-${Math.abs(rounded)}` : `${prefix}${rounded}`;
  return showCombo && combo > 1 ? `${base} (${combo})` : base;
}

export function createEffects({
  onBossBeamHit = null,
  onScoreSettle = null,
  onDockPop = null,
  onCascadeHop = null,
  reserveBossBeamTarget = null
} = {}) {
  const popups = [];
  const ripples = [];
  const suctions = [];
  const pinBursts = [];
  const beams = [];
  const bossSeqs = [];
  const cascades = [];
  const delayedBonuses = [];
  const smokePuffs = [];
  const sparks = [];
  const jackpotPillars = [];
  const MAX_SMOKE_PUFFS = 120;
  let ambientSmokeAccum = 0;

  const EL_COLORS = {
    fire: '#ff6a45',
    water: '#52c7f2',
    air: '#82e09b',
    earth: '#dfbd5b'
  };
  let furnacePulse = 0;
  let heavyFurnaceHold = 0;
  let shakeTime = 0;
  let shakeAmp = 0;
  let shakeDuration = 0.28;
  let burstFlash = 0;
  let jackpotFlash = 0;
  let nudgeShakeTime = 0;
  let nudgeShakeDuration = 0.14;
  let nudgeShakeX = 0;
  let nudgeShakeY = 0;

  function triggerShake(duration, amp) {
    if (amp >= shakeAmp || shakeTime <= 0) {
      shakeDuration = Math.max(0.08, duration);
      shakeTime = Math.max(shakeTime, duration);
      shakeAmp = Math.max(shakeAmp, amp);
    }
  }

  function addNudgeShake(ampX = 3.5, ampY = -2.0) {
    nudgeShakeDuration = 0.14;
    nudgeShakeTime = 0.14;
    nudgeShakeX = ampX;
    nudgeShakeY = ampY;
  }

  function addScorePopup({ x, y, text, color = '#fff2d0', glowColor = null, size = 14, combo = 1 }) {
    popups.push({
      x,
      y: Math.min(502, y),
      text,
      color,
      glowColor,
      size: size + Math.min(8, Math.max(0, combo - 1) * 1.4),
      age: 0,
      duration: 0.84
    });
  }

  function addFurnaceRipple(x, y, color = '#ffbe5c', opts = {}) {
    // Inward-spiraling vortex light beams drawn into furnace core (no concentric rings)
    const heavy = Boolean(opts.heavy);
    const biasAngle = (Number.isFinite(opts.entryX) && Number.isFinite(opts.entryY))
      ? Math.atan2(opts.entryY - y, opts.entryX - x)
      : null;
    const beamsList = [];
    const count = heavy ? 11 : 7;
    const baseStartR = heavy ? 52 : 42;
    const startJitter = heavy ? 14 : 10;
    for (let i = 0; i < count; i++) {
      let ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.24;
      if (biasAngle !== null && i === 0) {
        ang = biasAngle;
      }
      beamsList.push({
        angle: ang,
        startR: baseStartR + Math.random() * startJitter,
        arcSpan: 0.45 + Math.random() * 0.2,
        twist: 1.35 + Math.random() * 0.22
      });
    }
    suctions.push({
      x,
      y,
      color,
      beams: beamsList,
      age: 0,
      duration: heavy ? 0.48 : 0.36
    });
    if (heavy) {
      ripples.push({ x, y, r: 10, maxR: 78, color, age: 0, duration: 0.46 });
      ripples.push({ x, y, r: 6, maxR: 48, color: '#fff3d6', age: 0, duration: 0.34 });
      triggerShake(0.32, 4.6);
      furnacePulse = 1.38;
      heavyFurnaceHold = Math.max(heavyFurnaceHold, 0.72);
    } else {
      furnacePulse = 1.0;
    }
  }

  function addElementPinBurst(x, y, element, level = 1) {
    const color = EL_COLORS[element] || '#ffe29c';
    const rayCount = level >= 3 ? 10 : level === 2 ? 9 : 8;
    const baseAngle = Math.random() * Math.PI * 2;
    const rays = [];
    for (let i = 0; i < rayCount; i++) {
      const ang = baseAngle + (Math.PI * 2 * i) / rayCount + (Math.random() - 0.5) * 0.14;
      rays.push({
        angle: ang,
        innerR: 4.5,
        outerR: (level >= 3 ? 20 : 16) + Math.random() * 3
      });
    }
    pinBursts.push({
      x,
      y,
      color,
      rays,
      age: 0,
      duration: 0.26
    });
  }

  function addBurstEffect(x, y) {
    ripples.push({ x, y, r: 12, maxR: 72, color: '#ff4f6a', age: 0, duration: 0.5 });
    triggerShake(0.28, 4.2);
    burstFlash = 0.45;
  }

  function addSmokePuff({
    x, y,
    vx = 0, vy = -18,
    r0 = 4.2, r1 = 10.5,
    duration = 0.55,
    palette = 'steam',
    alpha = 0.62,
    gravity = -18,
    drag = 2.0
  } = {}) {
    if (smokePuffs.length >= MAX_SMOKE_PUFFS) smokePuffs.shift();
    // Option B: composite cloud particle with 2-3 slightly offset lobes
    const lobeCount = 2 + (Math.random() < 0.55 ? 1 : 0);
    const lobes = [];
    for (let i = 0; i < lobeCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const dist = 0.35 + Math.random() * 0.45;
      lobes.push({
        ox: Math.cos(a) * dist,
        oy: Math.sin(a) * dist * 0.8,
        sr: 0.62 + Math.random() * 0.35
      });
    }
    smokePuffs.push({
      x, y, vx, vy, r0, r1, duration, palette, alpha, gravity, drag,
      age: 0,
      rot: (Math.random() - 0.5) * 1.4,
      lobes
    });
  }

  function addSpark({ x, y, vx, vy, size = 2.4, color = '#ffd87a', duration = 0.28, shape = 'dot', gravity = 180 } = {}) {
    if (sparks.length >= 90) sparks.shift();
    sparks.push({ x, y, vx, vy, size, color, duration, shape, gravity, age: 0 });
  }

  function addSteamJetPuff(x, y) {
    // Option B upward steam blast cloud when steam_jet launches a ball
    for (let i = 0; i < 6; i++) {
      const spread = (Math.random() - 0.5) * 24;
      addSmokePuff({
        x: x + spread * 0.35,
        y: y - 4,
        vx: (Math.random() - 0.5) * 52,
        vy: -(55 + Math.random() * 75),
        r0: 4.5 + Math.random() * 2.5,
        r1: 12 + Math.random() * 6,
        duration: 0.42 + Math.random() * 0.22,
        palette: 'steam',
        alpha: 0.72,
        gravity: -40,
        drag: 3.2
      });
    }
    ripples.push({ x, y: y - 4, r: 5, maxR: 34, color: '#d6f5ff', age: 0, duration: 0.3 });
  }

  function addIceSplitFx(x, y) {
    // Option B crisp icy mist burst + diamond crystal shards
    for (let i = 0; i < 5; i++) {
      const a = (Math.PI * 2 * i) / 5 + (Math.random() - 0.5) * 0.4;
      const spd = 24 + Math.random() * 34;
      addSmokePuff({
        x: x + Math.cos(a) * 3,
        y: y + Math.sin(a) * 3,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r0: 3.6,
        r1: 9.5 + Math.random() * 3,
        duration: 0.32 + Math.random() * 0.14,
        palette: 'ice',
        alpha: 0.68,
        gravity: 0,
        drag: 4.5
      });
    }
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 55 + Math.random() * 55;
      addSpark({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 3.2,
        color: '#e6fbff',
        duration: 0.26 + Math.random() * 0.12,
        shape: 'diamond',
        gravity: 90
      });
    }
    ripples.push({ x, y, r: 4, maxR: 26, color: '#9ee8ff', age: 0, duration: 0.24 });
  }

  function addFlintIgniteFx(x, y) {
    // FB-128: Crisp flint-strike sparks + ignition flash ripple
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI * 2 * i) / 8 + (Math.random() - 0.5) * 0.45;
      const spd = 75 + Math.random() * 85;
      addSpark({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 18,
        size: 2.2 + Math.random() * 1.4,
        color: i % 2 === 0 ? '#fff6bd' : '#ff8c24',
        duration: 0.22 + Math.random() * 0.14,
        shape: 'ray',
        gravity: 200
      });
    }
    ripples.push({ x, y, r: 3, maxR: 22, color: '#ffae42', age: 0, duration: 0.24 });
  }

  function addForgedSpark(x, y, impact = 160) {
    // FB-122: Orange-gold anvil spark rays + hot flash
    const v = Math.min(1, Math.max(0.3, impact / 340));
    const count = 4 + Math.round(v * 3);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 65 + Math.random() * (85 + v * 65);
      addSpark({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 2.0 + Math.random() * 1.4,
        color: i % 2 === 0 ? '#fff0b3' : '#ff9838',
        duration: 0.20 + Math.random() * 0.14,
        shape: 'ray',
        gravity: 220
      });
    }
    ripples.push({ x, y, r: 3, maxR: 16 + v * 8, color: '#ffbe55', age: 0, duration: 0.18 });
  }

  function emitAmbientSmoke(world, dt) {
    if (!world) return;
    ambientSmokeAccum += Math.max(0, dt);
    const interval = 0.048;
    if (ambientSmokeAccum < interval) return;
    ambientSmokeAccum -= interval;
    if (ambientSmokeAccum > interval) ambientSmokeAccum = 0;

    // 1. Burning balls (flame_bullet & lit flint_bullet) emit black smoke + occasional tiny ember
    for (let i = 0; i < (world.balls?.length || 0); i++) {
      const b = world.balls[i];
      if (!b || b.phase === 'waiting') continue;
      const bid = b.meta?.bulletId;
      const isBurning = bid === 'flame_bullet' || (bid === 'flint_bullet' && b.meta?.flintState === 'lit');
      if (isBurning) {
        addSmokePuff({
          x: b.x + (Math.random() - 0.5) * 4,
          y: b.y - 2 + (Math.random() - 0.5) * 3,
          vx: (Math.random() - 0.5) * 16 - b.vx * 0.04,
          vy: -(24 + Math.random() * 18),
          r0: 3.4,
          r1: 8.6 + Math.random() * 3.2,
          duration: 0.48 + Math.random() * 0.2,
          palette: 'black',
          alpha: 0.74,
          gravity: -28,
          drag: 1.8
        });
        if (Math.random() < 0.28) {
          addSpark({
            x: b.x + (Math.random() - 0.5) * 4,
            y: b.y + (Math.random() - 0.5) * 4,
            vx: (Math.random() - 0.5) * 28,
            vy: -(28 + Math.random() * 30),
            size: 1.6,
            color: '#ff9638',
            duration: 0.22 + Math.random() * 0.14,
            shape: 'dot',
            gravity: -20
          });
        }
      }
      // 2. Active jetting steam_bullet emits dense directional white smoke trail opposite b.angle
      if (bid === 'steam_bullet' && b.jet?.activeNow) {
        const ang = b.angle || 0;
        const ox = -Math.cos(ang);
        const oy = -Math.sin(ang);
        addSmokePuff({
          x: b.x + ox * (b.r + 3) + (Math.random() - 0.5) * 2,
          y: b.y + oy * (b.r + 3) + (Math.random() - 0.5) * 2,
          vx: ox * (48 + Math.random() * 28) + (Math.random() - 0.5) * 18,
          vy: oy * (48 + Math.random() * 28) + (Math.random() - 0.5) * 18,
          r0: 3.8,
          r1: 11.0 + Math.random() * 3.5,
          duration: 0.36 + Math.random() * 0.16,
          palette: 'steam',
          alpha: 0.72,
          gravity: -24,
          drag: 3.4
        });
      }
    }

    // 3. Installed steam_jet bottom half-slots emit visible rising steam puffs from board bottom
    const jets = world.board?.slots?.steamJets;
    const halfBounds = world.board?.slots?.halfBounds;
    const pBot = Math.min(world.board?.slots?.pocketVisualBottom ?? 556, 558);
    if (Array.isArray(jets) && Array.isArray(halfBounds)) {
      for (let h = 0; h < jets.length; h++) {
        if (!jets[h] || Math.random() > 0.45) continue;
        const hb = halfBounds[h];
        if (!hb) continue;
        addSmokePuff({
          x: hb.cx + (Math.random() - 0.5) * Math.max(8, (hb.right - hb.left) * 0.55),
          y: pBot - 6,
          vx: (Math.random() - 0.5) * 16,
          vy: -(54 + Math.random() * 34),
          r0: 3.6,
          r1: 9.6 + Math.random() * 3.0,
          duration: 0.62 + Math.random() * 0.24,
          palette: 'steam',
          alpha: 0.52,
          gravity: -28,
          drag: 1.35
        });
      }
    }
  }

  function addJackpotEffect(x, y, isHighJackpot = false, opts = {}) {
    const px = Math.max(24, Math.min(346, x ?? 184));
    const py = Math.min(502, y ?? 496);
    if (isHighJackpot) {
      const val = Number(opts.baseSlotValue || 50);
      const isTop100 = val >= 100;
      const halfW = isTop100 ? 18 : 17;
      const left = Number.isFinite(opts.slotLeft) ? opts.slotLeft : (px - halfW);
      const right = Number.isFinite(opts.slotRight) ? opts.slotRight : (px + halfW);
      jackpotPillars.push({
        left,
        right,
        bottomY: 556,
        maxH: isTop100 ? 295 : 195,
        isTop100,
        age: 0,
        duration: isTop100 ? 0.92 : 0.72
      });
      jackpotFlash = Math.max(jackpotFlash, isTop100 ? 0.52 : 0.24);
      // Rising golden glitter sparks inside the pillar
      const spCount = isTop100 ? 20 : 12;
      for (let i = 0; i < spCount; i++) {
        addSpark({
          x: left + Math.random() * Math.max(8, right - left),
          y: 536 - Math.random() * 18,
          vx: (Math.random() - 0.5) * 34,
          vy: -(130 + Math.random() * (isTop100 ? 195 : 125)),
          size: isTop100 ? 3.2 : 2.5,
          color: i % 2 === 0 ? '#fff9d6' : '#f6c453',
          duration: 0.5 + Math.random() * 0.3,
          shape: 'diamond',
          gravity: 30
        });
      }
      ripples.push({ x: px, y: py, r: 10, maxR: isTop100 ? 108 : 84, color: '#ffe582', age: 0, duration: 0.52 });
      ripples.push({ x: px, y: py, r: 6, maxR: isTop100 ? 68 : 54, color: '#fffdf0', age: 0, duration: 0.38 });
      triggerShake(isTop100 ? 0.46 : 0.36, isTop100 ? 7.2 : 5.4);
    } else {
      ripples.push({ x: px, y: py, r: 8, maxR: 46, color: '#f5c84c', age: 0, duration: 0.36 });
      triggerShake(0.16, 2.2);
    }
  }

  /**
   * Unified 3-wave (max 2 jumps) slot score cascade per docs/motion_and_feedback.md §3 & §4.2:
   * - Removes '+' prefix; keeps '(combo)' only on Wave 1 for prototype debugging (FB-038).
   * - 0 skips jumps & dock pops; x1 unchanged steps are skipped with NO inner flash.
   * - Wuxing & active-phase ball pill bottom bars flash whenever a ball scores (FB-039).
   * - P1 merges Wave 3 into Wave 2; P2/P3 merges Wave 3 into Wave 2 if machineMult < 1.5 & no extra W3 triggers.
   * - On settle: normal stage invokes onScoreSettle(score); Boss stage fires 3-tier beam toward expected white bar center.
   */
  function addSlotScoreCascade(ev) {
    const startX = Math.max(26, Math.min(344, ev.x ?? 200));
    const startY = Math.min(498, ev.y ?? 496);
    const isNull = Boolean(ev.isNullAlchemy || ev.score === 0);
    const phase = ev.phase || 'launch';
    const combo = ev.combo || 1;
    const isBoss = Boolean(ev.isBoss);
    const baseColor = ev.color || '#f5efe0';
    const stepDur = phase === 'launch' ? 0.26 : 0.36;
    const steps = [];

    let curX = startX;
    let curY = startY;
    function nextHopTarget() {
      const nx = Math.max(28, Math.min(342, curX + (Math.random() - 0.5) * 14));
      const ny = Math.max(444, curY - (20 + Math.random() * 7));
      const res = { fromX: curX, fromY: curY, toX: nx, toY: ny };
      curX = nx;
      curY = ny;
      return res;
    }

    if (isNull) {
      steps.push({
        wave: 1,
        fromVal: 0,
        toVal: 0,
        fromX: curX,
        fromY: curY,
        toX: curX,
        toY: curY - 4,
        stepRatio: 1,
        isSignFlip: false,
        color: '#8b909e',
        duration: 0.24,
        dockPops: []
      });
    } else {
      const v1 = Math.max(1, Math.round(ev.wave1Val ?? Math.abs(ev.score)));
      const hasSlotBoost = (ev.slotAdd || 0) >= 1 || Math.abs((ev.slotMult ?? 1) - 1) > 1e-6;
      const w1Pops = [{ type: 'wuxing', group: ev.group, bar: true, boost: hasSlotBoost }];
      const w1ToY = curY - 4;
      steps.push({
        wave: 1,
        fromVal: v1,
        toVal: v1,
        fromX: curX,
        fromY: curY,
        toX: curX,
        toY: w1ToY,
        stepRatio: 1,
        isSignFlip: false,
        color: baseColor,
        duration: stepDur,
        dockPops: w1Pops
      });
      curY = w1ToY;

      const effBall = ev.effectiveBall ?? 1;
      const mMult = ev.machineMult ?? 1;
      const fCardMult = ev.finalCardMult ?? 1;
      const scoreSign = ev.scoreSign ?? 1;
      const trigSlots = Array.isArray(ev.triggeredCardSlots) ? ev.triggeredCardSlots : [];
      const hasExtraW3 = Math.abs(fCardMult - 1) > 1e-6 || scoreSign < 0 || trigSlots.length > 0;
      const mergeW3IntoW2 = (phase === 'launch') || (mMult < 1.5 && !hasExtraW3);

      let hasWave2GaugePop = false;

      if (mergeW3IntoW2) {
        const vFinal = ev.score;
        const isFlip = scoreSign < 0;
        if (vFinal !== v1 || isFlip) {
          const pops = [];
          if (Math.abs(effBall - 1) > 1e-6) {
            pops.push({ type: 'gauge', kind: ev.ballKind, bar: true, inner: true });
            hasWave2GaugePop = true;
          }
          if (Math.abs(mMult - 1) > 1e-6) pops.push({ type: 'gauge', kind: 'mult', bar: false, inner: true });
          for (const idx of trigSlots) pops.push({ type: 'card', index: idx });
          const hop = nextHopTarget();
          steps.push({
            wave: 2,
            fromVal: v1,
            toVal: vFinal,
            ...hop,
            stepRatio: Math.abs(vFinal) / Math.max(1, Math.abs(v1)),
            isSignFlip: isFlip,
            color: isFlip ? '#ff69b4' : baseColor,
            duration: stepDur,
            dockPops: pops
          });
        }
      } else {
        let prev = v1;
        const v2 = Math.max(1, Math.round(ev.wave2Val ?? v1));
        if (v2 !== prev) {
          const hop = nextHopTarget();
          steps.push({
            wave: 2,
            fromVal: prev,
            toVal: v2,
            ...hop,
            stepRatio: Math.abs(v2) / Math.max(1, Math.abs(prev)),
            isSignFlip: false,
            color: baseColor,
            duration: stepDur,
            dockPops: [{ type: 'gauge', kind: ev.ballKind, bar: true, inner: true }]
          });
          hasWave2GaugePop = true;
          prev = v2;
        }
        const v3 = ev.score;
        const isFlip = scoreSign < 0;
        if (v3 !== prev || isFlip) {
          const pops = [];
          if (Math.abs(mMult - 1) > 1e-6) pops.push({ type: 'gauge', kind: 'mult', bar: false, inner: true });
          for (const idx of trigSlots) pops.push({ type: 'card', index: idx });
          const hop = nextHopTarget();
          steps.push({
            wave: 3,
            fromVal: prev,
            toVal: v3,
            ...hop,
            stepRatio: Math.abs(v3) / Math.max(1, Math.abs(prev)),
            isSignFlip: isFlip,
            color: isFlip ? '#ff69b4' : (ev.highFever ? '#fff3b8' : '#ffe28a'),
            duration: stepDur + 0.04,
            dockPops: pops
          });
        }
      }

      // FB-039: Ensure active-phase ball pill bottom bar still flashes on Wave 1 even if Wave 2 was skipped
      if (!hasWave2GaugePop) {
        w1Pops.push({ type: 'gaugeBar', kind: ev.ballKind });
      }
    }

    const damage = ev.damage || 0;
    const bossMaxHp = ev.bossMaxHp || 0;
    const ratio = bossMaxHp > 0 ? Math.abs(damage) / bossMaxHp : 0;
    const tier = ratio >= 0.08 || (ev.highFever && ratio >= 0.03)
      ? 3
      : ratio >= 0.02
        ? 2
        : 1;

    const item = {
      phase: 'steps',
      x: startX,
      y: startY,
      launchX: startX,
      launchY: startY,
      steps,
      stepIdx: 0,
      stepAge: 0,
      fadeAge: 0,
      fadeDuration: 0.34,
      flyAge: 0,
      flyDuration: tier === 3 ? 0.40 : tier === 2 ? 0.34 : 0.30,
      combo,
      isNull,
      isBoss,
      highFever: Boolean(ev.highFever),
      score: ev.score,
      damage,
      tier,
      beamColor: tier === 3 ? '#ff6b4a' : (ev.highFever ? '#ffe582' : '#ffad42'),
      x1: 200,
      y1: -12,
      arcOffset: (Math.random() < 0.5 ? -1 : 1) * (28 + Math.random() * 44)
    };

    // Fire Step 0 dock pops immediately upon appearing
    for (const p of steps[0].dockPops) onDockPop?.(p);
    cascades.push(item);
  }

  function addIndependentBonus(opts = {}) {
    const {
      x, y, score, damage = 0, isBoss = false, bossMaxHp = 0, highFever = false,
      delay = 0, color = null, glowColor = null, size = null, jumpFromScore = null, onSpawn = null
    } = opts;
    if (delay > 0) {
      delayedBonuses.push({ remaining: delay, opts: { ...opts, delay: 0 } });
      return;
    }
    onSpawn?.();
    const px = Math.max(36, Math.min(334, x ?? 184));
    const py = Math.min(468, y ?? 456);
    // FB-130: When explicit color is passed (e.g. compound cyan #5ceeff), NEVER override with High Fever gold.
    const finalColor = color || (highFever ? '#ffe582' : '#7ef7eb');
    const finalSize = size ?? (isBoss ? 18 : 20);

    // FB-131: Single Perfect Alchemy 5th ball merges purity -> total score in one 2-step upward jump
    if (jumpFromScore && jumpFromScore > 0 && score > jumpFromScore) {
      const targetY = Math.max(412, py - 28);
      const ratio = bossMaxHp > 0 ? Math.abs(damage) / bossMaxHp : 0;
      const tier = 3;
      cascades.push({
        phase: 'steps',
        prefix: '+',
        x: px,
        y: py,
        launchX: px,
        launchY: py,
        steps: [
          {
            wave: 2,
            fromVal: jumpFromScore,
            toVal: jumpFromScore,
            fromX: px,
            fromY: py,
            toX: px,
            toY: py - 6,
            stepRatio: 1,
            isSignFlip: false,
            color: '#7cf0ff',
            duration: 0.38,
            dockPops: []
          },
          {
            wave: 3,
            fromVal: jumpFromScore,
            toVal: score,
            fromX: px,
            fromY: py - 6,
            toX: px,
            toY: targetY,
            stepRatio: Math.max(1.5, score / Math.max(1, jumpFromScore)),
            isSignFlip: false,
            color: finalColor || '#fff5a8',
            duration: 0.52,
            dockPops: []
          }
        ],
        stepIdx: 0,
        stepAge: 0,
        fadeAge: 0,
        fadeDuration: 0.48,
        flyAge: 0,
        flyDuration: 0.42,
        combo: 1,
        isNull: false,
        isBoss,
        highFever: Boolean(highFever),
        score,
        damage,
        tier: ratio >= 0 ? tier : 1,
        beamColor: glowColor || '#ffc83d',
        x1: 200,
        y1: -12,
        arcOffset: (Math.random() < 0.5 ? -1 : 1) * (28 + Math.random() * 44)
      });
      return;
    }

    if (isBoss && damage > 0) {
      addBossDamageSequence({
        x: px,
        y: py,
        text: `+${Math.round(score)}`,
        color: finalColor,
        forceColor: Boolean(color),
        beamColorOverride: glowColor,
        size: finalSize,
        damage,
        bossMaxHp,
        highFever
      });
      return;
    }
    addScorePopup({
      x: px,
      y: py,
      text: `+${Math.round(score)}`,
      color: finalColor,
      glowColor,
      size: finalSize,
      combo: 1
    });
    if (!isBoss && score > 0) {
      onScoreSettle?.(score);
    }
  }

  function addBossDamageSequence({
    x,
    y,
    text,
    color = '#fff2d0',
    forceColor = false,
    beamColorOverride = null,
    size = 14,
    combo = 1,
    damage = 0,
    bossMaxHp = 0,
    highFever = false,
    targetHpRatio = 0.5
  }) {
    if (!damage || damage <= 0) {
      addScorePopup({ x, y, text, color, glowColor: beamColorOverride, size, combo });
      return;
    }

    const ratio = bossMaxHp > 0 ? damage / bossMaxHp : 0;
    const tier = ratio >= 0.08 || (highFever && ratio >= 0.03)
      ? 3
      : ratio >= 0.02
        ? 2
        : 1;

    const holdDuration = tier === 3 ? 0.42 : tier === 2 ? 0.34 : 0.28;
    const flyDuration = tier === 3 ? 0.42 : tier === 2 ? 0.36 : 0.32;
    const beamColor = beamColorOverride || (tier === 3
      ? '#ff6b4a'
      : tier === 2
        ? (highFever ? '#ffe582' : '#ffad42')
        : (highFever ? '#ffe582' : '#ff9166'));

    const hpFrac = Math.max(0.03, Math.min(0.98, Number.isFinite(targetHpRatio) ? targetHpRatio : 0.5));
    const targetX = 14 + hpFrac * 372 + (Math.random() - 0.5) * 8;
    const arcOffset = (Math.random() < 0.5 ? -1 : 1) * (28 + Math.random() * 44);

    bossSeqs.push({
      phase: 'hold',
      x,
      y: Math.min(500, y),
      launchX: x,
      launchY: Math.min(500, y),
      x1: targetX,
      y1: -12,
      arcOffset,
      text: text || `-${Math.round(damage)}`,
      color: (!forceColor && tier === 3) ? '#fff3b8' : color,
      beamColor,
      size: size + Math.min(8, Math.max(0, combo - 1) * 1.4) + (tier - 1) * 2.2,
      damage,
      tier,
      age: 0,
      holdDuration,
      flyDuration
    });
  }

  function addBossBeam({ x, y, damage, color = '#ffae5c', bossMaxHp = 0, highFever = false }) {
    addBossDamageSequence({
      x,
      y,
      text: `+${Math.round(damage)}`,
      color,
      damage,
      bossMaxHp,
      highFever
    });
  }

  function update(dt) {
    furnacePulse = Math.max(0, furnacePulse - dt * 4.2);
    if (heavyFurnaceHold > 0) heavyFurnaceHold = Math.max(0, heavyFurnaceHold - dt);
    burstFlash = Math.max(0, burstFlash - dt * 2.2);
    jackpotFlash = Math.max(0, jackpotFlash - dt * 2.1);
    for (let i = delayedBonuses.length - 1; i >= 0; i--) {
      delayedBonuses[i].remaining -= dt;
      if (delayedBonuses[i].remaining <= 0) {
        const { opts } = delayedBonuses.splice(i, 1)[0];
        addIndependentBonus(opts);
      }
    }
    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - dt);
      if (shakeTime === 0) shakeAmp = 0;
    }
    if (nudgeShakeTime > 0) {
      nudgeShakeTime = Math.max(0, nudgeShakeTime - dt);
    }

    for (let i = popups.length - 1; i >= 0; i--) {
      popups[i].age += dt;
      popups[i].y -= dt * 44;
      if (popups[i].age >= popups[i].duration) popups.splice(i, 1);
    }

    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      rp.age += dt;
      if (rp.age >= rp.duration) ripples.splice(i, 1);
    }

    for (let i = suctions.length - 1; i >= 0; i--) {
      suctions[i].age += dt;
      if (suctions[i].age >= suctions[i].duration) suctions.splice(i, 1);
    }

    for (let i = pinBursts.length - 1; i >= 0; i--) {
      pinBursts[i].age += dt;
      if (pinBursts[i].age >= pinBursts[i].duration) pinBursts.splice(i, 1);
    }

    for (let i = smokePuffs.length - 1; i >= 0; i--) {
      const sp = smokePuffs[i];
      sp.age += dt;
      if (sp.age >= sp.duration) {
        smokePuffs.splice(i, 1);
        continue;
      }
      const damp = Math.exp(-sp.drag * dt);
      sp.vx *= damp;
      sp.vy = sp.vy * damp + sp.gravity * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
    }

    for (let i = sparks.length - 1; i >= 0; i--) {
      const sk = sparks[i];
      sk.age += dt;
      if (sk.age >= sk.duration) {
        sparks.splice(i, 1);
        continue;
      }
      sk.vy += sk.gravity * dt;
      sk.x += sk.vx * dt;
      sk.y += sk.vy * dt;
    }

    for (let i = jackpotPillars.length - 1; i >= 0; i--) {
      jackpotPillars[i].age += dt;
      if (jackpotPillars[i].age >= jackpotPillars[i].duration) jackpotPillars.splice(i, 1);
    }

    for (let i = beams.length - 1; i >= 0; i--) {
      const bm = beams[i];
      if (bm.delay > 0) {
        bm.delay -= dt;
        continue;
      }
      bm.age += dt;
      if (bm.age >= bm.duration) {
        if (onBossBeamHit) onBossBeamHit(bm.damage, bm.tier || 1);
        beams.splice(i, 1);
      }
    }

    for (let i = cascades.length - 1; i >= 0; i--) {
      const cs = cascades[i];
      if (cs.phase === 'steps') {
        cs.stepAge += dt;
        const curStep = cs.steps[cs.stepIdx];
        const moveDur = Math.max(0.01, curStep.duration * 0.65);
        const uMove = Math.min(1, cs.stepAge / moveDur);
        const easeMove = 1 - Math.pow(1 - uMove, 3);
        const hopArc = curStep.wave >= 2 ? -Math.sin(uMove * Math.PI) * 4.5 : 0;
        cs.x = curStep.fromX + (curStep.toX - curStep.fromX) * easeMove;
        cs.y = curStep.fromY + (curStep.toY - curStep.fromY) * easeMove + hopArc;
        if (cs.stepAge >= curStep.duration) {
          cs.x = curStep.toX;
          cs.y = curStep.toY;
          if (cs.stepIdx + 1 < cs.steps.length) {
            cs.stepIdx += 1;
            cs.stepAge = 0;
            const nextStep = cs.steps[cs.stepIdx];
            onCascadeHop?.({
              wave: nextStep.wave,
              stepRatio: nextStep.stepRatio,
              isSignFlip: nextStep.isSignFlip,
              highFever: cs.highFever
            });
            for (const p of nextStep.dockPops) onDockPop?.(p);
          } else {
            // All cascade waves settled on final score!
            if (cs.isBoss && cs.damage !== 0) {
              // FB-053: Both positive damage AND negative forbidden_stone heal launch an arc beam to Boss HP bar
              cs.phase = 'fly';
              cs.flyAge = 0;
              cs.launchX = cs.x;
              cs.launchY = cs.y;
              const isHeal = cs.damage < 0;
              if (isHeal) cs.beamColor = '#d95cf0';
              const targetRatio = reserveBossBeamTarget ? reserveBossBeamTarget(cs.damage) : 0.5;
              cs.x1 = 14 + targetRatio * 372;
              if (isHeal) {
                ripples.push({ x: cs.launchX, y: cs.launchY, r: 6, maxR: 36, color: '#d95cf0', age: 0, duration: 0.30 });
              } else if (cs.tier === 2) {
                ripples.push({ x: cs.launchX, y: cs.launchY, r: 6, maxR: 34, color: cs.beamColor, age: 0, duration: 0.28 });
              } else if (cs.tier >= 3) {
                ripples.push({ x: cs.launchX, y: cs.launchY, r: 8, maxR: 54, color: '#ff5242', age: 0, duration: 0.34 });
                ripples.push({ x: cs.launchX, y: cs.launchY, r: 5, maxR: 34, color: '#ffe582', age: 0, duration: 0.26 });
                triggerShake(0.16, 2.6);
              }
            } else {
              if (!cs.isBoss && !cs.isNull) {
                onScoreSettle?.(cs.score);
              }
              cs.phase = 'fade';
              cs.fadeAge = 0;
            }
          }
        }
      } else if (cs.phase === 'fade') {
        cs.fadeAge += dt;
        cs.y -= dt * 36;
        if (cs.fadeAge >= cs.fadeDuration) {
          cascades.splice(i, 1);
        }
      } else if (cs.phase === 'fly') {
        cs.flyAge += dt;
        if (cs.flyAge >= cs.flyDuration) {
          onBossBeamHit?.(cs.damage, cs.tier);
          cascades.splice(i, 1);
        }
      }
    }

    for (let i = bossSeqs.length - 1; i >= 0; i--) {
      const sq = bossSeqs[i];
      sq.age += dt;
      if (sq.phase === 'hold') {
        sq.y -= dt * 34;
        if (sq.age >= sq.holdDuration) {
          sq.phase = 'fly';
          sq.age = 0;
          sq.launchX = sq.x;
          sq.launchY = sq.y;
          if (sq.tier === 2) {
            ripples.push({ x: sq.launchX, y: sq.launchY, r: 6, maxR: 34, color: sq.beamColor, age: 0, duration: 0.28 });
          } else if (sq.tier >= 3) {
            ripples.push({ x: sq.launchX, y: sq.launchY, r: 8, maxR: 54, color: '#ff5242', age: 0, duration: 0.34 });
            ripples.push({ x: sq.launchX, y: sq.launchY, r: 5, maxR: 34, color: '#ffe582', age: 0, duration: 0.26 });
            triggerShake(0.16, 2.6);
          }
        }
      } else if (sq.phase === 'fly') {
        if (sq.age >= sq.flyDuration) {
          if (onBossBeamHit) onBossBeamHit(sq.damage, sq.tier);
          bossSeqs.splice(i, 1);
        }
      }
    }
  }

  function evalQuadBezier(x0, y0, cx, cy, x1, y1, t) {
    const inv = 1 - t;
    return {
      x: inv * inv * x0 + 2 * inv * t * cx + t * t * x1,
      y: inv * inv * y0 + 2 * inv * t * cy + t * t * y1
    };
  }

  function drawBeamBody(c, x0, y0, x1, y1, u, color, tier, arcOffset = 0) {
    const ease = u * u * (3 - 2 * u);
    const tailLen = tier === 3 ? 0.28 : tier === 2 ? 0.22 : 0.15;
    const width = tier === 3 ? 9 : tier === 2 ? 5.5 : 3;
    const headR = tier === 3 ? 9.5 : tier === 2 ? 6.5 : 4;

    const tStart = Math.max(0, ease - tailLen);
    const tEnd = ease;
    const midX = (x0 + x1) * 0.5 + arcOffset;
    const midY = (y0 + y1) * 0.5;
    const segs = 8;

    const traceCurve = () => {
      c.beginPath();
      for (let i = 0; i <= segs; i++) {
        const pt = evalQuadBezier(x0, y0, midX, midY, x1, y1, tStart + ((tEnd - tStart) * i) / segs);
        if (i === 0) c.moveTo(pt.x, pt.y);
        else c.lineTo(pt.x, pt.y);
      }
    };

    const head = evalQuadBezier(x0, y0, midX, midY, x1, y1, tEnd);

    c.save();
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.strokeStyle = color;
    c.lineWidth = width;
    c.shadowColor = color;
    c.shadowBlur = tier === 3 ? 18 : tier === 2 ? 12 : 8;
    traceCurve();
    c.stroke();

    if (tier >= 2) {
      c.shadowBlur = 0;
      c.strokeStyle = '#fff9df';
      c.lineWidth = tier === 3 ? 3.5 : 2.2;
      traceCurve();
      c.stroke();
    }

    c.fillStyle = tier === 3 ? '#ffffff' : '#fff8dc';
    c.shadowColor = color;
    c.shadowBlur = tier === 3 ? 16 : 8;
    c.beginPath();
    c.arc(head.x, head.y, headR, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  function draw(c) {
    if (burstFlash > 0) {
      c.save();
      c.fillStyle = `rgba(227, 74, 95, ${(burstFlash * 0.35).toFixed(3)})`;
      c.fillRect(0, 0, 400, 560);
      c.restore();
    }
    if (jackpotFlash > 0) {
      c.save();
      c.fillStyle = `rgba(255, 224, 118, ${(jackpotFlash * 0.34).toFixed(3)})`;
      c.fillRect(0, 0, 400, 560);
      c.restore();
    }

    // FB-121: Slot-width upward golden light pillars for 50 / 100 jackpots
    for (const jp of jackpotPillars) {
      const u = Math.min(1, jp.age / jp.duration);
      const easeOut = 1 - Math.pow(1 - u, 3);
      const h = jp.maxH * (0.28 + 0.72 * easeOut);
      const topY = jp.bottomY - h;
      const w = Math.max(8, jp.right - jp.left);
      const alpha = u < 0.2 ? (u / 0.2) : Math.max(0, 1 - (u - 0.2) / 0.8);
      c.save();
      c.globalAlpha = alpha;
      const pg = c.createLinearGradient(0, jp.bottomY, 0, topY);
      if (jp.isTop100) {
        pg.addColorStop(0, 'rgba(255, 248, 198, 0.92)');
        pg.addColorStop(0.32, 'rgba(246, 196, 83, 0.65)');
        pg.addColorStop(0.75, 'rgba(255, 190, 60, 0.24)');
        pg.addColorStop(1, 'rgba(255, 235, 150, 0)');
      } else {
        pg.addColorStop(0, 'rgba(255, 242, 178, 0.76)');
        pg.addColorStop(0.4, 'rgba(246, 196, 83, 0.44)');
        pg.addColorStop(1, 'rgba(246, 196, 83, 0)');
      }
      c.fillStyle = pg;
      c.fillRect(jp.left + 1, topY, w - 2, h);

      // Bright inner white-gold core column (FB-127)
      const coreW = Math.max(4, (w - 4) * 0.56);
      const coreX = jp.left + (w - coreW) * 0.5;
      const cg = c.createLinearGradient(0, jp.bottomY, 0, topY + h * 0.22);
      cg.addColorStop(0, jp.isTop100 ? 'rgba(255, 255, 245, 0.96)' : 'rgba(255, 252, 225, 0.80)');
      cg.addColorStop(0.55, jp.isTop100 ? 'rgba(255, 232, 138, 0.45)' : 'rgba(255, 224, 128, 0.26)');
      cg.addColorStop(1, 'rgba(255, 248, 200, 0)');
      c.fillStyle = cg;
      c.fillRect(coreX, topY + h * 0.22, coreW, h * 0.78);

      // Brief white slot-mouth flash burst
      if (u < 0.32) {
        const fu = 1 - u / 0.32;
        c.fillStyle = `rgba(255, 255, 240, ${(fu * (jp.isTop100 ? 0.92 : 0.7)).toFixed(3)})`;
        c.fillRect(jp.left + 1, jp.bottomY - 56, w - 2, 56);
      }

      // Bright side edge beams
      const eg = c.createLinearGradient(0, jp.bottomY, 0, topY);
      eg.addColorStop(0, jp.isTop100 ? 'rgba(255, 255, 235, 0.95)' : 'rgba(255, 244, 188, 0.78)');
      eg.addColorStop(1, 'rgba(255, 244, 188, 0)');
      c.fillStyle = eg;
      c.fillRect(jp.left + 1, topY, 2.2, h);
      c.fillRect(jp.right - 3.2, topY, 2.2, h);
      c.restore();
    }

    // Option B: Unified composite cloud smoke puffs (FB-128 higher-contrast black smoke + warm ember tint)
    const SMOKE_PALETTES = {
      black: { core: '42, 36, 34', rim: '142, 130, 122' },
      steam: { core: '240, 250, 255', rim: '156, 200, 220' },
      ice: { core: '216, 247, 255', rim: '128, 220, 255' }
    };
    for (const sp of smokePuffs) {
      const u = Math.min(1, sp.age / sp.duration);
      const easeOut = 1 - Math.pow(1 - u, 2);
      const r = sp.r0 + (sp.r1 - sp.r0) * easeOut;
      const a = sp.alpha * Math.max(0, 1 - u * u);
      const pal = SMOKE_PALETTES[sp.palette] || SMOKE_PALETTES.steam;
      c.save();
      c.translate(sp.x, sp.y);
      c.rotate(sp.rot);
      for (let i = 0; i < sp.lobes.length; i++) {
        const lb = sp.lobes[i];
        const lr = r * lb.sr;
        c.fillStyle = `rgba(${pal.rim}, ${(a * 0.58).toFixed(3)})`;
        c.beginPath();
        c.arc(lb.ox * r, lb.oy * r, lr * 1.15, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = `rgba(${pal.core}, ${(a * 0.82).toFixed(3)})`;
        c.beginPath();
        c.arc(lb.ox * r, lb.oy * r, lr * 0.84, 0, Math.PI * 2);
        c.fill();
      }
      if (sp.palette === 'black' && u < 0.32) {
        const ea = (1 - u / 0.32) * 0.32;
        c.fillStyle = `rgba(255, 138, 48, ${ea.toFixed(3)})`;
        c.beginPath();
        c.arc(0, 0, r * 0.42, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }

    // Sparks, diamond ice shards, anvil rays & jackpot glitters
    for (const sk of sparks) {
      const u = Math.min(1, sk.age / sk.duration);
      const a = Math.max(0, 1 - u);
      c.save();
      c.globalAlpha = a;
      c.fillStyle = sk.color;
      c.strokeStyle = sk.color;
      if (sk.shape === 'diamond') {
        const s = sk.size * (1 - u * 0.35);
        c.translate(sk.x, sk.y);
        c.rotate(Math.PI * 0.25);
        c.fillRect(-s * 0.5, -s * 0.5, s, s);
      } else if (sk.shape === 'ray') {
        c.lineWidth = Math.max(1, sk.size * 0.7 * (1 - u * 0.4));
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(sk.x, sk.y);
        c.lineTo(sk.x - sk.vx * 0.045, sk.y - sk.vy * 0.045);
        c.stroke();
      } else {
        c.beginPath();
        c.arc(sk.x, sk.y, sk.size * (1 - u * 0.4), 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }

    for (const rp of ripples) {
      const u = rp.age / rp.duration;
      const r = rp.r + (rp.maxR - rp.r) * (1 - Math.pow(1 - u, 2));
      c.save();
      c.globalAlpha = 1 - u;
      c.strokeStyle = rp.color;
      c.lineWidth = 2.6 * (1 - u * 0.6);
      c.beginPath();
      c.arc(rp.x, rp.y, r, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }

    // Inward-spiraling vortex light beams drawn into furnace core (no concentric rings)
    for (const sc of suctions) {
      const u = Math.min(1, sc.age / sc.duration);
      const easeIn = u * u;
      c.save();
      c.lineCap = 'round';
      c.lineJoin = 'round';

      const segs = 10;
      for (const bm of sc.beams) {
        const headT = Math.min(1, easeIn * 1.08);
        const tailT = Math.max(0, headT - bm.arcSpan * (1 - u * 0.28));
        if (headT <= tailT) continue;

        const traceSpiral = () => {
          c.beginPath();
          for (let i = 0; i <= segs; i++) {
            const t = tailT + ((headT - tailT) * i) / segs;
            const r = bm.startR * (1 - t) + 2.5 * t;
            const ang = bm.angle + t * bm.twist;
            const px = sc.x + Math.cos(ang) * r;
            const py = sc.y + Math.sin(ang) * r;
            if (i === 0) c.moveTo(px, py);
            else c.lineTo(px, py);
          }
        };

        const alpha = Math.sin(Math.min(1, u * 1.05) * Math.PI * 0.92);
        c.globalAlpha = Math.max(0, alpha * 0.9);
        c.strokeStyle = sc.color;
        c.shadowColor = sc.color;
        c.shadowBlur = 10;
        c.lineWidth = 3.2 * (1 - u * 0.35);
        traceSpiral();
        c.stroke();

        // Thin bright filament core
        c.shadowBlur = 0;
        c.globalAlpha = Math.max(0, alpha * 0.85);
        c.strokeStyle = '#fff7df';
        c.lineWidth = 1.25 * (1 - u * 0.3);
        traceSpiral();
        c.stroke();
      }

      // Compact bright implosion flash at core
      if (u > 0.62) {
        const fu = (u - 0.62) / 0.38;
        c.globalAlpha = Math.sin(fu * Math.PI) * 0.88;
        c.fillStyle = '#fff7df';
        c.beginPath();
        c.arc(sc.x, sc.y, 9.5 * (1 - fu * 0.5), 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }

    // Radial element pin hit bursts (FB-027, shrunk by 1/3)
    for (const pb of pinBursts) {
      const u = Math.min(1, pb.age / pb.duration);
      const easeOut = 1 - Math.pow(1 - u, 2.2);
      c.save();
      c.lineCap = 'round';
      c.shadowColor = pb.color;
      c.shadowBlur = 7;
      for (const ray of pb.rays) {
        const rIn = ray.innerR + (ray.outerR * 0.52 - ray.innerR) * easeOut;
        const rOut = ray.innerR + (ray.outerR - ray.innerR) * easeOut;
        c.globalAlpha = 1 - u;
        c.strokeStyle = pb.color;
        c.lineWidth = 2.1 * (1 - u * 0.5);
        c.beginPath();
        c.moveTo(pb.x + Math.cos(ray.angle) * rIn, pb.y + Math.sin(ray.angle) * rIn);
        c.lineTo(pb.x + Math.cos(ray.angle) * rOut, pb.y + Math.sin(ray.angle) * rOut);
        c.stroke();
      }
      // Core flash dot
      c.globalAlpha = (1 - u) * 0.95;
      c.fillStyle = '#fffaf0';
      c.beginPath();
      c.arc(pb.x, pb.y, 4.4 * (1 - u * 0.65), 0, Math.PI * 2);
      c.fill();
      c.restore();
    }

    for (const bm of beams) {
      if (bm.delay > 0) continue;
      const u = bm.age / bm.duration;
      drawBeamBody(c, bm.x0, bm.y0, bm.x1, bm.y1, u, bm.color, bm.tier || 1);
    }

    for (const sq of bossSeqs) {
      if (sq.phase === 'hold') {
        const u = Math.min(1, sq.age / sq.holdDuration);
        const popScale = u < 0.25 ? 0.65 + (u / 0.25) * 0.55 : 1.2 - Math.min(0.2, (u - 0.25) * 0.35);
        c.save();
        c.translate(sq.x, sq.y);
        c.scale(popScale, popScale);
        c.font = `900 ${sq.size.toFixed(1)}px "Segoe UI", "Noto Sans TC", sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        if (sq.tier >= 2) {
          c.shadowColor = sq.beamColor;
          c.shadowBlur = sq.tier === 3 ? 14 : 8;
        }
        c.lineWidth = sq.tier === 3 ? 4.2 : 3.5;
        c.strokeStyle = '#18100a';
        c.strokeText(sq.text, 0, 0);
        c.fillStyle = sq.color;
        c.fillText(sq.text, 0, 0);
        c.restore();
      } else if (sq.phase === 'fly') {
        const u = Math.min(1, sq.age / sq.flyDuration);
        drawBeamBody(c, sq.launchX, sq.launchY, sq.x1, sq.y1, u, sq.beamColor, sq.tier, sq.arcOffset || 0);
        if (u < 0.35) {
          const nu = u / 0.35;
          c.save();
          c.globalAlpha = 1 - nu;
          c.translate(sq.launchX, sq.launchY);
          c.scale(1 - nu * 0.55, 1 - nu * 0.55);
          c.font = `900 ${sq.size.toFixed(1)}px "Segoe UI", "Noto Sans TC", sans-serif`;
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.lineWidth = 3.2;
          c.strokeStyle = '#18100a';
          c.strokeText(sq.text, 0, 0);
          c.fillStyle = sq.color;
          c.fillText(sq.text, 0, 0);
          c.restore();
        }
      }
    }

    for (const cs of cascades) {
      const step = cs.steps[Math.min(cs.stepIdx, cs.steps.length - 1)];
      if (cs.phase === 'steps' || cs.phase === 'fade') {
        const uStep = Math.min(1, cs.stepAge / Math.max(0.01, step.duration));
        const ease = 1 - Math.pow(1 - uStep, 3);
        const dispVal = cs.phase === 'fade'
          ? step.toVal
          : step.fromVal + (step.toVal - step.fromVal) * ease;
        const fontPx = computeScoreFontPx(dispVal, step.wave, step.stepRatio, step.isSignFlip);
        // Snappy pop overshoot on each jump arrival
        const popScale = cs.phase === 'steps' && uStep < 0.32
          ? 0.85 + Math.sin((uStep / 0.32) * Math.PI * 0.72) * 0.33
          : 1.0;
        const alpha = cs.phase === 'fade' ? Math.max(0, 1 - cs.fadeAge / cs.fadeDuration) : 1;
        const label = formatScoreText(dispVal, cs.combo, cs.isNull, step.wave === 1, cs.prefix || '');

        c.save();
        c.globalAlpha = alpha;
        c.translate(cs.x, cs.y);
        c.scale(popScale, popScale);
        c.font = `900 ${fontPx.toFixed(1)}px "Segoe UI", "Noto Sans TC", sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        if (step.wave >= 3 || step.isSignFlip) {
          c.shadowColor = step.isSignFlip ? '#ff4da6' : '#f5c84c';
          c.shadowBlur = 12;
        }
        c.lineWidth = step.wave >= 3 ? 4.0 : 3.4;
        c.strokeStyle = '#18100a';
        c.strokeText(label, 0, 0);
        c.fillStyle = step.color;
        c.fillText(label, 0, 0);
        c.restore();
      } else if (cs.phase === 'fly') {
        const u = Math.min(1, cs.flyAge / cs.flyDuration);
        drawBeamBody(c, cs.launchX, cs.launchY, cs.x1, cs.y1, u, cs.beamColor, cs.tier, cs.arcOffset || 0);
        if (u < 0.35) {
          const nu = u / 0.35;
          const fontPx = computeScoreFontPx(step.toVal, step.wave, step.stepRatio, step.isSignFlip);
          const label = formatScoreText(step.toVal, cs.combo, cs.isNull, step.wave === 1, cs.prefix || '');
          c.save();
          c.globalAlpha = 1 - nu;
          c.translate(cs.launchX, cs.launchY);
          c.scale(1 - nu * 0.55, 1 - nu * 0.55);
          c.font = `900 ${fontPx.toFixed(1)}px "Segoe UI", "Noto Sans TC", sans-serif`;
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.lineWidth = 3.2;
          c.strokeStyle = '#18100a';
          c.strokeText(label, 0, 0);
          c.fillStyle = step.color;
          c.fillText(label, 0, 0);
          c.restore();
        }
      }
    }

    for (const p of popups) {
      const u = p.age / p.duration;
      c.save();
      c.globalAlpha = u < 0.7 ? 1 : Math.max(0, (1 - u) / 0.3);
      c.font = `900 ${p.size.toFixed(1)}px "Segoe UI", "Noto Sans TC", sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      if (p.glowColor) {
        c.shadowColor = p.glowColor;
        c.shadowBlur = 11;
      }
      c.lineWidth = 3.5;
      c.strokeStyle = '#18100a';
      c.strokeText(p.text, p.x, p.y);
      c.fillStyle = p.color;
      c.fillText(p.text, p.x, p.y);
      c.restore();
    }
  }

  function clear() {
    popups.length = 0;
    ripples.length = 0;
    suctions.length = 0;
    pinBursts.length = 0;
    beams.length = 0;
    bossSeqs.length = 0;
    cascades.length = 0;
    delayedBonuses.length = 0;
    smokePuffs.length = 0;
    sparks.length = 0;
    jackpotPillars.length = 0;
    ambientSmokeAccum = 0;
    furnacePulse = 0;
    heavyFurnaceHold = 0;
    shakeTime = 0;
    shakeAmp = 0;
    nudgeShakeTime = 0;
    burstFlash = 0;
    jackpotFlash = 0;
  }

  return {
    addScorePopup,
    addSlotScoreCascade,
    addFurnaceRipple,
    addElementPinBurst,
    addBurstEffect,
    addSteamJetPuff,
    addIceSplitFx,
    addSmokePuff,
    addFlintIgniteFx,
    addForgedSpark,
    emitAmbientSmoke,
    addJackpotEffect,
    addIndependentBonus,
    addBossDamageSequence,
    addBossBeam,
    addNudgeShake,
    triggerShake,
    update,
    draw,
    clear,
    getActiveEffectCounts: () => ({ suctions: suctions.length, pinBursts: pinBursts.length }),
    hasPendingScoreSettlement: () =>
      cascades.some((c) => c.phase === 'steps' || c.phase === 'fly') ||
      delayedBonuses.length > 0 ||
      bossSeqs.length > 0 ||
      beams.length > 0 ||
      heavyFurnaceHold > 0,
    getLastPinBurstMaxR: () => {
      if (!pinBursts.length) return 0;
      const last = pinBursts[pinBursts.length - 1];
      return Math.max(0, ...last.rays.map((r) => r.outerR));
    },
    getLastSuctionBeamCount: () => {
      if (!suctions.length) return 0;
      return suctions[suctions.length - 1].beams?.length || 0;
    },
    getFurnacePulse: () => furnacePulse,
    getShakeOffset: () => {
      let sx = 0;
      let sy = 0;
      if (shakeTime > 0) {
        const decay = shakeTime / shakeDuration;
        sx += (Math.random() - 0.5) * 2 * shakeAmp * decay;
        sy += (Math.random() - 0.5) * 2 * shakeAmp * decay;
      }
      if (nudgeShakeTime > 0) {
        const u = 1 - nudgeShakeTime / nudgeShakeDuration;
        const env = 1 - u;
        sx += Math.sin((u + 0.08) * Math.PI * 1.45) * nudgeShakeX * env;
        sy += Math.max(0, Math.sin((u + 0.12) * Math.PI) * env) * nudgeShakeY;
      }
      return { x: sx, y: sy };
    }
  };
}
