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

export function formatScoreText(val, combo = 1, isNull = false, showCombo = true) {
  if (isNull || val === 0) return '0';
  const rounded = Math.round(val);
  const base = rounded < 0 ? `-${Math.abs(rounded)}` : String(rounded);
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

  function addScorePopup({ x, y, text, color = '#fff2d0', size = 14, combo = 1 }) {
    popups.push({
      x,
      y: Math.min(502, y),
      text,
      color,
      size: size + Math.min(8, Math.max(0, combo - 1) * 1.4),
      age: 0,
      duration: 0.78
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

  function addSteamJetPuff(x, y) {
    ripples.push({ x, y: y - 4, r: 5, maxR: 34, color: '#d6f5ff', age: 0, duration: 0.3 });
    ripples.push({ x, y: y - 10, r: 3, maxR: 22, color: '#ffffff', age: 0, duration: 0.24 });
  }

  function addIceSplitFx(x, y) {
    ripples.push({ x, y, r: 4, maxR: 28, color: '#9ee8ff', age: 0, duration: 0.26 });
    ripples.push({ x, y, r: 2, maxR: 16, color: '#ffffff', age: 0, duration: 0.2 });
  }

  function addJackpotEffect(x, y, isHighJackpot = false) {
    const px = Math.max(24, Math.min(346, x ?? 184));
    const py = Math.min(502, y ?? 496);
    if (isHighJackpot) {
      ripples.push({ x: px, y: py, r: 10, maxR: 74, color: '#ffe582', age: 0, duration: 0.48 });
      ripples.push({ x: px, y: py, r: 6, maxR: 48, color: '#fff8de', age: 0, duration: 0.34 });
      triggerShake(0.26, 4.0);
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

  function addIndependentBonus({ x, y, score, damage = 0, isBoss = false, bossMaxHp = 0, highFever = false }) {
    const px = Math.max(36, Math.min(334, x ?? 184));
    const py = Math.min(468, y ?? 456);
    if (isBoss && damage > 0) {
      addBossDamageSequence({
        x: px,
        y: py,
        text: `+${Math.round(score)}`,
        color: highFever ? '#ffe582' : '#7ef7eb',
        size: 16,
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
      color: highFever ? '#ffe582' : '#7ef7eb',
      size: 17,
      combo: 2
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
    size = 14,
    combo = 1,
    damage = 0,
    bossMaxHp = 0,
    highFever = false,
    targetHpRatio = 0.5
  }) {
    if (!damage || damage <= 0) {
      addScorePopup({ x, y, text, color, size, combo });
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
    const beamColor = tier === 3
      ? '#ff6b4a'
      : tier === 2
        ? (highFever ? '#ffe582' : '#ffad42')
        : (highFever ? '#ffe582' : '#ff9166');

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
      color: tier === 3 ? '#fff3b8' : color,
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
        const label = formatScoreText(dispVal, cs.combo, cs.isNull, step.wave === 1);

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
          const label = formatScoreText(step.toVal, cs.combo, cs.isNull, step.wave === 1);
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
    furnacePulse = 0;
    heavyFurnaceHold = 0;
    shakeTime = 0;
    shakeAmp = 0;
    nudgeShakeTime = 0;
    burstFlash = 0;
  }

  return {
    addScorePopup,
    addSlotScoreCascade,
    addFurnaceRipple,
    addElementPinBurst,
    addBurstEffect,
    addSteamJetPuff,
    addIceSplitFx,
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
