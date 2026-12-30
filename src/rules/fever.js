/**
 * Standard fever ruleset, slot table generator (5 Wuxing groups x 2 halves = 0..9),
 * jackpot upgrade odds, burst_slot placement, and revival priority skeleton.
 * Pure module per core_rules.md §4 & §8.6.
 */
import { TUNING } from './tuning.js';

export function waveBallCount(wave) {
  if (wave >= 5) return 5;
  if (wave >= 3) return 3;
  return 1;
}

export function jackpotOdds(wave = 0) {
  const streak = Math.min(8, Math.max(0, wave));
  const big = Math.min(20, 5 + 2 * streak);
  const top = 2 + Math.floor(streak / 2);
  return { big, top };
}

export function rollJackpotValue(rng, wave = 0) {
  const { big, top } = jackpotOdds(wave);
  const n = rng.int(100);
  if (n < 80 - big) return 15;
  if (n < 100 - big) return 20;
  if (n < 100 - top) return 50;
  return 100;
}

export function rollHighFever(rng, wave, probMult = 1.0) {
  const p = Math.min(1.0, TUNING.HIGH_FEVER_QUAD_COEFF * wave * wave * probMult);
  return { prob: p, triggered: rng.next() < p };
}

function splitOrdinary(v) {
  return Math.max(1, Math.round(v / 2));
}

function pickBurstHalves(rng, isSplit, jackpotGroup, jackpotHalf, burstCount, cryoRun) {
  const selectedHalves = new Set();
  const occupiedGroups = new Set();

  function markBurst(h) {
    const g = Math.floor(h / 2);
    if (isSplit[g]) {
      selectedHalves.add(h);
    } else {
      selectedHalves.add(g * 2);
      selectedHalves.add(g * 2 + 1);
      occupiedGroups.add(g);
    }
  }

  function isOccupied(h) {
    const g = Math.floor(h / 2);
    if (isSplit[g]) return selectedHalves.has(h);
    return occupiedGroups.has(g) || selectedHalves.has(g * 2) || selectedHalves.has(g * 2 + 1);
  }

  // Build candidate halves for cryo_run (adjacent to jackpot slot)
  let preferred = [];
  if (cryoRun) {
    if (isSplit[jackpotGroup]) {
      if (jackpotHalf - 1 >= 0) preferred.push(jackpotHalf - 1);
      if (jackpotHalf + 1 <= 9) preferred.push(jackpotHalf + 1);
    } else {
      if (jackpotGroup - 1 >= 0) {
        preferred.push((jackpotGroup - 1) * 2 + 1);
        if (!isSplit[jackpotGroup - 1]) preferred.push((jackpotGroup - 1) * 2);
      }
      if (jackpotGroup + 1 <= 4) {
        preferred.push((jackpotGroup + 1) * 2);
        if (!isSplit[jackpotGroup + 1]) preferred.push((jackpotGroup + 1) * 2 + 1);
      }
    }
    preferred = Array.from(new Set(preferred));
  }

  for (let i = 0; i < burstCount; i++) {
    let pool = preferred.filter((h) => !isOccupied(h));
    if (pool.length === 0) {
      pool = [];
      for (let h = 0; h < 10; h++) {
        if (!isOccupied(h)) pool.push(h);
      }
    }
    if (pool.length === 0) break;
    const chosen = pool[rng.int(pool.length)];
    markBurst(chosen);
  }

  return selectedHalves;
}

/**
 * Generates the unified 10-half slot table for any phase.
 * Each half-slot entry describes its group (0..4), base value, jackpot flag, burst flag, and null-alchemy flag.
 */
export function generateStageSlots(phase, wave, isSplit, rng, opts = {}) {
  if (phase === 'fever' && Array.isArray(opts.goldenWaveTable) && opts.goldenWaveTable.length === 10) {
    const nullGroups = opts.nullAlchemy ? new Set([0, 4]) : new Set();
    const halves = opts.goldenWaveTable.map((val, h) => {
      const g = Math.floor(h / 2);
      return {
        halfIndex: h,
        group: g,
        baseValue: Number(val),
        isJackpot: Number(val) >= 50,
        isBurst: false,
        isNullAlchemy: nullGroups.has(g)
      };
    });
    const maxVal = Math.max(...opts.goldenWaveTable.map(Number));
    const jHalf = halves.findIndex((x) => x.baseValue === maxVal);
    return {
      phase,
      wave,
      isSplit: [true, true, true, true, true],
      groupValues: [0, 1, 2, 3, 4].map((g) => Math.max(halves[g * 2].baseValue, halves[g * 2 + 1].baseValue)),
      jackpotGroup: jHalf >= 0 ? Math.floor(jHalf / 2) : -1,
      jackpotHalf: jHalf,
      jackpotValue: maxVal,
      burstHalves: [],
      halves,
      isGoldenWave: true
    };
  }
  const splitArr = Array.isArray(isSplit) ? isSplit : [false, false, false, false, false];
  const nullGroups = opts.nullAlchemy ? new Set([0, 4]) : new Set();

  let groupValues;
  let jackpotGroup = -1;
  let jackpotValue = 0;

  if (phase === 'ready' || phase === 'launch') {
    groupValues = [1, 2, 5, 2, 1];
  } else if (phase === 'catalyst') {
    const base = [4, 6, 8, 10].map((v) => v + (rng.int(3) - 1));
    jackpotValue = rollJackpotValue(rng, 0);
    const arr = [...base, jackpotValue];
    rng.shuffle(arr);
    groupValues = arr;
    jackpotGroup = arr.findIndex((v) => v === jackpotValue);
  } else {
    const base = [3, 5, 7, 9].map((v) => v + rng.int(3));
    jackpotValue = rollJackpotValue(rng, Math.max(1, wave));
    const arr = [...base, jackpotValue];
    rng.shuffle(arr);
    groupValues = arr;
    jackpotGroup = arr.findIndex((v) => v === jackpotValue);
  }

  const halves = Array.from({ length: 10 }, (_, h) => {
    const g = Math.floor(h / 2);
    return {
      halfIndex: h,
      group: g,
      baseValue: groupValues[g],
      isJackpot: g === jackpotGroup,
      isBurst: false,
      isNullAlchemy: nullGroups.has(g)
    };
  });

  let jackpotHalf = jackpotGroup >= 0 ? jackpotGroup * 2 : -1;

  // Apply split rules for ordinary and jackpot groups.
  for (let g = 0; g < 5; g++) {
    if (!splitArr[g]) continue;
    const h0 = halves[g * 2];
    const h1 = halves[g * 2 + 1];
    if (g === jackpotGroup) {
      const side = rng.int(2);
      const otherVal = jackpotValue >= 50 ? 10 : 2;
      if (side === 0) {
        h0.baseValue = jackpotValue;
        h0.isJackpot = true;
        h1.baseValue = otherVal;
        h1.isJackpot = false;
        jackpotHalf = h0.halfIndex;
      } else {
        h0.baseValue = otherVal;
        h0.isJackpot = false;
        h1.baseValue = jackpotValue;
        h1.isJackpot = true;
        jackpotHalf = h1.halfIndex;
      }
    } else {
      const sv = splitOrdinary(groupValues[g]);
      h0.baseValue = sv;
      h1.baseValue = sv;
    }
  }

  // Burst slot placement in Phase 3 (independent from jackpot slot; may share group if split).
  let burstHalves = new Set();
  if (phase === 'fever') {
    const burstCount = opts.doubleBurst ? 2 : 1;
    burstHalves = pickBurstHalves(
      rng,
      splitArr,
      jackpotGroup,
      jackpotHalf,
      burstCount,
      Boolean(opts.cryoRun)
    );
    for (const h of burstHalves) {
      halves[h].isBurst = true;
    }
  }

  return {
    phase,
    wave,
    isSplit: splitArr.slice(),
    groupValues,
    jackpotGroup,
    jackpotHalf,
    jackpotValue,
    burstHalves: Array.from(burstHalves).sort((a, b) => a - b),
    halves
  };
}

/**
 * Revival priority skeleton (core_rules.md §4):
 * 1. Fuse cards (immediate on burst hit; handled live in stage.js)
 * 2. reviveChance (wave end)
 * 3. revivalStock (wave end, consumes 1)
 */
export function resolveWaveRevival({ burstTriggered, fuseRevived, reviveChance = 0, revivalStock = 0, rng }) {
  if (!burstTriggered) {
    return { continues: true, reason: 'safe', usedReviveChance: false, usedRevivalStock: false };
  }
  if (fuseRevived) {
    return { continues: true, reason: 'fuse', usedReviveChance: false, usedRevivalStock: false };
  }
  if (reviveChance > 0 && rng.next() < reviveChance) {
    return { continues: true, reason: 'chance', usedReviveChance: true, usedRevivalStock: false };
  }
  if (revivalStock > 0) {
    return { continues: true, reason: 'stock', usedReviveChance: false, usedRevivalStock: true };
  }
  return { continues: false, reason: 'burst', usedReviveChance: false, usedRevivalStock: false };
}
