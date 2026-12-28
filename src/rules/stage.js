/**
 * Single-stage state machine: ready (P0) -> launch (P1) -> catalyst (P2) -> fever (P3) -> settle.
 * Pure simulation + rules controller: no DOM dependencies.
 */
import { ENGINE_EVENTS } from '../engine/events.js';
import { STEP } from '../engine/world.js';
import { TUNING } from './tuning.js';
import { createComboTracker } from './combo.js';
import { createStageEconomy } from './economy.js';
import { createElementController } from './elements.js';
import { evaluateElementInteraction } from './element_interactions.js';
import { applyBossDamage, getBaseForKind, scoreBall } from './scoring.js';
import { generateStageSlots, resolveWaveRevival, rollHighFever, waveBallCount } from './fever.js';
import { getActiveFeedBulletCard } from '../cards/catalog.js';

export function createStageController({ world, run, stageDef, hookBus, rng, onVisualEvent = null, canAdvancePhase = null }) {
  const modKey = stageDef.modifier?.key ?? null;
  const isBoss = stageDef.type === 'boss';

  // Per-stage modifiable parameters (inherits persistent run bonuses + cards mutate via ctx.params)
  const baseBonus = run.baseScoreBonus ?? { lead: 0, red_stone: 0, core: 0 };
  const params = {
    base: {
      lead: TUNING.BASE_SCORES.lead + (baseBonus.lead || 0),
      red_stone: TUNING.BASE_SCORES.red_stone + (baseBonus.red_stone || 0),
      core: TUNING.BASE_SCORES.core + (baseBonus.core || 0),
      forbidden_stone: TUNING.BASE_SCORES.forbidden_stone
    },
    slotAdd: [0, 0, 0, 0, 0],
    slotMult: [1, 1, 1, 1, 1],
    ballAdd: { lead: 0, gold: 0, red_stone: 0, core: 0, forbidden_stone: 0 },
    ballMult: { lead: 1, gold: 1, red_stone: 1, core: 1, forbidden_stone: 1 },
    comboBase: TUNING.COMBO_BASE,
    waveBase: modKey === 'cool_down' ? 1.05 : TUNING.WAVE_BASE,
    machineMult: Number((TUNING.MACHINE_MULT + (run.machineMultBonus || 0)).toFixed(4)),
    comboTimeout: TUNING.COMBO_TIMEOUT,
    resetComboEachWave: TUNING.RESET_COMBO_EACH_WAVE,
    reviveChance: 0,
    revivalStock: 0,
    furnaceGoldOut: modKey === 'gold_devourer'
      ? 0
      : modKey === 'inefficient_recipe'
        ? Math.max(1, TUNING.FURNACE_GOLD_OUT - 1)
        : TUNING.FURNACE_GOLD_OUT,
    leadBallCount: Math.max(
      1,
      TUNING.LEAD_BALL_COUNT - (modKey === 'reduced_ration' ? 3 : 0)
    ),
    furnaceModScale: modKey === 'narrow_furnace_large'
      ? 0.8
      : modKey === 'narrow_furnace'
        ? 0.9
        : 1.0,
    goldPerRedStone: modKey === 'alchemy_loss' ? 15 : TUNING.GOLD_PER_RED_STONE,
    stageRedStoneCap: modKey === 'sage_gaze' ? null : TUNING.STAGE_RED_STONE_CAP,
    mustFever: modKey === 'must_fever' || isBoss,
    doubleBurst: modKey === 'double_burst',
    cryoRun: modKey === 'cryo_run',
    sageGaze: modKey === 'sage_gaze',
    nullAlchemy: modKey === 'null_alchemy',
    rustyValve: modKey === 'rusty_valve'
  };

  // Roll sealed_slot if active
  const sealedSlotIndex = modKey === 'sealed_slot' ? rng.int(run.cardSlotCap) : -1;
  run.sealedSlotIndex = sealedSlotIndex;

  function computeCardDerived() {
    // In Buy phase before entering Play, never let an unshown sealedSlotIndex silently mute equipped cards
    const effectiveSealedIdx = run.macroMode === 'play' ? sealedSlotIndex : -1;
    const activeBullet = getActiveFeedBulletCard(run.equippedCards, effectiveSealedIdx);
    let forbiddenCount = modKey === 'forbidden_sage' ? 1 : 0;
    let hasPocket = false;
    let elemMultBonus = 0;
    for (let i = 0; i < (run.equippedCards?.length || 0); i++) {
      if (i === effectiveSealedIdx) continue;
      const c = run.equippedCards[i];
      if (!c) continue;
      if (c.id === 'forbidden_stone') forbiddenCount += 1;
      if (c.id === 'red_stone_pocket') hasPocket = true;
      if (c.id === 'element_array') elemMultBonus += c.state?.multBonus || 0;
    }
    const stoneCap = params.sageGaze
      ? null
      : (hasPocket ? 5 : TUNING.STAGE_RED_STONE_CAP);
    return {
      activeBulletCard: activeBullet,
      activeBulletKind: activeBullet?.id === 'gold_bullet'
        ? 'gold'
        : activeBullet?.id === 'heavy_lead'
          ? 'heavy_lead'
          : 'lead',
      forbiddenStoneCount: forbiddenCount,
      stoneCap,
      elemMultBonus: Number(elemMultBonus.toFixed(4))
    };
  }

  const initialCardState = computeCardDerived();
  params.stageRedStoneCap = initialCardState.stoneCap;
  params.machineMult = Number((TUNING.MACHINE_MULT + (run.machineMultBonus || 0) + initialCardState.elemMultBonus).toFixed(4));
  params.base.forbidden_stone = TUNING.BASE_SCORES.forbidden_stone + (baseBonus.red_stone || 0);

  const economy = createStageEconomy({
    goldPerRedStone: params.goldPerRedStone,
    stageRedStoneCap: params.stageRedStoneCap,
    suppressStoneProduction: initialCardState.forbiddenStoneCount > 0,
    initialStageStones: TUNING.STAGE_RED_STONE_BASE,
    maxFurnaceSpawns: TUNING.MAX_FURNACE_SPAWNS
  });

  const combo = createComboTracker(params.comboTimeout);
  const elements = createElementController();

  const boss = isBoss
    ? {
        name: run.cabinet.bossName || '黃銅鍋爐偶',
        maxHp: stageDef.target,
        hp: stageDef.target,
        armor: modKey === 'reinforced_armor' ? 2 : 1,
        maxArmor: modKey === 'reinforced_armor' ? 2 : 1,
        hpLocked: true
      }
    : null;

  // Reset board splits & valve config
  world.clearBalls();
  world.board.setAllSplits(false);
  world.board.setCompoundRange(null);
  world.setValveConfig({
    rusty: params.rustyValve,
    permanentOpen: false,
    extraOpenSeconds: 0
  });
  world.setFurnace({
    isOpen: true,
    scale: TUNING.FURNACE_SCALE_LAUNCH * params.furnaceModScale
  });

  const state = {
    stageDef,
    modKey,
    isBoss,
    phase: 'ready', // 'ready' | 'launch' | 'catalyst' | 'fever' | 'settle'
    simTime: 0,
    score: 0,
    target: stageDef.target,
    params,
    economy: economy.state,
    boss,
    sealedSlotIndex,

    // Card-derived state
    activeBulletCard: initialCardState.activeBulletCard,
    activeBulletKind: initialCardState.activeBulletKind,
    forbiddenStoneCount: initialCardState.forbiddenStoneCount,
    forbiddenRemaining: initialCardState.forbiddenStoneCount,
    splitArrayTriggered: false,
    compoundRange: null, // { startHalf, endHalf, ballCount, cardSlotIndex } | null
    compoundNextGuaranteed: false,

    // Launch state (P0 -> P1)
    launchPower: 0.5,
    leadsRemaining: params.leadBallCount,
    leadsTotal: params.leadBallCount,
    launchCooldown: 0,

    // Furnace gold spawn queue (P1)
    goldQueue: 0,
    goldSpawnCooldown: 0,
    goldFurnaceChain: 0,
    nextOutlet: 0,
    splitQueue: [], // extra balls queued if active cap reached

    // Catalyst state (P2)
    catalystTotal: 0,
    catalystRemaining: 0,
    catalystDropCooldown: 0,
    catalystFurnaceHits: 0,
    bossAllInAmount: 0,
    bossAllInFlashTimer: 0,
    catalystDisplayUnlimited: false,

    // Fever state (P3)
    wave: 0,
    highFever: false,
    highFeverProbMult: 1.0,
    highFeverSlotMult: 1.0,
    waveBallsTotal: 0,
    waveBallsRemaining: 0,
    waveBallsPocketed: 0,
    waveDropCooldown: 0,
    waveCounts: Array(10).fill(0),
    waveBurstTriggered: false,
    waveFuseRevived: false,
    fuseBurned: false,
    enteredFever: false,

    // Slot layout
    slots: null,

    // Settle grace timer
    idleTimer: 0,

    // Settlement report
    settlement: null,
    isFastForwarding: false
  };

  let tickRemainder = 0;

  function isSlotSealed(idx) {
    return state.sealedSlotIndex === idx;
  }

  function makeHookContext() {
    return {
      phase: state.phase,
      wave: state.wave,
      simTime: state.simTime,
      stageDef,
      params,
      slotPotionBonus: run.slotPotionBonus,
      highFever: state.highFever,
      highFeverSlotMult: state.highFeverSlotMult,
      lockWaveMultOne: params.cryoRun,
      economy: economy.state,
      boss: state.boss,
      score: state.score,
      gold: run.gold,
      redStoneCurrency: run.redStoneCurrency,
      addScore(delta) {
        applyScoreDelta(delta, null);
      },
      addGold(delta) {
        run.gold = Math.max(0, run.gold + delta);
      },
      addRevivalStock(delta) {
        params.revivalStock += state.highFever ? delta * 2 : delta;
      },
      addMachineMult(delta) {
        params.machineMult = Math.max(0.1, Number((params.machineMult + delta).toFixed(4)));
      },
      markFuseBurned() {
        state.fuseBurned = true;
      }
    };
  }

  function emitHook(name, payload = {}) {
    return hookBus.emit(name, { stageCode: stageDef.code, ...payload }, makeHookContext());
  }

  function emitVisual(type, payload = {}) {
    if (onVisualEvent && !state.isFastForwarding) {
      // Spread payload FIRST so the visual event `type` is never clobbered by engine event `payload.type`
      onVisualEvent({ ...payload, type });
    }
  }

  function rebuildSlots() {
    state.slots = generateStageSlots(state.phase, state.wave, world.board.slots.isSplit, rng, {
      nullAlchemy: params.nullAlchemy,
      doubleBurst: params.doubleBurst,
      cryoRun: params.cryoRun
    });
  }

  function updateFurnaceForPhase() {
    const valvesActiveInCatalyst = run.cabinet?.id === 'nigredo';
    if (state.phase === 'ready' || state.phase === 'launch') {
      world.setValvesActive(true);
      world.setFurnace({
        isOpen: true,
        scale: TUNING.FURNACE_SCALE_LAUNCH * params.furnaceModScale * elements.getFurnaceScaleMult()
      });
    } else if (state.phase === 'catalyst') {
      world.setValvesActive(valvesActiveInCatalyst);
      world.setFurnace({
        isOpen: true,
        scale: TUNING.FURNACE_SCALE_CATALYST * params.furnaceModScale * elements.getFurnaceScaleMult()
      });
    } else {
      // Standard cabinet closes furnace and hides steam valves in Phase 3
      world.setValvesActive(false);
      world.setFurnace({
        isOpen: false,
        scale: TUNING.FURNACE_SCALE_LAUNCH * params.furnaceModScale
      });
    }
  }

  function applyScoreDelta(score, slotEvent = null) {
    if (state.boss) {
      state.score += score;
      const dmgRes = applyBossDamage(score, state.boss);
      state.boss.hp = dmgRes.newHp;
      state.boss.maxHp = dmgRes.newMaxHp;
      return dmgRes;
    }
    // FB-053: General stage score floor clamped at 0
    state.score = Math.max(0, state.score + score);
    return { damage: score, newHp: 0, newMaxHp: 0, mitigatedMult: 1.0 };
  }

  function refreshP0Cards() {
    if (state.phase !== 'ready') return;
    const derived = computeCardDerived();
    state.activeBulletCard = derived.activeBulletCard;
    state.activeBulletKind = derived.activeBulletKind;
    state.forbiddenStoneCount = derived.forbiddenStoneCount;
    state.forbiddenRemaining = derived.forbiddenStoneCount;
    params.stageRedStoneCap = derived.stoneCap;
    economy.state.stageRedStoneCap = derived.stoneCap;
    economy.state.suppressStoneProduction = derived.forbiddenStoneCount > 0;
    if (derived.forbiddenStoneCount > 0) {
      economy.state.stageRedStone = 0;
      economy.state.goldForStone = 0;
    } else if (economy.state.stageRedStone < TUNING.STAGE_RED_STONE_BASE) {
      economy.state.stageRedStone = TUNING.STAGE_RED_STONE_BASE;
    }
    params.machineMult = Number((TUNING.MACHINE_MULT + (run.machineMultBonus || 0) + derived.elemMultBonus).toFixed(4));
    const bb = run.baseScoreBonus ?? { lead: 0, red_stone: 0, core: 0 };
    params.base.lead = TUNING.BASE_SCORES.lead + (bb.lead || 0);
    params.base.red_stone = TUNING.BASE_SCORES.red_stone + (bb.red_stone || 0);
    params.base.core = TUNING.BASE_SCORES.core + (bb.core || 0);
    params.base.forbidden_stone = TUNING.BASE_SCORES.forbidden_stone + (bb.red_stone || 0);
  }

  // Initialize P0 state
  updateFurnaceForPhase();
  rebuildSlots();
  emitHook('onStageStart', {
    stageType: stageDef.type,
    modifier: modKey,
    sealedSlotIndex: state.sealedSlotIndex
  });

  function startLaunch(power = 0.5) {
    if (state.phase !== 'ready') return false;
    state.launchPower = Math.max(0.05, Math.min(1, power));
    state.phase = 'launch';
    state.launchCooldown = 0;
    state.idleTimer = 0;
    tickRemainder = 0;
    fireOneLead();
    emitVisual('phaseChange', { phase: 'launch' });
    return true;
  }

  function fireOneLead() {
    if (state.leadsRemaining <= 0) return false;
    const bCard = state.activeBulletCard;
    let ball = null;
    if (bCard?.id === 'gold_bullet') {
      const base = getBaseForKind('gold', params);
      ball = world.launchLead(state.launchPower, {
        kind: 'gold',
        base,
        baseRaw: base,
        meta: { bulletId: 'gold_bullet' }
      });
    } else if (bCard?.id === 'heavy_lead') {
      const base = getBaseForKind('lead', params);
      ball = world.launchLead(state.launchPower, {
        kind: 'lead',
        base,
        baseRaw: base,
        mass: bCard.params?.mass ?? 1.5,
        meta: {
          bulletId: 'heavy_lead',
          valveExtraSeconds: bCard.params?.valveExtraSeconds ?? 1.5,
          furnaceBonusGold: bCard.params?.furnaceBonusGold ?? 2
        }
      });
    } else {
      const base = getBaseForKind('lead', params);
      ball = world.launchLead(state.launchPower, { base, baseRaw: base });
    }
    if (!ball) return false;
    state.leadsRemaining -= 1;
    state.launchCooldown = TUNING.LAUNCH_INTERVAL;
    return true;
  }

  function enterCatalyst() {
    economy.resetStoneCarry();
    combo.resetAll();
    state.goldQueue = 0;
    state.phase = 'catalyst';
    state.idleTimer = 0;
    state.catalystFurnaceHits = 0;

    let extra = 0;
    if (state.forbiddenStoneCount > 0) {
      // FB-053: Forbidden stone overrides catalyst stage completely (blocks Boss all-in red stones)
      state.bossAllInAmount = 0;
      state.bossAllInFlashTimer = 0;
      state.catalystTotal = state.forbiddenStoneCount;
      state.catalystRemaining = state.forbiddenStoneCount;
      state.forbiddenRemaining = state.forbiddenStoneCount;
      state.catalystDisplayUnlimited = state.forbiddenStoneCount > 3;
    } else {
      if (isBoss && !params.sageGaze && run.redStoneCurrency > 0) {
        extra = run.redStoneCurrency;
        run.redStoneCurrency = 0;
        state.bossAllInAmount = extra;
        state.bossAllInFlashTimer = 2.6;
        state.catalystDisplayUnlimited = true;
      } else {
        state.bossAllInAmount = 0;
        state.bossAllInFlashTimer = 0;
        state.catalystDisplayUnlimited = economy.state.stageRedStoneCap === null;
      }
      state.catalystTotal = economy.state.stageRedStone + extra;
      state.catalystRemaining = state.catalystTotal;
    }
    state.catalystDropCooldown = 0.08;

    updateFurnaceForPhase();
    rebuildSlots();
    emitVisual('phaseChange', { phase: 'catalyst', extra, forbiddenCount: state.forbiddenStoneCount });

    if (state.catalystTotal <= 0) {
      finishCatalyst();
    }
  }

  function dropOneCatalystStone() {
    if (state.catalystRemaining <= 0) return false;
    const isForb = state.forbiddenStoneCount > 0;
    const kind = isForb ? 'forbidden_stone' : 'red_stone';
    const base = getBaseForKind(kind, params);
    const ball = world.spawnTopDrop(kind, { base, baseRaw: base });
    if (!ball) return false;
    state.catalystRemaining -= 1;
    state.catalystDropCooldown = TUNING.CATALYST_DROP_INTERVAL;
    return true;
  }

  function finishCatalyst() {
    emitHook('onCatalystEnd', {
      hits: state.catalystFurnaceHits,
      total: state.catalystTotal
    });
    if (state.catalystFurnaceHits >= 1) {
      const k = state.catalystFurnaceHits - 1;
      state.highFeverProbMult = 1 + TUNING.HIGH_FEVER_PROB_MULT_STEP * k;
      enterFever();
    } else {
      enterSettle();
    }
  }

  function enterFever() {
    combo.resetAll();
    state.phase = 'fever';
    state.enteredFever = true;
    state.wave = 0;
    state.idleTimer = 0;

    // Independent 1 HP lock check: entering Phase 3 ALWAYS unlocks kill.
    if (state.boss && state.boss.hpLocked) {
      state.boss.hpLocked = false;
      emitHook('onBossBreak', { reason: 'phase_fever', armor: state.boss.armor });
      emitVisual('bossBreak', { reason: 'phase_fever', armor: state.boss.armor });
    }

    updateFurnaceForPhase();
    emitVisual('phaseChange', { phase: 'fever' });
    startNextWave();
  }

  function startNextWave() {
    state.wave += 1;
    state.idleTimer = 0;
    state.waveBurstTriggered = false;
    state.waveFuseRevived = false;
    state.waveCounts = Array(10).fill(0);

    if (params.resetComboEachWave) {
      combo.resetAll();
    }

    if (!state.highFever) {
      const hf = rollHighFever(rng, state.wave, state.highFeverProbMult);
      if (hf.triggered) {
        state.highFever = true;
        state.highFeverSlotMult = TUNING.HIGH_FEVER_SLOT_MULT;
        emitVisual('highFeverAwaken', { wave: state.wave, prob: hf.prob });
      }
    }

    state.waveBallsTotal = waveBallCount(state.wave);
    state.waveBallsRemaining = state.waveBallsTotal;
    state.waveBallsPocketed = 0;
    state.waveDropCooldown = 0.08;

    // Reset previous wave's compound chamber
    state.compoundRange = null;
    world.board.setCompoundRange(null);

    // 《分流鍊成陣》 (split_array): roll 10% * wave per unsealed equipped card until triggered
    if (!state.splitArrayTriggered) {
      for (let i = 0; i < (run.equippedCards?.length || 0); i++) {
        if (i === state.sealedSlotIndex) continue;
        const c = run.equippedCards[i];
        if (c && c.id === 'split_array') {
          const chance = Math.min(1, (c.params?.chancePerWave ?? 0.1) * state.wave);
          if (rng.next() < chance) {
            state.splitArrayTriggered = true;
            world.board.setAllSplits(true);
            emitVisual('splitArrayTrigger', { slotIndex: i, wave: state.wave });
            break;
          }
        }
      }
    }

    rebuildSlots();

    // 《大化合槽》 (compound_chamber): FB-109 only eligible when current wave can drop >= 3 core balls
    if (state.waveBallsTotal >= TUNING.COMPOUND_CHAMBER_START_BALL) {
      for (let i = 0; i < (run.equippedCards?.length || 0); i++) {
        if (i === state.sealedSlotIndex) continue;
        const c = run.equippedCards[i];
        if (!c || c.id !== 'compound_chamber') continue;
        const baseChance = c.params?.baseChance ?? TUNING.COMPOUND_CHAMBER_CHANCE;
        const width = Array.isArray(c.params?.halfWidth)
          ? (c.params.halfWidth[0] ?? TUNING.COMPOUND_CHAMBER_HALF_WIDTH)
          : (c.params?.halfWidth ?? TUNING.COMPOUND_CHAMBER_HALF_WIDTH);
        if (state.compoundNextGuaranteed || rng.next() < baseChance) {
          let s = rng.int(Math.max(1, 10 - width + 1));
          let e = Math.min(9, s + width - 1);
          // Outer expansion if boundary cuts through an unsplit group
          if (s % 2 === 1 && !state.slots.isSplit[Math.floor(s / 2)]) s -= 1;
          if (e % 2 === 0 && !state.slots.isSplit[Math.floor(e / 2)]) e += 1;
          // Burst block check (null_alchemy does NOT block)
          let blocked = false;
          for (let h = s; h <= e; h++) {
            if (state.slots.halves[h].isBurst && !state.slots.halves[h].isNullAlchemy) {
              blocked = true;
              break;
            }
          }
          if (blocked) {
            state.compoundNextGuaranteed = true;
          } else {
            state.compoundNextGuaranteed = false;
            state.compoundRange = {
              startHalf: s,
              endHalf: e,
              ballCount: 0,
              cardSlotIndex: i
            };
            world.board.setCompoundRange({ startHalf: s, endHalf: e });
            emitVisual('compoundChamberTrigger', { slotIndex: i, startHalf: s, endHalf: e, wave: state.wave });
          }
        }
        break; // At most 1 compound chamber generated per wave
      }
    }

    emitHook('onWaveStart', {
      wave: state.wave,
      balls: state.waveBallsTotal,
      highFever: state.highFever,
      burstHalves: state.slots.burstHalves
    });
    emitVisual('waveStart', { wave: state.wave, highFever: state.highFever });
  }

  function dropOneCoreBall() {
    if (state.waveBallsRemaining <= 0) return false;
    const base = getBaseForKind('core', params);
    const ball = world.spawnTopDrop('core', { base });
    if (!ball) return false;
    state.waveBallsRemaining -= 1;
    state.waveDropCooldown = TUNING.FEVER_DROP_INTERVAL;
    return true;
  }

  function computeBurstIntervals(burstHalves, isSplit) {
    if (!Array.isArray(burstHalves) || !burstHalves.length) return [];
    const seenGroups = new Set();
    const intervals = [];
    for (const h of burstHalves) {
      const g = Math.floor(h / 2);
      if (!isSplit[g]) {
        if (seenGroups.has(g)) continue;
        seenGroups.add(g);
        intervals.push([g * 2, g * 2 + 1]);
      } else {
        intervals.push([h, h]);
      }
    }
    return intervals;
  }

  function neighborHasBall(edgeHalf, isLeft, counts, isSplit) {
    const targetHalf = isLeft ? edgeHalf - 1 : edgeHalf + 1;
    if (targetHalf < 0 || targetHalf > 9) return false;
    const g = Math.floor(targetHalf / 2);
    if (!isSplit[g]) {
      return (counts[g * 2] || 0) + (counts[g * 2 + 1] || 0) > 0;
    }
    return (counts[targetHalf] || 0) > 0;
  }

  function finishWave() {
    // 《死亡鍊成》 (death_alchemy): wave completely avoided burst + balls hit both left & right neighbors
    if (!state.waveBurstTriggered && state.slots?.burstHalves?.length) {
      const intervals = computeBurstIntervals(state.slots.burstHalves, state.slots.isSplit);
      for (let i = 0; i < (run.equippedCards?.length || 0); i++) {
        if (i === state.sealedSlotIndex) continue;
        const c = run.equippedCards[i];
        if (!c || c.id !== 'death_alchemy') continue;
        let hitCount = 0;
        for (const [bStart, bEnd] of intervals) {
          if (bStart <= 0 || bEnd >= 9) continue; // corner burst cannot trigger
          const leftOk = neighborHasBall(bStart, true, state.waveCounts, state.slots.isSplit);
          const rightOk = neighborHasBall(bEnd, false, state.waveCounts, state.slots.isSplit);
          if (leftOk && rightOk) hitCount += 1;
        }
        if (hitCount > 0) {
          const perHit = c.params?.livesGain ?? 1;
          const mult = state.highFever ? TUNING.HIGH_FEVER_SLOT_MULT : 1;
          const gained = hitCount * perHit * mult;
          params.revivalStock += gained;
          emitVisual('deathAlchemyTrigger', { slotIndex: i, gained, highFever: state.highFever });
        }
      }
    }

    emitHook('onWaveEnd', {
      wave: state.wave,
      counts: state.waveCounts.slice(),
      burstTriggered: state.waveBurstTriggered
    });

    const rev = resolveWaveRevival({
      burstTriggered: state.waveBurstTriggered,
      fuseRevived: state.waveFuseRevived,
      reviveChance: params.reviveChance,
      revivalStock: params.revivalStock,
      rng
    });

    if (rev.usedRevivalStock) {
      params.revivalStock = Math.max(0, params.revivalStock - 1);
    }

    if (rev.continues) {
      startNextWave();
    } else {
      enterSettle();
    }
  }

  function enterSettle() {
    if (state.phase === 'settle') return;
    state.phase = 'settle';
    state.idleTimer = 0;
    world.clearBalls();

    const failReasons = [];
    if (isBoss) {
      if (!state.enteredFever && state.boss.hp > 0) failReasons.push('未進入鍊成狂熱');
      if (state.boss.hp > 0) failReasons.push(`Boss 尚餘 ${state.boss.hp.toLocaleString()} HP`);
    } else {
      if (state.score < state.target) {
        failReasons.push(`未達目標分 (${state.score.toLocaleString()} / ${state.target.toLocaleString()})`);
      }
      if (params.mustFever && !state.enteredFever) {
        failReasons.push('狂熱試煉：未進入鍊成狂熱');
      }
    }

    const actualCleared = failReasons.length === 0;
    const clearGold = TUNING.STAGE_CLEAR_GOLD[stageDef.type] ?? 5;

    state.settlement = {
      stageCode: stageDef.code,
      stageIndex: stageDef.index,
      stageType: stageDef.type,
      score: state.score,
      target: state.target,
      bossRemaining: state.boss ? state.boss.hp : null,
      bossMaxHp: state.boss ? state.boss.maxHp : null,
      goldEarned: economy.state.goldEarned,
      clearGold,
      rewardClaimed: false,
      currencyStonesGained: economy.state.currencyStonesGained,
      catalystHits: state.catalystFurnaceHits,
      feverWaves: state.wave,
      highFever: state.highFever,
      fuseBurned: state.fuseBurned,
      actualCleared,
      failReasons,
      // Prototype rule: always allow proceeding to next stage
      proceedAllowed: true,
      modifierName: stageDef.modifier?.name ?? null
    };

    run.recordStageResult(state.settlement);

    emitHook('onStageClear', {
      cleared: actualCleared,
      score: state.score,
      clearGold,
      proceedAllowed: true
    });
    emitVisual('stageSettle', state.settlement);
  }

  function handleEngineEvent(ev) {
    switch (ev.type) {
      case ENGINE_EVENTS.LAUNCH: {
        emitHook('onLaunch', { ballId: ev.ballId, kind: ev.kind, power: ev.power });
        emitVisual('launch', ev);
        break;
      }

      case ENGINE_EVENTS.SPAWN: {
        emitVisual('ballSpawn', ev);
        break;
      }

      case ENGINE_EVENTS.HIT: {
        if (ev.kind === 'pin') {
          let isElementActive = false;
          if (ev.element && ev.elementLevel > 0) {
            isElementActive = elements.timers[ev.element] > 0;
            const res = elements.activate(ev.element, ev.elementLevel, world.furnace.isOpen, (h, p) => emitHook(h, p));
            if (res.isNew) {
              emitVisual('elementLit', { element: ev.element, level: ev.elementLevel });
            }
            if (res.triggeredResonance) {
              // 《元素鍊成陣》 (element_array): +0.01 machine mult per resonance while equipped
              for (let i = 0; i < (run.equippedCards?.length || 0); i++) {
                if (i === state.sealedSlotIndex) continue;
                const c = run.equippedCards[i];
                if (!c || c.id !== 'element_array') continue;
                const step = c.params?.multPerResonance ?? 0.01;
                c.state = c.state || {};
                c.state.multBonus = Number(((c.state.multBonus || 0) + step).toFixed(4));
                params.machineMult = Number((params.machineMult + step).toFixed(4));
                emitVisual('elementArrayBoost', { slotIndex: i, delta: step, total: c.state.multBonus });
              }
              emitVisual('elementResonance', { furnaceOpen: res.furnaceOpen });
            }
            evaluateElementInteraction(ev.element, ev.ball, makeHookContext());
            updateFurnaceForPhase();
          }
          // Reinforced gear pin adds flightAdd (+1 / +2 / +3) per hit (additive before multiplicative!)
          if (ev.pin?.gear?.level > 0 && ev.ball) {
            const gearAdd = TUNING.GEAR_BASE_ADD[ev.pin.gear.level] ?? 0;
            if (gearAdd > 0) {
              ev.ball.flightAdd = (ev.ball.flightAdd || 0) + gearAdd;
            }
          }
          emitHook('onPinHit', {
            pinId: ev.id,
            ballId: ev.ballId,
            ballKind: ev.ballKind,
            impact: ev.impact,
            impulse: ev.impulse,
            isElementActive
          });
          emitVisual('pinHit', {
            ...ev,
            pinX: ev.pin?.x ?? ev.x,
            pinY: ev.pin?.y ?? ev.y
          });
        } else if (ev.kind === 'pad') {
          emitHook('onPadHit', {
            padId: ev.id,
            ballId: ev.ballId,
            ballKind: ev.ballKind,
            impact: ev.impact,
            impulse: ev.impulse
          });
          emitVisual('padHit', ev);
        } else if (ev.kind === 'ball' && ev.impact > 85) {
          emitVisual('ballHit', ev);
        }
        break;
      }

      case ENGINE_EVENTS.VALVE_OPEN: {
        emitHook('onValveOpen', {
          valveId: ev.valveId,
          ballId: ev.ballId,
          kind: ev.kind,
          impact: ev.impact,
          impulse: ev.impulse
        });
        emitVisual('valveOpen', ev);
        break;
      }

      case ENGINE_EVENTS.SPLIT: {
        emitHook('onBallSplit', { parentId: ev.parentId, count: ev.children.length });
        break;
      }

      case ENGINE_EVENTS.HOLE: {
        if (ev.viaValve) {
          emitHook('onValvePass', { valveId: ev.valveId, ballId: ev.ballId, kind: ev.kind });
        }
        emitHook('onFurnaceEnter', {
          ballId: ev.ballId,
          kind: ev.kind,
          viaValve: ev.viaValve
        });
        if (ev.kind === 'gold' && state.phase === 'launch') {
          state.goldFurnaceChain += 1;
        }
        emitVisual('furnaceEnter', { ...ev, chain: state.goldFurnaceChain });

        if (state.phase === 'launch') {
          const bonusGold = params.furnaceGoldOut > 0 ? (ev.ball?.meta?.furnaceBonusGold || 0) : 0;
          const req = economy.requestFurnaceSpawns(params.furnaceGoldOut + bonusGold);
          if (req.spawnCount > 0) {
            if (state.goldQueue === 0) state.goldSpawnCooldown = TUNING.FURNACE_FIRST_DELAY;
            state.goldQueue += req.spawnCount;
          }
          if (req.directGold > 0) {
            run.gold += req.directGold;
          }
          if (req.stonesProduced > 0) {
            emitVisual('stoneProduced', { count: req.stonesProduced });
          }
        } else if (state.phase === 'catalyst') {
          state.catalystFurnaceHits += 1;
          if (state.forbiddenStoneCount > 0 && ev.kind === 'forbidden_stone') {
            state.forbiddenRemaining = Math.max(0, state.forbiddenRemaining - 1);
          }
          if (state.boss && state.boss.armor > 0) {
            state.boss.armor = Math.max(0, state.boss.armor - 1);
            emitVisual('armorBreak', { armor: state.boss.armor });
            if (state.boss.armor === 0 && state.boss.hpLocked) {
              state.boss.hpLocked = false;
              emitHook('onBossBreak', { reason: 'armor_depleted', armor: 0 });
              emitVisual('bossBreak', { reason: 'armor_depleted', armor: 0 });
            }
          }
        }
        break;
      }

      case ENGINE_EVENTS.SCORE: {
        const half = state.slots.halves[ev.halfIndex];
        const inCompound = Boolean(
          state.phase === 'fever' &&
          state.compoundRange &&
          ev.halfIndex >= state.compoundRange.startHalf &&
          ev.halfIndex <= state.compoundRange.endHalf
        );
        const comboKey = inCompound ? 'compound' : ev.slotKey;
        const slotCombo = half.isNullAlchemy ? 0 : combo.hit(comboKey, state.phase);

        const res = scoreBall(ev.ball, half, {
          params,
          phase: state.phase,
          wave: state.wave,
          combo: Math.max(1, slotCombo),
          slotPotionBonus: run.slotPotionBonus,
          highFeverSlotMult: state.highFeverSlotMult,
          lockWaveMultOne: params.cryoRun
        });

        const dmgInfo = applyScoreDelta(res.score, ev);

        // Currency side-effects & forbidden_stone respawn
        if (ev.kind === 'gold' && state.phase === 'launch') {
          const econ = economy.recordGoldBallScored(half.isNullAlchemy);
          if (econ.goldDelta > 0) {
            run.gold += econ.goldDelta;
            emitVisual('goldScored', { x: ev.x, y: ev.y, count: econ.goldDelta });
          }
          if (econ.stonesProduced > 0) {
            emitVisual('stoneProduced', { count: econ.stonesProduced });
          }
        } else if (ev.kind === 'forbidden_stone' && state.phase === 'catalyst') {
          // FB-053: Forbidden stone respawns from top (even on null_alchemy) until entering furnace
          state.catalystRemaining += 1;
          state.catalystDropCooldown = Math.max(state.catalystDropCooldown, 0.35);
        } else if (ev.kind === 'red_stone' && state.phase === 'catalyst') {
          const gained = economy.recordRedStoneScored(half.isNullAlchemy);
          if (gained > 0) {
            run.redStoneCurrency += gained;
            emitVisual('currencyStoneGained', { x: ev.x, y: ev.y, count: gained });
          }
        } else if (ev.kind === 'core' && state.phase === 'fever') {
          state.waveBallsPocketed += 1;
          state.waveCounts[ev.halfIndex] += 1;
        }

        emitHook('onSlotScore', {
          ballKind: ev.kind,
          group: ev.group,
          halfIndex: ev.halfIndex,
          isSplit: ev.isSplit,
          combo: slotCombo,
          score: res.score,
          isNullAlchemy: half.isNullAlchemy,
          isBurst: half.isBurst,
          highFever: state.highFever
        });

        emitVisual('slotScore', {
          x: ev.x,
          y: ev.y,
          phase: state.phase,
          group: ev.group,
          halfIndex: ev.halfIndex,
          ballKind: ev.kind,
          score: res.score,
          damage: dmgInfo.damage,
          mitigatedMult: dmgInfo.mitigatedMult,
          combo: slotCombo,
          slotAdd: res.slotAdd,
          slotMult: res.slotMult,
          wave1Val: res.wave1Val,
          effectiveBall: res.effectiveBall,
          wave2Val: res.wave2Val,
          machineMult: res.machineMult,
          finalCardMult: res.finalCardMult,
          scoreSign: res.scoreSign,
          triggeredCardSlots: [],
          isJackpot: Boolean(half.isJackpot),
          baseSlotValue: half.baseValue,
          isNullAlchemy: half.isNullAlchemy,
          isBurst: half.isBurst,
          highFever: state.highFever
        });

        // 《大化合槽》 3rd+ ball independent bonus (fixed 300 * wave_mult * high_fever_slot_mult * machine_mult)
        if (inCompound && !half.isNullAlchemy) {
          state.compoundRange.ballCount += 1;
          if (state.compoundRange.ballCount >= TUNING.COMPOUND_CHAMBER_START_BALL) {
            const waveMult = params.cryoRun ? 1.0 : Math.pow(params.waveBase, Math.max(0, state.wave - 1));
            const bonusRaw = TUNING.COMPOUND_CHAMBER_BASE_SCORE * waveMult * state.highFeverSlotMult * params.machineMult;
            const bonusScore = Math.max(1, Math.round(bonusRaw));
            const bDmg = applyScoreDelta(bonusScore, ev);
            emitVisual('compoundBonus', {
              x: ev.x,
              y: Math.max(440, ev.y - 26),
              score: bonusScore,
              damage: bDmg.damage,
              count: state.compoundRange.ballCount,
              slotIndex: state.compoundRange.cardSlotIndex,
              highFever: state.highFever,
              isBoss: state.isBoss,
              bossMaxHp: state.boss?.maxHp || state.target
            });
          }
        }

        // Burst slot hit during fever (core ball still scores normally above!)
        if (state.phase === 'fever' && half.isBurst && !half.isNullAlchemy) {
          state.waveBurstTriggered = true;
          emitHook('onBurstHit', {
            wave: state.wave,
            halfIndex: ev.halfIndex,
            group: ev.group
          });
          // 《保險絲》 immediate left-to-right burn
          let fuseIdx = -1;
          for (let i = 0; i < (run.equippedCards?.length || 0); i++) {
            if (i === state.sealedSlotIndex) continue;
            const c = run.equippedCards[i];
            if (c && c.isFuse) { fuseIdx = i; break; }
          }
          if (fuseIdx >= 0) {
            const burnedCard = run.equippedCards[fuseIdx];
            run.equippedCards[fuseIdx] = null;
            state.fuseBurned = true;
            const revivedNow = !state.waveFuseRevived;
            state.waveFuseRevived = true;
            emitVisual('fuseBurned', {
              x: ev.x,
              y: ev.y,
              slotIndex: fuseIdx,
              cardName: burnedCard.name,
              revivedNow
            });
          } else {
            emitVisual('burstHit', { x: ev.x, y: ev.y, group: ev.group, halfIndex: ev.halfIndex });
          }
        }
        break;
      }
    }
  }

  function stepFixedTick() {
    if (state.phase === 'ready' || state.phase === 'settle') return;

    state.simTime += STEP;

    if (state.bossAllInFlashTimer > 0) {
      state.bossAllInFlashTimer = Math.max(0, state.bossAllInFlashTimer - STEP);
    }

    const hasActive = world.hasActiveBalls();
    combo.tick(STEP, state.phase);
    elements.tick(STEP, hasActive, (h, p) => emitHook(h, p));
    if (state.phase === 'launch' || state.phase === 'catalyst') {
      updateFurnaceForPhase();
    }

    // Phase-specific auto-release queues (fixed 1/240s stepping for full determinism)
    if (state.phase === 'launch') {
      if (state.leadsRemaining > 0) {
        state.launchCooldown -= STEP;
        if (state.launchCooldown <= 1e-9 && world.canLaunch()) {
          fireOneLead();
        }
      }
      if (state.goldQueue > 0 && world.getActiveCount() < TUNING.MAX_ACTIVE_BALLS) {
        state.goldSpawnCooldown -= STEP;
        if (state.goldSpawnCooldown <= 1e-9) {
          const base = getBaseForKind('gold', params);
          world.spawnFromReservoir('gold', state.nextOutlet, { base });
          state.nextOutlet = (state.nextOutlet + 1) % 3;
          state.goldQueue -= 1;
          state.goldSpawnCooldown = state.goldQueue > 0 ? TUNING.FURNACE_SPAWN_INTERVAL : 0;
        }
      }
    } else if (state.phase === 'catalyst') {
      if (state.catalystRemaining > 0) {
        state.catalystDropCooldown -= STEP;
        if (state.catalystDropCooldown <= 1e-9 && world.getActiveCount() < TUNING.MAX_ACTIVE_BALLS) {
          dropOneCatalystStone();
        }
      }
    } else if (state.phase === 'fever') {
      if (state.waveBallsRemaining > 0) {
        state.waveDropCooldown -= STEP;
        if (state.waveDropCooldown <= 1e-9 && world.getActiveCount() < TUNING.MAX_ACTIVE_BALLS) {
          dropOneCoreBall();
        }
      }
    }

    const events = world.stepFixed(1);
    for (let i = 0; i < events.length; i++) {
      handleEngineEvent(events[i]);
    }

    // Check phase end conditions once board, queues, and optional visual cascade gate settle
    const readyToAdvance = state.isFastForwarding || !canAdvancePhase || canAdvancePhase();
    if (state.phase === 'launch') {
      const done = state.leadsRemaining === 0 && state.goldQueue === 0 && !world.hasActiveBalls();
      if (done) {
        state.idleTimer += STEP;
        if (state.idleTimer + 1e-9 >= TUNING.SETTLE_GRACE_SECONDS && readyToAdvance) enterCatalyst();
      } else {
        state.idleTimer = 0;
      }
    } else if (state.phase === 'catalyst') {
      const done = state.catalystRemaining === 0 && !world.hasActiveBalls();
      if (done) {
        state.idleTimer += STEP;
        if (state.idleTimer + 1e-9 >= TUNING.SETTLE_GRACE_SECONDS && readyToAdvance) finishCatalyst();
      } else {
        state.idleTimer = 0;
      }
    } else if (state.phase === 'fever') {
      const done = state.waveBallsRemaining === 0 && !world.hasActiveBalls();
      if (done) {
        state.idleTimer += STEP;
        if (state.idleTimer + 1e-9 >= TUNING.SETTLE_GRACE_SECONDS && readyToAdvance) finishWave();
      } else {
        state.idleTimer = 0;
      }
    }
  }

  function tick(dt) {
    if (state.phase === 'ready' || state.phase === 'settle') return;

    const clampedDt = Math.min(0.05, Math.max(0, dt));
    tickRemainder += clampedDt;
    while (tickRemainder + 1e-12 >= STEP) {
      tickRemainder -= STEP;
      stepFixedTick();
      if (state.phase === 'settle' || state.phase === 'ready') {
        tickRemainder = 0;
        break;
      }
    }
  }

  function canSkipStage() {
    if (state.phase !== 'launch' && state.phase !== 'catalyst' && state.phase !== 'fever') return false;
    // Forbidden stone / sage override restricts Skip to Phase 3 only.
    if (state.forbiddenStoneCount > 0 && state.phase !== 'fever') return false;
    if (isBoss) return !state.boss.hpLocked && state.boss.hp <= 0;
    if (params.mustFever && !state.enteredFever) return false;
    return state.score >= state.target;
  }

  /**
   * Headless fast-forward simulation from any active stage phase (P1-P3) to final settlement.
   * Preserves 100% of events, hooks, scores, rewards, and fuse burns.
   */
  function fastForwardStage(maxSteps = 240 * 300) {
    if (state.phase === 'ready' || state.phase === 'settle') return false;
    state.isFastForwarding = true;
    try {
      let steps = 0;
      while (state.phase !== 'settle' && steps < maxSteps) {
        stepFixedTick();
        steps += 1;
      }
      if (state.phase !== 'settle') {
        enterSettle();
      }
    } finally {
      state.isFastForwarding = false;
    }
    if (state.phase === 'settle' && state.settlement) {
      emitVisual('stageSettle', state.settlement);
    }
    return true;
  }

  // Debug helpers
  function debugJumpPhase(targetPhase) {
    world.clearBalls();
    state.goldQueue = 0;
    state.idleTimer = 0;
    tickRemainder = 0;
    if (targetPhase === 'ready') {
      state.phase = 'ready';
      state.leadsRemaining = params.leadBallCount;
      updateFurnaceForPhase();
      rebuildSlots();
    } else if (targetPhase === 'catalyst') {
      if (economy.state.stageRedStone < 1) economy.state.stageRedStone = 1;
      enterCatalyst();
    } else if (targetPhase === 'fever') {
      state.catalystFurnaceHits = Math.max(1, state.catalystFurnaceHits);
      enterFever();
    } else if (targetPhase === 'settle') {
      enterSettle();
    }
  }

  function debugToggleHighFever() {
    state.highFever = !state.highFever;
    state.highFeverSlotMult = state.highFever ? TUNING.HIGH_FEVER_SLOT_MULT : 1.0;
    if (state.phase === 'fever') emitVisual('highFeverAwaken', { wave: state.wave, forced: true });
    return state.highFever;
  }

  return {
    state,
    params,
    world,
    economy,
    combo,
    elements,
    isSlotSealed,
    startLaunch,
    refreshP0Cards,
    tick,
    canSkipStage,
    fastForwardStage,
    canSkipFever: canSkipStage,
    fastForwardFever: fastForwardStage,
    makeHookContext,
    debugJumpPhase,
    debugToggleHighFever,
    getSnapshot: () => ({ ...state, elements: elements.getSnapshot() })
  };
}
