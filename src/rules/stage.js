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

  const economy = createStageEconomy({
    goldPerRedStone: params.goldPerRedStone,
    stageRedStoneCap: params.stageRedStoneCap,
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

  // Roll sealed_slot if active
  const sealedSlotIndex = modKey === 'sealed_slot' ? rng.int(run.cardSlotCap) : -1;
  run.sealedSlotIndex = sealedSlotIndex;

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
    state.score += score;
    if (state.boss) {
      const dmgRes = applyBossDamage(score, state.boss);
      state.boss.hp = dmgRes.newHp;
      state.boss.maxHp = dmgRes.newMaxHp;
      return dmgRes;
    }
    return { damage: score, newHp: 0, newMaxHp: 0, mitigatedMult: 1.0 };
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
    const base = getBaseForKind('lead', params);
    const ball = world.launchLead(state.launchPower, { base });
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
    if (isBoss && !params.sageGaze && run.redStoneCurrency > 0) {
      // User choice for prototype: auto all-in out-of-machine red stones on Boss stage.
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
    state.catalystDropCooldown = 0.08;

    updateFurnaceForPhase();
    rebuildSlots();
    emitVisual('phaseChange', { phase: 'catalyst', extra });

    if (state.catalystTotal <= 0) {
      finishCatalyst();
    }
  }

  function dropOneCatalystStone() {
    if (state.catalystRemaining <= 0) return false;
    const base = getBaseForKind('red_stone', params);
    const ball = world.spawnTopDrop('red_stone', { base });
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

    rebuildSlots();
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

  function finishWave() {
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
              emitVisual('elementResonance', { furnaceOpen: res.furnaceOpen });
            }
            evaluateElementInteraction(ev.element, ev.ball, makeHookContext());
            updateFurnaceForPhase();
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
          const req = economy.requestFurnaceSpawns(params.furnaceGoldOut);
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
        const comboKey = ev.slotKey;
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

        // Currency side-effects
        if (ev.kind === 'gold' && state.phase === 'launch') {
          const econ = economy.recordGoldBallScored(half.isNullAlchemy);
          if (econ.goldDelta > 0) {
            run.gold += econ.goldDelta;
            emitVisual('goldScored', { x: ev.x, y: ev.y, count: econ.goldDelta });
          }
          if (econ.stonesProduced > 0) {
            emitVisual('stoneProduced', { count: econ.stonesProduced });
          }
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

        // Burst slot hit during fever (core ball still scores normally above!)
        if (state.phase === 'fever' && half.isBurst && !half.isNullAlchemy) {
          state.waveBurstTriggered = true;
          emitHook('onBurstHit', {
            wave: state.wave,
            halfIndex: ev.halfIndex,
            group: ev.group
          });
          emitVisual('burstHit', { x: ev.x, y: ev.y, group: ev.group, halfIndex: ev.halfIndex });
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
    // Forbidden sage override restricts Skip to Phase 3 only.
    if (state.modKey === 'forbidden_sage' && state.phase !== 'fever') return false;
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
