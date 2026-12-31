/**
 * Offscreen-cached steampunk brass board renderer + dynamic frame painter.
 * Strictly read-only with respect to simulation & rules state.
 * Logical physics space remains 400 x 560; visual viewport crops outer void
 * to x=[8..390], y=[12..552] so mobile screens (e.g. iPhone 17 PWA) achieve edge-to-edge fit.
 */
export const BOARD_VIEW = Object.freeze({
  x: 0,
  y: 12,
  w: 398,
  h: 538
});

export const PIN_VISUAL_SPEC = Object.freeze({
  arcR: 7.2,
  arcWidth: 1.3,
  arcSpanDeg: 36,
  arcPitchDeg: 55,
  gearRootR: 8.6,
  gearToothH: 1.5, // rTip = 10.1
  gearHoleR: 3.0,
  gearTeeth: 8,
  carveRimAlpha: 0.20
});

export function createBoardPainter(canvas, board) {
  const logicalW = board.width;
  const logicalH = board.height;
  const ctx = canvas.getContext('2d');

  // Offscreen static layer cache
  const staticCanvas = document.createElement('canvas');
  const staticCtx = staticCanvas.getContext('2d');

  let dpr = 1;
  let cachedPinSig = '';
  let renderScale = 1;

  function computePinSignature() {
    let sig = `${board.pins.length}|`;
    for (let i = 0; i < board.pins.length; i++) {
      const p = board.pins[i];
      sig += `${p.id}:${p.element || ''}:${p.level || 1}:${p.gear?.level || 0};`;
    }
    return sig;
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    dpr = Math.min(2.5, window.devicePixelRatio || 1);
    const backingW = Math.round(w * dpr);
    const backingH = Math.round(h * dpr);
    if (canvas.width !== backingW || canvas.height !== backingH) {
      canvas.width = backingW;
      canvas.height = backingH;
    }
    renderScale = Math.min(w / BOARD_VIEW.w, h / BOARD_VIEW.h);
    rebuildStaticLayer();
  }

  function strokePolyline(c, points, width, color) {
    if (!points.length) return;
    c.beginPath();
    c.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) c.lineTo(points[i].x, points[i].y);
    c.lineWidth = width;
    c.strokeStyle = color;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.stroke();
  }

  function rebuildStaticLayer() {
    const scale = Math.max(1, dpr * Math.max(1, renderScale));
    staticCanvas.width = Math.round(logicalW * scale);
    staticCanvas.height = Math.round(logicalH * scale);
    const c = staticCtx;
    c.setTransform(scale, 0, 0, scale, 0, 0);
    c.clearRect(0, 0, logicalW, logicalH);

    // Subtle steampunk cabinet backplate inside the arch
    const hoodRail = board.staticRails.find((r) => r.id === 'hood');
    if (hoodRail) {
      c.save();
      c.beginPath();
      c.moveTo(12, 558);
      for (const p of hoodRail.points) c.lineTo(p.x, p.y);
      c.lineTo(386, 558);
      c.closePath();

      const bg = c.createRadialGradient(184, 290, 20, 184, 290, 310);
      bg.addColorStop(0, '#2a2016');
      bg.addColorStop(0.55, '#19130e');
      bg.addColorStop(1, '#100c09');
      c.fillStyle = bg;
      c.fill();

      // Subtle concentric engraving rings around furnace center
      c.strokeStyle = 'rgba(212, 164, 84, 0.055)';
      c.lineWidth = 1;
      for (const r of [64, 118, 174]) {
        c.beginPath();
        c.arc(board.furnace.x, board.furnace.y, r, 0, Math.PI * 2);
        c.stroke();
      }

      // Vertical shooter chute shading
      c.fillStyle = 'rgba(0, 0, 0, 0.34)';
      c.fillRect(355, 202, 31, 356);
      c.restore();
    }

    // Static rails (arch, walls, inside-shooter, furnace guides & cups)
    for (const rail of board.staticRails) {
      const isGuide = rail.kind === 'guide' || rail.kind === 'cup';
      if (isGuide) {
        strokePolyline(c, rail.points, rail.r * 2 + 1.2, '#2b1e14');
        strokePolyline(c, rail.points, rail.r * 1.15, rail.kind === 'guide' ? '#c89e5a' : '#b88c48');
      } else {
        strokePolyline(c, rail.points, rail.r * 2 + 0.6, '#2b1e14');
        strokePolyline(c, rail.points, rail.r * 0.95, rail.kind === 'launcher' ? '#b0843e' : '#8c6b32');
      }
    }

    // Left / right wall bumper pads
    for (const pad of board.pads) {
      c.save();
      c.beginPath();
      if (pad.facing > 0) {
        c.arc(pad.x, pad.y, pad.r, -Math.PI / 2, Math.PI / 2, false);
      } else {
        c.arc(pad.x, pad.y, pad.r, Math.PI / 2, -Math.PI / 2, false);
      }
      c.closePath();
      const pg = c.createRadialGradient(pad.x, pad.y, 2, pad.x, pad.y, pad.r);
      pg.addColorStop(0, '#c77a3f');
      pg.addColorStop(1, '#7a411d');
      c.fillStyle = pg;
      c.fill();
      c.lineWidth = 2;
      c.strokeStyle = '#e3b668';
      c.stroke();
      c.restore();
    }

    // Non-geared copper & element pins (+ Scheme C glowing bottom arcs).
    // Geared pins are rendered entirely in the dynamic pass so rotating gears never occlude pins or carved arcs.
    for (const pin of board.pins) {
      if (pin.gear) continue;
      drawPinBody(c, pin);
      if (pin.element && ELEMENT_COLORS[pin.element]) {
        drawArcTicks(c, pin.x, pin.y, Math.max(1, Math.min(3, pin.level || 1)), ELEMENT_COLORS[pin.element], false, false);
      }
    }

    cachedPinSig = computePinSignature();
  }

  const ELEMENT_COLORS = {
    fire: '#ff6a45',
    water: '#52c7f2',
    air: '#82e09b',
    earth: '#dfbd5b'
  };

  const GEAR_METAL_STOPS = {
    silver: ['#f0f5fc', '#a9b7c8', '#5c6878', '#e4edf7'],
    fire: ['#ffd0c2', '#ff6a45', '#8a2410', '#ffb39e'],
    water: ['#c9f0ff', '#52c7f2', '#135b7c', '#b5ecff'],
    air: ['#d4fae0', '#82e09b', '#216b3a', '#c6ffd4'],
    earth: ['#fff0c4', '#dfbd5b', '#755312', '#fff0b8']
  };

  function traceThickGearContour(c, rRoot, rTip, teeth) {
    const step = (Math.PI * 2) / teeth;
    const rootHalf = step * 0.25;
    const tipHalf = step * 0.16;
    c.moveTo(Math.cos(-rootHalf) * rRoot, Math.sin(-rootHalf) * rRoot);
    for (let i = 0; i < teeth; i++) {
      const center = i * step;
      const a0 = center - rootHalf;
      const a1 = center - tipHalf;
      const a2 = center + tipHalf;
      const a3 = center + rootHalf;
      const aNext = (i + 1) * step - rootHalf;
      if (i > 0) c.lineTo(Math.cos(a0) * rRoot, Math.sin(a0) * rRoot);
      c.lineTo(Math.cos(a1) * rTip, Math.sin(a1) * rTip);
      c.arc(0, 0, rTip, a1, a2, false);
      c.lineTo(Math.cos(a3) * rRoot, Math.sin(a3) * rRoot);
      c.arc(0, 0, rRoot, a3, aNext, false);
    }
    c.closePath();
  }

  function drawArcTicks(c, x, y, lv, col, isTop, carved) {
    if (lv < 1) return;
    const { arcR, arcWidth, arcSpanDeg, arcPitchDeg, carveRimAlpha } = PIN_VISUAL_SPEC;
    const halfSpan = (arcSpanDeg * 0.5 * Math.PI) / 180;
    const baseDeg = isTop ? -90 : 90;
    const offsetsDeg = lv === 1 ? [0] : lv === 2 ? [-arcPitchDeg * 0.5, arcPitchDeg * 0.5] : [-arcPitchDeg, 0, arcPitchDeg];
    c.save();
    c.lineCap = 'round';
    for (let i = 0; i < offsetsDeg.length; i++) {
      const center = ((baseDeg + offsetsDeg[i]) * Math.PI) / 180;
      const a0 = center - halfSpan;
      const a1 = center + halfSpan;
      if (carved) {
        if (carveRimAlpha > 0.001) {
          c.strokeStyle = `rgba(255, 255, 255, ${carveRimAlpha.toFixed(2)})`;
          c.lineWidth = arcWidth + 0.45;
          c.beginPath();
          c.arc(x, y, arcR, a0, a1, false);
          c.stroke();
        }
        c.strokeStyle = '#100c09';
        c.lineWidth = arcWidth;
        c.beginPath();
        c.arc(x, y, arcR, a0, a1, false);
        c.stroke();
      } else {
        c.shadowColor = col;
        c.shadowBlur = 4.5;
        c.strokeStyle = col;
        c.lineWidth = arcWidth;
        c.beginPath();
        c.arc(x, y, arcR, a0, a1, false);
        c.stroke();
        c.shadowBlur = 0;
      }
    }
    c.restore();
  }

  function drawPinBody(c, pin) {
    if (pin.element && ELEMENT_COLORS[pin.element]) {
      // Visual radius enlarged slightly without altering physical pin.r (4.65)
      const visR = pin.element === 'earth' ? 6.0 : 5.5;
      const col = ELEMENT_COLORS[pin.element];
      const g = c.createRadialGradient(pin.x - 1.6, pin.y - 1.6, 0.7, pin.x, pin.y, visR);
      if (pin.element === 'earth') {
        g.addColorStop(0, '#fff7ea');
        g.addColorStop(0.44, '#dfbd5b');
        g.addColorStop(0.80, '#2c1708');
        g.addColorStop(1, '#120803');
      } else {
        g.addColorStop(0, '#fff7ea');
        g.addColorStop(0.55, col);
        g.addColorStop(1, '#261a14');
      }
      c.beginPath();
      c.arc(pin.x, pin.y, visR, 0, Math.PI * 2);
      c.fillStyle = g;
      c.fill();
      c.lineWidth = 0.75;
      c.strokeStyle = col;
      c.stroke();
      return;
    }

    // Regular copper pin (H=34°, no outer stroke, matte single-line flat screw slot)
    const g = c.createRadialGradient(pin.x - 1.4, pin.y - 1.4, 0.6, pin.x, pin.y, pin.r);
    g.addColorStop(0, '#ffd9a8');
    g.addColorStop(0.55, '#d49d55');
    g.addColorStop(1, '#6e4a1d');
    c.beginPath();
    c.arc(pin.x, pin.y, pin.r, 0, Math.PI * 2);
    c.fillStyle = g;
    c.fill();

    // Deterministic pseudo-random slot angle from pin coordinates
    const seed = Math.sin(pin.x * 12.9898 + pin.y * 78.233) * 43758.5453;
    const angle = (seed - Math.floor(seed)) * Math.PI;
    const half = 2.85;
    const dx = Math.cos(angle) * half;
    const dy = Math.sin(angle) * half;
    c.save();
    c.strokeStyle = '#38230e';
    c.lineWidth = 1.25;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(pin.x - dx, pin.y - dy);
    c.lineTo(pin.x + dx, pin.y + dy);
    c.stroke();
    c.restore();
  }

  function drawThickRewindGear(c, pin, simTime) {
    const { gearRootR, gearToothH, gearHoleR, gearTeeth } = PIN_VISUAL_SPEC;
    const rTip = gearRootR + gearToothH;
    const ang = simTime * (pin.gear.omega ?? 3.5);
    const key = pin.element && GEAR_METAL_STOPS[pin.element] ? pin.element : 'silver';
    const [c0, c1, c2, strokeCol] = GEAR_METAL_STOPS[key];

    c.save();
    c.translate(pin.x, pin.y);
    if (pin.element && ELEMENT_COLORS[pin.element]) {
      c.shadowColor = ELEMENT_COLORS[pin.element];
      c.shadowBlur = 5;
    }
    c.rotate(ang);

    const grad = c.createLinearGradient(-rTip, -rTip, rTip, rTip);
    grad.addColorStop(0, c0);
    grad.addColorStop(0.5, c1);
    grad.addColorStop(1, c2);

    c.beginPath();
    traceThickGearContour(c, gearRootR, rTip, gearTeeth);
    c.moveTo(gearHoleR, 0);
    c.arc(0, 0, gearHoleR, 0, Math.PI * 2, true);
    c.fillStyle = grad;
    c.fill('evenodd');

    c.shadowBlur = 0;
    c.beginPath();
    traceThickGearContour(c, gearRootR, rTip, gearTeeth);
    c.lineWidth = 0.6;
    c.strokeStyle = strokeCol;
    c.stroke();
    c.restore();
  }

  function drawDynamicGears(c, simTime) {
    for (let i = 0; i < board.pins.length; i++) {
      const pin = board.pins[i];
      if (!pin.gear) continue;
      // 1. Thick-ring 8-tooth rotating Rewind-Gear underneath
      drawThickRewindGear(c, pin, simTime);
      // 2. Pin core cleanly on top of gear hub
      drawPinBody(c, pin);
      // 3a. Top carved cutout arcs for gear level (Lv.1-3, NO G2/G3 text!)
      const gLv = Math.max(1, Math.min(3, pin.gear.level || 1));
      drawArcTicks(c, pin.x, pin.y, gLv, '#dce7f7', true, true);
      // 3b. Bottom carved cutout arcs for element pin level (Lv.1-3)
      if (pin.element && ELEMENT_COLORS[pin.element]) {
        const elLv = Math.max(1, Math.min(3, pin.level || 1));
        drawArcTicks(c, pin.x, pin.y, elLv, ELEMENT_COLORS[pin.element], false, true);
      }
    }
  }

  function drawPartTargetRings(c, partTargetPinIds, simTime) {
    if (!partTargetPinIds || !partTargetPinIds.size) return;
    const pulse = 0.5 + 0.5 * Math.sin(simTime * 7.5);
    c.save();
    for (let i = 0; i < board.pins.length; i++) {
      const pin = board.pins[i];
      if (!partTargetPinIds.has(pin.id)) continue;
      const r = 11 + pulse * 3;
      c.beginPath();
      c.arc(pin.x, pin.y, r, 0, Math.PI * 2);
      c.fillStyle = `rgba(87, 199, 232, ${0.1 + pulse * 0.14})`;
      c.fill();
      c.strokeStyle = `rgba(118, 224, 255, ${0.65 + pulse * 0.35})`;
      c.lineWidth = 2;
      c.stroke();
    }
    c.restore();
  }

  function drawSteamJets(c, simTime) {
    const jets = board.slots?.steamJets;
    if (!Array.isArray(jets)) return;
    const pTop = board.slots.pocketVisualTop;
    const pBot = Math.min(board.slots.pocketVisualBottom, BOARD_VIEW.y + BOARD_VIEW.h - 2);
    const divTop = board.slots.dividerNormalTop;
    const topY = divTop - 28; // FB-128: rise from board bottom past divider top (~423)
    const pulse = 0.5 + 0.5 * Math.sin(simTime * 9.5);
    for (let h = 0; h < jets.length; h++) {
      if (!jets[h]) continue;
      const hb = board.slots.halfBounds[h];
      if (!hb) continue;
      const cx = hb.cx;
      const w = hb.right - hb.left;
      c.save();

      // Translucent vertical airflow column from board bottom (pBot) to past divider top (topY)
      const colGrad = c.createLinearGradient(0, pBot, 0, topY);
      colGrad.addColorStop(0, `rgba(170, 236, 255, ${(0.34 + pulse * 0.16).toFixed(2)})`);
      colGrad.addColorStop(0.26, `rgba(196, 242, 255, ${(0.18 + pulse * 0.08).toFixed(2)})`);
      colGrad.addColorStop(0.55, `rgba(216, 248, 255, ${(0.30 + pulse * 0.14).toFixed(2)})`);
      colGrad.addColorStop(1, 'rgba(216, 248, 255, 0)');
      c.fillStyle = colGrad;
      c.fillRect(hb.left + 2, topY, w - 4, pBot - topY);

      // Subtle side airflow streak lines
      c.strokeStyle = `rgba(218, 248, 255, ${(0.28 + pulse * 0.2).toFixed(2)})`;
      c.lineWidth = 1.1;
      c.beginPath();
      c.moveTo(hb.left + 4.5, pTop + 4);
      c.lineTo(hb.left + 4.5, topY + 12);
      c.moveTo(hb.right - 4.5, pTop + 4);
      c.lineTo(hb.right - 4.5, topY + 12);
      c.stroke();

      // Bottom nozzle glow bar anchored at board bottom (pBot - 3)
      c.strokeStyle = '#9fe8ff';
      c.shadowColor = '#7ce2ff';
      c.shadowBlur = 7;
      c.lineWidth = 2.8;
      c.beginPath();
      c.moveTo(hb.left + 3, pBot - 3);
      c.lineTo(hb.right - 3, pBot - 3);
      c.stroke();
      c.shadowBlur = 0;

      // 3 animated rising upward chevrons climbing from pTop-2 past divTop
      const span = Math.max(44, (pTop - 2) - (topY + 6));
      for (let k = 0; k < 3; k++) {
        const u = ((simTime * 1.15) + k / 3) % 1;
        const cy = (pTop - 2) - u * span;
        const alpha = Math.sin(u * Math.PI) * (0.72 + pulse * 0.22);
        c.strokeStyle = `rgba(232, 250, 255, ${alpha.toFixed(2)})`;
        c.lineWidth = 1.7;
        c.beginPath();
        c.moveTo(cx - 6.5, cy + 4.5);
        c.lineTo(cx, cy);
        c.lineTo(cx + 6.5, cy + 4.5);
        c.stroke();
      }
      c.restore();
    }
  }

  function drawPartTargetSlots(c, partTargetSlots, simTime) {
    if (!Array.isArray(partTargetSlots) || !partTargetSlots.length) return;
    const pulse = 0.5 + 0.5 * Math.sin(simTime * 7.5);
    const pTop = board.slots.dividerNormalTop;
    const pBot = Math.min(board.slots.pocketVisualBottom, BOARD_VIEW.y + BOARD_VIEW.h - 2);
    c.save();
    for (const s of partTargetSlots) {
      const w = s.x1 - s.x0;
      c.fillStyle = `rgba(104, 232, 221, ${(0.14 + pulse * 0.14).toFixed(2)})`;
      c.strokeStyle = `rgba(128, 245, 255, ${(0.7 + pulse * 0.3).toFixed(2)})`;
      c.lineWidth = 2.4;
      c.beginPath();
      c.roundRect(s.x0 + 2, pTop + 2, w - 4, pBot - pTop - 4, 5);
      c.fill();
      c.stroke();
    }
    c.restore();
  }

  function drawCompoundOverlay(c, stageState) {
    const cr = stageState?.compoundRange;
    if (!cr || stageState?.phase !== 'fever') return;
    const leftBound = board.slots.halfBounds[cr.startHalf];
    const rightBound = board.slots.halfBounds[cr.endHalf];
    if (!leftBound || !rightBound) return;
    const x = leftBound.left;
    const w = rightBound.right - x;
    const topY = board.slots.dividerNormalTop - 2;
    const botY = Math.min(board.slots.pocketVisualBottom, BOARD_VIEW.y + BOARD_VIEW.h - 2);
    c.save();
    c.fillStyle = 'rgba(104, 232, 221, 0.11)';
    c.strokeStyle = '#68e8dd';
    c.lineWidth = 2;
    c.beginPath();
    c.roundRect(x + 1, topY, w - 2, botY - topY, 6);
    c.fill();
    c.stroke();

    const pillW = Math.min(w - 8, 92);
    const pillX = x + (w - pillW) / 2;
    const pillY = topY - 11;
    c.fillStyle = '#0d2626';
    c.strokeStyle = '#68e8dd';
    c.lineWidth = 1.2;
    c.beginPath();
    c.roundRect(pillX, pillY, pillW, 18, 9);
    c.fill();
    c.stroke();
    c.fillStyle = '#a8fff5';
    c.font = '800 10px "Segoe UI", "Noto Sans TC", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(`大化合槽 ${cr.ballCount}/3`, x + w / 2, pillY + 9.5);
    c.restore();
  }

  function drawElementStrips(c, elementSnap, simTime) {
    // Equal-length (64px) strips arranged symmetrically above/below each side's bumper pad (left y=288, right y=308)
    // Fire & Earth swapped -> Left: Earth (top), Water (bottom) | Right: Air (top), Fire (bottom)
    const meta = [
      { el: 'earth', x: 18, y: 191, h: 64, color: '#dfbd5b' },
      { el: 'water', x: 18, y: 321, h: 64, color: '#52c7f2' },
      { el: 'air',   x: 342, y: 211, h: 64, color: '#82e09b' },
      { el: 'fire',  x: 342, y: 341, h: 64, color: '#ff6a45' }
    ];
    for (const s of meta) {
      const info = elementSnap?.brightness?.[s.el] ?? { active: false, brightness: 0, blink: false };
      let op = info.active ? info.brightness : 0.16;
      if (info.blink) {
        op *= 0.55 + 0.45 * Math.sin(simTime * 18);
      }
      c.save();
      // Recessed dark brass frame housing
      c.fillStyle = '#140f0b';
      c.strokeStyle = info.active ? s.color : '#69502e';
      c.lineWidth = 1;
      c.beginPath();
      c.roundRect(s.x - 2, s.y - 2, 11, s.h + 4, 5);
      c.fill();
      c.stroke();

      // Inner glowing strip
      c.globalAlpha = op;
      c.fillStyle = s.color;
      c.beginPath();
      c.roundRect(s.x, s.y, 7, s.h, 3.5);
      c.fill();
      if (info.active) {
        c.shadowColor = s.color;
        c.shadowBlur = 11;
        c.fill();
        c.shadowBlur = 0;
        c.globalAlpha = op * 0.65;
        c.fillStyle = '#fff9ec';
        c.beginPath();
        c.roundRect(s.x + 2, s.y + 4, 2, s.h - 8, 1);
        c.fill();
      }
      c.restore();
    }
  }

  function drawFurnace(c, furnace, pulse = 0) {
    const { x, y, r, captureR, isOpen, scale } = furnace;
    const captureVisR = (captureR ?? r) * scale;
    const innerR = captureVisR * 0.86;
    c.save();

    if (isOpen) {
      // Soft ambient molten halo expands gently on suction pulse
      const haloR = captureVisR * (1.42 + pulse * 0.16);
      const halo = c.createRadialGradient(x, y, innerR * 0.35, x, y, haloR);
      halo.addColorStop(0, 'rgba(255, 174, 66, 0.36)');
      halo.addColorStop(1, 'rgba(255, 110, 30, 0)');
      c.fillStyle = halo;
      c.beginPath();
      c.arc(x, y, haloR, 0, Math.PI * 2);
      c.fill();

      // Exact capture rim: matches world.js furnaceEntry (captureR * scale) with zero pulse inflation
      c.beginPath();
      c.arc(x, y, captureVisR, 0, Math.PI * 2);
      c.fillStyle = '#140906';
      c.fill();
      c.lineWidth = 1.25;
      c.strokeStyle = 'rgba(228, 178, 92, 0.72)';
      c.stroke();

      const fg = c.createRadialGradient(x, y, 2, x, y, innerR);
      fg.addColorStop(0, '#ffea9e');
      fg.addColorStop(0.32, '#ff9c2a');
      fg.addColorStop(0.75, '#b32919');
      fg.addColorStop(1, '#220806');
      c.beginPath();
      c.arc(x, y, innerR, 0, Math.PI * 2);
      c.fillStyle = fg;
      c.fill();
    } else {
      // Closed iron cover during standard Phase 3 (matches exact captureVisR)
      c.beginPath();
      c.arc(x, y, captureVisR, 0, Math.PI * 2);
      c.fillStyle = '#2b241d';
      c.fill();
      c.lineWidth = 1.2;
      c.strokeStyle = 'rgba(111, 90, 62, 0.65)';
      c.stroke();

      c.beginPath();
      c.moveTo(x - captureVisR * 0.85, y);
      c.lineTo(x + captureVisR * 0.85, y);
      c.strokeStyle = '#53422e';
      c.lineWidth = 2;
      c.stroke();

      c.beginPath();
      c.arc(x, y, captureVisR * 0.36, 0, Math.PI * 2);
      c.fillStyle = '#1a1510';
      c.fill();
      c.lineWidth = 1.2;
      c.strokeStyle = 'rgba(125, 100, 66, 0.7)';
      c.stroke();
    }

    c.restore();
  }

  function drawValves(c, valves, simTime = 0) {
    for (const v of valves) {
      if (!v.active) continue;
      const def = v.def;
      const cc = def.closedCircle || { x: def.hinge.x, y: def.hinge.y, r: 12.5 };
      const isRusty = Boolean(v.rusty && !v.permanentOpen);
      const u = isRusty ? 0 : Math.max(0, Math.min(1, v.fold || 0));
      const pts = def.shelf.points;

      c.save();

      // 1. Always-visible hidden shelf track (FB-006):
      //    Closed/rusty: low-profile muted dark-brass semi-transparent track (no collision).
      //    Open: high-contrast bright golden-brass solid track + warm glow + inward pulses.
      if (u <= 0.05) {
        c.globalAlpha = 0.34;
        strokePolyline(c, pts, def.shelf.r * 2, '#1d160e');
        strokePolyline(c, pts, 2.0, '#7a603a');
        c.globalAlpha = 1;
      } else {
        c.globalAlpha = 0.34 + 0.66 * u;
        c.shadowColor = 'rgba(255, 215, 120, 0.6)';
        c.shadowBlur = 7 * u;
        strokePolyline(c, pts, def.shelf.r * 2.45, '#2d2115');
        strokePolyline(c, pts, 2.6, '#f0c467');
        c.shadowBlur = 0;

        // Subtle inward light pulses guiding eye from valve mouth -> furnace
        const segCount = pts.length - 1;
        if (segCount > 0) {
          for (let k = 0; k < 3; k++) {
            const t = ((simTime * 1.15) + k / 3) % 1;
            const ft = t * segCount;
            const si = Math.min(segCount - 1, Math.floor(ft));
            const lt = ft - si;
            const px = pts[si].x + (pts[si + 1].x - pts[si].x) * lt;
            const py = pts[si].y + (pts[si + 1].y - pts[si].y) * lt;
            const pa = Math.sin(t * Math.PI) * u * 0.92;
            c.fillStyle = `rgba(255, 245, 200, ${pa.toFixed(2)})`;
            c.beginPath();
            c.arc(px, py, 2.1, 0, Math.PI * 2);
            c.fill();
          }
        }
        c.globalAlpha = 1;
      }

      // 2. Fixed circular brass valve port ring aligned to closedCircle (260, 359), r=12.5
      c.save();
      c.beginPath();
      c.arc(cc.x, cc.y, cc.r, 0, Math.PI * 2);
      if (isRusty) {
        c.fillStyle = 'rgba(42, 22, 18, 0.82)';
        c.strokeStyle = '#6f4236';
      } else if (u > 0.1) {
        c.fillStyle = `rgba(24, 16, 10, ${(0.55 - u * 0.35).toFixed(2)})`;
        c.strokeStyle = '#f5ca6e';
        c.shadowColor = 'rgba(255, 206, 98, 0.55)';
        c.shadowBlur = 8 * u;
      } else {
        c.fillStyle = 'rgba(34, 24, 16, 0.88)';
        c.strokeStyle = '#b98f49';
      }
      c.lineWidth = 2.0;
      c.fill();
      c.stroke();
      c.restore();

      // 3. Front-facing 6-lobe Red Steampunk Handwheel + central brass hex nut
      //    Opening animation: spins rapidly and swings DOWNWARD (+18px) to reveal track mouth.
      c.save();
      c.translate(cc.x, cc.y + 18 * u);
      c.scale(1, 1 - u * 0.28);
      c.rotate(u * Math.PI * 1.35);
      c.globalAlpha = 1 - u * 0.22;

      const wr = cc.r * 0.94;
      const rimCol = isRusty ? '#5d342b' : '#c92a35';
      const rimHi = isRusty ? '#8a4b3a' : '#ff6b6b';
      const rimDark = isRusty ? '#331a15' : '#6b0f18';
      const nutCol = isRusty ? '#6f5143' : '#e3bc70';
      const nutEdge = isRusty ? '#2e1c16' : '#5c4119';

      // 6 radial spokes
      c.strokeStyle = rimCol;
      c.lineWidth = 2.4;
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI * 2 * i) / 6;
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(Math.cos(a) * wr, Math.sin(a) * wr);
        c.stroke();
      }

      // Scalloped 6-lobe wheel rim
      c.beginPath();
      for (let i = 0; i <= 48; i++) {
        const a = (Math.PI * 2 * i) / 48;
        const lobe = Math.cos(a * 6);
        const rr = wr * (0.9 + 0.12 * lobe);
        const px = Math.cos(a) * rr;
        const py = Math.sin(a) * rr;
        if (i === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
      c.closePath();
      c.strokeStyle = rimDark;
      c.lineWidth = 4.6;
      c.stroke();
      c.strokeStyle = rimCol;
      c.lineWidth = 3.0;
      c.stroke();
      c.strokeStyle = rimHi;
      c.lineWidth = 0.95;
      c.globalAlpha *= 0.65;
      c.stroke();
      c.globalAlpha = 1 - u * 0.22;

      // Central brass hex nut
      c.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI * 2 * i) / 6 - Math.PI / 6;
        const hx = Math.cos(a) * 4.2;
        const hy = Math.sin(a) * 4.2;
        if (i === 0) c.moveTo(hx, hy);
        else c.lineTo(hx, hy);
      }
      c.closePath();
      c.fillStyle = nutCol;
      c.fill();
      c.lineWidth = 1.0;
      c.strokeStyle = nutEdge;
      c.stroke();

      // Inner bolt dot or dark iron rusty lock-cross
      if (isRusty) {
        c.strokeStyle = '#24120e';
        c.lineWidth = 1.7;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(-4.8, -4.8);
        c.lineTo(4.8, 4.8);
        c.moveTo(4.8, -4.8);
        c.lineTo(-4.8, 4.8);
        c.stroke();
      } else {
        c.beginPath();
        c.arc(0, 0, 1.7, 0, Math.PI * 2);
        c.fillStyle = nutEdge;
        c.fill();
      }

      c.restore();
      c.restore();
    }
  }

  function drawWarningTriangle(c, cx, cy, size) {
    const h = size * 1.62;
    const topY = cy - h * 0.56;
    const botY = cy + h * 0.44;
    c.save();
    c.fillStyle = '#ff6b7d';
    c.strokeStyle = '#ffd1d7';
    c.lineWidth = 1.1;
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(cx, topY);
    c.lineTo(cx + size, botY);
    c.lineTo(cx - size, botY);
    c.closePath();
    c.fill();
    c.stroke();

    // Hollowed-out exclamation mark inside triangle
    c.fillStyle = '#2c0b12';
    const barW = Math.max(1.8, size * 0.22);
    const barH = h * 0.34;
    c.beginPath();
    c.roundRect(cx - barW / 2, topY + h * 0.34, barW, barH, barW / 2);
    c.fill();
    c.beginPath();
    c.arc(cx, botY - h * 0.16, barW * 0.62, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  function drawSlotsAndDividers(c, stageState) {
    const slotsDef = board.slots;
    const pTop = slotsDef.pocketVisualTop;
    const pBot = Math.min(slotsDef.pocketVisualBottom, BOARD_VIEW.y + BOARD_VIEW.h - 2);
    const pH = pBot - pTop;
    const divTop = slotsDef.dividerNormalTop;
    const edges = slotsDef.edges;
    const slotData = stageState?.slots;
    const isHigh = Boolean(stageState?.highFever && stageState?.phase === 'fever');

    for (let g = 0; g < slotsDef.groups; g++) {
      const left = edges[g];
      const right = edges[g + 1];
      const w = right - left;
      const isSplit = Boolean(slotData?.isSplit?.[g] ?? slotsDef.isSplit[g]);

      if (!isSplit) {
        const half = slotData?.halves?.[g * 2];
        const isNull = Boolean(half?.isNullAlchemy);
        const isBurst = Boolean(half?.isBurst && !isNull);
        const baseVal = half?.baseValue ?? [1, 2, 5, 2, 1][g];
        const bonus = (stageState?.slotPotionBonus?.[g] || 0) + (stageState?.params?.slotAdd?.[g] || 0);
        const sMult = stageState?.params?.slotMult?.[g] ?? 1;
        const dispVal = isNull ? 0 : Math.round((baseVal + bonus) * sMult * (isHigh ? 2 : 1));

        c.save();
        if (isBurst) {
          // Raised crimson warning lane up to divider height (FB-022)
          const rg = c.createLinearGradient(0, divTop, 0, pBot);
          rg.addColorStop(0, 'rgba(227, 74, 95, 0.24)');
          rg.addColorStop(0.5, 'rgba(227, 74, 95, 0.42)');
          rg.addColorStop(1, 'rgba(180, 36, 56, 0.56)');
          c.fillStyle = rg;
          c.strokeStyle = '#e34a5f';
          c.lineWidth = 1.5;
          c.beginPath();
          c.roundRect(left + 1.5, divTop, w - 3, pBot - divTop, 4);
          c.fill();
          c.stroke();

          drawWarningTriangle(c, left + w / 2, (divTop + pTop) * 0.5 + 1, 13.5);
        }

        c.fillStyle = isNull
          ? 'rgba(36, 36, 42, 0.85)'
          : isBurst
            ? 'rgba(84, 16, 26, 0.62)'
            : isHigh
              ? 'rgba(245, 200, 76, 0.22)'
              : 'rgba(20, 16, 13, 0.86)';
        c.strokeStyle = isNull ? '#555866' : isBurst ? '#ff6b7d' : isHigh ? '#f5c84c' : '#6c5230';
        c.lineWidth = 1.6;
        c.beginPath();
        c.roundRect(left + 1.5, pTop, w - 3, pH, 4);
        c.fill();
        c.stroke();

        c.font = `800 20px "Segoe UI", "Noto Sans TC", sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        if (isNull) {
          c.fillStyle = '#7e8394';
          c.fillText('0', left + w / 2, pTop + pH / 2 + 1);
        } else if (isBurst) {
          c.fillStyle = '#ffd1d7';
          c.fillText(String(dispVal), left + w / 2, pTop + pH / 2 + 1);
        } else {
          if (isHigh) {
            c.shadowColor = '#f5c84c';
            c.shadowBlur = 10;
            c.fillStyle = '#ffe582';
          } else {
            c.fillStyle = baseVal >= 15 ? '#f5c84c' : '#e8dec8';
          }
          c.fillText(String(dispVal), left + w / 2, pTop + pH / 2 + 1);
        }
        c.restore();
      } else {
        const hw = w / 2;
        for (let s = 0; s < 2; s++) {
          const hx = left + s * hw;
          const half = slotData?.halves?.[g * 2 + s];
          const isNull = Boolean(half?.isNullAlchemy);
          const isBurst = Boolean(half?.isBurst && !isNull);
          const baseVal = half?.baseValue ?? 1;
          const bonus = (stageState?.slotPotionBonus?.[g] || 0) + (stageState?.params?.slotAdd?.[g] || 0);
          const sMult = stageState?.params?.slotMult?.[g] ?? 1;
          const dispVal = isNull ? 0 : Math.round((baseVal + bonus) * sMult * (isHigh ? 2 : 1));

          c.save();
          if (isBurst) {
            const rg = c.createLinearGradient(0, divTop, 0, pBot);
            rg.addColorStop(0, 'rgba(227, 74, 95, 0.24)');
            rg.addColorStop(0.5, 'rgba(227, 74, 95, 0.42)');
            rg.addColorStop(1, 'rgba(180, 36, 56, 0.56)');
            c.fillStyle = rg;
            c.strokeStyle = '#e34a5f';
            c.lineWidth = 1.25;
            c.beginPath();
            c.roundRect(hx + 1, divTop, hw - 2, pBot - divTop, 3);
            c.fill();
            c.stroke();

            drawWarningTriangle(c, hx + hw / 2, (divTop + pTop) * 0.5 + 1, 9.5);
          }

          c.fillStyle = isNull
            ? 'rgba(36, 36, 42, 0.85)'
            : isBurst
              ? 'rgba(84, 16, 26, 0.62)'
              : isHigh
                ? 'rgba(245, 200, 76, 0.22)'
                : 'rgba(20, 16, 13, 0.86)';
          c.strokeStyle = isNull ? '#555866' : isBurst ? '#ff6b7d' : isHigh ? '#f5c84c' : '#6c5230';
          c.lineWidth = 1.3;
          c.beginPath();
          c.roundRect(hx + 1, pTop, hw - 2, pH, 3);
          c.fill();
          c.stroke();

          c.font = `800 13px "Segoe UI", "Noto Sans TC", sans-serif`;
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillStyle = isNull ? '#7e8394' : isBurst ? '#ffd1d7' : isHigh ? '#ffe582' : (baseVal >= 15 ? '#f5c84c' : '#e8dec8');
          if (isHigh && !isNull && !isBurst) {
            c.shadowColor = '#f5c84c';
            c.shadowBlur = 8;
          }
          c.fillText(isNull ? '0' : String(dispVal), hx + hw / 2, pTop + pH / 2 + 1);
          c.restore();
        }
      }
    }

    // Physical brass dividers anchored to y=558
    for (const d of board.majorDividers) {
      const topY = d.points[0].y;
      const x = d.xPos;
      c.save();
      c.lineCap = 'round';
      c.strokeStyle = '#2c2116';
      c.lineWidth = 8.5;
      c.beginPath();
      c.moveTo(x, topY);
      c.lineTo(x, d.bottomY);
      c.stroke();

      c.strokeStyle = d.isLow ? '#68e8dd' : '#c6aa7f';
      c.lineWidth = 4.4;
      c.beginPath();
      c.moveTo(x, topY);
      c.lineTo(x, d.bottomY);
      c.stroke();

      c.beginPath();
      c.arc(x, topY, 3.1, 0, Math.PI * 2);
      c.fillStyle = d.isLow ? '#a8fff5' : '#ffe0a8';
      c.fill();
      c.lineWidth = 0.9;
      c.strokeStyle = '#4a3720';
      c.stroke();
      c.restore();
    }

    for (const d of board.splitDividers) {
      if (!slotsDef.isSplit[d.groupIndex]) continue;
      const topY = d.points[0].y;
      const x = d.xPos;
      c.save();
      c.lineCap = 'round';
      c.strokeStyle = '#261d14';
      c.lineWidth = 5.6;
      c.beginPath();
      c.moveTo(x, topY);
      c.lineTo(x, d.bottomY);
      c.stroke();

      c.strokeStyle = d.isLow ? '#68e8dd' : '#a88c62';
      c.lineWidth = 2.8;
      c.beginPath();
      c.moveTo(x, topY);
      c.lineTo(x, d.bottomY);
      c.stroke();

      c.beginPath();
      c.arc(x, topY, 2.2, 0, Math.PI * 2);
      c.fillStyle = d.isLow ? '#a8fff5' : '#f2d39c';
      c.fill();
      c.restore();
    }
  }

  function drawBall(c, b) {
    const { x, y, r, kind } = b;
    const bulletId = b.meta?.bulletId || null;
    const isHeavyLead = kind === 'lead' && bulletId === 'heavy_lead';
    const isFlame = kind === 'lead' && bulletId === 'flame_bullet';
    const isIce = kind === 'lead' && bulletId === 'ice_bullet';
    const isFlint = kind === 'lead' && bulletId === 'flint_bullet';
    const isSteam = kind === 'lead' && bulletId === 'steam_bullet';
    const isForged = kind === 'lead' && bulletId === 'forged_bullet';
    // FB-122: Stroke inside r (drawR = r - lw * 0.5) so ALL unsplit special bullets match lead ball perceived size
    let drawR = r;
    let lw = 0.85;
    c.save();
    if (kind === 'gold') {
      const g = c.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.12, x, y, r);
      g.addColorStop(0, '#fff4b0');
      g.addColorStop(0.5, '#f5c84c');
      g.addColorStop(1, '#8c6008');
      c.fillStyle = g;
      c.strokeStyle = '#5c3f04';
      lw = 0.85;
    } else if (kind === 'forbidden_stone') {
      // FB-053: Purple-red forbidden philosopher's stone ball
      const g = c.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
      g.addColorStop(0, '#ffd4f8');
      g.addColorStop(0.45, '#c8379e');
      g.addColorStop(1, '#3a0b38');
      c.fillStyle = g;
      c.strokeStyle = '#b958ad';
      lw = 0.9;
    } else if (kind === 'red_stone') {
      const g = c.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
      g.addColorStop(0, '#ffc4cf');
      g.addColorStop(0.45, '#e34a5f');
      g.addColorStop(1, '#611020');
      c.fillStyle = g;
      c.strokeStyle = '#a84457';
      lw = 0.85;
    } else if (kind === 'core') {
      const g = c.createRadialGradient(x - r * 0.25, y - r * 0.25, r * 0.1, x, y, r);
      g.addColorStop(0, '#ffae5c');
      g.addColorStop(0.45, '#e8321e');
      g.addColorStop(0.78, '#240709');
      g.addColorStop(1, '#0d0405');
      c.fillStyle = g;
      c.strokeStyle = '#b84f26';
      lw = 0.9;
    } else if (isFlame) {
      const g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
      g.addColorStop(0, '#fff2b2');
      g.addColorStop(0.45, '#ff7338');
      g.addColorStop(1, '#6e1406');
      c.fillStyle = g;
      c.strokeStyle = '#8c2b0e';
      lw = 0.85;
    } else if (isIce) {
      const stage = Number(b.meta?.iceStage || 0);
      drawR = stage >= 2 ? r * 0.72 : stage === 1 ? r * 0.86 : r;
      const g = c.createRadialGradient(x - drawR * 0.3, y - drawR * 0.3, drawR * 0.1, x, y, drawR);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.5, '#8ee6ff');
      g.addColorStop(1, '#1a6894');
      c.fillStyle = g;
      c.strokeStyle = '#4ba0c8';
      lw = 0.8;
    } else if (isFlint) {
      const fState = b.meta?.flintState || 'unlit';
      const g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
      if (fState === 'lit') {
        // Subtle ember glow drawn behind fill
        c.save();
        c.shadowColor = 'rgba(255, 110, 0, 0.75)';
        c.shadowBlur = 4;
        c.fillStyle = '#ff6a00';
        c.beginPath();
        c.arc(x, y, r - 0.6, 0, Math.PI * 2);
        c.fill();
        c.restore();
        g.addColorStop(0, '#fff3b0');
        g.addColorStop(0.45, '#ff7a00');
        g.addColorStop(1, '#7a1804');
        c.strokeStyle = '#a83c10';
        lw = 0.85;
      } else if (fState === 'extinguished') {
        g.addColorStop(0, '#6e7278');
        g.addColorStop(0.55, '#34373c');
        g.addColorStop(1, '#14161a');
        c.strokeStyle = '#1e2024';
        lw = 0.85;
      } else {
        // Darker charcoal default flint bullet
        g.addColorStop(0, '#646b76');
        g.addColorStop(0.52, '#262a31');
        g.addColorStop(1, '#0e1014');
        c.strokeStyle = '#424852';
        lw = 0.85;
      }
      c.fillStyle = g;
    } else if (isSteam) {
      if (b.jet?.activeNow) {
        // Enhanced pressurized exhaust cone behind steam bullet
        const ang = b.angle || 0;
        const bx = x - Math.cos(ang) * (r + 13);
        const by = y - Math.sin(ang) * (r + 13);
        const px = -Math.sin(ang);
        const py = Math.cos(ang);
        c.save();
        const jg = c.createLinearGradient(x - Math.cos(ang) * (r - 1), y - Math.sin(ang) * (r - 1), bx, by);
        jg.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
        jg.addColorStop(0.45, 'rgba(182, 236, 255, 0.72)');
        jg.addColorStop(1, 'rgba(182, 236, 255, 0)');
        c.fillStyle = jg;
        c.beginPath();
        c.moveTo(x - Math.cos(ang) * (r - 1) + px * 2.2, y - Math.sin(ang) * (r - 1) + py * 2.2);
        c.lineTo(bx + px * 5.2, by + py * 5.2);
        c.lineTo(bx - px * 5.2, by - py * 5.2);
        c.lineTo(x - Math.cos(ang) * (r - 1) - px * 2.2, y - Math.sin(ang) * (r - 1) - py * 2.2);
        c.closePath();
        c.fill();
        c.restore();
      }
      const g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.55, '#cde8f5');
      g.addColorStop(1, '#4c6b7c');
      c.fillStyle = g;
      c.strokeStyle = '#6c92a6';
      lw = 0.85;
    } else if (isForged) {
      const g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
      g.addColorStop(0, '#ffe8b8');
      g.addColorStop(0.45, '#b8864a');
      g.addColorStop(1, '#3b2412');
      c.fillStyle = g;
      c.strokeStyle = '#8c6230';
      lw = 0.85;
    } else if (isHeavyLead) {
      const g = c.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.12, x, y, r);
      g.addColorStop(0, '#dce3ec');
      g.addColorStop(0.5, '#596373');
      g.addColorStop(1, '#1d2129');
      c.fillStyle = g;
      c.strokeStyle = '#111419';
      lw = 0.95;
    } else {
      // Lead ball (bright silver metallic marble)
      const g = c.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.12, x, y, r);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.55, '#c9d2de');
      g.addColorStop(1, '#586170');
      c.fillStyle = g;
      c.strokeStyle = '#2d323a';
      lw = 0.85;
    }

    const strokeR = Math.max(1, drawR - lw * 0.5);
    c.lineWidth = lw;
    c.beginPath();
    c.arc(x, y, strokeR, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.restore();
  }

  function drawChuteMechanism(c, plunger, isP0, activeBulletKind = 'lead') {
    const rodFrac = plunger?.pulling ? Math.min(1, plunger.pullPx / Math.max(1, plunger.rodMaxPx)) : 0;
    const svgDrop = rodFrac * 34; // push-head top aligns with slot frame (y=503 -> 537)
    const overRod = Boolean(plunger?.pulling && plunger.pullPx > plunger.rodMaxPx);
    const jitterX = overRod ? (Math.random() - 0.5) * (plunger.power >= 75 ? 2.4 : 1.2) : 0;

    // Dynamic upward launch power column: starts at current plunger/ball base, capped below top-right ☰ menu (FB-025)
    if (plunger?.pulling && plunger.power > 0) {
      const baseBottomY = Math.min(546, 503 + svgDrop);
      const minTopY = 98;
      const maxBarH = Math.max(80, baseBottomY - minTopY);
      const barH = (plunger.power / 100) * maxBarH;
      const topY = baseBottomY - barH;

      c.save();
      const grad = c.createLinearGradient(0, baseBottomY, 0, topY);
      grad.addColorStop(0, '#f5c84c');
      grad.addColorStop(0.5, '#ff8c38');
      grad.addColorStop(1, '#ff2e4c');
      c.fillStyle = grad;
      c.globalAlpha = 0.92;
      c.beginPath();
      c.roundRect(361, topY, 19, barH, 5);
      c.fill();

      c.globalAlpha = 1;
      c.font = '900 12.5px "Segoe UI", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'bottom';
      c.lineWidth = 3.2;
      c.strokeStyle = '#1a120a';
      c.strokeText(`${plunger.power}%`, 370.5, Math.max(minTopY - 4, topY - 4));
      c.fillStyle = plunger.power >= 75 ? '#ffd4db' : '#fff6d6';
      c.fillText(`${plunger.power}%`, 370.5, Math.max(minTopY - 4, topY - 4));
      c.restore();
    }

    c.save();
    c.globalAlpha = isP0 ? 1.0 : 0.42;

    // Spring line
    c.strokeStyle = '#b88332';
    c.lineWidth = 4;
    c.setLineDash([3, 3]);
    c.beginPath();
    c.moveTo(370.5, 511 + svgDrop);
    c.lineTo(370.5, 558);
    c.stroke();
    c.setLineDash([]);

    // Push head aligned flush with top of bottom slot frame (y=503)
    c.fillStyle = '#d4a454';
    c.strokeStyle = '#ffe09e';
    c.lineWidth = 1;
    c.beginPath();
    c.roundRect(361.5 + jitterX, 503 + svgDrop, 18, 7, 2);
    c.fill();
    c.stroke();

    // Resting feed ball slightly lowered to kiss top of push head (cy=496)
    if (isP0) {
      const ballKind = activeBulletKind === 'gold' ? 'gold' : 'lead';
      const meta = activeBulletKind && activeBulletKind !== 'lead' && activeBulletKind !== 'gold'
        ? { bulletId: activeBulletKind }
        : {};
      drawBall(c, { x: 370.5 + jitterX, y: 496 + svgDrop, r: activeBulletKind === 'heavy_lead' ? 6.4 : board.ballRadius, kind: ballKind, meta });
    }
    c.restore();
  }

  function render({ world, stageState, elementSnap, plunger, effects, isP0, partTargetPinIds = null, partTargetSlots = null }) {
    if (!world) return;
    if (computePinSignature() !== cachedPinSig) rebuildStaticLayer();

    const cssW = canvas.width / dpr;
    const cssH = canvas.height / dpr;
    const scale = Math.min(cssW / BOARD_VIEW.w, cssH / BOARD_VIEW.h);
    const ox = (cssW - BOARD_VIEW.w * scale) / 2 - BOARD_VIEW.x * scale;
    const oy = cssH - BOARD_VIEW.h * scale - BOARD_VIEW.y * scale; // bottom-aligned xMidYMax!

    const shake = effects?.getShakeOffset?.() ?? { x: 0, y: 0 };
    let chargeShakeX = 0;
    let chargeShakeY = 0;
    if (plunger?.pulling && plunger.power >= 75) {
      const amp = plunger.power >= 95
        ? 2.2
        : 1.1 + ((plunger.power - 75) / 20) * 0.35;
      chargeShakeX = (Math.random() - 0.5) * 2 * amp;
      chargeShakeY = (Math.random() - 0.5) * 2 * amp * 0.65;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    ctx.save();
    ctx.translate(ox + shake.x + chargeShakeX, oy + shake.y + chargeShakeY);
    ctx.scale(scale, scale);

    ctx.drawImage(staticCanvas, 0, 0, logicalW, logicalH);

    drawDynamicGears(ctx, world.time);
    drawElementStrips(ctx, elementSnap, world.time);
    drawFurnace(ctx, world.furnace, effects?.getFurnacePulse?.() ?? 0);
    drawValves(ctx, world.valves, world.time);
    drawCompoundOverlay(ctx, stageState);
    drawSlotsAndDividers(ctx, stageState);
    drawSteamJets(ctx, world.time);
    drawPartTargetRings(ctx, partTargetPinIds, world.time);
    drawPartTargetSlots(ctx, partTargetSlots, world.time);

    for (let i = 0; i < world.balls.length; i++) {
      drawBall(ctx, world.balls[i]);
    }

    drawChuteMechanism(ctx, plunger, isP0, stageState?.activeBulletKind || 'lead');

    if (effects) {
      effects.draw(ctx);
    }

    ctx.restore();
  }

  return {
    resize,
    rebuildStaticLayer,
    render
  };
}
