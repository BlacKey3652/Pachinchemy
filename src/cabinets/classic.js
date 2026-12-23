/**
 * Prima Materia (原質機台) — base cabinet layout configuration.
 * Exact 400 x 560 logical coordinates with +8 upper-playfield shift per docs/ui_layout.md §3.3.
 * Pure data module: no DOM, no rules dependency.
 */
import { arcPoints, pt, quadraticPoints } from '../engine/board.js';

export const SHIFT_Y = 8;

const PIN_ROWS = [
  [82, [183]],
  [107, [124, 242]],
  [137, [86, 177, 276]],
  [159, [141, 223]],
  [185, [89]],  // Former left upper round bumper converted to regular copper pin
  [199, [186]],
  [205, [279]], // Former right upper round bumper converted to regular copper pin
  [230, [148, 219]],
  [258, [64, 304]],
  [282, [119, 181, 246]],
  [306, [86, 277]],
  [345, [62, 303]],
  [382, [90, 279]],
  [412, [122, 246]]
];

// Fixed test set of 4 element pins (1 each: fire, water, air, earth) on symmetric mid-board pins
const TEST_ELEMENT_PINS = {
  1: 'fire',   // (124, 115)
  2: 'water',  // (242, 115)
  15: 'air',   // (119, 290)
  17: 'earth'  // (246, 290)
};

const pins = [];
for (const [y, xs] of PIN_ROWS) {
  for (const x of xs) {
    const idx = pins.length;
    const element = TEST_ELEMENT_PINS[idx] ?? null;
    pins.push({
      id: `pin-${idx}`,
      x,
      y: y + SHIFT_Y,
      r: 4.65,
      bounce: 0.67,
      friction: 0.115,
      element,
      level: element ? 1 : 0,
      gear: null
    });
  }
}

export const CLASSIC_CABINET = {
  id: 'prima_materia',
  name: '原質',
  subtitle: '黃銅鍋爐偶',
  bossName: '黃銅鍋爐偶',
  cardSlotCap: 5,
  feverRuleset: 'standard',
  pressureTier: 1,
  shiftY: SHIFT_Y,
  size: { w: 400, h: 560 },
  ballRadius: 5.7,
  launcher: {
    spawnX: 374,
    spawnY: 520 + SHIFT_Y,
    clearY: 498 + SHIFT_Y,
    minSpeed: 944,
    powerSpeed: 72,
    speedJitter: 13,
    relaunchSpeed: 1055
  },
  rails: [
    {
      id: 'hood',
      kind: 'arch',
      r: 3,
      points: arcPoints(199, 201 + SHIFT_Y, 187, 181, -180, 0, 52),
      restitution: 0.34,
      friction: 0.035
    },
    {
      id: 'left-wall',
      kind: 'wall',
      r: 3,
      points: [pt(12, 201 + SHIFT_Y), pt(12, 558)],
      restitution: 0.61,
      friction: 0.12
    },
    {
      id: 'shooter-wall',
      kind: 'wall',
      r: 3,
      points: [pt(386, 201 + SHIFT_Y), pt(386, 558)],
      restitution: 0.45,
      friction: 0.055
    },
    {
      id: 'inside-shooter',
      kind: 'launcher',
      r: 3,
      points: [...arcPoints(191, 194 + SHIFT_Y, 164, 158, -39, 0, 14), pt(355, 558)],
      restitution: 0.53,
      friction: 0.06
    },
    // 4 curved guide & cup rails surrounding the central furnace
    {
      id: 'left-guide',
      kind: 'guide',
      r: 4.1,
      points: quadraticPoints(pt(119, 344 + SHIFT_Y), pt(137, 321 + SHIFT_Y), pt(164, 316 + SHIFT_Y)),
      restitution: 0.58,
      friction: 0.13
    },
    {
      id: 'right-guide',
      kind: 'guide',
      r: 4.1,
      points: quadraticPoints(pt(204, 317 + SHIFT_Y), pt(228, 321 + SHIFT_Y), pt(247, 342 + SHIFT_Y)),
      restitution: 0.58,
      friction: 0.13
    },
    {
      id: 'left-cup',
      kind: 'cup',
      r: 4.0,
      points: quadraticPoints(pt(142, 386 + SHIFT_Y), pt(158, 397 + SHIFT_Y), pt(173, 399 + SHIFT_Y)),
      restitution: 0.42,
      friction: 0.10
    },
    {
      id: 'right-cup',
      kind: 'cup',
      r: 4.0,
      points: quadraticPoints(pt(195, 399 + SHIFT_Y), pt(211, 397 + SHIFT_Y), pt(226, 386 + SHIFT_Y)),
      restitution: 0.42,
      friction: 0.10
    }
  ],
  pins,
  pads: [
    { id: 'left-pad', x: 12, y: 280 + SHIFT_Y, r: 21, facing: 1, bounce: 0.85, friction: 0.12 },
    { id: 'right-pad', x: 355, y: 300 + SHIFT_Y, r: 21, facing: -1, bounce: 0.85, friction: 0.12 }
  ],
  reservoir: {
    x: 198,
    y: 11 + SHIFT_Y,
    width: 78,
    height: 21,
    outlets: [pt(176, 23 + SHIFT_Y), pt(198, 23 + SHIFT_Y), pt(220, 23 + SHIFT_Y)],
    releaseY: 32.5 + SHIFT_Y
  },
  furnace: {
    x: 184,
    y: 367 + SHIFT_Y,
    r: 21,
    captureR: 17
  },
  valves: [
    {
      id: 'valve-right',
      side: 'right',
      shelfPoints: [
        pt(282, 348 + SHIFT_Y),
        pt(266, 358 + SHIFT_Y),
        pt(248, 363 + SHIFT_Y),
        pt(226, 367 + SHIFT_Y),
        pt(204, 371 + SHIFT_Y),
        pt(193, 374 + SHIFT_Y)
      ],
      figurePoints: [
        pt(250, 351 + SHIFT_Y),
        pt(245, 340 + SHIFT_Y),
        pt(246, 335 + SHIFT_Y),
        pt(252, 330 + SHIFT_Y),
        pt(256, 322 + SHIFT_Y),
        pt(265, 322 + SHIFT_Y),
        pt(271, 329 + SHIFT_Y),
        pt(278, 333 + SHIFT_Y),
        pt(279, 339 + SHIFT_Y),
        pt(273, 348 + SHIFT_Y),
        pt(266, 354 + SHIFT_Y),
        pt(255, 354 + SHIFT_Y),
        pt(250, 351 + SHIFT_Y)
      ],
      hinge: pt(262, 357 + SHIFT_Y),
      mouth: { left: 255, right: 273, y: 340 + SHIFT_Y },
      entryX: 248,
      innerX: 220,
      openSeconds: 2.75
    }
  ],
  slots: {
    groups: 5,
    halfCount: 10,
    edges: [12, 80.6, 149.2, 217.8, 286.4, 355],
    isSplit: [false, false, false, false, false],
    dividerNormalTop: 443 + SHIFT_Y, // 451
    dividerLowTop: 486 + SHIFT_Y,    // 494
    dividerBottom: 558,
    pocketVisualTop: 503,
    pocketVisualBottom: 558,
    pocketTriggerY: 526 + SHIFT_Y    // 534
  }
};
