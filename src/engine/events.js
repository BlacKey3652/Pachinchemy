/**
 * Pure simulation event type constants emitted by World.update(dt).
 */
export const ENGINE_EVENTS = Object.freeze({
  LAUNCH: 'launch',
  SPAWN: 'spawn',
  HIT: 'hit',
  HOLE: 'hole',
  VALVE_OPEN: 'valveOpen',
  VALVE_CLOSE: 'valveClose',
  SPLIT: 'split',
  SCORE: 'score'
});
