/**
 * Collision detection & impulse resolution for balls, rails, pins (with optional gear), pads, and ball-to-ball.
 * Supports ball mass weighting [0.25, 3.0] and returns impact & impulse metrics.
 * Pure module: no DOM, no rules dependency.
 */
import { clamp } from './board.js';

export const MIN_MASS = 0.25;
export const MAX_MASS = 3.0;

export function clampMass(mass) {
  return clamp(Number.isFinite(mass) ? mass : 1.0, MIN_MASS, MAX_MASS);
}

const NO_HIT = Object.freeze({ hit: false, impact: 0, impulse: 0, cx: 0, cy: 0, nx: 0, ny: 0 });

export function resolveCircleContact(b, cx, cy, d2, limit, elasticity, friction, gearSpeed = 0, boardVx = 0, boardVy = 0) {
  const dist = Math.sqrt(d2);
  const nx = dist > 1e-8 ? (b.x - cx) / dist : 0;
  const ny = dist > 1e-8 ? (b.y - cy) / dist : -1;
  const penetration = limit - dist + 0.0001;
  b.x += nx * penetration;
  b.y += ny * penetration;

  // Relative velocity incorporates optional rigid cabinet surface velocity (true contact-transfer nudge)
  const rvx = b.vx - boardVx;
  const rvy = b.vy - boardVy;
  const vn = rvx * nx + rvy * ny;
  if (vn >= 0) return NO_HIT;

  const impact = -vn;
  const mass = clampMass(b.mass);
  const bMult = Number.isFinite(b.bounceMult) ? clamp(b.bounceMult, 0.1, 1.5) : 1.0;
  const bounce = impact < 32 ? 0 : elasticity * bMult;
  const normalDv = (1 + bounce) * impact;

  // Tangential slip incorporates optional spinning gear surface speed & cabinet motion.
  const tangentVx = -rvx * ny + rvy * nx;
  const slip = tangentVx - b.spin * b.r - gearSpeed;
  const tangentDv = clamp(-slip / 3, -friction * normalDv, friction * normalDv);

  b.vx += nx * normalDv - ny * tangentDv;
  b.vy += ny * normalDv + nx * tangentDv;
  b.spin -= (2 * tangentDv) / b.r;

  return {
    hit: true,
    impact,
    impulse: normalDv * mass,
    cx,
    cy,
    nx,
    ny
  };
}

export function collideRail(b, shape, segments, boardVx = 0, boardVy = 0) {
  const pad = b.r + shape.r;
  if (
    b.x < shape.minX - pad ||
    b.x > shape.maxX + pad ||
    b.y < shape.minY - pad ||
    b.y > shape.maxY + pad
  ) {
    return NO_HIT;
  }
  const limit2 = pad * pad;
  let best = limit2;
  let cx = 0;
  let cy = 0;
  let touched = false;
  const list = segments || shape.segments;
  for (let i = 0; i < list.length; i++) {
    const seg = list[i];
    const t = clamp(((b.x - seg.x) * seg.dx + (b.y - seg.y) * seg.dy) * seg.inverseLength2, 0, 1);
    const px = seg.x + t * seg.dx;
    const py = seg.y + t * seg.dy;
    const dx = b.x - px;
    const dy = b.y - py;
    const d2 = dx * dx + dy * dy;
    if (d2 < best) {
      best = d2;
      cx = px;
      cy = py;
      touched = true;
    }
  }
  if (!touched) return NO_HIT;
  return resolveCircleContact(b, cx, cy, best, pad, shape.restitution, shape.friction, 0, boardVx, boardVy);
}

export function collideCircle(b, obj, elasticity, friction, boardVx = 0, boardVy = 0) {
  const effR = obj.gear ? obj.r + obj.gear.radiusDelta : obj.r;
  const limit = b.r + effR;
  const dx = b.x - obj.x;
  const dy = b.y - obj.y;
  if (Math.abs(dx) >= limit || Math.abs(dy) >= limit) return NO_HIT;
  const d2 = dx * dx + dy * dy;
  if (d2 >= limit * limit) return NO_HIT;
  const gearSpeed = obj.gear ? obj.gear.omega * effR : 0;
  return resolveCircleContact(b, obj.x, obj.y, d2, limit, elasticity, friction, gearSpeed, boardVx, boardVy);
}

export function collideBalls(a, b, simTime) {
  if (a.phase === 'waiting' || b.phase === 'waiting') return NO_HIT;
  if (Boolean(a.valveRoute) !== Boolean(b.valveRoute)) return NO_HIT;

  // Short mutual-collision immunity window after ball split to prevent same-frame bursts.
  if (
    a.splitGroup &&
    a.splitGroup === b.splitGroup &&
    simTime < Math.max(a.splitImmuneUntil || 0, b.splitImmuneUntil || 0)
  ) {
    return NO_HIT;
  }

  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const limit = a.r + b.r;
  if (Math.abs(dx) >= limit || Math.abs(dy) >= limit) return NO_HIT;
  const d2 = dx * dx + dy * dy;
  if (d2 >= limit * limit) return NO_HIT;

  const dist = Math.sqrt(d2);
  const nx = dist > 1e-8 ? dx / dist : 1;
  const ny = dist > 1e-8 ? dy / dist : 0;

  const invA = 1 / clampMass(a.mass);
  const invB = 1 / clampMass(b.mass);
  const invSum = invA + invB;

  const corr = (limit - dist + 0.0001) / invSum;
  a.x -= nx * corr * invA;
  a.y -= ny * corr * invA;
  b.x += nx * corr * invB;
  b.y += ny * corr * invB;

  const relVn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (relVn >= 0) return NO_HIT;

  const impact = -relVn;
  const eA = Number.isFinite(a.bounceMult) ? clamp(a.bounceMult, 0.1, 1.5) : 1.0;
  const eB = Number.isFinite(b.bounceMult) ? clamp(b.bounceMult, 0.1, 1.5) : 1.0;
  const e = clamp(0.74 * (eA + eB) * 0.5, 0.2, 1.0);
  const jn = ((1 + e) * impact) / invSum;
  const slip = -(b.vx - a.vx) * ny + (b.vy - a.vy) * nx - (a.spin + b.spin) * a.r;
  const jt = clamp(-slip / (3 * invSum), -0.085 * jn, 0.085 * jn);

  a.vx -= (nx * jn - ny * jt) * invA;
  a.vy -= (ny * jn + nx * jt) * invA;
  b.vx += (nx * jn - ny * jt) * invB;
  b.vy += (ny * jn + nx * jt) * invB;
  a.spin -= (2 * jt * invA) / a.r;
  b.spin -= (2 * jt * invB) / b.r;

  return {
    hit: true,
    impact,
    impulse: jn,
    cx: (a.x + b.x) * 0.5,
    cy: (a.y + b.y) * 0.5,
    nx,
    ny
  };
}
