/**
 * Unified cross-platform haptics helper.
 * - Android: standard navigator.vibrate() including tiered overdrive pulse frequencies.
 * - iOS 17.4+ (Safari / PWA): in-viewport non-zero-opacity native <input type="checkbox" switch>
 *   (pure web limitation: strong/continuous pulses require native app wrapper).
 */
export const HAPTIC_SWITCH_ID = 'pachinchemyHapticSwitch';

export function createHaptics() {
  let enabled = true;
  let lastTriggerAt = 0;
  let overdriveTimer = null;
  let overdriveTier = 0;

  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const hasVibrate = typeof navigator.vibrate === 'function';

  let switchLabel = null;
  let switchInput = null;
  if (typeof document !== 'undefined') {
    switchInput = document.createElement('input');
    switchInput.type = 'checkbox';
    switchInput.id = HAPTIC_SWITCH_ID;
    switchInput.setAttribute('switch', '');
    switchInput.tabIndex = -1;
    switchInput.setAttribute('aria-hidden', 'true');
    switchInput.style.cssText =
      'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0.001;pointer-events:none;z-index:-1;';

    switchLabel = document.createElement('label');
    switchLabel.htmlFor = HAPTIC_SWITCH_ID;
    switchLabel.setAttribute('aria-hidden', 'true');
    switchLabel.style.cssText =
      'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0.001;pointer-events:none;z-index:-1;';

    document.body.appendChild(switchInput);
    document.body.appendChild(switchLabel);
  }

  function triggerIOSSwitch() {
    if (!switchLabel) return;
    const now = performance.now();
    if (now - lastTriggerAt < 35) return;
    lastTriggerAt = now;
    try {
      switchLabel.click();
    } catch {}
  }

  function vibratePattern(pattern) {
    if (!hasVibrate) return false;
    try {
      return navigator.vibrate(pattern);
    } catch {
      return false;
    }
  }

  function stopOverdrive() {
    overdriveTier = 0;
    if (overdriveTimer !== null) {
      clearInterval(overdriveTimer);
      overdriveTimer = null;
    }
    if (!isIOS && hasVibrate) {
      try { navigator.vibrate(0); } catch {}
    }
  }

  /**
   * Tiered Android overdrive vibration pulse frequencies:
   * - Tier 1 (50-74%): 14ms pulse every 160ms
   * - Tier 2 (75-94%): 22ms pulse every 110ms
   * - Tier 3 (95-100%): 32ms pulse every 85ms
   */
  function updateOverdrive(active, power = 0) {
    if (!enabled || !active || isIOS || !hasVibrate) {
      stopOverdrive();
      return;
    }
    const tier = power >= 95 ? 3 : power >= 75 ? 2 : 1;
    if (tier === overdriveTier && overdriveTimer !== null) return;

    stopOverdrive();
    overdriveTier = tier;
    const cfg = tier === 3
      ? { pulse: 32, interval: 85 }
      : tier === 2
        ? { pulse: 22, interval: 110 }
        : { pulse: 14, interval: 160 };

    vibratePattern(cfg.pulse);
    overdriveTimer = setInterval(() => {
      if (!enabled) {
        stopOverdrive();
        return;
      }
      vibratePattern(cfg.pulse);
    }, cfg.interval);
  }

  return {
    isIOS,
    switchId: HAPTIC_SWITCH_ID,
    isEnabled: () => enabled,
    setEnabled(flag) {
      enabled = Boolean(flag);
      if (!enabled) stopOverdrive();
    },
    tap() {
      if (!enabled) return;
      if (isIOS) triggerIOSSwitch();
      else vibratePattern(10);
    },
    ratchet(overdrive = false) {
      if (!enabled) return;
      if (isIOS) triggerIOSSwitch();
      else vibratePattern(overdrive ? 18 : 8);
    },
    updateOverdrive,
    stopOverdrive,
    launch() {
      stopOverdrive();
      if (!enabled) return;
      if (isIOS) triggerIOSSwitch();
      else vibratePattern(24);
    },
    heavy() {
      if (!enabled) return;
      if (!isIOS) vibratePattern([24, 28, 42]);
    },
    denied() {
      if (!enabled) return;
      if (isIOS) triggerIOSSwitch();
      else vibratePattern([18, 36, 18]);
    }
  };
}
