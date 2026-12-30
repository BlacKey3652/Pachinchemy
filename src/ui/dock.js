/**
 * Bottom unified dock (4 rows: Wuxing counters, base score gauge, 5 reserved card slots, dual wallet)
 * + 1:1 finger-tracking vertical cabinet drawer drag with anti-stick guards and auto-pause threshold.
 */
import { TUNING } from '../rules/tuning.js';
import { getShownBallBase } from '../rules/scoring.js';
import { BOARD_VIEW } from '../render/board-painter.js';
import { getCardDynamicStat } from '../cards/catalog.js';
import { renderCardArtHtml } from './icons.js';
import { getCardPatternCat, buildCardFoilLayersHtml, paintStaticSmallCards } from './card-foil.js';

export function formatMachineMult(v) {
  return `×${Number(v ?? 1).toFixed(2).replace(/\.00$/, '.0')}`;
}

export function createDockController({
  run,
  statusBar,
  canSlideDrawer,
  isDrawerOpen,
  setDrawerOpen,
  onDrawerCreak,
  onDragPauseChange,
  onDockLayoutChange,
  onBindSlotCard,
  canDragCards,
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
  const gaugePillLead = document.getElementById('gaugePillLead');
  const gaugePillStone = document.getElementById('gaugePillStone');
  const gaugePillCore = document.getElementById('gaugePillCore');
  const gaugePillMult = document.getElementById('gaugePillMult');

  const lastPopTs = new Map();
  const lastBarFlashTs = new Map();
  const activeGaugeFloats = { lead: null, stone: null, core: null, mult: null };
  const activeElFloats = [null, null, null, null, null];
  const activeBadgeFloats = new Map();

  function triggerBarFlash(el, isGold = false, throttleMs = 60) {
    if (!el) return;
    const now = performance.now();
    const prev = lastBarFlashTs.get(el) || 0;
    if (now - prev < throttleMs) return;
    lastBarFlashTs.set(el, now);
    el.classList.remove('bar-flash', 'bar-flash-gold');
    void el.offsetWidth;
    el.classList.add(isGold ? 'bar-flash-gold' : 'bar-flash');
  }

  function triggerDockPop(el, throttleMs = 110) {
    if (!el) return;
    const now = performance.now();
    const prev = lastPopTs.get(el) || 0;
    if (now - prev < throttleMs) return;
    lastPopTs.set(el, now);
    el.classList.remove('dock-pop');
    void el.offsetWidth;
    el.classList.add('dock-pop');
  }

  function triggerElFloat(group, el, delta) {
    if (!el || !delta || delta <= 0) return;
    const now = performance.now();
    const cur = activeElFloats[group];
    if (cur && cur.parent === el && now - cur.ts < 450 && cur.el.isConnected) {
      cur.total += delta;
      cur.ts = now;
      cur.el.textContent = `+${Math.round(cur.total)}`;
      cur.el.style.animation = 'none';
      void cur.el.offsetWidth;
      cur.el.style.animation = '';
      clearTimeout(cur.timer);
      cur.timer = setTimeout(() => { cur.el.remove(); activeElFloats[group] = null; }, 740);
      return;
    }
    const fl = document.createElement('span');
    fl.className = 'wallet-delta-float el';
    fl.textContent = `+${Math.round(delta)}`;
    el.appendChild(fl);
    const timer = setTimeout(() => { fl.remove(); if (activeElFloats[group]?.el === fl) activeElFloats[group] = null; }, 740);
    activeElFloats[group] = { el: fl, parent: el, total: delta, ts: now, timer };
  }

  function triggerGaugeFloat(key, pillEl, delta, opts = {}) {
    if (!pillEl || !delta || delta <= 0) return;
    const isMult = typeof opts === 'boolean' ? opts : Boolean(opts.isMult);
    const negative = typeof opts === 'object' && Boolean(opts.negative);
    const sign = negative ? '-' : '+';
    const fmt = (v) => (isMult ? `${sign}${Number(v.toFixed(2))}` : `${sign}${Math.round(v)}`);
    const now = performance.now();
    const cur = activeGaugeFloats[key];
    if (cur && cur.parent === pillEl && now - cur.ts < 450 && cur.el.isConnected) {
      cur.total = Number((cur.total + delta).toFixed(2));
      cur.ts = now;
      cur.el.textContent = fmt(cur.total);
      cur.el.className = `wallet-delta-float ${key}${negative ? ' forbidden' : ''}`;
      cur.el.style.animation = 'none';
      void cur.el.offsetWidth;
      cur.el.style.animation = '';
      clearTimeout(cur.timer);
      cur.timer = setTimeout(() => { cur.el.remove(); activeGaugeFloats[key] = null; }, 740);
      return;
    }
    const fl = document.createElement('span');
    fl.className = `wallet-delta-float ${key}${negative ? ' forbidden' : ''}`;
    fl.textContent = fmt(delta);
    pillEl.appendChild(fl);
    const timer = setTimeout(() => { fl.remove(); if (activeGaugeFloats[key]?.el === fl) activeGaugeFloats[key] = null; }, 740);
    activeGaugeFloats[key] = { el: fl, parent: pillEl, total: delta, ts: now, timer };
  }

  function pulseWuxing(group, { bar = true, box = false, boost = false, delta = 0 } = {}) {
    const el = rowElementsInner.querySelector(`.el-counter[data-g="${group}"]`);
    if (!el) return;
    // FB-039: Bottom color bar glows on valid ball drops (no outer box scaling)
    if (bar || box) {
      triggerBarFlash(el, false, 60);
    }
    // Inner icon + bonus text pops only when boosted (+1 or slotMult !== 1) or gaining bonus
    if (boost || delta > 0) {
      const inner = el.querySelector('.el-inner');
      if (inner) {
        const now = performance.now();
        const prev = lastPopTs.get(inner) || 0;
        if (delta > 0 || now - prev >= 110) {
          lastPopTs.set(inner, now);
          inner.classList.remove('wallet-pop');
          void inner.offsetWidth;
          inner.classList.add('wallet-pop');
        }
      }
    }
    if (delta > 0) {
      triggerElFloat(group, el, delta);
    }
  }

  function pulseGauge(kind, delta = 0, { bar = false, inner: popInner = true } = {}) {
    const isGold = kind === 'gold';
    const isMult = kind === 'mult';
    const pillEl = (kind === 'lead' || isGold)
      ? gaugePillLead
      : (kind === 'red_stone' || kind === 'forbidden_stone')
        ? gaugePillStone
        : kind === 'core'
          ? gaugePillCore
          : isMult
            ? gaugePillMult
            : null;
    if (!pillEl) return;

    // FB-039: Active-phase ball pill bottom bar glow (gold flash when gold ball scores in P1)
    if (bar && !isMult) {
      triggerBarFlash(pillEl, isGold, 60);
    }

    if (popInner || delta > 0) {
      const inner = pillEl.querySelector('.gauge-inner') || pillEl;
      const now = performance.now();
      const prev = lastPopTs.get(inner) || 0;
      if (delta > 0 || now - prev >= 110) {
        lastPopTs.set(inner, now);
        inner.classList.remove('wallet-pop', 'gauge-pop-gold');
        void inner.offsetWidth;
        inner.classList.add(isGold ? 'gauge-pop-gold' : 'wallet-pop');
      }
    }

    if (delta > 0) {
      const floatKey = (kind === 'lead' || isGold)
        ? 'lead'
        : (kind === 'red_stone' || kind === 'forbidden_stone')
          ? 'stone'
          : kind === 'core'
            ? 'core'
            : 'mult';
      triggerGaugeFloat(floatKey, pillEl, delta, { isMult, negative: kind === 'forbidden_stone' });
    }
  }

  function triggerBadgeFloat(slotIndex, badgeEl, delta) {
    if (!badgeEl || !delta || delta <= 0) return;
    const fmt = (v) => `+${Number(v.toFixed(2))}`;
    const now = performance.now();
    const cur = activeBadgeFloats.get(slotIndex);
    if (cur && cur.parent === badgeEl && now - cur.ts < 450 && cur.el.isConnected) {
      cur.total = Number((cur.total + delta).toFixed(2));
      cur.ts = now;
      cur.el.textContent = fmt(cur.total);
      cur.el.style.animation = 'none';
      void cur.el.offsetWidth;
      cur.el.style.animation = '';
      clearTimeout(cur.timer);
      cur.timer = setTimeout(() => {
        cur.el.remove();
        if (activeBadgeFloats.get(slotIndex)?.el === cur.el) activeBadgeFloats.delete(slotIndex);
      }, 740);
      return;
    }
    const fl = document.createElement('span');
    fl.className = 'wallet-delta-float mult badge-delta';
    fl.textContent = fmt(delta);
    badgeEl.appendChild(fl);
    const timer = setTimeout(() => {
      fl.remove();
      if (activeBadgeFloats.get(slotIndex)?.el === fl) activeBadgeFloats.delete(slotIndex);
    }, 740);
    activeBadgeFloats.set(slotIndex, { el: fl, parent: badgeEl, total: delta, ts: now, timer });
  }

  function pulseCardSlot(index) {
    const el = rowCards.children[index];
    if (el) triggerDockPop(el);
  }

  /**
   * FB-059 / FB-060: In-place live updates during gameplay without rebuilding #rowCards DOM
   * so card upward-jump and top-right badge pop/float animations never get cut off.
   */
  function syncMachineMult(machineMult) {
    if (gaugeMult) {
      gaugeMult.textContent = formatMachineMult(machineMult);
    }
  }

  function syncCardDynamicBadge(slotIndex, card, delta = 0, ctx = null) {
    const cardEl = rowCards.children[slotIndex];
    if (!cardEl || !card) return;
    const stat = getCardDynamicStat(card, ctx || { run });
    let badgeEl = cardEl.querySelector('.sc-scale-badge');
    if (!stat) {
      if (badgeEl) badgeEl.remove();
      return;
    }
    if (!badgeEl) {
      badgeEl = document.createElement('span');
      badgeEl.className = 'sc-scale-badge';
      badgeEl.innerHTML = `<span class="sc-scale-val">${stat.badgeText}</span>`;
      cardEl.appendChild(badgeEl);
    }
    const valEl = badgeEl.querySelector('.sc-scale-val');
    if (valEl) valEl.textContent = stat.badgeText;
    else badgeEl.textContent = stat.badgeText;

    if (delta !== 0) {
      // Identical pop + rising delta float as Row 2 base-value bar (FB-060)
      const targetPop = valEl || badgeEl;
      targetPop.classList.remove('wallet-pop');
      void targetPop.offsetWidth;
      targetPop.classList.add('wallet-pop');
      if (delta > 0) {
        triggerBadgeFloat(slotIndex, badgeEl, delta);
      }
    }
  }

  const walletGold = document.getElementById('walletGold');
  const walletStone = document.getElementById('walletStone');
  const walletRewind = document.getElementById('walletRewind');
  const fixedWalletGold = document.getElementById('fixedWalletGold');
  const fixedWalletStone = document.getElementById('fixedWalletStone');
  const fixedWalletRewind = document.getElementById('fixedWalletRewind');

  const walletGoldItem = document.getElementById('walletGoldItem');
  const walletStoneItem = document.getElementById('walletStoneItem');
  const walletRewindItem = document.getElementById('walletRewindItem');
  const fixedWalletGoldItem = document.getElementById('fixedWalletGoldItem');
  const fixedWalletStoneItem = document.getElementById('fixedWalletStoneItem');
  const fixedWalletRewindItem = document.getElementById('fixedWalletRewindItem');

  const allWalletItems = [
    walletGoldItem, walletStoneItem, walletRewindItem,
    fixedWalletGoldItem, fixedWalletStoneItem, fixedWalletRewindItem
  ].filter(Boolean);

  // FB-046: Clean up pop/flash classes on animationend so display:none -> flex never replays stale animations
  allWalletItems.forEach((el) => {
    el.addEventListener('animationend', () => el.classList.remove('wallet-pop'));
  });
  rowElementsInner?.querySelectorAll('.el-counter').forEach((el) => {
    el.addEventListener('animationend', (e) => {
      if (e.target === el) el.classList.remove('bar-flash', 'bar-flash-gold', 'dock-pop');
    });
    const inner = el.querySelector('.el-inner');
    inner?.addEventListener('animationend', () => inner.classList.remove('wallet-pop'));
  });
  [gaugePillLead, gaugePillStone, gaugePillCore, gaugePillMult].filter(Boolean).forEach((el) => {
    el.addEventListener('animationend', (e) => {
      if (e.target === el) el.classList.remove('bar-flash', 'bar-flash-gold');
    });
    const inner = el.querySelector('.gauge-inner');
    inner?.addEventListener('animationend', () => inner.classList.remove('wallet-pop', 'gauge-pop-gold'));
  });

  function clearWalletPops() {
    allWalletItems.forEach((el) => el.classList.remove('wallet-pop'));
  }

  let prevWallet = { gold: run.gold, stone: run.redStoneCurrency, rewind: run.rewindSpring ?? 0 };
  const activeDeltaFloats = { gold: null, stone: null, rewind: null };

  function triggerWalletGain(kind, delta) {
    if (delta <= 0) return;
    const isBuy = run.macroMode === 'buy';
    const itemEl = kind === 'gold'
      ? (isBuy ? fixedWalletGoldItem : walletGoldItem)
      : kind === 'stone'
        ? (isBuy ? fixedWalletStoneItem : walletStoneItem)
        : (isBuy ? fixedWalletRewindItem : walletRewindItem);
    if (!itemEl) return;

    itemEl.classList.remove('wallet-pop');
    void itemEl.offsetWidth;
    itemEl.classList.add('wallet-pop');

    // Merge rapid consecutive increments into a single floating +N bubble
    const now = performance.now();
    const cur = activeDeltaFloats[kind];
    if (cur && cur.parent === itemEl && now - cur.ts < 450 && cur.el.isConnected) {
      cur.total += delta;
      cur.ts = now;
      cur.el.textContent = `+${cur.total}`;
      cur.el.style.animation = 'none';
      void cur.el.offsetWidth;
      cur.el.style.animation = '';
      clearTimeout(cur.timer);
      cur.timer = setTimeout(() => { cur.el.remove(); activeDeltaFloats[kind] = null; }, 740);
      return;
    }

    const fl = document.createElement('span');
    fl.className = `wallet-delta-float ${kind}`;
    fl.textContent = `+${delta}`;
    itemEl.appendChild(fl);
    const timer = setTimeout(() => { fl.remove(); if (activeDeltaFloats[kind]?.el === fl) activeDeltaFloats[kind] = null; }, 740);
    activeDeltaFloats[kind] = { el: fl, parent: itemEl, total: delta, ts: now, timer };
  }

  function syncWallet(animate = true) {
    const g = run.gold;
    const s = run.redStoneCurrency;
    const r = run.rewindSpring ?? 0;

    if (animate) {
      if (g > prevWallet.gold) triggerWalletGain('gold', g - prevWallet.gold);
      if (s > prevWallet.stone) triggerWalletGain('stone', s - prevWallet.stone);
      if (r > prevWallet.rewind) triggerWalletGain('rewind', r - prevWallet.rewind);
    }
    prevWallet = { gold: g, stone: s, rewind: r };

    const gStr = String(g);
    const sStr = String(s);
    const rStr = String(r);
    if (walletGold) walletGold.textContent = gStr;
    if (walletStone) walletStone.textContent = sStr;
    if (walletRewind) walletRewind.textContent = rStr;
    if (fixedWalletGold) fixedWalletGold.textContent = gStr;
    if (fixedWalletStone) fixedWalletStone.textContent = sStr;
    if (fixedWalletRewind) fixedWalletRewind.textContent = rStr;
  }

  function resetWalletBaseline() {
    prevWallet = { gold: run.gold, stone: run.redStoneCurrency, rewind: run.rewindSpring ?? 0 };
    syncWallet(false);
  }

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

    // FB-042: Anchor third-tier .toast just above slot divider tops (y = 434) & horizontally aligned to furnace center (x = 184)
    const dockH = bottomDock.offsetHeight || 184;
    const aboveDockPx = (BOARD_VIEW.y + BOARD_VIEW.h - 434) * scale;
    const toastLeftPx = ox + 184 * scale;
    mainStage.style.setProperty('--toast-bottom', `${(dockH + aboveDockPx).toFixed(1)}px`);
    mainStage.style.setProperty('--toast-left', `${toastLeftPx.toFixed(1)}px`);
  }

  const CARD_RATIO = 10 / 11; // Locked canonical card aspect ratio (width / height ≈ 0.9091) across Dock, Shop, Backpack & Alchemy
  let lastDockCardH = -1;

  function measureCardSize() {
    const screenEl = document.getElementById('phoneScreen');
    const screenW = bottomDock.clientWidth || screenEl?.clientWidth || 400;
    const dockCs = getComputedStyle(bottomDock);
    const padX = (parseFloat(dockCs.paddingLeft) || 6) + (parseFloat(dockCs.paddingRight) || 6);
    const gap = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--card-gap')) || 4;
    const availW = Math.max(160, screenW - padX);

    // Derive canonical card size from 5-slot width baseline so 4-slot cabinets & narrow screens keep exact 10:11 ratio
    let cardW = (availW - gap * 4) / 5;
    let cardH = cardW / CARD_RATIO;

    // Safeguard for ultra-short viewports: clamp height while strictly preserving 10:11 aspect ratio
    const stageH = mainStage.clientHeight || 753;
    const maxCardH = Math.max(52, Math.min(104, stageH * 0.148));
    if (cardH > maxCardH) {
      cardH = maxCardH;
      cardW = cardH * CARD_RATIO;
    }

    const root = document.documentElement.style;
    root.setProperty('--card-w', `${cardW.toFixed(1)}px`);
    root.setProperty('--card-h', `${cardH.toFixed(1)}px`);
    root.setProperty('--card-ratio', CARD_RATIO.toFixed(4));
    // Auto-fit --dock-h tightly around locked card height (100px = borders 3 + pad 9 + r1 22 + r2 24 + r4 26 + 3*gap 12 + rowCards pad 4)
    root.setProperty('--dock-h', `calc(${(cardH + 100).toFixed(1)}px + var(--safe-bottom-pad))`);

    const heightChanged = Math.abs(cardH - lastDockCardH) > 0.25;
    lastDockCardH = cardH;
    if (heightChanged) {
      onDockLayoutChange?.();
      paintStaticSmallCards(rowCards);
    }
    alignPocketsAndPlunger();
    if (heightChanged) {
      syncDrawerPosition();
    }
  }

  function renderCards(sealedIdx = -1, lockCardDrag = false) {
    rowCards.innerHTML = '';
    const allowDrag = !lockCardDrag && (typeof canDragCards === 'function' ? canDragCards() : false);
    for (let i = 0; i < run.cardSlotCap; i++) {
      const card = run.equippedCards[i];
      const el = document.createElement('div');
      el.dataset.slotIdx = String(i);
      const isSealed = i === sealedIdx && run.macroMode === 'play';
      if (!card) {
        el.className = `slot-card is-empty${isSealed ? ' sealed' : ''}`;
        el.innerHTML = isSealed ? `<div class="seal-lock">🔒</div>` : '';
      } else {
        const stat = getCardDynamicStat(card, { run });
        const patCat = getCardPatternCat(card);
        const badgeHtml = stat
          ? `<span class="sc-scale-badge"><span class="sc-scale-val">${stat.badgeText}</span></span>`
          : '';
        el.className = `slot-card r-${card.rarity || 'N'}${isSealed ? ' sealed' : ''}`;
        el.dataset.patCat = patCat;
        el.innerHTML = `
          ${buildCardFoilLayersHtml(patCat)}
          ${badgeHtml}
          <div class="sc-art-wrap"><div class="sc-icon">${renderCardArtHtml(card, 'card')}</div></div>
          <div class="sc-title">${card.name}</div>
          ${isSealed ? '<div class="seal-lock">🔒</div>' : ''}
        `;
        el.addEventListener('animationend', (e) => {
          if (e.target === el) el.classList.remove('dock-pop');
        });
        const badgeVal = el.querySelector('.sc-scale-val');
        badgeVal?.addEventListener('animationend', () => badgeVal.classList.remove('wallet-pop'));
        onBindSlotCard?.(el, {
          source: 'equipped_slot',
          slotIdx: i,
          card,
          canDrag: allowDrag && !isSealed
        });
      }
      rowCards.appendChild(el);
    }
    paintStaticSmallCards(rowCards);
    requestAnimationFrame(measureCardSize);
  }

  function renderWuxing() {
    const items = rowElementsInner.querySelectorAll('.el-counter');
    items.forEach((node) => {
      const g = Number(node.dataset.g);
      const val = run.slotPotionBonus[g] || 0;
      const valSpan = node.querySelector('.el-val') || node.querySelector('.el-inner > span:last-child');
      if (valSpan) valSpan.textContent = `+${val}`;
    });
  }

  function update(stageState, opts = {}) {
    renderWuxing();

    const bb = run.baseScoreBonus ?? { lead: 0, red_stone: 0, core: 0 };
    const effectiveSealed = run.macroMode === 'play' ? run.sealedSlotIndex : -1;
    const params = stageState?.params ?? {
      base: {
        lead: TUNING.BASE_SCORES.lead + (bb.lead || 0),
        red_stone: TUNING.BASE_SCORES.red_stone + (bb.red_stone || 0),
        core: TUNING.BASE_SCORES.core + (bb.core || 0),
        forbidden_stone: TUNING.BASE_SCORES.forbidden_stone + (bb.red_stone || 0)
      },
      ballAdd: { lead: 0, gold: 0, red_stone: 0, core: 0, forbidden_stone: 0 },
      ballMult: { lead: 1, gold: 1, red_stone: 1, core: 1, forbidden_stone: 1 },
      machineMult: Number((TUNING.MACHINE_MULT + (run.machineMultBonus || 0) + (run.getEquippedMultBonus?.(effectiveSealed) || 0)).toFixed(4))
    };
    const fmtBase = (v) => (Number.isInteger(v) ? String(v) : Number(v.toFixed(1)).toString());
    const activeBulletKind = opts.activeBulletKind ?? stageState?.activeBulletKind ?? 'lead';
    const forbiddenCount = opts.forbiddenCount ?? stageState?.forbiddenStoneCount ?? 0;

    // Row 2 Pill 1: active feed bullet icon & value
    const leadIcoEl = gaugePillLead?.querySelector('.gauge-inner > span:first-child');
    if (leadIcoEl) {
      const bulletIcoMap = {
        gold: 'ico-gold sm',
        heavy_lead: 'ico-heavy-lead',
        flame_bullet: 'ico-flame',
        ice_bullet: 'ico-ice',
        flint_bullet: 'ico-flint',
        steam_bullet: 'ico-steam',
        forged_bullet: 'ico-forged'
      };
      leadIcoEl.className = bulletIcoMap[activeBulletKind] || 'ico-lead';
    }
    gaugeLead.textContent = activeBulletKind === 'gold'
      ? fmtBase(getShownBallBase('gold', params))
      : fmtBase(getShownBallBase('lead', params));

    // Row 2 Pill 2: Forbidden stone displays negative base (-5 / -6) with purple-red sphere
    gaugePillStone?.classList.toggle('is-forbidden', forbiddenCount > 0);
    if (forbiddenCount > 0) {
      const fBase = getShownBallBase('forbidden_stone', params);
      gaugeStone.textContent = `-${fmtBase(fBase)}`;
    } else {
      gaugeStone.textContent = fmtBase(getShownBallBase('red_stone', params));
    }

    gaugeCore.textContent = fmtBase(getShownBallBase('core', params));
    gaugeMult.textContent = formatMachineMult(params.machineMult);

    // FB-039: Phase-specific bottom color bar on the 3 ball pills (hidden in P0/buy/settle)
    const playPhase = run.macroMode === 'play' ? (stageState?.phase ?? 'ready') : 'buy';
    gaugePillLead?.classList.toggle('phase-bar-lead', playPhase === 'launch');
    gaugePillStone?.classList.toggle('phase-bar-stone', playPhase === 'catalyst');
    gaugePillCore?.classList.toggle('phase-bar-core', playPhase === 'fever');

    syncWallet(true);

    renderCards(stageState?.sealedSlotIndex ?? -1, Boolean(opts.lockCardDrag));
  }

  function getTravelPx() {
    const dockTop = bottomDock.offsetTop;
    const peekH = 18;
    if (dockTop > 0) return Math.max(80, dockTop - peekH);
    const stageH = mainStage.clientHeight || 774;
    return Math.max(80, stageH - Math.round(stageH * 0.26) - peekH);
  }

  function applyProgress(p, dragging = false, cachedTravel = null) {
    const travel = cachedTravel > 0 ? cachedTravel : getTravelPx();
    slider.classList.toggle('is-dragging', dragging);
    slider.style.transform = `translate3d(0, ${(-p * travel).toFixed(1)}px, 0)`;

    if (dragging) {
      statusBar.applyDragVisual(p, 24, 18, run.macroMode === 'play');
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

  const cancelDragFns = [];

  function bindContinuousDrag(el, { allowTapToggle = true, stopProp = false } = {}) {
    let active = false;
    let activePointerId = null;
    let startY = 0;
    let startP = 0;
    let curP = 0;
    let lastCreakP = 0;
    let moved = false;
    let lastY = 0;
    let lastT = 0;
    let velY = 0;
    let dragTravel = 0;

    function cancelActiveDrag() {
      if (!active) return;
      if (activePointerId !== null) {
        try { el.releasePointerCapture(activePointerId); } catch {}
      }
      active = false;
      activePointerId = null;
      moved = false;
      syncDrawerPosition();
    }
    cancelDragFns.push(cancelActiveDrag);

    function finish() {
      if (!active) return;
      active = false;
      activePointerId = null;
      if (!moved) {
        if (allowTapToggle) {
          const nextOpen = !isDrawerOpen();
          setDrawerOpen(nextOpen);
        } else {
          syncDrawerPosition();
        }
        return;
      }
      let targetOpen = startP === 1;
      if (velY < -0.32) targetOpen = true;
      else if (velY > 0.32) targetOpen = false;
      else targetOpen = startP === 0 ? curP > 0.3 : curP > 0.7;

      const clampedCur = Math.max(0, Math.min(1, curP));
      const targetP = targetOpen ? 1 : 0;
      const remaining = Math.abs(targetP - clampedCur);
      setDrawerOpen(targetOpen, { fromDrag: true, startP: clampedCur, remaining });
    }

    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (!canSlideDrawer()) return;
      if (performance.now() < getDragLockUntil()) return;
      if (e.target.closest('.slot-card')) return;
      if (!stopProp && e.target.closest('#plungerKnob')) return;
      if (stopProp) e.stopPropagation();

      active = true;
      activePointerId = e.pointerId;
      moved = false;
      startY = lastY = e.clientY;
      lastT = performance.now();
      velY = 0;
      startP = isDrawerOpen() ? 1 : 0;
      curP = startP;
      lastCreakP = startP;
      dragTravel = getTravelPx();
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

      const travel = dragTravel > 0 ? dragTravel : getTravelPx();
      const rawP = startP - dy / travel;
      curP = rawP < 0 ? rawP * 0.16 : rawP > 1 ? 1 + (rawP - 1) * 0.16 : rawP;
      if (Math.abs(curP - lastCreakP) >= 0.045) {
        onDrawerCreak?.(Math.max(0, Math.min(1, curP)), curP >= lastCreakP ? 1 : -1);
        lastCreakP = curP;
      }
      applyProgress(curP, true, travel);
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
    syncWallet,
    syncMachineMult,
    syncCardDynamicBadge,
    resetWalletBaseline,
    clearWalletPops,
    pulseWuxing,
    pulseGauge,
    pulseCardSlot,
    alignPocketsAndPlunger,
    measureCardSize,
    syncDrawerPosition,
    applyProgress,
    cancelActiveDrags: () => cancelDragFns.forEach((fn) => fn())
  };
}
