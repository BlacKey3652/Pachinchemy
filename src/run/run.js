/**
 * Single 15-stage run state manager (Ante 1-5: small-small-mid x4 + small-small-boss).
 * Pre-rolls mid modifiers (all 9 active including forbidden_sage) and final Boss hazard on run start.
 */
import { createRng, normalizeSeed } from '../engine/rng.js';
import { CLASSIC_CABINET } from '../cabinets/classic.js';
import { createEmptySlots } from '../cards/registry.js';
import { TUNING } from '../rules/tuning.js';
import { getModifierByKey, pickBossHazard, pickMidModifier } from '../rules/modifiers.js';

export const BACKPACK_SORT_MODES = Object.freeze(['kind', 'rarity', 'acquired']);
const BP_GROUP_ORDER = { modify: 0, array: 1, part: 2, potion: 3 };
const BP_KIND_ORDER = { card: 0, part: 1, potion: 2 };
const BP_RARITY_ORDER = { LR: 0, UR: 1, SR: 2, R: 3, N: 4 };

function getCardSortGroupRank(c) {
  if (!c) return 9;
  if (c.catGroup && BP_GROUP_ORDER[c.catGroup] !== undefined) return BP_GROUP_ORDER[c.catGroup];
  if (c.kind === 'part') return 2;
  if (c.kind === 'potion') return 3;
  return BP_KIND_ORDER[c.kind] ?? 9;
}

/**
 * Pure 3-mode backpack sorter (FB-062 / v0.1.6.0 4-category):
 * - 'kind' (default): modify -> array -> part -> potion, then rarity LR->N, then name
 * - 'rarity': rarity LR->N, then 4-category, then name
 * - 'acquired': newest acquiredSeq first (re-entering backpack refreshes acquiredSeq), then 4-category, then name
 */
export function sortBackpackCards(cards, mode = 'kind') {
  if (!Array.isArray(cards)) return [];
  return cards.slice().sort((a, b) => {
    if (mode === 'acquired') {
      const ad = (b.acquiredSeq || 0) - (a.acquiredSeq || 0);
      if (ad !== 0) return ad;
      const kd = getCardSortGroupRank(a) - getCardSortGroupRank(b);
      if (kd !== 0) return kd;
      return (a.name || '').localeCompare(b.name || '', 'zh-Hant');
    }
    if (mode === 'rarity') {
      const rd = (BP_RARITY_ORDER[a.rarity] ?? 9) - (BP_RARITY_ORDER[b.rarity] ?? 9);
      if (rd !== 0) return rd;
      const kd = getCardSortGroupRank(a) - getCardSortGroupRank(b);
      if (kd !== 0) return kd;
      return (a.name || '').localeCompare(b.name || '', 'zh-Hant');
    }
    const kd = getCardSortGroupRank(a) - getCardSortGroupRank(b);
    if (kd !== 0) return kd;
    const rd = (BP_RARITY_ORDER[a.rarity] ?? 9) - (BP_RARITY_ORDER[b.rarity] ?? 9);
    if (rd !== 0) return rd;
    return (a.name || '').localeCompare(b.name || '', 'zh-Hant');
  });
}

export function buildStages(rng, cabinet = CLASSIC_CABINET) {
  const stages = [];
  for (let i = 0; i < 15; i++) {
    const ante = Math.floor(i / 3) + 1;
    const sub = (i % 3) + 1;
    const type = i === 14 ? 'boss' : sub === 3 ? 'mid' : 'small';
    const modifier = type === 'mid'
      ? pickMidModifier(rng)
      : type === 'boss'
        ? pickBossHazard(rng)
        : null;

    stages.push({
      index: i,
      ante,
      sub,
      code: `${ante}-${sub}`,
      type,
      target: TUNING.STAGE_TARGETS[i],
      bossName: type === 'boss' ? (cabinet.bossName || '黃銅鍋爐偶') : null,
      modifier
    });
  }
  return stages;
}

export function createRun(options = {}) {
  const rawSeed = options.seed ?? ((Date.now() ^ (Math.random() * 0x100000000)) >>> 0);
  const seed = normalizeSeed(rawSeed);
  const rng = createRng(seed);
  const cabinet = options.cabinet ?? CLASSIC_CABINET;
  const stages = buildStages(rng.fork('modifiers'), cabinet);

  const run = {
    seed,
    rng,
    cabinet,
    pressureTier: cabinet.pressureTier ?? 1,
    cardSlotCap: cabinet.cardSlotCap ?? TUNING.CARD_SLOT_CAP,
    gold: TUNING.INITIAL_GOLD,
    redStoneCurrency: TUNING.INITIAL_RED_STONE_CURRENCY,
    rewindSpring: TUNING.INITIAL_REWIND_SPRING,
    slotPotionBonus: [0, 0, 0, 0, 0], // Earth(0), Metal(1), Water(2), Wood(3), Fire(4)
    permanentSlotSplits: [false, false, false, false, false],
    stageSteamJets: Array(10).fill(false),
    baseScoreBonus: { lead: 0, red_stone: 0, core: 0 },
    machineMultBonus: 0,
    equippedCards: createEmptySlots(cabinet.cardSlotCap ?? TUNING.CARD_SLOT_CAP),
    backpack: [],
    alchemyInputs: [null, null],
    alchemyOutput: null,
    uidCounter: 1,
    acquiredSeqCounter: 0,
    backpackSortMode: 'kind',
    shopOffers: [],
    shopPacks: [],
    shopGeneratedKey: null,
    shopRerollCount: 0,
    hazardRerollCount: 0,
    openPack: null,
    settlementRewards: null,
    sealedSlotIndex: -1,
    stages,
    stageRetryCounts: Array(15).fill(0),
    shopGenerationId: 0,
    currentStageIndex: 0,
    macroMode: 'buy', // 'buy' | 'play'
    history: [],
    completed: false,

    nextCardUid() {
      const id = `card-${this.uidCounter++}`;
      return id;
    },

    getCurrentStage() {
      return this.stages[this.currentStageIndex] ?? this.stages[this.stages.length - 1];
    },

    getStageRng(stageIndex) {
      const retry = this.stageRetryCounts[stageIndex] || 0;
      return retry > 0
        ? this.rng.fork(`stage-${stageIndex}-retry-${retry}`)
        : this.rng.fork(`stage-${stageIndex}`);
    },

    getShopRng(tag = 'init') {
      return this.rng.fork(`shop-${this.currentStageIndex}-g${this.shopGenerationId}-${tag}`);
    },

    getEquippedMultBonus(sealedIdx = this.sealedSlotIndex) {
      let sum = 0;
      for (let i = 0; i < this.equippedCards.length; i++) {
        if (i === sealedIdx) continue;
        const c = this.equippedCards[i];
        if (!c) continue;
        if (c.id === 'element_array') {
          sum += Number(c.state?.multBonus || 0);
        } else if (c.id === 'gold_reserve') {
          const step = Number(c.params?.goldStep || 10);
          const per = Number(c.params?.multPerStep || 0.02);
          sum += Math.floor(Math.max(0, this.gold) / step) * per;
        } else if (c.id === 'super_fuse') {
          sum += Number(c.params?.multBonus ?? 0.5);
        }
      }
      return Number(sum.toFixed(4));
    },

    getForbiddenStoneCount(stageDef = null, sealedIdx = this.sealedSlotIndex) {
      const st = stageDef ?? this.getCurrentStage();
      let count = st?.modifier?.key === 'forbidden_sage' ? 1 : 0;
      for (let i = 0; i < this.equippedCards.length; i++) {
        if (i === sealedIdx) continue;
        const c = this.equippedCards[i];
        if (c && c.id === 'forbidden_stone') count += 1;
      }
      return count;
    },

    getEffectiveStoneCap(stageDef = null, sealedIdx = this.sealedSlotIndex) {
      const st = stageDef ?? this.getCurrentStage();
      if (st?.modifier?.key === 'sage_gaze') return null;
      let bestCap = TUNING.STAGE_RED_STONE_CAP;
      for (let i = 0; i < this.equippedCards.length; i++) {
        if (i === sealedIdx) continue;
        const c = this.equippedCards[i];
        if (!c || !c.id.startsWith('red_stone_pocket')) continue;
        const cap = c.params && 'stageStoneCap' in c.params ? c.params.stageStoneCap : 5;
        if (cap === null || cap === undefined) return null; // unlimited wins immediately
        if (bestCap !== null && cap > bestCap) bestCap = cap;
      }
      return bestCap;
    },

    stampBackpackCard(cardInst) {
      if (!cardInst) return;
      this.acquiredSeqCounter = (this.acquiredSeqCounter || 0) + 1;
      cardInst.acquiredSeq = this.acquiredSeqCounter;
    },

    cycleBackpackSortMode() {
      const idx = BACKPACK_SORT_MODES.indexOf(this.backpackSortMode);
      const next = BACKPACK_SORT_MODES[(idx + 1) % BACKPACK_SORT_MODES.length];
      this.backpackSortMode = next;
      return next;
    },

    addCardToBackpack(cardInst) {
      if (!cardInst) return false;
      this.stampBackpackCard(cardInst);
      this.backpack.push(cardInst);
      return true;
    },

    removeCardFromBackpack(uid) {
      const idx = this.backpack.findIndex((c) => c.uid === uid);
      if (idx < 0) return null;
      return this.backpack.splice(idx, 1)[0];
    },

    equipFromBackpack(uid, targetSlotIdx) {
      if (targetSlotIdx < 0 || targetSlotIdx >= this.cardSlotCap) return false;
      const bpIdx = this.backpack.findIndex((c) => c.uid === uid);
      if (bpIdx < 0) return false;
      const card = this.backpack[bpIdx];
      if (card.kind !== 'card') return false;
      this.backpack.splice(bpIdx, 1);
      const prev = this.equippedCards[targetSlotIdx];
      this.equippedCards[targetSlotIdx] = card;
      if (prev) {
        this.stampBackpackCard(prev);
        this.backpack.push(prev);
      }
      return true;
    },

    unequipSlot(slotIdx) {
      if (slotIdx < 0 || slotIdx >= this.cardSlotCap) return false;
      const card = this.equippedCards[slotIdx];
      if (!card) return false;
      this.equippedCards[slotIdx] = null;
      this.stampBackpackCard(card);
      this.backpack.push(card);
      return true;
    },

    swapSlots(idxA, idxB) {
      if (idxA === idxB) return false;
      if (idxA < 0 || idxA >= this.cardSlotCap || idxB < 0 || idxB >= this.cardSlotCap) return false;
      const tmp = this.equippedCards[idxA];
      this.equippedCards[idxA] = this.equippedCards[idxB];
      this.equippedCards[idxB] = tmp;
      return true;
    },

    sellFromBackpack(uid) {
      const card = this.removeCardFromBackpack(uid);
      if (!card) return 0;
      const val = card.sellValue ?? Math.floor((card.price || 0) * 0.5);
      this.gold += val;
      return val;
    },

    sellFromSlot(slotIdx) {
      if (slotIdx < 0 || slotIdx >= this.cardSlotCap) return 0;
      const card = this.equippedCards[slotIdx];
      if (!card) return 0;
      this.equippedCards[slotIdx] = null;
      const val = card.sellValue ?? Math.floor((card.price || 0) * 0.5);
      this.gold += val;
      return val;
    },

    // ==================== FB-065: Interactive Card Alchemy Bench ====================
    moveToAlchemyInput(fromSource, fromKey, targetAlchIdx) {
      if (targetAlchIdx !== 0 && targetAlchIdx !== 1) return false;
      const existing = this.alchemyInputs[targetAlchIdx];

      if (fromSource === 'buy_backpack') {
        const bpIdx = this.backpack.findIndex((c) => c.uid === fromKey);
        if (bpIdx < 0) return false;
        const card = this.backpack.splice(bpIdx, 1)[0];
        this.alchemyInputs[targetAlchIdx] = card;
        if (existing) {
          this.stampBackpackCard(existing);
          this.backpack.push(existing);
        }
        return true;
      }

      if (fromSource === 'equipped_slot') {
        if (fromKey < 0 || fromKey >= this.cardSlotCap) return false;
        const card = this.equippedCards[fromKey];
        if (!card) return false;
        this.alchemyInputs[targetAlchIdx] = card;
        if (existing && existing.kind === 'card') {
          this.equippedCards[fromKey] = existing;
        } else {
          this.equippedCards[fromKey] = null;
          if (existing) {
            this.stampBackpackCard(existing);
            this.backpack.push(existing);
          }
        }
        return true;
      }

      if (fromSource === 'alchemy_input') {
        if (fromKey !== 0 && fromKey !== 1) return false;
        if (fromKey === targetAlchIdx) return false;
        this.alchemyInputs[targetAlchIdx] = this.alchemyInputs[fromKey];
        this.alchemyInputs[fromKey] = existing;
        return true;
      }

      return false;
    },

    moveFromAlchemyInputToBackpack(alchIdx) {
      if (alchIdx !== 0 && alchIdx !== 1) return false;
      const card = this.alchemyInputs[alchIdx];
      if (!card) return false;
      this.alchemyInputs[alchIdx] = null;
      this.stampBackpackCard(card);
      this.backpack.push(card);
      return true;
    },

    moveFromAlchemyInputToSlot(alchIdx, targetSlotIdx) {
      if (alchIdx !== 0 && alchIdx !== 1) return false;
      if (targetSlotIdx < 0 || targetSlotIdx >= this.cardSlotCap) return false;
      const card = this.alchemyInputs[alchIdx];
      if (!card || card.kind !== 'card') return false;
      const prev = this.equippedCards[targetSlotIdx];
      this.equippedCards[targetSlotIdx] = card;
      this.alchemyInputs[alchIdx] = prev || null;
      return true;
    },

    claimAlchemyOutputToBackpack() {
      const card = this.alchemyOutput;
      if (!card) return null;
      this.alchemyOutput = null;
      this.stampBackpackCard(card);
      this.backpack.push(card);
      return card;
    },

    claimAlchemyOutputToSlot(targetSlotIdx) {
      if (targetSlotIdx < 0 || targetSlotIdx >= this.cardSlotCap) return null;
      const card = this.alchemyOutput;
      if (!card || card.kind !== 'card') return null;
      const prev = this.equippedCards[targetSlotIdx];
      this.equippedCards[targetSlotIdx] = card;
      this.alchemyOutput = null;
      if (prev) {
        this.stampBackpackCard(prev);
        this.backpack.push(prev);
      }
      return { card, prev };
    },

    getAlchemyCard(source, key) {
      if (source === 'alchemy_input') {
        return (key === 0 || key === 1) ? this.alchemyInputs[key] : null;
      }
      if (source === 'alchemy_output') return this.alchemyOutput;
      return null;
    },

    takeFromAlchemy(source, key) {
      if (source === 'alchemy_input') {
        if (key !== 0 && key !== 1) return null;
        const card = this.alchemyInputs[key];
        if (!card) return null;
        this.alchemyInputs[key] = null;
        return card;
      }
      if (source === 'alchemy_output') {
        const card = this.alchemyOutput;
        if (!card) return null;
        this.alchemyOutput = null;
        return card;
      }
      return null;
    },

    sellFromAlchemy(source, key) {
      const card = this.takeFromAlchemy(source, key);
      if (!card) return 0;
      const val = card.sellValue ?? Math.floor((card.price || 0) * 0.5);
      this.gold += val;
      return val;
    },

    evaluateAlchemyPreview(catalog) {
      const a = this.alchemyInputs[0];
      const b = this.alchemyInputs[1];
      if (!catalog || !a || !b) return null;
      const refineMap = catalog.meta?.refinementMap || {};
      // 1. Refinement: strict same-card same-tier with valid nextCardId
      if (a.id === b.id && refineMap[a.id] && catalog.byId.has(refineMap[a.id])) {
        const targetId = refineMap[a.id];
        return { mode: 'refine', label: '卡片精煉', targetId, targetDef: catalog.byId.get(targetId) };
      }
      // 2. Specified recipe (order-insensitive)
      const recipes = catalog.meta?.recipes || [];
      for (const r of recipes) {
        if (!Array.isArray(r.inputs) || r.inputs.length !== 2) continue;
        const match = (r.inputs[0] === a.id && r.inputs[1] === b.id) || (r.inputs[0] === b.id && r.inputs[1] === a.id);
        if (match && catalog.byId.has(r.output)) {
          return { mode: 'recipe', label: '配方鍊成', targetId: r.output, targetDef: catalog.byId.get(r.output) };
        }
      }
      // 3. Free alchemy
      const order = TUNING.RARITY_ORDER;
      const idxA = Math.max(0, order.indexOf(a.rarity));
      const idxB = Math.max(0, order.indexOf(b.rarity));
      const baseIdx = Math.min(3, Math.round((idxA + idxB) * 0.5)); // cap at UR (index 3)
      return { mode: 'free', label: '自由鍊成', targetId: null, baseRarityIndex: baseIdx, targetRarity: order[baseIdx] };
    },

    confirmAlchemy(catalog) {
      if (!catalog || !this.alchemyInputs[0] || !this.alchemyInputs[1] || this.alchemyOutput) return null;
      const preview = this.evaluateAlchemyPreview(catalog);
      if (!preview) return null;
      let outId = preview.targetId;
      if (preview.mode === 'free') {
        const order = TUNING.RARITY_ORDER;
        let rIdx = preview.baseRarityIndex ?? 0;
        const alchRng = this.rng.fork(`alchemy-${this.uidCounter}-${this.alchemyInputs[0].id}-${this.alchemyInputs[1].id}`);
        if (alchRng.next() < 0.25 && rIdx < 3) rIdx += 1; // 25% +1 rarity step capped at UR
        const targetRarity = order[rIdx];
        const eligible = (catalog.all || []).filter((d) => (d.tierWeightMult ?? 1) > 0 && !d.isTestCard);
        let pool = eligible.filter((d) => d.rarity === targetRarity);
        if (!pool.length) {
          for (let i = rIdx - 1; i >= 0 && !pool.length; i--) {
            pool = eligible.filter((d) => d.rarity === order[i]);
          }
        }
        if (!pool.length) {
          for (let i = rIdx + 1; i <= 3 && !pool.length; i++) {
            pool = eligible.filter((d) => d.rarity === order[i]);
          }
        }
        if (!pool.length) pool = eligible;
        if (!pool.length) return null;
        outId = pool[alchRng.int(pool.length)].id;
      }
      const out = catalog.createInstance(outId, this.nextCardUid());
      if (!out) return null;
      this.alchemyInputs = [null, null];
      this.alchemyOutput = out;
      return out;
    },

    returnAlchemyCardsToBackpack() {
      let returned = 0;
      for (let i = 0; i < 2; i++) {
        if (this.alchemyInputs[i]) {
          this.stampBackpackCard(this.alchemyInputs[i]);
          this.backpack.push(this.alchemyInputs[i]);
          this.alchemyInputs[i] = null;
          returned += 1;
        }
      }
      if (this.alchemyOutput) {
        this.stampBackpackCard(this.alchemyOutput);
        this.backpack.push(this.alchemyOutput);
        this.alchemyOutput = null;
        returned += 1;
      }
      return returned;
    },

    applyPotion(cardInst) {
      if (!cardInst || cardInst.kind !== 'potion') return -1;
      const g = cardInst.params?.targetGroup;
      const add = cardInst.params?.slotBaseAdd ?? 1;
      if (!Number.isInteger(g) || g < 0 || g > 4) return -1;
      this.slotPotionBonus[g] = (this.slotPotionBonus[g] || 0) + add;
      return g;
    },

    consumeRewindSpringForCurrentStage() {
      if (this.rewindSpring <= 0) return false;
      this.returnAlchemyCardsToBackpack();
      this.rewindSpring -= 1;
      this.stageRetryCounts[this.currentStageIndex] = (this.stageRetryCounts[this.currentStageIndex] || 0) + 1;
      this.shopGenerationId += 1;
      this.shopOffers = [];
      this.shopPacks = [];
      this.shopGeneratedKey = null;
      this.shopRerollCount = 0;
      this.hazardRerollCount = 0;
      this.openPack = null;
      this.settlementRewards = null;
      this.macroMode = 'buy';
      this.sealedSlotIndex = -1;
      return true;
    },

    exportSnapshot(boardPins = null) {
      const serCard = (c) => (c
        ? { uid: c.uid, id: c.id, state: c.state ? { ...c.state } : {}, acquiredSeq: c.acquiredSeq || 0 }
        : null);
      return {
        seed: this.seed,
        currentStageIndex: this.currentStageIndex,
        stageRetryCounts: this.stageRetryCounts.slice(),
        shopGenerationId: this.shopGenerationId,
        shopRerollCount: this.shopRerollCount,
        hazardRerollCount: this.hazardRerollCount,
        uidCounter: this.uidCounter,
        acquiredSeqCounter: this.acquiredSeqCounter,
        backpackSortMode: this.backpackSortMode,
        gold: this.gold,
        redStoneCurrency: this.redStoneCurrency,
        rewindSpring: this.rewindSpring,
        slotPotionBonus: this.slotPotionBonus.slice(),
        permanentSlotSplits: this.permanentSlotSplits.slice(),
        stageSteamJets: this.stageSteamJets.slice(),
        baseScoreBonus: { ...this.baseScoreBonus },
        machineMultBonus: this.machineMultBonus,
        equippedCards: this.equippedCards.map(serCard),
        backpack: this.backpack.map(serCard),
        alchemyInputs: this.alchemyInputs.map(serCard),
        alchemyOutput: serCard(this.alchemyOutput),
        boardPins: Array.isArray(boardPins) ? boardPins : null,
        stageModifierKeys: this.stages.map((s) => s.modifier?.key ?? null),
        history: this.history.map((h) => ({ ...h })),
        completed: this.completed
      };
    },

    restoreSnapshot(snap, catalog = null) {
      if (!snap || !Number.isFinite(snap.seed)) return false;
      this.seed = normalizeSeed(snap.seed);
      this.rng = createRng(this.seed);
      this.stages = buildStages(this.rng.fork('modifiers'), this.cabinet);
      if (Array.isArray(snap.stageModifierKeys)) {
        snap.stageModifierKeys.forEach((key, idx) => {
          if (this.stages[idx]) this.stages[idx].modifier = key ? getModifierByKey(key) : null;
        });
      }
      this.currentStageIndex = Math.max(0, Math.min(this.stages.length - 1, snap.currentStageIndex | 0));
      this.stageRetryCounts = Array.isArray(snap.stageRetryCounts) && snap.stageRetryCounts.length === 15
        ? snap.stageRetryCounts.slice()
        : Array(15).fill(0);
      this.shopGenerationId = snap.shopGenerationId | 0;
      this.shopRerollCount = snap.shopRerollCount | 0;
      this.hazardRerollCount = snap.hazardRerollCount | 0;
      this.uidCounter = Math.max(1, snap.uidCounter | 0);
      this.acquiredSeqCounter = Math.max(0, snap.acquiredSeqCounter | 0);
      this.backpackSortMode = BACKPACK_SORT_MODES.includes(snap.backpackSortMode) ? snap.backpackSortMode : 'kind';
      this.gold = Number.isFinite(snap.gold) ? snap.gold : TUNING.INITIAL_GOLD;
      this.redStoneCurrency = Number.isFinite(snap.redStoneCurrency) ? snap.redStoneCurrency : TUNING.INITIAL_RED_STONE_CURRENCY;
      this.rewindSpring = Number.isFinite(snap.rewindSpring) ? snap.rewindSpring : TUNING.INITIAL_REWIND_SPRING;
      this.slotPotionBonus = Array.isArray(snap.slotPotionBonus) && snap.slotPotionBonus.length === 5
        ? snap.slotPotionBonus.slice()
        : [0, 0, 0, 0, 0];
      this.permanentSlotSplits = Array.isArray(snap.permanentSlotSplits) && snap.permanentSlotSplits.length === 5
        ? snap.permanentSlotSplits.map(Boolean)
        : [false, false, false, false, false];
      this.stageSteamJets = Array.isArray(snap.stageSteamJets) && snap.stageSteamJets.length === 10
        ? snap.stageSteamJets.map(Boolean)
        : Array(10).fill(false);
      this.baseScoreBonus = snap.baseScoreBonus
        ? { lead: snap.baseScoreBonus.lead || 0, red_stone: snap.baseScoreBonus.red_stone || 0, core: snap.baseScoreBonus.core || 0 }
        : { lead: 0, red_stone: 0, core: 0 };
      this.machineMultBonus = Number.isFinite(snap.machineMultBonus) ? snap.machineMultBonus : 0;

      if (catalog && Array.isArray(snap.equippedCards)) {
        this.equippedCards = Array.from({ length: this.cardSlotCap }, (_, i) => {
          const raw = snap.equippedCards[i];
          return raw ? catalog.deserializeInstance(raw) : null;
        });
      }
      if (catalog && Array.isArray(snap.backpack)) {
        this.backpack = snap.backpack.map((raw) => catalog.deserializeInstance(raw)).filter(Boolean);
      }
      if (catalog && Array.isArray(snap.alchemyInputs)) {
        this.alchemyInputs = [0, 1].map((i) => (snap.alchemyInputs[i] ? catalog.deserializeInstance(snap.alchemyInputs[i]) : null));
      } else {
        this.alchemyInputs = [null, null];
      }
      this.alchemyOutput = (catalog && snap.alchemyOutput) ? catalog.deserializeInstance(snap.alchemyOutput) : null;

      this.history = Array.isArray(snap.history) ? snap.history.map((h) => ({ ...h })) : [];
      this.completed = Boolean(snap.completed);
      this.sealedSlotIndex = -1;
      this.openPack = null;
      this.settlementRewards = null;
      return true;
    },

    setStageModifier(stageIndex, modKey) {
      const stage = this.stages[stageIndex];
      if (!stage) return false;
      const mod = modKey ? getModifierByKey(modKey) : null;
      stage.modifier = mod;
      return true;
    },

    recordStageResult(settlement) {
      const existing = this.history.findIndex((h) => h.stageIndex === settlement.stageIndex);
      if (existing >= 0) this.history[existing] = settlement;
      else this.history.push(settlement);
    },

    advanceToNextShop() {
      this.returnAlchemyCardsToBackpack();
      this.stageSteamJets = Array(10).fill(false);
      if (this.currentStageIndex < this.stages.length - 1) {
        this.currentStageIndex += 1;
        this.shopGenerationId += 1;
        this.shopOffers = [];
        this.shopPacks = [];
        this.shopGeneratedKey = null;
        this.shopRerollCount = 0;
        this.hazardRerollCount = 0;
        this.openPack = null;
        this.settlementRewards = null;
        this.macroMode = 'buy';
        this.sealedSlotIndex = -1;
        return true;
      }
      this.completed = true;
      return false;
    },

    jumpToStage(stageIndex) {
      this.returnAlchemyCardsToBackpack();
      this.stageSteamJets = Array(10).fill(false);
      const clamped = Math.max(0, Math.min(this.stages.length - 1, stageIndex | 0));
      this.currentStageIndex = clamped;
      this.shopGenerationId += 1;
      this.shopOffers = [];
      this.shopPacks = [];
      this.shopGeneratedKey = null;
      this.shopRerollCount = 0;
      this.hazardRerollCount = 0;
      this.openPack = null;
      this.settlementRewards = null;
      this.macroMode = 'buy';
      this.completed = false;
      this.sealedSlotIndex = -1;
      return this.getCurrentStage();
    },

    getSummary() {
      const totalScore = this.history.reduce((sum, h) => sum + (h.score || 0), 0);
      const actualClearedCount = this.history.filter((h) => h.actualCleared).length;
      return {
        seed: this.seed,
        totalScore,
        actualClearedCount,
        totalStages: this.stages.length,
        history: this.history.slice().sort((a, b) => a.stageIndex - b.stageIndex)
      };
    },

    reset(newSeed) {
      const raw = newSeed ?? ((Date.now() ^ (Math.random() * 0x100000000)) >>> 0);
      this.seed = normalizeSeed(raw);
      this.rng = createRng(this.seed);
      this.gold = TUNING.INITIAL_GOLD;
      this.redStoneCurrency = TUNING.INITIAL_RED_STONE_CURRENCY;
      this.rewindSpring = TUNING.INITIAL_REWIND_SPRING;
      this.slotPotionBonus = [0, 0, 0, 0, 0];
      this.permanentSlotSplits = [false, false, false, false, false];
      this.stageSteamJets = Array(10).fill(false);
      this.baseScoreBonus = { lead: 0, red_stone: 0, core: 0 };
      this.machineMultBonus = 0;
      this.equippedCards = createEmptySlots(this.cardSlotCap);
      this.backpack = [];
      this.alchemyInputs = [null, null];
      this.alchemyOutput = null;
      this.uidCounter = 1;
      this.acquiredSeqCounter = 0;
      this.backpackSortMode = 'kind';
      this.shopOffers = [];
      this.shopPacks = [];
      this.shopGeneratedKey = null;
      this.shopRerollCount = 0;
      this.hazardRerollCount = 0;
      this.openPack = null;
      this.settlementRewards = null;
      this.sealedSlotIndex = -1;
      this.stages = buildStages(this.rng.fork('modifiers'), this.cabinet);
      this.stageRetryCounts = Array(15).fill(0);
      this.shopGenerationId = 0;
      this.currentStageIndex = 0;
      this.macroMode = 'buy';
      this.history = [];
      this.completed = false;
    }
  };

  return run;
}
