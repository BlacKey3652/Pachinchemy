/**
 * Card registry & slot helpers.
 * Prototype intentionally registers zero playable cards while reserving the full interface.
 */
const registry = new Map();

export const CardRegistry = {
  register(def) {
    if (!def || !def.id) throw new Error('Card definition requires an id');
    registry.set(def.id, def);
  },
  get(id) {
    return registry.get(id) ?? null;
  },
  list() {
    return Array.from(registry.values());
  },
  size() {
    return registry.size;
  },
  clear() {
    registry.clear();
  }
};

export function createEmptySlots(cap = 5) {
  return Array.from({ length: cap }, () => null);
}
