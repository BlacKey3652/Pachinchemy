/**
 * Unified floating brass plunger control:
 * - In P0 (ready): full-bottom pull-down launch charging with elastic curve (<50% at push-rod stop),
 *   overdrive vibration/haptics, 10% ratchet ticks, card-slot lockout while pulling,
 *   and 0.35s post-release drawer slide cooldown.
 * - Outside P0: mechanically locked handle driven by dock.js continuous drag.
 */
export function createLaunchControl({
  isP0Active,
  getPhoneScale,
  haptics,
  onPullStart,
  onFire,
  onRatchetTick,
  onOverdriveTick
}) {
  const screen = document.getElementById('phoneScreen');
  const knob = document.getElementById('plungerKnob');
  const hitZone = document.getElementById('plungerHitZone');
  const dock = document.getElementById('bottomDock');

  let rodMaxPx = 46;
  let overdriveTimer = null;
  let overdriveSoundTier = 0;

  function stopOverdriveSound() {
    overdriveSoundTier = 0;
    if (overdriveTimer !== null) {
      clearInterval(overdriveTimer);
      overdriveTimer = null;
    }
  }

  const state = {
    pulling: false,
    pullPx: 0,
    power: 0,
    rodMaxPx,
    lastDetent: 0,
    dragLockUntil: 0
  };

  function getPowerMaxPullPx() {
    const dockH = dock.offsetHeight || 184;
    // Slightly raised 100% pull distance so thumbs don't need to reach the very bottom edge
    return Math.round(Math.min(118, Math.max(92, dockH * 0.66)));
  }

  function getVisualMaxPullPx(powerMax) {
    const dockH = dock.offsetHeight || 184;
    const knobH = knob.offsetHeight || 26;
    const safeBot = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-bottom-pad')) || 0;
    // Knob continues tracking finger smoothly all the way to bottom of dock (power stays locked at 100%)
    return Math.max(powerMax, Math.round(dockH - knobH - Math.max(4, safeBot * 0.4)));
  }

  function updateKnobVisual() {
    const overRod = state.pulling && state.pullPx > state.rodMaxPx;
    knob.classList.toggle('pulling', state.pulling);
    knob.classList.toggle('overdrive', overRod);
    knob.style.transform = state.pullPx > 0 ? `translate3d(0, ${state.pullPx.toFixed(1)}px, 0)` : '';
  }

  function bindSurface(el) {
    let active = false;
    let restKnobY = 0;

    function finish() {
      if (!active) return;
      active = false;
      const firedPower = state.power;
      state.pulling = false;
      state.pullPx = 0;
      state.power = 0;
      state.lastDetent = 0;
      screen.classList.remove('plunger-pulling');
      stopOverdriveSound();
      haptics?.stopOverdrive();
      updateKnobVisual();

      if (firedPower >= 5) {
        state.dragLockUntil = performance.now() + 350;
        haptics?.launch();
        onFire?.(firedPower / 100);
      }
    }

    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (!isP0Active()) return;
      e.stopPropagation();

      active = true;
      state.pulling = true;
      state.pullPx = 0;
      state.power = 0;
      state.lastDetent = 0;

      screen.classList.add('plunger-pulling');
      const rect = knob.getBoundingClientRect();
      restKnobY = rect.top + rect.height * 0.5;
      onPullStart?.();
      try { el.setPointerCapture(e.pointerId); } catch {}
    });

    el.addEventListener('pointermove', (e) => {
      if (!active) return;
      if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
        finish();
        return;
      }

      const scale = getPhoneScale() || 1;
      const belowPx = Math.max(0, (e.clientY - restKnobY) / scale);
      const powerMaxPull = getPowerMaxPullPx();
      const visualMaxPull = getVisualMaxPullPx(powerMaxPull);
      rodMaxPx = Math.round(powerMaxPull * 0.44);
      state.rodMaxPx = rodMaxPx;
      const pullPx = Math.min(visualMaxPull, belowPx);
      const u = Math.min(1, pullPx / powerMaxPull);
      // Elastic progressive curve: at rodMaxPx (44% of powerMaxPull) power is ~36% (< 50%),
      // reaching 100% comfortably at powerMaxPull while knob can still be pulled to dock bottom.
      const power = Math.round((0.68 * u + 0.32 * u * u) * 100);
      const overRod = pullPx > rodMaxPx;

      state.pullPx = pullPx;
      state.power = power;

      const detent = Math.floor(power / 10);
      if (detent !== state.lastDetent) {
        state.lastDetent = detent;
        if (detent > 0) {
          onRatchetTick?.(power);
          if (!overRod) haptics?.ratchet(false);
        }
      }
      if (overRod) {
        const tier = power >= 95 ? 3 : power >= 75 ? 2 : 1;
        if (tier !== overdriveSoundTier || overdriveTimer === null) {
          stopOverdriveSound();
          overdriveSoundTier = tier;
          const intervalMs = tier === 3 ? 85 : tier === 2 ? 110 : 160;
          onOverdriveTick?.(power);
          overdriveTimer = setInterval(() => {
            if (!state.pulling || state.pullPx <= state.rodMaxPx) {
              stopOverdriveSound();
              return;
            }
            onOverdriveTick?.(state.power);
          }, intervalMs);
        }
      } else {
        stopOverdriveSound();
      }
      haptics?.updateOverdrive(overRod, power);

      updateKnobVisual();
    });

    el.addEventListener('pointerup', finish);
    el.addEventListener('pointercancel', finish);
    el.addEventListener('lostpointercapture', finish);
  }

  bindSurface(hitZone);
  bindSurface(knob);

  let frozenLocked = false;
  let releaseTimer = null;

  function invertPowerToPullPx(power01) {
    const p = Math.max(0.05, Math.min(1, Number.isFinite(power01) ? power01 : 0.5));
    // Invert 0.32*u^2 + 0.68*u - p = 0
    const u = Math.max(0, Math.min(1, (-0.68 + Math.sqrt(0.68 * 0.68 + 4 * 0.32 * p)) / (2 * 0.32)));
    const powerMaxPull = getPowerMaxPullPx();
    rodMaxPx = Math.round(powerMaxPull * 0.44);
    state.rodMaxPx = rodMaxPx;
    return u * powerMaxPull;
  }

  function setFrozenPower(power01) {
    clearTimeout(releaseTimer);
    stopOverdriveSound();
    knob.classList.remove('releasing');
    if (power01 === null || power01 === undefined) {
      frozenLocked = false;
      knob.classList.remove('frozen-locked');
      state.pulling = false;
      state.pullPx = 0;
      state.power = 0;
      updateKnobVisual();
      return;
    }
    const pullPx = invertPowerToPullPx(power01);
    frozenLocked = true;
    state.pulling = true;
    state.pullPx = pullPx;
    state.power = Math.round(Math.max(0.05, Math.min(1, power01)) * 100);
    knob.classList.add('frozen-locked');
    updateKnobVisual();
  }

  function playReleaseAnim(onDone) {
    clearTimeout(releaseTimer);
    knob.classList.add('releasing');
    // ~0.16s jitter hold then ~0.24s spring snap-back (~0.4s total)
    releaseTimer = setTimeout(() => {
      knob.classList.remove('releasing', 'frozen-locked');
      frozenLocked = false;
      state.pulling = false;
      state.pullPx = 0;
      state.power = 0;
      updateKnobVisual();
      releaseTimer = setTimeout(() => onDone?.(), 240);
    }, 160);
  }

  function syncMode(isP0) {
    hitZone.classList.toggle('hidden', !isP0 || frozenLocked);
    knob.textContent = 'T1';
    knob.title = frozenLocked
      ? '中離回歸凍結態：點擊畫面續播'
      : isP0
        ? 'P0 待機：下拉蓄力發射（超出推桿行程開始高張力震動）'
        : '非發射階段：滑動介面抽屜';
  }

  return {
    state,
    syncMode,
    setFrozenPower,
    playReleaseAnim,
    isFrozen: () => frozenLocked,
    getDragLockUntil: () => state.dragLockUntil
  };
}
