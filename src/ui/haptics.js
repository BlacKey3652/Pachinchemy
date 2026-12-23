/**
 * Unified cross-platform haptics helper (FB-005).
 * - Android: uses standard navigator.vibrate() with custom durations/patterns.
 * - iOS 17.4+ (Safari / PWA): uses a hidden native <input type="checkbox" switch>
 *   toggled inside user-gesture handlers to trigger real Taptic Engine light feedback.
 */
export function createHaptics() {
  let enabled = true;
  let lastTriggerAt = 0;

  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const hasVibrate = typeof navigator.vibrate === 'function';

  // Build offscreen native iOS switch element for Taptic Engine taps
  let switchLabel = null;
  let switchInput = null;
  if (typeof document !== 'undefined') {
    switchLabel = document.createElement('label');
    switchLabel.setAttribute('aria-hidden', 'true');
    switchLabel.style.cssText =
      'position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden;';
    switchInput = document.createElement('input');
    switchInput.type = 'checkbox';
    switchInput.setAttribute('switch', '');
    switchInput.tabIndex = -1;
    switchLabel.appendChild(switchInput);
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
    isEnabled: () => enabled,
    setEnabled(flag) {
      enabled = Boolean(flag);
    },
    tap() {
      if (!enabled) return;
      if (isIOS) triggerIOSSwitch();
      else vibratePattern(8);
    },
    ratchet(overdrive = false) {
      if (!enabled) return;
      if (isIOS) triggerIOSSwitch();
      else vibratePattern(overdrive ? 16 : 7);
    },
    launch() {
      if (!enabled) return;
      if (isIOS) triggerIOSSwitch();
      else vibratePattern(22);
    },
    heavy() {
      if (!enabled) return;
      // Non-gesture physics events only vibrate on Android (iOS ignores outside user gesture)
      if (!isIOS) vibratePattern([24, 28, 42]);
    }
  };
}
