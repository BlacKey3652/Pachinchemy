/**
 * Single 15-stage run state manager (Ante 1-5: small-small-mid x4 + small-small-boss).
 * Pre-rolls mid modifiers (all 9 active including forbidden_sage) and final Boss hazard on run start.
 */
import { createRng, normalizeSeed } from '../engine/rng.js';
import { CLASSIC_CABINET } from '../cabinets/classic.js';
import { createEmptySlots } from '../cards/registry.js';
import { TUNING } from '../rules/tuning.js';
import { getModifierByKey, pickBossHazard, pickMidModifier } from '../rules/modifiers.js';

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
    baseScoreBonus: { lead: 0, red_stone: 0, core: 0 },
    machineMultBonus: 0,
    equippedCards: createEmptySlots(cabinet.cardSlotCap ?? TUNING.CARD_SLOT_CAP),
    backpack: [],
    uidCounter: 1,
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
        if (c && c.id === 'element_array') {
          sum += c.state?.multBonus || 0;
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
      for (let i = 0; i < this.equippedCards.length; i++) {
        if (i === sealedIdx) continue;
        const c = this.equippedCards[i];
        if (c && c.id === 'red_stone_pocket') return 5;
      }
      return TUNING.STAGE_RED_STONE_CAP;
    },

    addCardToBackpack(cardInst) {
      if (!cardInst) return false;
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
      if (prev) this.backpack.push(prev);
      return true;
    },

    unequipSlot(slotIdx) {
      if (slotIdx < 0 || slotIdx >= this.cardSlotCap) return false;
      const card = this.equippedCards[slotIdx];
      if (!card) return false;
      this.equippedCards[slotIdx] = null;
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
      const serCard = (c) => (c ? { uid: c.uid, id: c.id, state: c.state ? { ...c.state } : {} } : null);
      return {
        seed: this.seed,
        currentStageIndex: this.currentStageIndex,
        stageRetryCounts: this.stageRetryCounts.slice(),
        shopGenerationId: this.shopGenerationId,
        shopRerollCount: this.shopRerollCount,
        hazardRerollCount: this.hazardRerollCount,
        uidCounter: this.uidCounter,
        gold: this.gold,
        redStoneCurrency: this.redStoneCurrency,
        rewindSpring: this.rewindSpring,
        slotPotionBonus: this.slotPotionBonus.slice(),
        baseScoreBonus: { ...this.baseScoreBonus },
        machineMultBonus: this.machineMultBonus,
        equippedCards: this.equippedCards.map(serCard),
        backpack: this.backpack.map(serCard),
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
      this.gold = Number.isFinite(snap.gold) ? snap.gold : TUNING.INITIAL_GOLD;
      this.redStoneCurrency = Number.isFinite(snap.redStoneCurrency) ? snap.redStoneCurrency : TUNING.INITIAL_RED_STONE_CURRENCY;
      this.rewindSpring = Number.isFinite(snap.rewindSpring) ? snap.rewindSpring : TUNING.INITIAL_REWIND_SPRING;
      this.slotPotionBonus = Array.isArray(snap.slotPotionBonus) && snap.slotPotionBonus.length === 5
        ? snap.slotPotionBonus.slice()
        : [0, 0, 0, 0, 0];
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
      this.baseScoreBonus = { lead: 0, red_stone: 0, core: 0 };
      this.machineMultBonus = 0;
      this.equippedCards = createEmptySlots(this.cardSlotCap);
      this.backpack = [];
      this.uidCounter = 1;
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
