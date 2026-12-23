/**
 * Pure per-ball scoring & Boss armor/lock-HP damage calculation per core_rules.md §6.2 & §8.
 */
import { TUNING } from './tuning.js';

export function getLeadBase(params) {
  return params.base.lead;
}

export function getGoldBase(params) {
  // Dynamically locked to lead_ball_base * 2
  return params.base.lead * 2;
}

export function getBaseForKind(kind, params) {
  if (kind === 'gold') return getGoldBase(params);
  if (kind === 'core') return params.base.core;
  if (kind === 'red_stone') return params.base.red_stone;
  if (kind === 'forbidden_stone') return params.base.forbidden_stone;
  return params.base.lead;
}

export function getEffectiveSlotValue(baseSlotValue, group, ctx) {
  const potionBonus = ctx.slotPotionBonus?.[group] || 0;
  const feverMult = ctx.phase === 'fever' ? (ctx.highFeverSlotMult ?? 1.0) : 1.0;
  return (baseSlotValue + potionBonus) * feverMult;
}

/**
 * Computes the score for a single ball landing in a bottom slot.
 * No stage-end Base x Mult step; every ball settles immediately on landing.
 */
export function scoreBall(ball, slotInfo, ctx) {
  const p = ctx.params;
  const isNull = Boolean(slotInfo.isNullAlchemy);
  const scoreSign = ball.kind === 'forbidden_stone' ? -1 : 1;

  if (isNull) {
    return {
      score: 0,
      rawScore: 0,
      scoreSign,
      ballBase: ball.kind === 'core' ? p.base.core : ball.base,
      baseSlotValue: slotInfo.baseValue,
      effectiveSlotValue: 0,
      potionBonus: 0,
      combo: ctx.combo ?? 1,
      comboMult: 1,
      waveMult: 1,
      machineMult: p.machineMult,
      tempMult: ball.tempMult ?? 1,
      highFeverSlotMult: ctx.phase === 'fever' ? (ctx.highFeverSlotMult ?? 1) : 1,
      isNullAlchemy: true
    };
  }

  const combo = Math.max(1, ctx.combo ?? 1);
  const comboMult = Math.pow(p.comboBase, combo - 1);
  const isFever = ctx.phase === 'fever';
  const waveMult = isFever
    ? (ctx.lockWaveMultOne ? 1.0 : Math.pow(p.waveBase, Math.max(0, (ctx.wave ?? 1) - 1)))
    : 1.0;
  const highFeverSlotMult = isFever ? (ctx.highFeverSlotMult ?? 1.0) : 1.0;
  const potionBonus = ctx.slotPotionBonus?.[slotInfo.group] || 0;
  const effectiveSlotValue = (slotInfo.baseValue + potionBonus) * highFeverSlotMult;

  const ballBase = ball.kind === 'core' ? p.base.core : (ball.base ?? getBaseForKind(ball.kind, p));
  const tempMult = ball.tempMult ?? 1.0;
  const machineMult = p.machineMult ?? 1.0;

  // Magnitude accumulates positively; independent scoreSign applies only at final settlement (never via tempMult).
  const rawMag = Math.abs(ballBase) * effectiveSlotValue * comboMult * waveMult * machineMult * tempMult;
  const rawScore = scoreSign * rawMag;
  const score = scoreSign * Math.max(1, Math.round(rawMag));

  return {
    score,
    rawScore,
    scoreSign,
    ballBase,
    baseSlotValue: slotInfo.baseValue,
    effectiveSlotValue,
    potionBonus,
    combo,
    comboMult,
    waveMult,
    machineMult,
    tempMult,
    highFeverSlotMult,
    isNullAlchemy: false
  };
}

/**
 * Applies Boss armor mitigation symmetrically to both positive damage and negative forbidden_stone healing
 * (2 layers = 0.5x, 1 layer = 0.8x, 0 = 1.0x), with null_alchemy (score === 0) taking priority over +/-1 floor.
 */
export function applyBossDamage(score, bossState) {
  if (!bossState) return { damage: 0, newHp: 0, newMaxHp: 0, mitigatedMult: 1.0 };

  if (score === 0) {
    return {
      damage: 0,
      newHp: bossState.hp,
      newMaxHp: bossState.maxHp,
      mitigatedMult: 1.0
    };
  }

  const layers = Math.max(0, Math.min(2, bossState.armor | 0));
  const mult = TUNING.BOSS_ARMOR_MULT[layers] ?? 1.0;
  // Symmetric rounding prevents JS Math.round asymmetry on negative values.
  const mitigated = Math.sign(score) * Math.max(1, Math.round(Math.abs(score) * mult));

  // Negative mitigated delta (forbidden stone) heals Boss symmetrically and can overflow maxHp.
  if (mitigated < 0) {
    const heal = Math.abs(mitigated);
    const newHp = bossState.hp + heal;
    const newMaxHp = Math.max(bossState.maxHp, newHp);
    return { damage: mitigated, newHp, newMaxHp, mitigatedMult: mult };
  }

  const rawNewHp = Math.max(0, bossState.hp - mitigated);
  const newHp = bossState.hpLocked ? Math.max(1, rawNewHp) : rawNewHp;
  return { damage: mitigated, newHp, newMaxHp: bossState.maxHp, mitigatedMult: mult };
}
