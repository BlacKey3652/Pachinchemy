/**
 * Unified cross-platform haptics helper (FB-005).
 * - Android: uses standard navigator.vibrate() with custom durations/patterns.
 * - iOS 17.4+ (Safari / PWA): uses an in-viewport, non-zero-opacity native
 *   <input type="checkbox" switch> toggled via its <label> during user gestures.
 *   (Note: off-screen left:-9999px or opacity:0 suppresses WebKit Taptic Engine!)
 */
export const HAPTIC_SWITCH_ID = 'pachinchemyHapticSwitch';

export function createHaptics() {
  let enabled = true;
  let lastTriggerAt = 0;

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
    // Must stay inside viewport with non-zero opacity so iOS WebKit fires Taptic Engine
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

  return {
    isIOS,
    switchId: HAPTIC_SWITCH_ID,
    isEnabled: () => enabled,
    setEnabled(flag) {
      enabled = Boolean(flag);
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
    launch() {
      if (!enabled) return;
      if (isIOS) triggerIOSSwitch();
      else vibratePattern(24);
    },
    heavy() {
      if (!enabled) return;
      if (!isIOS) vibratePattern([24, 28, 42]);
    }
  };
}
