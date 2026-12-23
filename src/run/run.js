/**
 * Single 15-stage run state manager (Ante 1-5: small-small-mid x4 + small-small-boss).
 * Pre-rolls mid modifiers (excluding forbidden_sage) and final Boss hazard on run start.
 */
import { createRng, normalizeSeed } from '../engine/rng.js';
import { CLASSIC_CABINET } from '../cabinets/classic.js';
import { createEmptySlots } from '../cards/registry.js';
import { TUNING } from './../rules/tuning.js';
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
    slotPotionBonus: [0, 0, 0, 0, 0], // Earth(0), Metal(1), Water(2), Wood(3), Fire(4)
    baseScoreBonus: { lead: 0, red_stone: 0, core: 0 },
    machineMultBonus: 0,
    equippedCards: createEmptySlots(cabinet.cardSlotCap ?? TUNING.CARD_SLOT_CAP),
    backpack: [],
    sealedSlotIndex: -1,
    stages,
    currentStageIndex: 0,
    macroMode: 'buy', // 'buy' | 'play'
    history: [],
    completed: false,

    getCurrentStage() {
      return this.stages[this.currentStageIndex] ?? this.stages[this.stages.length - 1];
    },

    getStageRng(stageIndex) {
      return this.rng.fork(`stage-${stageIndex}`);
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
      this.slotPotionBonus = [0, 0, 0, 0, 0];
      this.baseScoreBonus = { lead: 0, red_stone: 0, core: 0 };
      this.machineMultBonus = 0;
      this.equippedCards = createEmptySlots(this.cardSlotCap);
      this.backpack = [];
      this.sealedSlotIndex = -1;
      this.stages = buildStages(this.rng.fork('modifiers'), this.cabinet);
      this.currentStageIndex = 0;
      this.macroMode = 'buy';
      this.history = [];
      this.completed = false;
    }
  };

  return run;
}
