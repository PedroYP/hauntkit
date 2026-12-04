/**
 * Crowd formations (CR-01, ADR-027): where each member of a crowd stands, which way it
 * faces, its size and its motion phase. Pure and seeded, so the same spec always gives
 * the same crowd, and property-tested (C1 to C4 in crowd.test.ts).
 *
 * Members are returned in an order whose every prefix is spread over the whole
 * formation: when the quality tier shows fewer members (CR-02), the first ones stay
 * and still cover the formation.
 */

export type FormationKind = 'cluster' | 'ring' | 'line' | 'grid';

/**
 * Where members face. `center`: towards the formation's centre; `outward`: away from it;
 * `random`; `same`: all towards +Z; or towards a point `[x, z]` in the crowd's frame.
 */
export type Facing = 'center' | 'outward' | 'random' | 'same' | readonly [number, number];

export interface FormationSpec {
  kind: FormationKind;
  /** Members asked for; the formation may hold fewer (a ring too short, a line too short). */
  count: number;
  /** Least distance between two members' centres, metres (their footprint). */
  spacingM: number;
  /** `cluster`: radius of the disc (default from count and spacing); `ring`: the ring's radius. */
  radiusM?: number;
  /** `line`: its length along x (default: count × spacing). */
  lengthM?: number;
  /** `grid`: columns (default: about square). */
  columns?: number;
  facing?: Facing;
  /** Each member's size varies by up to ± this share (0 to 0.3; default 0). */
  scaleJitter?: number;
  seed?: number;
}

export interface Placement {
  /** Position on the crowd's floor plane (y = 0), metres. */
  x: number;
  z: number;
  /** Rotation about +Y; 0 faces +Z. */
  yawRad: number;
  scale: number;
  /** Motion phase in [0, 1): members do not move in step. */
  phase: number;
}

export const FORMATION = {
  /** Most members one formation holds. */
  maxCount: 500,
  /** Darts thrown per member asked for, in a cluster. */
  attemptsPerMember: 60,
  /** Default cluster radius: this × spacing × √count, plus half a spacing. */
  clusterRadiusFactor: 0.8,
  maxScaleJitter: 0.3,
} as const;

/** Mulberry32: a small seeded generator, enough for placements. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0 || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The order 0, n/2, n/4, 3n/4, ... (bit reversal): every prefix spreads over the
 * whole sequence. Returns a permutation of 0..n-1.
 */
export function spreadOrder(n: number): number[] {
  if (n <= 0) return [];
  let bits = 0;
  while (1 << bits < n) bits += 1;
  const out: number[] = [];
  for (let i = 0; i < 1 << bits; i += 1) {
    let r = 0;
    for (let b = 0; b < bits; b += 1) if (i & (1 << b)) r |= 1 << (bits - 1 - b);
    if (r < n) out.push(r);
  }
  return out;
}

/** The default disc radius of a cluster: room for `count` members with random packing. */
export function clusterRadius(count: number, spacingM: number): number {
  return FORMATION.clusterRadiusFactor * spacingM * Math.sqrt(Math.max(1, count)) + spacingM / 2;
}

function positions(spec: FormationSpec, random: () => number): { x: number; z: number }[] {
  const count = Math.max(0, Math.min(FORMATION.maxCount, Math.floor(spec.count)));
  const s = spec.spacingM;
  if (count === 0 || !(s > 0)) return [];
  switch (spec.kind) {
    case 'cluster': {
      // Dart throwing in a disc: a dart closer than the spacing to a member is refused.
      const r = spec.radiusM ?? clusterRadius(count, s);
      const out: { x: number; z: number }[] = [];
      const attempts = count * FORMATION.attemptsPerMember;
      for (let k = 0; k < attempts && out.length < count; k += 1) {
        const rho = r * Math.sqrt(random());
        const theta = 2 * Math.PI * random();
        const p = { x: rho * Math.cos(theta), z: rho * Math.sin(theta) };
        if (out.every((q) => Math.hypot(q.x - p.x, q.z - p.z) >= s)) out.push(p);
      }
      // Darts land in random order already: every prefix is spread.
      return out;
    }
    case 'ring': {
      // Neighbours on the ring are one chord apart: chord = 2 r sin(π / n) ≥ spacing.
      // The default radius makes the chord exactly the spacing.
      const r = spec.radiusM ?? (count > 1 ? s / (2 * Math.sin(Math.PI / count)) : s);
      let n = count;
      while (n > 1 && 2 * r * Math.sin(Math.PI / n) < s - 1e-9) n -= 1;
      if (n === 1) return [{ x: 0, z: r }];
      const ring = Array.from({ length: n }, (_, i) => {
        const a = (2 * Math.PI * i) / n;
        return { x: r * Math.sin(a), z: r * Math.cos(a) };
      });
      return spreadOrder(n).map((i) => ring[i] ?? { x: 0, z: 0 });
    }
    case 'line': {
      const length = spec.lengthM ?? (count - 1) * s;
      const n = Math.min(count, Math.floor(length / s + 1e-9) + 1);
      const step = n > 1 ? length / (n - 1) : 0;
      const line = Array.from({ length: n }, (_, i) => ({ x: -length / 2 + i * step, z: 0 }));
      if (n === 1) return [{ x: 0, z: 0 }];
      return spreadOrder(n).map((i) => line[i] ?? { x: 0, z: 0 });
    }
    case 'grid': {
      const columns = Math.max(1, Math.floor(spec.columns ?? Math.ceil(Math.sqrt(count))));
      const rows = Math.ceil(count / columns);
      const cells: { x: number; z: number }[] = [];
      for (let row = 0; row < rows; row += 1)
        for (let col = 0; col < columns; col += 1)
          cells.push({ x: (col - (columns - 1) / 2) * s, z: (row - (rows - 1) / 2) * s });
      // The centre first, then outwards: a smaller crowd stays a compact block.
      cells.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z) || a.z - b.z || a.x - b.x);
      return cells.slice(0, count);
    }
  }
}

function yawFor(facing: Facing, p: { x: number; z: number }, random: () => number): number {
  if (facing === 'same') return 0;
  if (facing === 'random') return 2 * Math.PI * random() - Math.PI;
  const [tx, tz] = facing === 'center' || facing === 'outward' ? [0, 0] : facing;
  let dx = tx - p.x;
  let dz = tz - p.z;
  if (facing === 'outward') {
    dx = -dx;
    dz = -dz;
  }
  // At the target itself any direction is fine: keep +Z.
  if (Math.hypot(dx, dz) < 1e-9) return 0;
  // The front (+Z) turned by yaw about +Y points to (sin yaw, cos yaw).
  return Math.atan2(dx, dz);
}

/** The members of a formation, in spread order. */
export function formation(spec: FormationSpec): Placement[] {
  const random = seededRandom(spec.seed ?? 1);
  const jitter = Math.min(FORMATION.maxScaleJitter, Math.max(0, spec.scaleJitter ?? 0));
  const facing = spec.facing ?? 'center';
  return positions(spec, random).map((p) => ({
    x: p.x,
    z: p.z,
    yawRad: yawFor(facing, p, random),
    scale: 1 + jitter * (2 * random() - 1),
    phase: random(),
  }));
}
