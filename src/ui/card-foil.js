/**
 * FB-097: Shared live-animated 4-category SVG pattern substrate,
 * 5-tier dual-direction holofoil overlays, and 3D tilt helpers.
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
  const u = `url(#pat-${cat})`;
  return `<span class="card-pattern" aria-hidden="true"><svg class="pat-svg" aria-hidden="true"><rect class="pat-fill-rect" width="100%" height="100%" fill="${u}"/></svg></span><span class="card-foil" aria-hidden="true"><span class="foil-grad foil-grad-rev"></span><svg class="pat-mask-svg is-inv" aria-hidden="true"><rect class="pat-fill-rect" width="100%" height="100%" fill="${u}"/></svg></span><span class="card-pattern-foil" aria-hidden="true"><span class="foil-grad foil-grad-fwd"></span><svg class="pat-mask-svg" aria-hidden="true"><rect class="pat-fill-rect" width="100%" height="100%" fill="${u}"/></svg></span><span class="card-glare" aria-hidden="true"></span>`;
}

export function applyCard3DTilt(el, nx, ny, maxDeg, perspPx, liftCss = '') {
  if (!el) return;
  const cx = Math.max(-1, Math.min(1, nx));
  const cy = Math.max(-1, Math.min(1, ny));
  const rx = (-cy * maxDeg).toFixed(2);
  const ry = (cx * maxDeg).toFixed(2);
  const mx = (50 + cx * 42).toFixed(1);
  const my = (50 + cy * 42).toFixed(1);
  const hx = (50 - cx * 44).toFixed(1);
  const hy = (50 - cy * 44).toFixed(1);
  const ang = (126 + cx * 32 - cy * 18).toFixed(1);
  const hxRev = (50 + cx * 46).toFixed(1);
  const hyRev = (50 + cy * 46).toFixed(1);
  const angRev = (38 - cx * 34 + cy * 22).toFixed(1);
  const mag = Math.min(1, Math.hypot(cx, cy));
  el.style.setProperty('--mx', `${mx}%`);
  el.style.setProperty('--my', `${my}%`);
  el.style.setProperty('--holo-x', `${hx}%`);
  el.style.setProperty('--holo-y', `${hy}%`);
  el.style.setProperty('--holo-angle', `${ang}deg`);
  el.style.setProperty('--holo-x-rev', `${hxRev}%`);
  el.style.setProperty('--holo-y-rev', `${hyRev}%`);
  el.style.setProperty('--holo-angle-rev', `${angRev}deg`);
  el.style.setProperty('--glare-op', (0.10 + mag * 0.42).toFixed(2));
  el.style.transform = `perspective(${perspPx}px) rotateX(${rx}deg) rotateY(${ry}deg)${liftCss ? ` ${liftCss}` : ''}`;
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
}

let patternLoopStarted = false;

/**
 * Single lightweight rAF loop updating ONLY the 4 shared <pattern> defs in #fb97PatDefs.
 */
export function startCardPatternLoop() {
  if (patternLoopStarted) return;
  const defsRoot = document.getElementById('fb97PatDefs');
  if (!defsRoot) return;
  patternLoopStarted = true;

  const patMod = document.getElementById('pat-mod');
  const nhpRings = Array.from(defsRoot.querySelectorAll('#pat-array .fb97-nhp-ring'));
  const nhpBackK = Array.from(defsRoot.querySelectorAll('#pat-array .fb97-nhp-back-k'));
  const nhpBackW = Array.from(defsRoot.querySelectorAll('#pat-array .fb97-nhp-back-w'));
  const nhpFrontK = Array.from(defsRoot.querySelectorAll('#pat-array .fb97-nhp-front-k'));
  const nhpFrontW = Array.from(defsRoot.querySelectorAll('#pat-array .fb97-nhp-front-w'));
  const gearCenter = document.getElementById('fb97GearCenter');
  const gearsCCW = Array.from(defsRoot.querySelectorAll('#pat-part .fb97-gear-ccw'));
  const waveUp = document.getElementById('fb97WaveUp');
  const wavesThick = Array.from(defsRoot.querySelectorAll('#pat-potion .fb97-wave-thick'));
  const wavesThin = Array.from(defsRoot.querySelectorAll('#pat-potion .fb97-wave-thin'));

  const nhpMids = Array.from({ length: 6 }, (_, k) => {
    const phi = Math.PI + k * (Math.PI / 3);
    return { mx: 15.0 * Math.cos(phi), my: -15.0 * Math.sin(phi) };
  });

  function updateArrayPattern(u) {
    if (!nhpRings.length) return;
    const theta = (15 + 60 * u) * (Math.PI / 180);
    const rRing = (10.39 + 7.24 * u).toFixed(2);
    const sCut = 15.0 * Math.cos(theta);
    const L = 17.102;
    const S0 = -3.12;
    const BRIDGE = 0.26;
    let dBack = '';
    let dFrontK = '';
    let dFrontW = '';
    for (let k = 0; k < 6; k++) {
      const { mx, my } = nhpMids[k];
      const ang = k * (Math.PI / 3) - theta;
      const dx = Math.cos(ang);
      const dy = -Math.sin(ang);
      const bx1 = (mx + sCut * dx).toFixed(2);
      const by1 = (my + sCut * dy).toFixed(2);
      const bx2 = (mx + L * dx).toFixed(2);
      const by2 = (my + L * dy).toFixed(2);
      const fx1 = (mx + S0 * dx).toFixed(2);
      const fy1 = (my + S0 * dy).toFixed(2);
      const fx2w = (mx + (sCut + BRIDGE) * dx).toFixed(2);
      const fy2w = (my + (sCut + BRIDGE) * dy).toFixed(2);
      dBack += `M${bx1} ${by1}L${bx2} ${by2}`;
      dFrontK += `M${fx1} ${fy1}L${bx1} ${by1}`;
      dFrontW += `M${fx1} ${fy1}L${fx2w} ${fy2w}`;
    }
    for (let i = 0; i < nhpRings.length; i++) nhpRings[i].setAttribute('r', rRing);
    for (let i = 0; i < nhpBackK.length; i++) nhpBackK[i].setAttribute('d', dBack);
    for (let i = 0; i < nhpBackW.length; i++) nhpBackW[i].setAttribute('d', dBack);
    for (let i = 0; i < nhpFrontK.length; i++) nhpFrontK[i].setAttribute('d', dFrontK);
    for (let i = 0; i < nhpFrontW.length; i++) nhpFrontW[i].setAttribute('d', dFrontW);
  }

  // Render frame 0 synchronously so hex weave is immediately visible on first paint
  updateArrayPattern(0);

  let t = 0;
  let lastTs = performance.now();
  const tick = (now) => {
    const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
    lastTs = now;
    if (!document.hidden) {
      t += dt;
      // 1. mod: 45° anti-slip steel tread plate steady vertical downward drift (~2.4 px/s)
      if (patMod) {
        const shift = ((t * 2.4) % (28 * Math.SQRT2)).toFixed(2);
        patMod.setAttribute('patternTransform', `translate(0, ${shift}) rotate(45)`);
      }
      // 2. array: Pointy-top Hex Weave 10.0s ease-in-out cycle
      const u = 0.5 - 0.5 * Math.cos(t * ((Math.PI * 2) / 10.0));
      updateArrayPattern(u);
      // 3. part: Meshing 8-tooth gears counter-rotation (center 22.5° CW, corners 0° CCW at 17.2 deg/s)
      const deg = (t * 17.2) % 360;
      if (gearCenter) gearCenter.setAttribute('transform', `translate(16,16) rotate(${(22.5 + deg).toFixed(2)})`);
      for (let i = 0; i < gearsCCW.length; i++) {
        const g = gearsCCW[i];
        g.setAttribute('transform', `translate(${g.dataset.gx},${g.dataset.gy}) rotate(${(-deg).toFixed(2)})`);
      }
      // 4. potion: Thick right, thin left, medium still, whole field rises upward
      if (waveUp) waveUp.setAttribute('transform', `translate(0, ${(-((t * 1.75) % 48)).toFixed(2)})`);
      const wx = ((t * 2.8) % 24).toFixed(2);
      const wxNeg = (-((t * 2.8) % 24)).toFixed(2);
      for (let i = 0; i < wavesThick.length; i++) wavesThick[i].setAttribute('transform', `translate(${wx}, 0)`);
      for (let i = 0; i < wavesThin.length; i++) wavesThin[i].setAttribute('transform', `translate(${wxNeg}, 0)`);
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
