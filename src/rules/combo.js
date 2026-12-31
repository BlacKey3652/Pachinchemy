/**
 * Per-slot combo counter using simulation time (world.time) per core_rules.md §8.4.
 * - Phase 1 (launch): expires after comboTimeout seconds of sim time.
 * - Entering Phase 2 (catalyst): resets all combos.
 * - Phase 2: no expiration timer.
 * - Phase 3 (fever): no expiration timer; resets at wave start when resetComboEachWave is true.
 */
export function createComboTracker(timeoutSeconds = null) {
  const isUnlimited = timeoutSeconds === null || timeoutSeconds === undefined || !Number.isFinite(timeoutSeconds);
  const entries = new Map(); // comboKey -> { combo, timer }

  function resetAll() {
    entries.clear();
  }

  function tick(dt, phase) {
    if (phase !== 'launch' || isUnlimited) return;
    for (const entry of entries.values()) {
      if (entry.timer > 0) {
        entry.timer = Math.max(0, entry.timer - dt);
        if (entry.timer === 0) {
          entry.combo = 0;
        }
      }
    }
  }

  function hit(comboKey, phase) {
    let entry = entries.get(comboKey);
    if (!entry) {
      entry = { combo: 0, timer: 0 };
      entries.set(comboKey, entry);
    }
    if (phase === 'launch' && !isUnlimited) {
      if (entry.timer > 0 && entry.combo > 0) {
        entry.combo += 1;
      } else {
        entry.combo = 1;
      }
      entry.timer = timeoutSeconds;
    } else {
      entry.combo += 1;
      entry.timer = Infinity;
    }
    return entry.combo;
  }

  function get(comboKey) {
    return entries.get(comboKey)?.combo ?? 0;
  }

  return {
    resetAll,
    tick,
    hit,
    get,
    snapshot: () => Object.fromEntries(Array.from(entries.entries()).map(([k, v]) => [k, { ...v }]))
  };
}
