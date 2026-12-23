/**
 * Bottom unified dock (4 rows: Wuxing counters, base score gauge, 5 reserved card slots, dual wallet)
 * + 1:1 finger-tracking vertical cabinet drawer drag with anti-stick guards and auto-pause threshold.
 */
import { TUNING } from '../rules/tuning.js';
import { BOARD_VIEW } from '../render/board-painter.js';

export function createDockController({
  run,
  statusBar,
  canSlideDrawer,
  isDrawerOpen,
  setDrawerOpen,
  onDragPauseChange,
  getDragLockUntil
}) {
  const slider = document.getElementById('cabinetSlider');
  const mainStage = document.getElementById('mainStage');
  const bottomDock = document.getElementById('bottomDock');
  const boardBar = document.getElementById('boardStatusBar');
  const plungerKnob = document.getElementById('plungerKnob');
  const boardCanvasBox = document.getElementById('boardCanvasBox');
  const rowElements = document.getElementById('rowElements');
  const rowElementsInner = document.getElementById('rowElementsInner');
  const rowCards = document.getElementById('rowCards');
  const plungerHitZone = document.getElementById('plungerHitZone');
  const previewReturnZone = document.getElementById('previewReturnZone');

  const gaugeLead = document.getElementById('gaugeLead');
  const gaugeStone = document.getElementById('gaugeStone');
  const gaugeCore = document.getElementById('gaugeCore');
  const gaugeMult = document.getElementById('gaugeMult');

  const walletGold = document.getElementById('walletGold');
  const walletStone = document.getElementById('walletStone');
  const fixedWalletGold = document.getElementById('fixedWalletGold');
  const fixedWalletStone = document.getElementById('fixedWalletStone');

  function alignPocketsAndPlunger() {
    const w = boardCanvasBox.clientWidth;
    const h = boardCanvasBox.clientHeight;
    if (!w || !h) return;

    const scale = Math.min(w / BOARD_VIEW.w, h / BOARD_VIEW.h);
    const ox = (w - BOARD_VIEW.w * scale) / 2 - BOARD_VIEW.x * scale;
    const oy = h - BOARD_VIEW.h * scale - BOARD_VIEW.y * scale;

    const dockPadLeft = parseFloat(getComputedStyle(bottomDock).paddingLeft) || 6;
    const pLeft = ox + 12 * scale - dockPadLeft;
    const pWidth = (355 - 12) * scale;
    const cLeft = ox + 355 * scale - dockPadLeft + 2;
    const cWidth = Math.max(18, (386 - 355) * scale - 2);

    rowElements.style.setProperty('--pockets-left', `${pLeft.toFixed(1)}px`);
    rowElements.style.setProperty('--pockets-width', `${pWidth.toFixed(1)}px`);
    rowElements.style.setProperty('--chute-left', `${cLeft.toFixed(1)}px`);
    rowElements.style.setProperty('--chute-width', `${cWidth.toFixed(1)}px`);

    // Align preview-mode "Return to Shop" clickable zone across nearly the full slot divider height (x=12..355, y=455..548)
    // Future board-modification mode (installing parts on pins/slots) hides this overlay so editing isn't blocked.
    if (previewReturnZone) {
      previewReturnZone.style.left = `${(ox + 12 * scale).toFixed(1)}px`;
      previewReturnZone.style.width = `${((355 - 12) * scale).toFixed(1)}px`;
      previewReturnZone.style.top = `${(oy + 455 * scale).toFixed(1)}px`;
      previewReturnZone.style.height = `${((548 - 455) * scale).toFixed(1)}px`;
    }

    const laneCenterX = ox + 370.5 * scale;
    const laneW = Math.max(28, (386 - 355) * scale + 6);
    const ballTopFromBottom = (BOARD_VIEW.y + BOARD_VIEW.h - 468) * scale;
    plungerHitZone.style.left = `${(laneCenterX - laneW / 2).toFixed(1)}px`;
    plungerHitZone.style.width = `${laneW.toFixed(1)}px`;
    plungerHitZone.style.height = `${Math.max(64, ballTopFromBottom).toFixed(1)}px`;
    plungerHitZone.style.bottom = '0px';
  }

  function measureCardSize() {
    alignPocketsAndPlunger();
    const first = rowCards.querySelector('.slot-card');
    if (!first) return;
    const cw = first.offsetWidth;
    const ch = first.offsetHeight;
    if (cw > 0 && ch > 0) {
      const root = document.documentElement.style;
      root.setProperty('--card-w', `${cw}px`);
      root.setProperty('--card-h', `${ch}px`);
      root.setProperty('--card-ratio', (cw / ch).toFixed(4));
    }
  }

  function renderCards(sealedIdx = -1) {
    rowCards.innerHTML = '';
    for (let i = 0; i < run.cardSlotCap; i++) {
      const card = run.equippedCards[i];
      const el = document.createElement('div');
      const isSealed = i === sealedIdx && run.macroMode === 'play';
      if (!card) {
        el.className = `slot-card empty${isSealed ? ' sealed' : ''}`;
        el.innerHTML = isSealed ? `<div class="seal-lock">🔒</div>` : `<span>槽 ${i + 1}</span>`;
      } else {
        el.className = `slot-card${isSealed ? ' sealed' : ''}`;
        el.innerHTML = `<div class="sc-title">${card.name}</div>${isSealed ? '<div class="seal-lock">🔒</div>' : ''}`;
      }
      rowCards.appendChild(el);
    }
    requestAnimationFrame(measureCardSize);
  }

  function renderWuxing() {
    const items = rowElementsInner.querySelectorAll('.el-counter');
    items.forEach((node) => {
      const g = Number(node.dataset.g);
      const val = run.slotPotionBonus[g] || 0;
      const valSpan = node.querySelector('span:last-child');
      if (valSpan) valSpan.textContent = `+${val}`;
    });
  }

  function update(stageState) {
    renderWuxing();

    const params = stageState?.params ?? {
      base: TUNING.BASE_SCORES,
      machineMult: TUNING.MACHINE_MULT
    };
    gaugeLead.textContent = String(params.base.lead);
    gaugeStone.textContent = String(params.base.red_stone);
    gaugeCore.textContent = String(params.base.core);
    gaugeMult.textContent = `×${Number(params.machineMult).toFixed(1)}`;

    const gStr = String(run.gold);
    const sStr = String(run.redStoneCurrency);
    walletGold.textContent = gStr;
    walletStone.textContent = sStr;
    fixedWalletGold.textContent = gStr;
    fixedWalletStone.textContent = sStr;

    renderCards(stageState?.sealedSlotIndex ?? -1);
  }

  function getTravelPx() {
    const dockTop = bottomDock.offsetTop;
    const peekH = 18;
    if (dockTop > 0) return Math.max(80, dockTop - peekH);
    const stageH = mainStage.clientHeight || 774;
    return Math.max(80, stageH - Math.round(stageH * 0.26) - peekH);
  }

  function applyProgress(p, dragging = false) {
    const travel = getTravelPx();
    slider.classList.toggle('is-dragging', dragging);
    slider.style.transform = `translate3d(0, ${(-p * travel).toFixed(1)}px, 0)`;

    if (dragging) {
      statusBar.applyDragVisual(p, 28, 18);
      if (run.macroMode === 'play') {
        onDragPauseChange?.(p > 0.18);
      }
    } else {
      statusBar.clearDragVisual();
      if (run.macroMode === 'play') {
        onDragPauseChange?.(p >= 1);
      }
    }
  }

  function syncDrawerPosition() {
    applyProgress(isDrawerOpen() ? 1 : 0, false);
  }

  function bindContinuousDrag(el, { allowTapToggle = true, stopProp = false } = {}) {
    let active = false;
    let startY = 0;
    let startP = 0;
    let curP = 0;
    let moved = false;
    let lastY = 0;
    let lastT = 0;
    let velY = 0;

    function finish() {
      if (!active) return;
      active = false;
      if (!moved) {
        if (allowTapToggle) setDrawerOpen(!isDrawerOpen());
        else syncDrawerPosition();
        return;
      }
      let targetOpen = startP === 1;
      if (velY < -0.32) targetOpen = true;
      else if (velY > 0.32) targetOpen = false;
      else targetOpen = startP === 0 ? curP > 0.3 : curP > 0.7;

      setDrawerOpen(targetOpen);
    }

    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (!canSlideDrawer()) return;
      if (performance.now() < getDragLockUntil()) return;
      if (e.target.closest('.slot-card')) return;
      if (!stopProp && e.target.closest('#plungerKnob')) return;
      if (stopProp) e.stopPropagation();

      active = true;
      moved = false;
      startY = lastY = e.clientY;
      lastT = performance.now();
      velY = 0;
      startP = isDrawerOpen() ? 1 : 0;
      curP = startP;
      try { el.setPointerCapture(e.pointerId); } catch {}
    });

    el.addEventListener('pointermove', (e) => {
      if (!active) return;
      if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
        finish();
        return;
      }
      const dy = e.clientY - startY;
      if (Math.abs(dy) > 4) moved = true;
      if (!moved) return;

      const now = performance.now();
      const dt = Math.max(1, now - lastT);
      velY = (e.clientY - lastY) / dt;
      lastY = e.clientY;
      lastT = now;

      const travel = getTravelPx();
      const rawP = startP - dy / travel;
      curP = rawP < 0 ? rawP * 0.16 : rawP > 1 ? 1 + (rawP - 1) * 0.16 : rawP;
      applyProgress(curP, true);
    });

    el.addEventListener('pointerup', finish);
    el.addEventListener('pointercancel', finish);
    el.addEventListener('lostpointercapture', finish);
  }

  bindContinuousDrag(plungerKnob, { allowTapToggle: true, stopProp: true });
  bindContinuousDrag(boardBar, { allowTapToggle: true, stopProp: true });
  bindContinuousDrag(bottomDock, { allowTapToggle: false, stopProp: false });

  return {
    update,
    alignPocketsAndPlunger,
    measureCardSize,
    syncDrawerPosition,
    applyProgress
  };
}
