/**
 * Pure per-ball scoring & Boss armor/lock-HP damage calculation per core_rules.md v15 §6.2 & §8.
 * Implements strict additive-before-multiplicative (先加後乘) 3-wave breakdown.
 */
import { TUNING } from './tuning.js';

export function getLeadBase(params) {
  return (params.base.lead || 0) + (params.ballAdd?.lead || 0);
}

export function getShownBallBase(kind, params) {
  const bAdd = params.ballAdd || {};
  const bMult = params.ballMult || {};
  if (kind === 'gold') {
    // Deliberate cascade: lead ball_mult propagates through shownLead * 2 into gold base
    const shownLead = getShownBallBase('lead', params);
    return (shownLead * 2 + (bAdd.gold || 0)) * (bMult.gold ?? 1.0);
  }
  const init = params.base[kind] ?? params.base.lead;
  return (init + (bAdd[kind] || 0)) * (bMult[kind] ?? 1.0);
}

export function getGoldBase(params) {
  return getShownBallBase('gold', params);
}

/**
 * Returns the pre-multiplier raw base value carried by a ball at launch (init + ball_add;
 * for gold balls, shownLead * 2 + ball_add.gold before gold's own ball_mult).
 */
export function getBaseForKind(kind, params) {
  const bAdd = params.ballAdd || {};
  if (kind === 'gold') {
    return getShownBallBase('lead', params) * 2 + (bAdd.gold || 0);
  }
  const init = params.base[kind] ?? params.base.lead;
  return init + (bAdd[kind] || 0);
}

export function getEffectiveSlotValue(baseSlotValue, group, ctx) {
  const potionBonus = ctx.slotPotionBonus?.[group] || 0;
  const cardSlotAdd = ctx.params?.slotAdd?.[group] || 0;
  const slotMult = ctx.params?.slotMult?.[group] ?? 1.0;
  const feverMult = ctx.phase === 'fever' ? (ctx.highFeverSlotMult ?? 1.0) : 1.0;
  return (baseSlotValue + potionBonus + cardSlotAdd) * slotMult * feverMult;
}

/**
 * Computes the score for a single ball landing in a bottom slot with 3-wave breakdown:
 * - Wave 1 (Slot zone): effectiveSlotValue * comboMult * waveMult
 * - Wave 2 (Ball zone): Wave 1 * (((ball_base_raw + ball_flight_add) * ball_mult) * ball_temp_mult)
 * - Wave 3 (Terminal zone): Wave 2 * machine_mult * final_card_mult * score_sign
 */
export function scoreBall(ball, slotInfo, ctx) {
  const p = ctx.params;
  const isNull = Boolean(slotInfo.isNullAlchemy);
  const scoreSign = ball.kind === 'forbidden_stone' ? -1 : 1;
  const group = slotInfo.group ?? 0;

  if (isNull) {
    return {
      score: 0,
      rawScore: 0,
      scoreSign,
      ballBase: ball.kind === 'core' ? getBaseForKind('core', p) : (ball.baseRaw ?? ball.base ?? getBaseForKind(ball.kind, p)),
      ballMult: p.ballMult?.[ball.kind] ?? 1.0,
      effectiveBall: 0,
      baseSlotValue: slotInfo.baseValue,
      slotAdd: 0,
      slotMult: 1,
      effectiveSlotValue: 0,
      potionBonus: 0,
      combo: ctx.combo ?? 1,
      comboMult: 1,
      waveMult: 1,
      wave1Val: 0,
      wave2Val: 0,
      machineMult: p.machineMult,
      finalCardMult: ctx.finalCardMult ?? 1.0,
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
  const potionBonus = ctx.slotPotionBonus?.[group] || 0;
  const cardSlotAdd = p.slotAdd?.[group] || 0;
  const slotAdd = potionBonus + cardSlotAdd;
  const slotMult = p.slotMult?.[group] ?? 1.0;
  const effectiveSlotValue = (slotInfo.baseValue + slotAdd) * slotMult * highFeverSlotMult;
  const wave1Val = effectiveSlotValue * comboMult * waveMult;

  const ballMult = p.ballMult?.[ball.kind] ?? 1.0;
  const flightAdd = ball.flightAdd || 0;
  const ballBaseRaw = ball.kind === 'core'
    ? getBaseForKind('core', p)
    : (ball.baseRaw ?? ball.base ?? getBaseForKind(ball.kind, p));
  const tempMult = ball.tempMult ?? 1.0;
  const effectiveBall = (Math.abs(ballBaseRaw + flightAdd) * ballMult) * tempMult;
  const wave2Val = wave1Val * effectiveBall;

  const machineMult = p.machineMult ?? 1.0;
  const finalCardMult = ctx.finalCardMult ?? 1.0;

  // Magnitude accumulates positively; independent scoreSign applies only at final settlement (never via tempMult).
  const rawMag = wave2Val * machineMult * finalCardMult;
  const rawScore = scoreSign * rawMag;
  const score = scoreSign * Math.max(1, Math.round(rawMag));

  return {
    score,
    rawScore,
    scoreSign,
    ballBase: ballBaseRaw + flightAdd,
    ballMult,
    effectiveBall,
    baseSlotValue: slotInfo.baseValue,
    slotAdd,
    slotMult,
    effectiveSlotValue,
    potionBonus,
    combo,
    comboMult,
    waveMult,
    wave1Val,
    wave2Val,
    machineMult,
    finalCardMult,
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
