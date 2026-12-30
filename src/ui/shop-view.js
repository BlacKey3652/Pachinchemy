/**
 * §3.7 Dual-page buy drawer (Shop + Stage Info <-> Backpack + Alchemy Bench),
 * booster pack 3-choose-1 overlay, read-only gameplay backpack, and 1:1 pointer drag controller.
 */
import { SVG_TARGET, SVG_BLOOD_DROP, SVG_COIN, SVG_SAGE_GEM, UI_SVGS, renderCardArtHtml } from './icons.js';
import { getCardPatternCat, buildCardFoilLayersHtml, resetCard3DTilt, paintStaticSmallCards } from './card-foil.js';
import { getShopRerollCost, getHazardRerollCost } from '../run/shop.js';
import { getCardDynamicStat } from '../cards/catalog.js';
import { sortBackpackCards } from '../run/run.js';

const SORT_MODE_LABELS = Object.freeze({
  kind: '品類',
  rarity: '稀有度',
  acquired: '入手'
});

const POTION_WUXING_GROUP = Object.freeze({
  potion_earth: 0,
  potion_metal: 1,
  potion_water: 2,
  potion_wood: 3,
  potion_fire: 4
});

export function buildCardFaceHtml(card, ctx = null) {
  if (!card) return '';
  const patCat = getCardPatternCat(card);
  const stat = getCardDynamicStat(card, ctx);
  const scaleTag = stat
    ? `<span class="sc-scale-badge"><span class="sc-scale-val">${stat.badgeText}</span></span>`
    : '';
  return `
    ${buildCardFoilLayersHtml(patCat)}
    ${scaleTag}
    <span class="shop-ico">${renderCardArtHtml(card, 'card')}</span>
    <span class="shop-name">${card.name}</span>
  `;
}

const HOLD_GLOW_MS = 180;
const LONG_PRESS_MS = 400;
const DOUBLE_TAP_MS = 320;
const DRAG_THRESH_PX = 8;
const MAGNET_PAD_PX = 10;

function pointInEl(x, y, el, pad = 0) {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
}

function findNearestDropEl(x, y, els, pad = MAGNET_PAD_PX) {
  let best = null;
  let bestD2 = Infinity;
  for (const el of els) {
    if (!pointInEl(x, y, el, pad)) continue;
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
    if (d2 < bestD2) {
      bestD2 = d2;
      best = el;
    }
  }
  return best;
}

export function createShopView({
  run,
  synth,
  haptics,
  onEnterStage,
  onPreviewBoard,
  onInspectStage,
  onOpenCardInspect,
  onBuyOfferToBackpack,
  onBuyOfferToSlot,
  onBuyOfferAndUse,
  onBuyAndOpenPack,
  onClaimPackCard,
  onQuickBuyOffer,
  onQuickBuyPack,
  onQuickClaimPackCard,
  onSkipPack,
  onRerollShop,
  onRerollHazard,
  onEquipFromBackpack,
  onUnequipSlot,
  onSwapSlots,
  onUseBackpackCard,
  onSellFromBackpack,
  onSellFromSlot,
  onMoveToAlchemyInput,
  onMoveFromAlchemyToBackpack,
  onMoveFromAlchemyToSlot,
  onClaimAlchemyOutputToBackpack,
  onClaimAlchemyOutputToSlot,
  onUseFromAlchemy,
  onSellFromAlchemy,
  onConfirmAlchemy,
  onOpenRecipeBook,
  getAlchemyPreview
}) {
  const phoneScreen = document.getElementById('mainStage') || document.getElementById('phoneScreen');
  const buyShopPane = document.getElementById('buyShopPane');
  const buyBackpackPane = document.getElementById('buyBackpackPane');
  const buyStagePane = document.getElementById('buyStagePane');
  const buyAlchemyPane = document.getElementById('buyAlchemyPane');
  const buyUpper = document.getElementById('buyUpper');
  const shopOffersGrid = document.getElementById('shopOffersGrid');
  const shopRow2Grid = document.getElementById('shopRow2Grid');
  const buyPackOverlay = document.getElementById('buyPackOverlay');
  const packOpenTitle = document.getElementById('packOpenTitle');
  const packOpenCards = document.getElementById('packOpenCards');
  const btnSkipPack = document.getElementById('btnSkipPack');
  const buyBpGrid = document.getElementById('buyBpGrid');
  const playBpGrid = document.getElementById('playBpGrid');
  const buyBpCount = document.getElementById('buyBpCount');
  const playBpCount = document.getElementById('playBpCount');
  const btnBuyBpSort = document.getElementById('btnBuyBpSort');
  const btnPlayBpSort = document.getElementById('btnPlayBpSort');
  const alchemySlot0 = document.getElementById('alchemySlot0');
  const alchemySlot1 = document.getElementById('alchemySlot1');
  const alchemyOutputSlot = document.getElementById('alchemyOutputSlot');
  const btnConfirmAlchemy = document.getElementById('btnConfirmAlchemy');
  const btnRecipeBook = document.getElementById('btnRecipeBook');
  const buyBottomBar = document.getElementById('buyBottomBar');
  const btnPreviewBoard = document.getElementById('btnPreviewBoard');
  const previewBtnIco = document.getElementById('previewBtnIco');
  const previewBtnLbl = document.getElementById('previewBtnLbl');
  const btnNextStage = document.getElementById('btnNextStage');
  const btnToggleBuyTab = document.getElementById('btnToggleBuyTab');
  const buyTabBtnIco = document.getElementById('buyTabBtnIco');
  const buyTabBtnLbl = document.getElementById('buyTabBtnLbl');
  const buyTabBpCount = document.getElementById('buyTabBpCount');
  const dropZoneSell = document.getElementById('dropZoneSell');
  const dockCardsWrap = document.getElementById('dockCardsWrap');
  const dockUseZone = document.getElementById('dockUseZone');
  const dockUsePill = document.getElementById('dockUsePill');
  const dragGhost = document.getElementById('dragGhost');
  const previewReturnZone = document.getElementById('previewReturnZone');
  const btnCloseBackpack = document.getElementById('btnCloseBackpack');

  // Inject static inline SVG icons once
  const nextStageBtnIco = document.getElementById('nextStageBtnIco');
  const closeBpBtnIco = document.getElementById('closeBpBtnIco');
  const recipeBookBtnIco = document.getElementById('recipeBookBtnIco');
  const alchemyConfirmIco = document.getElementById('alchemyConfirmIco');
  if (previewBtnIco) previewBtnIco.innerHTML = UI_SVGS.arch;
  if (nextStageBtnIco) nextStageBtnIco.innerHTML = UI_SVGS.play;
  if (closeBpBtnIco) closeBpBtnIco.innerHTML = UI_SVGS.down;
  if (recipeBookBtnIco) recipeBookBtnIco.innerHTML = UI_SVGS.book;
  if (alchemyConfirmIco) alchemyConfirmIco.innerHTML = UI_SVGS.flask;
  if (btnSkipPack) btnSkipPack.innerHTML = UI_SVGS.skip;

  let buyTab = 'shop'; // 'shop' | 'backpack'
  let closeBackpackCb = null;
  let returnShopCb = null;
  let activeCardDrag = null;
  let activeOriginEl = null;
  let returnAnimTimer = null;
  let lastTapState = { key: null, ts: 0 };
  let tabSwitchSeq = 0;
  let pendingBadgeHold = false;
  let buyBpDirty = true;
  let playBpDirty = true;

  function clientToPhoneLocal(clientX, clientY) {
    if (!phoneScreen) return { x: clientX, y: clientY };
    const r = phoneScreen.getBoundingClientRect();
    const scaleX = r.width / (phoneScreen.offsetWidth || r.width || 1);
    const scaleY = r.height / (phoneScreen.offsetHeight || r.height || 1);
    return {
      x: (clientX - r.left) / (scaleX || 1),
      y: (clientY - r.top) / (scaleY || 1)
    };
  }

  function elRectInPhoneLocal(el) {
    if (!el) return null;
    if (typeof el.cx === 'number' && typeof el.cy === 'number') return el;
    const r = (typeof el.getBoundingClientRect === 'function') ? el.getBoundingClientRect() : el;
    if (!phoneScreen) {
      return { left: r.left, top: r.top, width: r.width, height: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
    }
    const pr = phoneScreen.getBoundingClientRect();
    const scaleX = pr.width / (phoneScreen.offsetWidth || pr.width || 1);
    const scaleY = pr.height / (phoneScreen.offsetHeight || pr.height || 1);
    const left = (r.left - pr.left) / (scaleX || 1);
    const top = (r.top - pr.top) / (scaleY || 1);
    const width = r.width / (scaleX || 1);
    const height = r.height / (scaleY || 1);
    return { left, top, width, height, cx: left + width / 2, cy: top + height / 2 };
  }

  function elRectInParentLocal(el, parentEl) {
    if (!el || !parentEl) return null;
    const r = (typeof el.left === 'number' && typeof el.top === 'number' && !el.getBoundingClientRect)
      ? el
      : el.getBoundingClientRect();
    const pr = parentEl.getBoundingClientRect();
    const scaleX = pr.width / (parentEl.offsetWidth || pr.width || 1);
    const scaleY = pr.height / (parentEl.offsetHeight || pr.height || 1);
    const left = (r.left - pr.left) / (scaleX || 1);
    const top = (r.top - pr.top) / (scaleY || 1);
    const width = r.width / (scaleX || 1);
    const height = r.height / (scaleY || 1);
    return { left, top, width, height, cx: left + width / 2, cy: top + height / 2 };
  }

  function triggerCardNudge(el) {
    if (!el) return;
    el.classList.remove('card-nudge');
    void el.offsetWidth;
    el.classList.add('card-nudge');
    synth?.cardNudge?.();
    setTimeout(() => el.classList.remove('card-nudge'), 200);
  }

  function triggerDeniedFeedback(el = null) {
    synth?.cardDenied?.();
    haptics?.denied?.();
    if (el) {
      el.classList.remove('is-denied-shake');
      void el.offsetWidth;
      el.classList.add('is-denied-shake');
      setTimeout(() => el.classList.remove('is-denied-shake'), 280);
    }
  }

  function cancelReturnAnim() {
    if (returnAnimTimer !== null) {
      clearTimeout(returnAnimTimer);
      returnAnimTimer = null;
    }
    if (activeOriginEl) {
      activeOriginEl.classList.remove('is-drag-origin');
      activeOriginEl = null;
    }
    if (dragGhost) {
      dragGhost.classList.remove('is-returning', 'is-snapped', 'show');
      delete dragGhost.dataset.patCat;
      dragGhost.style.transform = '';
      dragGhost.innerHTML = '';
    }
  }

  // FB-095 / FB-106: Dual-Trigger Anti-Mistap Reroll Confirmation (Double-Tap <= 320ms OR Hold 1.25s SVG Ring + charge SFX/haptics)
  const rerollLastTapAt = {};
  function bindRerollConfirmGesture(btn, { key, canAfford, onTrigger, onDenied }) {
    if (!btn) return;
    const HOLD_DELAY_MS = 100;
    const HOLD_TOTAL_MS = 1250;
    const RING_R = 15;
    const RING_C = 2 * Math.PI * RING_R;

    let holding = false;
    let cancelled = false;
    let fired = false;
    let sx = 0;
    let sy = 0;
    let t0 = 0;
    let rafId = 0;
    let lastChargeStep = -1;
    let overlayEl = null;
    let progEl = null;

    const cleanup = () => {
      holding = false;
      lastChargeStep = -1;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (overlayEl) {
        overlayEl.remove();
        overlayEl = null;
        progEl = null;
      }
    };

    const ensureRing = () => {
      if (overlayEl) return;
      overlayEl = document.createElement('span');
      overlayEl.className = 'reroll-ring-overlay';
      overlayEl.innerHTML = `<svg class="reroll-ring-svg" viewBox="0 0 38 38" aria-hidden="true"><circle class="rr-track" cx="19" cy="19" r="${RING_R}"/><circle class="rr-prog" cx="19" cy="19" r="${RING_R}" stroke-dasharray="${RING_C.toFixed(2)}" stroke-dashoffset="${RING_C.toFixed(2)}"/></svg>`;
      progEl = overlayEl.querySelector('.rr-prog');
      btn.appendChild(overlayEl);
    };

    const step = () => {
      if (!holding) return;
      const elapsed = performance.now() - t0;
      if (elapsed >= HOLD_DELAY_MS) {
        ensureRing();
        const p = Math.min(1, (elapsed - HOLD_DELAY_MS) / (HOLD_TOTAL_MS - HOLD_DELAY_MS));
        if (progEl) progEl.setAttribute('stroke-dashoffset', (RING_C * (1 - p)).toFixed(2));
        const chargeStep = Math.floor(p * 8);
        if (p < 1 && chargeStep > lastChargeStep) {
          lastChargeStep = chargeStep;
          synth?.rerollChargeTick?.(p);
          haptics?.ratchet?.(p >= 0.72);
        }
        if (p >= 1) {
          fired = true;
          rerollLastTapAt[key] = 0;
          cleanup();
          haptics?.launch?.();
          onTrigger?.();
          return;
        }
      }
      rafId = requestAnimationFrame(step);
    };

    btn.addEventListener('click', (e) => e.stopPropagation());
    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.stopPropagation();
      if (canAfford && !canAfford()) {
        triggerDeniedFeedback(btn);
        onDenied?.();
        return;
      }
      cleanup();
      holding = true;
      cancelled = false;
      fired = false;
      sx = e.clientX;
      sy = e.clientY;
      t0 = performance.now();
      try { btn.setPointerCapture(e.pointerId); } catch {}
      rafId = requestAnimationFrame(step);
    });
    btn.addEventListener('pointermove', (e) => {
      if (!holding) return;
      if (Math.hypot(e.clientX - sx, e.clientY - sy) > 14) {
        cancelled = true;
        cleanup();
      }
    });
    const endHold = () => {
      if (!holding) return;
      const wasFired = fired;
      const wasCancelled = cancelled;
      cleanup();
      if (wasFired || wasCancelled) return;
      const now = performance.now();
      if (now - (rerollLastTapAt[key] || 0) <= DOUBLE_TAP_MS) {
        rerollLastTapAt[key] = 0;
        onTrigger?.();
      } else {
        rerollLastTapAt[key] = now;
        triggerCardNudge(btn);
      }
    };
    btn.addEventListener('pointerup', endHold);
    btn.addEventListener('pointercancel', () => { cancelled = true; cleanup(); });
    btn.addEventListener('lostpointercapture', () => { cancelled = true; cleanup(); });
  }

  function setGhostTransform(gx, gy, deg = 0) {
    if (!dragGhost) return;
    dragGhost.style.transform = `translate3d(${gx.toFixed(1)}px, ${gy.toFixed(1)}px, 0) translate(-50%, -50%) rotate(${deg.toFixed(2)}deg)`;
  }

  function tapKeyForMeta(meta) {
    if (meta.source === 'shop_offer') return `offer-${meta.offerIdx}`;
    if (meta.source === 'shop_pack') return `pack-${meta.packIdx}`;
    if (meta.source === 'pack_choice') return `choice-${meta.choiceIdx}`;
    return null;
  }

  function sortedBackpack() {
    return sortBackpackCards(run.backpack, run.backpackSortMode || 'kind');
  }

  function syncSortButtons() {
    const mode = run.backpackSortMode || 'kind';
    const lbl = SORT_MODE_LABELS[mode] || '品類';
    const html = `<span class="ui-svg-ico sm">${UI_SVGS.sort}</span><span>${lbl}</span>`;
    [btnBuyBpSort, btnPlayBpSort].forEach((btn) => {
      if (!btn) return;
      btn.innerHTML = html;
      btn.dataset.sortMode = mode;
      btn.title = `切換背包排序（目前：${lbl}）`;
    });
  }

  function handleCycleSort(e) {
    e?.stopPropagation();
    run.cycleBackpackSortMode?.();
    syncSortButtons();
    renderBuyBackpackGrid();
    renderGameplayBackpack();
  }

  btnBuyBpSort?.addEventListener('click', handleCycleSort);
  btnPlayBpSort?.addEventListener('click', handleCycleSort);
  syncSortButtons();

  function resetPreviewBtnVisual() {
    if (!btnPreviewBoard) return;
    if (previewBtnIco) previewBtnIco.innerHTML = UI_SVGS.arch;
    if (previewBtnLbl) previewBtnLbl.textContent = '檯面';
  }

  function clearDockUseZone() {
    dockUseZone?.classList.remove('is-hot', 'is-hover', 'is-denied');
  }

  function showDockUseZone(html, denied = false) {
    if (!dockUseZone) return;
    if (dockUsePill) dockUsePill.innerHTML = html;
    dockUseZone.classList.toggle('is-hot', !denied);
    dockUseZone.classList.toggle('is-denied', denied);
    dockUseZone.classList.remove('is-hover');
  }

  function syncBuyTabButton(overrideCount = null) {
    const isBp = buyTab === 'backpack';
    if (buyTabBtnIco) buyTabBtnIco.innerHTML = isBp ? UI_SVGS.shop : UI_SVGS.backpack;
    if (buyTabBtnLbl) buyTabBtnLbl.textContent = isBp ? '商店' : '背包';
    if (buyTabBpCount) {
      if (overrideCount !== null) {
        buyTabBpCount.textContent = String(overrideCount);
      } else if (!pendingBadgeHold) {
        buyTabBpCount.textContent = String(run.backpack.length);
      }
      buyTabBpCount.style.display = isBp ? 'none' : 'inline-block';
    }
  }

  function syncBuyTabBadge() {
    pendingBadgeHold = false;
    syncBuyTabButton(run.backpack.length);
  }

  function clearDragVisuals({ keepGhost = false } = {}) {
    if (!keepGhost) {
      dragGhost?.classList.remove('show', 'is-snapped', 'is-returning', 'pack-ghost');
      if (dragGhost) {
        delete dragGhost.dataset.patCat;
        dragGhost.style.transform = '';
        dragGhost.innerHTML = '';
      }
      if (activeOriginEl) {
        activeOriginEl.classList.remove('is-drag-origin');
        activeOriginEl = null;
      }
    }
    buyBottomBar?.classList.remove('drag-actions-mode');
    btnToggleBuyTab?.classList.remove('buy-drop-hot', 'buy-drop-hover', 'buy-drop-denied');
    syncBuyTabButton();
    resetPreviewBtnVisual();
    clearDockUseZone();
    dropZoneSell?.classList.remove('drop-hover');
    buyUpper?.classList.remove('drop-hot', 'drop-hover');
    document.querySelectorAll('#rowCards .slot-card').forEach((s) => s.classList.remove('drop-hot', 'drop-hover'));
    document.querySelectorAll('.alchemy-sock').forEach((s) => s.classList.remove('drop-hot', 'drop-hover'));
    document.querySelectorAll('#rowElementsInner .el-counter.potion-drag-hint').forEach((el) => el.classList.remove('potion-drag-hint'));
  }

  function attachCardGesture(el, meta) {
    if (!el) return;
    let down = false;
    let dragging = false;
    let longPressFired = false;
    let sx = 0;
    let sy = 0;
    let pid = null;
    let glowTimer = null;
    let longPressTimer = null;
    let grabDx = 0;
    let grabDy = 0;
    let originRect = null;
    let lastHoverKey = '';
    let lastMoveX = 0;
    let lastMoveT = 0;
    let smoothTilt = 0;

    const clearHoldTimers = () => {
      if (glowTimer !== null) {
        clearTimeout(glowTimer);
        glowTimer = null;
      }
      if (longPressTimer !== null) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
      el.classList.remove('is-hold-charging');
    };

    const beginDrag = (x, y) => {
      cancelReturnAnim();
      dragging = true;
      el.classList.remove('is-hover-tilting');
      resetCard3DTilt(el);
      activeOriginEl = el;
      el.classList.add('is-drag-origin');
      originRect = elRectInPhoneLocal(el);
      const p = clientToPhoneLocal(x, y);
      grabDx = originRect ? originRect.cx - p.x : 0;
      grabDy = originRect ? originRect.cy - p.y : 0;
      lastMoveX = x;
      lastMoveT = performance.now();
      smoothTilt = 0;
      lastHoverKey = '';

      synth?.cardPickup?.();
      haptics?.tap?.();

      // FB-082: Highlight matching Wuxing counter slot bottom bar while dragging a Wuxing potion
      if (!meta.isPack && meta.card && Object.prototype.hasOwnProperty.call(POTION_WUXING_GROUP, meta.card.id)) {
        const g = POTION_WUXING_GROUP[meta.card.id];
        document.querySelector(`#rowElementsInner .el-counter[data-g="${g}"]`)?.classList.add('potion-drag-hint');
      }

      if (dragGhost) {
        if (meta.isPack) {
          const icoCls = meta.pack.kind === 'part' ? 'part' : meta.pack.kind === 'potion' ? 'potion' : '';
          dragGhost.className = 'drag-ghost show pack-ghost';
          delete dragGhost.dataset.patCat;
          dragGhost.innerHTML = `<span class="pack-svg-ico ${icoCls}">${UI_SVGS[meta.pack.key]}</span><span class="shop-name">${meta.pack.name}</span>`;
        } else {
          dragGhost.className = `drag-ghost show r-${meta.card.rarity}`;
          dragGhost.dataset.patCat = getCardPatternCat(meta.card);
          dragGhost.innerHTML = buildCardFaceHtml(meta.card, { run });
          paintStaticSmallCards(dragGhost);
        }
        setGhostTransform(p.x + grabDx, p.y + grabDy, 0);
      }

      if (meta.source === 'shop_offer' || meta.source === 'shop_pack') {
        const price = meta.isPack ? meta.pack.price : meta.card.price;
        const ok = run.gold >= price;
        btnToggleBuyTab?.classList.add(ok ? 'buy-drop-hot' : 'buy-drop-denied');
        if (buyTabBtnIco) buyTabBtnIco.innerHTML = ok ? UI_SVGS.backpack : UI_SVGS.cross;
        if (buyTabBtnLbl) {
          buyTabBtnLbl.innerHTML = ok
            ? `<span>購買</span><span class="act-cost"><span class="ico-coin">${SVG_COIN}</span><span>-${price}</span></span>`
            : '金幣不足';
        }
        if (buyTabBpCount) buyTabBpCount.style.display = 'none';

        if (meta.source === 'shop_offer' && meta.card.kind === 'card' && ok) {
          document.querySelectorAll('#rowCards .slot-card.is-empty').forEach((s) => s.classList.add('drop-hot'));
        }
        if (meta.source === 'shop_offer' && (meta.card.kind === 'part' || meta.card.kind === 'potion')) {
          const actionText = meta.card.kind === 'part' ? '購買並安裝' : '購買並使用';
          const lbl = ok
            ? `<span>${actionText}</span><span class="act-cost"><span class="ico-coin">${SVG_COIN}</span><span>-${price}</span></span>`
            : '<span>金幣不足</span>';
          showDockUseZone(lbl, !ok);
        }
      } else if (meta.source === 'pack_choice') {
        const pKind = run.openPack?.packKind || meta.card.kind;
        if (pKind === 'part' || pKind === 'potion') {
          showDockUseZone(pKind === 'part' ? '<span>選釘安裝</span>' : '<span>立即使用</span>', false);
        } else {
          btnToggleBuyTab?.classList.add('buy-drop-hot');
          if (buyTabBtnIco) buyTabBtnIco.innerHTML = UI_SVGS.backpack;
          if (buyTabBtnLbl) buyTabBtnLbl.textContent = '收錄背包';
          if (buyTabBpCount) buyTabBpCount.style.display = 'none';
          document.querySelectorAll('#rowCards .slot-card.is-empty').forEach((s) => s.classList.add('drop-hot'));
        }
      } else if (
        meta.source === 'buy_backpack' ||
        meta.source === 'equipped_slot' ||
        meta.source === 'alchemy_input' ||
        meta.source === 'alchemy_output'
      ) {
        const c = meta.card;
        if (run.macroMode === 'buy') {
          buyBottomBar?.classList.add('drag-actions-mode');
          if (dropZoneSell) {
            dropZoneSell.innerHTML = `<span>賣出</span><span class="act-cost"><span class="ico-coin">${SVG_COIN}</span><span>+${c.sellValue}</span></span>`;
          }
          if (meta.source !== 'equipped_slot' && (c.kind === 'part' || c.kind === 'potion')) {
            showDockUseZone(c.kind === 'part' ? '<span>選釘安裝</span>' : '<span>立即使用</span>', false);
          }
        }
        if (c.kind === 'card') {
          document.querySelectorAll('#rowCards .slot-card').forEach((s) => {
            if (meta.source === 'equipped_slot' && Number(s.dataset.slotIdx) === meta.slotIdx) return;
            s.classList.add('drop-hot');
          });
        }
        if (meta.source !== 'buy_backpack' && run.macroMode === 'buy' && buyTab === 'backpack') {
          buyUpper?.classList.add('drop-hot');
        }
        // FB-065: Highlight Alchemy Input Slots 0 & 1 ONLY (output slot is strictly take-only!)
        if (run.macroMode === 'buy' && buyTab === 'backpack' && meta.source !== 'alchemy_output') {
          [alchemySlot0, alchemySlot1].forEach((sock, idx) => {
            if (!sock) return;
            if (meta.source === 'alchemy_input' && meta.alchIdx === idx) return;
            sock.classList.add('drop-hot');
          });
        }
      }
    };

    const updateHover = (x, y) => {
      const p = clientToPhoneLocal(x, y);
      const gx = p.x + grabDx;
      const gy = p.y + grabDy;
      const now = performance.now();
      const dt = Math.max(8, now - lastMoveT);
      const vx = (x - lastMoveX) / dt;
      lastMoveX = x;
      lastMoveT = now;
      const targetTilt = Math.max(-5.5, Math.min(5.5, vx * 5.2));
      smoothTilt = smoothTilt * 0.58 + targetTilt * 0.42;

      btnToggleBuyTab?.classList.remove('buy-drop-hover');
      dockUseZone?.classList.remove('is-hover');
      dropZoneSell?.classList.remove('drop-hover');
      buyUpper?.classList.remove('drop-hover');
      document.querySelectorAll('#rowCards .slot-card').forEach((s) => s.classList.remove('drop-hover'));
      document.querySelectorAll('.alchemy-sock').forEach((s) => s.classList.remove('drop-hover'));

      let snappedEl = null;
      let nextHoverKey = '';
      let overDenied = false;

      if (meta.source === 'shop_offer' || meta.source === 'shop_pack' || meta.source === 'pack_choice') {
        if (btnToggleBuyTab?.classList.contains('buy-drop-hot') && pointInEl(x, y, btnToggleBuyTab)) {
          btnToggleBuyTab.classList.add('buy-drop-hover');
          nextHoverKey = 'buy-btn';
        } else if (btnToggleBuyTab?.classList.contains('buy-drop-denied') && pointInEl(x, y, btnToggleBuyTab)) {
          nextHoverKey = 'buy-denied';
          overDenied = true;
        } else if (dockUseZone?.classList.contains('is-hot') && pointInEl(x, y, dockCardsWrap, MAGNET_PAD_PX)) {
          dockUseZone.classList.add('is-hover');
          nextHoverKey = 'dock-use';
        } else if (dockUseZone?.classList.contains('is-denied') && pointInEl(x, y, dockCardsWrap, MAGNET_PAD_PX)) {
          nextHoverKey = 'dock-use-denied';
          overDenied = true;
        } else {
          const hotSlots = Array.from(document.querySelectorAll('#rowCards .slot-card.drop-hot'));
          const hitSlot = findNearestDropEl(x, y, hotSlots, MAGNET_PAD_PX);
          if (hitSlot) {
            hitSlot.classList.add('drop-hover');
            snappedEl = hitSlot;
            nextHoverKey = `slot-${hitSlot.dataset.slotIdx}`;
          }
        }
      } else if (
        meta.source === 'buy_backpack' ||
        meta.source === 'equipped_slot' ||
        meta.source === 'alchemy_input' ||
        meta.source === 'alchemy_output'
      ) {
        if (dockUseZone?.classList.contains('is-hot') && pointInEl(x, y, dockCardsWrap, MAGNET_PAD_PX)) {
          dockUseZone.classList.add('is-hover');
          nextHoverKey = 'dock-use';
        } else if (run.macroMode === 'buy' && dropZoneSell && pointInEl(x, y, dropZoneSell)) {
          dropZoneSell.classList.add('drop-hover');
          nextHoverKey = 'zone-sell';
        } else {
          const hotAlch = Array.from(document.querySelectorAll('.alchemy-sock.drop-hot'));
          const hitAlch = findNearestDropEl(x, y, hotAlch, MAGNET_PAD_PX);
          if (hitAlch) {
            hitAlch.classList.add('drop-hover');
            snappedEl = hitAlch;
            nextHoverKey = `alch-${hitAlch.dataset.alchIdx}`;
          } else {
            const hotSlots = Array.from(document.querySelectorAll('#rowCards .slot-card.drop-hot'));
            const hitSlot = findNearestDropEl(x, y, hotSlots, MAGNET_PAD_PX);
            if (hitSlot) {
              hitSlot.classList.add('drop-hover');
              snappedEl = hitSlot;
              nextHoverKey = `slot-${hitSlot.dataset.slotIdx}`;
            } else if (buyUpper?.classList.contains('drop-hot') && pointInEl(x, y, buyUpper)) {
              buyUpper.classList.add('drop-hover');
              nextHoverKey = 'bp-upper';
            }
          }
        }
      }

      if (nextHoverKey !== lastHoverKey) {
        if (overDenied) {
          synth?.cardDenied?.();
          haptics?.denied?.();
        } else if (nextHoverKey) {
          synth?.cardSnap?.();
          haptics?.ratchet?.(false);
        }
        lastHoverKey = nextHoverKey;
      }

      if (dragGhost) {
        if (snappedEl) {
          const tr = elRectInPhoneLocal(snappedEl);
          dragGhost.classList.add('is-snapped');
          if (tr) setGhostTransform(tr.cx, tr.cy, 0);
        } else {
          dragGhost.classList.remove('is-snapped');
          setGhostTransform(gx, gy, smoothTilt);
        }
      }
    };

    const animateReturnToOrigin = () => {
      const originToRestore = el;
      const targetRect = elRectInPhoneLocal(originToRestore) || originRect;
      clearDragVisuals({ keepGhost: true });
      if (dragGhost && targetRect) {
        dragGhost.classList.remove('is-snapped');
        dragGhost.classList.add('is-returning');
        void dragGhost.offsetWidth;
        setGhostTransform(targetRect.cx, targetRect.cy, 0);
        synth?.cardReturn?.();
        returnAnimTimer = setTimeout(() => {
          returnAnimTimer = null;
          originToRestore.classList.remove('is-drag-origin');
          if (activeOriginEl === originToRestore) activeOriginEl = null;
          dragGhost.classList.remove('is-returning', 'show', 'pack-ghost');
          dragGhost.style.transform = '';
          dragGhost.innerHTML = '';
        }, 165);
      } else {
        clearDragVisuals();
      }
    };

    const finishDrag = (x, y, cancelled = false) => {
      if (!down) return;
      down = false;
      activeCardDrag = null;
      clearHoldTimers();

      if (longPressFired) {
        longPressFired = false;
        return;
      }

      if (!dragging) {
        if (cancelled) return;
        const tk = tapKeyForMeta(meta);
        const now = performance.now();
        if (tk && lastTapState.key === tk && now - lastTapState.ts <= DOUBLE_TAP_MS) {
          lastTapState = { key: null, ts: 0 };
          if (meta.source === 'shop_offer') onQuickBuyOffer?.(meta.offerIdx, el);
          else if (meta.source === 'shop_pack') onQuickBuyPack?.(meta.packIdx, el);
          else if (meta.source === 'pack_choice') onQuickClaimPackCard?.(meta.choiceIdx, el);
        } else {
          lastTapState = tk ? { key: tk, ts: now } : { key: null, ts: 0 };
          triggerCardNudge(el);
        }
        return;
      }

      dragging = false;
      const hoveredSlot = document.querySelector('#rowCards .slot-card.drop-hover');
      const hoveredAlch = document.querySelector('.alchemy-sock.drop-hover');
      const overBuyBtn = btnToggleBuyTab?.classList.contains('buy-drop-hover');
      const overDockUse = dockUseZone?.classList.contains('is-hover');
      const overSell = dropZoneSell?.classList.contains('drop-hover');
      const overUnequip = buyUpper?.classList.contains('drop-hover');

      let actionFn = null;
      if (!cancelled) {
        if (meta.source === 'shop_offer') {
          if (overBuyBtn) actionFn = () => onBuyOfferToBackpack?.(meta.offerIdx);
          else if (overDockUse) actionFn = () => onBuyOfferAndUse?.(meta.offerIdx);
          else if (hoveredSlot) actionFn = () => onBuyOfferToSlot?.(meta.offerIdx, Number(hoveredSlot.dataset.slotIdx));
        } else if (meta.source === 'shop_pack') {
          if (overBuyBtn) actionFn = () => onBuyAndOpenPack?.(meta.packIdx);
        } else if (meta.source === 'pack_choice') {
          if (overDockUse || overBuyBtn) actionFn = () => onClaimPackCard?.(meta.choiceIdx, -1);
          else if (hoveredSlot) actionFn = () => onClaimPackCard?.(meta.choiceIdx, Number(hoveredSlot.dataset.slotIdx));
        } else if (meta.source === 'buy_backpack') {
          if (overDockUse) actionFn = () => onUseBackpackCard?.(meta.card.uid);
          else if (overSell) actionFn = () => onSellFromBackpack?.(meta.card.uid);
          else if (hoveredAlch) actionFn = () => onMoveToAlchemyInput?.('buy_backpack', meta.card.uid, Number(hoveredAlch.dataset.alchIdx));
          else if (hoveredSlot) actionFn = () => onEquipFromBackpack?.(meta.card.uid, Number(hoveredSlot.dataset.slotIdx));
        } else if (meta.source === 'equipped_slot') {
          if (overSell) actionFn = () => onSellFromSlot?.(meta.slotIdx);
          else if (hoveredAlch) actionFn = () => onMoveToAlchemyInput?.('equipped_slot', meta.slotIdx, Number(hoveredAlch.dataset.alchIdx));
          else if (overUnequip) actionFn = () => onUnequipSlot?.(meta.slotIdx);
          else if (hoveredSlot) actionFn = () => onSwapSlots?.(meta.slotIdx, Number(hoveredSlot.dataset.slotIdx));
        } else if (meta.source === 'alchemy_input') {
          if (overDockUse) actionFn = () => onUseFromAlchemy?.('alchemy_input', meta.alchIdx);
          else if (overSell) actionFn = () => onSellFromAlchemy?.('alchemy_input', meta.alchIdx);
          else if (hoveredAlch) actionFn = () => onMoveToAlchemyInput?.('alchemy_input', meta.alchIdx, Number(hoveredAlch.dataset.alchIdx));
          else if (overUnequip) actionFn = () => onMoveFromAlchemyToBackpack?.(meta.alchIdx);
          else if (hoveredSlot) actionFn = () => onMoveFromAlchemyToSlot?.(meta.alchIdx, Number(hoveredSlot.dataset.slotIdx));
        } else if (meta.source === 'alchemy_output') {
          if (overDockUse) actionFn = () => onUseFromAlchemy?.('alchemy_output', 0);
          else if (overSell) actionFn = () => onSellFromAlchemy?.('alchemy_output', 0);
          else if (overUnequip) actionFn = () => onClaimAlchemyOutputToBackpack?.();
          else if (hoveredSlot) actionFn = () => onClaimAlchemyOutputToSlot?.(Number(hoveredSlot.dataset.slotIdx));
        }
      }

      if (!actionFn) {
        animateReturnToOrigin();
        return;
      }

      clearDragVisuals();
      synth?.cardDrop?.();
      haptics?.tap?.();
      actionFn();
    };

    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.stopPropagation();
      down = true;
      dragging = false;
      longPressFired = false;
      sx = e.clientX;
      sy = e.clientY;
      pid = e.pointerId;
      activeCardDrag = { finish: () => finishDrag(sx, sy, true) };
      try { el.setPointerCapture(pid); } catch {}
      clearHoldTimers();
      glowTimer = setTimeout(() => {
        glowTimer = null;
        if (down && !dragging) el.classList.add('is-hold-charging');
      }, HOLD_GLOW_MS);
      longPressTimer = setTimeout(() => {
        longPressTimer = null;
        if (!down || dragging) return;
        longPressFired = true;
        down = false;
        activeCardDrag = null;
        el.classList.remove('is-hold-charging');
        lastTapState = { key: null, ts: 0 };
        try { el.releasePointerCapture(pid); } catch {}
        haptics?.tap?.();
        onOpenCardInspect?.(meta);
      }, LONG_PRESS_MS);
    });

    el.addEventListener('pointermove', (e) => {
      if (!down) return;
      if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
        finishDrag(e.clientX, e.clientY, true);
        return;
      }
      const dist = Math.hypot(e.clientX - sx, e.clientY - sy);
      if (!dragging && dist > DRAG_THRESH_PX) {
        clearHoldTimers();
        if (meta.canDrag) beginDrag(e.clientX, e.clientY);
      }
      if (dragging) updateHover(e.clientX, e.clientY);
    });

    el.addEventListener('pointerup', (e) => finishDrag(e.clientX, e.clientY, false));
    el.addEventListener('pointercancel', (e) => finishDrag(e.clientX, e.clientY, true));
    el.addEventListener('lostpointercapture', (e) => {
      if (!longPressFired) finishDrag(e.clientX, e.clientY, true);
    });
  }

  function renderBuyBackpackGrid() {
    buyBpDirty = false;
    if (buyBpCount) buyBpCount.textContent = `(${run.backpack.length})`;
    if (!buyBpGrid) return;
    buyBpGrid.innerHTML = '';
    const items = sortedBackpack();
    for (const c of items) {
      const el = document.createElement('div');
      el.className = `shop-card r-${c.rarity}`;
      el.dataset.patCat = getCardPatternCat(c);
      el.innerHTML = buildCardFaceHtml(c, { run });
      attachCardGesture(el, { source: 'buy_backpack', card: c, canDrag: true });
      buyBpGrid.appendChild(el);
    }
    paintStaticSmallCards(buyBpGrid);
  }

  function renderGameplayBackpack() {
    playBpDirty = false;
    syncSortButtons();
    if (playBpCount) playBpCount.textContent = `(${run.backpack.length})`;
    if (!playBpGrid) return;
    playBpGrid.innerHTML = '';
    const items = sortedBackpack();
    for (const c of items) {
      const el = document.createElement('div');
      el.className = `shop-card r-${c.rarity}`;
      el.dataset.patCat = getCardPatternCat(c);
      el.style.cursor = 'pointer';
      el.innerHTML = buildCardFaceHtml(c, { run });
      attachCardGesture(el, { source: 'play_backpack', card: c, canDrag: false });
      playBpGrid.appendChild(el);
    }
    paintStaticSmallCards(playBpGrid);
  }

  function renderAlchemyBench() {
    const inputs = run.alchemyInputs || [null, null];
    [alchemySlot0, alchemySlot1].forEach((sock, idx) => {
      if (!sock) return;
      const c = inputs[idx];
      sock.innerHTML = '';
      sock.classList.toggle('has-card', Boolean(c));
      if (c) {
        const cardEl = document.createElement('div');
        cardEl.className = `shop-card r-${c.rarity}`;
        cardEl.dataset.patCat = getCardPatternCat(c);
        cardEl.innerHTML = buildCardFaceHtml(c, { run });
        attachCardGesture(cardEl, { source: 'alchemy_input', alchIdx: idx, card: c, canDrag: true });
        sock.appendChild(cardEl);
      }
    });

    if (alchemyOutputSlot) {
      alchemyOutputSlot.innerHTML = '';
      const outCard = run.alchemyOutput;
      const preview = !outCard && inputs[0] && inputs[1] ? getAlchemyPreview?.() : null;
      const readyPreview = Boolean(preview);
      alchemyOutputSlot.classList.toggle('has-card', Boolean(outCard));
      alchemyOutputSlot.classList.toggle('ready-preview', readyPreview);
      alchemyOutputSlot.classList.toggle('preview-refine', preview?.mode === 'refine');
      alchemyOutputSlot.classList.toggle('preview-recipe', preview?.mode === 'recipe');
      alchemyOutputSlot.classList.toggle('preview-free', preview?.mode === 'free');
      if (outCard) {
        const cardEl = document.createElement('div');
        cardEl.className = `shop-card r-${outCard.rarity}`;
        cardEl.dataset.patCat = getCardPatternCat(outCard);
        cardEl.innerHTML = buildCardFaceHtml(outCard, { run });
        attachCardGesture(cardEl, { source: 'alchemy_output', card: outCard, canDrag: true });
        alchemyOutputSlot.appendChild(cardEl);
      } else if (preview) {
        const badgeText = preview.mode === 'refine'
          ? `精煉 ➜ ${preview.targetDef?.name || '升階'}`
          : preview.mode === 'recipe'
            ? `配方 ➜ ${preview.targetDef?.name || '成品'}`
            : `自由・${preview.targetRarity || 'R'}`;
        alchemyOutputSlot.innerHTML = `<span class="ui-svg-ico lg">${UI_SVGS.flask}</span><span class="alchemy-preview-tag">${badgeText}</span>`;
      } else {
        alchemyOutputSlot.innerHTML = `<span class="ui-svg-ico lg" style="opacity:0.4;">${UI_SVGS.flask}</span>`;
      }
    }

    if (btnConfirmAlchemy) {
      const canConfirm = Boolean(inputs[0] && inputs[1] && !run.alchemyOutput);
      btnConfirmAlchemy.disabled = !canConfirm;
      btnConfirmAlchemy.classList.toggle('is-ready', canConfirm);
    }
    paintStaticSmallCards(buyAlchemyPane);
  }

  function playAlchemyOutputPop() {
    if (!alchemyOutputSlot) return;
    alchemyOutputSlot.classList.remove('output-pop');
    void alchemyOutputSlot.offsetWidth;
    alchemyOutputSlot.classList.add('output-pop');
  }

  function clearPaneAnimations() {
    tabSwitchSeq += 1;
    [buyShopPane, buyBackpackPane, buyStagePane, buyAlchemyPane].forEach((el) => {
      if (!el) return;
      el.getAnimations?.().forEach((a) => a.cancel());
      el.classList.remove('is-exiting');
    });
  }

  function render(stageDef) {
    clearPaneAnimations();
    const isShop = buyTab === 'shop';
    buyShopPane?.classList.toggle('active', isShop);
    buyBackpackPane?.classList.toggle('active', !isShop);
    buyStagePane?.classList.toggle('active', isShop);
    buyAlchemyPane?.classList.toggle('active', !isShop);
    syncBuyTabButton();
    resetPreviewBtnVisual();

    // 1. Upper A Row 1: 4 mixed single offers
    if (shopOffersGrid) {
      shopOffersGrid.innerHTML = '';
      run.shopOffers.forEach((offer, idx) => {
        const wrap = document.createElement('div');
        wrap.className = 'shop-offer-wrap';
        const cardEl = document.createElement('div');
        if (offer.sold) {
          cardEl.className = 'shop-card is-sold';
        } else {
          cardEl.className = `shop-card r-${offer.card.rarity}`;
          cardEl.dataset.patCat = getCardPatternCat(offer.card);
          cardEl.innerHTML = buildCardFaceHtml(offer.card, { run });
          attachCardGesture(cardEl, { source: 'shop_offer', offerIdx: idx, card: offer.card, canDrag: true });
        }
        const priceEl = document.createElement('span');
        priceEl.className = `price-pill${!offer.sold && run.gold < offer.card.price ? ' unaffordable' : ''}`;
        priceEl.innerHTML = offer.sold ? '—' : `<span class="ico-coin">${SVG_COIN}</span><span>${offer.card.price}</span>`;
        wrap.appendChild(cardEl);
        wrap.appendChild(priceEl);
        shopOffersGrid.appendChild(wrap);
      });
    }

    // 2. Upper A Row 2: 3 compact booster packs + 1 vertical shop refresh button
    if (shopRow2Grid) {
      shopRow2Grid.innerHTML = '';
      run.shopPacks.forEach((pk, idx) => {
        const wrap = document.createElement('div');
        wrap.className = 'shop-offer-wrap';
        const el = document.createElement('div');
        el.className = `pack-card${pk.sold ? ' is-sold' : ''}`;
        const icoCls = pk.kind === 'part' ? 'part' : pk.kind === 'potion' ? 'potion' : '';
        el.innerHTML = `
          <span class="pack-svg-ico ${icoCls}">${UI_SVGS[pk.key] || UI_SVGS.pack_card}</span>
          <span class="shop-name">${pk.name}</span>
        `;
        if (!pk.sold) {
          attachCardGesture(el, { source: 'shop_pack', packIdx: idx, pack: pk, isPack: true, canDrag: true });
        }
        const priceEl = document.createElement('span');
        priceEl.className = `price-pill${!pk.sold && run.gold < pk.price ? ' unaffordable' : ''}`;
        priceEl.innerHTML = pk.sold ? '—' : `<span class="ico-coin">${SVG_COIN}</span><span>${pk.price}</span>`;
        wrap.appendChild(el);
        wrap.appendChild(priceEl);
        shopRow2Grid.appendChild(wrap);
      });

      const rCost = getShopRerollCost(run.shopRerollCount);
      const unaff = run.redStoneCurrency < rCost;
      const rfWrap = document.createElement('div');
      rfWrap.className = 'shop-offer-wrap';
      const rfBtn = document.createElement('button');
      rfBtn.type = 'button';
      rfBtn.id = 'btnRerollShop';
      rfBtn.className = `refresh-vert-btn${unaff ? ' unaffordable' : ''}`;
      rfBtn.title = '雙點或長按 1.25s 花費賢者之石刷新商店';
      rfBtn.innerHTML = `<span class="rf-ico">${UI_SVGS.refresh}</span>`;
      bindRerollConfirmGesture(rfBtn, {
        key: 'shop',
        canAfford: () => run.redStoneCurrency >= rCost,
        onTrigger: () => onRerollShop?.(),
        onDenied: () => onRerollShop?.()
      });

      const rfCostBar = document.createElement('span');
      rfCostBar.id = 'btnRerollShopCost';
      rfCostBar.className = `price-pill is-stone${unaff ? ' unaffordable' : ''}`;
      rfCostBar.innerHTML = `<span class="ico-sage-gem">${SVG_SAGE_GEM}</span><span>${rCost}</span>`;

      rfWrap.appendChild(rfBtn);
      rfWrap.appendChild(rfCostBar);
      shopRow2Grid.appendChild(rfWrap);
    }

    // 3. Upper A: Pack Open 3-Choose-1 Overlay (minimal text!)
    if (buyPackOverlay) {
      if (run.openPack && isShop) {
        buyPackOverlay.classList.add('show');
        if (packOpenTitle) packOpenTitle.textContent = run.openPack.packName;
        if (packOpenCards) {
          packOpenCards.innerHTML = '';
          run.openPack.cards.forEach((c, idx) => {
            const el = document.createElement('div');
            el.className = `shop-card r-${c.rarity}`;
            el.dataset.patCat = getCardPatternCat(c);
            el.innerHTML = buildCardFaceHtml(c, { run });
            attachCardGesture(el, { source: 'pack_choice', choiceIdx: idx, card: c, canDrag: true });
            packOpenCards.appendChild(el);
          });
        }
      } else {
        buyPackOverlay.classList.remove('show');
      }
    }

    // 4. Lower A: Upcoming Stage Info (FB-088 pure text header + details in lower body)
    if (buyStagePane && stageDef) {
      const isBoss = stageDef.type === 'boss';
      const isMid = stageDef.type === 'mid';
      const pillCls = isBoss ? 'is-boss' : isMid ? 'is-mid' : '';
      const pillLbl = isBoss ? '最終尾關 Boss' : isMid ? '中關' : '一般小關';
      const titleTxt = isBoss ? `${stageDef.code} ${stageDef.bossName || '黃銅鍋爐偶'}` : `${stageDef.code} 關`;
      const hCost = getHazardRerollCost(stageDef.type, run.hazardRerollCount);
      buyStagePane.innerHTML = `
        <div class="pane-hdr"><span>關卡資訊</span></div>
        <div class="stage-info-body">
          <div class="stage-info-top">
            <div class="stage-info-badge">
              <span class="stage-type-pill ${pillCls}">${pillLbl}</span>
              <span>${titleTxt}</span>
            </div>
            <div class="stage-info-target">${isBoss ? SVG_BLOOD_DROP : SVG_TARGET}<span>${stageDef.target.toLocaleString()}</span></div>
          </div>
          <div class="stage-mod-card${stageDef.type === 'small' ? ' is-calm' : ''}" id="buyStageModCard">
            <div class="stage-mod-ico">${stageDef.modifier?.icon || `<span class="ui-svg-ico lg">${UI_SVGS.calm}</span>`}</div>
            <div class="stage-mod-body">
              <div class="stage-mod-name">${stageDef.modifier?.name || '無關卡干擾'}</div>
              <div class="stage-mod-desc">${stageDef.modifier?.desc || '純分數達標關卡，無額外干擾。'}</div>
            </div>
            ${stageDef.type !== 'small' ? `<button class="refresh-vert-btn compact-hz${run.redStoneCurrency < hCost ? ' unaffordable' : ''}" id="btnRerollHazard" type="button" title="雙點或長按 1.25s 花費賢者之石刷新關卡干擾"><span class="rf-ico">${UI_SVGS.refresh}</span><span class="rf-cost"><span class="ico-sage-gem">${SVG_SAGE_GEM}</span><span>${hCost}</span></span></button>` : ''}
          </div>
        </div>
      `;
      const modCard = buyStagePane.querySelector('#buyStageModCard');
      if (modCard && stageDef.type !== 'small') {
        modCard.addEventListener('click', () => onInspectStage?.(stageDef));
      }
      const hzBtn = buyStagePane.querySelector('#btnRerollHazard');
      if (hzBtn) {
        bindRerollConfirmGesture(hzBtn, {
          key: 'hazard',
          canAfford: () => run.redStoneCurrency >= hCost,
          onTrigger: () => onRerollHazard?.(),
          onDenied: () => onRerollHazard?.()
        });
      }
    }

    // 5. FB-104: Lazy-render hidden backpack & alchemy bench so shop purchases never stall on invisible DOM
    syncSortButtons();
    if (buyBpCount) buyBpCount.textContent = `(${run.backpack.length})`;
    if (isShop) {
      buyBpDirty = true;
      paintStaticSmallCards(buyShopPane);
      if (run.openPack) paintStaticSmallCards(buyPackOverlay);
    } else {
      renderBuyBackpackGrid();
      renderAlchemyBench();
    }
    if (run.macroMode === 'play') {
      renderGameplayBackpack();
    } else {
      playBpDirty = true;
    }
  }

  function playFlyToBackpack(card, fromElOrRect, onArrive) {
    if (!phoneScreen || !card) { onArrive?.(); return; }
    const startRect = elRectInPhoneLocal(fromElOrRect) || elRectInPhoneLocal(buyUpper);
    const targetRect = elRectInPhoneLocal(btnToggleBuyTab);
    if (!startRect || !targetRect) { onArrive?.(); return; }

    pendingBadgeHold = true;
    const fx = document.createElement('div');
    fx.className = `fly-card-fx r-${card.rarity || 'N'}`;
    fx.dataset.patCat = getCardPatternCat(card);
    fx.innerHTML = buildCardFaceHtml(card, { run });
    phoneScreen.appendChild(fx);
    paintStaticSmallCards(fx);

    const sx = startRect.cx;
    const sy = startRect.cy;
    const tx = targetRect.cx;
    const ty = targetRect.cy;
    const cpx = (sx + tx) / 2;
    const cpy = Math.min(sy, ty) - 56;
    const dur = 340;
    const t0 = performance.now();

    const step = (now) => {
      const t = Math.min(1, (now - t0) / dur);
      const u = 1 - t;
      const x = u * u * sx + 2 * u * t * cpx + t * t * tx;
      const y = u * u * sy + 2 * u * t * cpy + t * t * ty;
      const sc = 1 - 0.66 * t;
      const rot = 14 * t;
      const op = t < 0.78 ? 1 : 1 - (t - 0.78) / 0.22;
      fx.style.opacity = op.toFixed(2);
      fx.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${sc.toFixed(3)}) rotate(${rot.toFixed(1)}deg)`;
      if (t < 1) {
        requestAnimationFrame(step);
      } else {
        fx.remove();
        if (btnToggleBuyTab) {
          btnToggleBuyTab.classList.remove('bp-btn-pop');
          void btnToggleBuyTab.offsetWidth;
          btnToggleBuyTab.classList.add('bp-btn-pop');
          setTimeout(() => btnToggleBuyTab.classList.remove('bp-btn-pop'), 280);
        }
        synth?.cardFlyArrive?.();
        haptics?.tap?.();
        onArrive?.();
      }
    };
    requestAnimationFrame(step);
  }

  function playPackOpenAnim(pk, fromElOrRect = null) {
    if (!buyUpper || !buyPackOverlay || !pk) return;
    buyUpper.querySelectorAll('.pack-rip-actor, .pack-rip-flash').forEach((n) => n.remove());
    buyPackOverlay.classList.add('is-pack-ripping');

    const upW = buyUpper.offsetWidth || 354;
    const upH = buyUpper.offsetHeight || 320;
    const cx = upW / 2;
    const cy = upH / 2;
    const startRect = elRectInParentLocal(fromElOrRect, buyUpper);
    const sx = startRect ? startRect.cx : cx;
    const sy = startRect ? startRect.cy : cy;

    const kindCls = pk.kind === 'part' ? 'part' : pk.kind === 'potion' ? 'potion' : 'card';
    const actor = document.createElement('div');
    actor.className = `pack-rip-actor ${kindCls}`;
    actor.innerHTML = `<span class="pack-svg-ico ${kindCls === 'card' ? '' : kindCls}">${UI_SVGS[pk.key] || UI_SVGS.pack_card}</span><span class="shop-name">${pk.name}</span>`;
    actor.style.left = `${sx.toFixed(1)}px`;
    actor.style.top = `${sy.toFixed(1)}px`;
    actor.style.transform = 'translate(-50%, -50%) scale(0.95)';
    buyUpper.appendChild(actor);

    requestAnimationFrame(() => {
      actor.style.transition = 'left 280ms cubic-bezier(0.22, 1, 0.36, 1), top 280ms cubic-bezier(0.22, 1, 0.36, 1), transform 280ms cubic-bezier(0.22, 1, 0.36, 1)';
      actor.style.left = `${cx.toFixed(1)}px`;
      actor.style.top = `${cy.toFixed(1)}px`;
      actor.style.transform = 'translate(-50%, -50%) scale(1.18)';
    });

    setTimeout(() => {
      if (!actor.isConnected) return;
      actor.style.transition = 'none';
      actor.style.transform = '';
      actor.classList.add('is-shaking');
      const flash = document.createElement('div');
      flash.className = `pack-rip-flash ${kindCls}`;
      flash.style.left = `${cx.toFixed(1)}px`;
      flash.style.top = `${cy.toFixed(1)}px`;
      buyUpper.appendChild(flash);
      synth?.packRip?.();
      haptics?.launch?.();

      setTimeout(() => {
        actor.remove();
        flash.remove();
        buyPackOverlay.classList.remove('is-pack-ripping');
        paintStaticSmallCards(packOpenCards);
        const fanOffsets = [-24, 0, 24];
        packOpenCards?.querySelectorAll('.shop-card').forEach((cardEl, i) => {
          cardEl.classList.remove('pack-card-enter');
          cardEl.style.setProperty('--fan-dx', `${fanOffsets[i] ?? 0}px`);
          cardEl.style.animationDelay = `${i * 90}ms`;
          void cardEl.offsetWidth;
          cardEl.classList.add('pack-card-enter');
        });
      }, 360);
    }, 280);
  }

  function animatePanePair(outEl, inEl, toBackpack, delayMs, seq) {
    if (!outEl || !inEl) return;
    outEl.getAnimations?.().forEach((a) => a.cancel());
    inEl.getAnimations?.().forEach((a) => a.cancel());
    outEl.classList.remove('active');
    outEl.classList.add('is-exiting');
    inEl.classList.remove('is-exiting');
    inEl.classList.add('active');

    const ease = 'cubic-bezier(0.22, 1, 0.36, 1)';
    const outX = toBackpack ? '-36%' : '36%';
    const inX = toBackpack ? '36%' : '-36%';
    const outAnim = outEl.animate?.([
      { transform: 'translate3d(0,0,0)', opacity: 1 },
      { transform: `translate3d(${outX},0,0)`, opacity: 0 }
    ], { duration: 240, delay: delayMs, easing: ease, fill: 'both' });

    const inAnim = inEl.animate?.([
      { transform: `translate3d(${inX},0,0)`, opacity: 0 },
      { transform: 'translate3d(0,0,0)', opacity: 1 }
    ], { duration: 240, delay: delayMs, easing: ease, fill: 'both' });

    if (outAnim) {
      outAnim.onfinish = () => {
        if (seq === tabSwitchSeq) outEl.classList.remove('is-exiting');
        outAnim.cancel();
      };
    } else {
      outEl.classList.remove('is-exiting');
    }
    if (inAnim) {
      inAnim.onfinish = () => {
        inAnim.cancel();
      };
    }
  }

  function switchBuyTab(nextTab, animate = true) {
    const target = nextTab === 'backpack' ? 'backpack' : 'shop';
    if (target === buyTab) return;
    const toBackpack = target === 'backpack';
    buyTab = target;

    if (!animate) {
      clearPaneAnimations();
      render(run.getCurrentStage());
      return;
    }

    tabSwitchSeq += 1;
    const seq = tabSwitchSeq;
    syncBuyTabButton();
    resetPreviewBtnVisual();
    if (btnToggleBuyTab) {
      btnToggleBuyTab.classList.remove('tab-switch-pop');
      void btnToggleBuyTab.offsetWidth;
      btnToggleBuyTab.classList.add('tab-switch-pop');
      setTimeout(() => btnToggleBuyTab.classList.remove('tab-switch-pop'), 200);
    }
    synth?.tabSwitch?.(toBackpack);
    haptics?.tap?.();

    const outUpper = toBackpack ? buyShopPane : buyBackpackPane;
    const inUpper = toBackpack ? buyBackpackPane : buyShopPane;
    const outLower = toBackpack ? buyStagePane : buyAlchemyPane;
    const inLower = toBackpack ? buyAlchemyPane : buyStagePane;

    // Refresh target content before sliding in (only rebuild backpack/alchemy when dirty)
    syncSortButtons();
    if (toBackpack && buyBpDirty) {
      renderBuyBackpackGrid();
      renderAlchemyBench();
    }
    animatePanePair(outUpper, inUpper, toBackpack, 0, seq);
    animatePanePair(outLower, inLower, toBackpack, 35, seq);
    if (toBackpack) {
      paintStaticSmallCards(buyBackpackPane);
      paintStaticSmallCards(buyAlchemyPane);
    } else {
      paintStaticSmallCards(buyShopPane);
    }
  }

  btnPreviewBoard?.addEventListener('click', () => onPreviewBoard?.());
  btnNextStage?.addEventListener('click', () => onEnterStage?.());
  btnToggleBuyTab?.addEventListener('click', () => {
    switchBuyTab(buyTab === 'shop' ? 'backpack' : 'shop', true);
  });
  btnSkipPack?.addEventListener('click', () => onSkipPack?.());
  btnConfirmAlchemy?.addEventListener('click', () => onConfirmAlchemy?.());
  btnRecipeBook?.addEventListener('click', () => onOpenRecipeBook?.());
  previewReturnZone?.addEventListener('click', () => returnShopCb?.());
  btnCloseBackpack?.addEventListener('click', () => closeBackpackCb?.());

  return {
    render,
    renderGameplayBackpack,
    syncBuyTabBadge,
    playFlyToBackpack,
    playPackOpenAnim,
    playAlchemyOutputPop,
    triggerDeniedFeedback,
    attachCardGesture,
    setBuyTab(tab) {
      buyTab = tab === 'backpack' ? 'backpack' : 'shop';
      clearPaneAnimations();
    },
    getBuyTab: () => buyTab,
    isDraggingCard: () => Boolean(activeCardDrag),
    cancelActiveCardDrag: () => activeCardDrag?.finish?.(),
    bindCallbacks({ onReturnShop, onCloseBackpack }) {
      returnShopCb = onReturnShop;
      closeBackpackCb = onCloseBackpack;
    }
  };
}
