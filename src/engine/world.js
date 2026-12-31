/**
 * Fixed-timestep (1/240s) deterministic marble physics world.
 * Outputs events[] from update(dt) without importing rules or touching DOM.
 */
import { createRng } from './rng.js';
import { ENGINE_EVENTS } from './events.js';
import { clamp } from './board.js';
import { clampMass, collideBalls, collideCircle, collideRail } from './collide.js';

export const STEP = 1 / 240;
export const GRAVITY = 945;
const MAX_SPEED = 1450;

export class World {
  constructor(board, options = {}) {
    this.board = board;
    this.rng = createRng(options.seed ?? 1);
    this.reset(options.seed ?? 1);
  }

  reset(seed) {
    if (seed !== undefined) {
      this.rng = createRng(seed);
    }
    this.time = 0;
    this.remainder = 0;
    this.nextBallId = 1;
    this.nextSplitGroupId = 1;
    this.balls = [];
    this.returnQueue = [];
    this.events = [];

    this.furnace = {
      x: this.board.furnace.x,
      y: this.board.furnace.y,
      r: this.board.furnace.r,
      captureR: this.board.furnace.captureR,
      isOpen: true,
      scale: 1.0
    };

    // Dual-layer cabinet nudge state (strong rigid-body contact transfer + light directional global inertia)
    this.nudge = {
      active: false,
      time: 0,
      duration: 0.16,
      ampX: 0,
      ampY: 0,
      vx: 0,
      vy: 0,
      lastAt: -999,
      cooldown: 0.32
    };

    this.valves = this.board.valves.map((v) => ({
      def: v,
      active: true,
      open: false,
      remaining: 0,
      fold: 0,
      openingId: 0,
      openerId: null,
      claimed: false,
      occupied: false,
      openingObj: null,
      rusty: false,
      permanentOpen: false,
      extraOpenSeconds: 0
    }));
  }

  setFurnace({ isOpen, scale } = {}) {
    if (typeof isOpen === 'boolean') this.furnace.isOpen = isOpen;
    if (Number.isFinite(scale) && scale > 0) this.furnace.scale = scale;
  }

  setValvesActive(active) {
    const flag = Boolean(active);
    for (const v of this.valves) {
      v.active = flag;
      if (!flag) {
        v.open = false;
        v.remaining = 0;
        v.fold = 0;
        v.occupied = false;
        v.claimed = false;
        v.openerId = null;
        v.openingObj = null;
      } else if (v.permanentOpen) {
        v.open = true;
        v.fold = 1;
      }
    }
    if (!flag) {
      for (const b of this.balls) {
        if (b.valveRoute) b.valveRoute = null;
      }
    }
  }

  setValveConfig({ rusty, permanentOpen, extraOpenSeconds } = {}) {
    for (const v of this.valves) {
      if (typeof rusty === 'boolean') v.rusty = rusty;
      if (typeof permanentOpen === 'boolean') {
        v.permanentOpen = permanentOpen;
        if (permanentOpen) {
          v.open = true;
          v.fold = 1;
          v.claimed = false;
        } else {
          v.open = false;
          v.remaining = 0;
          v.fold = 0;
        }
      }
      if (Number.isFinite(extraOpenSeconds)) {
        v.extraOpenSeconds = Math.max(0, extraOpenSeconds);
      }
    }
  }

  clearBalls() {
    this.balls = [];
    this.returnQueue = [];
    for (const v of this.valves) {
      v.occupied = false;
      v.claimed = false;
      v.openerId = null;
      v.openingObj = null;
      if (!v.permanentOpen) {
        v.open = false;
        v.remaining = 0;
        v.fold = 0;
      }
    }
  }

  canLaunch() {
    const l = this.board.launcher;
    return !this.balls.some((b) => b.x > 356 && b.y > l.clearY);
  }

  hasActiveBalls() {
    return this.balls.length > 0;
  }

  getActiveCount() {
    return this.balls.length;
  }

  /**
   * Triggers a dual-layer cabinet nudge (FB-034 / FB-037):
   * 1. Reinforced rigid-body contact transfer for balls touching pins/rails/pads/valves.
   * 2. Light directional global inertia impulse for all active field balls (scaled by 1/sqrt(mass)).
   * hitXNorm in [0..1]: tapping left (<0.5) kicks right (+X), tapping right (>0.5) kicks left (-X).
   * powerMult (1..5): scales baseline force (1x = doubled FB-034 baseline).
   */
  triggerNudge(hitXNorm = 0.5, powerMult = 1) {
    const n = this.nudge;
    const elapsed = this.time - n.lastAt;
    if (elapsed < n.cooldown) {
      return { triggered: false, cooldownRemaining: n.cooldown - elapsed };
    }
    const mult = clamp(Number.isFinite(powerMult) ? powerMult : 1, 0.5, 10);
    const clampedX = clamp(Number.isFinite(hitXNorm) ? hitXNorm : 0.5, 0, 1);
    const rawSide = (0.5 - clampedX) * 2; // left tap -> +1 (push right), right tap -> -1 (push left)
    const dirX = Math.abs(rawSide) < 0.12 ? (rawSide >= 0 ? 0.35 : -0.35) : clamp(rawSide, -1, 1);

    n.active = true;
    n.time = 0;
    n.duration = 0.16;
    n.ampX = dirX * 520 * mult;
    n.ampY = -370 * mult;
    n.vx = n.ampX;
    n.vy = n.ampY;
    n.lastAt = this.time;

    // Layer 2: light directional global inertia impulse (stronger horizontal bias from tap side)
    for (const b of this.balls) {
      if (b.phase !== 'field') continue;
      const invSqrtMass = 1 / Math.sqrt(Math.max(0.25, b.mass || 1));
      b.vx += dirX * 116 * mult * invSqrtMass;
      b.vy += -44 * mult * invSqrtMass;
    }

    return {
      triggered: true,
      dirX,
      powerMult: mult,
      visualAmpX: dirX * 5.5,
      visualAmpY: -2.6
    };
  }

  advanceNudge() {
    const n = this.nudge;
    if (!n.active) {
      n.vx = 0;
      n.vy = 0;
      return;
    }
    const u = n.time / n.duration;
    if (u >= 1) {
      n.active = false;
      n.vx = 0;
      n.vy = 0;
      return;
    }
    const env = 1 - u;
    const waveX = Math.sin((u + 0.08) * Math.PI * 1.45) * env;
    const waveY = Math.max(0, Math.sin((u + 0.12) * Math.PI) * env);
    n.vx = n.ampX * waveX;
    n.vy = n.ampY * waveY;
    n.time += STEP;
  }

  getNudgeCooldownRemaining() {
    return Math.max(0, this.nudge.cooldown - (this.time - this.nudge.lastAt));
  }

  /**
   * Creates a lightweight pure-physics copy of current balls, furnace, and valve states
   * for visual-only 8x Skip background playback without affecting main simulation state.
   */
  cloneForVisualPlayback() {
    const copy = new World(this.board, { seed: (this.rng.getState() ^ 0x5a5a5a5a) >>> 0 });
    copy.time = this.time;
    copy.furnace = { ...this.furnace };
    copy.valves = this.valves.map((v) => ({
      ...v,
      openingObj: null,
      occupied: false
    }));
    copy.balls = this.balls
      .filter((b) => b.phase !== 'waiting')
      .map((b) => ({
        ...b,
        bounceMult: b.bounceMult ?? 1.0,
        furnaceGoldBase: b.furnaceGoldBase ?? null,
        furnaceGoldAdd: b.furnaceGoldAdd ?? 0,
        lastHit: new Map(),
        status: b.status ? { ...b.status } : {},
        jet: b.jet ? { ...b.jet } : null,
        valveRoute: null,
        meta: b.meta ? { ...b.meta } : {}
      }));
    return copy;
  }

  createBall(kind, x, y, vx, vy, opts = {}) {
    const ball = {
      id: this.nextBallId++,
      kind, // 'lead' | 'gold' | 'red_stone' | 'core' | 'forbidden_stone'
      x,
      y,
      vx,
      vy,
      r: opts.r ?? this.board.ballRadius,
      mass: clampMass(opts.mass ?? 1.0),
      bounceMult: opts.bounceMult ?? 1.0,
      furnaceGoldBase: opts.furnaceGoldBase ?? null,
      furnaceGoldAdd: opts.furnaceGoldAdd ?? 0,
      angle: opts.angle ?? this.rng.range(0, Math.PI * 2),
      spin: opts.spin ?? this.rng.range(-3, 3),
      phase: opts.phase ?? 'field',
      base: opts.base ?? 1,
      baseRaw: opts.baseRaw ?? (opts.base ?? 1),
      flightAdd: opts.flightAdd ?? 0,
      tempMult: opts.tempMult ?? 1,
      hitCount: opts.hitCount ?? 0,
      lastHit: new Map(),
      status: opts.status ? { ...opts.status } : {},
      jet: opts.jet ? { ...opts.jet, age: 0 } : null,
      splitGroup: opts.splitGroup ?? 0,
      splitImmuneUntil: opts.splitImmuneUntil ?? 0,
      valveRoute: null,
      meta: opts.meta ? { ...opts.meta } : {}
    };
    this.balls.push(ball);
    return ball;
  }

  launchLead(power = 0.5, opts = {}) {
    if (!this.canLaunch()) return null;
    const p = clamp(Number.isFinite(power) ? power : 0.5, 0, 1);
    const l = this.board.launcher;
    const jitter = () => this.rng.next() * 2 - 1;
    const x = l.spawnX + jitter() * 2.2;
    const y = l.spawnY;
    const vx = jitter() * 6;
    const vy = -(l.minSpeed + p * l.powerSpeed + jitter() * l.speedJitter);
    const ball = this.createBall(opts.kind ?? 'lead', x, y, vx, vy, {
      r: opts.r,
      phase: 'rail',
      base: opts.base ?? 1,
      tempMult: opts.tempMult ?? 1,
      mass: opts.mass ?? 1.0,
      bounceMult: opts.bounceMult,
      furnaceGoldBase: opts.furnaceGoldBase,
      furnaceGoldAdd: opts.furnaceGoldAdd,
      status: opts.status,
      jet: opts.jet,
      meta: opts.meta
    });
    this.events.push({
      type: ENGINE_EVENTS.LAUNCH,
      ballId: ball.id,
      ball,
      kind: ball.kind,
      power: p,
      x,
      y
    });
    return ball;
  }

  spawnFromReservoir(kind, outletIdx = 1, opts = {}) {
    const res = this.board.reservoir;
    const idx = clamp(outletIdx | 0, 0, res.outlets.length - 1);
    const outlet = res.outlets[idx];
    const dir = Math.sign(outlet.x - res.x);
    const vx = opts.vx ?? (dir * 30 + (this.rng.next() * 2 - 1) * 45);
    const vy = opts.vy ?? (24 + 25 * this.rng.next());
    const ball = this.createBall(kind, outlet.x, res.releaseY, vx, vy, {
      r: opts.r,
      phase: 'field',
      base: opts.base ?? 2,
      tempMult: opts.tempMult ?? 1,
      mass: opts.mass ?? 1.0,
      bounceMult: opts.bounceMult,
      furnaceGoldBase: opts.furnaceGoldBase,
      furnaceGoldAdd: opts.furnaceGoldAdd,
      status: opts.status,
      jet: opts.jet,
      meta: opts.meta
    });
    this.events.push({
      type: ENGINE_EVENTS.SPAWN,
      ballId: ball.id,
      ball,
      kind: ball.kind,
      outletIdx: idx,
      x: ball.x,
      y: ball.y
    });
    return ball;
  }

  spawnTopDrop(kind, opts = {}) {
    const res = this.board.reservoir;
    const port = res.outlets[1];
    const vx = opts.vx ?? (this.rng.next() * 2 - 1) * 148;
    const vy = opts.vy ?? (4 + this.rng.next() * 11);
    const ball = this.createBall(kind, port.x, res.releaseY, vx, vy, {
      r: opts.r,
      phase: 'field',
      base: opts.base ?? 5,
      tempMult: opts.tempMult ?? 1,
      mass: opts.mass ?? 1.0,
      bounceMult: opts.bounceMult,
      furnaceGoldBase: opts.furnaceGoldBase,
      furnaceGoldAdd: opts.furnaceGoldAdd,
      status: opts.status,
      jet: opts.jet,
      meta: opts.meta
    });
    this.events.push({
      type: ENGINE_EVENTS.SPAWN,
      ballId: ball.id,
      ball,
      kind: ball.kind,
      outletIdx: 1,
      x: ball.x,
      y: ball.y
    });
    return ball;
  }

  splitBall(parent, opts = {}) {
    const groupId = this.nextSplitGroupId++;
    const immuneUntil = this.time + (opts.immuneSeconds ?? 0.06);
    const spread = opts.spreadRad ?? 0.22;
    const speed = Math.max(80, Math.hypot(parent.vx, parent.vy));
    const baseAngle = Math.atan2(parent.vy, parent.vx);
    // Strict additive-before-multiplicative halving: merge flightAdd into baseRaw before halving.
    const parentRaw = Number(parent.baseRaw ?? parent.base ?? 1);
    const parentAdd = Number(parent.flightAdd ?? 0);
    const childBaseRaw = (parentRaw + parentAdd) * 0.5;
    const childMass = clampMass(parent.mass * 0.5);
    const hasParentGold = parent.furnaceGoldBase !== null && parent.furnaceGoldBase !== undefined;
    const parentGoldTotal = hasParentGold ? Number(parent.furnaceGoldBase) + Number(parent.furnaceGoldAdd || 0) : 0;
    const childGoldBase = hasParentGold ? (parentGoldTotal > 0 ? Math.ceil(parentGoldTotal / 2) : 0) : null;
    const childMeta = opts.meta ? { ...parent.meta, ...opts.meta, splitFrom: parent.id } : { ...parent.meta, splitFrom: parent.id };

    const makeChild = (sign) => {
      const a = baseAngle + sign * spread;
      return this.createBall(
        parent.kind,
        parent.x + Math.cos(a) * (parent.r * 0.6),
        parent.y + Math.sin(a) * (parent.r * 0.6),
        Math.cos(a) * speed,
        Math.sin(a) * speed,
        {
          r: parent.r,
          phase: parent.phase,
          base: childBaseRaw,
          baseRaw: childBaseRaw,
          flightAdd: 0,
          tempMult: parent.tempMult,
          mass: childMass,
          bounceMult: parent.bounceMult ?? 1.0,
          furnaceGoldBase: childGoldBase,
          furnaceGoldAdd: 0,
          hitCount: parent.hitCount,
          status: parent.status,
          splitGroup: groupId,
          splitImmuneUntil: immuneUntil,
          meta: { ...childMeta }
        }
      );
    };

    const childA = makeChild(-1);
    const childB = makeChild(1);
    this.events.push({
      type: ENGINE_EVENTS.SPLIT,
      parentId: parent.id,
      children: [childA, childB],
      x: parent.x,
      y: parent.y
    });
    return [childA, childB];
  }

  update(dt) {
    this.remainder += clamp(Number.isFinite(dt) ? dt : 0, 0, 0.12);
    while (this.remainder + 1e-12 >= STEP) {
      this.remainder -= STEP;
      this.advanceTick();
    }
    const out = this.events;
    this.events = [];
    return out;
  }

  stepFixed(ticks = 1) {
    const n = Math.max(0, ticks | 0);
    for (let i = 0; i < n; i++) {
      this.advanceTick();
    }
    const out = this.events;
    this.events = [];
    return out;
  }

  furnaceEntry(x0, y0, x1, y1) {
    if (!this.furnace.isOpen) return null;
    const { x, y, captureR, scale } = this.furnace;
    const cr = captureR * scale;
    if (
      Math.min(x0, x1) > x + cr ||
      Math.max(x0, x1) < x - cr ||
      Math.min(y0, y1) > y + cr ||
      Math.max(y0, y1) < y - cr
    ) {
      return null;
    }
    const ox = x0 - x;
    const oy = y0 - y;
    const rim = ox * ox + oy * oy - cr * cr;
    if (rim <= 0) return { x: x0, y: y0 };
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len2 = dx * dx + dy * dy;
    const dot = ox * dx + oy * dy;
    const disc = dot * dot - len2 * rim;
    if (dot >= 0 || disc < 0 || len2 <= 1e-12) return null;
    const t = (-dot - Math.sqrt(disc)) / len2;
    return t <= 1 ? { x: x0 + t * dx, y: y0 + t * dy } : null;
  }

  inValveLane(v, x, y) {
    const pts = v.def.shelf.points;
    const isRight = v.def.side !== 'left';
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      if (isRight ? (x > a.x || x < b.x) : (x < a.x || x > b.x)) continue;
      const denom = b.x - a.x;
      if (Math.abs(denom) < 1e-6) continue;
      const floor = a.y + (b.y - a.y) * ((x - a.x) / denom);
      return y >= floor - 28 && y <= floor + 1;
    }
    const endX = pts[pts.length - 1].x;
    const between = isRight
      ? (x >= this.furnace.x && x < endX)
      : (x <= this.furnace.x && x > endX);
    return between && y >= this.furnace.y - 19 && y <= this.furnace.y + 12;
  }

  advanceValves() {
    for (const v of this.valves) {
      if (!v.active) continue;
      if (v.permanentOpen) {
        v.open = true;
        v.fold = 1;
        continue;
      }
      v.fold = clamp(v.fold + (v.open ? STEP / 0.13 : -STEP / 0.17), 0, 1);
      if (!v.open) continue;
      v.remaining = Math.max(0, v.remaining - STEP);
      if (v.remaining > 0) continue;

      const cc = v.def.closedCircle;
      const blocked = this.balls.some(
        (b) => Math.hypot(b.x - cc.x, b.y - cc.y) <= cc.r + b.r + 2
      );
      if (blocked) continue;

      v.open = false;
      this.events.push({
        type: ENGINE_EVENTS.VALVE_CLOSE,
        valveId: v.def.id,
        openingId: v.openingId,
        x: v.def.hinge.x,
        y: v.def.hinge.y
      });
    }
  }

  releaseValveRoute(b) {
    const r = b.valveRoute;
    if (!r) return;
    if (r.opening.id === r.valve.openingId) {
      r.valve.occupied = false;
    }
    b.valveRoute = null;
  }

  openValve(v, b, hitInfo) {
    if (v.rusty && !v.permanentOpen) return;
    v.open = true;
    v.remaining = v.def.openSeconds + v.extraOpenSeconds + (b.meta?.valveExtraSeconds || 0);
    v.openingId += 1;
    v.openerId = b.id;
    v.claimed = false;
    v.occupied = false;
    v.openingObj = { id: v.openingId, openerId: b.id, claimed: false };
    this.events.push({
      type: ENGINE_EVENTS.VALVE_OPEN,
      valveId: v.def.id,
      openingId: v.openingId,
      ballId: b.id,
      ball: b,
      kind: b.kind,
      impact: hitInfo.impact,
      impulse: hitInfo.impulse,
      x: b.x,
      y: b.y
    });
  }

  trackValvePass(v, b, oldX, oldY) {
    const mouth = v.def.mouth;
    const isRight = v.def.side !== 'left';
    if (
      !b.valveRoute &&
      v.open &&
      v.fold > 0.65 &&
      (v.permanentOpen || !v.claimed) &&
      !v.occupied &&
      (v.permanentOpen || b.id !== v.openerId) &&
      oldY < mouth.y &&
      b.y >= mouth.y
    ) {
      const crossX = oldX + ((b.x - oldX) * (mouth.y - oldY)) / (b.y - oldY);
      if (crossX >= mouth.left && crossX <= mouth.right) {
        if (!v.openingObj) {
          v.openingId += 1;
          v.openingObj = { id: v.openingId, openerId: -1, claimed: false };
        }
        b.valveRoute = {
          valve: v,
          opening: v.openingObj,
          passedSide: false,
          passedInner: false
        };
        v.occupied = true;
      }
    }

    const r = b.valveRoute;
    if (!r || r.valve !== v) return;

    const exitedSide = isRight
      ? b.x > (r.passedSide ? v.def.entryX + 1 : mouth.right + b.r)
      : b.x < (r.passedSide ? v.def.entryX - 1 : mouth.left - b.r);

    if (exitedSide || !this.inValveLane(v, b.x, b.y)) {
      this.releaseValveRoute(b);
      return;
    }

    if (isRight) {
      if (oldX >= v.def.entryX && b.x < v.def.entryX) r.passedSide = true;
      else if (r.passedSide && oldX >= v.def.innerX && b.x < v.def.innerX) r.passedInner = true;
    } else {
      if (oldX <= v.def.entryX && b.x > v.def.entryX) r.passedSide = true;
      else if (r.passedSide && oldX <= v.def.innerX && b.x > v.def.innerX) r.passedInner = true;
    }
  }

  emitHit(kind, id, b, info, extra = {}) {
    const firstTarget = (kind === 'pad' || kind === 'valveGuard') && !b.lastHit.has(id);
    if (firstTarget || (info.impact > 49 && this.time - (b.lastHit.get(id) ?? -1) > 0.045)) {
      b.lastHit.set(id, this.time);
      if (kind === 'pin' || kind === 'pad') b.hitCount += 1;
      this.events.push({
        type: ENGINE_EVENTS.HIT,
        kind,
        id,
        ballId: b.id,
        ball: b,
        ballKind: b.kind,
        speed: info.impact,
        impact: info.impact,
        impulse: info.impulse,
        x: b.x - info.nx * b.r,
        y: b.y - info.ny * b.r,
        ...extra
      });
    }
  }

  collideBoard(b) {
    let index = this.board.cellFor(b.x, b.y);
    let candidates = this.board.getCell(index);
    let cursor = 0;

    while (cursor < candidates.length) {
      const target = candidates[cursor++];
      const obj = target.shape;
      if (target.splitGroup !== undefined && !this.board.slots.isSplit[target.splitGroup]) {
        continue;
      }

      const prevX = b.x;
      const prevY = b.y;
      let info;

      if (target.segments) {
        info = collideRail(b, obj, target.segments, this.nudge.vx, this.nudge.vy);
        if (info.hit) this.emitHit(target.kind, obj.id, b, info);
      } else {
        if (obj.facing && (b.x - obj.x) * obj.facing <= 0) continue;
        info = collideCircle(b, obj, target.bounce, target.friction, this.nudge.vx, this.nudge.vy);
        if (info.hit) {
          const extra = target.kind === 'pin'
            ? {
                pin: obj,
                element: obj.element,
                elementLevel: obj.level,
                hasGear: Boolean(obj.gear)
              }
            : {};
          this.emitHit(target.kind, obj.id, b, info, extra);
        }
      }

      if (prevX !== b.x || prevY !== b.y) {
        const nextIdx = this.board.cellFor(b.x, b.y);
        if (nextIdx !== index) {
          index = nextIdx;
          candidates = this.board.getCell(index);
          cursor = 0;
          while (cursor < candidates.length && candidates[cursor].order <= target.order) {
            cursor++;
          }
        }
      }
    }
  }

  advanceTick() {
    this.time += STEP;
    this.advanceNudge();
    this.advanceValves();

    for (let i = 0; i < this.balls.length; ) {
      const b = this.balls[i];
      if (b.phase === 'waiting') {
        i++;
        continue;
      }

      const oldX = b.x;
      const oldY = b.y;

      // Flint bullet burn countdown (lit -> extinguished)
      if (b.meta?.flintState === 'lit') {
        b.meta.flintTimer = Math.max(0, Number(b.meta.flintTimer || 0) - STEP);
        if (b.meta.flintTimer <= 0) {
          b.meta.flintState = 'extinguished';
          b.tempMult = Number(b.meta.extinguishedMult ?? 0.5);
        }
      }

      // Optional delayed jet acceleration (steam_bullet supports followSpin)
      let ax = 0;
      let ay = GRAVITY;
      if (b.jet && b.jet.active !== false) {
        b.jet.age += STEP;
        const activeNow = b.jet.age >= b.jet.delay && b.jet.age <= b.jet.delay + b.jet.duration;
        b.jet.activeNow = activeNow;
        if (activeNow) {
          if (b.jet.followSpin) {
            const accel = Number(b.jet.accel ?? 1350);
            ax += Math.cos(b.angle) * accel;
            ay += Math.sin(b.angle) * accel;
            // FB-128: Dampen steam_bullet spin during active jetting for a readable propulsion arc
            b.spin *= Math.exp(-6.5 * STEP);
            b.spin = clamp(b.spin, -2.8, 2.8);
          } else {
            ax += Number(b.jet.ax ?? 0);
            ay += Number(b.jet.ay ?? 0);
          }
        }
      } else if (b.jet) {
        b.jet.activeNow = false;
      }

      b.vx += ax * STEP;
      b.vy += ay * STEP;

      const sp2 = b.vx * b.vx + b.vy * b.vy;
      if (sp2 > MAX_SPEED * MAX_SPEED) {
        const s = MAX_SPEED / Math.sqrt(sp2);
        b.vx *= s;
        b.vy *= s;
      }

      b.x += b.vx * STEP;
      b.y += b.vy * STEP;
      b.angle += b.spin * STEP;

      const entry = this.furnaceEntry(oldX, oldY, b.x, b.y);
      if (entry) {
        const route = b.valveRoute;
        const viaValve = Boolean(
          route &&
          route.passedInner &&
          (route.valve.permanentOpen || route.opening.openerId !== b.id) &&
          (route.valve.permanentOpen || !route.opening.claimed) &&
          this.inValveLane(route.valve, entry.x, entry.y)
        );
        if (viaValve && !route.valve.permanentOpen) {
          route.opening.claimed = true;
          if (route.opening.id === route.valve.openingId) route.valve.claimed = true;
        }
        if (route) this.releaseValveRoute(b);

        this.events.push({
          type: ENGINE_EVENTS.HOLE,
          ballId: b.id,
          ball: b,
          kind: b.kind,
          x: this.furnace.x,
          y: this.furnace.y,
          entryX: entry.x,
          entryY: entry.y,
          vx: b.vx,
          vy: b.vy,
          viaValve,
          valveId: viaValve ? route.valve.def.id : null
        });
        this.balls.splice(i, 1);
        continue;
      }

      i++;
      if (b.phase === 'rail' && b.x < 312) {
        b.phase = 'field';
      }

      if (b.valveRoute) {
        const v = b.valveRoute.valve;
        collideRail(b, v.def.shelf, null, this.nudge.vx, this.nudge.vy);
        this.trackValvePass(v, b, oldX, oldY);
        continue;
      }

      this.collideBoard(b);

      // Steam valve interaction (only when valve is active for the current phase)
      for (const v of this.valves) {
        if (!v.active) continue;
        if (b.kind === 'core' || b.kind === 'forbidden_stone') continue;
        if (!v.open) {
          let hit;
          if (v.rusty && !v.permanentOpen) {
            hit = collideRail(b, v.def.rustyGuard, null, this.nudge.vx, this.nudge.vy);
          } else {
            const cc = v.def.closedCircle;
            hit = collideCircle(b, cc, cc.bounce ?? 0.58, cc.friction ?? 0.12, this.nudge.vx, this.nudge.vy);
          }
          if (hit.hit) {
            this.emitHit('valveGuard', v.def.id, b, hit);
            if (!v.rusty) {
              this.openValve(v, b, hit);
            }
          }
        }
        this.trackValvePass(v, b, oldX, oldY);
      }
    }

    // Ball-to-ball collisions
    for (let i = 0; i < this.balls.length; i++) {
      for (let j = i + 1; j < this.balls.length; j++) {
        const a = this.balls[i];
        const b = this.balls[j];
        const info = collideBalls(a, b, this.time);
        if (info.hit && info.impact > 85) {
          this.events.push({
            type: ENGINE_EVENTS.HIT,
            kind: 'ball',
            id: b.id,
            ballId: a.id,
            ball: a,
            otherBall: b,
            ballKind: a.kind,
            speed: info.impact,
            impact: info.impact,
            impulse: info.impulse,
            x: info.cx,
            y: info.cy
          });
        }
      }
    }

    // Bottom slot scoring & return-to-shooter catch
    const slots = this.board.slots;
    const triggerY = slots.pocketTriggerY;
    const edges = slots.edges;
    const groupWidth = edges[1] - edges[0];
    const l = this.board.launcher;

    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      if (b.phase === 'waiting') continue;
      if (b.y < triggerY || b.vy <= 0) continue;

      if (b.x > edges[edges.length - 1]) {
        // Short shot rolled back into shooter lane: catch and auto re-launch.
        b.x = l.spawnX;
        b.y = l.spawnY;
        b.vx = 0;
        b.vy = 0;
        b.spin = 0;
        b.phase = 'waiting';
        this.returnQueue.push(b);
        continue;
      }

      if (b.valveRoute) this.releaseValveRoute(b);

      const group = clamp(Math.floor((b.x - edges[0]) / groupWidth), 0, slots.groups - 1);
      const gb = slots.groupBounds[group];
      const isRightHalf = b.x >= gb.cx;
      const halfIndex = group * 2 + (isRightHalf ? 1 : 0);
      const slotKey = slots.isSplit[group] ? `h-${halfIndex}` : `g-${group}`;

      // Steam jet part: bounce upward with random non-zero angle before pocket scoring (escalating speed, capped per ball)
      const maxJetBounces = this.steamJetMaxBounces ?? 5;
      const jetSpeeds = this.steamJetSpeeds;
      if (slots.steamJets && slots.steamJets[halfIndex] && (b.meta?.steamJetBounces || 0) < maxJetBounces) {
        if (b.valveRoute) this.releaseValveRoute(b);
        b.meta = b.meta || {};
        b.meta.steamJetBounces = (b.meta.steamJetBounces || 0) + 1;
        const sign = this.rng.next() < 0.5 ? -1 : 1;
        const offsetAngle = sign * this.rng.range(0.14, 0.42);
        const speed = Array.isArray(jetSpeeds) && jetSpeeds.length
          ? jetSpeeds[Math.min(b.meta.steamJetBounces - 1, jetSpeeds.length - 1)]
          : (this.steamJetSpeed ?? 370);
        b.y = triggerY - 2;
        b.vx = Math.sin(offsetAngle) * speed;
        b.vy = -Math.cos(offsetAngle) * speed;
        b.spin = sign * this.rng.range(4, 10);
        this.events.push({
          type: ENGINE_EVENTS.STEAM_JET,
          ballId: b.id,
          ball: b,
          kind: b.kind,
          halfIndex,
          group,
          bounceCount: b.meta.steamJetBounces,
          speed,
          x: b.x,
          y: triggerY
        });
        continue;
      }

      this.events.push({
        type: ENGINE_EVENTS.SCORE,
        ballId: b.id,
        ball: b,
        kind: b.kind,
        group,
        halfIndex,
        isSplit: slots.isSplit[group],
        slotKey,
        x: b.x,
        y: b.y
      });
      this.balls.splice(i, 1);
    }

    // Re-launch any caught ball once the shooter lane is clear.
    if (
      this.returnQueue.length &&
      !this.balls.some((b) => b.phase === 'rail' || (b.phase === 'field' && b.x > 355 && b.y > 148))
    ) {
      const b = this.returnQueue.shift();
      b.phase = 'rail';
      b.vy = -l.relaunchSpeed;
    }
  }
}
