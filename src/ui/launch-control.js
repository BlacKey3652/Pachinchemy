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
  onRatchetTick
}) {
  const screen = document.getElementById('phoneScreen');
  const knob = document.getElementById('plungerKnob');
  const hitZone = document.getElementById('plungerHitZone');
  const dock = document.getElementById('bottomDock');

  const ROD_MAX_PX = 74;

  const state = {
    pulling: false,
    pullPx: 0,
    power: 0,
    rodMaxPx: ROD_MAX_PX,
    lastDetent: 0,
    dragLockUntil: 0
  };

  function getMaxTravelPx() {
    const dockH = dock.offsetHeight || 184;
    const knobH = knob.offsetHeight || 28;
    const safeBot = parseFloat(getComputedStyle(dock).paddingBottom) || 6;
    // Keep knob completely inside the visible bottom dock without getting clipped by overflow:hidden
    return Math.max(104, dockH - knobH - Math.max(4, safeBot * 0.45));
  }

  function updateKnobVisual() {
    const overRod = state.pulling && state.pullPx > ROD_MAX_PX;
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
      const maxPull = getMaxTravelPx();
      const pullPx = Math.min(maxPull, belowPx);
      const u = pullPx / maxPull;
      // Elastic progressive curve: at ROD_MAX_PX (~42% travel) power is ~36% (< 50%).
      const power = Math.round((0.68 * u + 0.32 * u * u) * 100);

      state.pullPx = pullPx;
      state.power = power;

      const detent = Math.floor(power / 10);
      if (detent !== state.lastDetent) {
        state.lastDetent = detent;
        if (detent > 0) {
          onRatchetTick?.(power);
          haptics?.ratchet(pullPx > ROD_MAX_PX);
        }
      }

      updateKnobVisual();
    });

    el.addEventListener('pointerup', finish);
    el.addEventListener('pointercancel', finish);
    el.addEventListener('lostpointercapture', finish);
  }

  bindSurface(hitZone);
  bindSurface(knob);

  function syncMode(isP0) {
    hitZone.classList.toggle('hidden', !isP0);
    knob.textContent = 'T1';
    knob.title = isP0
      ? 'P0 待發射：下拉到底蓄力（超出推桿行程開始高張力震動）'
      : '非發射階段：滑動介面抽屜';
  }

  return {
    state,
    syncMode,
    getDragLockUntil: () => state.dragLockUntil
  };
}
