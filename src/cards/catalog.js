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
  forbidden_stone: '🟣',
  fuse: '🧨',
  gold_bullet: '🟡',
  heavy_lead: '⚫',
  split_array: '🔱',
  compound_chamber: '🔷',
  element_array: '✨',
  death_alchemy: '💀',
  part_fire_stone: '🔥',
  part_water_stone: '💧',
  part_air_stone: '🍃',
  part_earth_stone: '⛰',
  reinforced_gear: '⚙️',
  pin_puller: '🔧',
  potion_earth: '🟤',
  potion_metal: '⚪',
  potion_water: '🔵',
  potion_wood: '🟢',
  potion_fire: '🔴'
});

const WAVE1_SET = new Set(WAVE1_CARD_IDS);

const MODIFY_CATS = new Set(['hardware', 'fuse', 'bullet']);

/**
 * Shared dynamic-stat accessor for numeric/scaling cards (FB-059 / FB-060).
 * Always returns a live stat descriptor (including 0 values like `+0.00`) so small card badges
 * and large inspection segmented sub-bars stay consistent across all scaling/numeric cards.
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
  void ctx;
  return null;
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
    params: raw.params ? structuredClone(raw.params) : {},
    cabinetWeights: raw.cabinetWeights ? { ...raw.cabinetWeights } : {},
    description: raw.description || '',
    notes: raw.notes || '',
    alchemyEncouraged: Boolean(raw.alchemyEncouraged)
  };
}

function normalizeConsumable(raw, priceTiers) {
  const kind = raw.type === 'potion' ? 'potion' : 'part';
  const price = priceTiers?.[kind]?.prices?.[raw.rarity] ?? (kind === 'potion' ? 4 : 5);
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
    params: raw.params ? structuredClone(raw.params) : {},
    cabinetWeights: raw.cabinetWeights ? { ...raw.cabinetWeights } : {},
    description: raw.description || '',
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
  for (const raw of data.cards || []) {
    if (!WAVE1_SET.has(raw.id)) continue;
    byId.set(raw.id, normalizeSlotCard(raw, priceTiers));
  }
  for (const raw of data.consumables || []) {
    if (!WAVE1_SET.has(raw.id)) continue;
    byId.set(raw.id, normalizeConsumable(raw, priceTiers));
  }

  // Keep deterministic WAVE1_CARD_IDS order
  const all = WAVE1_CARD_IDS.map((id) => byId.get(id)).filter(Boolean);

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
    const defaultState = id === 'element_array' ? { multBonus: 0 } : {};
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
      params: def.params ? structuredClone(def.params) : {},
      description: def.description,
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
    createInstance,
    serializeInstance,
    deserializeInstance
  };
}
