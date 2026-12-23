/**
 * Visual effects manager: floating score popups, furnace ripples,
 * burst flash + screen shake, and Boss popup-launched tiered energy beams.
 */
export function createEffects({ onBossBeamHit = null } = {}) {
  const popups = [];
  const ripples = [];
  const beams = [];
  const bossSeqs = [];
  let furnacePulse = 0;
  let shakeTime = 0;
  let shakeAmp = 0;
  let shakeDuration = 0.28;
  let burstFlash = 0;

  function triggerShake(duration, amp) {
    if (amp >= shakeAmp || shakeTime <= 0) {
      shakeDuration = Math.max(0.08, duration);
      shakeTime = Math.max(shakeTime, duration);
      shakeAmp = Math.max(shakeAmp, amp);
    }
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

  function addFurnaceRipple(x, y, color = '#ffbe5c') {
    ripples.push({ x, y, r: 10, maxR: 48, color, age: 0, duration: 0.42 });
    furnacePulse = 1.0;
  }

  function addBurstEffect(x, y) {
    ripples.push({ x, y, r: 12, maxR: 72, color: '#ff4f6a', age: 0, duration: 0.5 });
    triggerShake(0.28, 4.2);
    burstFlash = 0.45;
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
    highFever = false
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

    bossSeqs.push({
      phase: 'hold',
      x,
      y: Math.min(500, y),
      launchX: x,
      launchY: Math.min(500, y),
      x1: 195 + (Math.random() - 0.5) * 70,
      y1: -12,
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
    burstFlash = Math.max(0, burstFlash - dt * 2.2);
    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - dt);
      if (shakeTime === 0) shakeAmp = 0;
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

  function drawBeamBody(c, x0, y0, x1, y1, u, color, tier) {
    const ease = u * u * (3 - 2 * u);
    const tailLen = tier === 3 ? 0.28 : tier === 2 ? 0.22 : 0.15;
    const width = tier === 3 ? 9 : tier === 2 ? 5.5 : 3;
    const headR = tier === 3 ? 9.5 : tier === 2 ? 6.5 : 4;

    const bx = x0 + (x1 - x0) * ease;
    const by = y0 + (y1 - y0) * ease;
    const tx = x0 + (x1 - x0) * Math.max(0, ease - tailLen);
    const ty = y0 + (y1 - y0) * Math.max(0, ease - tailLen);

    c.save();
    c.lineCap = 'round';
    c.strokeStyle = color;
    c.lineWidth = width;
    c.shadowColor = color;
    c.shadowBlur = tier === 3 ? 18 : tier === 2 ? 12 : 8;
    c.beginPath();
    c.moveTo(tx, ty);
    c.lineTo(bx, by);
    c.stroke();

    if (tier >= 2) {
      c.shadowBlur = 0;
      c.strokeStyle = '#fff9df';
      c.lineWidth = tier === 3 ? 3.5 : 2.2;
      c.beginPath();
      c.moveTo(tx, ty);
      c.lineTo(bx, by);
      c.stroke();
    }

    c.fillStyle = tier === 3 ? '#ffffff' : '#fff8dc';
    c.shadowColor = color;
    c.shadowBlur = tier === 3 ? 16 : 8;
    c.beginPath();
    c.arc(bx, by, headR, 0, Math.PI * 2);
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
        drawBeamBody(c, sq.launchX, sq.launchY, sq.x1, sq.y1, u, sq.beamColor, sq.tier);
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
    beams.length = 0;
    bossSeqs.length = 0;
    furnacePulse = 0;
    shakeTime = 0;
    shakeAmp = 0;
    burstFlash = 0;
  }

  return {
    addScorePopup,
    addFurnaceRipple,
    addBurstEffect,
    addBossDamageSequence,
    addBossBeam,
    update,
    draw,
    clear,
    getFurnacePulse: () => furnacePulse,
    getShakeOffset: () => {
      if (shakeTime <= 0) return { x: 0, y: 0 };
      const decay = shakeTime / shakeDuration;
      return {
        x: (Math.random() - 0.5) * 2 * shakeAmp * decay,
        y: (Math.random() - 0.5) * 2 * shakeAmp * decay
      };
    }
  };
}
