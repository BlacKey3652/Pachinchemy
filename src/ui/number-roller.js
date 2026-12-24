/**
 * Lightweight rAF-driven numeric roller (FB-032).
 * Zero timers/intervals; skips DOM writes whenever rounded formatted text is unchanged.
 */
export function createNumberRoller({
  initial = 0,
  duration = 0.28,
  format = (n) => Math.round(n).toLocaleString(),
  onRender = null
} = {}) {
  let current = Number.isFinite(initial) ? initial : 0;
  let startVal = current;
  let target = current;
  let elapsed = 0;
  let dur = Math.max(0.01, duration);
  let active = false;
  let lastText = null;

  function emitIfChanged(val, force = false) {
    if (!onRender) return;
    const txt = format(val);
    if (force || txt !== lastText) {
      lastText = txt;
      onRender(txt, val);
    }
  }

  function snap(val, force = false) {
    const v = Number.isFinite(val) ? val : 0;
    current = v;
    startVal = v;
    target = v;
    elapsed = 0;
    active = false;
    emitIfChanged(v, force);
  }

  function setTarget(val, opts = {}) {
    const next = Number.isFinite(val) ? val : 0;
    const hasStartFrom = Number.isFinite(opts.startFrom);
    if (!hasStartFrom && Math.abs(next - target) < 1e-6 && !active) {
      emitIfChanged(next, false);
      return;
    }
    if (hasStartFrom) {
      current = opts.startFrom;
      emitIfChanged(current, false);
    }
    startVal = current;
    target = next;
    dur = Math.max(0.04, Number.isFinite(opts.duration) ? opts.duration : duration);
    elapsed = 0;
    active = Math.abs(target - startVal) >= 0.5;
    if (!active) {
      current = target;
      emitIfChanged(current, false);
    }
  }

  function update(dtSec, speedMult = 1) {
    if (!active) return false;
    elapsed += Math.max(0, dtSec) * Math.max(0.1, speedMult);
    const t = Math.min(1, elapsed / dur);
    // easeOutCubic
    const ease = 1 - Math.pow(1 - t, 3);
    current = startVal + (target - startVal) * ease;
    if (t >= 1) {
      current = target;
      active = false;
    }
    emitIfChanged(current, false);
    return active;
  }

  return {
    snap,
    setTarget,
    update,
    getCurrent: () => current,
    getTarget: () => target,
    isActive: () => active
  };
}
