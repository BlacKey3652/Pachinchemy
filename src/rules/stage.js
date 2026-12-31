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

export function createStageController({ world, run, stageDef, hookBus, rng, onVisualEvent = null, canAdvancePhase = null, paramOverrides = null }) {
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

  // Optional experimental overrides (null in live game; used by playtest-lab A/B experiments)
  if (paramOverrides && typeof paramOverrides === 'object') {
    if (typeof paramOverrides.resetComboEachWave === 'boolean') {
      params.resetComboEachWave = paramOverrides.resetComboEachWave;
    }
    if (paramOverrides.comboTimeout === null || paramOverrides.comboTimeout === Infinity) {
      params.comboTimeout = null;
    } else if (Number.isFinite(paramOverrides.comboTimeout) && paramOverrides.comboTimeout >= 0) {
      params.comboTimeout = paramOverrides.comboTimeout;
    }
    if (Number.isFinite(paramOverrides.comboBase) && paramOverrides.comboBase >= 1) {
      params.comboBase = paramOverrides.comboBase;
    }
    if (Number.isFinite(paramOverrides.waveBase) && paramOverrides.waveBase >= 1 && modKey !== 'cool_down') {
      params.waveBase = paramOverrides.waveBase;
    }
  }

  // Roll sealed_slot if active
  const sealedSlotIndex = modKey === 'sealed_slot' ? rng.int(run.cardSlotCap) : -1;
  run.sealedSlotIndex = sealedSlotIndex;

  function computeCardDerived() {
    // In Buy phase before entering Play, never let an unshown sealedSlotIndex silently mute equipped cards
    const effectiveSealedIdx = run.macroMode === 'play' ? sealedSlotIndex : -1;
    const activeBullet = getActiveFeedBulletCard(run.equippedCards, effectiveSealedIdx);
    let forbiddenCount = modKey === 'forbidden_sage' ? 1 : 0;
    let bestCap = TUNING.STAGE_RED_STONE_CAP;
    let elemMultBonus = 0;
    let goldReserveMult = 0;
    let superFuseMult = 0;
    let valveExtraSeconds = 0;
    let valvePermanentOpen = false;
    for (let i = 0; i < (run.equippedCards?.length || 0); i++) {
      if (i === effectiveSealedIdx) continue;
      const c = run.equippedCards[i];
      if (!c) continue;
      if (c.id === 'forbidden_stone') forbiddenCount += 1;
      if (c.id.startsWith('red_stone_pocket')) {
        const cap = c.params && 'stageStoneCap' in c.params ? c.params.stageStoneCap : 5;
        if (cap === null || cap === undefined) bestCap = null;
        else if (bestCap !== null && cap > bestCap) bestCap = cap;
      }
      if (c.id === 'element_array') elemMultBonus += Number(c.state?.multBonus || 0);
      if (c.id === 'gold_reserve') {
        const step = Number(c.params?.goldStep || 10);
        const per = Number(c.params?.multPerStep || 0.02);
        goldReserveMult += Math.floor(Math.max(0, run.gold) / step) * per;
      }
      if (c.id === 'super_fuse') {
        superFuseMult += Number(c.params?.multBonus ?? 0.5);
      }
      if (c.id.startsWith('valve_artisan')) {
        if (c.params?.permanentOpen) valvePermanentOpen = true;
        else valveExtraSeconds += Number(c.params?.extraOpenSeconds || 0);
      }
    }
    const stoneCap = params.sageGaze ? null : bestCap;
    const bulletKindMap = {
      gold_bullet: 'gold',
      heavy_lead: 'heavy_lead',
      ice_bullet: 'ice_bullet',
      flame_bullet: 'flame_bullet',
      flint_bullet: 'flint_bullet',
      steam_bullet: 'steam_bullet',
      forged_bullet: 'forged_bullet'
    };
    return {
      activeBulletCard: activeBullet,
      activeBulletKind: activeBullet ? (bulletKindMap[activeBullet.id] ?? 'lead') : 'lead',
      forbiddenStoneCount: forbiddenCount,
      stoneCap,
      elemMultBonus: Number(elemMultBonus.toFixed(4)),
      goldReserveMult: Number(goldReserveMult.toFixed(4)),
      superFuseMult: Number(superFuseMult.toFixed(4)),
      valveExtraSeconds,
      valvePermanentOpen
    };
  }

  function resetDeathAlchemyRevives() {
    for (const c of run.equippedCards || []) {
      if (c && c.id === 'death_alchemy') {
        c.state = c.state || {};
        c.state.savedRevives = 0;
      }
    }
    for (const c of run.backpack || []) {
      if (c && c.id === 'death_alchemy') {
        c.state = c.state || {};
        c.state.savedRevives = 0;
      }
    }
  }

  resetDeathAlchemyRevives();

  const initialCardState = computeCardDerived();
  params.stageRedStoneCap = initialCardState.stoneCap;
  params.machineMult = Number((TUNING.MACHINE_MULT + (run.machineMultBonus || 0) + initialCardState.elemMultBonus + initialCardState.goldReserveMult + initialCardState.superFuseMult).toFixed(4));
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

  // Reset board splits, apply permanentSlotSplits & stageSteamJets, and configure valves
  world.clearBalls();
  world.steamJetMaxBounces = TUNING.STEAM_JET_MAX_BOUNCES;
  world.steamJetSpeeds = TUNING.STEAM_JET_SPEEDS;
  world.steamJetSpeed = TUNING.STEAM_JET_SPEED;
  world.board.setAllSplits(false);
  if (Array.isArray(run.permanentSlotSplits)) {
    for (let g = 0; g < 5; g++) {
      if (run.permanentSlotSplits[g]) world.board.setSlotSplit(g, true);
    }
  }
  if (Array.isArray(run.stageSteamJets)) {
    world.board.setSteamJets(run.stageSteamJets);
  } else {
    world.board.clearSteamJets();
  }
  world.board.setCompoundRange(null);
  world.setValveConfig({
    rusty: params.rustyValve,
    permanentOpen: initialCardState.valvePermanentOpen,
    extraOpenSeconds: initialCardState.valveExtraSeconds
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
    goldenWaveActive: false,
    goldenWaveTable: null,
    goldenWaveBalls: 5,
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
    waveSlotCounts: {},
    waveBurstTriggered: false,
    waveFuseRevived: false,
    waveFuseSlotIndices: [],
    waveReviveReason: '',
    pendingNextWave: false,
    debugSameSlotQueue: [],
    debugSameSlotCooldown: 0,
    luckyStoneSlotIndex: -1,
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
        syncDynamicGoldMult();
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
      cryoRun: params.cryoRun,
      goldenWaveTable: state.goldenWaveActive ? state.goldenWaveTable : null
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

  function syncDynamicGoldMult() {
    const derived = computeCardDerived();
    params.machineMult = Number((TUNING.MACHINE_MULT + (run.machineMultBonus || 0) + derived.elemMultBonus + derived.goldReserveMult + derived.superFuseMult).toFixed(4));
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
    params.machineMult = Number((TUNING.MACHINE_MULT + (run.machineMultBonus || 0) + derived.elemMultBonus + derived.goldReserveMult + derived.superFuseMult).toFixed(4));
    world.setValveConfig({
      rusty: params.rustyValve,
      permanentOpen: derived.valvePermanentOpen,
      extraOpenSeconds: derived.valveExtraSeconds
    });
    if (Array.isArray(run.stageSteamJets)) {
      world.board.setSteamJets(run.stageSteamJets);
    }
    const bb = run.baseScoreBonus ?? { lead: 0, red_stone: 0, core: 0 };
    params.base.lead = TUNING.BASE_SCORES.lead + (bb.lead || 0);
    params.base.red_stone = TUNING.BASE_SCORES.red_stone + (bb.red_stone || 0);
    params.base.core = TUNING.BASE_SCORES.core + (bb.core || 0);
    params.base.forbidden_stone = TUNING.BASE_SCORES.forbidden_stone + (bb.red_stone || 0);
  }

  // 《幸運之石》 (lucky_stone / _t2 / _t3): roll on P0 init when forbiddenStoneCount === 0
  if (initialCardState.forbiddenStoneCount === 0) {
    for (let i = 0; i < (run.equippedCards?.length || 0); i++) {
      if (i === sealedSlotIndex) continue;
      const c = run.equippedCards[i];
      if (!c || !c.id.startsWith('lucky_stone')) continue;
      const chance = Array.isArray(c.params?.triggerChance)
        ? Number(c.params.triggerChance[0] ?? 0.1)
        : Number(c.params?.triggerChance ?? 0.1);
      if (rng.next() < chance) {
        const targetStones = Number(c.params?.startStageStones ?? 3);
        const capped = economy.state.stageRedStoneCap !== null
          ? Math.min(economy.state.stageRedStoneCap, targetStones)
          : targetStones;
        if (economy.state.stageRedStone < capped) {
          economy.state.stageRedStone = capped;
        }
        state.luckyStoneSlotIndex = i;
        emitVisual('luckyStoneTrigger', { slotIndex: i, stones: economy.state.stageRedStone, cardName: c.name });
        break;
      }
    }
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
        furnaceGoldBase: params.furnaceGoldOut,
        furnaceGoldAdd: 0,
        meta: { bulletId: 'gold_bullet' }
      });
    } else if (bCard?.id === 'heavy_lead') {
      const base = getBaseForKind('lead', params);
      const bonusGold = bCard.params?.furnaceBonusGold ?? 2;
      ball = world.launchLead(state.launchPower, {
        kind: 'lead',
        r: bCard.params?.radius ?? TUNING.HEAVY_LEAD_RADIUS,
        base,
        baseRaw: base,
        mass: bCard.params?.mass ?? 1.5,
        bounceMult: bCard.params?.bounceMult ?? TUNING.HEAVY_LEAD_BOUNCE_MULT,
        furnaceGoldBase: params.furnaceGoldOut,
        furnaceGoldAdd: bonusGold,
        meta: {
          bulletId: 'heavy_lead',
          valveExtraSeconds: bCard.params?.valveExtraSeconds ?? 1.5,
          furnaceBonusGold: bonusGold
        }
      });
    } else if (bCard?.id === 'flame_bullet') {
      const base = getBaseForKind('lead', params);
      ball = world.launchLead(state.launchPower, {
        kind: 'lead',
        base,
        baseRaw: base,
        tempMult: bCard.params?.tempMult ?? 3,
        furnaceGoldBase: params.furnaceGoldOut,
        furnaceGoldAdd: 0,
        meta: { bulletId: 'flame_bullet' }
      });
    } else if (bCard?.id === 'ice_bullet') {
      const base = getBaseForKind('lead', params);
      ball = world.launchLead(state.launchPower, {
        kind: 'lead',
        base,
        baseRaw: base,
        furnaceGoldBase: params.furnaceGoldOut,
        furnaceGoldAdd: 0,
        meta: {
          bulletId: 'ice_bullet',
          iceStage: 0,
          splitChance1: bCard.params?.splitChance1 ?? 0.25,
          splitChance2: bCard.params?.splitChance2 ?? 0.1
        }
      });
    } else if (bCard?.id === 'flint_bullet') {
      const base = getBaseForKind('lead', params);
      ball = world.launchLead(state.launchPower, {
        kind: 'lead',
        base,
        baseRaw: base,
        tempMult: 1,
        furnaceGoldBase: params.furnaceGoldOut,
        furnaceGoldAdd: 0,
        meta: {
          bulletId: 'flint_bullet',
          flintState: 'unlit',
          flintHits: 0,
          flintTimer: 0,
          igniteHits: bCard.params?.igniteHits ?? 4,
          burnSeconds: bCard.params?.burnSeconds ?? 3,
          litMult: bCard.params?.litMult ?? 3,
          extinguishedMult: bCard.params?.extinguishedMult ?? 0.5
        }
      });
    } else if (bCard?.id === 'steam_bullet') {
      const base = getBaseForKind('lead', params);
      ball = world.launchLead(state.launchPower, {
        kind: 'lead',
        base,
        baseRaw: base,
        tempMult: bCard.params?.tempMult ?? 3,
        furnaceGoldBase: params.furnaceGoldOut,
        furnaceGoldAdd: 0,
        jet: {
          active: false,
          delay: bCard.params?.jetDelay ?? 1,
          duration: bCard.params?.jetDuration ?? 2,
          accel: bCard.params?.jetAccel ?? 1350,
          followSpin: true
        },
        meta: { bulletId: 'steam_bullet' }
      });
    } else if (bCard?.id === 'forged_bullet') {
      const base = getBaseForKind('lead', params);
      ball = world.launchLead(state.launchPower, {
        kind: 'lead',
        base,
        baseRaw: base,
        furnaceGoldBase: params.furnaceGoldOut,
        furnaceGoldAdd: 0,
        meta: {
          bulletId: 'forged_bullet',
          minImpact: bCard.params?.minImpact ?? 120,
          impactScale: bCard.params?.impactScale ?? 1400,
          maxHitMult: bCard.params?.maxHitMult ?? 1.2
        }
      });
    } else {
      const base = getBaseForKind('lead', params);
      ball = world.launchLead(state.launchPower, {
        base,
        baseRaw: base,
        furnaceGoldBase: params.furnaceGoldOut,
        furnaceGoldAdd: 0
      });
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
    state.waveFuseSlotIndices = [];
    state.waveCounts = Array(10).fill(0);
    state.waveSlotCounts = {};
    state.debugSameSlotQueue = [];
    state.debugSameSlotCooldown = 0;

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

    // Reset previous wave's compound chamber & golden wave table
    state.compoundRange = null;
    state.goldenWaveActive = false;
    state.goldenWaveTable = null;
    world.board.setCompoundRange(null);

    // 《分流鍊成陣》 / 《黃金鍊成陣》: roll 10% * wave per unsealed equipped card until triggered
    if (!state.splitArrayTriggered && !world.board.slots.isSplit.every(Boolean)) {
      for (let i = 0; i < (run.equippedCards?.length || 0); i++) {
        if (i === state.sealedSlotIndex) continue;
        const c = run.equippedCards[i];
        if (!c || (c.id !== 'split_array' && c.id !== 'advanced_split_array')) continue;
        const chance = Math.min(1, (c.params?.chancePerWave ?? 0.1) * state.wave);
        if (rng.next() < chance) {
          state.splitArrayTriggered = true;
          world.board.setAllSplits(true);
          if (c.id === 'advanced_split_array') {
            state.goldenWaveActive = true;
            state.goldenWaveTable = Array.isArray(c.params?.goldenTable) && c.params.goldenTable.length === 10
              ? c.params.goldenTable.slice()
              : [10, 20, 30, 50, 100, 100, 50, 30, 20, 10];
            state.goldenWaveBalls = Number(c.params?.goldenBalls ?? 5);
            state.waveBallsTotal = state.goldenWaveBalls;
            state.waveBallsRemaining = state.goldenWaveBalls;
            emitVisual('goldenArrayTrigger', {
              slotIndex: i,
              wave: state.wave,
              highFever: state.highFever,
              cardName: c.name
            });
          } else {
            emitVisual('splitArrayTrigger', { slotIndex: i, wave: state.wave });
          }
          break;
        }
      }
    }

    rebuildSlots();

    // 《大化合槽》 (compound_chamber / _t2 / _t3): FB-109 only eligible when current wave can drop >= 3 core balls
    if (state.waveBallsTotal >= TUNING.COMPOUND_CHAMBER_START_BALL) {
      for (let i = 0; i < (run.equippedCards?.length || 0); i++) {
        if (i === state.sealedSlotIndex) continue;
        const c = run.equippedCards[i];
        if (!c || !c.id.startsWith('compound_chamber')) continue;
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
    // Each equipped unsealed death_alchemy card stores its own independent `card.state.savedRevives`.
    // FB-126: Batch all triggered cards into ONE deathAlchemyTrigger event so all cards jump together with 1 major banner.
    let emittedWaveEndMajor = false;
    if (!state.waveBurstTriggered && state.slots?.burstHalves?.length) {
      const intervals = computeBurstIntervals(state.slots.burstHalves, state.slots.isSplit);
      const deathTriggers = [];
      let totalGained = 0;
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
          c.state = c.state || {};
          c.state.savedRevives = Math.max(0, Math.floor(Number(c.state.savedRevives || 0))) + gained;
          totalGained += gained;
          deathTriggers.push({ slotIndex: i, gained, totalSaved: c.state.savedRevives });
        }
      }
      if (deathTriggers.length > 0) {
        emittedWaveEndMajor = true;
        emitVisual('deathAlchemyTrigger', {
          slotIndices: deathTriggers.map((t) => t.slotIndex),
          slotIndex: deathTriggers[0].slotIndex,
          triggers: deathTriggers,
          gained: totalGained,
          totalSaved: deathTriggers[0].totalSaved,
          highFever: state.highFever
        });
      }
    }

    emitHook('onWaveEnd', {
      wave: state.wave,
      counts: state.waveCounts.slice(),
      burstTriggered: state.waveBurstTriggered
    });

    // FB-114 Model A revival resolution:
    // 1. If burst was absorbed by fuse(s) mid-wave -> reveal ONE wave-end major banner
    // 2. Otherwise evaluate non-fuse cards strictly left-to-right (death_alchemy savedRevives)
    // 3. Fallback to hook-based reviveChance / revivalStock
    let continues = true;
    let reviveLabel = '';
    let reviveSource = 'safe';
    let reviveSlotIdx = -1;

    if (state.waveBurstTriggered) {
      if (state.waveFuseRevived) {
        continues = true;
        reviveSource = 'fuse';
        reviveLabel = state.waveReviveReason || '保險絲';
      } else {
        let revivedByCard = false;
        for (let i = 0; i < (run.equippedCards?.length || 0); i++) {
          if (i === state.sealedSlotIndex) continue;
          const c = run.equippedCards[i];
          if (!c) continue;
          if (c.id === 'death_alchemy' && Number(c.state?.savedRevives || 0) > 0) {
            c.state.savedRevives = Math.max(0, Math.floor(Number(c.state.savedRevives)) - 1);
            revivedByCard = true;
            reviveSource = 'death_alchemy';
            reviveLabel = c.name || '死亡鍊成';
            reviveSlotIdx = i;
            break;
          }
        }
        if (revivedByCard) {
          continues = true;
        } else {
          const rev = resolveWaveRevival({
            burstTriggered: true,
            fuseRevived: false,
            reviveChance: params.reviveChance,
            revivalStock: params.revivalStock,
            rng
          });
          if (rev.usedRevivalStock) {
            params.revivalStock = Math.max(0, params.revivalStock - 1);
          }
          continues = rev.continues;
          reviveSource = rev.reason;
          reviveLabel = rev.reason === 'chance' ? '機率復活' : rev.reason === 'stock' ? '復活庫存' : '';
        }
      }
    }

    if (continues && state.waveBurstTriggered) {
      emittedWaveEndMajor = true;
      const reviveSlotIndices = reviveSource === 'fuse'
        ? state.waveFuseSlotIndices.filter((idx) => Boolean(run.equippedCards?.[idx]))
        : reviveSlotIdx >= 0
          ? [reviveSlotIdx]
          : [];
      emitVisual('waveRevived', {
        source: reviveSource,
        label: reviveLabel,
        slotIndex: reviveSlotIndices[0] ?? reviveSlotIdx,
        slotIndices: reviveSlotIndices,
        wave: state.wave
      });
    }

    if (continues) {
      // FB-119: Hold next wave slot rebuild & drop until wave-end major banner finishes
      if (emittedWaveEndMajor && !state.isFastForwarding && typeof onVisualEvent === 'function' && typeof canAdvancePhase === 'function') {
        state.pendingNextWave = true;
      } else {
        startNextWave();
      }
    } else {
      enterSettle();
    }
  }

  function enterSettle() {
    if (state.phase === 'settle') return;
    state.phase = 'settle';
    state.idleTimer = 0;
    world.clearBalls();
    resetDeathAlchemyRevives();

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
        const hitBall = ev.ball;
        // 《蒸氣彈》: start 1s delay after first field hit
        if (hitBall && hitBall.phase === 'field' && hitBall.jet && hitBall.jet.active === false) {
          hitBall.jet.active = true;
        }
        // 《鍛造彈》: triggers on field hits against pin, rail, divider, valveGuard, ball (excludes pad & shooter lane)
        if (
          hitBall &&
          hitBall.phase === 'field' &&
          hitBall.meta?.bulletId === 'forged_bullet' &&
          ev.kind !== 'pad'
        ) {
          const minImp = Number(hitBall.meta.minImpact ?? 120);
          const scale = Number(hitBall.meta.impactScale ?? 1400);
          const maxMult = Number(hitBall.meta.maxHitMult ?? 1.2);
          if ((ev.impact || 0) > minImp) {
            const hitMult = 1 + Math.min(maxMult - 1, (ev.impact - minImp) / scale);
            hitBall.baseRaw = Number(hitBall.baseRaw ?? hitBall.base ?? 1) * hitMult;
            hitBall.base = hitBall.baseRaw;
            emitVisual('forgedBoost', {
              x: ev.x,
              y: ev.y,
              impact: ev.impact,
              mult: hitMult,
              totalBase: hitBall.baseRaw
            });
          }
        }
        // 《打火石》: pin/pad hits increment ignite counter; ball-to-ball ignition rules
        if (hitBall && hitBall.meta?.bulletId === 'flint_bullet') {
          const burnSec = Number(hitBall.meta.burnSeconds ?? 3);
          const litMult = Number(hitBall.meta.litMult ?? 3);
          if (ev.kind === 'ball' && ev.otherBall?.meta?.bulletId === 'flint_bullet') {
            const a = hitBall;
            const b = ev.otherBall;
            const aState = a.meta.flintState || 'unlit';
            const bState = b.meta.flintState || 'unlit';
            if (aState === 'unlit' && bState === 'unlit') {
              a.meta.flintState = 'lit'; a.meta.flintTimer = burnSec; a.tempMult = litMult;
              b.meta.flintState = 'lit'; b.meta.flintTimer = burnSec; b.tempMult = litMult;
              emitVisual('flintIgnite', { x: ev.x, y: ev.y, both: true });
            } else if (aState === 'lit' && bState === 'unlit') {
              // ONLY unlit ignites; lit ball does NOT reset timer
              b.meta.flintState = 'lit'; b.meta.flintTimer = burnSec; b.tempMult = litMult;
              emitVisual('flintIgnite', { x: b.x, y: b.y });
            } else if (aState === 'unlit' && bState === 'lit') {
              a.meta.flintState = 'lit'; a.meta.flintTimer = burnSec; a.tempMult = litMult;
              emitVisual('flintIgnite', { x: a.x, y: a.y });
            } else if (aState === 'lit' && bState === 'lit') {
              // Both lit -> BOTH reset 3s timer
              a.meta.flintTimer = burnSec;
              b.meta.flintTimer = burnSec;
              emitVisual('flintIgnite', { x: ev.x, y: ev.y, reset: true });
            }
          } else if ((ev.kind === 'pin' || ev.kind === 'pad') && (hitBall.meta.flintState || 'unlit') === 'unlit') {
            hitBall.meta.flintHits = (hitBall.meta.flintHits || 0) + 1;
            if (hitBall.meta.flintHits >= Number(hitBall.meta.igniteHits ?? 4)) {
              hitBall.meta.flintState = 'lit';
              hitBall.meta.flintTimer = burnSec;
              hitBall.tempMult = litMult;
              emitVisual('flintIgnite', { x: hitBall.x, y: hitBall.y });
            }
          }
        }
        // 《冰彈》: split on field pin/pad hits (iceStage 0 -> 25%, 1 -> 10%)
        if (
          hitBall &&
          hitBall.phase === 'field' &&
          hitBall.meta?.bulletId === 'ice_bullet' &&
          (ev.kind === 'pin' || ev.kind === 'pad')
        ) {
          const stage = Number(hitBall.meta.iceStage || 0);
          if (stage < 2) {
            const chance = stage === 0
              ? Number(hitBall.meta.splitChance1 ?? 0.25)
              : Number(hitBall.meta.splitChance2 ?? 0.1);
            if (rng.next() < chance) {
              const bIdx = world.balls.indexOf(hitBall);
              if (bIdx >= 0) {
                world.balls.splice(bIdx, 1);
                const nextStage = stage + 1;
                if (world.getActiveCount() + 2 <= TUNING.MAX_ACTIVE_BALLS) {
                  world.splitBall(hitBall, {
                    spreadRad: 0.24,
                    meta: { iceStage: nextStage }
                  });
                } else {
                  // Defer children via splitQueue if active ball cap is reached (FB-135 unified furnace gold split)
                  const hasParentGold = hitBall.furnaceGoldBase !== null && hitBall.furnaceGoldBase !== undefined;
                  const parentGoldTotal = hasParentGold ? Number(hitBall.furnaceGoldBase) + Number(hitBall.furnaceGoldAdd || 0) : 0;
                  const childGoldBase = hasParentGold ? (parentGoldTotal > 0 ? Math.ceil(parentGoldTotal / 2) : 0) : null;
                  state.splitQueue.push({
                    kind: hitBall.kind,
                    r: hitBall.r,
                    x: hitBall.x,
                    y: hitBall.y,
                    vx: hitBall.vx * 0.9,
                    vy: hitBall.vy,
                    baseRaw: ((hitBall.baseRaw ?? hitBall.base ?? 1) + (hitBall.flightAdd ?? 0)) * 0.5,
                    mass: Math.max(0.25, (hitBall.mass || 1) * 0.5),
                    bounceMult: hitBall.bounceMult ?? 1.0,
                    furnaceGoldBase: childGoldBase,
                    furnaceGoldAdd: 0,
                    meta: { ...hitBall.meta, iceStage: nextStage }
                  });
                  state.splitQueue.push({
                    kind: hitBall.kind,
                    r: hitBall.r,
                    x: hitBall.x,
                    y: hitBall.y,
                    vx: hitBall.vx * 1.1,
                    vy: hitBall.vy,
                    baseRaw: ((hitBall.baseRaw ?? hitBall.base ?? 1) + (hitBall.flightAdd ?? 0)) * 0.5,
                    mass: Math.max(0.25, (hitBall.mass || 1) * 0.5),
                    bounceMult: hitBall.bounceMult ?? 1.0,
                    furnaceGoldBase: childGoldBase,
                    furnaceGoldAdd: 0,
                    meta: { ...hitBall.meta, iceStage: nextStage }
                  });
                }
                emitVisual('iceSplit', { x: hitBall.x, y: hitBall.y, iceStage: nextStage });
              }
            }
          }
        }

        if (ev.kind === 'pin') {
          let isElementActive = false;
          if (ev.element && ev.elementLevel > 0) {
            isElementActive = elements.timers[ev.element] > 0;
            const res = elements.activate(ev.element, ev.elementLevel, world.furnace.isOpen, (h, p) => emitHook(h, p));
            if (res.isNew) {
              emitVisual('elementLit', { element: ev.element, level: ev.elementLevel });
            }
            if (res.triggeredResonance) {
              // 《元素鍊成陣》 (element_array): +0.02 machine mult per resonance while equipped
              for (let i = 0; i < (run.equippedCards?.length || 0); i++) {
                if (i === state.sealedSlotIndex) continue;
                const c = run.equippedCards[i];
                if (!c || c.id !== 'element_array') continue;
                const step = c.params?.multPerResonance ?? 0.02;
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

      case ENGINE_EVENTS.STEAM_JET: {
        emitVisual('steamJet', ev);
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
          let expectedGold = 0;
          if (modKey === 'gold_devourer' || params.furnaceGoldOut <= 0) {
            expectedGold = 0;
          } else {
            const gBase = ev.ball?.furnaceGoldBase !== null && ev.ball?.furnaceGoldBase !== undefined
              ? Number(ev.ball.furnaceGoldBase)
              : params.furnaceGoldOut;
            const gAdd = Number(ev.ball?.furnaceGoldAdd || 0);
            expectedGold = Math.max(1, Math.round(gBase + gAdd));
          }
          const req = economy.requestFurnaceSpawns(expectedGold);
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
            syncDynamicGoldMult();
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

        // 《大化合槽》 3rd+ ball independent bonus (fixed 150 * wave_mult * high_fever_slot_mult * machine_mult)
        if (inCompound && !half.isNullAlchemy) {
          state.compoundRange.ballCount += 1;
          if (state.compoundRange.ballCount >= TUNING.COMPOUND_CHAMBER_START_BALL) {
            const ccCard = run.equippedCards?.[state.compoundRange.cardSlotIndex];
            const baseScore = Number(ccCard?.params?.bonusBaseScore ?? TUNING.COMPOUND_CHAMBER_BASE_SCORE);
            const waveMult = params.cryoRun ? 1.0 : Math.pow(params.waveBase, Math.max(0, state.wave - 1));
            const bonusRaw = baseScore * waveMult * state.highFeverSlotMult * params.machineMult;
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

        // 《高純度鍊成》 / 《完美鍊成》: 3rd+ core ball in same safe slot (excludes burst & null_alchemy)
        if (state.phase === 'fever' && ev.kind === 'core' && !half.isBurst && !half.isNullAlchemy) {
          const k = (state.waveSlotCounts[ev.slotKey] || 0) + 1;
          state.waveSlotCounts[ev.slotKey] = k;
          if (k >= TUNING.HIGH_PURITY_START_BALL) {
            const waveMult = params.cryoRun ? 1.0 : Math.pow(params.waveBase, Math.max(0, state.wave - 1));
            const purityScore = Math.max(1, Math.round(res.effectiveSlotValue * res.effectiveBall * k * waveMult * params.machineMult));
            let cardOrderIndex = 0;
            for (let i = 0; i < (run.equippedCards?.length || 0); i++) {
              if (i === state.sealedSlotIndex) continue;
              const c = run.equippedCards[i];
              if (!c) continue;
              if (c.id === 'high_purity_alchemy') {
                const pDmg = applyScoreDelta(purityScore, ev);
                emitVisual('highPurityBonus', {
                  x: ev.x,
                  y: Math.max(438, ev.y - 28),
                  score: purityScore,
                  damage: pDmg.damage,
                  count: k,
                  slotIndex: i,
                  cardName: c.name,
                  highFever: state.highFever,
                  isBoss: state.isBoss,
                  bossMaxHp: state.boss?.maxHp || state.target,
                  orderIndex: cardOrderIndex++
                });
              } else if (c.id === 'perfect_alchemy') {
                const perfectIdx = Number(c.params?.perfectBallIndex ?? TUNING.PERFECT_ALCHEMY_BALL_INDEX);
                if (k === perfectIdx) {
                  const flatBase = Number(c.params?.flatBonus ?? TUNING.PERFECT_ALCHEMY_FLAT_BONUS);
                  const flatScore = Math.max(1, Math.round(flatBase * waveMult * state.highFeverSlotMult * params.machineMult));
                  const totalScore = purityScore + flatScore;
                  const tDmg = applyScoreDelta(totalScore, ev);
                  emitVisual('perfectAlchemyBonus', {
                    x: ev.x,
                    y: Math.max(438, ev.y - 28),
                    purityScore,
                    flatScore,
                    score: totalScore,
                    damage: tDmg.damage,
                    count: k,
                    slotIndex: i,
                    cardName: c.name,
                    highFever: state.highFever,
                    isBoss: state.isBoss,
                    bossMaxHp: state.boss?.maxHp || state.target,
                    orderIndex: cardOrderIndex++
                  });
                } else {
                  const pDmg = applyScoreDelta(purityScore, ev);
                  emitVisual('highPurityBonus', {
                    x: ev.x,
                    y: Math.max(438, ev.y - 28),
                    score: purityScore,
                    damage: pDmg.damage,
                    count: k,
                    slotIndex: i,
                    cardName: c.name,
                    highFever: state.highFever,
                    isBoss: state.isBoss,
                    bossMaxHp: state.boss?.maxHp || state.target,
                    orderIndex: cardOrderIndex++
                  });
                }
              }
            }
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
          // 《保險絲》 / 《高級保險絲》 / 《超導保險絲》 immediate left-to-right durability absorption
          // FB-114 Model A: mid-wave emits ONLY toast + slot flash/update (no major banner until wave end)
          let fuseIdx = -1;
          for (let i = 0; i < (run.equippedCards?.length || 0); i++) {
            if (i === state.sealedSlotIndex) continue;
            const c = run.equippedCards[i];
            if (c && c.isFuse) { fuseIdx = i; break; }
          }
          if (fuseIdx >= 0) {
            const fuseCard = run.equippedCards[fuseIdx];
            if (!state.waveFuseSlotIndices.includes(fuseIdx)) {
              state.waveFuseSlotIndices.push(fuseIdx);
            }
            let broken = true;
            if (fuseCard.id === 'advanced_fuse' || fuseCard.id === 'super_fuse') {
              const defChances = fuseCard.id === 'super_fuse'
                ? [0.25, 0.5, 0.75, 1]
                : [0.2, 0.4, 0.6, 0.8, 1];
              const chances = Array.isArray(fuseCard.params?.breakChances) && fuseCard.params.breakChances.length
                ? fuseCard.params.breakChances
                : defChances;
              fuseCard.state = fuseCard.state || {};
              const uses = Math.max(0, Math.floor(Number(fuseCard.state.uses || 0))) + 1;
              fuseCard.state.uses = uses;
              const chance = chances[Math.min(uses - 1, chances.length - 1)];
              broken = rng.next() < chance;
            }
            if (broken) {
              run.equippedCards[fuseIdx] = null;
              state.fuseBurned = true;
              if (fuseCard.id === 'super_fuse') syncDynamicGoldMult();
            }
            const revivedNow = !state.waveFuseRevived;
            state.waveFuseRevived = true;
            if (!state.waveReviveReason) state.waveReviveReason = fuseCard.name || '保險絲';
            emitVisual('fuseDamaged', {
              x: ev.x,
              y: ev.y,
              slotIndex: fuseIdx,
              cardName: fuseCard.name,
              broken,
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
          world.spawnFromReservoir('gold', state.nextOutlet, {
            base,
            furnaceGoldBase: params.furnaceGoldOut,
            furnaceGoldAdd: 0
          });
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
      if (state.debugSameSlotQueue.length > 0) {
        state.debugSameSlotCooldown -= STEP;
        if (state.debugSameSlotCooldown <= 1e-9 && world.getActiveCount() < TUNING.MAX_ACTIVE_BALLS) {
          const item = state.debugSameSlotQueue.shift();
          world.createBall('core', item.x, item.y, 0, 115, {
            base: getBaseForKind('core', params),
            phase: 'field'
          });
          state.debugSameSlotCooldown = 0.42;
        }
      }
    }

    // Drain splitQueue when active ball count is under cap
    while (state.splitQueue.length > 0 && world.getActiveCount() < TUNING.MAX_ACTIVE_BALLS) {
      const sq = state.splitQueue.shift();
      world.createBall(sq.kind, sq.x, sq.y, sq.vx, sq.vy, {
        r: sq.r,
        phase: 'field',
        base: sq.baseRaw,
        baseRaw: sq.baseRaw,
        flightAdd: 0,
        mass: sq.mass,
        bounceMult: sq.bounceMult ?? 1.0,
        furnaceGoldBase: sq.furnaceGoldBase ?? null,
        furnaceGoldAdd: sq.furnaceGoldAdd ?? 0,
        meta: sq.meta
      });
    }

    const events = world.stepFixed(1);
    for (let i = 0; i < events.length; i++) {
      handleEngineEvent(events[i]);
    }
    // Emit one-shot SFX when a steam_bullet begins jetting (FB-122)
    for (let i = 0; i < world.balls.length; i++) {
      const b = world.balls[i];
      if (b.meta?.bulletId === 'steam_bullet' && b.jet?.activeNow && !b.jet.soundEmitted) {
        b.jet.soundEmitted = true;
        emitVisual('steamBulletJet', { x: b.x, y: b.y });
      }
    }

    // Check phase end conditions once board, queues, and optional visual cascade gate settle
    const readyToAdvance = state.isFastForwarding || !canAdvancePhase || canAdvancePhase();
    if (state.phase === 'launch') {
      const done = state.leadsRemaining === 0 && state.goldQueue === 0 && state.splitQueue.length === 0 && !world.hasActiveBalls();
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
      if (state.pendingNextWave) {
        if (readyToAdvance) {
          state.pendingNextWave = false;
          startNextWave();
        }
        return;
      }
      const done = state.waveBallsRemaining === 0 && state.debugSameSlotQueue.length === 0 && !world.hasActiveBalls();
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

  function debugDropSameSlotBalls(count = 5) {
    if (state.phase !== 'fever') {
      state.catalystFurnaceHits = Math.max(1, state.catalystFurnaceHits);
      enterFever();
    }
    world.clearBalls();
    state.waveBallsRemaining = 0;
    state.waveSlotCounts = {};
    state.waveBallsTotal = Math.max(state.waveBallsTotal, count);
    state.idleTimer = 0;
    const jets = world.board.slots.steamJets || [];
    let targetHalf = -1;
    // Prefer a safe slot without steam jet
    for (let h = 0; h < 10; h++) {
      const half = state.slots.halves[h];
      if (!half.isBurst && !half.isNullAlchemy && !jets[h]) {
        targetHalf = h;
        break;
      }
    }
    if (targetHalf < 0) {
      for (let h = 0; h < 10; h++) {
        const half = state.slots.halves[h];
        if (!half.isBurst && !half.isNullAlchemy) {
          targetHalf = h;
          break;
        }
      }
    }
    if (targetHalf < 0) targetHalf = 0;
    const grp = Math.floor(targetHalf / 2);
    const cx = state.slots.isSplit[grp]
      ? world.board.slots.halfBounds[targetHalf].cx
      : world.board.slots.groupBounds[grp].cx;
    const dropY = world.board.slots.pocketTriggerY - 48;
    state.debugSameSlotQueue = Array.from({ length: count }, () => ({ x: cx, y: dropY }));
    state.debugSameSlotCooldown = 0.04;
    return { halfIndex: targetHalf, x: cx, count };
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
    syncDynamicGoldMult,
    tick,
    canSkipStage,
    fastForwardStage,
    canSkipFever: canSkipStage,
    fastForwardFever: fastForwardStage,
    makeHookContext,
    debugJumpPhase,
    debugToggleHighFever,
    debugDropSameSlotBalls,
    getSnapshot: () => ({ ...state, elements: elements.getSnapshot() })
  };
}
