/**
 * All 18 card event hooks per core_rules.md §7.1.
 * Dispatches left-to-right across equipped slots, skipping empty or sealed slots,
 * and records a rolling log for debugging / test verification.
 */
export const HOOK_NAMES = Object.freeze([
  'onStageStart',
  'onLaunch',
  'onPinHit',
  'onPadHit',
  'onValveOpen',
  'onValvePass',
  'onFurnaceEnter',
  'onBallSplit',
  'onElementActivate',
  'onElementExpire',
  'onResonanceTrigger',
  'onCatalystEnd',
  'onWaveStart',
  'onSlotScore',
  'onBurstHit',
  'onWaveEnd',
  'onBossBreak',
  'onStageClear'
]);

const HOOK_SET = new Set(HOOK_NAMES);

function summarizePayload(payload) {
  if (!payload || typeof payload !== 'object') return '';
  const parts = [];
  if (payload.stageCode) parts.push(`stage=${payload.stageCode}`);
  if (payload.kind) parts.push(`kind=${payload.kind}`);
  if (payload.ballKind) parts.push(`ball=${payload.ballKind}`);
  if (payload.wave !== undefined) parts.push(`w=${payload.wave}`);
  if (payload.group !== undefined) parts.push(`g=${payload.group}`);
  if (payload.score !== undefined) parts.push(`score=${payload.score}`);
  if (payload.impact !== undefined) parts.push(`imp=${Math.round(payload.impact)}`);
  if (payload.element) parts.push(`el=${payload.element}`);
  if (payload.furnaceOpen !== undefined) parts.push(`fOpen=${payload.furnaceOpen}`);
  if (payload.hits !== undefined) parts.push(`hits=${payload.hits}`);
  if (payload.cleared !== undefined) parts.push(`cleared=${payload.cleared}`);
  if (payload.armor !== undefined) parts.push(`armor=${payload.armor}`);
  if (payload.viaValve) parts.push('viaValve');
  return parts.join(' ');
}

export function createHookBus(getSlots, isSlotSealed = () => false, maxLog = 80) {
  const log = [];
  const counts = Object.fromEntries(HOOK_NAMES.map((h) => [h, 0]));
  const listeners = new Set();

  function emit(hookName, payload = {}, ctx = null) {
    if (!HOOK_SET.has(hookName)) {
      throw new Error(`Unknown hook: ${hookName}`);
    }
    counts[hookName] = (counts[hookName] || 0) + 1;

    const slots = typeof getSlots === 'function' ? getSlots() : [];
    const triggered = [];

    for (let i = 0; i < slots.length; i++) {
      const card = slots[i];
      if (!card) continue;
      if (isSlotSealed(i)) continue;
      const fn = card.hooks?.[hookName];
      if (typeof fn === 'function') {
        fn(payload, ctx, { slotIndex: i, card });
        triggered.push({ slotIndex: i, cardId: card.id });
      }
    }

    const entry = {
      seq: (log[log.length - 1]?.seq ?? 0) + 1,
      hook: hookName,
      phase: ctx?.phase ?? '',
      simTime: Number.isFinite(ctx?.simTime) ? Number(ctx.simTime.toFixed(2)) : 0,
      summary: summarizePayload(payload),
      triggeredCount: triggered.length
    };
    log.push(entry);
    if (log.length > maxLog) log.shift();

    for (const cb of listeners) {
      cb(entry, payload, ctx);
    }

    return triggered;
  }

  return {
    emit,
    getLog: () => log.slice(),
    getCounts: () => ({ ...counts }),
    clearLog() {
      log.length = 0;
      for (const h of HOOK_NAMES) counts[h] = 0;
    },
    onEmit(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    }
  };
}
