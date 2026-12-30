/**
 * Pure shop, booster pack, and settlement reward generator with 2-step rarity tiering (FB-054).
 * Zero DOM dependencies.
 */
import { TUNING } from '../rules/tuning.js';

export function getShopRerollCost(rerollCount = 0) {
  const m = Math.max(0, rerollCount | 0) + 2;
  return Math.floor(m / 2);
}

export function getHazardRerollCost(stageType, rerollCount = 0) {
  const m = Math.max(0, rerollCount | 0) + 2;
  if (stageType === 'boss') return Math.floor(m * 1.5);
  return m;
}

export function getTierWeights(tier = 1, minRarity = null, tierTable = null) {
  const table = Array.isArray(tierTable) && tierTable.length ? tierTable : TUNING.RARITY_TIER_WEIGHTS;
  const idx = Math.max(0, Math.min(table.length - 1, (tier | 0) - 1));
  const raw = table[idx];
  const minIdx = minRarity ? TUNING.RARITY_ORDER.indexOf(minRarity) : -1;
  return raw.map((w, i) => (i < minIdx ? 0 : w));
}

export function rollRarityForTier(rng, tier = 1, minRarity = null, tierTable = null) {
  const weights = getTierWeights(tier, minRarity, tierTable);
  const total = weights.reduce((s, w) => s + w, 0);
  if (total <= 0) {
    return minRarity || 'N';
  }
  let roll = rng.next() * total;
  for (let i = 0; i < weights.length; i++) {
    if (weights[i] <= 0) continue;
    roll -= weights[i];
    if (roll <= 0) return TUNING.RARITY_ORDER[i];
  }
  for (let i = weights.length - 1; i >= 0; i--) {
    if (weights[i] > 0) return TUNING.RARITY_ORDER[i];
  }
  return 'N';
}

function weightedPick(pool, rng, cabinetId) {
  if (!pool.length) return null;
  const weights = pool.map((c) => {
    const cw = c.cabinetWeights?.[cabinetId] ?? 1;
    const tm = c.tierWeightMult ?? 1;
    const dm = 1.0; // Wave-1 discovery mult
    return Math.max(0, cw * tm * dm);
  });
  const total = weights.reduce((s, w) => s + w, 0);
  if (total <= 0) return pool[rng.int(pool.length)];
  let roll = rng.next() * total;
  for (let i = 0; i < pool.length; i++) {
    if (weights[i] <= 0) continue;
    roll -= weights[i];
    if (roll <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}

/**
 * Two-step draw:
 * 1. Roll target rarity via Tier table (respecting minRarity).
 * 2. Pick a card from eligible pool matching target rarity (fallback downward, then upward).
 */
export function rollCardFromPool(pool, rng, {
  tier = 1,
  cabinetId = 'prima_materia',
  excludeIds = new Set(),
  minRarity = null,
  tierTable = null
} = {}) {
  const eligible = pool.filter((c) => {
    if (excludeIds.has(c.id)) return false;
    const cw = c.cabinetWeights?.[cabinetId] ?? 1;
    const tm = c.tierWeightMult ?? 1;
    return cw > 0 && tm > 0;
  });
  if (!eligible.length) return null;

  const targetRarity = rollRarityForTier(rng, tier, minRarity, tierTable);
  const targetIdx = Math.max(0, TUNING.RARITY_ORDER.indexOf(targetRarity));
  const minIdx = minRarity ? Math.max(0, TUNING.RARITY_ORDER.indexOf(minRarity)) : 0;

  let candidates = [];
  // Prefer exact rarity, then walk downward (floor at minIdx)
  for (let i = targetIdx; i >= minIdx; i--) {
    const r = TUNING.RARITY_ORDER[i];
    candidates = eligible.filter((c) => c.rarity === r);
    if (candidates.length) break;
  }
  // If still empty (e.g. minRarity higher than Wave-1 pool), walk downward below minIdx
  if (!candidates.length) {
    for (let i = minIdx - 1; i >= 0; i--) {
      const r = TUNING.RARITY_ORDER[i];
      candidates = eligible.filter((c) => c.rarity === r);
      if (candidates.length) break;
    }
  }
  // Last fallback: walk upward
  if (!candidates.length) {
    for (let i = targetIdx + 1; i < TUNING.RARITY_ORDER.length; i++) {
      const r = TUNING.RARITY_ORDER[i];
      candidates = eligible.filter((c) => c.rarity === r);
      if (candidates.length) break;
    }
  }
  if (!candidates.length) candidates = eligible;
  return weightedPick(candidates, rng, cabinetId);
}

function rollSingleCategory(rng, categoryWeights = null) {
  const w = categoryWeights || TUNING.SHOP_SINGLE_CATEGORY_WEIGHTS;
  const c = Number(w.card ?? 50);
  const p = Number(w.part ?? 30);
  const po = Number(w.potion ?? 20);
  const total = c + p + po;
  let roll = rng.next() * total;
  if (roll < c) return 'card';
  roll -= c;
  if (roll < p) return 'part';
  return 'potion';
}

export function generateShopOffers(catalog, rng, {
  ante = 1,
  cabinetId = 'prima_materia',
  makeUid = () => `s-${Math.random().toString(36).slice(2, 8)}`
} = {}) {
  const meta = catalog?.meta || {};
  const tierTable = meta.rarityTierWeights || null;
  const catWeights = meta.singleCategoryWeights || null;
  const packPrices = meta.packPrices || {};
  const excludeIds = new Set();
  const offers = [];
  for (let i = 0; i < 4; i++) {
    const cat = rollSingleCategory(rng, catWeights);
    let def = rollCardFromPool(catalog.byKind[cat] || [], rng, {
      tier: ante,
      cabinetId,
      excludeIds,
      tierTable
    });
    if (!def) {
      def = rollCardFromPool(catalog.all || [], rng, {
        tier: ante,
        cabinetId,
        excludeIds,
        tierTable
      });
    }
    if (!def) continue;
    excludeIds.add(def.id);
    offers.push({
      offerIdx: i,
      card: catalog.createInstance(def.id, makeUid()),
      sold: false
    });
  }

  const packs = [
    { key: 'pack_card', kind: 'card', name: '煉金卡包', price: packPrices.card ?? TUNING.SHOP_PACK_PRICES.card, sold: false },
    { key: 'pack_part', kind: 'part', name: '零件卡包', price: packPrices.part ?? TUNING.SHOP_PACK_PRICES.part, sold: false },
    { key: 'pack_potion', kind: 'potion', name: '藥水卡包', price: packPrices.potion ?? TUNING.SHOP_PACK_PRICES.potion, sold: false }
  ];

  return { offers, packs };
}

export function generatePackChoices(catalog, rng, {
  packKind = 'card',
  ante = 1,
  cabinetId = 'prima_materia',
  makeUid = () => `p-${Math.random().toString(36).slice(2, 8)}`
} = {}) {
  const tierTable = catalog?.meta?.rarityTierWeights || null;
  const pool = catalog.byKind[packKind] || catalog.all;
  const excludeIds = new Set();
  const choices = [];
  for (let i = 0; i < 3; i++) {
    const def = rollCardFromPool(pool, rng, {
      tier: ante,
      cabinetId,
      excludeIds,
      tierTable
    });
    if (!def) break;
    excludeIds.add(def.id);
    choices.push(catalog.createInstance(def.id, makeUid()));
  }
  return choices;
}

export function generateSettlementRewards(catalog, rng, {
  stageDef,
  cabinetId = 'prima_materia',
  makeUid = () => `r-${Math.random().toString(36).slice(2, 8)}`
} = {}) {
  const tierTable = catalog?.meta?.rarityTierWeights || null;
  const baseAnte = stageDef?.ante ?? 1;
  const isBoss = stageDef?.type === 'boss';
  const isMid = stageDef?.type === 'mid';
  const tier = isBoss ? 5 : isMid ? Math.min(5, baseAnte + 1) : baseAnte;
  const minRarity = isBoss ? 'SR' : null;

  const pool = catalog.byKind.card || [];
  const excludeIds = new Set();
  const rewards = [];
  for (let i = 0; i < 3; i++) {
    const def = rollCardFromPool(pool, rng, {
      tier,
      cabinetId,
      excludeIds,
      minRarity,
      tierTable
    });
    if (!def) break;
    excludeIds.add(def.id);
    rewards.push(catalog.createInstance(def.id, makeUid()));
  }
  return rewards;
}
