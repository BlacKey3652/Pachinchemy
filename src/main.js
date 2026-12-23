/**
 * Pachinchemy Prototype Entry Point (15-stage Prima Materia cabinet, no cards, all hooks active).
 */
import { createBoard } from './engine/board.js';
import { World } from './engine/world.js';
import { CLASSIC_CABINET } from './cabinets/classic.js';
import { createHookBus } from './cards/hooks.js';
import { createStageController } from './rules/stage.js';
import { createRun } from './run/run.js';
import { createSynth } from './audio/synth.js';
import { createBoardPainter } from './render/board-painter.js';
import { createEffects } from './render/effects.js';
import { createHudController } from './ui/hud.js';
import { createStatusBarController } from './ui/status-bar.js';
import { createDockController } from './ui/dock.js';
import { createLaunchControl } from './ui/launch-control.js';
import { createShopView } from './ui/shop-view.js';
import { createOverlays } from './ui/overlays.js';
import { createHaptics } from './ui/haptics.js';

const phoneScreen = document.getElementById('phoneScreen');
const phoneShell = document.getElementById('phoneShell');
const boardCanvas = document.getElementById('boardCanvas');
const shopLayer = document.getElementById('shopLayer');
const btnSkip = document.getElementById('btnSkip');
const speedBadge = document.getElementById('speedBadge');
const pauseBadge = document.getElementById('pauseBadge');
const toastEl = document.getElementById('toast');

let run = createRun({ cabinet: CLASSIC_CABINET });
let board = createBoard(CLASSIC_CABINET);
let world = new World(board, { seed: run.seed });
const synth = createSynth();
const haptics = createHaptics();

let stage = null;
let drawerOpen = true; // Buy phase defaults to Shop open
let pausedByDrawer = false;
let pausedByCutIn = false;
let isBoardModifyMode = false; // Reserved: future board-editing mode hides #previewReturnZone & auto-returns to Shop on confirm
let fast2x = false;
let toastTimer = null;
let walletPinTimer = null;
let stageStartSnapshot = null;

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
  getPhoneDims,
  getStageSnapshot: () => stage?.state ?? null
});

const statusBar = createStatusBarController({ getPhoneDims });

const effects = createEffects({
  onBossBeamHit: (dmg, tier = 1) => {
    hud.applyVisualBossDamage(dmg, tier);
    synth.bossHit(tier);
    if (tier >= 3) haptics.heavy();
    else if (tier === 2) haptics.tap();
  }
});

const overlays = createOverlays({
  run,
  synth,
  haptics,
  hookBus,
  onCutInPauseChange: (paused) => {
    pausedByCutIn = Boolean(paused);
  },
  onProceedNextShop: () => {
    const hasMore = run.advanceToNextShop();
    if (!hasMore) {
      overlays.showRunSummary(run.getSummary());
      return;
    }
    enterBuyPhase();
  },
  onRestartRun: (seed) => restartRun(seed),
  debugActions: {
    jumpToStage(idx) {
      run.jumpToStage(idx);
      enterPlayStage();
      showToast(`已跳至 ${run.getCurrentStage().code}`);
    },
    jumpToPhase(phase) {
      if (run.macroMode !== 'play') enterPlayStage();
      overlays.clearBanners();
      stage.debugJumpPhase(phase);
      if (phase === 'settle' && stage.state.settlement) {
        overlays.showSettlement(stage.state.settlement, run.currentStageIndex === 14);
      }
      effects.clear();
      if (stage.state.boss) hud.syncBossVisualHp(stage.state.boss.hp, stage.state.boss.maxHp);
      syncUI();
    },
    toggleHighFever() {
      if (!stage) return;
      const hf = stage.debugToggleHighFever();
      if (hf) synth.highFeverAwaken();
      showToast(hf ? '已開啟高級鍊成狂熱' : '已關閉高級鍊成狂熱');
      syncUI();
    },
    addGold(n) {
      run.gold += n;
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
    addScore(n) {
      if (!stage) return;
      stage.state.score += n;
      if (stage.state.boss) {
        stage.state.boss.hp = Math.max(stage.state.boss.hpLocked ? 1 : 0, stage.state.boss.hp - n);
        hud.syncBossVisualHp(stage.state.boss.hp, stage.state.boss.maxHp);
      }
      syncUI();
    },
    retryStage() {
      if (stageStartSnapshot && stageStartSnapshot.stageIndex === run.currentStageIndex) {
        run.gold = stageStartSnapshot.gold;
        run.redStoneCurrency = stageStartSnapshot.redStoneCurrency;
      }
      run.macroMode = 'play';
      drawerOpen = false;
      pausedByDrawer = false;
      fast2x = false;
      buildStageInstance();
      hud.setMapOpen(false);
      syncUI();
      showToast(`已重試 ${run.getCurrentStage().code}（回到 P0）`);
    },
    addWuxingBonus(group, delta) {
      run.slotPotionBonus[group] = (run.slotPotionBonus[group] || 0) + delta;
      syncUI();
    },
    addBaseScore(kind, delta) {
      run.baseScoreBonus[kind] = (run.baseScoreBonus[kind] || 0) + delta;
      if (stage) {
        stage.params.base[kind] = (stage.params.base[kind] || 0) + delta;
      }
      syncUI();
    },
    addMachineMult(delta) {
      run.machineMultBonus = Number(((run.machineMultBonus || 0) + delta).toFixed(2));
      if (stage) {
        stage.params.machineMult = Number((stage.params.machineMult + delta).toFixed(2));
      }
      syncUI();
    },
    applyModifier(key) {
      run.setStageModifier(run.currentStageIndex, key);
      enterPlayStage();
      showToast(`已套用干擾並重設 ${run.getCurrentStage().code}`);
    }
  }
});

const shopView = createShopView({
  onEnterStage: () => {
    haptics.tap();
    enterPlayStage();
  },
  onPreviewBoard: () => {
    haptics.tap();
    setDrawerOpen(false);
  },
  onInspectStage: (s) => overlays.openStageInspect(s)
});

const launchControl = createLaunchControl({
  isP0Active: () => run.macroMode === 'play' && stage?.state.phase === 'ready' && !drawerOpen,
  getPhoneScale,
  haptics,
  onPullStart: () => {
    synth.unlock();
    haptics.tap();
    if (hud.isMapOpen()) hud.setMapOpen(false);
  },
  onRatchetTick: (pct) => synth.tick(pct),
  onFire: (power) => {
    if (!stage) return;
    if (stage.startLaunch(power)) {
      synth.launch();
      showToast(`以 ${Math.round(power * 100)}% 力道發射！`);
      syncUI();
    }
  }
});

const dock = createDockController({
  run,
  statusBar,
  canSlideDrawer: () => {
    if (run.macroMode === 'buy') return true;
    return stage?.state.phase !== 'ready';
  },
  isDrawerOpen: () => drawerOpen,
  setDrawerOpen: (open) => setDrawerOpen(open),
  onDragPauseChange: (paused) => {
    pausedByDrawer = paused;
    pauseBadge.classList.toggle('show', paused && run.macroMode === 'play');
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
      synth.pinHit(ev.impact, ev.x);
      break;
    case 'padHit':
      synth.padHit();
      break;
    case 'valveOpen':
      synth.valveOpen();
      showToast('蒸氣閥門開啟！');
      break;
    case 'furnaceEnter':
      synth.furnaceEnter(ev.kind === 'gold', ev.chain || 0);
      effects.addFurnaceRipple(world.furnace.x, world.furnace.y);
      break;
    case 'elementLit':
      synth.elementLit(ev.element);
      break;
    case 'elementResonance':
      synth.resonance();
      overlays.enqueueBanner({
        title: '元素共鳴',
        subtitle: ev.furnaceOpen ? '轉化熔爐捕獲半徑擴大！' : '四元素共鳴觸發！',
        theme: 'resonance',
        tier: 'small'
      });
      break;
    case 'goldScored':
      synth.goldDrop();
      break;
    case 'stoneProduced':
      showToast(`賢者之石 +${ev.count}`);
      break;
    case 'currencyStoneGained':
      showToast('機台外賢者之石 +1');
      break;
    case 'armorBreak':
      synth.armorBreak();
      haptics.heavy();
      overlays.enqueueBanner({
        title: ev.armor === 0 ? 'Boss 破甲・鎖血解除' : 'Boss 破甲',
        subtitle: ev.armor === 0 ? '裝甲完全擊碎，可造成致命傷害！' : `剩餘 ${ev.armor} 層裝甲`,
        theme: 'boss_break',
        tier: 'major'
      });
      hud.update();
      break;
    case 'bossBreak':
      if (ev.reason !== 'armor_depleted' && ev.reason !== 'phase_fever') {
        overlays.enqueueBanner({
          title: '鎖血解除',
          subtitle: 'Boss 防護瓦解，可造成致命傷害！',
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
        subtitle: '底部化合槽槽分 ×2',
        theme: 'high_fever',
        tier: 'major',
        durationMs: 1200
      });
      break;
    case 'burstHit':
      synth.burstHit();
      haptics.heavy();
      effects.addBurstEffect(ev.x, ev.y);
      overlays.enqueueBanner({
        title: '命中爆爐口',
        subtitle: '波次結算爆爐觸發！',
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
      const label = ev.isNullAlchemy ? '0' : `+${ev.score}${ev.combo > 1 ? ` (${ev.combo})` : ''}`;
      if (stage.state.isBoss && ev.damage > 0) {
        effects.addBossDamageSequence({
          x: ev.x,
          y: ev.y,
          text: label,
          color,
          size: ev.score >= 100 ? 18 : 14,
          combo: ev.combo,
          damage: ev.damage,
          bossMaxHp: stage.state.boss?.maxHp || stage.state.target,
          highFever: ev.highFever
        });
      } else {
        effects.addScorePopup({
          x: ev.x,
          y: ev.y,
          text: label,
          color,
          size: ev.score >= 100 ? 18 : 14,
          combo: ev.combo
        });
      }
      synth.slotScore(ev.score, ev.combo, ev.highFever);
      break;
    }
    case 'phaseChange':
      if (ev.phase === 'catalyst') {
        overlays.enqueueBanner({
          title: '催化階段',
          subtitle: ev.extra > 0 ? `額外投入 ${ev.extra} 顆賢者之石` : '賢者之石投入熔爐開啟狂熱',
          theme: 'catalyst',
          tier: 'major'
        });
        if (ev.extra > 0) statusBar.triggerBossExtraFlash(ev.extra);
      } else if (ev.phase === 'fever') {
        overlays.enqueueBanner({
          title: '鍊成狂熱',
          subtitle: stage.state.isBoss && stage.state.boss && !stage.state.boss.hpLocked
            ? '爐心彈波次解放・鎖血解除！'
            : '爐心彈波次解放',
          theme: 'fever',
          tier: 'major'
        });
      }
      syncUI();
      break;
    case 'stageSettle':
      synth.stageClear();
      if (stage.state.boss) hud.syncBossVisualHp(stage.state.boss.hp, stage.state.boss.maxHp);
      syncUI();
      overlays.showSettlement(ev, run.currentStageIndex === 14);
      break;
  }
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
    onVisualEvent: handleVisualEvent
  });
  if (stage.state.boss) {
    hud.syncBossVisualHp(stage.state.boss.hp, stage.state.boss.maxHp);
  }
}

function enterBuyPhase() {
  run.macroMode = 'buy';
  drawerOpen = true;
  pausedByDrawer = false;
  isBoardModifyMode = false;
  overlays.clearBanners();
  fast2x = false;
  buildStageInstance();
  shopView.render(run.getCurrentStage());
  hud.setMapOpen(true);
  syncUI();
}

function enterPlayStage() {
  const wasBuyOpen = run.macroMode === 'buy' && drawerOpen;
  stageStartSnapshot = {
    stageIndex: run.currentStageIndex,
    gold: run.gold,
    redStoneCurrency: run.redStoneCurrency
  };

  // Pin the wallet cleanly at the bottom during Buy -> Play drawer slide so it never jumps/slides from above
  clearTimeout(walletPinTimer);
  if (wasBuyOpen) {
    phoneScreen.classList.add('wallet-pinned');
    walletPinTimer = setTimeout(() => {
      phoneScreen.classList.remove('wallet-pinned');
    }, 360);
  } else {
    phoneScreen.classList.remove('wallet-pinned');
  }

  run.macroMode = 'play';
  drawerOpen = false;
  pausedByDrawer = false;
  fast2x = false;
  buildStageInstance();
  hud.setMapOpen(false);
  syncUI();
}

function restartRun(seed) {
  overlays.hideAll();
  overlays.clearBanners();
  hookBus.clearLog();
  run.reset(seed);
  world.reset(run.seed);
  hud.rebuild();
  enterBuyPhase();
  showToast(`已開新局 Seed: ${run.seed}`);
}

function setDrawerOpen(open) {
  if (run.macroMode === 'play' && stage?.state.phase === 'ready' && open) return;
  drawerOpen = Boolean(open);
  pausedByDrawer = run.macroMode === 'play' && drawerOpen;
  syncUI();
}

function syncUI() {
  const buy = run.macroMode === 'buy';
  phoneScreen.classList.toggle('drawer-open', drawerOpen);
  phoneScreen.classList.toggle('phase-buy', buy);
  shopLayer.classList.toggle('show-backpack', !buy);

  document.getElementById('previewReturnZone')?.classList.toggle('show', buy && !drawerOpen && !isBoardModifyMode);
  pauseBadge.classList.toggle('show', pausedByDrawer);
  speedBadge.classList.toggle('show', fast2x && !buy && !drawerOpen);

  const canSkip = Boolean(!buy && !drawerOpen && stage?.canSkipFever());
  btnSkip.classList.toggle('show', canSkip);

  const isP0 = !buy && stage?.state.phase === 'ready' && !drawerOpen;
  launchControl.syncMode(isP0);

  dock.update(stage?.state ?? null);
  dock.syncDrawerPosition();
  hud.update();
  statusBar.update({
    stageState: stage?.state ?? null,
    drawerOpen,
    activeBallsCount: world.getActiveCount()
  });
}

// Press-and-hold playfield for 2x simulation speed during active ball phases
function bindSpeedHold() {
  let holdTimer = null;
  const startHold = (e) => {
    if (e.target.closest('#btnSkip') || e.target.closest('#plungerHitZone')) return;
    if (run.macroMode !== 'play' || drawerOpen) return;
    if (!stage || stage.state.phase === 'ready' || stage.state.phase === 'settle') return;
    synth.unlock();
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => {
      fast2x = true;
      speedBadge.classList.add('show');
    }, 160);
  };
  const endHold = () => {
    clearTimeout(holdTimer);
    fast2x = false;
    speedBadge.classList.remove('show');
  };
  boardCanvas.addEventListener('pointerdown', startHold);
  window.addEventListener('pointerup', endHold);
  window.addEventListener('pointercancel', endHold);
}

btnSkip.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!stage || !stage.canSkipFever()) return;
  overlays.clearBanners();
  stage.fastForwardFever();
  effects.clear();
  if (stage.state.boss) hud.syncBossVisualHp(stage.state.boss.hp, stage.state.boss.maxHp);
  syncUI();
  if (stage.state.settlement) {
    overlays.showSettlement(stage.state.settlement, run.currentStageIndex === 14);
  }
});

// Clicking outside top HUD closes arc map when in combat
phoneScreen.addEventListener('click', (e) => {
  if (run.macroMode === 'play' && hud.isMapOpen() && !e.target.closest('#topHud') && !e.target.closest('#inspectBackdrop')) {
    hud.setMapOpen(false);
  }
});

// Unlock WebAudio on first gesture
window.addEventListener('pointerdown', () => synth.unlock(), { once: true });

window.addEventListener('resize', () => {
  autoScalePhone();
  painter.resize();
  dock.measureCardSize();
  hud.layoutArcMap(false);
});

// Main animation loop
let lastTs = performance.now();
function frame(ts) {
  const rawDt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
  lastTs = ts;

  const isRunning = run.macroMode === 'play' && !pausedByDrawer && !pausedByCutIn && !overlays.isMenuOpen();
  if (isRunning && stage && stage.state.phase !== 'ready' && stage.state.phase !== 'settle') {
    const mult = fast2x ? 2 : 1;
    for (let i = 0; i < mult; i++) {
      stage.tick(rawDt);
    }
    effects.update(rawDt * mult);
    hud.update();
    statusBar.update({
      stageState: stage.state,
      drawerOpen,
      activeBallsCount: world.getActiveCount()
    });
    const canSkip = stage.canSkipFever();
    btnSkip.classList.toggle('show', canSkip && !drawerOpen);
    document.getElementById('walletGold').textContent = String(run.gold);
    document.getElementById('walletStone').textContent = String(run.redStoneCurrency);
  } else {
    effects.update(rawDt);
  }

  painter.render({
    world,
    stageState: stage
      ? { ...stage.state, slotPotionBonus: run.slotPotionBonus }
      : null,
    elementSnap: stage?.elements?.getSnapshot?.() ?? null,
    plunger: launchControl.state,
    effects,
    isP0: run.macroMode === 'play' && stage?.state.phase === 'ready' && !drawerOpen
  });

  requestAnimationFrame(frame);
}

// Note: keep a reference to phoneShell so it isn't unused if queried later
void phoneShell;

// Boot!
detectStandaloneMode();
autoScalePhone();
bindSpeedHold();
enterBuyPhase();
requestAnimationFrame(() => {
  painter.resize();
  dock.measureCardSize();
  dock.syncDrawerPosition();
  hud.layoutArcMap(false);
});
requestAnimationFrame(frame);
