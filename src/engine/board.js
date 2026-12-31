/**
 * Data-driven board builder with rebuildable spatial grid index.
 * Supports dynamic pin edits, gear attachments, slot splits, and compound slot divider lowering.
 * Pure module: no DOM, no rules dependency.
 */

export const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

export const pt = (x, y) => ({ x, y });

export function arcPoints(cx, cy, rx, ry, startDeg, endDeg, count) {
  const pts = [];
  for (let i = 0; i <= count; i++) {
    const a = (startDeg + ((endDeg - startDeg) * i) / count) * (Math.PI / 180);
    pts.push(pt(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry));
  }
  return pts;
}

export function quadraticPoints(a, b, c, count = 12) {
  const pts = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const s = 1 - t;
    pts.push(
      pt(
        s * s * a.x + 2 * s * t * b.x + t * t * c.x,
        s * s * a.y + 2 * s * t * b.y + t * t * c.y
      )
    );
  }
  return pts;
}

export function buildRailShape(id, kind, r, points, restitution, friction, extra = {}) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const segments = [];
  for (let i = 1; i < points.length; i++) {
    const start = points[i - 1];
    const end = points[i];
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const len2 = dx * dx + dy * dy;
    if (len2 > 1e-10) {
      segments.push({ x: start.x, y: start.y, dx, dy, inverseLength2: 1 / len2 });
    }
  }
  return {
    id,
    kind,
    r,
    points: points.map((p) => ({ x: p.x, y: p.y })),
    restitution,
    friction,
    segments,
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
    ...extra
  };
}

export function createBoard(config) {
  const width = config.size.w;
  const height = config.size.h;
  const ballRadius = config.ballRadius ?? 5.7;
  const cellSize = 32;
  const cols = Math.ceil(width / cellSize);
  const rows = Math.ceil(height / cellSize);

  const staticRails = config.rails.map((r) =>
    buildRailShape(r.id, r.kind, r.r, r.points, r.restitution, r.friction, {
      groupIndex: r.groupIndex ?? null,
      normalTopY: r.points[0]?.y ?? null,
      lowTopY: r.lowTopY ?? null,
      bottomY: r.points[r.points.length - 1]?.y ?? null
    })
  );

  const edges = config.slots.edges.slice();
  const groupCount = config.slots.groups ?? 5;
  const isSplit = (config.slots.isSplit ?? Array(groupCount).fill(false)).slice();

  const dividerNormalTop = config.slots.dividerNormalTop ?? 451;
  const dividerLowTop = config.slots.dividerLowTop ?? 494;
  const dividerBottom = config.slots.dividerBottom ?? 558;

  // Build major dividers between the 5 Wuxing slots and optional split dividers at each group's center.
  const majorDividers = [];
  for (let i = 1; i < edges.length - 1; i++) {
    const x = edges[i];
    majorDividers.push(
      buildRailShape(`divider-${i - 1}`, 'divider', 3.3, [pt(x, dividerNormalTop), pt(x, dividerBottom)], 0.45, 0.09, {
        dividerIndex: i - 1,
        xPos: x,
        normalTopY: dividerNormalTop,
        lowTopY: dividerLowTop,
        bottomY: dividerBottom,
        isLow: false
      })
    );
  }

  const splitDividers = [];
  for (let g = 0; g < groupCount; g++) {
    const x = (edges[g] + edges[g + 1]) * 0.5;
    splitDividers.push(
      buildRailShape(`split-${g}`, 'divider', 2.3, [pt(x, dividerNormalTop), pt(x, dividerBottom)], 0.45, 0.09, {
        groupIndex: g,
        xPos: x,
        normalTopY: dividerNormalTop,
        lowTopY: dividerLowTop,
        bottomY: dividerBottom,
        isLow: false
      })
    );
  }

  const initialPins = config.pins.map((p) => ({
    id: p.id,
    x: p.x,
    y: p.y,
    r: p.r ?? 4.65,
    bounce: p.bounce ?? 0.67,
    friction: p.friction ?? 0.115,
    element: p.element ?? null,
    level: p.level ?? 0,
    gear: p.gear ? { ...p.gear } : null
  }));

  const pins = initialPins.map((p) => ({
    ...p,
    gear: p.gear ? { ...p.gear } : null
  }));

  const pads = (config.pads ?? []).map((p) => ({
    id: p.id,
    kind: 'pad',
    x: p.x,
    y: p.y,
    r: p.r,
    facing: p.facing ?? 0,
    bounce: p.bounce ?? 0.85,
    friction: p.friction ?? 0.12
  }));

  const valves = (config.valves ?? []).map((v) => ({
    id: v.id,
    side: v.side ?? 'right',
    shelf: buildRailShape(`${v.id}-shelf`, 'valveTray', 2.2, v.shelfPoints, 0.4, 0.11),
    closedCircle: v.closedCircle
      ? { ...v.closedCircle }
      : { x: v.hinge.x, y: v.hinge.y, r: 12.5, bounce: 0.58, friction: 0.12 },
    rustyGuard: buildRailShape(`${v.id}-rusty`, 'valveGuard', 2.5, v.rustyPoints || v.figurePoints, 0.52, 0.08),
    figure: v.figurePoints ? buildRailShape(`${v.id}-figure`, 'valveGuard', 2.0, v.figurePoints, 0.57, 0.13) : null,
    hinge: { ...v.hinge },
    mouth: { ...v.mouth },
    entryX: v.entryX,
    innerX: v.innerX,
    openSeconds: v.openSeconds ?? 2.75
  }));

  const slots = {
    groups: groupCount,
    halfCount: groupCount * 2,
    edges,
    isSplit,
    steamJets: Array(groupCount * 2).fill(false),
    compoundRange: null, // { startHalf, endHalf } inclusive or null
    dividerNormalTop,
    dividerLowTop,
    dividerBottom,
    pocketVisualTop: config.slots.pocketVisualTop ?? 503,
    pocketVisualBottom: config.slots.pocketVisualBottom ?? 558,
    pocketTriggerY: config.slots.pocketTriggerY ?? 534,
    groupBounds: Array.from({ length: groupCount }, (_, g) => ({
      group: g,
      left: edges[g],
      right: edges[g + 1],
      cx: (edges[g] + edges[g + 1]) * 0.5
    })),
    halfBounds: Array.from({ length: groupCount * 2 }, (_, h) => {
      const g = Math.floor(h / 2);
      const mid = (edges[g] + edges[g + 1]) * 0.5;
      const left = h % 2 === 0 ? edges[g] : mid;
      const right = h % 2 === 0 ? mid : edges[g + 1];
      return { halfIndex: h, group: g, left, right, cx: (left + right) * 0.5 };
    })
  };

  let cells = [];

  function cellFor(x, y) {
    return clamp(Math.floor(y / cellSize), 0, rows - 1) * cols + clamp(Math.floor(x / cellSize), 0, cols - 1);
  }

  function applyDividerHeights() {
    const cr = slots.compoundRange;
    for (const d of majorDividers) {
      // major divider index i separates group i (halves 2i, 2i+1) and group i+1 (halves 2i+2, 2i+3)
      const leftHalf = d.dividerIndex * 2 + 1;
      const rightHalf = leftHalf + 1;
      const low = Boolean(cr && leftHalf >= cr.startHalf && rightHalf <= cr.endHalf);
      const topY = low ? d.lowTopY : d.normalTopY;
      if (d.isLow !== low) {
        d.isLow = low;
        d.points[0].y = topY;
        const rebuilt = buildRailShape(d.id, d.kind, d.r, d.points, d.restitution, d.friction);
        d.segments = rebuilt.segments;
        d.minY = rebuilt.minY;
        d.maxY = rebuilt.maxY;
      }
    }
    for (const d of splitDividers) {
      const g = d.groupIndex;
      const leftHalf = g * 2;
      const rightHalf = leftHalf + 1;
      const low = Boolean(cr && leftHalf >= cr.startHalf && rightHalf <= cr.endHalf);
      const topY = low ? d.lowTopY : d.normalTopY;
      if (d.isLow !== low) {
        d.isLow = low;
        d.points[0].y = topY;
        const rebuilt = buildRailShape(d.id, d.kind, d.r, d.points, d.restitution, d.friction);
        d.segments = rebuilt.segments;
        d.minY = rebuilt.minY;
        d.maxY = rebuilt.maxY;
      }
    }
  }

  function rebuildIndex() {
    applyDividerHeights();
    cells = Array.from({ length: cols * rows }, () => []);

    const surfaces = [
      ...staticRails.map((shape) => ({ shape, kind: shape.kind, segments: shape.segments })),
      ...majorDividers.map((shape) => ({ shape, kind: 'divider', segments: shape.segments })),
      ...splitDividers.map((shape) => ({ shape, kind: 'divider', splitGroup: shape.groupIndex, segments: shape.segments })),
      ...pins.map((shape) => ({
        shape,
        kind: 'pin',
        bounce: shape.bounce,
        friction: shape.friction,
        effRadius: shape.r + (shape.gear ? shape.gear.radiusDelta : 0)
      })),
      ...pads.map((shape) => ({
        shape,
        kind: 'pad',
        bounce: shape.bounce,
        friction: shape.friction,
        effRadius: shape.r
      }))
    ];

    for (let idx = 0; idx < cells.length; idx++) {
      const cx0 = (idx % cols) * cellSize;
      const cy0 = Math.floor(idx / cols) * cellSize;
      const cx1 = cx0 + cellSize;
      const cy1 = cy0 + cellSize;
      const cell = cells[idx];

      const maxBallRadius = ballRadius + 2.0;
      surfaces.forEach((surface, order) => {
        const { shape, segments } = surface;
        if (segments) {
          const rad = shape.r + maxBallRadius;
          const local = [];
          for (const s of segments) {
            const sx0 = Math.min(s.x, s.x + s.dx);
            const sx1 = Math.max(s.x, s.x + s.dx);
            const sy0 = Math.min(s.y, s.y + s.dy);
            const sy1 = Math.max(s.y, s.y + s.dy);
            if (sx0 - rad <= cx1 && sx1 + rad >= cx0 && sy0 - rad <= cy1 && sy1 + rad >= cy0) {
              local.push(s);
            }
          }
          if (local.length) {
            cell.push({ ...surface, segments: local, order });
          }
        } else {
          const rad = surface.effRadius + maxBallRadius;
          if (
            shape.x - rad <= cx1 &&
            shape.x + rad >= cx0 &&
            shape.y - rad <= cy1 &&
            shape.y + rad >= cy0
          ) {
            cell.push({ ...surface, order });
          }
        }
      });
    }
  }

  rebuildIndex();

  const board = {
    id: config.id,
    width,
    height,
    shiftY: config.shiftY ?? 0,
    ballRadius,
    launcher: { ...config.launcher },
    reservoir: {
      ...config.reservoir,
      outlets: config.reservoir.outlets.map((o) => ({ ...o }))
    },
    furnace: { ...config.furnace },
    staticRails,
    majorDividers,
    splitDividers,
    pins,
    pads,
    valves,
    slots,
    cellFor,
    getCell: (index) => cells[index],
    rebuildIndex,
    setSlotSplit(groupIndex, enabled) {
      if (groupIndex < 0 || groupIndex >= slots.groups) return;
      if (slots.isSplit[groupIndex] === Boolean(enabled)) return;
      slots.isSplit[groupIndex] = Boolean(enabled);
      rebuildIndex();
    },
    setAllSplits(enabled) {
      const next = Boolean(enabled);
      let changed = false;
      for (let g = 0; g < slots.groups; g++) {
        if (slots.isSplit[g] !== next) {
          slots.isSplit[g] = next;
          changed = true;
        }
      }
      if (changed) rebuildIndex();
    },
    setCompoundRange(range) {
      slots.compoundRange = range ? { startHalf: range.startHalf, endHalf: range.endHalf } : null;
      rebuildIndex();
    },
    setSteamJets(flags) {
      if (!Array.isArray(flags)) return;
      for (let i = 0; i < slots.halfCount; i++) {
        slots.steamJets[i] = Boolean(flags[i]);
      }
    },
    clearSteamJets() {
      for (let i = 0; i < slots.halfCount; i++) {
        slots.steamJets[i] = false;
      }
    },
    exportSteamJets() {
      return slots.steamJets.slice();
    },
    addPin(pin) {
      pins.push({
        id: pin.id,
        x: pin.x,
        y: pin.y,
        r: pin.r ?? 4.65,
        bounce: pin.bounce ?? 0.67,
        friction: pin.friction ?? 0.115,
        element: pin.element ?? null,
        level: pin.level ?? 0,
        gear: pin.gear ? { ...pin.gear } : null
      });
      rebuildIndex();
    },
    removePin(pinId) {
      const idx = pins.findIndex((p) => p.id === pinId);
      if (idx < 0) return false;
      pins.splice(idx, 1);
      rebuildIndex();
      return true;
    },
    updatePin(pinId, patch) {
      const pin = pins.find((p) => p.id === pinId);
      if (!pin) return false;
      Object.assign(pin, patch);
      rebuildIndex();
      return true;
    },
    resetPins() {
      pins.length = 0;
      for (const p of initialPins) {
        pins.push({ ...p, gear: p.gear ? { ...p.gear } : null });
      }
      rebuildIndex();
    },
    exportPinsState() {
      return pins.map((p) => ({
        id: p.id,
        x: p.x,
        y: p.y,
        r: p.r,
        bounce: p.bounce,
        friction: p.friction,
        element: p.element ?? null,
        level: p.level ?? 0,
        gear: p.gear ? { ...p.gear } : null
      }));
    },
    restorePinsState(savedPins) {
      if (!Array.isArray(savedPins)) return false;
      pins.length = 0;
      for (const p of savedPins) {
        pins.push({
          id: p.id,
          x: p.x,
          y: p.y,
          r: p.r ?? 4.65,
          bounce: p.bounce ?? 0.67,
          friction: p.friction ?? 0.115,
          element: p.element ?? null,
          level: p.level ?? 0,
          gear: p.gear ? { ...p.gear } : null
        });
      }
      rebuildIndex();
      return true;
    }
  };

  return board;
}
