/**
 * Pachinchemy Prototype Entry Point (15-stage Prima Materia cabinet, no cards, all hooks active).
 */
import { createBoard } from './engine/board.js';
import { World } from './engine/world.js';
import { CLASSIC_CABINET } from './cabinets/classic.js';
import { createHookBus } from './cards/hooks.js';
import { loadCardCatalog, getValidPinsForPart, getValidSlotsForPart, isSlotTargetPart, getCardDynamicStat } from './cards/catalog.js';
import { createStageController } from './rules/stage.js';
import { getShownBallBase } from './rules/scoring.js';
import { createRun, sortBackpackCards } from './run/run.js';
import {
  getShopRerollCost,
  getHazardRerollCost,
  generateShopOffers,
  generatePackChoices,
  generateSettlementRewards
} from './run/shop.js';
import { pickMidModifier, pickBossHazard } from './rules/modifiers.js';
import { createSynth } from './audio/synth.js';
import { createBoardPainter, BOARD_VIEW } from './render/board-painter.js';
import { createEffects } from './render/effects.js';
import { TUNING } from './rules/tuning.js';
import { createHudController } from './ui/hud.js';
import { createStatusBarController } from './ui/status-bar.js';
import { createDockController, formatMachineMult } from './ui/dock.js';
import { createLaunchControl } from './ui/launch-control.js';
import { createShopView } from './ui/shop-view.js';
import { createOverlays } from './ui/overlays.js';
import { createHaptics } from './ui/haptics.js';
import { SVG_COIN, SVG_SAGE_GEM, SVG_REWIND_GEAR, WUXING_SVGS, UI_SVGS, bindLongPress, renderCardArtHtml } from './ui/icons.js';
import { startCardPatternLoop, initDesktopSmallCardHoverTilt, getCardPatternCat, paintStaticSmallCards } from './ui/card-foil.js';

const phoneScreen = document.getElementById('phoneScreen');
const phoneShell = document.getElementById('phoneShell');
const boardCanvas = document.getElementById('boardCanvas');
const boardDimMask = document.getElementById('boardDimMask');
const shopLayer = document.getElementById('shopLayer');
const btnSkip = document.getElementById('btnSkip');
const stageIconStrip = document.getElementById('stageIconStrip');
const icoSpeed3x = document.getElementById('icoSpeed3x');
const icoResumePause = document.getElementById('icoResumePause');
const toastEl = document.getElementById('toast');

const P1_LOCK_KEY = 'pachinchemy_p1_lock_v1';

const catalog = await loadCardCatalog();

let run = createRun({ cabinet: CLASSIC_CABINET });
let board = createBoard(CLASSIC_CABINET);
let world = new World(board, { seed: run.seed });
const synth = createSynth();
const haptics = createHaptics();

let stage = null;
let drawerOpen = true; // Buy phase defaults to Shop open
let pausedByDrawer = false;
let pausedByCutIn = false;
let isBoardModifyMode = false; // True while installing an alchemy part (hides #previewReturnZone, locks drawer)
let pendingPart = null; // { card, fromSource: 'buy_offer'|'pack'|'backpack', returnTab: 'shop'|'backpack' }
let fast3x = false;
let nudgeEnabled = false;
let nudgePowerMult = 3; // FB-055: default nudge power multiplier = 3x
let resumeFrozen = false;
let resumeReleasing = false;
let frozenLaunchPower = 0.5;
let skipBgWorld = null;
let skipSettling = false;
let skipElapsed = 0;
let skipModalShown = false;
let skipSettlementData = null;
let toastTimer = null;
let walletPinTimer = null;
let boardRenderUntil = performance.now() + 500;
const cabinetSliderEl = document.getElementById('cabinetSlider');
function bumpBoardRender(ms = 480) {
  boardRenderUntil = Math.max(boardRenderUntil, performance.now() + ms);
}

function saveP1LockSnapshot(launchPower) {
  try {
    const payload = {
      version: 2,
      launchPower: Math.max(0.05, Math.min(1, Number(launchPower) || 0.5)),
      run: run.exportSnapshot(board.exportPinsState())
    };
    localStorage.setItem(P1_LOCK_KEY, JSON.stringify(payload));
  } catch {}
}

function clearP1LockSnapshot() {
  try {
    localStorage.removeItem(P1_LOCK_KEY);
  } catch {}
}

function loadP1LockSnapshot() {
  try {
    const raw = localStorage.getItem(P1_LOCK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || (parsed.version !== 1 && parsed.version !== 2) || !parsed.run) return null;
    return parsed;
  } catch {
    return null;
  }
}

function showToast(msg, ms = 1800) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
}

function getPhoneScale() {
  if (window.innerWidth <= 520) return 1;
  return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--phone-scale')) || 1;
}

function detectStandaloneMode() {
  const isStandalone = window.navigator.standalone === true ||
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  document.documentElement.classList.toggle('is-standalone', Boolean(isStandalone));
}

function getPhoneDims() {
  const hudInner = document.getElementById('hudInner');
  const h = hudInner?.clientHeight || 62;
  if (window.innerWidth <= 520) {
    return { w: window.innerWidth, h };
  }
  return { w: 402, h };
}

function autoScalePhone() {
  if (window.innerWidth <= 520) {
    document.documentElement.style.setProperty('--phone-scale', '1');
    return;
  }
  // Fill desktop viewports as large as possible while keeping the exact phone aspect ratio & border
  const availH = window.innerHeight - 28;
  const availW = window.innerWidth - 28;
  const s = Math.min(2.4, availH / (815 + 22), availW / (402 + 22));
  document.documentElement.style.setProperty('--phone-scale', Math.max(0.5, s).toFixed(3));
}

const hookBus = createHookBus(
  () => run.equippedCards,
  (idx) => stage?.isSlotSealed(idx) ?? false
);

const painter = createBoardPainter(boardCanvas, board);

const hud = createHudController({
  run,
  onInspectStage: (s) => overlays.openStageInspect(s),
  onMapStep: () => synth.mapTick(),
  getPhoneDims,
  getStageSnapshot: () => stage?.state ?? null
});

const statusBar = createStatusBarController({ getPhoneDims });

const effects = createEffects({
  onBossBeamHit: (dmg, tier = 1) => {
    hud.applyVisualBossDamage(dmg, tier);
    if (dmg > 0) {
      synth.bossHit(tier);
      if (tier >= 3) haptics.heavy();
      else if (tier === 2) haptics.tap();
    }
  },
  onScoreSettle: (delta) => {
    hud.applyVisualScoreDelta(delta);
  },
  onDockPop: (ev) => {
    if (!ev) return;
    if (ev.type === 'wuxing') dock.pulseWuxing(ev.group, { bar: ev.bar !== false, boost: Boolean(ev.boost) });
    else if (ev.type === 'gaugeBar') dock.pulseGauge(ev.kind, 0, { bar: true, inner: false });
    else if (ev.type === 'gauge') dock.pulseGauge(ev.kind, 0, { bar: ev.bar === true, inner: ev.inner !== false });
    else if (ev.type === 'card') dock.pulseCardSlot(ev.index);
  },
  onCascadeHop: (info) => {
    if (!info) return;
    synth.cascadeHop(info.wave, info.highFever, info.isSignFlip);
  },
  reserveBossBeamTarget: (dmg) => hud.reserveBossBeamTarget(dmg)
});

const overlays = createOverlays({
  run,
  synth,
  haptics,
  hookBus,
  onCutInPauseChange: (paused) => {
    pausedByCutIn = Boolean(paused);
  },
  onProceedNextShop: (selectedRewardCard = null) => {
    const settle = stage?.state.settlement;
    const pendingGold = (settle && settle.actualCleared && !settle.rewardClaimed) ? (settle.clearGold || 0) : 0;
    if (settle) settle.rewardClaimed = true;
    run.settlementRewards = null;

    if (selectedRewardCard) {
      run.addCardToBackpack(selectedRewardCard);
    }

    const hasMore = run.advanceToNextShop();
    if (!hasMore) {
      if (pendingGold > 0) {
        run.gold += pendingGold;
        dock.syncWallet(true);
      }
      synth.cardOpen();
      haptics.tap();
      overlays.showRunSummary(run.getSummary());
      return;
    }
    synth.drawerSlideBurst(1);
    haptics.tap();
    enterBuyPhase();
    // FB-047 / FB-093: Award clearGold once shop & fixed wallet are visible, then refresh shop price pills immediately
    if (pendingGold > 0) {
      void document.getElementById('fixedWalletGoldItem')?.offsetWidth;
      run.gold += pendingGold;
      dock.syncWallet(true);
      shopView.render(run.getCurrentStage());
    }
    if (selectedRewardCard) {
      showToast(`已收錄《${selectedRewardCard.name}》至背包`);
    }
  },
  onTriggerRewindOnFail: () => triggerRewindToShop('未達標・自動消耗逆時發條回溯'),
  onRestartRun: (seed) => restartRun(seed),
  debugActions: {
    getCatalogCards: () => catalog.all,
    addCardToBackpackCheat(cardId) {
      const inst = catalog.createInstance(cardId, run.nextCardUid());
      if (!inst) return;
      run.addCardToBackpack(inst);
      showToast(`已將《${inst.name}》加入背包`);
      if (run.macroMode === 'buy') shopView.render(run.getCurrentStage());
      else shopView.renderGameplayBackpack();
      syncUI();
    },
    addAllCatalogCardsToBackpackCheat() {
      let added = 0;
      for (const def of catalog.all) {
        const inst = catalog.createInstance(def.id, run.nextCardUid());
        if (!inst) continue;
        run.addCardToBackpack(inst);
        added += 1;
      }
      showToast(`已追加全實裝卡（${added} 張）至背包`);
      if (run.macroMode === 'buy') shopView.render(run.getCurrentStage());
      else shopView.renderGameplayBackpack();
      syncUI();
    },
    addFoilTestCardsToBackpackCheat() {
      let added = 0;
      for (const def of (catalog.testShowcaseCards || [])) {
        const inst = catalog.createInstance(def.id, run.nextCardUid());
        if (!inst) continue;
        run.addCardToBackpack(inst);
        added += 1;
      }
      showToast(`已加入 ${added} 張閃卡測試卡（4 品類 × 5 階）`);
      if (run.macroMode === 'buy') shopView.render(run.getCurrentStage());
      else shopView.renderGameplayBackpack();
      syncUI();
    },
    jumpToStage(idx) {
      clearP1LockSnapshot();
      resumeFrozen = false;
      resumeReleasing = false;
      launchControl.setFrozenPower(null);
      run.jumpToStage(idx);
      enterBuyPhase();
      showToast(`已跳至 ${run.getCurrentStage().code}（商店）`);
    },
    dropSameSlotTest() {
      if (run.macroMode !== 'play') enterPlayStage();
      overlays.clearBanners();
      stage.debugDropSameSlotBalls(5);
      syncUI();
      showToast('已投放 5 顆同槽測試爐心彈');
    },
    jumpToPhase(phase) {
      clearP1LockSnapshot();
      resumeFrozen = false;
      resumeReleasing = false;
      launchControl.setFrozenPower(null);
      if (run.macroMode !== 'play') enterPlayStage();
      overlays.clearBanners();
      stage.debugJumpPhase(phase);
      if (phase === 'settle' && stage.state.settlement) {
        if (stage.state.settlement.actualCleared && !run.settlementRewards && run.currentStageIndex < 14) {
          run.settlementRewards = generateSettlementRewards(catalog, run.getShopRng('reward'), {
            stageDef: run.getCurrentStage(),
            cabinetId: run.cabinet?.id || 'prima_materia',
            makeUid: () => run.nextCardUid()
          });
        } else if (!stage.state.settlement.actualCleared) {
          run.settlementRewards = null;
        }
        overlays.showSettlement(stage.state.settlement, run.currentStageIndex === 14, run.settlementRewards || []);
      }
      effects.clear();
      if (stage.state.boss) hud.syncBossVisualHp(stage.state.boss.hp, stage.state.boss.maxHp);
      else hud.syncNormalVisualScore(stage.state.score);
      syncUI();
    },
    toggleHighFever() {
      if (!stage) return;
      const hf = stage.debugToggleHighFever();
      if (hf) synth.highFeverAwaken();
      showToast(hf ? '已開啟高級鍊成狂熱' : '已關閉高級鍊成狂熱');
      syncUI();
    },
    isNudgeEnabled() {
      return nudgeEnabled;
    },
    toggleNudgeMode() {
      nudgeEnabled = !nudgeEnabled;
      if (nudgeEnabled) {
        fast3x = false;
        syncStageIconStrip();
      }
      showToast(nudgeEnabled ? '已開啟拍打搖台（已停用長按加速）' : '已關閉拍打搖台（恢復長按 3x 加速）');
      return nudgeEnabled;
    },
    getNudgePowerMult() {
      return nudgePowerMult;
    },
    setNudgePowerMult(m) {
      const next = Math.max(1, Math.min(5, Math.round(Number(m) || 1)));
      nudgePowerMult = next;
      showToast(`拍打力度：${nudgePowerMult}x`);
      return nudgePowerMult;
    },
    useRewindSpring() {
      if (run.rewindSpring <= 0) {
        showToast('沒有可用的逆時發條');
        return;
      }
      triggerRewindToShop('消耗逆時發條・返回商店整備');
    },
    addGold(n) {
      run.gold += n;
      stage?.syncDynamicGoldMult?.();
      syncUI();
    },
    addStageStone(n) {
      if (!stage) return;
      stage.economy.state.stageRedStone += n;
      syncUI();
    },
    addCurrStone(n) {
      run.redStoneCurrency += n;
      syncUI();
    },
    addRewindSpring(n) {
      run.rewindSpring = (run.rewindSpring ?? 0) + n;
      syncUI();
    },
    addScore(n) {
      if (!stage) return;
      stage.state.score += n;
      if (stage.state.boss) {
        stage.state.boss.hp = Math.max(stage.state.boss.hpLocked ? 1 : 0, stage.state.boss.hp - n);
        hud.applyVisualBossDamage(n, 2);
      } else {
        hud.applyVisualScoreDelta(n);
      }
      syncUI();
    },
    retryStageToShop() {
      clearP1LockSnapshot();
      resumeFrozen = false;
      resumeReleasing = false;
      launchControl.setFrozenPower(null);
      enterBuyPhase();
      showToast(`已返回 ${run.getCurrentStage().code} 商店`);
    },
    addWuxingBonus(group, delta) {
      run.slotPotionBonus[group] = (run.slotPotionBonus[group] || 0) + delta;
      syncUI();
      dock.pulseWuxing(group, { box: false, boost: true, delta });
    },
    addBaseScore(kind, delta) {
      run.baseScoreBonus[kind] = (run.baseScoreBonus[kind] || 0) + delta;
      if (stage) {
        stage.params.base[kind] = (stage.params.base[kind] || 0) + delta;
        if (kind === 'red_stone') {
          stage.params.base.forbidden_stone = TUNING.BASE_SCORES.forbidden_stone + (run.baseScoreBonus.red_stone || 0);
        }
      }
      syncUI();
      const isForb = kind === 'red_stone' && (
        (run.macroMode === 'buy' ? run.getForbiddenStoneCount(null, -1) : (stage?.state.forbiddenStoneCount ?? 0)) > 0
      );
      dock.pulseGauge(isForb ? 'forbidden_stone' : kind, delta);
    },
    addMachineMult(delta) {
      run.machineMultBonus = Number(((run.machineMultBonus || 0) + delta).toFixed(2));
      if (stage) {
        stage.params.machineMult = Number((stage.params.machineMult + delta).toFixed(2));
      }
      syncUI();
      dock.pulseGauge('mult', delta);
    },
    applyModifier(key) {
      clearP1LockSnapshot();
      run.setStageModifier(run.currentStageIndex, key);
      enterPlayStage();
      showToast(`已套用干擾並重設 ${run.getCurrentStage().code}`);
    }
  }
});

function regenerateShopShelf(tag = 'init') {
  const stageDef = run.getCurrentStage();
  const { offers, packs } = generateShopOffers(catalog, run.getShopRng(tag), {
    ante: stageDef.ante,
    cabinetId: run.cabinet?.id || 'prima_materia',
    makeUid: () => run.nextCardUid()
  });
  run.shopOffers = offers;
  run.shopPacks = packs;
  run.shopGeneratedKey = `${run.currentStageIndex}-${run.shopGenerationId}`;
}

function hasValidPartTarget(partId) {
  return isSlotTargetPart(partId)
    ? getValidSlotsForPart(partId, board).length > 0
    : getValidPinsForPart(partId, board.pins).length > 0;
}

function getPartTargetPinIds() {
  if (!pendingPart || isSlotTargetPart(pendingPart.card.id)) return null;
  const valid = getValidPinsForPart(pendingPart.card.id, board.pins);
  return new Set(valid.map((p) => p.id));
}

function getPartTargetSlots() {
  if (!pendingPart || !isSlotTargetPart(pendingPart.card.id)) return null;
  return getValidSlotsForPart(pendingPart.card.id, board);
}

function applyPartToSlot(partCard, slot) {
  if (partCard.id === 'split_divider') {
    run.permanentSlotSplits[slot.index] = true;
    board.setSlotSplit(slot.index, true);
    synth.elementLit('metal');
    haptics.tap();
    showToast(`已永久分流化合槽 #${slot.index + 1}`);
    finishPendingPart();
    return;
  }
  if (partCard.id === 'steam_jet') {
    if (!Array.isArray(run.stageSteamJets)) run.stageSteamJets = Array(10).fill(false);
    const installedCount = run.stageSteamJets.filter(Boolean).length;
    if (installedCount >= TUNING.STEAM_JET_MAX_INSTALLS) {
      showToast(`本關蒸氣噴射已達上限（最多 ${TUNING.STEAM_JET_MAX_INSTALLS} 個半槽）`);
      finishPendingPart();
      return;
    }
    run.stageSteamJets[slot.index] = true;
    board.setSteamJets(run.stageSteamJets);
    synth.elementLit('air');
    haptics.tap();
    showToast(`已安裝蒸氣噴射（${installedCount + 1}/${TUNING.STEAM_JET_MAX_INSTALLS}，本關有效）`);
    finishPendingPart();
  }
}

function startPendingPart(cardInst, returnTab = 'shop') {
  if (isSlotTargetPart(cardInst.id)) {
    if (cardInst.id === 'steam_jet') {
      const installed = Array.isArray(run.stageSteamJets) ? run.stageSteamJets.filter(Boolean).length : 0;
      if (installed >= TUNING.STEAM_JET_MAX_INSTALLS) {
        showToast(`本關蒸氣噴射已達上限（最多 ${TUNING.STEAM_JET_MAX_INSTALLS} 個半槽）`);
        return false;
      }
    }
    const slots = getValidSlotsForPart(cardInst.id, board, TUNING.STEAM_JET_MAX_INSTALLS);
    if (!slots.length) {
      showToast(cardInst.id === 'split_divider' ? '所有化合槽皆已分流！' : '沒有可安裝蒸氣噴射的半槽！');
      return false;
    }
    pendingPart = { card: cardInst, returnTab };
    isBoardModifyMode = true;
    drawerOpen = false;
    bumpBoardRender(560);
    const banner = document.getElementById('partTargetBanner');
    const textEl = document.getElementById('partTargetText');
    if (textEl) textEl.textContent = `使用《${cardInst.name}》｜請點選發亮化合槽安裝`;
    banner?.classList.remove('hidden');
    syncUI();
    return true;
  }
  const valid = getValidPinsForPart(cardInst.id, board.pins);
  if (!valid.length) {
    showToast('檯面上目前無合法目標釘！');
    return false;
  }
  pendingPart = { card: cardInst, returnTab };
  isBoardModifyMode = true;
  drawerOpen = false;
  bumpBoardRender(560);
  const banner = document.getElementById('partTargetBanner');
  const textEl = document.getElementById('partTargetText');
  if (textEl) textEl.textContent = `使用《${cardInst.name}》｜請點選發亮釘子安裝`;
  banner?.classList.remove('hidden');
  syncUI();
  return true;
}

function finishPendingPart() {
  const tab = pendingPart?.returnTab || 'shop';
  pendingPart = null;
  isBoardModifyMode = false;
  document.getElementById('partTargetBanner')?.classList.add('hidden');
  painter.rebuildStaticLayer();
  shopView.setBuyTab(tab);
  drawerOpen = true;
  bumpBoardRender(560);
  shopView.render(run.getCurrentStage());
  syncUI();
}

function applyPartToPin(partCard, pin) {
  const id = partCard.id;
  if (id === 'pin_puller') {
    const doRemove = () => {
      board.removePin(pin.id);
      synth.padHit();
      haptics.tap();
      showToast(`已移除釘子`);
      finishPendingPart();
    };
    if (pin.element || pin.gear) {
      overlays.openConfirmModal({
        title: '移除特殊釘確認',
        desc: '這顆釘子帶有元素或強化齒輪，移除後將一併失去所有改造效果，確定永久移除？',
        confirmLabel: '確定移除',
        cancelLabel: '重新選釘',
        onConfirm: doRemove
      });
      return;
    }
    doRemove();
    return;
  }

  if (id === 'reinforced_gear') {
    const nextLv = Math.min(3, (pin.gear?.level ?? 0) + 1);
    board.updatePin(pin.id, {
      gear: {
        level: nextLv,
        omega: TUNING.GEAR_OMEGA,
        radiusDelta: TUNING.GEAR_RADIUS_DELTA
      }
    });
    synth.elementLit('earth');
    haptics.tap();
    showToast(`已安裝強化齒輪 Lv.${nextLv}`);
    finishPendingPart();
    return;
  }

  const elMap = {
    part_fire_stone: { el: 'fire', label: '火元素' },
    part_water_stone: { el: 'water', label: '水元素' },
    part_air_stone: { el: 'air', label: '風元素' },
    part_earth_stone: { el: 'earth', label: '土元素' }
  };
  const info = elMap[id];
  if (info) {
    const nextLv = pin.element === info.el ? Math.min(3, (pin.level || 1) + 1) : 1;
    board.updatePin(pin.id, { element: info.el, level: nextLv });
    synth.elementLit(info.el);
    haptics.tap();
    showToast(`${info.label}釘 Lv.${nextLv}`);
    finishPendingPart();
  }
}

function useConsumableCard(cardInst, { fromTab = 'shop', consumeFromBackpack = false } = {}) {
  if (!cardInst) return false;
  if (cardInst.isTestCard) {
    synth.cardDenied();
    haptics.denied();
    showToast('測試專用展示卡，無實際消耗效果');
    return false;
  }
  if (cardInst.kind === 'potion') {
    if (consumeFromBackpack) run.removeCardFromBackpack(cardInst.uid);
    const g = run.applyPotion(cardInst);
    if (g >= 0) {
      synth.goldScore(2);
      haptics.tap();
      showToast(`使用《${cardInst.name}》！`);
      shopView.render(run.getCurrentStage());
      syncUI();
      dock.pulseWuxing(g, { box: false, boost: true, delta: 1 });
    }
    return true;
  }
  if (cardInst.kind === 'part') {
    if (isSlotTargetPart(cardInst.id)) {
      const slots = getValidSlotsForPart(cardInst.id, board);
      if (!slots.length) {
        showToast(cardInst.id === 'split_divider' ? '所有化合槽皆已分流！' : '所有半槽皆已安裝蒸氣噴射！');
        return false;
      }
      if (consumeFromBackpack) run.removeCardFromBackpack(cardInst.uid);
      return startPendingPart(cardInst, fromTab);
    }
    const valid = getValidPinsForPart(cardInst.id, board.pins);
    if (!valid.length) {
      showToast('檯面上目前無合法目標釘！');
      return false;
    }
    if (consumeFromBackpack) run.removeCardFromBackpack(cardInst.uid);
    return startPendingPart(cardInst, fromTab);
  }
  return false;
}

function buildPackInspectSlide(pk) {
  return {
    badge: '卡包・三選一',
    title: pk.name,
    sub: `售價 ${pk.price} 金幣`,
    desc: pk.kind === 'card'
      ? '隨機抽出 3 張卡槽煉金卡，擇 1 張收錄進背包或裝備（未選前可跳過）。'
      : '隨機抽出 3 張消耗卡，選定即強制立即消耗使用（未選前可跳過）。',
    artHtml: `<span class="inspect-svg">${UI_SVGS[pk.key] || UI_SVGS.pack_card}</span>`,
    theme: 'info'
  };
}

function buildCardInspectSlide(c, source) {
  const durLabel = c.duration ? (c.duration === 'temporary' ? '臨時' : '永久') : null;
  const buildCardSub = () => {
    const stat = getCardDynamicStat(c, { run, stage });
    if (source === 'shop_offer') {
      return [stat?.subText, `售價 ${c.price} 金幣`, durLabel].filter(Boolean).join('|');
    }
    if (source === 'buy_backpack' || source === 'equipped_slot' || source === 'alchemy_input' || source === 'alchemy_output') {
      return [stat?.subText, `售價 ${c.sellValue} 金幣`, durLabel].filter(Boolean).join('|');
    }
    if (stat) {
      return [stat.subText, durLabel].filter(Boolean).join('|');
    }
    const fallback = c.isBullet ? '投料彈替換卡' : c.isFuse ? '防爆保險絲' : '煉金卡';
    return [fallback, durLabel].filter(Boolean).join('|');
  };
  const hasLiveStat = Boolean(getCardDynamicStat(c, { run, stage }));
  return {
    badge: `${c.rarity}・${c.catLabel}`,
    title: c.name,
    sub: buildCardSub(),
    liveSubBuilder: hasLiveStat ? buildCardSub : null,
    desc: c.description,
    artHtml: renderCardArtHtml(c, 'large'),
    rarity: c.rarity,
    patCat: getCardPatternCat(c),
    theme: 'info'
  };
}

function handleOpenCardInspect(meta) {
  if (!meta) return;
  // FB-117: Grouped peek-edge horizontal carousels (skipping empty / sold slots)
  if (meta.isPack || meta.source === 'shop_pack') {
    const unsold = (run.shopPacks || []).map((pk, idx) => ({ pk, idx })).filter((x) => !x.pk.sold);
    if (unsold.length > 0) {
      const startIdx = Math.max(0, unsold.findIndex((x) => x.idx === meta.packIdx || x.pk.key === meta.pack?.key));
      overlays.openInspectCarousel(unsold.map((x) => buildPackInspectSlide(x.pk)), startIdx);
    } else if (meta.pack) {
      overlays.openInfoInspect(buildPackInspectSlide(meta.pack));
    }
    return;
  }

  const c = meta.card;
  if (!c) return;

  if (meta.source === 'equipped_slot') {
    const filled = (run.equippedCards || []).map((card, idx) => ({ card, idx })).filter((x) => Boolean(x.card));
    if (filled.length > 0) {
      const startIdx = Math.max(0, filled.findIndex((x) => x.idx === meta.slotIdx));
      overlays.openInspectCarousel(filled.map((x) => buildCardInspectSlide(x.card, 'equipped_slot')), startIdx);
      return;
    }
  } else if (meta.source === 'shop_offer') {
    const unsold = (run.shopOffers || []).map((o, idx) => ({ o, idx })).filter((x) => !x.o.sold && x.o.card);
    if (unsold.length > 0) {
      const startIdx = Math.max(0, unsold.findIndex((x) => x.idx === meta.offerIdx));
      overlays.openInspectCarousel(unsold.map((x) => buildCardInspectSlide(x.o.card, 'shop_offer')), startIdx);
      return;
    }
  } else if (meta.source === 'buy_backpack' || meta.source === 'play_backpack') {
    const sorted = sortBackpackCards(run.backpack || [], run.backpackSortMode || 'kind');
    if (sorted.length > 0) {
      const startIdx = Math.max(0, sorted.findIndex((x) => x.uid === c.uid));
      overlays.openInspectCarousel(sorted.map((x) => buildCardInspectSlide(x, meta.source)), startIdx);
      return;
    }
  } else if (meta.source === 'alchemy_input') {
    const filled = (run.alchemyInputs || []).map((card, idx) => ({ card, idx })).filter((x) => Boolean(x.card));
    if (filled.length > 0) {
      const startIdx = Math.max(0, filled.findIndex((x) => x.idx === meta.alchIdx));
      overlays.openInspectCarousel(filled.map((x) => buildCardInspectSlide(x.card, 'alchemy_input')), startIdx);
      return;
    }
  } else if (meta.source === 'pack_choice') {
    const cards = run.openPack?.cards || [];
    if (cards.length > 0) {
      const startIdx = Math.max(0, cards.findIndex((x, idx) => idx === meta.choiceIdx || x.uid === c.uid));
      overlays.openInspectCarousel(cards.map((x) => buildCardInspectSlide(x, 'pack_choice')), startIdx);
      return;
    }
  }

  overlays.openInfoInspect(buildCardInspectSlide(c, meta.source));
}

function buyOfferToBackpack(offerIdx) {
  const offer = run.shopOffers[offerIdx];
  if (!offer || offer.sold) return;
  if (run.gold < offer.card.price) { showToast('金幣不足'); return; }
  run.gold -= offer.card.price;
  offer.sold = true;
  run.addCardToBackpack(offer.card);
  synth.goldScore(1);
  haptics.tap();
  showToast(`購買《${offer.card.name}》`);
  shopView.render(run.getCurrentStage());
  syncUI();
}

function buyOfferToSlot(offerIdx, slotIdx) {
  const offer = run.shopOffers[offerIdx];
  if (!offer || offer.sold || offer.card.kind !== 'card') return;
  if (run.gold < offer.card.price) { showToast('金幣不足'); return; }
  if (run.equippedCards[slotIdx]) { showToast('目標卡槽已有卡片'); return; }
  run.gold -= offer.card.price;
  offer.sold = true;
  run.equippedCards[slotIdx] = offer.card;
  stage?.refreshP0Cards?.();
  synth.goldScore(2);
  haptics.tap();
  showToast(`已購買並裝備《${offer.card.name}》`);
  shopView.render(run.getCurrentStage());
  syncUI();
}

function buyOfferAndUse(offerIdx) {
  const offer = run.shopOffers[offerIdx];
  if (!offer || offer.sold || offer.card.kind === 'card') return;
  if (run.gold < offer.card.price) { showToast('金幣不足'); return; }
  if (offer.card.kind === 'part' && !hasValidPartTarget(offer.card.id)) {
    showToast(isSlotTargetPart(offer.card.id)
      ? (offer.card.id === 'split_divider' ? '所有化合槽皆已分流！' : '所有半槽皆已安裝蒸氣噴射！')
      : '檯面上目前無合法目標釘！');
    return;
  }
  run.gold -= offer.card.price;
  offer.sold = true;
  useConsumableCard(offer.card, { fromTab: 'shop', consumeFromBackpack: false });
}

function buyAndOpenPack(packIdx, fromRect = null) {
  const pk = run.shopPacks[packIdx];
  if (!pk || pk.sold) return;
  if (run.gold < pk.price) {
    shopView.triggerDeniedFeedback(null);
    showToast('金幣不足');
    return;
  }
  run.gold -= pk.price;
  pk.sold = true;
  const stageDef = run.getCurrentStage();
  const choices = generatePackChoices(catalog, run.getShopRng(`pack-${packIdx}`), {
    packKind: pk.kind,
    ante: stageDef.ante,
    cabinetId: run.cabinet?.id || 'prima_materia',
    makeUid: () => run.nextCardUid()
  });
  run.openPack = { packKind: pk.kind, packName: pk.name, cards: choices };
  synth.cardOpen();
  haptics.tap();
  shopView.render(run.getCurrentStage());
  shopView.playPackOpenAnim(pk, fromRect);
  syncUI();
}

function quickBuyOffer(offerIdx, fromEl) {
  const offer = run.shopOffers[offerIdx];
  if (!offer || offer.sold) return;
  if (run.gold < offer.card.price) {
    shopView.triggerDeniedFeedback(fromEl);
    showToast('金幣不足');
    return;
  }
  const rect = fromEl ? fromEl.getBoundingClientRect() : null;
  run.gold -= offer.card.price;
  offer.sold = true;
  run.addCardToBackpack(offer.card);
  synth.goldScore(1);
  haptics.tap();
  showToast(`購買《${offer.card.name}》`);
  shopView.playFlyToBackpack(offer.card, rect, () => shopView.syncBuyTabBadge());
  shopView.render(run.getCurrentStage());
  syncUI();
}

function quickBuyPack(packIdx, fromEl) {
  const pk = run.shopPacks[packIdx];
  if (!pk || pk.sold) return;
  if (run.gold < pk.price) {
    shopView.triggerDeniedFeedback(fromEl);
    showToast('金幣不足');
    return;
  }
  const rect = fromEl ? fromEl.getBoundingClientRect() : null;
  buyAndOpenPack(packIdx, rect);
}

function quickClaimPackCard(choiceIdx, fromEl) {
  const pk = run.openPack;
  if (!pk) return;
  const chosen = pk.cards[choiceIdx];
  if (!chosen) return;
  if (pk.packKind === 'part' || pk.packKind === 'potion') {
    claimPackCard(choiceIdx, -1);
    return;
  }
  const rect = fromEl ? fromEl.getBoundingClientRect() : null;
  run.openPack = null;
  run.addCardToBackpack(chosen);
  synth.goldScore(2);
  haptics.tap();
  showToast(`已收錄《${chosen.name}》`);
  shopView.playFlyToBackpack(chosen, rect, () => shopView.syncBuyTabBadge());
  shopView.render(run.getCurrentStage());
  syncUI();
}

function claimPackCard(choiceIdx, targetSlotIdx = -1) {
  const pk = run.openPack;
  if (!pk) return;
  const chosen = pk.cards[choiceIdx];
  if (!chosen) return;
  if (pk.packKind === 'part' || pk.packKind === 'potion') {
    if (pk.packKind === 'part' && !hasValidPartTarget(chosen.id)) {
      showToast(isSlotTargetPart(chosen.id)
        ? '無合法目標化合槽，已安全取消消耗'
        : '無合法目標釘，已安全取消消耗');
      run.openPack = null;
      shopView.render(run.getCurrentStage());
      syncUI();
      return;
    }
    run.openPack = null;
    useConsumableCard(chosen, { fromTab: 'shop', consumeFromBackpack: false });
    return;
  }
  run.openPack = null;
  if (targetSlotIdx >= 0 && !run.equippedCards[targetSlotIdx]) {
    run.equippedCards[targetSlotIdx] = chosen;
    stage?.refreshP0Cards?.();
    showToast(`已裝備《${chosen.name}》`);
  } else {
    run.addCardToBackpack(chosen);
    showToast(`已收錄《${chosen.name}》`);
  }
  synth.goldScore(2);
  haptics.tap();
  shopView.render(run.getCurrentStage());
  syncUI();
}

function equipCardFromBackpack(uid, slotIdx) {
  if (!run.equipFromBackpack(uid, slotIdx)) return;
  stage?.refreshP0Cards?.();
  haptics.tap();
  shopView.render(run.getCurrentStage());
  syncUI();
}

function unequipCardSlot(slotIdx) {
  if (!run.unequipSlot(slotIdx)) return;
  stage?.refreshP0Cards?.();
  haptics.tap();
  shopView.render(run.getCurrentStage());
  syncUI();
}

function swapCardSlots(idxA, idxB) {
  if (run.macroMode === 'play' && stage?.state.phase !== 'ready') return;
  if (stage?.isSlotSealed(idxA) || stage?.isSlotSealed(idxB)) {
    showToast('被封印的卡槽不可拖動');
    return;
  }
  if (!run.swapSlots(idxA, idxB)) return;
  stage?.refreshP0Cards?.();
  haptics.tap();
  if (run.macroMode === 'buy') shopView.render(run.getCurrentStage());
  syncUI();
}

function sellCardFromBackpack(uid) {
  const card = run.backpack.find((x) => x.uid === uid);
  if (!card) return;
  const earned = run.sellFromBackpack(uid);
  if (earned > 0) {
    synth.goldScore(1);
    showToast(`賣出 +${earned} 金幣`);
  } else {
    synth.cardReturn();
    showToast(`已移除《${card.name}》`);
  }
  shopView.render(run.getCurrentStage());
  syncUI();
}

function sellCardFromSlot(slotIdx) {
  const card = run.equippedCards[slotIdx];
  if (!card) return;
  const earned = run.sellFromSlot(slotIdx);
  stage?.refreshP0Cards?.();
  if (earned > 0) {
    synth.goldScore(1);
    showToast(`賣出 +${earned} 金幣`);
  } else {
    synth.cardReturn();
    showToast(`已移除《${card.name}》`);
  }
  shopView.render(run.getCurrentStage());
  syncUI();
}

const shopView = createShopView({
  run,
  synth,
  haptics,
  onEnterStage: () => {
    synth.drawerSlideBurst(-1);
    haptics.tap();
    enterPlayStage();
  },
  onPreviewBoard: () => {
    haptics.tap();
    setDrawerOpen(false);
  },
  onInspectStage: (s) => overlays.openStageInspect(s),
  onOpenCardInspect: handleOpenCardInspect,
  onBuyOfferToBackpack: buyOfferToBackpack,
  onBuyOfferToSlot: buyOfferToSlot,
  onBuyOfferAndUse: buyOfferAndUse,
  onBuyAndOpenPack: buyAndOpenPack,
  onClaimPackCard: claimPackCard,
  onQuickBuyOffer: quickBuyOffer,
  onQuickBuyPack: quickBuyPack,
  onQuickClaimPackCard: quickClaimPackCard,
  onSkipPack: () => {
    run.openPack = null;
    shopView.render(run.getCurrentStage());
    syncUI();
  },
  onRerollShop: () => {
    const cost = getShopRerollCost(run.shopRerollCount);
    if (run.redStoneCurrency < cost) { showToast('賢者之石不足'); return; }
    run.redStoneCurrency -= cost;
    run.shopRerollCount += 1;
    regenerateShopShelf(`reroll-${run.shopRerollCount}`);
    synth.tick(50);
    haptics.tap();
    shopView.render(run.getCurrentStage());
    syncUI();
  },
  onRerollHazard: () => {
    const stageDef = run.getCurrentStage();
    if (stageDef.type === 'small') return;
    const cost = getHazardRerollCost(stageDef.type, run.hazardRerollCount);
    if (run.redStoneCurrency < cost) { showToast('賢者之石不足'); return; }
    run.redStoneCurrency -= cost;
    run.hazardRerollCount += 1;
    const curKey = stageDef.modifier?.key ?? null;
    const hrng = run.getShopRng(`hz-${run.hazardRerollCount}`);
    stageDef.modifier = stageDef.type === 'boss' ? pickBossHazard(hrng, curKey) : pickMidModifier(hrng, curKey);
    buildStageInstance();
    synth.tick(70);
    haptics.tap();
    showToast(`已刷新干擾：${stageDef.modifier.name}`);
    hud.rebuild();
    shopView.render(stageDef);
    syncUI();
  },
  onEquipFromBackpack: equipCardFromBackpack,
  onUnequipSlot: unequipCardSlot,
  onSwapSlots: swapCardSlots,
  onUseBackpackCard: (uid) => {
    const c = run.backpack.find((x) => x.uid === uid);
    if (c) useConsumableCard(c, { fromTab: 'backpack', consumeFromBackpack: true });
  },
  onSellFromBackpack: sellCardFromBackpack,
  onSellFromSlot: sellCardFromSlot,
  onMoveToAlchemyInput: (fromSource, fromKey, targetIdx) => {
    if (!run.moveToAlchemyInput(fromSource, fromKey, targetIdx)) return;
    if (fromSource === 'equipped_slot') stage?.refreshP0Cards?.();
    haptics.tap();
    shopView.render(run.getCurrentStage());
    syncUI();
  },
  onMoveFromAlchemyToBackpack: (alchIdx) => {
    if (!run.moveFromAlchemyInputToBackpack(alchIdx)) return;
    haptics.tap();
    shopView.render(run.getCurrentStage());
    syncUI();
  },
  onMoveFromAlchemyToSlot: (alchIdx, slotIdx) => {
    if (!run.moveFromAlchemyInputToSlot(alchIdx, slotIdx)) return;
    stage?.refreshP0Cards?.();
    haptics.tap();
    shopView.render(run.getCurrentStage());
    syncUI();
  },
  onClaimAlchemyOutputToBackpack: () => {
    const c = run.claimAlchemyOutputToBackpack();
    if (!c) return;
    haptics.tap();
    shopView.render(run.getCurrentStage());
    syncUI();
  },
  onClaimAlchemyOutputToSlot: (slotIdx) => {
    const res = run.claimAlchemyOutputToSlot(slotIdx);
    if (!res) return;
    stage?.refreshP0Cards?.();
    haptics.tap();
    shopView.render(run.getCurrentStage());
    syncUI();
  },
  onUseFromAlchemy: (source, key) => {
    const card = run.getAlchemyCard(source, key);
    if (!card) return;
    if (card.isTestCard) {
      synth.cardDenied();
      haptics.denied();
      showToast('測試專用展示卡，無實際消耗效果');
      return;
    }
    if (card.kind === 'part' && !hasValidPartTarget(card.id)) {
      showToast(isSlotTargetPart(card.id)
        ? (card.id === 'split_divider' ? '所有化合槽皆已分流！' : '所有半槽皆已安裝蒸氣噴射！')
        : '檯面上目前無合法目標釘！');
      return;
    }
    const taken = run.takeFromAlchemy(source, key);
    if (!taken) return;
    useConsumableCard(taken, { fromTab: 'backpack', consumeFromBackpack: false });
  },
  onSellFromAlchemy: (source, key) => {
    const card = run.getAlchemyCard(source, key);
    if (!card) return;
    const earned = run.sellFromAlchemy(source, key);
    if (earned > 0) {
      synth.goldScore(1);
      showToast(`賣出 +${earned} 金幣`);
    } else {
      synth.cardReturn();
      showToast(`已移除《${card.name}》`);
    }
    shopView.render(run.getCurrentStage());
    syncUI();
  },
  onConfirmAlchemy: () => {
    const out = run.confirmAlchemy(catalog);
    if (!out) return;
    synth.cardOpen();
    haptics.tap();
    shopView.render(run.getCurrentStage());
    shopView.playAlchemyOutputPop();
    syncUI();
    showToast(`鍊成產出《${out.name}》`);
  },
  onOpenRecipeBook: () => {
    const recipes = catalog?.meta?.recipes || [];
    const lines = recipes.length
      ? recipes.map((r) => `・${r.notes || `${r.inputs.join(' + ')} → ${r.output}`}`).join('\n')
      : '（尚無已知配方）';
    overlays.openInfoInspect({
      badge: '鍊成配方書',
      title: '卡牌鍊成與精煉',
      sub: '同卡精煉 | 配方鍊成 | 自由鍊成',
      desc: `・卡片精煉：投入 2 張同階多階卡，必升至下一階。\n・配方鍊成：投入特定組合，必產出指定成品。\n・自由鍊成：依素材平均稀有度抽取（25% 升 1 階，最高 UR）。\n\n【已知配方】\n${lines}`,
      artHtml: `<span class="inspect-svg" style="color:#f5c84c;">${UI_SVGS.book}</span>`,
      theme: 'info'
    });
  },
  getAlchemyPreview: () => run.evaluateAlchemyPreview(catalog)
});

const launchControl = createLaunchControl({
  isP0Active: () => run.macroMode === 'play' && stage?.state.phase === 'ready' && !drawerOpen && !resumeFrozen,
  getPhoneScale,
  haptics,
  onPullStart: () => {
    synth.unlock();
    haptics.tap();
    if (hud.isMapOpen()) hud.setMapOpen(false);
  },
  onRatchetTick: (pct) => synth.tick(pct),
  onOverdriveTick: (pct) => synth.plungerOverdriveTick(pct),
  onFire: (power) => {
    if (!stage) return;
    // Save deterministic P1 start snapshot before entering launch (FB-015)
    saveP1LockSnapshot(power);
    if (stage.startLaunch(power)) {
      showToast(`以 ${Math.round(power * 100)}% 力道發射！`);
      syncUI();
    } else {
      clearP1LockSnapshot();
    }
  }
});

const dock = createDockController({
  run,
  statusBar,
  canSlideDrawer: () => {
    if (resumeFrozen || pendingPart) return false;
    if (run.macroMode === 'buy') return true;
    return stage?.state.phase !== 'ready';
  },
  isDrawerOpen: () => drawerOpen,
  setDrawerOpen: (open, opts) => setDrawerOpen(open, opts),
  onDrawerCreak: (p, dir) => synth.drawerCreak(p, dir),
  onDragPauseChange: (paused) => {
    pausedByDrawer = paused;
    boardDimMask?.classList.toggle('show', (paused && run.macroMode === 'play') || resumeFrozen);
  },
  onDockLayoutChange: () => {
    painter.resize();
  },
  onBindSlotCard: (el, meta) => shopView.attachCardGesture(el, meta),
  canDragCards: () => {
    if (pendingPart || resumeFrozen) return false;
    if (run.macroMode === 'buy') return true;
    return stage?.state.phase === 'ready';
  },
  getDragLockUntil: () => launchControl.state.dragLockUntil
});

shopView.bindCallbacks({
  onReturnShop: () => setDrawerOpen(true),
  onCloseBackpack: () => setDrawerOpen(false)
});

function handleVisualEvent(ev) {
  switch (ev.type) {
    case 'launch':
      synth.launch();
      break;
    case 'ballSpawn':
      synth.spawn(ev.kind, ev.outletIdx);
      break;
    case 'ballHit':
      synth.ballHit(ev.impact);
      break;
    case 'pinHit':
      synth.pinHit(ev.impact, ev.x, ev.ball?.meta?.bulletId === 'heavy_lead' ? 0.78 : 1.0);
      if (ev.element && ev.elementLevel > 0) {
        effects.addElementPinBurst(ev.pinX ?? ev.x, ev.pinY ?? ev.y, ev.element, ev.elementLevel);
      }
      break;
    case 'padHit':
      synth.padHit();
      break;
    case 'valveOpen':
      synth.valveOpen();
      showToast('蒸氣閥門開啟！');
      break;
    case 'furnaceEnter': {
      const isStone = ev.kind === 'red_stone' || ev.kind === 'forbidden_stone';
      if (isStone) {
        const isForb = ev.kind === 'forbidden_stone';
        synth.furnaceEnterStone(isForb);
        haptics.heavy();
        effects.addFurnaceRipple(
          world.furnace.x,
          world.furnace.y,
          isForb ? '#e05ae6' : '#ff4d6d',
          { entryX: ev.entryX, entryY: ev.entryY, heavy: true }
        );
      } else {
        synth.furnaceEnter(ev.kind === 'gold', ev.chain || 0);
        effects.addFurnaceRipple(
          world.furnace.x,
          world.furnace.y,
          '#ffbe5c',
          { entryX: ev.entryX, entryY: ev.entryY }
        );
      }
      break;
    }
    case 'elementLit':
      synth.elementLit(ev.element);
      break;
    case 'elementResonance':
      synth.resonance();
      overlays.enqueueBanner({
        title: '元素共鳴',
        theme: 'resonance',
        tier: 'small'
      });
      break;
    case 'goldScored':
      // Replaced by two-step ascending coin chime inside slotScore for gold balls; still sync gold_reserve live mult
      if (stage) {
        dock.syncMachineMult(stage.params.machineMult);
        for (let i = 0; i < (run.equippedCards?.length || 0); i++) {
          const c = run.equippedCards[i];
          if (c && c.id === 'gold_reserve') {
            dock.syncCardDynamicBadge(i, c, 0, { run, stage });
          }
        }
        overlays.refreshLiveInspect();
      }
      break;
    case 'stoneProduced':
      showToast(`賢者原石 +${ev.count}`);
      break;
    case 'currencyStoneGained':
      showToast('賢者之石 +1');
      break;
    case 'armorBreak':
      synth.armorBreak();
      haptics.heavy();
      overlays.enqueueBanner({
        title: ev.armor === 0 ? 'Boss 破甲・鎖血解除' : `Boss 破甲（剩 ${ev.armor}）`,
        theme: 'boss_break',
        tier: 'major'
      });
      hud.update();
      break;
    case 'bossBreak':
      if (ev.reason !== 'armor_depleted' && ev.reason !== 'phase_fever') {
        overlays.enqueueBanner({
          title: '鎖血解除',
          theme: 'boss_break',
          tier: 'major'
        });
      }
      hud.update();
      break;
    case 'highFeverAwaken':
      synth.highFeverAwaken();
      haptics.heavy();
      overlays.enqueueBanner({
        title: '高級鍊成狂熱',
        theme: 'high_fever',
        tier: 'major',
        durationMs: 2500
      });
      break;
    case 'elementArrayBoost':
      dock.syncMachineMult(stage?.params.machineMult ?? TUNING.MACHINE_MULT);
      dock.syncCardDynamicBadge(ev.slotIndex, run.equippedCards[ev.slotIndex], ev.delta ?? 0.01);
      dock.pulseCardSlot(ev.slotIndex);
      dock.pulseGauge('mult', ev.delta ?? 0.01);
      overlays.refreshLiveInspect();
      break;
    case 'luckyStoneTrigger':
      // FB-118: Played with delay after Buy->Play drawer finishes sliding open (see enterPlayMode)
      break;
    case 'splitArrayTrigger':
      synth.highFeverAwaken();
      haptics.heavy();
      dock.pulseCardSlot(ev.slotIndex);
      overlays.enqueueBanner({
        title: '分流鍊成陣',
        theme: 'fever',
        tier: 'major'
      });
      break;
    case 'goldenArrayTrigger':
      synth.highFeverAwaken();
      haptics.heavy();
      dock.pulseCardSlot(ev.slotIndex);
      overlays.enqueueBanner({
        title: ev.highFever ? '高級黃金鍊成陣' : '黃金鍊成陣',
        theme: 'high_fever',
        tier: 'major',
        durationMs: 2600
      });
      break;
    case 'steamJet':
      synth.steamJetWhoosh(true);
      effects.addSteamJetPuff(ev.x, ev.y);
      break;
    case 'steamBulletJet':
      synth.steamJetWhoosh(false);
      break;
    case 'forgedBoost':
      synth.forgedClang(ev.impact);
      effects.addForgedSpark(ev.x, ev.y, ev.impact);
      break;
    case 'iceSplit':
      synth.iceShatter();
      effects.addIceSplitFx(ev.x, ev.y);
      break;
    case 'flintIgnite':
      synth.flintSpark();
      effects.addFlintIgniteFx(ev.x, ev.y);
      break;
    case 'compoundChamberTrigger':
      synth.resonance();
      haptics.tap();
      dock.pulseCardSlot(ev.slotIndex);
      overlays.enqueueBanner({
        title: '大化合槽',
        theme: 'catalyst',
        tier: 'major'
      });
      break;
    case 'compoundBonus':
      effects.addIndependentBonus({
        x: ev.x,
        y: ev.y,
        score: ev.score,
        damage: ev.damage,
        isBoss: ev.isBoss,
        bossMaxHp: ev.bossMaxHp,
        highFever: ev.highFever,
        delay: 0.34,
        color: '#5ceeff',
        glowColor: '#25c8ff',
        size: 21,
        onSpawn: () => {
          dock.pulseCardSlot(ev.slotIndex);
          synth.jackpotHit(50, ev.highFever, ev.count || 3);
        }
      });
      break;
    case 'highPurityBonus': {
      const orderIdx = ev.orderIndex || 0;
      const offsetX = orderIdx > 0 ? (orderIdx % 2 === 1 ? 16 : -16) : 0;
      if (orderIdx === 0) {
        overlays.enqueueBanner({
          title: '高純度鍊成',
          theme: 'catalyst',
          tier: 'small',
          durationMs: 1300
        });
      }
      effects.addIndependentBonus({
        x: ev.x + offsetX,
        y: ev.y,
        score: ev.score,
        damage: ev.damage,
        isBoss: ev.isBoss,
        bossMaxHp: ev.bossMaxHp,
        highFever: ev.highFever,
        delay: 0.36 + orderIdx * 0.22,
        color: '#7cf0ff',
        glowColor: '#38d9ff',
        size: 21,
        onSpawn: () => {
          dock.pulseCardSlot(ev.slotIndex);
          synth.jackpotHit(20, ev.highFever, ev.count || 3);
        }
      });
      break;
    }
    case 'perfectAlchemyBonus': {
      const orderIdx = ev.orderIndex || 0;
      const offsetX = orderIdx > 0 ? 18 : 0;
      synth.highFeverAwaken();
      synth.jackpotHit(100, true, 5);
      haptics.heavy();
      setTimeout(() => haptics.heavy(), 90);
      dock.pulseCardSlot(ev.slotIndex);
      effects.addJackpotEffect(ev.x, ev.y, true, { baseSlotValue: 100 });
      overlays.enqueueBanner({
        title: '完美鍊成',
        theme: 'high_fever',
        tier: 'major',
        durationMs: 2500
      });
      effects.addIndependentBonus({
        x: ev.x + offsetX,
        y: ev.y,
        score: ev.score,
        jumpFromScore: ev.purityScore,
        damage: ev.damage,
        isBoss: ev.isBoss,
        bossMaxHp: ev.bossMaxHp,
        highFever: ev.highFever,
        delay: 0.36 + orderIdx * 0.22,
        color: '#ffe582',
        glowColor: '#ffc83d',
        size: 24
      });
      break;
    }
    case 'deathAlchemyTrigger': {
      synth.highFeverAwaken();
      haptics.heavy();
      const triggers = Array.isArray(ev.triggers) && ev.triggers.length
        ? ev.triggers
        : [{ slotIndex: ev.slotIndex, gained: ev.gained }];
      for (const t of triggers) {
        if (t.slotIndex >= 0 && run.equippedCards[t.slotIndex]) {
          dock.pulseCardSlot(t.slotIndex);
          dock.syncCardDynamicBadge(t.slotIndex, run.equippedCards[t.slotIndex], t.gained, { run, stage });
        }
      }
      overlays.refreshLiveInspect();
      overlays.enqueueBanner({
        title: `死亡鍊成・復活 +${ev.gained}`,
        theme: 'high_fever',
        tier: 'major',
        durationMs: 1850,
        holdFull: true
      });
      break;
    }
    case 'fuseDamaged':
      synth.burstHit();
      haptics.heavy();
      effects.addBurstEffect(ev.x, ev.y);
      showToast(ev.broken ? `${ev.cardName || '保險絲'}燒毀！` : `${ev.cardName || '高級保險絲'}扛下爆爐！`);
      // FB-126: Run syncUI() BEFORE pulsing cards so DOM rebuild does not wipe .dock-pop
      syncUI();
      dock.syncMachineMult(stage?.params.machineMult ?? TUNING.MACHINE_MULT);
      if (!ev.broken && ev.slotIndex >= 0 && run.equippedCards[ev.slotIndex]) {
        dock.pulseCardSlot(ev.slotIndex);
        dock.syncCardDynamicBadge(ev.slotIndex, run.equippedCards[ev.slotIndex], 0, { run, stage });
      }
      break;
    case 'waveRevived': {
      synth.highFeverAwaken();
      haptics.heavy();
      // FB-126: Run syncUI() BEFORE pulsing responsible cards (including surviving fuses)
      syncUI();
      const idxs = Array.isArray(ev.slotIndices) && ev.slotIndices.length
        ? ev.slotIndices
        : (ev.slotIndex >= 0 ? [ev.slotIndex] : []);
      for (const idx of idxs) {
        if (idx >= 0 && run.equippedCards[idx]) {
          dock.pulseCardSlot(idx);
          dock.syncCardDynamicBadge(idx, run.equippedCards[idx], 0, { run, stage });
        }
      }
      overlays.enqueueBanner({
        title: `${ev.label || '復活'}・復活`,
        theme: ev.source === 'death_alchemy' ? 'high_fever' : 'burst',
        tier: 'major',
        durationMs: 2200,
        holdFull: true
      });
      overlays.refreshLiveInspect();
      break;
    }
    case 'fuseBurned':
      synth.burstHit();
      haptics.heavy();
      effects.addBurstEffect(ev.x, ev.y);
      showToast(`${ev.cardName || '保險絲'}燒毀！`);
      syncUI();
      break;
    case 'burstHit':
      synth.burstHit();
      haptics.heavy();
      effects.addBurstEffect(ev.x, ev.y);
      overlays.enqueueBanner({
        title: '命中爆爐口',
        theme: 'burst',
        tier: 'small'
      });
      break;
    case 'slotScore': {
      const color = ev.isNullAlchemy
        ? '#8b909e'
        : ev.isBurst
          ? '#ff7c8c'
          : ev.highFever
            ? '#ffe582'
            : ev.ballKind === 'gold'
              ? '#ffd866'
              : ev.ballKind === 'core'
                ? '#ff9d5c'
                : '#f5efe0';
      effects.addSlotScoreCascade({
        ...ev,
        color,
        isBoss: stage.state.isBoss,
        bossMaxHp: stage.state.boss?.maxHp || stage.state.target
      });
      const isJackpotTrigger = Boolean(ev.isJackpot && !ev.isNullAlchemy && (ev.phase === 'catalyst' || ev.phase === 'fever'));
      if (ev.ballKind === 'gold' && !ev.isNullAlchemy) {
        synth.goldScore(ev.combo);
        if (isJackpotTrigger) {
          synth.jackpotHit(ev.baseSlotValue || 15, ev.highFever, ev.combo);
        }
      } else if (isJackpotTrigger) {
        synth.jackpotHit(ev.baseSlotValue || 15, ev.highFever, ev.combo);
      } else {
        synth.slotScore(ev.score, ev.combo, ev.highFever);
      }
      // FB-049 / FB-121: P2/P3 non-null jackpot slot triggers slot-width golden light pillar, haptics & shake
      if (isJackpotTrigger) {
        const baseVal = Number(ev.baseSlotValue || 15);
        const isHighJackpot = baseVal >= 50;
        const slotBound = board.slots.isSplit[ev.group]
          ? board.slots.halfBounds[ev.halfIndex]
          : board.slots.groupBounds[ev.group];
        effects.addJackpotEffect(ev.x, ev.y, isHighJackpot, {
          slotLeft: slotBound?.left,
          slotRight: slotBound?.right,
          baseSlotValue: baseVal
        });
        if (baseVal >= 100) {
          haptics.heavy();
          setTimeout(() => haptics.heavy(), 90);
        } else if (isHighJackpot) {
          haptics.heavy();
        } else {
          haptics.tap();
        }
      }
      break;
    }
    case 'phaseChange':
      if (ev.phase === 'catalyst') {
        overlays.enqueueBanner({
          title: '催化階段',
          theme: 'catalyst',
          tier: 'major'
        });
        if (ev.extra > 0) statusBar.triggerBossExtraFlash(ev.extra);
      } else if (ev.phase === 'fever') {
        overlays.enqueueBanner({
          title: '鍊成狂熱',
          theme: 'fever',
          tier: 'major'
        });
      }
      syncUI();
      break;
    case 'stageSettle':
      clearP1LockSnapshot();
      if (skipSettling) {
        skipSettlementData = ev;
        if (stage.state.boss) hud.syncBossVisualHp(stage.state.boss.hp, stage.state.boss.maxHp);
        syncUI();
        break;
      }
      if (ev.actualCleared) synth.stageClear();
      if (stage.state.boss) hud.syncBossVisualHp(stage.state.boss.hp, stage.state.boss.maxHp);
      else hud.syncNormalVisualScore(stage.state.score);
      syncUI();
      if (ev.actualCleared && !run.settlementRewards && run.currentStageIndex < 14) {
        run.settlementRewards = generateSettlementRewards(catalog, run.getShopRng('reward'), {
          stageDef: run.getCurrentStage(),
          cabinetId: run.cabinet?.id || 'prima_materia',
          makeUid: () => run.nextCardUid()
        });
      } else if (!ev.actualCleared) {
        run.settlementRewards = null;
      }
      overlays.showSettlement(ev, run.currentStageIndex === 14, run.settlementRewards || []);
      break;
  }
}

function triggerRewindToShop(reasonText) {
  clearP1LockSnapshot();
  resumeFrozen = false;
  resumeReleasing = false;
  launchControl.setFrozenPower(null);
  overlays.clearBanners();
  effects.clear();
  if (!run.consumeRewindSpringForCurrentStage()) return;
  synth.rewind();
  haptics.heavy();
  syncUI();
  overlays.playRewindAnim(reasonText, () => {
    enterBuyPhase();
  });
}

function buildStageInstance() {
  const stageDef = run.getCurrentStage();
  world.reset(run.getStageRng(stageDef.index).nextUint32());
  overlays.clearBanners();
  effects.clear();
  stage = createStageController({
    world,
    run,
    stageDef,
    hookBus,
    rng: run.getStageRng(stageDef.index).fork('rules'),
    onVisualEvent: handleVisualEvent,
    canAdvancePhase: () => !effects.hasPendingScoreSettlement() && !overlays.hasBlockingBanner()
  });
  if (stage.state.boss) {
    hud.syncBossVisualHp(stage.state.boss.hp, stage.state.boss.maxHp);
  } else {
    hud.syncNormalVisualScore(0);
  }
}

function enterBuyPhase() {
  clearP1LockSnapshot();
  resumeFrozen = false;
  resumeReleasing = false;
  skipBgWorld = null;
  skipSettling = false;
  phoneScreen.classList.remove('is-skipping');
  launchControl.setFrozenPower(null);
  run.macroMode = 'buy';
  drawerOpen = true;
  bumpBoardRender(560);
  pausedByDrawer = false;
  isBoardModifyMode = false;
  pendingPart = null;
  document.getElementById('partTargetBanner')?.classList.add('hidden');
  overlays.clearBanners();
  fast3x = false;
  dock.clearWalletPops();
  const expectedKey = `${run.currentStageIndex}-${run.shopGenerationId}`;
  if (run.shopGeneratedKey !== expectedKey || !run.shopOffers?.length || !run.shopPacks?.length) {
    regenerateShopShelf('init');
  }
  shopView.setBuyTab('shop');
  buildStageInstance();
  shopView.render(run.getCurrentStage());
  hud.setMapOpen(true);
  syncUI();
}

let walletPinCleanup = null;
function releaseWalletPin() {
  clearTimeout(walletPinTimer);
  if (walletPinCleanup) {
    walletPinCleanup();
    walletPinCleanup = null;
  }
  dock.clearWalletPops();
  phoneScreen.classList.remove('wallet-pinned');
  dock.alignPocketsAndPlunger();
}

function enterPlayStage() {
  clearP1LockSnapshot();
  resumeFrozen = false;
  resumeReleasing = false;
  skipBgWorld = null;
  skipSettling = false;
  phoneScreen.classList.remove('is-skipping');
  launchControl.setFrozenPower(null);
  const wasBuyOpen = run.macroMode === 'buy' && drawerOpen;

  // Pin the wallet cleanly at the bottom during Buy -> Play drawer slide; hand off on transitionend (FB-046)
  clearTimeout(walletPinTimer);
  if (walletPinCleanup) {
    walletPinCleanup();
    walletPinCleanup = null;
  }
  dock.clearWalletPops();
  if (wasBuyOpen) {
    phoneScreen.classList.add('wallet-pinned');
    const sliderEl = document.getElementById('cabinetSlider');
    const onEnd = (e) => {
      if (e.target !== sliderEl || e.propertyName !== 'transform') return;
      releaseWalletPin();
    };
    sliderEl?.addEventListener('transitionend', onEnd);
    walletPinCleanup = () => sliderEl?.removeEventListener('transitionend', onEnd);
    walletPinTimer = setTimeout(releaseWalletPin, 420);
  } else {
    phoneScreen.classList.remove('wallet-pinned');
  }

  run.returnAlchemyCardsToBackpack();
  run.macroMode = 'play';
  drawerOpen = false;
  bumpBoardRender(560);
  pausedByDrawer = false;
  fast3x = false;
  buildStageInstance();
  shopView.renderGameplayBackpack();
  hud.setMapOpen(false);
  syncUI();
  // FB-118: Replay Lucky Stone slot bounce & stone pouch pulse after drawer slides open
  const luckyIdx = stage?.state?.luckyStoneSlotIndex ?? -1;
  if (luckyIdx >= 0) {
    const luckyCard = run.equippedCards[luckyIdx];
    const luckyStones = stage?.economy?.state?.stageRedStone ?? 3;
    setTimeout(() => {
      if (run.macroMode !== 'play' || !stage || stage.state.luckyStoneSlotIndex !== luckyIdx) return;
      dock.pulseCardSlot(luckyIdx);
      statusBar.pulseStonePouch();
      synth.resonance();
      overlays.enqueueBanner({
        title: `${luckyCard?.name || '幸運之石'}・開局 ${luckyStones} 原石`,
        theme: 'catalyst',
        tier: 'small',
        durationMs: 1400
      });
    }, 320);
  }
}

function tryRestoreP1Lock() {
  const snap = loadP1LockSnapshot();
  if (!snap) return false;
  if (!run.restoreSnapshot(snap.run, catalog)) {
    clearP1LockSnapshot();
    return false;
  }
  if (Array.isArray(snap.run.boardPins)) {
    board.restorePinsState(snap.run.boardPins);
    painter.rebuildStaticLayer();
  }
  run.macroMode = 'play';
  drawerOpen = false;
  bumpBoardRender(560);
  pausedByDrawer = false;
  fast3x = false;
  resumeFrozen = true;
  resumeReleasing = false;
  frozenLaunchPower = Math.max(0.05, Math.min(1, Number(snap.launchPower) || 0.5));
  hud.rebuild();
  buildStageInstance();
  shopView.renderGameplayBackpack();
  hud.setMapOpen(false);
  launchControl.setFrozenPower(frozenLaunchPower);
  dock.resetWalletBaseline();
  syncUI();
  return true;
}

function restartRun(seed) {
  clearP1LockSnapshot();
  resumeFrozen = false;
  resumeReleasing = false;
  skipBgWorld = null;
  skipSettling = false;
  phoneScreen.classList.remove('is-skipping');
  launchControl.setFrozenPower(null);
  overlays.hideAll();
  overlays.clearBanners();
  hookBus.clearLog();
  run.reset(seed);
  board.resetPins();
  painter.rebuildStaticLayer();
  world.reset(run.seed);
  dock.resetWalletBaseline();
  hud.rebuild();
  enterBuyPhase();
  showToast(`已開新局 Seed: ${run.seed}`);
}

function setDrawerOpen(open, { fromDrag = false, startP = null, remaining = 1 } = {}) {
  if (resumeFrozen) return;
  if (run.macroMode === 'play' && stage?.state.phase === 'ready' && open) return;
  const next = Boolean(open);
  const changed = next !== drawerOpen;
  drawerOpen = next;
  bumpBoardRender(560);
  pausedByDrawer = run.macroMode === 'play' && drawerOpen;
  if (changed && drawerOpen && run.macroMode === 'play') {
    shopView.renderGameplayBackpack();
  }
  if (changed) {
    if (!fromDrag) {
      synth.drawerSlideBurst(next ? 1 : -1);
    } else if (remaining > 0.28) {
      synth.drawerSlideBurst(next ? 1 : -1, { startP, remaining });
    }
  }
  syncUI();
}

function syncStageIconStrip() {
  const buy = run.macroMode === 'buy';
  const showPause = resumeFrozen && !buy && !drawerOpen;
  const show3x = fast3x && !nudgeEnabled && !buy && !drawerOpen && !resumeFrozen && !skipSettling;
  const showSkip = Boolean(!buy && !drawerOpen && !resumeFrozen && !skipSettling && stage?.canSkipStage());
  icoResumePause?.classList.toggle('show', showPause);
  icoSpeed3x?.classList.toggle('show', show3x);
  btnSkip?.classList.toggle('show', showSkip);
  stageIconStrip?.classList.toggle('alt-both', show3x && showSkip);
}

function syncUI() {
  stage?.syncDynamicGoldMult?.();
  const buy = run.macroMode === 'buy';
  phoneScreen.classList.toggle('drawer-open', drawerOpen);
  phoneScreen.classList.toggle('phase-buy', buy);
  bumpBoardRender(200);
  shopLayer.classList.toggle('show-backpack', !buy);

  document.getElementById('previewReturnZone')?.classList.toggle('show', buy && !drawerOpen && !isBoardModifyMode);
  boardDimMask?.classList.toggle('show', (pausedByDrawer && !buy) || resumeFrozen);
  syncStageIconStrip();

  const isP0 = !buy && stage?.state.phase === 'ready' && !drawerOpen && !resumeFrozen;
  launchControl.syncMode(isP0);

  const forbCount = buy ? run.getForbiddenStoneCount(null, -1) : (stage?.state.forbiddenStoneCount ?? 0);
  dock.update(stage?.state ?? null, {
    activeBulletKind: stage?.state.activeBulletKind ?? 'lead',
    forbiddenCount: forbCount,
    lockCardDrag: Boolean(pendingPart || resumeFrozen)
  });
  for (let i = 0; i < (run.equippedCards?.length || 0); i++) {
    const c = run.equippedCards[i];
    if (c && c.id === 'gold_reserve') {
      dock.syncCardDynamicBadge(i, c, 0, { run, stage });
    }
  }
  dock.syncDrawerPosition();
  hud.update();
  statusBar.update({
    stageState: stage?.state ?? null,
    drawerOpen,
    activeBallsCount: world.getActiveCount(),
    forbiddenCountOverride: buy ? forbCount : null
  });
}

// Convert pointer client coords to logical 400x560 board coords matching board-painter.js (xMidYMax)
function clientToBoardLogical(clientX, clientY) {
  const rect = boardCanvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const scale = Math.min(rect.width / BOARD_VIEW.w, rect.height / BOARD_VIEW.h);
  const ox = (rect.width - BOARD_VIEW.w * scale) / 2 - BOARD_VIEW.x * scale;
  const oy = rect.height - BOARD_VIEW.h * scale - BOARD_VIEW.y * scale;
  return {
    x: (clientX - rect.left - ox) / scale,
    y: (clientY - rect.top - oy) / scale
  };
}

function getModifiedPinAt(lx, ly, maxDist = 18) {
  let best = null;
  let bestD2 = maxDist * maxDist;
  for (const p of board.pins) {
    if ((!p.element || p.level <= 0) && !p.gear) continue;
    const dx = lx - p.x;
    const dy = ly - p.y;
    const d2 = dx * dx + dy * dy;
    if (d2 <= bestD2) {
      bestD2 = d2;
      best = p;
    }
  }
  return best;
}

// Unified grouped non-looping inspection card builders (FB-023 / FB-024 / FB-028; strictly [投料彈] / [貨幣])
function buildFeedBallSlides() {
  const bb = run.baseScoreBonus ?? { lead: 0, red_stone: 0, core: 0 };
  const params = stage?.params ?? {
    base: {
      lead: TUNING.BASE_SCORES.lead + (bb.lead || 0),
      red_stone: TUNING.BASE_SCORES.red_stone + (bb.red_stone || 0),
      core: TUNING.BASE_SCORES.core + (bb.core || 0),
      forbidden_stone: TUNING.BASE_SCORES.forbidden_stone + (bb.red_stone || 0)
    },
    ballAdd: { lead: 0, gold: 0, red_stone: 0, core: 0, forbidden_stone: 0 },
    ballMult: { lead: 1, gold: 1, red_stone: 1, core: 1, forbidden_stone: 1 }
  };
  const fmtBase = (v) => (Number.isInteger(v) ? String(v) : Number(v.toFixed(1)).toString());
  const forbCount = run.macroMode === 'buy'
    ? run.getForbiddenStoneCount(null, -1)
    : (stage?.state.forbiddenStoneCount ?? run.getForbiddenStoneCount());
  const isForb = forbCount > 0;
  const baseLead = getShownBallBase('lead', params);
  const baseGold = getShownBallBase('gold', params);
  const totalLeads = stage?.params.leadBallCount ?? TUNING.LEAD_BALL_COUNT;
  const spawned = stage?.economy.state.furnaceSpawns ?? 0;
  const baseStone = getShownBallBase(isForb ? 'forbidden_stone' : 'red_stone', params);
  const econ = stage?.economy.state;
  const req = econ?.goldPerRedStone ?? TUNING.GOLD_PER_RED_STONE;
  const cap = econ?.stageRedStoneCap ?? TUNING.STAGE_RED_STONE_CAP;
  const cur = econ?.stageRedStone ?? TUNING.STAGE_RED_STONE_BASE;
  const capText = cap === null ? '無上限' : `${cur}/${cap}`;
  const baseCore = getShownBallBase('core', params);

  return [
    {
      badge: '[投料彈]',
      title: '基礎投料彈',
      sub: `基礎分 ${fmtBase(baseLead)}|本關投料彈 ${totalLeads} 顆`,
      desc: 'Phase 1 投料階段由右側發射道連發的基礎彈種，預設為「鉛彈」。\n裝備投料彈替換卡後會依最右側生效卡片改變性質與專屬圖示；基礎分不因單球臨時倍率而變動。',
      artHtml: `<span class="inspect-orb orb-lead"></span>`,
      theme: 'ball'
    },
    {
      badge: '[投料彈]',
      title: '金彈',
      sub: `基礎分 ${fmtBase(baseGold)}|本關已產出 ${spawned} 顆`,
      desc: '由基礎投料彈或金彈進入轉化熔爐後從頂部吐出。\n基礎分動態鎖定為「基礎投料彈 × 2」。落入底部化合槽時會計分並收集為 +1 金幣（貨幣），累積達標可凝結賢者原石。',
      artHtml: `<span class="inspect-orb orb-gold"></span>`,
      theme: 'ball'
    },
    {
      badge: '[投料彈]',
      title: isForb ? '禁忌賢者石' : '賢者原石',
      sub: isForb
        ? `基礎分 -${fmtBase(baseStone)}|排他覆寫生效中`
        : `基礎分 ${fmtBase(baseStone)}|需求 ${req} 金彈|容量 ${capText}`,
      desc: isForb
        ? '裝備或中關干擾生效期間，投料階段不產出賢者原石且屏蔽 Boss 額外投入賢者之石。\nPhase 2 催化階段投放禁忌賢者石：落入底部化合槽會扣分（Boss 戰溢補回血）並從頂部重生，直到全數進入轉化熔爐為止。'
        : '投料階段金彈落入底部化合槽累積達標即可凝結產出賢者原石（每關保底 1 顆）。\nPhase 2 催化階段釋放時：進入熔爐即消耗並開啟鍊成狂熱；落入底部化合槽計分者提煉轉化為 +1 賢者之石（貨幣）。',
      artHtml: isForb
        ? `<span class="inspect-orb orb-forbidden"></span>`
        : `<span class="inspect-orb orb-stone"></span>`,
      theme: 'ball'
    },
    {
      badge: '[投料彈]',
      title: '爐心彈',
      sub: `基礎分 ${fmtBase(baseCore)}`,
      desc: 'Phase 3 鍊成狂熱專用彈珠，依各波規則從頂部自動釋放。\n落入底部化合槽時乘上波次倍率與（覺醒時）高級狂熱 ×2 槽分，不消耗亦不轉化為賢者之石貨幣。',
      artHtml: `<span class="inspect-orb orb-core"></span>`,
      theme: 'ball'
    }
  ];
}

function buildSlotAndMultSlides() {
  const slots = TUNING.WUXING_SLOTS.map((meta, g) => ({
    badge: '五行化合槽',
    title: `${meta.name}化合槽`,
    sub: `強化階段 +${run.slotPotionBonus[g] || 0}`,
    desc: `對應盤面底部由左至右第 ${g + 1} 個五行化合槽。\n使用對應五行藥水可永久提升該大槽槽分加成（分割為半槽時兩側小化合槽皆完整享有此加值）。`,
    artHtml: `<span class="inspect-svg" style="color:${meta.color};">${WUXING_SVGS[g]}</span>`,
    theme: 'info'
  }));
  const readMultStr = () => formatMachineMult(stage?.params.machineMult ?? TUNING.MACHINE_MULT);
  slots.push({
    badge: '基礎倍率',
    title: '機台基礎倍率',
    sub: `當前倍率 ${readMultStr()}`,
    liveSubBuilder: () => `當前倍率 ${readMultStr()}`,
    desc: '每顆彈珠落入底部化合槽結算當下即時讀取並乘入分數，受煉金卡效果即時增減。',
    artHtml: `<span style="font-size:32px;font-weight:900;color:#f5c84c;">${readMultStr()}</span>`,
    liveArtBuilder: () => `<span style="font-size:32px;font-weight:900;color:#f5c84c;">${readMultStr()}</span>`,
    theme: 'currency'
  });
  return slots;
}

function buildCurrencySlides() {
  return [
    {
      badge: '[貨幣]',
      title: '金幣',
      sub: `當前持有 ${run.gold}`,
      desc: '商店主要購物貨幣。\n由盤面金彈落入底部化合槽計分收集與過關基礎獎勵獲得，用於購買單品煉金卡、卡包與改造道具。',
      artHtml: `<span class="inspect-svg" style="color:#f5c84c;">${SVG_COIN}</span>`,
      theme: 'currency'
    },
    {
      badge: '[貨幣]',
      title: '賢者之石',
      sub: `當前持有 ${run.redStoneCurrency}`,
      desc: '跨關保留的高階貨幣。\n由催化階段落入底部化合槽的賢者原石提煉轉化而成，用於商店商品刷新、中關／Boss 干擾刷新，以及尾關 Boss 戰自動加碼投入。',
      artHtml: `<span class="inspect-svg" style="color:#f05a72;">${SVG_SAGE_GEM}</span>`,
      theme: 'currency'
    },
    {
      badge: '[貨幣]',
      title: '逆時發條',
      sub: `當前持有 ${run.rewindSpring ?? 0}`,
      desc: '稀有的關卡重試回溯貨幣。\n可於右上 ☰ 選單主動消耗，或於結算未達標且尚有庫存時自動消耗，退回本關商店整備期（保留已賺資源與損毀，重置分數／Boss 血量與裝甲，推進重試種子並新開商店）。',
      artHtml: `<span class="inspect-svg" style="color:#cfd8e3;">${SVG_REWIND_GEAR}</span>`,
      theme: 'currency'
    }
  ];
}

function buildPhaseSlides() {
  const wave = Math.max(1, stage?.state.wave ?? 1);
  return [
    {
      badge: '機台階段',
      title: 'Phase 0・待機階段',
      sub: `目前關卡 ${run.getCurrentStage().code}`,
      desc: '包含進關前商店整備與按下進關後待發射期。\n僅此階段可拖曳調整底部卡槽左右順序；下拉右側拉桿蓄力放手後即鎖定結果並無縫進入投料。',
      artHtml: `<span style="font-size:28px;font-weight:900;color:#dfd3bc;">P0</span>`,
      theme: 'info'
    },
    {
      badge: '機台階段',
      title: 'Phase 1・投料階段',
      sub: `目前關卡 ${run.getCurrentStage().code}`,
      desc: '自動連發本關全部投料彈。進熔爐會從頂部吐出 3 顆金彈；金彈落入底部化合槽收集金幣並累積凝結賢者原石。',
      artHtml: `<span style="font-size:28px;font-weight:900;color:#ffe299;">P1</span>`,
      theme: 'info'
    },
    {
      badge: '機台階段',
      title: 'Phase 2・催化階段',
      sub: `目前關卡 ${run.getCurrentStage().code}`,
      desc: '依序釋放賢者原石。進入轉化熔爐者直接消耗並開啟鍊成狂熱（尾關並即時破除 1 層 Boss 裝甲）；落入底部者提煉轉化為賢者之石貨幣。',
      artHtml: `<span style="font-size:28px;font-weight:900;color:#ffc2cc;">P2</span>`,
      theme: 'info'
    },
    {
      badge: '機台階段',
      title: `Phase 3・鍊成狂熱 W${wave}`,
      sub: stage?.state.highFever && stage?.state.phase === 'fever' ? '高級鍊成狂熱覺醒中（槽分 ×2）' : `目前關卡 ${run.getCurrentStage().code}`,
      desc: '釋放爐心彈波次制，享有波次倍率且高級狂熱時底部槽分 ×2。踩中爆爐口將觸發爆爐判定。',
      artHtml: `<span style="font-size:28px;font-weight:900;color:#ffae6e;">P3</span>`,
      theme: 'info'
    }
  ];
}

function showFeedLeadInspect() { overlays.openInspectCarousel(buildFeedBallSlides(), 0); }
function showGoldBallInspect() { overlays.openInspectCarousel(buildFeedBallSlides(), 1); }
function showRawStoneInspect() { overlays.openInspectCarousel(buildFeedBallSlides(), 2); }
function showCoreBallInspect() { overlays.openInspectCarousel(buildFeedBallSlides(), 3); }
function showWuxingInspect(g) { overlays.openInspectCarousel(buildSlotAndMultSlides(), g); }
function showCurrencyInspect(kind) {
  const idx = kind === 'gold' ? 0 : kind === 'stone' ? 1 : 2;
  overlays.openInspectCarousel(buildCurrencySlides(), idx);
}
function showPhaseBadgeInspect() {
  const p = stage?.state.phase ?? 'ready';
  const idx = p === 'launch' ? 1 : p === 'catalyst' ? 2 : p === 'fever' ? 3 : 0;
  overlays.openInspectCarousel(buildPhaseSlides(), idx);
}

function showPressureInspect() {
  const tier = run.pressureTier ?? 1;
  const cabName = run.cabinet?.name || '原質';
  const cabDesc = '• 20 顆投料彈（預設鉛彈）\n• 5 格卡槽、標準 5 個五行化合槽\n• 右側單蒸氣閥門（投料階段啟用）\n• 標準鍊成狂熱規則（爆爐口判定）';
  const activeLines = TUNING.PRESSURE_TIERS
    .filter((t) => t.tier <= tier)
    .map((t) => `• Tier ${t.tier} ${t.name}：${t.desc}`)
    .join('\n');
  overlays.openInfoInspect({
    badge: '機台與壓力規則',
    title: `${cabName} ｜ Tier ${tier}`,
    hideArt: true,
    bodyHtml: `
      <div class="inspect-split-sections">
        <div class="inspect-sec">
          <div class="inspect-sec-title">機台：${cabName}</div>
          <div class="inspect-sec-body">${cabDesc}</div>
        </div>
        <div class="inspect-sec">
          <div class="inspect-sec-title">壓力等級：Tier ${tier} — ${(TUNING.PRESSURE_TIERS[tier - 1]?.name) || '常壓'}（已疊加 ${tier} 層）</div>
          <div class="inspect-sec-body">${activeLines}</div>
        </div>
      </div>
    `,
    theme: tier >= 4 ? 'hazard' : 'info'
  });
}

function showFurnaceInspect() {
  const f = world.furnace;
  const statusText = f.isOpen ? '開啟（可吸收）' : '關閉（彈珠滾過）';
  const multStr = `×${f.scale.toFixed(2)}`;
  const p = stage?.state.phase ?? 'ready';
  const phaseDesc = p === 'catalyst'
    ? '催化階段吸收賢者原石並消耗，首次開啟鍊成狂熱；尾關同時破除 Boss 1 層裝甲。'
    : p === 'fever'
      ? '標準機台狂熱期間熔爐關閉，彈珠會直接滾過蓋板。'
      : '投料階段吸收投料彈或金彈後，自頂部三孔吐出金彈。';
  overlays.openInfoInspect({
    badge: '檯面機關',
    title: '轉化熔爐',
    sub: `${statusText} ｜ 捕獲倍率 ${multStr}`,
    desc: `${phaseDesc}\n外圈細線精準對應球心實際進入即會吸收的半徑。`,
    artHtml: `<span style="font-size:36px;">🔥</span>`,
    theme: f.isOpen ? 'info' : 'hazard'
  });
}

function showElementPinInspect(pin) {
  const names = { fire: '火元素釘', water: '水元素釘', air: '風元素釘', earth: '土元素釘' };
  const emojis = { fire: '🔥', water: '💧', air: '💨', earth: '⛰' };
  const dur = TUNING.ELEMENT_DURATIONS[pin.level] ?? 5.0;
  const gearNote = pin.gear ? `\n齒輪配件：Lv.${pin.gear.level}（碰撞附帶切線推力）` : '';
  const title = pin.element ? (names[pin.element] || '元素釘') : '改造釘';
  const art = pin.element ? (emojis[pin.element] || '✨') : '⚙️';
  overlays.openInfoInspect({
    badge: '檯面改造釘',
    title,
    sub: `強化等級 Lv.${pin.level || 1}${pin.element ? ` ｜ 激活 ${dur.toFixed(1)}s` : ''}`,
    desc: `彈珠撞擊時點亮對應元素燈條，四元素同時點亮即觸發「元素共鳴」擴大轉化熔爐捕獲範圍。${gearNote}`,
    artHtml: `<span>${art}</span>`,
    theme: 'info'
  });
}

function bindInspectionCards() {
  const DOCK_DELAY_MS = 500; // FB-044: unified 500ms hold in draggable status bar & dock zones
  // Wuxing bottom counters
  document.querySelectorAll('#rowElementsInner .el-counter[data-g]').forEach((el) => {
    bindLongPress(el, {
      delayMs: DOCK_DELAY_MS,
      onTrigger: () => showWuxingInspect(Number(el.dataset.g)),
      onStartCancel: () => dock.cancelActiveDrags()
    });
  });

  // Base score gauge pills (shared cards where applicable)
  bindLongPress(document.getElementById('gaugePillLead'), {
    delayMs: DOCK_DELAY_MS,
    onTrigger: showFeedLeadInspect,
    onStartCancel: () => dock.cancelActiveDrags()
  });
  bindLongPress(document.getElementById('gaugePillStone'), {
    delayMs: DOCK_DELAY_MS,
    onTrigger: showRawStoneInspect,
    onStartCancel: () => dock.cancelActiveDrags()
  });
  bindLongPress(document.getElementById('gaugePillCore'), {
    delayMs: DOCK_DELAY_MS,
    onTrigger: showCoreBallInspect,
    onStartCancel: () => dock.cancelActiveDrags()
  });
  bindLongPress(document.getElementById('gaugePillMult'), {
    delayMs: DOCK_DELAY_MS,
    onTrigger: () => overlays.openInspectCarousel(buildSlotAndMultSlides(), 5),
    onStartCancel: () => dock.cancelActiveDrags()
  });

  // Three-currency bar (both following play wallet & pinned buy wallet share identical cards)
  ['walletGoldItem', 'fixedWalletGoldItem'].forEach((id) => {
    bindLongPress(document.getElementById(id), {
      delayMs: DOCK_DELAY_MS,
      onTrigger: () => showCurrencyInspect('gold'),
      onStartCancel: () => dock.cancelActiveDrags()
    });
  });
  ['walletStoneItem', 'fixedWalletStoneItem'].forEach((id) => {
    bindLongPress(document.getElementById(id), {
      delayMs: DOCK_DELAY_MS,
      onTrigger: () => showCurrencyInspect('stone'),
      onStartCancel: () => dock.cancelActiveDrags()
    });
  });
  ['walletRewindItem', 'fixedWalletRewindItem'].forEach((id) => {
    bindLongPress(document.getElementById(id), {
      delayMs: DOCK_DELAY_MS,
      onTrigger: () => showCurrencyInspect('rewind'),
      onStartCancel: () => dock.cancelActiveDrags()
    });
  });

  // Status bar items
  bindLongPress(document.getElementById('bsbPhase'), {
    delayMs: DOCK_DELAY_MS,
    onTrigger: showPhaseBadgeInspect,
    onStartCancel: () => dock.cancelActiveDrags()
  });
  ['bsbStonePouch', 'bsbShopStones', 'bsbGoldBar'].forEach((id) => {
    bindLongPress(document.getElementById(id), {
      delayMs: DOCK_DELAY_MS,
      onTrigger: showRawStoneInspect,
      onStartCancel: () => dock.cancelActiveDrags()
    });
  });
  bindLongPress(document.getElementById('bsbFeverLights'), {
    delayMs: DOCK_DELAY_MS,
    onTrigger: showCoreBallInspect,
    onStartCancel: () => dock.cancelActiveDrags()
  });
  bindLongPress(document.getElementById('bsbRight'), {
    delayMs: DOCK_DELAY_MS,
    onTrigger: () => {
      if ((stage?.state.leadsRemaining ?? 1) > 0) showFeedLeadInspect();
      else showGoldBallInspect();
    },
    onStartCancel: () => dock.cancelActiveDrags()
  });

  // Plunger knob (non-P0 only, longer 680ms hold so normal drawer sliding isn't interrupted)
  bindLongPress(document.getElementById('plungerKnob'), {
    delayMs: 680,
    moveTolPx: 6,
    canStart: () => {
      const isP0 = run.macroMode === 'play' && stage?.state.phase === 'ready' && !drawerOpen && !resumeFrozen;
      return !isP0;
    },
    onTrigger: showPressureInspect,
    onStartCancel: () => dock.cancelActiveDrags()
  });
}

// Press-and-hold playfield for 3x speed (disabled automatically while nudge mode is active!)
// Also hosts FB-024 hit-testing: fixed-radius furnace inspect (ALL phases) & modified pin inspect (preview/P0).
function bindPlayfieldGestures() {
  let holdTimer = null;
  let inspectTimer = null;
  const clearTimers = () => {
    clearTimeout(holdTimer);
    clearTimeout(inspectTimer);
    holdTimer = null;
    inspectTimer = null;
  };
  const startHold = (e) => {
    if (e.target.closest('#btnSkip') || e.target.closest('#plungerHitZone')) return;
    if (drawerOpen || resumeFrozen || skipSettling) return;
    const lp = clientToBoardLogical(e.clientX, e.clientY);

    // 0. Non-cancellable alchemy part pin/slot selection mode
    if (pendingPart && lp) {
      if (isSlotTargetPart(pendingPart.card.id)) {
        const validSlots = getPartTargetSlots() || [];
        const pTop = board.slots.dividerNormalTop;
        const pBot = board.slots.pocketVisualBottom;
        const hit = validSlots.find((s) => lp.x >= s.x0 && lp.x <= s.x1 && lp.y >= pTop - 16 && lp.y <= pBot + 10);
        if (hit) {
          applyPartToSlot(pendingPart.card, hit);
        } else {
          showToast('請點選發亮的合法目標化合槽');
        }
        return;
      }
      const validIds = getPartTargetPinIds();
      let best = null;
      let bestD2 = 20 * 20;
      for (const p of board.pins) {
        if (!validIds?.has(p.id)) continue;
        const dx = lp.x - p.x;
        const dy = lp.y - p.y;
        const d2 = dx * dx + dy * dy;
        if (d2 <= bestD2) {
          bestD2 = d2;
          best = p;
        }
      }
      if (best) {
        applyPartToPin(pendingPart.card, best);
      } else {
        showToast('請點選發亮的合法目標釘');
      }
      return;
    }

    // 1. Fixed-radius Furnace long-press inspect (ALL phases, takes priority over 3x speed hold)
    if (lp) {
      const fdx = lp.x - world.furnace.x;
      const fdy = lp.y - world.furnace.y;
      if (fdx * fdx + fdy * fdy <= 32 * 32) {
        clearTimers();
        inspectTimer = setTimeout(() => {
          inspectTimer = null;
          showFurnaceInspect();
        }, 360);
        return;
      }

      // 2. Modified element/gear pin inspect (preview mode or P0 standby only)
      const isPreviewOrP0 = (run.macroMode === 'buy' && !drawerOpen) ||
        (run.macroMode === 'play' && stage?.state.phase === 'ready' && !drawerOpen);
      if (isPreviewOrP0) {
        const hitPin = getModifiedPinAt(lp.x, lp.y, 18);
        if (hitPin) {
          clearTimers();
          showElementPinInspect(hitPin);
          return;
        }
      }
    }

    if (run.macroMode !== 'play') return;
    if (!stage || stage.state.phase === 'ready' || stage.state.phase === 'settle') return;
    synth.unlock();

    if (nudgeEnabled) {
      const rect = boardCanvas.getBoundingClientRect();
      const hitXNorm = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
      const res = world.triggerNudge(hitXNorm, nudgePowerMult);
      if (res.triggered) {
        effects.addNudgeShake(res.visualAmpX, res.visualAmpY);
        synth.nudge();
        haptics.tap();
      }
      return;
    }

    clearTimers();
    holdTimer = setTimeout(() => {
      if (nudgeEnabled) return;
      fast3x = true;
      syncStageIconStrip();
    }, 160);
  };
  const endHold = () => {
    clearTimers();
    fast3x = false;
    syncStageIconStrip();
  };
  boardCanvas.addEventListener('pointerdown', startHold);
  window.addEventListener('pointerup', endHold);
  window.addEventListener('pointercancel', endHold);
}

// Mid-run resume click handler: click anywhere EXCEPT top-right ☰ menu / modals to release plunger (~0.4s) and replay
phoneScreen.addEventListener('click', (e) => {
  if (resumeFrozen && !resumeReleasing) {
    if (e.target.closest('#btnHudMenu') || e.target.closest('#menuModal') || e.target.closest('#inspectBackdrop')) {
      return;
    }
    e.stopPropagation();
    synth.unlock();
    resumeReleasing = true;
    icoResumePause?.classList.remove('show');
    boardDimMask?.classList.remove('show');
    synth.launch();
    launchControl.playReleaseAnim(() => {
      resumeFrozen = false;
      resumeReleasing = false;
      if (stage && stage.state.phase === 'ready') {
        stage.startLaunch(frozenLaunchPower);
      }
      syncUI();
    });
    return;
  }
  if (run.macroMode === 'play' && hud.isMapOpen() && !e.target.closest('#topHud') && !e.target.closest('#inspectBackdrop')) {
    hud.setMapOpen(false);
  }
}, true);

btnSkip.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!stage || !stage.canSkipStage() || skipSettling) return;
  synth.unlock();
  skipSettling = true;
  skipElapsed = 0;
  skipModalShown = false;
  skipSettlementData = null;
  fast3x = false;
  syncStageIconStrip();
  phoneScreen.classList.add('is-skipping');
  overlays.clearBanners();
  effects.clear();

  // Pure visual-only physics copy plays at 8x while headless simulation settles instantly
  skipBgWorld = world.cloneForVisualPlayback();
  stage.fastForwardStage();
});

// Unlock WebAudio on first gesture
window.addEventListener('pointerdown', () => synth.unlock(), { once: true });

window.addEventListener('resize', () => {
  autoScalePhone();
  painter.resize();
  dock.measureCardSize();
  paintStaticSmallCards(phoneScreen);
  hud.layoutArcMap(false);
  bumpBoardRender(300);
});

// Main animation loop
let lastTs = performance.now();
function frame(ts) {
  const rawDt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
  lastTs = ts;

  // 8x pure-ball visual background playback during Skip transition (clamped dt/substeps)
  if (skipSettling && skipBgWorld) {
    const worldToRender = skipBgWorld;
    skipElapsed += rawDt;
    const clampedFrame = Math.min(0.033, rawDt);
    const substeps = Math.min(8, Math.max(1, Math.round(8 * (clampedFrame / (1 / 60)))));
    for (let i = 0; i < substeps; i++) {
      worldToRender.update(1 / 60);
    }
    const settleData = skipSettlementData || stage?.state.settlement || null;
    if (!skipModalShown && skipElapsed >= 0.28 && settleData) {
      skipModalShown = true;
      if (settleData.actualCleared) synth.stageClear();
      if (settleData.actualCleared && !run.settlementRewards && run.currentStageIndex < 14) {
        run.settlementRewards = generateSettlementRewards(catalog, run.getShopRng('reward'), {
          stageDef: run.getCurrentStage(),
          cabinetId: run.cabinet?.id || 'prima_materia',
          makeUid: () => run.nextCardUid()
        });
      } else if (!settleData.actualCleared) {
        run.settlementRewards = null;
      }
      overlays.showSettlement(settleData, run.currentStageIndex === 14, run.settlementRewards || []);
    }
    if (skipElapsed >= 0.54) {
      if (!skipModalShown && settleData) {
        skipModalShown = true;
        if (settleData.actualCleared) synth.stageClear();
        if (settleData.actualCleared && !run.settlementRewards && run.currentStageIndex < 14) {
          run.settlementRewards = generateSettlementRewards(catalog, run.getShopRng('reward'), {
            stageDef: run.getCurrentStage(),
            cabinetId: run.cabinet?.id || 'prima_materia',
            makeUid: () => run.nextCardUid()
          });
        } else if (!settleData.actualCleared) {
          run.settlementRewards = null;
        }
        overlays.showSettlement(settleData, run.currentStageIndex === 14, run.settlementRewards || []);
      }
      skipSettling = false;
      skipBgWorld = null;
      skipSettlementData = null;
      phoneScreen.classList.remove('is-skipping');
      syncUI();
    }
    painter.render({
      world: worldToRender ?? world,
      stageState: stage ? { ...stage.state, slotPotionBonus: run.slotPotionBonus } : null,
      elementSnap: null,
      plunger: launchControl.state,
      effects: null,
      isP0: false
    });
    requestAnimationFrame(frame);
    return;
  }

  const bannerActive = run.macroMode === 'play' && !pausedByDrawer && !resumeFrozen && !overlays.isMenuOpen();
  const bannerMult = (fast3x && !nudgeEnabled) ? 3 : 1;
  statusBar.setSpeedMult(bannerMult);
  if (bannerActive) {
    overlays.updateBanners(rawDt, bannerMult);
  }

  const isRunning = run.macroMode === 'play' && !pausedByDrawer && !pausedByCutIn && !resumeFrozen && !overlays.isMenuOpen();
  const simMult = (fast3x && !nudgeEnabled) ? 3 : 1;
  if (isRunning && stage && stage.state.phase !== 'ready' && stage.state.phase !== 'settle') {
    for (let i = 0; i < simMult; i++) {
      stage.tick(rawDt);
    }
    effects.emitAmbientSmoke(world, rawDt * simMult);
    effects.update(rawDt * simMult);
    hud.update();
    hud.tick(rawDt, simMult);
    statusBar.update({
      stageState: stage.state,
      drawerOpen,
      activeBallsCount: world.getActiveCount()
    });
    syncStageIconStrip();
    dock.syncWallet(true);
  } else {
    if (run.macroMode === 'play' && !drawerOpen && board.slots.steamJets.some(Boolean)) {
      effects.emitAmbientSmoke(world, rawDt);
    }
    effects.update(rawDt);
    hud.tick(rawDt, 1);
  }

  // FB-098: Skip full-DPR background boardCanvas redraw while drawer completely hides playfield
  const isBoardHidden = drawerOpen
    && !pendingPart
    && !cabinetSliderEl?.classList.contains('is-dragging')
    && performance.now() > boardRenderUntil;
  if (!isBoardHidden) {
    painter.render({
      world,
      stageState: stage
        ? { ...stage.state, slotPotionBonus: run.slotPotionBonus }
        : null,
      elementSnap: stage?.elements?.getSnapshot?.() ?? null,
      plunger: launchControl.state,
      effects,
      isP0: run.macroMode === 'play' && stage?.state.phase === 'ready' && !drawerOpen,
      partTargetPinIds: getPartTargetPinIds(),
      partTargetSlots: getPartTargetSlots()
    });
  }

  requestAnimationFrame(frame);
}

// Note: keep a reference to phoneShell so it isn't unused if queried later
void phoneShell;

// Boot!
detectStandaloneMode();
autoScalePhone();
bindInspectionCards();
bindPlayfieldGestures();
startCardPatternLoop();
initDesktopSmallCardHoverTilt({
  rootEl: phoneScreen,
  isSuppressed: () => (
    shopView.isDraggingCard?.()
    || launchControl.state?.pulling
    || document.getElementById('inspectBackdrop')?.classList.contains('show')
    || overlays.isMenuOpen()
  )
});
if (!tryRestoreP1Lock()) {
  enterBuyPhase();
}
requestAnimationFrame(() => {
  painter.resize();
  dock.measureCardSize();
  dock.syncDrawerPosition();
  hud.layoutArcMap(false);
});
requestAnimationFrame(frame);

// Strictly read-only diagnostic hook enabled ONLY when ?autotest=1 is present in URL.
if (new URLSearchParams(window.location.search).get('autotest') === '1') {
  const readNum = (id) => {
    const raw = (document.getElementById(id)?.textContent || '').replace(/[^0-9.\-]/g, '');
    return raw === '' ? null : Number(raw);
  };
  window.__PACHINCHEMY_TEST__ = Object.freeze({
    getState() {
      const st = run.getCurrentStage();
      return {
        version: TUNING.APP_VERSION,
        run: {
          seed: run.seed,
          currentStageIndex: run.currentStageIndex,
          stageCode: st.code,
          stageType: st.type,
          macroMode: run.macroMode,
          gold: run.gold,
          redStoneCurrency: run.redStoneCurrency,
          rewindSpring: run.rewindSpring,
          slotPotionBonus: run.slotPotionBonus.slice(),
          equipped: run.equippedCards.map((c) => (c ? { id: c.id, name: c.name, rarity: c.rarity } : null)),
          backpackCount: run.backpack.length,
          shopOffersCount: (run.shopOffers || []).filter((o) => o && !o.sold).length,
          shopPacksCount: (run.shopPacks || []).filter((p) => p && !p.sold).length,
          modifierKey: st.modifier?.key ?? null
        },
        stage: stage ? {
          phase: stage.state.phase,
          score: stage.state.score,
          target: stage.state.target,
          wave: stage.state.wave,
          highFever: Boolean(stage.state.highFever),
          bossHp: stage.state.boss ? stage.state.boss.hp : null,
          bossArmor: stage.state.boss ? stage.state.boss.armor : null,
          sealedSlotIndex: stage.state.sealedSlotIndex,
          machineMult: stage.params.machineMult,
          baseScores: { ...stage.params.base }
        } : null,
        ui: {
          drawerOpen,
          pausedByDrawer,
          isBoardModifyMode,
          fast3x
        }
      };
    },
    getUiSyncCheck() {
      const mismatches = [];
      const checkVal = (label, domId, expected) => {
        const actual = readNum(domId);
        if (actual !== null && Math.abs(actual - expected) > 0.011) {
          mismatches.push({ label, domId, actual, expected });
        }
      };
      const isBuy = run.macroMode === 'buy';
      checkVal('gold', isBuy ? 'fixedWalletGold' : 'walletGold', run.gold);
      checkVal('redStoneCurrency', isBuy ? 'fixedWalletStone' : 'walletStone', run.redStoneCurrency);
      checkVal('rewindSpring', isBuy ? 'fixedWalletRewind' : 'walletRewind', run.rewindSpring);
      if (stage) {
        checkVal('machineMult', 'gaugeMult', stage.params.machineMult);
        if (!stage.state.boss && run.macroMode === 'play') {
          checkVal('score', 'scoreNow', stage.state.score);
        }
      }
      return { ok: mismatches.length === 0, mismatches };
    }
  });
}
