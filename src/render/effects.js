/**
 * Visual effects manager: floating score popups, furnace ripples,
 * burst flash + screen shake, and Boss upward energy beam projectiles.
 */
export function createEffects({ onBossBeamHit = null } = {}) {
  const popups = [];
  const ripples = [];
  const beams = [];
  let furnacePulse = 0;
  let shakeTime = 0;
  let shakeAmp = 0;
  let burstFlash = 0;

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
    shakeTime = 0.28;
    shakeAmp = 4.2;
    burstFlash = 0.45;
  }

  function addBossBeam({ x, y, damage, color = '#ffae5c', delay = 0.24 }) {
    if (!damage || damage <= 0) return;
    beams.push({
      x0: x,
      y0: Math.min(500, y),
      x1: 195 + (Math.random() - 0.5) * 80,
      y1: -10,
      damage,
      color,
      delay,
      age: 0,
      duration: 0.36
    });
  }

  function update(dt) {
    furnacePulse = Math.max(0, furnacePulse - dt * 4.2);
    burstFlash = Math.max(0, burstFlash - dt * 2.2);
    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);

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
        if (onBossBeamHit) onBossBeamHit(bm.damage);
        beams.splice(i, 1);
      }
    }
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
      const ease = u * u * (3 - 2 * u);
      const bx = bm.x0 + (bm.x1 - bm.x0) * ease;
      const by = bm.y0 + (bm.y1 - bm.y0) * ease;
      const tx = bm.x0 + (bm.x1 - bm.x0) * Math.max(0, ease - 0.16);
      const ty = bm.y0 + (bm.y1 - bm.y0) * Math.max(0, ease - 0.16);

      c.save();
      c.strokeStyle = bm.color;
      c.lineWidth = 4;
      c.lineCap = 'round';
      c.shadowColor = bm.color;
      c.shadowBlur = 10;
      c.beginPath();
      c.moveTo(tx, ty);
      c.lineTo(bx, by);
      c.stroke();

      c.fillStyle = '#fff8dc';
      c.beginPath();
      c.arc(bx, by, 4.5, 0, Math.PI * 2);
      c.fill();
      c.restore();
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
    furnacePulse = 0;
    shakeTime = 0;
    burstFlash = 0;
  }

  return {
    addScorePopup,
    addFurnaceRipple,
    addBurstEffect,
    addBossBeam,
    update,
    draw,
    clear,
    getFurnacePulse: () => furnacePulse,
    getShakeOffset: () => {
      if (shakeTime <= 0) return { x: 0, y: 0 };
      const decay = shakeTime / 0.28;
      return {
        x: (Math.random() - 0.5) * 2 * shakeAmp * decay,
        y: (Math.random() - 0.5) * 2 * shakeAmp * decay
      };
    }
  };
}
