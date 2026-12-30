/**
 * Deterministic 32-bit PRNG (Mulberry32) for reproducible runs and replays.
 * Pure module: no DOM, no rules dependency.
 */
export function normalizeSeed(seed) {
  if (typeof seed === 'string') {
    const trimmed = seed.trim();
    if (/^\d+$/.test(trimmed)) {
      return (Number(trimmed) >>> 0);
    }
    let h = 2166136261 >>> 0;
    for (let i = 0; i < trimmed.length; i++) {
      h ^= trimmed.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }
  if (Number.isFinite(seed)) {
    return (Math.floor(seed) >>> 0);
  }
  return 0x51a7c0de;
}

export function createRng(seed = 1) {
  let state = normalizeSeed(seed);

  function nextUint32() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  }

  function next() {
    return nextUint32() / 0x100000000;
  }

  function int(limit) {
    const n = Math.floor(limit);
    if (n <= 1) return 0;
    const bound = 4294967296 - (4294967296 % n);
    let x = nextUint32();
    while (x >= bound) x = nextUint32();
    return x % n;
  }

  function range(min, max) {
    return min + next() * (max - min);
  }

  function shuffle(array) {
    for (let i = array.length - 1; i > 0; i--) {
      const j = int(i + 1);
      const tmp = array[i];
      array[i] = array[j];
      array[j] = tmp;
    }
    return array;
  }

  function fork(salt = 0) {
    const s = (state ^ Math.imul(normalizeSeed(salt) + 1, 0x9e3779b1)) >>> 0;
    return createRng(s);
  }

  return {
    nextUint32,
    next,
    int,
    range,
    shuffle,
    fork,
    getState: () => state,
    setState: (s) => { state = s >>> 0; }
  };
}
