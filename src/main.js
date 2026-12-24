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
const boardDimMask = document.getElementById('boardDimMask');
const shopLayer = document.getElementById('shopLayer');
const btnSkip = document.getElementById('btnSkip');
const icoSpeed3x = document.getElementById('icoSpeed3x');
const icoResumePause = document.getElementById('icoResumePause');
const toastEl = document.getElementById('toast');

const P1_LOCK_KEY = 'pachinchemy_p1_lock_v1';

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
let fast3x = false;
let nudgeEnabled = false;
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

function saveP1LockSnapshot(launchPower) {
  try {
    const payload = {
      version: 1,
      launchPower: Math.max(0.05, Math.min(1, Number(launchPower) || 0.5)),
      run: run.exportSnapshot()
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
    if (!parsed || parsed.version !== 1 || !parsed.run) return null;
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
      clearP1LockSnapshot();
      run.jumpToStage(idx);
      enterPlayStage();
      showToast(`已跳至 ${run.getCurrentStage().code}`);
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
    isNudgeEnabled() {
      return nudgeEnabled;
    },
    toggleNudgeMode() {
      nudgeEnabled = !nudgeEnabled;
      if (nudgeEnabled) {
        fast3x = false;
        icoSpeed3x?.classList.remove('show');
      }
      showToast(nudgeEnabled ? '已開啟拍打搖台（已停用長按加速）' : '已關閉拍打搖台（恢復長按 3x 加速）');
      return nudgeEnabled;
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
        hud.syncBossVisualHp(stage.state.boss.hp, stage.state.boss.maxHp);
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
      clearP1LockSnapshot();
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
  isP0Active: () => run.macroMode === 'play' && stage?.state.phase === 'ready' && !drawerOpen && !resumeFrozen,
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
    if (resumeFrozen) return false;
    if (run.macroMode === 'buy') return true;
    return stage?.state.phase !== 'ready';
  },
  isDrawerOpen: () => drawerOpen,
  setDrawerOpen: (open) => setDrawerOpen(open),
  onDragPauseChange: (paused) => {
    pausedByDrawer = paused;
    boardDimMask?.classList.toggle('show', (paused && run.macroMode === 'play') || resumeFrozen);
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
          highFever: ev.highFever,
          targetHpRatio: hud.getBossVisualHpRatio()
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
      clearP1LockSnapshot();
      if (skipSettling) {
        skipSettlementData = ev;
        if (stage.state.boss) hud.syncBossVisualHp(stage.state.boss.hp, stage.state.boss.maxHp);
        syncUI();
        break;
      }
      if (!ev.actualCleared && run.rewindSpring > 0) {
        if (stage.state.boss) hud.syncBossVisualHp(stage.state.boss.hp, stage.state.boss.maxHp);
        syncUI();
        triggerRewindToShop('未達標・自動消耗逆時發條回溯');
        break;
      }
      synth.stageClear();
      if (stage.state.boss) hud.syncBossVisualHp(stage.state.boss.hp, stage.state.boss.maxHp);
      syncUI();
      overlays.showSettlement(ev, run.currentStageIndex === 14);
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
    onVisualEvent: handleVisualEvent
  });
  if (stage.state.boss) {
    hud.syncBossVisualHp(stage.state.boss.hp, stage.state.boss.maxHp);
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
  pausedByDrawer = false;
  isBoardModifyMode = false;
  overlays.clearBanners();
  fast3x = false;
  buildStageInstance();
  shopView.render(run.getCurrentStage());
  hud.setMapOpen(true);
  syncUI();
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
  fast3x = false;
  buildStageInstance();
  hud.setMapOpen(false);
  syncUI();
}

function tryRestoreP1Lock() {
  const snap = loadP1LockSnapshot();
  if (!snap) return false;
  if (!run.restoreSnapshot(snap.run)) {
    clearP1LockSnapshot();
    return false;
  }
  run.macroMode = 'play';
  drawerOpen = false;
  pausedByDrawer = false;
  fast3x = false;
  resumeFrozen = true;
  resumeReleasing = false;
  frozenLaunchPower = Math.max(0.05, Math.min(1, Number(snap.launchPower) || 0.5));
  hud.rebuild();
  buildStageInstance();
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
  world.reset(run.seed);
  dock.resetWalletBaseline();
  hud.rebuild();
  enterBuyPhase();
  showToast(`已開新局 Seed: ${run.seed}`);
}

function setDrawerOpen(open) {
  if (resumeFrozen) return;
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
  boardDimMask?.classList.toggle('show', (pausedByDrawer && !buy) || resumeFrozen);
  icoResumePause?.classList.toggle('show', resumeFrozen && !buy && !drawerOpen);
  icoSpeed3x?.classList.toggle('show', fast3x && !nudgeEnabled && !buy && !drawerOpen && !resumeFrozen);

  const canSkip = Boolean(!buy && !drawerOpen && !resumeFrozen && !skipSettling && stage?.canSkipStage());
  btnSkip.classList.toggle('show', canSkip);

  const isP0 = !buy && stage?.state.phase === 'ready' && !drawerOpen && !resumeFrozen;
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

// Press-and-hold playfield for 3x speed (disabled automatically while nudge mode is active!)
// When nudge mode is active, tapping the playfield triggers true contact-transfer cabinet nudge with direction bias.
function bindPlayfieldGestures() {
  let holdTimer = null;
  const startHold = (e) => {
    if (e.target.closest('#btnSkip') || e.target.closest('#plungerHitZone')) return;
    if (run.macroMode !== 'play' || drawerOpen || resumeFrozen || skipSettling) return;
    if (!stage || stage.state.phase === 'ready' || stage.state.phase === 'settle') return;
    synth.unlock();

    if (nudgeEnabled) {
      const rect = boardCanvas.getBoundingClientRect();
      const hitXNorm = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
      const res = world.triggerNudge(hitXNorm);
      if (res.triggered) {
        effects.addNudgeShake(res.visualAmpX, res.visualAmpY);
        synth.nudge();
        haptics.tap();
      }
      return;
    }

    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => {
      if (nudgeEnabled) return;
      fast3x = true;
      icoSpeed3x?.classList.add('show');
    }, 160);
  };
  const endHold = () => {
    clearTimeout(holdTimer);
    fast3x = false;
    icoSpeed3x?.classList.remove('show');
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
  icoSpeed3x?.classList.remove('show');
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
  hud.layoutArcMap(false);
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
      synth.stageClear();
      overlays.showSettlement(settleData, run.currentStageIndex === 14);
    }
    if (skipElapsed >= 0.54) {
      if (!skipModalShown && settleData) {
        skipModalShown = true;
        synth.stageClear();
        overlays.showSettlement(settleData, run.currentStageIndex === 14);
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

  const isRunning = run.macroMode === 'play' && !pausedByDrawer && !pausedByCutIn && !resumeFrozen && !overlays.isMenuOpen();
  if (isRunning && stage && stage.state.phase !== 'ready' && stage.state.phase !== 'settle') {
    const mult = (fast3x && !nudgeEnabled) ? 3 : 1;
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
    const canSkip = stage.canSkipStage();
    btnSkip.classList.toggle('show', canSkip && !drawerOpen && !resumeFrozen);
    dock.syncWallet(true);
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
bindPlayfieldGestures();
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
