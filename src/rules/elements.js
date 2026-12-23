/**
 * Four-element pin activation timer & resonance controller per core_rules.md §5.
 * Timers count down strictly in simulation time only while active balls exist on the board.
 */
import { TUNING } from './tuning.js';

export const ELEMENTS = Object.freeze(['fire', 'water', 'air', 'earth']);

export function createElementController(options = {}) {
  const durations = options.durations ?? TUNING.ELEMENT_DURATIONS;
  const resonanceScale = options.resonanceScale ?? TUNING.RESONANCE_FURNACE_SCALE;
  const resonanceDuration = options.resonanceDuration ?? TUNING.RESONANCE_DURATION;

  const timers = { fire: 0, water: 0, air: 0, earth: 0 };
  let resonanceRemaining = 0;

  function reset() {
    for (const el of ELEMENTS) timers[el] = 0;
    resonanceRemaining = 0;
  }

  function activate(element, level = 1, furnaceOpen = true, onHook = null) {
    if (!ELEMENTS.includes(element) || level <= 0) return { triggeredResonance: false, isNew: false };
    const lv = Math.min(durations.length - 1, Math.max(1, level | 0));
    const wasActive = timers[element] > 0;
    const isNew = !wasActive;
    timers[element] = Math.max(timers[element], durations[lv]);

    if (onHook) {
      onHook('onElementActivate', { element, level: lv, isNew, remaining: timers[element] });
    }

    if (resonanceRemaining <= 0 && ELEMENTS.every((el) => timers[el] > 0)) {
      if (furnaceOpen) {
        resonanceRemaining = resonanceDuration;
        if (onHook) onHook('onResonanceTrigger', { furnaceOpen: true, scale: resonanceScale, duration: resonanceDuration });
      } else {
        for (const el of ELEMENTS) timers[el] = 0;
        if (onHook) onHook('onResonanceTrigger', { furnaceOpen: false, scale: 1.0, duration: 0 });
      }
      return { triggeredResonance: true, furnaceOpen, isNew };
    }
    return { triggeredResonance: false, isNew };
  }

  function tick(dt, hasActiveBalls, onHook = null) {
    if (!hasActiveBalls) return;

    if (resonanceRemaining > 0) {
      resonanceRemaining = Math.max(0, resonanceRemaining - dt);
      if (resonanceRemaining === 0) {
        for (const el of ELEMENTS) {
          if (timers[el] > 0) {
            timers[el] = 0;
            if (onHook) onHook('onElementExpire', { element: el });
          }
        }
      }
      return;
    }

    for (const el of ELEMENTS) {
      if (timers[el] > 0) {
        timers[el] = Math.max(0, timers[el] - dt);
        if (timers[el] === 0 && onHook) {
          onHook('onElementExpire', { element: el });
        }
      }
    }
  }

  /**
   * Non-linear stepped brightness per core_rules.md §1:
   * - 0: off
   * - (0, lv1]: baseline brightness + near-expiry subtle blink
   * - (lv1, lv3]: linear ramp from baseline up to full brightness
   */
  function getBrightness(element) {
    const t = timers[element] || 0;
    if (t <= 0) return { active: false, brightness: 0, blink: false };
    const lv1 = durations[1] || 5;
    const lv3 = durations[3] || 13;
    if (t <= lv1) {
      return { active: true, brightness: 0.42, blink: t <= Math.min(1.6, lv1 * 0.4) };
    }
    const frac = Math.min(1, (t - lv1) / Math.max(0.01, lv3 - lv1));
    return { active: true, brightness: 0.42 + frac * 0.58, blink: false };
  }

  return {
    timers,
    reset,
    activate,
    tick,
    getBrightness,
    isResonating: () => resonanceRemaining > 0,
    getFurnaceScaleMult: () => (resonanceRemaining > 0 ? resonanceScale : 1.0),
    getSnapshot: () => ({
      timers: { ...timers },
      resonanceRemaining,
      brightness: Object.fromEntries(ELEMENTS.map((el) => [el, getBrightness(el)]))
    })
  };
}
