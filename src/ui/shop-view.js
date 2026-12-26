/**
 * §3.7 Dual-page buy drawer (Shop + Stage Info <-> Backpack + Alchemy Bench),
 * booster pack 3-choose-1 overlay, read-only gameplay backpack, and 1:1 pointer drag controller.
 */
import { SVG_TARGET, SVG_BLOOD_DROP, SVG_COIN, SVG_SAGE_GEM, UI_SVGS } from './icons.js';
import { getShopRerollCost, getHazardRerollCost } from '../run/shop.js';

const KIND_ORDER = { card: 0, part: 1, potion: 2 };
const RARITY_ORDER = { LR: 0, UR: 1, SR: 2, R: 3, N: 4 };

export function buildCardFaceHtml(card) {
  if (!card) return '';
  const durTag = card.duration
    ? `<span class="dur-tag${card.duration === 'temporary' ? ' temp' : ''}">${card.duration === 'temporary' ? '臨時' : '永久'}</span>`
    : '';
  const catDot = card.kind === 'card'
    ? `<span class="sc-cat-dot ${card.catGroup === 'array' ? 'array' : ''}"></span>`
    : '';
  const scaleTag = (card.id === 'element_array' && (card.state?.multBonus || 0) > 0)
    ? `<span class="sc-scale-badge">+${Number(card.state.multBonus).toFixed(2)}</span>`
    : '';
  return `
    ${catDot}
    ${durTag}
    ${scaleTag}
    <span class="shop-ico">${card.icon || '🃏'}</span>
    <span class="shop-name">${card.name}</span>
  `;
}

function pointInEl(x, y, el) {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}

export function createShopView({
  run,
  onEnterStage,
  onPreviewBoard,
  onInspectStage,
  onOpenCardInspect,
  onBuyOfferToBackpack,
  onBuyOfferToSlot,
  onBuyOfferAndUse,
  onBuyAndOpenPack,
  onClaimPackCard,
  onSkipPack,
  onRerollShop,
  onRerollHazard,
  onEquipFromBackpack,
  onUnequipSlot,
  onSwapSlots,
  onUseBackpackCard,
  onSellFromBackpack,
  onSellFromSlot
}) {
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
  const packOpenSub = document.getElementById('packOpenSub');
  const btnSkipPack = document.getElementById('btnSkipPack');
  const buyBpGrid = document.getElementById('buyBpGrid');
  const playBpGrid = document.getElementById('playBpGrid');
  const buyBottomBar = document.getElementById('buyBottomBar');
  const btnPreviewBoard = document.getElementById('btnPreviewBoard');
  const previewBtnIco = document.getElementById('previewBtnIco');
  const previewBtnLbl = document.getElementById('previewBtnLbl');
  const btnNextStage = document.getElementById('btnNextStage');
  const btnToggleBuyTab = document.getElementById('btnToggleBuyTab');
  const buyTabBtnIco = document.getElementById('buyTabBtnIco');
  const buyTabBtnLbl = document.getElementById('buyTabBtnLbl');
  const buyTabBpCount = document.getElementById('buyTabBpCount');
  const dropZoneUse = document.getElementById('dropZoneUse');
  const dropZoneSell = document.getElementById('dropZoneSell');
  const dragGhost = document.getElementById('dragGhost');
  const previewReturnZone = document.getElementById('previewReturnZone');
  const btnCloseBackpack = document.getElementById('btnCloseBackpack');

  // Inject static inline SVG icons once
  const nextStageBtnIco = document.getElementById('nextStageBtnIco');
  const closeBpBtnIco = document.getElementById('closeBpBtnIco');
  const alchemyIcoHdr = document.getElementById('alchemyIcoHdr');
  const alchemyIcoRes = document.getElementById('alchemyIcoRes');
  if (nextStageBtnIco) nextStageBtnIco.innerHTML = UI_SVGS.play;
  if (closeBpBtnIco) closeBpBtnIco.innerHTML = UI_SVGS.down;
  if (alchemyIcoHdr) alchemyIcoHdr.innerHTML = UI_SVGS.flask;
  if (alchemyIcoRes) alchemyIcoRes.innerHTML = UI_SVGS.flask;

  let buyTab = 'shop'; // 'shop' | 'backpack'
  let closeBackpackCb = null;
  let returnShopCb = null;
  let activeCardDrag = null;

  function sortedBackpack() {
    return run.backpack.slice().sort((a, b) => {
      const kd = (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9);
      if (kd !== 0) return kd;
      const rd = (RARITY_ORDER[a.rarity] ?? 9) - (RARITY_ORDER[b.rarity] ?? 9);
      if (rd !== 0) return rd;
      return (a.name || '').localeCompare(b.name || '', 'zh-Hant');
    });
  }

  function resetPreviewBtnVisual() {
    if (!btnPreviewBoard) return;
    btnPreviewBoard.classList.remove('use-drop-hot', 'use-drop-hover', 'buy-drop-denied');
    if (previewBtnIco) previewBtnIco.innerHTML = UI_SVGS.arch;
    if (previewBtnLbl) previewBtnLbl.textContent = '檯面';
  }

  function syncBuyTabButton() {
    const isBp = buyTab === 'backpack';
    if (buyTabBtnIco) buyTabBtnIco.innerHTML = isBp ? UI_SVGS.shop : UI_SVGS.backpack;
    if (buyTabBtnLbl) buyTabBtnLbl.textContent = isBp ? '商店' : '背包';
    if (buyTabBpCount) {
      buyTabBpCount.textContent = String(run.backpack.length);
      buyTabBpCount.style.display = isBp ? 'none' : 'inline-block';
    }
  }

  function clearDragVisuals() {
    dragGhost?.classList.remove('show');
    if (dragGhost) dragGhost.innerHTML = '';
    buyBottomBar?.classList.remove('drag-actions-mode');
    btnToggleBuyTab?.classList.remove('buy-drop-hot', 'buy-drop-hover', 'buy-drop-denied');
    syncBuyTabButton();
    resetPreviewBtnVisual();
    dropZoneUse?.classList.remove('drop-hover', 'hidden');
    dropZoneSell?.classList.remove('drop-hover');
    buyUpper?.classList.remove('drop-hot', 'drop-hover');
    document.querySelectorAll('#rowCards .slot-card').forEach((s) => s.classList.remove('drop-hot', 'drop-hover'));
  }

  function attachCardGesture(el, meta) {
    if (!el) return;
    let down = false;
    let dragging = false;
    let sx = 0;
    let sy = 0;
    let pid = null;

    const beginDrag = (x, y) => {
      dragging = true;
      if (dragGhost) {
        if (meta.isPack) {
          const icoCls = meta.pack.kind === 'part' ? 'part' : meta.pack.kind === 'potion' ? 'potion' : '';
          dragGhost.className = 'drag-ghost show pack-ghost';
          dragGhost.innerHTML = `<span class="pack-svg-ico ${icoCls}">${UI_SVGS[meta.pack.key]}</span><span class="shop-name">${meta.pack.name}</span>`;
        } else {
          dragGhost.className = `drag-ghost show r-${meta.card.rarity}`;
          dragGhost.innerHTML = buildCardFaceHtml(meta.card);
        }
        dragGhost.style.left = `${x}px`;
        dragGhost.style.top = `${y}px`;
      }

      if (meta.source === 'shop_offer' || meta.source === 'shop_pack') {
        const price = meta.isPack ? meta.pack.price : meta.card.price;
        const ok = run.gold >= price;
        btnToggleBuyTab?.classList.add(ok ? 'buy-drop-hot' : 'buy-drop-denied');
        if (buyTabBtnIco) buyTabBtnIco.innerHTML = ok ? UI_SVGS.backpack : UI_SVGS.cross;
        if (buyTabBtnLbl) buyTabBtnLbl.textContent = ok ? `購買 -${price}` : '金幣不足';
        if (buyTabBpCount) buyTabBpCount.style.display = 'none';

        if (meta.source === 'shop_offer' && meta.card.kind === 'card' && ok) {
          document.querySelectorAll('#rowCards .slot-card.is-empty').forEach((s) => s.classList.add('drop-hot'));
        }
        if (meta.source === 'shop_offer' && (meta.card.kind === 'part' || meta.card.kind === 'potion')) {
          btnPreviewBoard?.classList.add(ok ? 'use-drop-hot' : 'buy-drop-denied');
          if (previewBtnIco) previewBtnIco.innerHTML = ok ? UI_SVGS.bolt : UI_SVGS.cross;
          if (previewBtnLbl) previewBtnLbl.textContent = ok ? `買並用 -${price}` : '金幣不足';
        }
      } else if (meta.source === 'pack_choice') {
        const pKind = run.openPack?.packKind || meta.card.kind;
        if (pKind === 'part' || pKind === 'potion') {
          btnPreviewBoard?.classList.add('use-drop-hot');
          if (previewBtnIco) previewBtnIco.innerHTML = UI_SVGS.bolt;
          if (previewBtnLbl) previewBtnLbl.textContent = pKind === 'part' ? '選釘使用' : '立即使用';
        } else {
          btnToggleBuyTab?.classList.add('buy-drop-hot');
          if (buyTabBtnIco) buyTabBtnIco.innerHTML = UI_SVGS.backpack;
          if (buyTabBtnLbl) buyTabBtnLbl.textContent = '收錄背包';
          if (buyTabBpCount) buyTabBpCount.style.display = 'none';
          document.querySelectorAll('#rowCards .slot-card.is-empty').forEach((s) => s.classList.add('drop-hot'));
        }
      } else if (meta.source === 'buy_backpack' || meta.source === 'equipped_slot') {
        const c = meta.card;
        if (run.macroMode === 'buy') {
          buyBottomBar?.classList.add('drag-actions-mode');
          if (dropZoneSell) {
            dropZoneSell.innerHTML = `<span class="ui-svg-ico sm">${SVG_COIN}</span><span>賣出 (+${c.sellValue})</span>`;
          }
          if (meta.source === 'buy_backpack' && (c.kind === 'part' || c.kind === 'potion')) {
            dropZoneUse?.classList.remove('hidden');
            if (dropZoneUse) {
              dropZoneUse.innerHTML = `<span class="ui-svg-ico sm">${UI_SVGS.bolt}</span><span>${c.kind === 'part' ? '使用選釘' : '立即使用'}</span>`;
            }
          } else {
            dropZoneUse?.classList.add('hidden');
          }
        }
        if (c.kind === 'card') {
          document.querySelectorAll('#rowCards .slot-card').forEach((s) => {
            if (meta.source === 'equipped_slot' && Number(s.dataset.slotIdx) === meta.slotIdx) return;
            s.classList.add('drop-hot');
          });
        }
        if (meta.source === 'equipped_slot' && run.macroMode === 'buy' && buyTab === 'backpack') {
          buyUpper?.classList.add('drop-hot');
        }
      }
    };

    const updateHover = (x, y) => {
      if (dragGhost) {
        dragGhost.style.left = `${x}px`;
        dragGhost.style.top = `${y}px`;
      }
      btnToggleBuyTab?.classList.remove('buy-drop-hover');
      btnPreviewBoard?.classList.remove('use-drop-hover');
      dropZoneUse?.classList.remove('drop-hover');
      dropZoneSell?.classList.remove('drop-hover');
      buyUpper?.classList.remove('drop-hover');
      document.querySelectorAll('#rowCards .slot-card').forEach((s) => s.classList.remove('drop-hover'));

      if (meta.source === 'shop_offer' || meta.source === 'shop_pack' || meta.source === 'pack_choice') {
        if (btnToggleBuyTab?.classList.contains('buy-drop-hot') && pointInEl(x, y, btnToggleBuyTab)) {
          btnToggleBuyTab.classList.add('buy-drop-hover');
        }
        if (btnPreviewBoard?.classList.contains('use-drop-hot') && pointInEl(x, y, btnPreviewBoard)) {
          btnPreviewBoard.classList.add('use-drop-hover');
        }
        document.querySelectorAll('#rowCards .slot-card.drop-hot').forEach((s) => {
          if (pointInEl(x, y, s)) s.classList.add('drop-hover');
        });
      } else if (meta.source === 'buy_backpack' || meta.source === 'equipped_slot') {
        if (run.macroMode === 'buy' && dropZoneUse && !dropZoneUse.classList.contains('hidden') && pointInEl(x, y, dropZoneUse)) {
          dropZoneUse.classList.add('drop-hover');
        } else if (run.macroMode === 'buy' && dropZoneSell && pointInEl(x, y, dropZoneSell)) {
          dropZoneSell.classList.add('drop-hover');
        } else if (buyUpper?.classList.contains('drop-hot') && pointInEl(x, y, buyUpper)) {
          buyUpper.classList.add('drop-hover');
        } else {
          document.querySelectorAll('#rowCards .slot-card.drop-hot').forEach((s) => {
            if (pointInEl(x, y, s)) s.classList.add('drop-hover');
          });
        }
      }
    };

    const finishDrag = (x, y, cancelled = false) => {
      if (!down) return;
      down = false;
      activeCardDrag = null;
      if (!dragging) {
        if (!cancelled) {
          onOpenCardInspect?.(meta);
        }
        return;
      }

      dragging = false;
      const hoveredSlot = document.querySelector('#rowCards .slot-card.drop-hover');
      const overBuyBtn = btnToggleBuyTab?.classList.contains('buy-drop-hover');
      const overPreviewUse = btnPreviewBoard?.classList.contains('use-drop-hover');
      const overUse = dropZoneUse?.classList.contains('drop-hover');
      const overSell = dropZoneSell?.classList.contains('drop-hover');
      const overUnequip = buyUpper?.classList.contains('drop-hover');
      clearDragVisuals();
      if (cancelled) return;

      if (meta.source === 'shop_offer') {
        if (overBuyBtn) onBuyOfferToBackpack?.(meta.offerIdx);
        else if (overPreviewUse) onBuyOfferAndUse?.(meta.offerIdx);
        else if (hoveredSlot) onBuyOfferToSlot?.(meta.offerIdx, Number(hoveredSlot.dataset.slotIdx));
      } else if (meta.source === 'shop_pack') {
        if (overBuyBtn) onBuyAndOpenPack?.(meta.packIdx);
      } else if (meta.source === 'pack_choice') {
        if (overPreviewUse || overBuyBtn) onClaimPackCard?.(meta.choiceIdx, -1);
        else if (hoveredSlot) onClaimPackCard?.(meta.choiceIdx, Number(hoveredSlot.dataset.slotIdx));
      } else if (meta.source === 'buy_backpack') {
        if (overUse) onUseBackpackCard?.(meta.card.uid);
        else if (overSell) onSellFromBackpack?.(meta.card.uid);
        else if (hoveredSlot) onEquipFromBackpack?.(meta.card.uid, Number(hoveredSlot.dataset.slotIdx));
      } else if (meta.source === 'equipped_slot') {
        if (overSell) onSellFromSlot?.(meta.slotIdx);
        else if (overUnequip) onUnequipSlot?.(meta.slotIdx);
        else if (hoveredSlot) onSwapSlots?.(meta.slotIdx, Number(hoveredSlot.dataset.slotIdx));
      }
    };

    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.stopPropagation();
      down = true;
      dragging = false;
      sx = e.clientX;
      sy = e.clientY;
      pid = e.pointerId;
      activeCardDrag = { finish: () => finishDrag(sx, sy, true) };
      try { el.setPointerCapture(pid); } catch {}
    });

    el.addEventListener('pointermove', (e) => {
      if (!down) return;
      if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
        finishDrag(e.clientX, e.clientY, true);
        return;
      }
      const dist = Math.hypot(e.clientX - sx, e.clientY - sy);
      if (!dragging && meta.canDrag && dist > 8) {
        beginDrag(e.clientX, e.clientY);
      }
      if (dragging) updateHover(e.clientX, e.clientY);
    });

    el.addEventListener('pointerup', (e) => finishDrag(e.clientX, e.clientY, false));
    el.addEventListener('pointercancel', (e) => finishDrag(e.clientX, e.clientY, true));
    el.addEventListener('lostpointercapture', (e) => finishDrag(e.clientX, e.clientY, true));
  }

  function renderGameplayBackpack() {
    if (!playBpGrid) return;
    playBpGrid.innerHTML = '';
    const items = sortedBackpack();
    if (!items.length) {
      playBpGrid.innerHTML = `<div class="bp-empty-note">背包內無庫存卡牌</div>`;
      return;
    }
    for (const c of items) {
      const el = document.createElement('div');
      el.className = `shop-card r-${c.rarity}`;
      el.style.cursor = 'pointer';
      el.innerHTML = buildCardFaceHtml(c);
      attachCardGesture(el, { source: 'play_backpack', card: c, canDrag: false });
      playBpGrid.appendChild(el);
    }
  }

  function render(stageDef) {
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
          cardEl.innerHTML = `<span class="sold-lbl">已售出</span>`;
        } else {
          cardEl.className = `shop-card r-${offer.card.rarity}`;
          cardEl.innerHTML = buildCardFaceHtml(offer.card);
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
      const rfWrap = document.createElement('div');
      rfWrap.className = 'shop-offer-wrap';
      const rfBtn = document.createElement('button');
      rfBtn.type = 'button';
      rfBtn.id = 'btnRerollShop';
      rfBtn.className = `refresh-vert-btn${run.redStoneCurrency < rCost ? ' unaffordable' : ''}`;
      rfBtn.title = '花費賢者之石刷新商店';
      rfBtn.innerHTML = `
        <span class="rf-ico">${UI_SVGS.refresh}</span>
        <span class="rf-cost"><span class="ico-sage-gem">${SVG_SAGE_GEM}</span><span>${rCost}</span></span>
      `;
      rfBtn.addEventListener('click', () => onRerollShop?.());
      rfWrap.appendChild(rfBtn);
      shopRow2Grid.appendChild(rfWrap);
    }

    // 3. Upper A: Pack Open 3-Choose-1 Overlay
    if (buyPackOverlay) {
      if (run.openPack && isShop) {
        buyPackOverlay.classList.add('show');
        const pKind = run.openPack.packKind;
        if (packOpenTitle) packOpenTitle.textContent = `${run.openPack.packName}・三選一`;
        if (packOpenSub) {
          packOpenSub.textContent = (pKind === 'part' || pKind === 'potion')
            ? '拖向左下檯面或點選即立即使用（不可取消）'
            : '拖向右下背包、上方空槽或點選收錄';
        }
        if (packOpenCards) {
          packOpenCards.innerHTML = '';
          run.openPack.cards.forEach((c, idx) => {
            const el = document.createElement('div');
            el.className = `shop-card r-${c.rarity}`;
            el.innerHTML = buildCardFaceHtml(c);
            attachCardGesture(el, { source: 'pack_choice', choiceIdx: idx, card: c, canDrag: true });
            packOpenCards.appendChild(el);
          });
        }
      } else {
        buyPackOverlay.classList.remove('show');
      }
    }

    // 4. Lower A: Upcoming Stage Info & Vertical Hazard Refresh Button
    if (buyStagePane && stageDef) {
      const isBoss = stageDef.type === 'boss';
      const isMid = stageDef.type === 'mid';
      const pillCls = isBoss ? 'is-boss' : isMid ? 'is-mid' : '';
      const pillLbl = isBoss ? '最終尾關 Boss' : isMid ? '中關' : '一般小關';
      const titleTxt = isBoss ? `${stageDef.code} ${stageDef.bossName || '黃銅鍋爐偶'}` : `${stageDef.code} 關`;
      const hCost = getHazardRerollCost(stageDef.type, run.hazardRerollCount);
      buyStagePane.innerHTML = `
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
          ${stageDef.type !== 'small' ? `<button class="refresh-vert-btn compact-hz${run.redStoneCurrency < hCost ? ' unaffordable' : ''}" id="btnRerollHazard" type="button" title="花費賢者之石刷新關卡干擾"><span class="rf-ico">${UI_SVGS.refresh}</span><span class="rf-cost"><span class="ico-sage-gem">${SVG_SAGE_GEM}</span><span>${hCost}</span></span></button>` : ''}
        </div>
      `;
      const modCard = buyStagePane.querySelector('#buyStageModCard');
      if (modCard && stageDef.type !== 'small') {
        modCard.addEventListener('click', () => onInspectStage?.(stageDef));
      }
      buyStagePane.querySelector('#btnRerollHazard')?.addEventListener('click', (e) => {
        e.stopPropagation();
        onRerollHazard?.();
      });
    }

    // 5. Upper B: Buy-phase scrolling 4-col backpack
    if (buyBpGrid) {
      buyBpGrid.innerHTML = '';
      const items = sortedBackpack();
      if (!items.length) {
        buyBpGrid.innerHTML = `<div class="bp-empty-note">背包目前空空如也，可從商店拖曳卡片購買</div>`;
      } else {
        for (const c of items) {
          const el = document.createElement('div');
          el.className = `shop-card r-${c.rarity}`;
          el.innerHTML = buildCardFaceHtml(c);
          attachCardGesture(el, { source: 'buy_backpack', card: c, canDrag: true });
          buyBpGrid.appendChild(el);
        }
      }
    }

    renderGameplayBackpack();
  }

  btnPreviewBoard?.addEventListener('click', () => onPreviewBoard?.());
  btnNextStage?.addEventListener('click', () => onEnterStage?.());
  btnToggleBuyTab?.addEventListener('click', () => {
    buyTab = buyTab === 'shop' ? 'backpack' : 'shop';
    render(run.getCurrentStage());
  });
  btnSkipPack?.addEventListener('click', () => onSkipPack?.());
  previewReturnZone?.addEventListener('click', () => returnShopCb?.());
  btnCloseBackpack?.addEventListener('click', () => closeBackpackCb?.());

  return {
    render,
    renderGameplayBackpack,
    attachCardGesture,
    setBuyTab(tab) {
      buyTab = tab === 'backpack' ? 'backpack' : 'shop';
    },
    getBuyTab: () => buyTab,
    cancelActiveCardDrag: () => activeCardDrag?.finish?.(),
    bindCallbacks({ onReturnShop, onCloseBackpack }) {
      returnShopCb = onReturnShop;
      closeBackpackCb = onCloseBackpack;
    }
  };
}
