/**
 * Wave-1 20-card catalog loader backed by single source of truth `data/cards.json`.
 * Pure module: no DOM dependencies (uses fetch on JSON URL).
 */
import { CardRegistry } from './registry.js';

export const WAVE1_CARD_IDS = Object.freeze([
  // 9 slot alchemy cards
  'red_stone_pocket',
  'forbidden_stone',
  'fuse',
  'gold_bullet',
  'heavy_lead',
  'split_array',
  'compound_chamber',
  'element_array',
  'death_alchemy',
  // 6 permanent alchemy parts
  'part_fire_stone',
  'part_water_stone',
  'part_air_stone',
  'part_earth_stone',
  'reinforced_gear',
  'pin_puller',
  // 5 permanent Wuxing alchemy potions
  'potion_earth',
  'potion_metal',
  'potion_water',
  'potion_wood',
  'potion_fire'
]);

export const CARD_EMOJI_MAP = Object.freeze({
  red_stone_pocket: '👛',
  red_stone_pocket_t2: '👛',
  red_stone_pocket_t3: '👛',
  valve_artisan: '🔩',
  valve_artisan_t2: '🔩',
  valve_artisan_t3: '🔩',
  gold_reserve: '💰',
  forbidden_stone: '🟣',
  fuse: '🧨',
  advanced_fuse: '🔋',
  super_fuse: '⚡',
  gold_bullet: '🟡',
  heavy_lead: '⚫',
  ice_bullet: '🧊',
  flame_bullet: '🔥',
  flint_bullet: '🪨',
  steam_bullet: '💨',
  forged_bullet: '🔨',
  lucky_stone: '🍀',
  lucky_stone_t2: '🍀',
  lucky_stone_t3: '🍀',
  split_array: '🔱',
  advanced_split_array: '👑',
  compound_chamber: '🔷',
  compound_chamber_t2: '🔷',
  compound_chamber_t3: '🔷',
  element_array: '✨',
  death_alchemy: '💀',
  high_purity_alchemy: '💎',
  perfect_alchemy: '🌟',
  part_fire_stone: '🔥',
  part_water_stone: '💧',
  part_air_stone: '🍃',
  part_earth_stone: '⛰',
  reinforced_gear: '⚙️',
  pin_puller: '🔧',
  split_divider: '🧱',
  steam_jet: '♨️',
  potion_earth: '🟤',
  potion_metal: '⚪',
  potion_water: '🔵',
  potion_wood: '🟢',
  potion_fire: '🔴'
});

export const FOIL_TEST_CARDS = Object.freeze(
  (() => {
    const rarities = ['N', 'R', 'SR', 'UR', 'LR'];
    const cats = [
      { key: 'mod', kind: 'card', catGroup: 'modify', catLabel: '機台改造', label: '改造測試', icon: '🛠', duration: null },
      { key: 'array', kind: 'card', catGroup: 'array', catLabel: '鍊成陣', label: '陣法測試', icon: '✦', duration: null },
      { key: 'part', kind: 'part', catGroup: 'part', catLabel: '煉金零件', label: '零件測試', icon: '⚙', duration: 'permanent' },
      { key: 'potion', kind: 'potion', catGroup: 'potion', catLabel: '煉金藥水', label: '藥水測試', icon: '🧪', duration: 'permanent' }
    ];
    const list = [];
    for (const c of cats) {
      for (const r of rarities) {
        list.push(Object.freeze({
          id: `test_${c.key}_${r}`,
          kind: c.kind,
          name: `${c.label} ${r}`,
          rarity: r,
          icon: c.icon,
          catGroup: c.catGroup,
          catLabel: c.catLabel,
          duration: c.duration,
          price: 0,
          sellValue: 0,
          isBullet: false,
          isFuse: false,
          isScaling: false,
          isTestCard: true,
          params: {},
          cabinetWeights: {},
          description: `【閃卡測試專用】\n展示品類「${c.catLabel}」動態印花與「${r}」階雙向閃卡質感。\n不會出現在商店、卡包或過關獎勵中，亦無實際消耗效果。`,
          notes: 'FB-099 showcase test card',
          alchemyEncouraged: false
        }));
      }
    }
    return list;
  })()
);

const IMPLEMENTED_STATUSES = new Set(['implemented', 'implemented_modified']);

const MODIFY_CATS = new Set(['hardware', 'fuse', 'bullet']);

/**
 * Shared dynamic-stat accessor for numeric/scaling cards (FB-059 / FB-060 / FB-114).
 * Returns null when a card has no visible dynamic stat (e.g. death_alchemy with 0 savedRevives).
 */
export function getCardDynamicStat(card, ctx = null) {
  if (!card) return null;
  if (card.id === 'element_array') {
    const val = Number(card.state?.multBonus || 0);
    const formatted = `+${val.toFixed(2)}`;
    return {
      key: 'multBonus',
      label: '目前倍率',
      value: val,
      badgeText: formatted,
      subText: `目前倍率 ${formatted}`
    };
  }
  if (card.id === 'gold_reserve') {
    const step = Number(card.params?.goldStep || 10);
    const per = Number(card.params?.multPerStep || 0.02);
    const gold = Number(ctx?.run?.gold ?? card.state?.lastGold ?? 0);
    const val = Math.floor(Math.max(0, gold) / step) * per;
    const formatted = `+${val.toFixed(2)}`;
    return {
      key: 'goldReserveMult',
      label: '目前倍率',
      value: val,
      badgeText: formatted,
      subText: `目前倍率 ${formatted}`
    };
  }
  if (card.id === 'death_alchemy') {
    const saved = Math.max(0, Math.floor(Number(card.state?.savedRevives || 0)));
    if (saved <= 0) return null;
    return {
      key: 'savedRevives',
      label: '復活庫存',
      value: saved,
      badgeText: `${saved}`,
      subText: `復活庫存 ${saved}`
    };
  }
  if (card.id === 'advanced_fuse' || card.id === 'super_fuse') {
    const defaultChances = card.id === 'super_fuse'
      ? [0.25, 0.5, 0.75, 1]
      : [0.2, 0.4, 0.6, 0.8, 1];
    const chances = Array.isArray(card.params?.breakChances) && card.params.breakChances.length
      ? card.params.breakChances
      : defaultChances;
    const uses = Math.max(0, Math.floor(Number(card.state?.uses || 0)));
    const remainingSteps = Math.max(0, chances.length - uses);
    const durabilityRatio = remainingSteps / chances.length;
    const pct = `${Math.round(durabilityRatio * 100)}%`;
    return {
      key: 'durability',
      label: '耐久度',
      value: durabilityRatio,
      badgeText: pct,
      subText: `耐久度 ${pct}`
    };
  }
  return null;
}

export function isSlotTargetPart(partId) {
  return partId === 'split_divider' || partId === 'steam_jet';
}

export function getValidSlotsForPart(partId, board, maxSteamJets = 6) {
  if (!board || !board.slots) return [];
  if (partId === 'split_divider') {
    const bounds = board.slots.groupBounds || [];
    const isSplit = board.slots.isSplit || [];
    return bounds
      .filter((g) => !isSplit[g.group])
      .map((g) => ({ type: 'mainGroup', index: g.group, x0: g.left, x1: g.right, cx: g.cx }));
  }
  if (partId === 'steam_jet') {
    const bounds = board.slots.halfBounds || [];
    const jets = board.slots.steamJets || [];
    if (jets.filter(Boolean).length >= maxSteamJets) return [];
    return bounds
      .filter((h) => !jets[h.halfIndex])
      .map((h) => ({ type: 'halfSlot', index: h.halfIndex, x0: h.left, x1: h.right, cx: h.cx }));
  }
  return [];
}

export function getActiveFeedBulletCard(equippedCards, sealedSlotIndex = -1) {
  if (!Array.isArray(equippedCards)) return null;
  let active = null;
  for (let i = 0; i < equippedCards.length; i++) {
    if (i === sealedSlotIndex) continue;
    const c = equippedCards[i];
    if (c && c.isBullet) active = c;
  }
  return active;
}

/**
 * Returns legal target pins for a Wave-1 alchemy part per finalized Q3 rules:
 * - Element stones: only regular copper pins (element === null) or same-element pins with level < 3.
 * - Reinforced gear: any pin with (gear?.level ?? 0) < 3 (coexists with elements).
 * - Pin puller: any existing pin.
 */
export function getValidPinsForPart(partId, pins) {
  if (!Array.isArray(pins) || !pins.length) return [];
  if (partId === 'pin_puller') return pins.slice();
  if (partId === 'reinforced_gear') {
    return pins.filter((p) => (p.gear?.level ?? 0) < 3);
  }
  const elMap = {
    part_fire_stone: 'fire',
    part_water_stone: 'water',
    part_air_stone: 'air',
    part_earth_stone: 'earth'
  };
  const el = elMap[partId];
  if (!el) return [];
  return pins.filter((p) => p.element === null || (p.element === el && (p.level || 0) < 3));
}

function normalizeSlotCard(raw, priceTiers) {
  const isModify = MODIFY_CATS.has(raw.category);
  const price = priceTiers?.card?.prices?.[raw.rarity] ?? 8;
  const rawDescription = raw.description || '';
  return {
    id: raw.id,
    kind: 'card',
    name: raw.name,
    rarity: raw.rarity,
    icon: CARD_EMOJI_MAP[raw.id] ?? '🃏',
    catGroup: isModify ? 'modify' : 'array',
    catLabel: isModify ? '機台改造' : '鍊成陣',
    duration: null,
    price,
    sellValue: Math.floor(price * 0.5),
    isBullet: Boolean(raw.isBullet),
    isFuse: Boolean(raw.isFuse),
    isScaling: Boolean(raw.isScaling),
    hasMultiTier: Boolean(raw.hasMultiTier),
    prevCardId: raw.prevCardId || null,
    nextCardId: raw.nextCardId || null,
    tierWeightMult: raw.tierWeightMult !== undefined && raw.tierWeightMult !== null ? Number(raw.tierWeightMult) : 1,
    dynamicStat: raw.dynamicStat ? structuredClone(raw.dynamicStat) : null,
    params: raw.params ? structuredClone(raw.params) : {},
    cabinetWeights: raw.cabinetWeights ? { ...raw.cabinetWeights } : {},
    description: raw.cardText || rawDescription,
    rawDescription,
    notes: raw.notes || '',
    alchemyEncouraged: Boolean(raw.alchemyEncouraged)
  };
}

function normalizeConsumable(raw, priceTiers) {
  const kind = raw.type === 'potion' ? 'potion' : 'part';
  const price = priceTiers?.[kind]?.prices?.[raw.rarity] ?? (kind === 'potion' ? 4 : 5);
  const rawDescription = raw.description || '';
  return {
    id: raw.id,
    kind,
    name: raw.name,
    rarity: raw.rarity,
    icon: CARD_EMOJI_MAP[raw.id] ?? (kind === 'potion' ? '⚗' : '🧰'),
    catGroup: kind,
    catLabel: kind === 'potion' ? '煉金藥水' : '煉金零件',
    duration: raw.duration || 'permanent',
    price,
    sellValue: Math.floor(price * 0.5),
    isBullet: false,
    isFuse: false,
    isScaling: false,
    hasMultiTier: Boolean(raw.hasMultiTier),
    prevCardId: raw.prevCardId || null,
    nextCardId: raw.nextCardId || null,
    tierWeightMult: raw.tierWeightMult !== undefined && raw.tierWeightMult !== null ? Number(raw.tierWeightMult) : 1,
    dynamicStat: raw.dynamicStat ? structuredClone(raw.dynamicStat) : null,
    params: raw.params ? structuredClone(raw.params) : {},
    cabinetWeights: raw.cabinetWeights ? { ...raw.cabinetWeights } : {},
    description: raw.cardText || rawDescription,
    rawDescription,
    notes: raw.notes || '',
    alchemyEncouraged: Boolean(raw.alchemyEncouraged)
  };
}

export async function loadCardCatalog(jsonUrl = null) {
  const url = jsonUrl ?? new URL('../../data/cards.json', import.meta.url);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load card catalog (${res.status}) from ${url}`);
  }
  const data = await res.json();
  const priceTiers = data?.meta?.priceTiers ?? {};

  const byId = new Map();
  const all = [];
  for (const raw of data.cards || []) {
    if (!IMPLEMENTED_STATUSES.has(raw.status)) continue;
    const def = normalizeSlotCard(raw, priceTiers);
    byId.set(def.id, def);
    all.push(def);
  }
  for (const raw of data.consumables || []) {
    if (!IMPLEMENTED_STATUSES.has(raw.status)) continue;
    const def = normalizeConsumable(raw, priceTiers);
    byId.set(def.id, def);
    all.push(def);
  }

  // Build refinementMap: cardId -> nextCardId (only when both are implemented)
  const refinementMap = {};
  for (const def of all) {
    if (def.nextCardId && byId.has(def.nextCardId)) {
      refinementMap[def.id] = def.nextCardId;
    }
  }

  // Build meta object for shop & alchemy bench
  const packPrices = {};
  if (data?.meta?.packPrices) {
    for (const [k, v] of Object.entries(data.meta.packPrices)) {
      packPrices[k] = typeof v === 'number' ? v : Number(v?.price ?? 12);
    }
  }
  const rarityTierWeights = Array.isArray(data?.meta?.rarityTierWeights)
    ? data.meta.rarityTierWeights.map((row) => {
        if (Array.isArray(row)) return row.slice();
        const w = row?.weights || {};
        return ['N', 'R', 'SR', 'UR', 'LR'].map((r) => Number(w[r] ?? 0));
      })
    : null;
  const singleCategoryWeights = data?.meta?.singleCategoryWeights
    ? { ...data.meta.singleCategoryWeights }
    : null;
  const recipes = Array.isArray(data?.recipes)
    ? data.recipes.filter((r) => r && Array.isArray(r.inputs) && r.inputs.length === 2 && byId.has(r.output))
    : [];
  const meta = {
    packPrices,
    rarityTierWeights,
    singleCategoryWeights,
    recipes,
    refinementMap
  };

  // Register FB-099 showcase test cards in byId only so createInstance/deserializeInstance work
  for (const tdef of FOIL_TEST_CARDS) {
    byId.set(tdef.id, tdef);
  }

  CardRegistry.clear();
  for (const def of all) {
    CardRegistry.register(def);
  }

  const byKind = {
    card: all.filter((d) => d.kind === 'card'),
    part: all.filter((d) => d.kind === 'part'),
    potion: all.filter((d) => d.kind === 'potion')
  };

  function createInstance(
    id,
    uid = `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    savedState = null,
    acquiredSeq = 0
  ) {
    const def = byId.get(id);
    if (!def) return null;
    const defaultState =
      id === 'element_array' ? { multBonus: 0 }
      : id === 'death_alchemy' ? { savedRevives: 0 }
      : (id === 'advanced_fuse' || id === 'super_fuse') ? { uses: 0 }
      : {};
    return {
      uid,
      id: def.id,
      kind: def.kind,
      name: def.name,
      rarity: def.rarity,
      icon: def.icon,
      catGroup: def.catGroup,
      catLabel: def.catLabel,
      duration: def.duration,
      price: def.price,
      sellValue: def.sellValue,
      isBullet: def.isBullet,
      isFuse: def.isFuse,
      isScaling: def.isScaling,
      isTestCard: Boolean(def.isTestCard),
      hasMultiTier: Boolean(def.hasMultiTier),
      prevCardId: def.prevCardId || null,
      nextCardId: def.nextCardId || null,
      tierWeightMult: def.tierWeightMult ?? 1,
      dynamicStat: def.dynamicStat ? structuredClone(def.dynamicStat) : null,
      params: def.params ? structuredClone(def.params) : {},
      description: def.description,
      rawDescription: def.rawDescription || def.description,
      state: savedState ? { ...defaultState, ...savedState } : { ...defaultState },
      acquiredSeq: Number.isFinite(acquiredSeq) ? acquiredSeq : 0
    };
  }

  function serializeInstance(inst) {
    if (!inst) return null;
    return {
      uid: inst.uid,
      id: inst.id,
      state: inst.state ? { ...inst.state } : {},
      acquiredSeq: inst.acquiredSeq || 0
    };
  }

  function deserializeInstance(raw) {
    if (!raw || !raw.id) return null;
    return createInstance(raw.id, raw.uid, raw.state || null, raw.acquiredSeq || 0);
  }

  return {
    all,
    byId,
    byKind,
    meta,
    testShowcaseCards: FOIL_TEST_CARDS,
    createInstance,
    serializeInstance,
    deserializeInstance
  };
}
