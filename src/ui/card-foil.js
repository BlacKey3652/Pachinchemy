/**
 * FB-097 / FB-098: Metal GPU-accelerated 2D <canvas> live pattern substrate,
 * 5-tier dual-direction holofoil overlays, and 3D tilt helpers.
 *
 * Replaces cross-<svg> <pattern> + filter:invert(1) + isolation/multiply layers
 * with 4 tiny retina offscreen alpha-mask tile canvases + 1 <canvas class="card-foil-canvas">
 * per visible card, eliminating WebKit CPU pattern re-rasterization on iPhone Safari.
 */

export function getCardPatternCat(card) {
  if (!card) return 'mod';
  if (card.kind === 'part' || card.catGroup === 'part') return 'part';
  if (card.kind === 'potion' || card.catGroup === 'potion') return 'potion';
  if (card.catGroup === 'array' || card.cat === 'array') return 'array';
  return 'mod';
}

export function buildCardFoilLayersHtml(patCat = 'mod') {
  const cat = patCat || 'mod';
  return `<canvas class="card-foil-canvas" data-pat-cat="${cat}" aria-hidden="true"></canvas>`;
}

const tiltStateMap = new WeakMap();

export function applyCard3DTilt(el, nx, ny, maxDeg, perspPx, liftCss = '') {
  if (!el) return;
  const cx = Math.max(-1, Math.min(1, nx));
  const cy = Math.max(-1, Math.min(1, ny));
  const rx = -cy * maxDeg;
  const ry = cx * maxDeg;
  const mx = 50 + cx * 42;
  const my = 50 + cy * 42;
  const hx = 50 - cx * 44;
  const hy = 50 - cy * 44;
  const ang = 126 + cx * 32 - cy * 18;
  const hxRev = 50 + cx * 46;
  const hyRev = 50 + cy * 46;
  const angRev = 38 - cx * 34 + cy * 22;
  const mag = Math.min(1, Math.hypot(cx, cy));
  const glareOp = 0.10 + mag * 0.42;

  el.style.setProperty('--mx', `${mx.toFixed(1)}%`);
  el.style.setProperty('--my', `${my.toFixed(1)}%`);
  el.style.setProperty('--holo-x', `${hx.toFixed(1)}%`);
  el.style.setProperty('--holo-y', `${hy.toFixed(1)}%`);
  el.style.setProperty('--holo-angle', `${ang.toFixed(1)}deg`);
  el.style.setProperty('--holo-x-rev', `${hxRev.toFixed(1)}%`);
  el.style.setProperty('--holo-y-rev', `${hyRev.toFixed(1)}%`);
  el.style.setProperty('--holo-angle-rev', `${angRev.toFixed(1)}deg`);
  el.style.setProperty('--glare-op', glareOp.toFixed(2));
  el.style.transform = `perspective(${perspPx}px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)${liftCss ? ` ${liftCss}` : ''}`;

  tiltStateMap.set(el, {
    active: true,
    mx,
    my,
    hx,
    hy,
    ang,
    hxRev,
    hyRev,
    angRev,
    glareOp
  });
}

export function resetCard3DTilt(el) {
  if (!el) return;
  el.style.transform = '';
  el.style.setProperty('--mx', '50%');
  el.style.setProperty('--my', '50%');
  el.style.setProperty('--holo-x', '50%');
  el.style.setProperty('--holo-y', '50%');
  el.style.setProperty('--holo-angle', '126deg');
  el.style.setProperty('--holo-x-rev', '50%');
  el.style.setProperty('--holo-y-rev', '50%');
  el.style.setProperty('--holo-angle-rev', '38deg');
  el.style.setProperty('--glare-op', '0');
  tiltStateMap.delete(el);
}

// ==================== Offscreen Alpha-Mask Tile Generators ====================

const TILE_SPECS = Object.freeze({
  mod: { bw: 56, bh: 56, lw: 28, lh: 28 },
  array: { bw: 60, bh: 104, lw: 30, lh: 51.9615 },
  part: { bw: 56, bh: 56, lw: 28, lh: 28 },
  potion: { bw: 44, bh: 88, lw: 22, lh: 44 }
});

const NHP_CENTERS = Object.freeze([
  [0, 0],
  [30, 0],
  [15, 25.9808],
  [0, 51.9615],
  [30, 51.9615]
]);

const NHP_MIDS = Object.freeze(
  Array.from({ length: 6 }, (_, k) => {
    const phi = Math.PI + k * (Math.PI / 3);
    return { mx: 15.0 * Math.cos(phi), my: -15.0 * Math.sin(phi) };
  })
);

const GEAR_CORNERS = Object.freeze([
  [0, 0],
  [32, 0],
  [0, 32],
  [32, 32]
]);

const GEAR_RIVETS = Object.freeze([
  [16, 0],
  [16, 32],
  [0, 16],
  [32, 16]
]);

const GEAR_TEETH = Object.freeze([
  [5.4, 0, 9.1, 0],
  [-9.1, 0, -5.4, 0],
  [0, 5.4, 0, 9.1],
  [0, -9.1, 0, -5.4],
  [3.82, 3.82, 6.43, 6.43],
  [-6.43, -6.43, -3.82, -3.82],
  [3.82, -3.82, 6.43, -6.43],
  [-6.43, 6.43, -3.82, 3.82]
]);

const MOD_SEGMENTS = Object.freeze([
  [3.7, 5.1, 12.3, 5.1],
  [3.7, 10.9, 12.3, 10.9],
  [19.7, 21.1, 28.3, 21.1],
  [19.7, 26.9, 28.3, 26.9],
  [21.1, 3.7, 21.1, 12.3],
  [26.9, 3.7, 26.9, 12.3],
  [5.1, 19.7, 5.1, 28.3],
  [10.9, 19.7, 10.9, 28.3]
]);

let potionPathsCache = null;
function getPotionPaths() {
  if (potionPathsCache) return potionPathsCache;
  if (typeof Path2D !== 'function') return null;
  potionPathsCache = {
    thick: new Path2D('M-36 3.9C-31.6 3.9 -28.4 8.1 -24 8.1C-19.6 8.1 -16.4 3.9 -12 3.9C-7.6 3.9 -4.4 8.1 0 8.1C4.4 8.1 7.6 3.9 12 3.9C16.4 3.9 19.6 8.1 24 8.1C28.4 8.1 31.6 3.9 36 3.9C40.4 3.9 43.6 8.1 48 8.1'),
    mid1: new Path2D('M-18 19.4C-13.6 19.4 -10.4 16.6 -6 16.6C-1.6 16.6 1.6 19.4 6 19.4C10.4 19.4 13.6 16.6 18 16.6C22.4 16.6 25.6 19.4 30 19.4C34.4 19.4 37.6 16.6 42 16.6'),
    thin: new Path2D('M-12 28.3C-7.6 28.3 -4.4 31.7 0 31.7C4.4 31.7 7.6 28.3 12 28.3C16.4 28.3 19.6 31.7 24 31.7C28.4 31.7 31.6 28.3 36 28.3C40.4 28.3 43.6 31.7 48 31.7C52.4 31.7 55.6 28.3 60 28.3'),
    mid2: new Path2D('M-18 43.4C-13.6 43.4 -10.4 40.6 -6 40.6C-1.6 40.6 1.6 43.4 6 43.4C10.4 43.4 13.6 40.6 18 40.6C22.4 40.6 25.6 43.4 30 43.4C34.4 43.4 37.6 40.6 42 40.6')
  };
  return potionPathsCache;
}

function drawGearMotif(ctx, x, y, rad) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rad);
  ctx.lineWidth = 3.35;
  ctx.beginPath();
  ctx.arc(0, 0, 4.58, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let i = 0; i < GEAR_TEETH.length; i++) {
    const s = GEAR_TEETH[i];
    ctx.moveTo(s[0], s[1]);
    ctx.lineTo(s[2], s[3]);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * Renders a white-on-transparent alpha mask tile for the given card pattern category at time `t` (seconds).
 * Exported for deterministic unit verification in sim.test.html.
 */
export function renderPatternTileToCanvas(cat, tileCanvas, t = 0) {
  const spec = TILE_SPECS[cat] || TILE_SPECS.mod;
  if (tileCanvas.width !== spec.bw) tileCanvas.width = spec.bw;
  if (tileCanvas.height !== spec.bh) tileCanvas.height = spec.bh;
  const ctx = tileCanvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, spec.bw, spec.bh);

  if (cat === 'mod') {
    ctx.setTransform(2 * 0.875, 0, 0, 2 * 0.875, 0, 0);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3.7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < MOD_SEGMENTS.length; i++) {
      const s = MOD_SEGMENTS[i];
      ctx.moveTo(s[0], s[1]);
      ctx.lineTo(s[2], s[3]);
    }
    ctx.stroke();
    return;
  }

  if (cat === 'array') {
    ctx.setTransform(spec.bw / spec.lw, 0, 0, spec.bh / spec.lh, 0, 0);
    const u = 0.5 - 0.5 * Math.cos(t * ((Math.PI * 2) / 10.0));
    const theta = (15 + 60 * u) * (Math.PI / 180);
    const rRing = 10.39 + 7.24 * u;
    const sCut = 15.0 * Math.cos(theta);
    const L = 17.102;
    const S0 = -3.12;
    const BRIDGE = 0.26;
    ctx.lineCap = 'butt';

    for (let c = 0; c < NHP_CENTERS.length; c++) {
      const [cx, cy] = NHP_CENTERS[c];
      ctx.save();
      ctx.translate(cx, cy);
      ctx.beginPath();
      ctx.moveTo(0, -17.5);
      ctx.lineTo(15.16, -8.75);
      ctx.lineTo(15.16, 8.75);
      ctx.lineTo(0, 17.5);
      ctx.lineTo(-15.16, 8.75);
      ctx.lineTo(-15.16, -8.75);
      ctx.closePath();
      ctx.clip();

      // Ring
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.94;
      ctx.beginPath();
      ctx.arc(0, 0, rRing, 0, Math.PI * 2);
      ctx.stroke();

      // Precompute 6 interlaced segment endpoints
      const backPath = new Path2D();
      const frontKPath = new Path2D();
      const frontWPath = new Path2D();
      for (let k = 0; k < 6; k++) {
        const { mx, my } = NHP_MIDS[k];
        const ang = k * (Math.PI / 3) - theta;
        const dx = Math.cos(ang);
        const dy = -Math.sin(ang);
        const bx1 = mx + sCut * dx;
        const by1 = my + sCut * dy;
        const bx2 = mx + L * dx;
        const by2 = my + L * dy;
        const fx1 = mx + S0 * dx;
        const fy1 = my + S0 * dy;
        const fx2w = mx + (sCut + BRIDGE) * dx;
        const fy2w = my + (sCut + BRIDGE) * dy;
        backPath.moveTo(bx1, by1);
        backPath.lineTo(bx2, by2);
        frontKPath.moveTo(fx1, fy1);
        frontKPath.lineTo(bx1, by1);
        frontWPath.moveTo(fx1, fy1);
        frontWPath.lineTo(fx2w, fy2w);
      }

      // Back bar knockout + white stroke
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 3.78;
      ctx.stroke(backPath);

      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.94;
      ctx.stroke(backPath);

      // Front bar knockout + white stroke
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 3.78;
      ctx.stroke(frontKPath);

      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.94;
      ctx.stroke(frontWPath);

      ctx.restore();
    }
    return;
  }

  if (cat === 'part') {
    ctx.setTransform(2 * 0.875, 0, 0, 2 * 0.875, 0, 0);
    const deg = (t * 17.2) % 360;
    const radCW = ((22.5 + deg) * Math.PI) / 180;
    const radCCW = (-deg * Math.PI) / 180;
    ctx.strokeStyle = '#fff';
    ctx.fillStyle = '#fff';
    drawGearMotif(ctx, 16, 16, radCW);
    for (let i = 0; i < GEAR_CORNERS.length; i++) {
      drawGearMotif(ctx, GEAR_CORNERS[i][0], GEAR_CORNERS[i][1], radCCW);
    }
    ctx.beginPath();
    for (let i = 0; i < GEAR_RIVETS.length; i++) {
      const rv = GEAR_RIVETS[i];
      ctx.moveTo(rv[0] + 2.45, rv[1]);
      ctx.arc(rv[0], rv[1], 2.45, 0, Math.PI * 2);
    }
    ctx.fill();
    return;
  }

  // potion: 4 wavy bands rising upward, thick right, thin left, medium static
  const paths = getPotionPaths();
  if (!paths) return;
  ctx.setTransform(spec.bw / 24, 0, 0, spec.bh / 48, 0, 0);
  const wy = -((t * 1.75) % 48);
  const wx = (t * 2.8) % 24;
  ctx.strokeStyle = '#fff';
  ctx.lineCap = 'butt';

  for (let row = 0; row < 2; row++) {
    const yOff = wy + row * 48;
    ctx.save();
    ctx.translate(wx, yOff);
    ctx.lineWidth = 5.8;
    ctx.stroke(paths.thick);
    ctx.restore();

    ctx.save();
    ctx.translate(0, yOff);
    ctx.lineWidth = 3.7;
    ctx.stroke(paths.mid1);
    ctx.stroke(paths.mid2);
    ctx.restore();

    ctx.save();
    ctx.translate(-wx, yOff);
    ctx.lineWidth = 1.9;
    ctx.stroke(paths.thin);
    ctx.restore();
  }
}

// ==================== 5-Tier Dual-Direction Holofoil Renderer ====================

const RARITY_OPACITY = Object.freeze({
  R: { plate: 0.24, motif: 0.54 },
  SR: { plate: 0.32, motif: 0.64 },
  UR: { plate: 0.36, motif: 0.72 },
  LR: { plate: 0.38, motif: 0.76 }
});

function getCardRarity(cardEl) {
  const cl = cardEl.classList;
  if (cl.contains('r-LR')) return 'LR';
  if (cl.contains('r-UR')) return 'UR';
  if (cl.contains('r-SR')) return 'SR';
  if (cl.contains('r-R')) return 'R';
  return 'N';
}

function getIdlePeriod(rarity, isInspect) {
  if (isInspect) {
    if (rarity === 'R') return 6.5;
    if (rarity === 'SR') return 5.6;
    if (rarity === 'UR') return 4.8;
    if (rarity === 'LR') return 4.0;
    return 0;
  }
  if (rarity === 'UR') return 5.2;
  if (rarity === 'LR') return 4.0;
  return 0;
}

/**
 * Computes a linear gradient mimicking CSS `linear-gradient(angDeg, ...)` swept over a
 * virtual gradient box centered at `(posXPct, posYPct)` of size `scalePct`.
 */
function makeSweepGradient(ctx, w, h, angDeg, posXPct, posYPct, scalePct = 260) {
  const rad = ((angDeg - 90) * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  const halfSpan = (Math.abs(dx) * w + Math.abs(dy) * h) * 0.5 * (scalePct / 100);
  const cx = w * 0.5 + ((50 - posXPct) / 100) * w * (scalePct / 100 - 1) * 0.65;
  const cy = h * 0.5 + ((50 - posYPct) / 100) * h * (scalePct / 100 - 1) * 0.65;
  return ctx.createLinearGradient(
    cx - dx * halfSpan,
    cy - dy * halfSpan,
    cx + dx * halfSpan,
    cy + dy * halfSpan
  );
}

function fillPlateGradient(ctx, w, h, rarity, s) {
  const scalePct = rarity === 'UR' ? 280 : rarity === 'LR' ? 340 : 260;
  const g = makeSweepGradient(ctx, w, h, s.angRev, s.hxRev, s.hyRev, scalePct);
  if (rarity === 'R') {
    g.addColorStop(0.22, 'rgba(148,176,210,0)');
    g.addColorStop(0.40, 'rgba(148,176,210,0.16)');
    g.addColorStop(0.50, 'rgba(208,226,248,0.28)');
    g.addColorStop(0.60, 'rgba(140,168,204,0.14)');
    g.addColorStop(0.78, 'rgba(140,168,204,0)');
  } else if (rarity === 'SR') {
    g.addColorStop(0.16, 'rgba(46,56,178,0)');
    g.addColorStop(0.32, 'rgba(46,56,178,0.28)');
    g.addColorStop(0.48, 'rgba(96,72,210,0.34)');
    g.addColorStop(0.64, 'rgba(78,128,224,0.26)');
    g.addColorStop(0.82, 'rgba(78,128,224,0)');
  } else if (rarity === 'UR') {
    g.addColorStop(0.14, 'rgba(156,96,18,0)');
    g.addColorStop(0.30, 'rgba(156,96,18,0.28)');
    g.addColorStop(0.48, 'rgba(222,168,46,0.34)');
    g.addColorStop(0.56, 'rgba(244,218,136,0.38)');
    g.addColorStop(0.72, 'rgba(176,112,22,0.24)');
    g.addColorStop(0.88, 'rgba(176,112,22,0)');
  } else {
    // LR repeating rainbow plate
    for (let rep = 0; rep < 2; rep++) {
      const o = rep * 0.5;
      g.addColorStop(o + 0.0, 'rgba(64,192,244,0.30)');
      g.addColorStop(o + 0.0833, 'rgba(148,96,240,0.30)');
      g.addColorStop(o + 0.1667, 'rgba(232,86,192,0.28)');
      g.addColorStop(o + 0.25, 'rgba(236,84,124,0.28)');
      g.addColorStop(o + 0.3333, 'rgba(236,182,66,0.28)');
      g.addColorStop(o + 0.4167, 'rgba(76,214,146,0.28)');
    }
    g.addColorStop(1.0, 'rgba(64,192,244,0.30)');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function fillMotifGradient(ctx, w, h, rarity, s) {
  const scalePct = rarity === 'UR' ? 280 : rarity === 'LR' ? 340 : 260;
  const g = makeSweepGradient(ctx, w, h, s.ang, s.hx, s.hy, scalePct);
  if (rarity === 'R') {
    g.addColorStop(0.26, 'rgba(166,196,232,0)');
    g.addColorStop(0.42, 'rgba(166,196,232,0.42)');
    g.addColorStop(0.50, 'rgba(242,248,255,0.78)');
    g.addColorStop(0.58, 'rgba(160,190,226,0.40)');
    g.addColorStop(0.74, 'rgba(160,190,226,0)');
  } else if (rarity === 'SR') {
    g.addColorStop(0.14, 'rgba(56,70,210,0.55)');
    g.addColorStop(0.36, 'rgba(128,94,246,0.78)');
    g.addColorStop(0.50, 'rgba(196,216,255,0.92)');
    g.addColorStop(0.64, 'rgba(86,128,248,0.76)');
    g.addColorStop(0.86, 'rgba(74,62,204,0.55)');
  } else if (rarity === 'UR') {
    g.addColorStop(0.12, 'rgba(148,88,12,0.58)');
    g.addColorStop(0.36, 'rgba(232,174,44,0.82)');
    g.addColorStop(0.50, 'rgba(255,244,192,0.96)');
    g.addColorStop(0.64, 'rgba(236,178,48,0.80)');
    g.addColorStop(0.88, 'rgba(164,98,16,0.58)');
  } else {
    // LR repeating rainbow motif
    for (let rep = 0; rep < 2; rep++) {
      const o = rep * 0.5;
      g.addColorStop(o + 0.0, 'rgba(255,86,138,0.80)');
      g.addColorStop(o + 0.0833, 'rgba(255,198,72,0.84)');
      g.addColorStop(o + 0.1667, 'rgba(96,242,158,0.82)');
      g.addColorStop(o + 0.25, 'rgba(68,214,255,0.86)');
      g.addColorStop(o + 0.3333, 'rgba(164,112,255,0.84)');
      g.addColorStop(o + 0.4167, 'rgba(252,98,212,0.82)');
    }
    g.addColorStop(1.0, 'rgba(255,86,138,0.80)');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Mouse/tilt radial hotspot
  const rx = (s.mx / 100) * w;
  const ry = (s.my / 100) * h;
  const rHot = Math.max(w, h) * 0.55;
  const rg = ctx.createRadialGradient(rx, ry, 0, rx, ry, rHot);
  if (rarity === 'R') {
    rg.addColorStop(0, 'rgba(235,246,255,0.58)');
    rg.addColorStop(1, 'rgba(235,246,255,0)');
  } else if (rarity === 'SR') {
    rg.addColorStop(0, 'rgba(206,222,255,0.72)');
    rg.addColorStop(1, 'rgba(206,222,255,0)');
  } else if (rarity === 'UR') {
    rg.addColorStop(0, 'rgba(255,246,196,0.78)');
    rg.addColorStop(1, 'rgba(255,246,196,0)');
  } else {
    rg.addColorStop(0, 'rgba(255,255,255,0.72)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
  }
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, w, h);
}

function drawGlare(ctx, w, h, rarity, s) {
  if (s.glareOp <= 0.005) return;
  const gx = (s.mx / 100) * w;
  const gy = (s.my / 100) * h;
  const maxR = Math.max(w, h) * 0.68;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = s.glareOp;

  const rg = ctx.createRadialGradient(gx, gy, 0, gx, gy, maxR);
  if (rarity === 'R') {
    rg.addColorStop(0, 'rgba(210,232,255,0.20)');
    rg.addColorStop(1, 'rgba(210,232,255,0)');
  } else if (rarity === 'SR') {
    rg.addColorStop(0, 'rgba(164,192,255,0.24)');
    rg.addColorStop(0.58, 'rgba(88,78,220,0.10)');
    rg.addColorStop(1, 'rgba(88,78,220,0)');
  } else if (rarity === 'UR') {
    rg.addColorStop(0, 'rgba(255,238,168,0.28)');
    rg.addColorStop(0.58, 'rgba(220,164,42,0.11)');
    rg.addColorStop(1, 'rgba(220,164,42,0)');
  } else {
    rg.addColorStop(0, 'rgba(255,255,255,0.30)');
    rg.addColorStop(0.55, 'rgba(128,214,248,0.12)');
    rg.addColorStop(1, 'rgba(128,214,248,0)');
  }
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, w, h);

  if (rarity === 'LR') {
    const ox = ((100 - s.mx) / 100) * w;
    const oy = ((100 - s.my) / 100) * h;
    const rg2 = ctx.createRadialGradient(ox, oy, 0, ox, oy, Math.max(w, h) * 0.54);
    rg2.addColorStop(0, 'rgba(240,128,208,0.14)');
    rg2.addColorStop(1, 'rgba(240,128,208,0)');
    ctx.fillStyle = rg2;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

function rectsOverlap(a, b) {
  return a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
}

let patternLoopStarted = false;

/**
 * Single lightweight rAF loop rendering 4 tiny alpha-mask tiles and compositing ONLY
 * visibly displayed card <canvas class="card-foil-canvas"> elements on GPU.
 */
export function startCardPatternLoop() {
  if (patternLoopStarted) return;
  patternLoopStarted = true;

  const phoneScreen = document.getElementById('phoneScreen');
  const inspectBackdrop = document.getElementById('inspectBackdrop');
  const settleModal = document.getElementById('settleModal');
  const dragGhost = document.getElementById('dragGhost');

  // Allocate 4 tiny offscreen tile canvases + 1 shared scratch buffer
  const tiles = {
    mod: document.createElement('canvas'),
    array: document.createElement('canvas'),
    part: document.createElement('canvas'),
    potion: document.createElement('canvas')
  };
  // mod tile is static (animated solely by pattern transform matrix)
  renderPatternTileToCanvas('mod', tiles.mod, 0);

  const scratch = document.createElement('canvas');
  const scratchCtx = scratch.getContext('2d');
  const canSetTransform = typeof DOMMatrix === 'function';

  let t = 0;
  let lastTs = performance.now();

  const tick = (now) => {
    const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
    lastTs = now;

    if (!document.hidden && phoneScreen && scratchCtx) {
      t += dt;

      const inspectOpen = Boolean(inspectBackdrop?.classList.contains('show'));
      const candidates = inspectOpen
        ? inspectBackdrop.querySelectorAll('.card-foil-canvas')
        : phoneScreen.querySelectorAll('.card-foil-canvas');

      if (candidates.length > 0) {
        const screenRect = phoneScreen.getBoundingClientRect();
        const drawerOpen = phoneScreen.classList.contains('drawer-open');
        const isBuy = phoneScreen.classList.contains('phase-buy');
        const settleOpen = Boolean(settleModal?.classList.contains('show'));
        const ghostShown = Boolean(dragGhost?.classList.contains('show'));
        const dpr = Math.min(2, window.devicePixelRatio || 1);

        const visible = [];
        const neededCats = new Set();

        for (let i = 0; i < candidates.length; i++) {
          const canvas = candidates[i];
          const cardEl = canvas.parentElement;
          if (!cardEl) continue;

          if (!inspectOpen) {
            if (
              cardEl.classList.contains('is-sold') ||
              cardEl.classList.contains('is-empty') ||
              cardEl.classList.contains('is-drag-origin')
            ) continue;
            if (!settleOpen && settleModal && settleModal.contains(canvas)) continue;
            if (!ghostShown && dragGhost && dragGhost.contains(canvas)) continue;
            if (!isBuy && !drawerOpen && canvas.closest('#shopLayer')) continue;
          } else {
            if (cardEl.classList.contains('type-hazard')) continue;
          }

          const cssW = canvas.clientWidth || cardEl.clientWidth;
          const cssH = canvas.clientHeight || cardEl.clientHeight;
          if (cssW < 2 || cssH < 2) continue;

          if (!inspectOpen) {
            const cr = canvas.getBoundingClientRect();
            if (!rectsOverlap(cr, screenRect)) continue;
            const bpGrid = canvas.closest('.bp-grid');
            if (bpGrid && !rectsOverlap(cr, bpGrid.getBoundingClientRect())) continue;
          }

          const cat = canvas.dataset.patCat || 'mod';
          neededCats.add(cat);
          visible.push({ canvas, cardEl, cat, cssW, cssH, isInspect: inspectOpen });
        }

        if (visible.length > 0) {
          // Redraw ONLY dynamic tiles that have at least one visible card
          if (neededCats.has('array')) renderPatternTileToCanvas('array', tiles.array, t);
          if (neededCats.has('part')) renderPatternTileToCanvas('part', tiles.part, t);
          if (neededCats.has('potion')) renderPatternTileToCanvas('potion', tiles.potion, t);

          const modShift = (t * 2.4) % (28 * Math.SQRT2);

          for (let i = 0; i < visible.length; i++) {
            const item = visible[i];
            const { canvas, cardEl, cat, cssW, cssH, isInspect } = item;
            const bw = Math.max(1, Math.round(cssW * dpr));
            const bh = Math.max(1, Math.round(cssH * dpr));
            if (canvas.width !== bw) canvas.width = bw;
            if (canvas.height !== bh) canvas.height = bh;

            const ctx = canvas.getContext('2d');
            if (!ctx) continue;

            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 1;
            ctx.clearRect(0, 0, cssW, cssH);

            const pat = ctx.createPattern(tiles[cat] || tiles.mod, 'repeat');
            if (!pat) continue;
            if (canSetTransform && pat.setTransform) {
              if (cat === 'mod') {
                pat.setTransform(new DOMMatrix().translate(0, modShift).rotate(45).scale(0.5));
              } else if (cat === 'array') {
                pat.setTransform(new DOMMatrix().scale(30 / 60, 51.9615 / 104));
              } else {
                pat.setTransform(new DOMMatrix().scale(0.5));
              }
            }

            // Layer 0: Subtle base pattern substrate (0.11 opacity)
            ctx.globalAlpha = 0.11;
            ctx.fillStyle = pat;
            ctx.fillRect(0, 0, cssW, cssH);

            const rarity = getCardRarity(cardEl);
            if (rarity === 'N') continue;

            const ops = RARITY_OPACITY[rarity];
            const tilt = tiltStateMap.get(cardEl);
            let s;
            if (tilt && tilt.active) {
              s = tilt;
            } else {
              const period = getIdlePeriod(rarity, isInspect);
              const p = period > 0 ? 0.5 - 0.5 * Math.cos(t * ((Math.PI * 2) / period)) : 0.5;
              s = {
                mx: 50,
                my: 50,
                hx: period > 0 ? 15 + 70 * p : 50,
                hy: period > 0 ? 25 + 50 * p : 50,
                ang: 126,
                hxRev: period > 0 ? 85 - 70 * p : 50,
                hyRev: period > 0 ? 25 + 50 * p : 50,
                angRev: 38,
                glareOp: 0
              };
            }

            // Ensure shared scratch buffer fits current card
            if (scratch.width < bw) scratch.width = bw;
            if (scratch.height < bh) scratch.height = bh;

            // Layer 1: Plate counter-sheen (inverted mask via destination-out — ZERO filter:invert!)
            scratchCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
            scratchCtx.globalCompositeOperation = 'source-over';
            scratchCtx.globalAlpha = 1;
            scratchCtx.clearRect(0, 0, cssW, cssH);
            fillPlateGradient(scratchCtx, cssW, cssH, rarity, s);
            scratchCtx.globalCompositeOperation = 'destination-out';
            scratchCtx.fillStyle = pat;
            scratchCtx.fillRect(0, 0, cssW, cssH);

            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = ops.plate;
            ctx.drawImage(scratch, 0, 0, bw, bh, 0, 0, cssW, cssH);

            // Layer 2: Motif forward glint (positive mask via destination-in)
            scratchCtx.globalCompositeOperation = 'source-over';
            scratchCtx.clearRect(0, 0, cssW, cssH);
            fillMotifGradient(scratchCtx, cssW, cssH, rarity, s);
            scratchCtx.globalCompositeOperation = 'destination-in';
            scratchCtx.fillStyle = pat;
            scratchCtx.fillRect(0, 0, cssW, cssH);

            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = ops.motif;
            ctx.drawImage(scratch, 0, 0, bw, bh, 0, 0, cssW, cssH);

            // Layer 3: Interactive tilt glare
            drawGlare(ctx, cssW, cssH, rarity, s);
          }
        }
      }
    }

    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/**
 * Desktop-only hover 3D micro-tilt on small cards (@media (hover: hover) and (pointer: fine)).
 */
export function initDesktopSmallCardHoverTilt({ rootEl, isSuppressed } = {}) {
  if (!rootEl) return { clearHoverTilt: () => {} };
  let hovered = null;
  const canHover = () => window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
  const SMALL_SEL = [
    '.shop-card:not(.is-sold):not(.is-drag-origin):not(.card-nudge):not(.is-denied-shake):not(.pack-card-enter)',
    '.slot-card:not(.is-empty):not(.is-drag-origin):not(.dock-pop):not(.card-nudge):not(.is-denied-shake):not(.sealed)'
  ].join(', ');

  function clearHoverTilt() {
    if (!hovered) return;
    hovered.classList.remove('is-hover-tilting');
    resetCard3DTilt(hovered);
    hovered = null;
  }

  rootEl.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !canHover() || isSuppressed?.()) {
      clearHoverTilt();
      return;
    }
    const target = e.target?.closest?.(SMALL_SEL);
    if (!target || !rootEl.contains(target)) {
      clearHoverTilt();
      return;
    }
    if (hovered && hovered !== target) clearHoverTilt();
    hovered = target;
    const r = target.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const nx = (e.clientX - (r.left + r.width / 2)) / (r.width * 0.5);
    const ny = (e.clientY - (r.top + r.height / 2)) / (r.height * 0.5);
    target.classList.add('is-hover-tilting');
    applyCard3DTilt(target, nx, ny, 10, 420, 'translateY(-3px) scale(1.03)');
  });

  rootEl.addEventListener('pointerdown', clearHoverTilt, true);
  rootEl.addEventListener('pointerleave', clearHoverTilt);

  return { clearHoverTilt };
}
