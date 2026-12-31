/**
 * Headless simulation, anomaly detector, Mode 2 evolution explorer, Mode 3 matrix scanner,
 * and interactive 15-step text playtest session for Pachinchemy.
 * Pure ES module: zero DOM dependencies, safe in main thread or module Web Worker.
 */
import { createBoard } from '../../src/engine/board.js';
import { World } from '../../src/engine/world.js';
import { createRng } from '../../src/engine/rng.js';
import { CLASSIC_CABINET } from '../../src/cabinets/classic.js';
import { createHookBus } from '../../src/cards/hooks.js';
import { getValidPinsForPart, getValidSlotsForPart, isSlotTargetPart } from '../../src/cards/catalog.js';
import { createStageController } from '../../src/rules/stage.js';
import { TUNING } from '../../src/rules/tuning.js';
import { MID_MODIFIERS, BOSS_HAZARDS } from '../../src/rules/modifiers.js';
import { createRun } from '../../src/run/run.js';
import { generateShopOffers, generatePackChoices, generateSettlementRewards, getShopRerollCost, getHazardRerollCost } from '../../src/run/shop.js';
import { executeShopPhase, chooseLaunchPower, chooseSettlementReward } from './bot.js';

function distToSegment(px, py, s) {
  const t = Math.max(0, Math.min(1, ((px - s.x) * s.dx + (py - s.y) * s.dy) * s.inverseLength2));
  const cx = s.x + s.dx * t;
  const cy = s.y + s.dy * t;
  return Math.hypot(px - cx, py - cy);
}

function getNearestFurnaceGuideDist(board, fx, fy) {
  const targetIds = new Set(['left-guide', 'right-guide', 'left-cup', 'right-cup']);
  let best = Infinity;
  for (const r of board.staticRails || []) {
    if (!targetIds.has(r.id)) continue;
    for (const s of r.segments || []) {
      const d = distToSegment(fx, fy, s) - r.r;
      if (d < best) best = d;
    }
  }
  return best;
}

/**
 * Applies a part consumable headlessly with exact parity to src/main.js.
 */
export function applyPartHeadless(run, board, partCard, archetype = null, rng = null) {
  if (!partCard || partCard.kind !== 'part' || partCard.isTestCard) return false;
  const id = partCard.id;

  if (isSlotTargetPart(id)) {
    if (id === 'split_divider') {
      const slots = getValidSlotsForPart('split_divider', board);
      if (!slots.length) return false;
      const prefOrder = [2, 1, 3, 0, 4];
      let chosen = slots[0];
      if (archetype?.decisionMode === 'random' && rng) {
        chosen = slots[rng.int(slots.length)];
      } else {
        for (const g of prefOrder) {
          const match = slots.find((s) => s.index === g);
          if (match) { chosen = match; break; }
        }
      }
      run.permanentSlotSplits[chosen.index] = true;
      board.setSlotSplit(chosen.index, true);
      return true;
    }
    if (id === 'steam_jet') {
      if (!Array.isArray(run.stageSteamJets)) run.stageSteamJets = Array(10).fill(false);
      const installed = run.stageSteamJets.filter(Boolean).length;
      if (installed >= TUNING.STEAM_JET_MAX_INSTALLS) return false;
      const slots = getValidSlotsForPart('steam_jet', board, TUNING.STEAM_JET_MAX_INSTALLS);
      if (!slots.length) return false;
      const chosen = (archetype?.decisionMode === 'random' && rng)
        ? slots[rng.int(slots.length)]
        : slots[Math.floor(slots.length / 2)];
      run.stageSteamJets[chosen.index] = true;
      board.setSteamJets(run.stageSteamJets);
      return true;
    }
    return false;
  }

  const validPins = getValidPinsForPart(id, board.pins);
  if (!validPins.length) return false;

  const pinScore = (p) => {
    const distCenter = Math.hypot(p.x - 184, p.y - 220);
    return -distCenter;
  };

  if (id === 'pin_puller') {
    const regular = validPins.filter((p) => !p.element && !p.gear);
    if (!regular.length && archetype?.decisionMode !== 'random') return false;
    const pool = regular.length ? regular : validPins;
    const chosen = (archetype?.decisionMode === 'random' && rng)
      ? pool[rng.int(pool.length)]
      : pool.slice().sort((a, b) => Math.hypot(b.x - 184, b.y - 220) - Math.hypot(a.x - 184, a.y - 220))[0];
    return board.removePin(chosen.id);
  }

  if (id === 'reinforced_gear') {
    const sorted = validPins.slice().sort((a, b) => pinScore(b) - pinScore(a));
    const chosen = (archetype?.decisionMode === 'random' && rng)
      ? validPins[rng.int(validPins.length)]
      : sorted[0];
    const nextLv = Math.min(3, (chosen.gear?.level ?? 0) + 1);
    return board.updatePin(chosen.id, {
      gear: { level: nextLv, omega: TUNING.GEAR_OMEGA, radiusDelta: TUNING.GEAR_RADIUS_DELTA }
    });
  }

  const elMap = {
    part_fire_stone: 'fire',
    part_water_stone: 'water',
    part_air_stone: 'air',
    part_earth_stone: 'earth'
  };
  const el = elMap[id];
  if (!el) return false;

  let chosen = null;
  if (archetype?.decisionMode === 'random' && rng) {
    chosen = validPins[rng.int(validPins.length)];
  } else {
    const sameEl = validPins.filter((p) => p.element === el && (p.level || 0) < 3);
    if (sameEl.length) {
      chosen = sameEl.sort((a, b) => (b.level || 0) - (a.level || 0) || pinScore(b) - pinScore(a))[0];
    } else {
      chosen = validPins.slice().sort((a, b) => pinScore(b) - pinScore(a))[0];
    }
  }
  const nextLv = chosen.element === el ? Math.min(3, (chosen.level || 1) + 1) : 1;
  return board.updatePin(chosen.id, { element: el, level: nextLv });
}

export function regenerateShopShelf(run, catalog, tag = 'init') {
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

/**
 * Runs a single headless stage with full physics/rule/card-trigger telemetry and anomaly detection.
 */
export function runHeadlessStage({
  run,
  board,
  catalog,
  power = 0.55,
  maxSimSeconds = 300,
  trackPhysics = true,
  worldSeedOverride = null,
  rulesSeedOverride = null,
  startInPhase = null,
  paramOverrides = null
}) {
  const stageDef = run.getCurrentStage();
  const worldSeed = worldSeedOverride ?? run.getStageRng(stageDef.index).nextUint32();
  const rulesRng = rulesSeedOverride !== null
    ? createRng(rulesSeedOverride)
    : run.getStageRng(stageDef.index).fork('rules');

  const world = new World(board, { seed: worldSeed });
  const cardTriggers = {};
  const equippedIds = run.equippedCards.filter(Boolean).map((c) => c.id);
  const incTrigger = (id, n = 1) => {
    if (!id) return;
    cardTriggers[id] = (cardTriggers[id] || 0) + n;
  };

  let viaValveCount = 0;
  let valveOpenCount = 0;
  let holeCount = 0;
  let scoreCount = 0;
  let splitParentCount = 0;
  let p1Score = 0;
  let p2Score = 0;
  let p3Score = 0;
  let maxP1Combo = 0;
  let maxP3Combo = 0;
  let p1ComboHits = 0;
  let p3ComboHits = 0;
  let maxFurnaceScale = 1.0;
  let furnaceOverlapFlagged = false;
  let stateContradictionFlagged = false;
  let valveStuckFlagged = false;
  let numericAnomalyFlagged = false;
  let ballStuckFlagged = false;
  let outOfBoundsFlagged = false;
  let returnQueueStuckFlagged = false;
  let phaseOrderFlagged = false;
  let sealedLeakFlagged = false;
  let economyFlagged = false;
  let timedOut = false;
  let returnQueueNonEmptySeconds = 0;
  let lastPhaseRank = 0;
  const PHASE_RANK = { ready: 0, launch: 1, catalyst: 2, fever: 3, settle: 4 };
  const anomalies = [];

  const pushAnomaly = (code, severity, detail) => {
    anomalies.push({
      code,
      severity,
      stageIndex: stageDef.index,
      stageCode: stageDef.code,
      modKey: stageDef.modifier?.key ?? null,
      equippedIds: equippedIds.slice(),
      detail
    });
  };

  const activeBulletIdAtStart = () => stage.state.activeBulletCard?.id || null;

  let stage = null;
  let sealedIdx = -1;
  let sealedInitialCardId = null;
  let sealedInitialStateJson = null;

  const hookBus = createHookBus(
    () => run.equippedCards,
    (idx) => stage?.isSlotSealed(idx) ?? false,
    24
  );

  const checkSealedLeakEvent = (ev) => {
    if (!trackPhysics || sealedLeakFlagged || sealedIdx < 0) return;
    if (ev.slotIndex === sealedIdx) {
      sealedLeakFlagged = true;
      pushAnomaly('SEALED_SLOT_LEAK', 'CRITICAL', `封印卡槽 #${sealedIdx} (${sealedInitialCardId}) 仍發出事件 ${ev.type}`);
      return;
    }
    if (Array.isArray(ev.slotIndices) && ev.slotIndices.includes(sealedIdx)) {
      sealedLeakFlagged = true;
      pushAnomaly('SEALED_SLOT_LEAK', 'CRITICAL', `封印卡槽 #${sealedIdx} (${sealedInitialCardId}) 出現在事件 ${ev.type}.slotIndices`);
      return;
    }
    if (Array.isArray(ev.fuseSlotIndices) && ev.fuseSlotIndices.includes(sealedIdx)) {
      sealedLeakFlagged = true;
      pushAnomaly('SEALED_SLOT_LEAK', 'CRITICAL', `封印卡槽 #${sealedIdx} (${sealedInitialCardId}) 出現在事件 ${ev.type}.fuseSlotIndices`);
    }
  };

  const checkPhaseOrder = (nextPhase) => {
    if (!trackPhysics || phaseOrderFlagged || startInPhase) return;
    const nextRank = PHASE_RANK[nextPhase];
    if (nextRank === undefined) {
      phaseOrderFlagged = true;
      pushAnomaly('PHASE_ORDER_VIOLATION', 'CRITICAL', `未知階段狀態: ${nextPhase}`);
      return;
    }
    if (nextRank < lastPhaseRank) {
      phaseOrderFlagged = true;
      pushAnomaly('PHASE_ORDER_VIOLATION', 'CRITICAL', `階段發生異常倒退: rank ${lastPhaseRank} -> ${nextPhase}(${nextRank})`);
      return;
    }
    // Illegal skip: ready->fever, ready->settle, launch->fever
    if (
      (lastPhaseRank === 0 && (nextRank === 3 || nextRank === 4)) ||
      (lastPhaseRank === 1 && nextRank === 3)
    ) {
      phaseOrderFlagged = true;
      pushAnomaly('PHASE_ORDER_VIOLATION', 'CRITICAL', `階段發生異常跳轉: rank ${lastPhaseRank} -> ${nextPhase}(${nextRank})`);
      return;
    }
    lastPhaseRank = nextRank;
  };

  const onVisualEvent = (ev) => {
    if (!ev || !ev.type) return;
    checkSealedLeakEvent(ev);
    switch (ev.type) {
      case 'phaseChange':
        checkPhaseOrder(ev.phase);
        break;
      case 'stageSettle':
        checkPhaseOrder('settle');
        break;
      case 'luckyStoneTrigger': {
        const c = run.equippedCards[ev.slotIndex];
        incTrigger(c?.id || 'lucky_stone');
        break;
      }
      case 'elementArrayBoost': {
        const c = run.equippedCards[ev.slotIndex];
        incTrigger(c?.id || 'element_array');
        break;
      }
      case 'compoundChamberTrigger': {
        const c = run.equippedCards[ev.slotIndex];
        incTrigger(c?.id || 'compound_chamber');
        break;
      }
      case 'compoundBonus': {
        p3Score += ev.score || 0;
        for (const id of equippedIds) {
          if (id.startsWith('compound_chamber')) incTrigger(id);
        }
        break;
      }
      case 'highPurityBonus': {
        p3Score += ev.score || 0;
        const c = run.equippedCards[ev.slotIndex];
        incTrigger(c?.id || 'high_purity_alchemy');
        break;
      }
      case 'perfectAlchemyBonus': {
        p3Score += ev.score || 0;
        const c = run.equippedCards[ev.slotIndex];
        incTrigger(c?.id || 'perfect_alchemy');
        break;
      }
      case 'deathAlchemyTrigger': {
        for (const idx of ev.slotIndices || []) {
          const c = run.equippedCards[idx];
          if (c) incTrigger(c.id);
        }
        break;
      }
      case 'fuseDamaged': {
        const c = run.equippedCards[ev.slotIndex];
        incTrigger(c?.id || 'fuse');
        break;
      }
      case 'waveRevived': {
        if (Array.isArray(ev.fuseSlotIndices)) {
          for (const idx of ev.fuseSlotIndices) {
            const c = run.equippedCards[idx];
            if (c) incTrigger(c.id);
          }
        }
        if (ev.deathAlchemyCount > 0 || ev.source === 'death_alchemy' || ev.source === 'stock') {
          for (const id of equippedIds) {
            if (id === 'death_alchemy') incTrigger(id);
          }
        }
        break;
      }
      case 'splitArrayTrigger': {
        const c = run.equippedCards[ev.slotIndex];
        incTrigger(c?.id || 'split_array');
        break;
      }
      case 'goldenArrayTrigger': {
        const c = run.equippedCards[ev.slotIndex];
        incTrigger(c?.id || 'advanced_split_array');
        break;
      }
      case 'forgedBoost':
        incTrigger('forged_bullet');
        break;
      case 'flintIgnite':
        incTrigger('flint_bullet');
        break;
      case 'iceSplit':
        splitParentCount += 1;
        incTrigger('ice_bullet');
        break;
      case 'steamBulletJet':
        incTrigger('steam_bullet');
        break;
      case 'launch': {
        const bId = activeBulletIdAtStart();
        if (bId === 'gold_bullet' || bId === 'heavy_lead' || bId === 'flame_bullet') {
          incTrigger(bId);
        }
        break;
      }
      case 'valveOpen':
        valveOpenCount += 1;
        break;
      case 'furnaceEnter':
        holeCount += 1;
        if (ev.viaValve) {
          viaValveCount += 1;
          for (const id of equippedIds) {
            if (id.startsWith('valve_artisan')) incTrigger(id);
          }
        }
        break;
      case 'slotScore':
        scoreCount += 1;
        if (ev.phase === 'launch') {
          p1Score += ev.score || 0;
          if ((ev.combo || 0) > maxP1Combo) maxP1Combo = ev.combo;
          if ((ev.combo || 0) >= 2) p1ComboHits += 1;
        } else if (ev.phase === 'catalyst') {
          p2Score += ev.score || 0;
        } else if (ev.phase === 'fever') {
          p3Score += ev.score || 0;
          if ((ev.combo || 0) > maxP3Combo) maxP3Combo = ev.combo;
          if ((ev.combo || 0) >= 2) p3ComboHits += 1;
        }
        break;
      default:
        break;
    }
  };

  stage = createStageController({
    world,
    run,
    stageDef,
    hookBus,
    rng: rulesRng,
    onVisualEvent,
    canAdvancePhase: null,
    paramOverrides
  });

  sealedIdx = stage.state.sealedSlotIndex;
  if (sealedIdx >= 0) {
    sealedInitialCardId = run.equippedCards[sealedIdx]?.id ?? null;
    sealedInitialStateJson = JSON.stringify(run.equippedCards[sealedIdx]?.state || {});
  }

  // Record passive/stat-based card activations accurately (respecting sealed slot)
  const activeUnsealedIds = run.equippedCards
    .map((c, i) => (c && i !== sealedIdx ? c.id : null))
    .filter(Boolean);
  if ((stage.state.forbiddenStoneCount || 0) > 0 && activeUnsealedIds.includes('forbidden_stone')) {
    incTrigger('forbidden_stone', stage.state.forbiddenStoneCount);
  }
  if (activeUnsealedIds.includes('gold_reserve') && run.gold >= 10) {
    incTrigger('gold_reserve');
  }
  if (activeUnsealedIds.includes('super_fuse') && stage.params.machineMult > 1.0) {
    incTrigger('super_fuse');
  }
  const pocketId = activeUnsealedIds.find((id) => id.startsWith('red_stone_pocket'));
  if (pocketId && (stage.params.stageRedStoneCap === null || stage.params.stageRedStoneCap > TUNING.STAGE_RED_STONE_CAP)) {
    incTrigger(pocketId);
  }

  const goldStart = run.gold;
  const stonesStart = run.redStoneCurrency;

  run.macroMode = 'play';
  if (startInPhase === 'fever') {
    stage.debugJumpPhase('fever');
    lastPhaseRank = PHASE_RANK.fever;
  } else {
    stage.startLaunch(power);
  }

  const guideClearance = trackPhysics
    ? getNearestFurnaceGuideDist(board, world.furnace.x, world.furnace.y)
    : Infinity;

  const dtChunk = 0.05;
  const maxTicks = Math.ceil(maxSimSeconds / dtChunk);
  const ballTracks = new Map(); // ballId -> { bornAt, lastX, lastY, stuckTime }
  const valveOccTimers = new Map();
  let lastSampleTime = 0;

  for (let i = 0; i < maxTicks; i++) {
    stage.tick(dtChunk);
    if (stage.state.phase === 'settle') break;

    if (!trackPhysics) continue;
    if (world.furnace.scale > maxFurnaceScale) maxFurnaceScale = world.furnace.scale;

    if (!furnaceOverlapFlagged && world.furnace.isOpen) {
      const capR = world.furnace.captureR * world.furnace.scale;
      if (guideClearance - capR <= 2.0) {
        furnaceOverlapFlagged = true;
        pushAnomaly(
          'FURNACE_WALL_OVERLAP',
          'WARN',
          `熔爐放大捕獲半徑 ${capR.toFixed(1)}px 逼近/穿透導引壁（間距 ${guideClearance.toFixed(1)}px，scale=${world.furnace.scale.toFixed(2)}）`
        );
      }
    }

    if (!numericAnomalyFlagged) {
      const badScore = !Number.isFinite(stage.state.score);
      const badGold = !Number.isFinite(run.gold) || run.gold < 0;
      const badBoss = stage.state.boss && !Number.isFinite(stage.state.boss.hp);
      if (badScore || badGold || badBoss) {
        numericAnomalyFlagged = true;
        pushAnomaly('NUMERIC_ANOMALY', 'CRITICAL', `數值異常 score=${stage.state.score}, gold=${run.gold}, bossHp=${stage.state.boss?.hp}`);
      }
    }

    if (!phaseOrderFlagged && stage.state.boss) {
      const b = stage.state.boss;
      if (b.hp < 0 || (b.hpLocked && b.hp < 1) || (stage.state.phase === 'fever' && b.hpLocked)) {
        phaseOrderFlagged = true;
        pushAnomaly('PHASE_ORDER_VIOLATION', 'CRITICAL', `Boss 鎖血/血量不變量異常 phase=${stage.state.phase}, hp=${b.hp}, locked=${b.hpLocked}`);
      }
    }

    if (!economyFlagged && stage.params.stageRedStoneCap !== null && stage.economy.state.stageRedStone > stage.params.stageRedStoneCap) {
      economyFlagged = true;
      pushAnomaly('ECONOMY_INVARIANT_VIOLATION', 'CRITICAL', `原石數量 ${stage.economy.state.stageRedStone} 超過上限 ${stage.params.stageRedStoneCap}`);
    }

    if (!sealedLeakFlagged && sealedIdx >= 0 && sealedInitialCardId !== null) {
      const curCard = run.equippedCards[sealedIdx];
      if (!curCard || curCard.id !== sealedInitialCardId) {
        sealedLeakFlagged = true;
        pushAnomaly('SEALED_SLOT_LEAK', 'CRITICAL', `封印卡槽 #${sealedIdx} (${sealedInitialCardId}) 於關卡進行中被移除或損毀`);
      } else if (JSON.stringify(curCard.state || {}) !== sealedInitialStateJson) {
        sealedLeakFlagged = true;
        pushAnomaly('SEALED_SLOT_LEAK', 'CRITICAL', `封印卡槽 #${sealedIdx} (${sealedInitialCardId}) state 於關卡進行中被修改: ${sealedInitialStateJson} -> ${JSON.stringify(curCard.state)}`);
      }
    }

    // Sample physics integrity every 0.5s sim time
    if (stage.state.simTime - lastSampleTime >= 0.5) {
      const sampleDt = stage.state.simTime - lastSampleTime;
      lastSampleTime = stage.state.simTime;

      if (world.returnQueue && world.returnQueue.length > 0) {
        returnQueueNonEmptySeconds += sampleDt;
        if (!returnQueueStuckFlagged && returnQueueNonEmptySeconds >= 15.0) {
          returnQueueStuckFlagged = true;
          pushAnomaly('RETURN_QUEUE_STUCK', 'CRITICAL', `回射佇列 returnQueue 連續 ${returnQueueNonEmptySeconds.toFixed(1)}s 未清空（len=${world.returnQueue.length}）`);
        }
      } else {
        returnQueueNonEmptySeconds = 0;
      }

      const aliveIds = new Set();
      for (const b of world.balls) {
        aliveIds.add(b.id);
        const speed = Math.hypot(b.vx, b.vy);
        if (!numericAnomalyFlagged && (!Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.vx) || !Number.isFinite(b.vy))) {
          numericAnomalyFlagged = true;
          pushAnomaly('NUMERIC_ANOMALY', 'CRITICAL', `球體座標/速度 NaN: ballId=${b.id} kind=${b.kind}`);
        }
        if (
          !outOfBoundsFlagged &&
          b.phase !== 'waiting' &&
          (b.x < -2 || b.x > board.width + 2 || b.y < -2 || b.y > board.height + 12 || speed > 1480)
        ) {
          outOfBoundsFlagged = true;
          pushAnomaly(
            'BALL_OUT_OF_BOUNDS',
            'CRITICAL',
            `球體出界或超速 ballId=${b.id} kind=${b.kind} pos=(${b.x.toFixed(1)},${b.y.toFixed(1)}) speed=${speed.toFixed(1)}`
          );
        }
        let tr = ballTracks.get(b.id);
        if (!tr) {
          tr = { bornAt: stage.state.simTime, lastX: b.x, lastY: b.y, stuckTime: 0 };
          ballTracks.set(b.id, tr);
        } else {
          const moved = Math.hypot(b.x - tr.lastX, b.y - tr.lastY);
          if (moved < 2.5 && (b.phase === 'field' || b.phase === 'rail')) {
            tr.stuckTime += sampleDt;
          } else {
            tr.stuckTime = 0;
            tr.lastX = b.x;
            tr.lastY = b.y;
          }
          if (!ballStuckFlagged && (tr.stuckTime >= 2.5 || stage.state.simTime - tr.bornAt >= 25)) {
            ballStuckFlagged = true;
            pushAnomaly(
              'BALL_STUCK',
              'CRITICAL',
              `球體異常滯留 ballId=${b.id} kind=${b.kind} pos=(${b.x.toFixed(1)},${b.y.toFixed(1)}) stuck=${tr.stuckTime.toFixed(1)}s age=${(stage.state.simTime - tr.bornAt).toFixed(1)}s`
            );
          }
        }
      }
      for (const id of ballTracks.keys()) {
        if (!aliveIds.has(id)) ballTracks.delete(id);
      }

      // Check valve state contradictions & orphaned occupied flags
      for (const v of world.valves) {
        if (!stateContradictionFlagged && v.permanentOpen && v.claimed) {
          stateContradictionFlagged = true;
          pushAnomaly(
            'STATE_CONTRADICTION',
            'CRITICAL',
            `永久開啟閥門 (${v.def.id}) 同時處於 claimed=true（viaValveCount=${viaValveCount}）`
          );
        }
        if (v.occupied) {
          const hasOwner = world.balls.some((b) => b.valveRoute?.valve === v);
          const prevT = hasOwner ? 0 : (valveOccTimers.get(v.def.id) || 0) + sampleDt;
          valveOccTimers.set(v.def.id, prevT);
          if (!valveStuckFlagged && prevT >= 4.0) {
            valveStuckFlagged = true;
            pushAnomaly('VALVE_STUCK_OCCUPIED', 'CRITICAL', `閥門 (${v.def.id}) occupied=true 超過 ${prevT.toFixed(1)}s 但無對應球體`);
          }
        } else {
          valveOccTimers.set(v.def.id, 0);
        }
      }
    }
  }

  if (stage.state.phase !== 'settle') {
    timedOut = true;
    pushAnomaly('STAGE_TIMEOUT', 'CRITICAL', `超過 ${maxSimSeconds}s 仍停在 phase=${stage.state.phase}, activeBalls=${world.getActiveCount()}`);
    stage.fastForwardStage(240 * 30);
  }

  const settle = stage.state.settlement || {};

  // Post-settle universal conservation & economy invariants (only when stage settled cleanly)
  if (trackPhysics && !timedOut) {
    const createdTotal = world.nextBallId - 1;
    const accountedTotal = holeCount + scoreCount + splitParentCount;
    if (createdTotal !== accountedTotal || world.balls.length !== 0) {
      pushAnomaly(
        'BALL_CONSERVATION_MISMATCH',
        'CRITICAL',
        `球數守恆異常 created=${createdTotal} vs accounted=${accountedTotal} (hole=${holeCount}, score=${scoreCount}, split=${splitParentCount}, remaining=${world.balls.length})`
      );
    }
    const goldDelta = run.gold - goldStart;
    const expectedGoldDelta = settle.goldEarned ?? 0;
    const stonesDelta = run.redStoneCurrency - stonesStart;
    const expectedStonesDelta = (settle.currencyStonesGained ?? 0) - (stage.state.bossAllInAmount ?? 0);
    if (!economyFlagged && (goldDelta !== expectedGoldDelta || stonesDelta !== expectedStonesDelta)) {
      economyFlagged = true;
      pushAnomaly(
        'ECONOMY_INVARIANT_VIOLATION',
        'CRITICAL',
        `貨幣帳目不一致 goldDelta=${goldDelta}/${expectedGoldDelta}, stonesDelta=${stonesDelta}/${expectedStonesDelta}`
      );
    }
  }

  if (trackPhysics && valveOpenCount > 0 && equippedIds.some((id) => id === 'valve_artisan' || id === 'valve_artisan_t2')) {
    for (const id of equippedIds) {
      if (id === 'valve_artisan' || id === 'valve_artisan_t2') incTrigger(id, valveOpenCount);
    }
  }
  if (pocketId && stage.economy.state.stageRedStone > TUNING.STAGE_RED_STONE_CAP) {
    incTrigger(pocketId);
  }

  return {
    stageIndex: stageDef.index,
    stageCode: stageDef.code,
    stageType: stageDef.type,
    modKey: stageDef.modifier?.key ?? null,
    modName: stageDef.modifier?.name ?? null,
    score: settle.score ?? stage.state.score,
    target: settle.target ?? stage.state.target,
    actualCleared: Boolean(settle.actualCleared),
    bossRemaining: settle.bossRemaining ?? null,
    bossMaxHp: settle.bossMaxHp ?? null,
    clearGold: settle.clearGold ?? 0,
    enteredFever: Boolean(stage.state.enteredFever),
    highFever: Boolean(settle.highFever),
    feverWaves: settle.feverWaves ?? stage.state.wave ?? 0,
    catalystHits: settle.catalystHits ?? 0,
    goldEarned: settle.goldEarned ?? 0,
    currencyStonesGained: settle.currencyStonesGained ?? 0,
    fuseBurned: Boolean(settle.fuseBurned),
    viaValveCount,
    valveOpenCount,
    p1Score,
    p2Score,
    p3Score,
    maxP1Combo,
    maxP3Combo,
    p1ComboHits,
    p3ComboHits,
    simSeconds: Number(stage.state.simTime.toFixed(2)),
    maxFurnaceScale: Number(maxFurnaceScale.toFixed(2)),
    equippedIds,
    cardTriggers,
    anomalies
  };
}

/**
 * Evaluates a candidate run snapshot on the current stage for Lookahead Bot (zero mutation to original).
 */
function createLookaheadEvaluator(catalog, paramOverrides = null) {
  return (runSnapshot, boardPins, power) => {
    const tmpRun = createRun({ seed: runSnapshot.seed, cabinet: CLASSIC_CABINET });
    tmpRun.restoreSnapshot(runSnapshot, catalog);
    const tmpBoard = createBoard(CLASSIC_CABINET);
    if (Array.isArray(boardPins)) tmpBoard.restorePinsState(boardPins);
    if (Array.isArray(tmpRun.permanentSlotSplits)) {
      for (let g = 0; g < 5; g++) tmpBoard.setSlotSplit(g, Boolean(tmpRun.permanentSlotSplits[g]));
    }
    if (Array.isArray(tmpRun.stageSteamJets)) tmpBoard.setSteamJets(tmpRun.stageSteamJets);
    const res = runHeadlessStage({
      run: tmpRun,
      board: tmpBoard,
      catalog,
      power,
      maxSimSeconds: 55,
      trackPhysics: false,
      paramOverrides
    });
    return {
      score: res.score,
      actualCleared: res.actualCleared,
      goldEarned: res.goldEarned,
      bossRemaining: res.bossRemaining
    };
  };
}

/**
 * Runs a complete 15-stage Mode 1 run with the specified archetype and seed.
 */
export function runFull15StageRun({
  catalog,
  archetype,
  archetypesConfig = null,
  seed = 1000,
  strictMode = false,
  paramOverrides = null
}) {
  const run = createRun({ seed, cabinet: CLASSIC_CABINET });
  const board = createBoard(CLASSIC_CABINET);
  const botRng = run.rng.fork(`bot-${archetype.id}`);
  const evalStageFn = archetype.decisionMode === 'lookahead'
    ? createLookaheadEvaluator(catalog, paramOverrides)
    : null;

  const stageResults = [];
  const allAnomalies = [];
  let rewindsUsed = 0;
  let strictSurvived = true;
  let firstFatalStageIndex = null;
  let bossCleared = false;
  let totalScore = 0;
  let clearedCount = 0;
  let stagesPlayed = 0;

  for (let stageIdx = 0; stageIdx < 15; stageIdx++) {
    run.currentStageIndex = stageIdx;
    let retriesOnThisStage = 0;

    while (retriesOnThisStage < 5) {
      run.macroMode = 'buy';
      const expectedKey = `${run.currentStageIndex}-${run.shopGenerationId}`;
      if (run.shopGeneratedKey !== expectedKey || !run.shopOffers?.length || !run.shopPacks?.length) {
        regenerateShopShelf(run, catalog, 'init');
      }

      executeShopPhase({
        run,
        board,
        catalog,
        archetype,
        globalCfg: archetypesConfig?.global || {},
        rng: botRng,
        applyPartFn: applyPartHeadless,
        regenerateShopFn: (tag) => regenerateShopShelf(run, catalog, tag),
        evalStageFn
      });

      const launchPower = chooseLaunchPower(archetype, run.getCurrentStage(), botRng);
      const res = runHeadlessStage({
        run,
        board,
        catalog,
        power: launchPower,
        maxSimSeconds: 260,
        trackPhysics: true,
        paramOverrides
      });

      stagesPlayed += 1;
      stageResults.push(res);
      totalScore += res.score || 0;
      for (const a of res.anomalies) {
        allAnomalies.push({ ...a, seed, archetypeId: archetype.id });
      }

      if (res.actualCleared) {
        clearedCount += 1;
        if (stageIdx === 14) bossCleared = true;

        // Clear reward (identical to main.js onProceedNextShop)
        let rewardCard = null;
        if (stageIdx < 14) {
          const choices = generateSettlementRewards(catalog, run.getShopRng('reward'), {
            stageDef: run.getCurrentStage(),
            cabinetId: run.cabinet?.id || 'prima_materia',
            makeUid: () => run.nextCardUid()
          });
          rewardCard = chooseSettlementReward(choices, run, archetype, archetypesConfig?.global || {}, botRng);
          if (rewardCard) run.addCardToBackpack(rewardCard);
        }

        const hasMore = run.advanceToNextShop();
        run.gold += res.clearGold || 0;
        if (!hasMore) break;
        break; // advance to next stage
      }

      // Failed this stage
      if (run.rewindSpring > 0) {
        run.consumeRewindSpringForCurrentStage();
        rewindsUsed += 1;
        retriesOnThisStage += 1;
        continue; // retry same stage from new shop
      }

      if (firstFatalStageIndex === null) firstFatalStageIndex = stageIdx;
      strictSurvived = false;
      if (strictMode) {
        return {
          seed,
          archetypeId: archetype.id,
          archetypeName: archetype.name,
          strictSurvived,
          firstFatalStageIndex,
          clearedCount,
          stagesPlayed,
          totalScore,
          bossCleared,
          finalGold: run.gold,
          finalStones: run.redStoneCurrency,
          rewindsUsed,
          finalEquipped: run.equippedCards.filter(Boolean).map((c) => c.id),
          stageResults,
          anomalies: allAnomalies
        };
      }

      // Prototype rule: proceed to next stage with no clearGold & no reward card
      run.advanceToNextShop();
      break;
    }
  }

  return {
    seed,
    archetypeId: archetype.id,
    archetypeName: archetype.name,
    strictSurvived,
    firstFatalStageIndex,
    clearedCount,
    stagesPlayed,
    totalScore,
    bossCleared,
    finalGold: run.gold,
    finalStones: run.redStoneCurrency,
    rewindsUsed,
    finalEquipped: run.equippedCards.filter(Boolean).map((c) => c.id),
    stageResults,
    anomalies: allAnomalies
  };
}

/**
 * Mode 2: Evolutionary Combo Explorer (discovers strong & weak loadouts automatically).
 */
export function runExploreEvolution({
  catalog,
  stageIndex = 8,
  generations = 10,
  populationSize = 14,
  seedsPerEval = 2,
  seedStart = 5000,
  onProgress = null
}) {
  const rng = createRng(seedStart);
  const slotPool = (catalog.byKind.card || []).filter((d) => !d.isTestCard);
  const allIds = slotPool.map((d) => d.id);
  const evalSeeds = Array.from({ length: seedsPerEval }, (_, i) => seedStart + i * 97);

  const randomLoadout = () => {
    const out = [];
    const shuffled = allIds.slice().sort(() => rng.next() - 0.5);
    for (let i = 0; i < 5 && i < shuffled.length; i++) out.push(shuffled[i]);
    return out;
  };

  const evaluateLoadout = (cardIds) => {
    let sumScore = 0;
    let clears = 0;
    const anomalies = [];
    for (const s of evalSeeds) {
      const run = createRun({ seed: s, cabinet: CLASSIC_CABINET });
      run.jumpToStage(stageIndex);
      run.gold = 35;
      run.equippedCards = Array.from({ length: run.cardSlotCap }, (_, i) =>
        cardIds[i] ? catalog.createInstance(cardIds[i], run.nextCardUid()) : null
      );
      const board = createBoard(CLASSIC_CABINET);
      const res = runHeadlessStage({
        run,
        board,
        catalog,
        power: 0.6,
        maxSimSeconds: 120,
        trackPhysics: true
      });
      sumScore += res.score || 0;
      if (res.actualCleared) clears += 1;
      for (const a of res.anomalies) anomalies.push({ ...a, seed: s, archetypeId: 'explore' });
    }
    return {
      cardIds: cardIds.slice(),
      avgScore: Math.round(sumScore / evalSeeds.length),
      clearRate: clears / evalSeeds.length,
      anomalies
    };
  };

  let population = Array.from({ length: populationSize }, randomLoadout);
  const history = [];
  const allAnomalies = [];
  const allEvaluated = [];
  const totalSteps = generations * populationSize;
  let doneSteps = 0;

  for (let g = 0; g < generations; g++) {
    const scored = [];
    for (const loadout of population) {
      const res = evaluateLoadout(loadout);
      scored.push(res);
      allEvaluated.push(res);
      allAnomalies.push(...res.anomalies);
      doneSteps += 1;
      if (onProgress && doneSteps % 2 === 0) onProgress(doneSteps, totalSteps, `演化世代 ${g + 1}/${generations}`);
    }
    scored.sort((a, b) => b.avgScore - a.avgScore);
    history.push({ gen: g + 1, bestScore: scored[0].avgScore, medianScore: scored[Math.floor(scored.length / 2)].avgScore });

    const eliteCount = Math.max(2, Math.floor(populationSize * 0.3));
    const elites = scored.slice(0, eliteCount).map((e) => e.cardIds);
    const nextPop = elites.slice();
    while (nextPop.length < populationSize) {
      const pA = elites[rng.int(elites.length)];
      const pB = elites[rng.int(elites.length)];
      const child = pA.map((id, i) => (rng.next() < 0.5 ? id : pB[i]));
      // Mutate 1-2 slots
      const mutCount = rng.next() < 0.4 ? 2 : 1;
      for (let m = 0; m < mutCount; m++) {
        const slot = rng.int(5);
        child[slot] = allIds[rng.int(allIds.length)];
      }
      nextPop.push(child);
    }
    population = nextPop;
  }

  // Unique top combos
  const seen = new Set();
  const topCombos = [];
  for (const e of allEvaluated.slice().sort((a, b) => b.avgScore - a.avgScore)) {
    const key = e.cardIds.slice().sort().join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    topCombos.push({
      cardIds: e.cardIds,
      names: e.cardIds.map((id) => catalog.byId.get(id)?.name || id),
      avgScore: e.avgScore,
      clearRate: e.clearRate
    });
    if (topCombos.length >= 12) break;
  }

  // Card appearance rate in top 25% vs bottom 25%
  const sortedAll = allEvaluated.slice().sort((a, b) => b.avgScore - a.avgScore);
  const qSize = Math.max(1, Math.floor(sortedAll.length * 0.25));
  const topQ = sortedAll.slice(0, qSize);
  const botQ = sortedAll.slice(-qSize);
  const countMap = (arr) => {
    const m = {};
    for (const r of arr) {
      for (const id of new Set(r.cardIds)) m[id] = (m[id] || 0) + 1;
    }
    return m;
  };
  const topCounts = countMap(topQ);
  const botCounts = countMap(botQ);
  const cardAppearance = allIds.map((id) => ({
    id,
    name: catalog.byId.get(id)?.name || id,
    rarity: catalog.byId.get(id)?.rarity || '?',
    topRate: Number(((topCounts[id] || 0) / qSize).toFixed(3)),
    bottomRate: Number(((botCounts[id] || 0) / qSize).toFixed(3)),
    delta: Number((((topCounts[id] || 0) - (botCounts[id] || 0)) / qSize).toFixed(3))
  })).sort((a, b) => b.delta - a.delta);

  return {
    mode: 'explore',
    stageIndex,
    stageCode: createRun({ seed: seedStart }).stages[stageIndex].code,
    generations,
    populationSize,
    seedsPerEval,
    history,
    topCombos,
    cardAppearance,
    anomalies: allAnomalies
  };
}

/**
 * Mode 3: Solo Card + Top Pair Synergy + 16-Modifier Stress Scan.
 */
export function runMatrixScan({
  catalog,
  stageIndex = 2,
  seedsPerEval = 2,
  seedStart = 8000,
  runPairs = true,
  pairTopK = 10,
  runModifiers = true,
  onProgress = null
}) {
  const evalSeeds = Array.from({ length: seedsPerEval }, (_, i) => seedStart + i * 53);
  const slotCards = (catalog.byKind.card || []).filter((d) => !d.isTestCard);
  const allAnomalies = [];

  const evalCards = (cardIds, modKey = null, targetStageIdx = stageIndex) => {
    let sumScore = 0;
    let clears = 0;
    let totalTriggers = 0;
    for (const s of evalSeeds) {
      const run = createRun({ seed: s, cabinet: CLASSIC_CABINET });
      run.jumpToStage(targetStageIdx);
      if (modKey) run.setStageModifier(targetStageIdx, modKey);
      run.gold = 30;
      run.equippedCards = Array.from({ length: run.cardSlotCap }, (_, i) =>
        cardIds[i] ? catalog.createInstance(cardIds[i], run.nextCardUid()) : null
      );
      const board = createBoard(CLASSIC_CABINET);
      const res = runHeadlessStage({ run, board, catalog, power: 0.6, maxSimSeconds: 120, trackPhysics: true });
      sumScore += res.score || 0;
      if (res.actualCleared) clears += 1;
      for (const id of cardIds) totalTriggers += res.cardTriggers[id] || 0;
      for (const a of res.anomalies) allAnomalies.push({ ...a, seed: s, archetypeId: 'matrix' });
    }
    return {
      avgScore: Math.round(sumScore / evalSeeds.length),
      clearRate: clears / evalSeeds.length,
      avgTriggers: Number((totalTriggers / evalSeeds.length).toFixed(2))
    };
  };

  const totalSteps = 1 + slotCards.length + (runPairs ? (pairTopK * (pairTopK - 1)) / 2 : 0) + (runModifiers ? MID_MODIFIERS.length + BOSS_HAZARDS.length : 0);
  let doneSteps = 0;
  const tickProg = (label) => {
    doneSteps += 1;
    if (onProgress) onProgress(doneSteps, totalSteps, label);
  };

  const baseline = evalCards([], null, stageIndex);
  tickProg('空槽基準');

  const soloResults = [];
  for (const def of slotCards) {
    const r = evalCards([def.id], null, stageIndex);
    soloResults.push({
      id: def.id,
      name: def.name,
      rarity: def.rarity,
      catGroup: def.catGroup,
      avgScore: r.avgScore,
      deltaVsBase: r.avgScore - baseline.avgScore,
      clearRate: r.clearRate,
      avgTriggers: r.avgTriggers
    });
    tickProg(`單卡：${def.name}`);
  }
  soloResults.sort((a, b) => b.deltaVsBase - a.deltaVsBase);

  const pairResults = [];
  if (runPairs) {
    const topCards = soloResults.slice(0, Math.min(pairTopK, soloResults.length));
    for (let i = 0; i < topCards.length; i++) {
      for (let j = i + 1; j < topCards.length; j++) {
        const a = topCards[i];
        const b = topCards[j];
        const r = evalCards([a.id, b.id], null, stageIndex);
        const pairDelta = r.avgScore - baseline.avgScore;
        const expectedSum = a.deltaVsBase + b.deltaVsBase;
        const synergy = expectedSum > 10 ? Number((pairDelta / expectedSum).toFixed(2)) : null;
        pairResults.push({
          aId: a.id,
          aName: a.name,
          bId: b.id,
          bName: b.name,
          avgScore: r.avgScore,
          pairDelta,
          expectedSum,
          synergy
        });
        tickProg(`配對：${a.name} + ${b.name}`);
      }
    }
    pairResults.sort((x, y) => (y.synergy ?? 0) - (x.synergy ?? 0) || y.pairDelta - x.pairDelta);
  }

  const modifierResults = [];
  if (runModifiers) {
    for (const m of MID_MODIFIERS) {
      const r = evalCards([], m.key, 2); // Ante 1-3 mid
      modifierResults.push({ key: m.key, name: m.name, kind: 'mid', avgScore: r.avgScore, clearRate: r.clearRate });
      tickProg(`中關干擾：${m.name}`);
    }
    for (const h of BOSS_HAZARDS) {
      const r = evalCards(['compound_chamber', 'super_fuse'], h.key, 14); // Ante 5-3 Boss with modest kit
      modifierResults.push({ key: h.key, name: h.name, kind: 'boss', avgScore: r.avgScore, clearRate: r.clearRate });
      tickProg(`Boss 干擾：${h.name}`);
    }
  }

  return {
    mode: 'matrix',
    stageIndex,
    stageCode: createRun({ seed: seedStart }).stages[stageIndex].code,
    baseline,
    soloResults,
    pairResults,
    modifierResults,
    anomalies: allAnomalies
  };
}

/**
 * Interactive 15-step text playtest session for AI-as-player runs (no screenshots needed).
 */
export function createInteractiveSession(catalog, seed = 2026) {
  const run = createRun({ seed, cabinet: CLASSIC_CABINET });
  const board = createBoard(CLASSIC_CABINET);
  let lastStageResult = null;
  let lastRewards = null;

  const ensureShop = () => {
    const key = `${run.currentStageIndex}-${run.shopGenerationId}`;
    if (run.shopGeneratedKey !== key || !run.shopOffers?.length) regenerateShopShelf(run, catalog, 'init');
  };
  ensureShop();

  const api = {
    getStateSummary() {
      const st = run.getCurrentStage();
      return {
        seed: run.seed,
        stageIndex: run.currentStageIndex,
        stageCode: st.code,
        stageType: st.type,
        target: st.target,
        modifier: st.modifier ? `${st.modifier.name} (${st.modifier.key})` : null,
        macroMode: run.macroMode,
        gold: run.gold,
        redStoneCurrency: run.redStoneCurrency,
        rewindSpring: run.rewindSpring,
        slotPotionBonus: run.slotPotionBonus.slice(),
        equipped: run.equippedCards.map((c) => (c ? `${c.name}(${c.id},${c.rarity})` : null)),
        backpack: run.backpack.map((c) => ({ uid: c.uid, id: c.id, name: c.name, kind: c.kind, rarity: c.rarity })),
        offers: run.shopOffers.map((o, i) => (o.sold ? null : { idx: i, id: o.card.id, name: o.card.name, kind: o.card.kind, rarity: o.card.rarity, price: o.card.price })),
        packs: run.shopPacks.map((p, i) => (p.sold ? null : { idx: i, name: p.name, kind: p.kind, price: p.price })),
        openPack: run.openPack ? run.openPack.choices.map((c, i) => ({ idx: i, id: c.id, name: c.name, kind: c.kind, rarity: c.rarity })) : null,
        rewards: lastRewards ? lastRewards.map((c, i) => ({ idx: i, id: c.id, name: c.name, rarity: c.rarity })) : null,
        rerollShopCost: getShopRerollCost(run.shopRerollCount),
        rerollHazardCost: st.type === 'small' ? null : getHazardRerollCost(st.type, run.hazardRerollCount),
        lastStageResult
      };
    },
    getStateText() {
      const s = api.getStateSummary();
      return [
        `[${s.stageCode} ${s.stageType}] 目標=${s.target} 干擾=${s.modifier || '無'}`,
        `資源: 金幣=${s.gold} 賢者之石=${s.redStoneCurrency} 逆時發條=${s.rewindSpring}`,
        `卡槽: ${s.equipped.map((e, i) => `${i}:${e || '空'}`).join(' | ')}`,
        `背包(${s.backpack.length}): ${s.backpack.map((c) => `${c.name}[${c.uid}]`).join(', ') || '空'}`,
        `商店單品: ${s.offers.filter(Boolean).map((o) => `[${o.idx}]${o.name}(${o.rarity},${o.price}G)`).join(' ')}`,
        `卡包: ${s.packs.filter(Boolean).map((p) => `[${p.idx}]${p.name}(${p.price}G)`).join(' ')}`,
        s.openPack ? `開包三選一: ${s.openPack.map((c) => `[${c.idx}]${c.name}(${c.rarity})`).join(' ')}` : '',
        s.rewards ? `結算獎勵三選一: ${s.rewards.map((c) => `[${c.idx}]${c.name}(${c.rarity})`).join(' ')}` : ''
      ].filter(Boolean).join('\n');
    },
    buyOffer(idx) {
      const o = run.shopOffers[idx];
      if (!o || o.sold || run.gold < o.card.price) return false;
      run.gold -= o.card.price;
      o.sold = true;
      if (o.card.kind === 'potion') return run.applyPotion(o.card) >= 0;
      if (o.card.kind === 'part') return applyPartHeadless(run, board, o.card);
      const empty = run.equippedCards.findIndex((s) => !s);
      if (empty >= 0) run.equippedCards[empty] = o.card;
      else run.addCardToBackpack(o.card);
      return true;
    },
    buyPack(idx) {
      const pk = run.shopPacks[idx];
      if (!pk || pk.sold || run.gold < pk.price) return false;
      run.gold -= pk.price;
      pk.sold = true;
      const choices = generatePackChoices(catalog, run.getShopRng(`pack-${idx}`), {
        packKind: pk.kind,
        ante: run.getCurrentStage().ante,
        cabinetId: run.cabinet?.id || 'prima_materia',
        makeUid: () => run.nextCardUid()
      });
      run.openPack = { kind: pk.kind, choices };
      return api.getStateSummary().openPack;
    },
    pickPackChoice(idx) {
      if (!run.openPack) return false;
      const c = run.openPack.choices[idx];
      run.openPack = null;
      if (!c) return false;
      if (c.kind === 'potion') return run.applyPotion(c) >= 0;
      if (c.kind === 'part') return applyPartHeadless(run, board, c);
      run.addCardToBackpack(c);
      return true;
    },
    skipPack() { run.openPack = null; return true; },
    equipFromBackpack(uid, slotIdx) { return run.equipFromBackpack(uid, slotIdx); },
    unequipSlot(slotIdx) { return run.unequipSlot(slotIdx); },
    swapSlots(a, b) { return run.swapSlots(a, b); },
    sellCard(source, key) { return source === 'slot' ? run.sellFromSlot(key) : run.sellFromBackpack(key); },
    useConsumable(uid) {
      const c = run.removeCardFromBackpack(uid);
      if (!c) return false;
      if (c.kind === 'potion') return run.applyPotion(c) >= 0;
      if (c.kind === 'part') return applyPartHeadless(run, board, c);
      run.addCardToBackpack(c);
      return false;
    },
    doAlchemy(srcA, keyA, srcB, keyB) {
      run.moveToAlchemyInput(srcA, keyA, 0);
      run.moveToAlchemyInput(srcB, keyB, 1);
      const out = run.confirmAlchemy(catalog);
      if (out) run.claimAlchemyOutputToBackpack();
      else run.returnAlchemyCardsToBackpack();
      return out ? { id: out.id, name: out.name, rarity: out.rarity } : null;
    },
    rerollShop() {
      const cost = getShopRerollCost(run.shopRerollCount);
      if (run.redStoneCurrency < cost) return false;
      run.redStoneCurrency -= cost;
      run.shopRerollCount += 1;
      regenerateShopShelf(run, catalog, `reroll-${run.shopRerollCount}`);
      return true;
    },
    rerollHazard() {
      const st = run.getCurrentStage();
      if (st.type === 'small') return false;
      const cost = getHazardRerollCost(st.type, run.hazardRerollCount);
      if (run.redStoneCurrency < cost) return false;
      run.redStoneCurrency -= cost;
      run.hazardRerollCount += 1;
      const hrng = run.getShopRng(`hz-${run.hazardRerollCount}`);
      st.modifier = st.type === 'boss'
        ? BOSS_HAZARDS[hrng.int(BOSS_HAZARDS.length)]
        : MID_MODIFIERS[hrng.int(MID_MODIFIERS.length)];
      return st.modifier;
    },
    launchStage(power = 0.55) {
      run.returnAlchemyCardsToBackpack();
      const res = runHeadlessStage({ run, board, catalog, power, maxSimSeconds: 260, trackPhysics: true });
      lastStageResult = res;
      if (res.actualCleared && run.currentStageIndex < 14) {
        lastRewards = generateSettlementRewards(catalog, run.getShopRng('reward'), {
          stageDef: run.getCurrentStage(),
          cabinetId: run.cabinet?.id || 'prima_materia',
          makeUid: () => run.nextCardUid()
        });
      } else {
        lastRewards = null;
      }
      return res;
    },
    pickSettlementReward(idx = null) {
      const res = lastStageResult;
      if (res && !res.actualCleared && run.rewindSpring > 0) {
        run.consumeRewindSpringForCurrentStage();
        lastRewards = null;
        ensureShop();
        return api.getStateText();
      }
      if (lastRewards && idx !== null && lastRewards[idx]) {
        run.addCardToBackpack(lastRewards[idx]);
      }
      const clearGold = res?.actualCleared ? (res.clearGold || 0) : 0;
      lastRewards = null;
      run.advanceToNextShop();
      run.gold += clearGold;
      ensureShop();
      return api.getStateText();
    }
  };
  return api;
}
