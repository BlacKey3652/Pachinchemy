/**
 * Gold, in-machine red stone (stage_red_stone), and out-of-machine red stone currency rules.
 * Pure module per core_rules.md §3.2.
 */
import { TUNING } from './tuning.js';

export function createStageEconomy(options = {}) {
  const goldPerRedStone = options.goldPerRedStone ?? TUNING.GOLD_PER_RED_STONE;
  const stageRedStoneCap = options.stageRedStoneCap === undefined ? TUNING.STAGE_RED_STONE_CAP : options.stageRedStoneCap; // null = unlimited
  const suppressStoneProduction = Boolean(options.suppressStoneProduction);
  const initialStageStones = suppressStoneProduction
    ? 0
    : (options.initialStageStones ?? TUNING.STAGE_RED_STONE_BASE);
  const maxFurnaceSpawns = options.maxFurnaceSpawns ?? TUNING.MAX_FURNACE_SPAWNS;

  const state = {
    goldEarned: 0,
    goldForStone: 0,
    goldPerRedStone,
    stageRedStone: stageRedStoneCap === null ? initialStageStones : Math.min(stageRedStoneCap, initialStageStones),
    stageRedStoneCap,
    suppressStoneProduction,
    furnaceSpawns: 0,
    maxFurnaceSpawns,
    currencyStonesGained: 0
  };

  function addGoldProgress(amount = 1) {
    let producedStones = 0;
    if (amount <= 0) return producedStones;
    state.goldEarned += amount;

    if (state.suppressStoneProduction) {
      return 0;
    }

    for (let i = 0; i < amount; i++) {
      state.goldForStone += 1;
      if (state.goldForStone >= state.goldPerRedStone) {
        state.goldForStone -= state.goldPerRedStone;
        if (state.stageRedStoneCap === null || state.stageRedStone < state.stageRedStoneCap) {
          state.stageRedStone += 1;
          producedStones += 1;
        }
      }
    }
    // When already at cap, drop any excess carry progress cleanly (no overflow buffer).
    if (state.stageRedStoneCap !== null && state.stageRedStone >= state.stageRedStoneCap) {
      state.goldForStone = 0;
    }
    return producedStones;
  }

  function recordGoldBallScored(isNullAlchemy = false) {
    if (isNullAlchemy) return { goldDelta: 0, stonesProduced: 0 };
    const stonesProduced = addGoldProgress(1);
    return { goldDelta: 1, stonesProduced };
  }

  /**
   * Handles furnace spawn budget cap (500 gold balls per stage per FB-136).
   * Once capped, grants direct gold & red stone progress for the expected spawnCount.
   */
  function requestFurnaceSpawns(expectedCount) {
    if (expectedCount <= 0) {
      return { spawnCount: 0, directGold: 0, stonesProduced: 0 };
    }
    const remaining = Math.max(0, state.maxFurnaceSpawns - state.furnaceSpawns);
    const spawnCount = Math.min(remaining, expectedCount);
    const overflow = expectedCount - spawnCount;
    state.furnaceSpawns += spawnCount;

    let stonesProduced = 0;
    if (overflow > 0) {
      stonesProduced = addGoldProgress(overflow);
    }
    return { spawnCount, directGold: overflow, stonesProduced };
  }

  function recordRedStoneScored(isNullAlchemy = false) {
    if (isNullAlchemy) return 0;
    state.currencyStonesGained += 1;
    return 1;
  }

  function resetStoneCarry() {
    state.goldForStone = 0;
  }

  return {
    state,
    recordGoldBallScored,
    requestFurnaceSpawns,
    recordRedStoneScored,
    resetStoneCarry
  };
}
