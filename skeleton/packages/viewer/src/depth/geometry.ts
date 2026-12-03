/**
 * Depth geometry on plain arrays: from view coordinates and depth to a point in
 * view space and back, to the world, and a surface normal from a ring of
 * neighbours (DepthLab, Du et al. 2020, Algorithm 1, p. 6). Pure.
 *
 * Matrices are column-major 4 × 4 (three.js `elements`, WebXR `matrix`).
 * Depth is the distance from the camera plane: a view-space point has z = −depth.
 */
import type { Vec3 } from '../geometry.ts';

const el = (m: ArrayLike<number>, i: number): number => m[i] ?? 0;

/** View-space point for view coordinates (u, v) (origin top left, v down) at depth d. */
export function unprojectView(u: number, v: number, d: number, proj: ArrayLike<number>): Vec3 {
  const nx = u * 2 - 1;
  const ny = 1 - v * 2;
  const x = ((nx + el(proj, 8)) * d) / el(proj, 0);
  const y = ((ny + el(proj, 9)) * d) / el(proj, 5);
  return [x, y, -d];
}

/** View coordinates and depth of a view-space point in front of the camera. */
export function projectView(
  p: Vec3,
  proj: ArrayLike<number>,
): { u: number; v: number; d: number } | undefined {
  const d = -p[2];
  if (!(d > 0)) return undefined;
  const nx = (el(proj, 0) * p[0] + el(proj, 8) * p[2]) / d;
  const ny = (el(proj, 5) * p[1] + el(proj, 9) * p[2]) / d;
  return { u: (nx + 1) / 2, v: (1 - ny) / 2, d };
}

/** Applies a column-major rigid or affine transform to a point. */
export function transformPoint(m: ArrayLike<number>, p: Vec3): Vec3 {
  return [
    el(m, 0) * p[0] + el(m, 4) * p[1] + el(m, 8) * p[2] + el(m, 12),
    el(m, 1) * p[0] + el(m, 5) * p[1] + el(m, 9) * p[2] + el(m, 13),
    el(m, 2) * p[0] + el(m, 6) * p[1] + el(m, 10) * p[2] + el(m, 14),
  ];
}

/** Normalised device depth in [0, 1] of a view-space depth (what `gl_FragDepth` takes). */
export function windowDepth(d: number, proj: ArrayLike<number>): number {
  const ndc = (el(proj, 10) * -d + el(proj, 14)) / d;
  return Math.min(1, Math.max(0, ndc * 0.5 + 0.5));
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function unit(v: Vec3): Vec3 | undefined {
  const n = Math.hypot(v[0], v[1], v[2]);
  return n > 1e-12 ? [v[0] / n, v[1] / n, v[2] / n] : undefined;
}

export const RING = {
  /** Neighbours on the ring. */
  count: 8,
  /** Ring radius in view coordinates (share of the view). */
  radius: 0.02,
  /** Normals further than this from the mean are outliers (degrees). */
  outlierDeg: 30,
} as const;

/**
 * Surface normal at (u, v), in view space, facing the camera. `sample` returns the
 * view-space point under view coordinates, or undefined where depth is invalid.
 * Normals of consecutive ring neighbours are averaged; those further than
 * `outlierDeg` from the mean are dropped and the rest averaged again.
 */
export function ringNormal(
  sample: (u: number, v: number) => Vec3 | undefined,
  u: number,
  v: number,
  radius: number = RING.radius,
  count: number = RING.count,
  outlierDeg: number = RING.outlierDeg,
): Vec3 | undefined {
  const centre = sample(u, v);
  if (!centre) return undefined;
  const ring: Vec3[] = [];
  for (let i = 0; i < count; i += 1) {
    const a = (2 * Math.PI * i) / count;
    const p = sample(u + radius * Math.cos(a), v + radius * Math.sin(a));
    if (p) ring.push(sub(p, centre));
  }
  if (ring.length < 3) return undefined;
  const towardsCamera: Vec3 = [-centre[0], -centre[1], -centre[2]];
  const normals: Vec3[] = [];
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    if (!a || !b) continue;
    const n = unit(cross(a, b));
    if (!n) continue;
    normals.push(dot(n, towardsCamera) < 0 ? [-n[0], -n[1], -n[2]] : n);
  }
  if (normals.length < 2) return undefined;
  const mean = (list: readonly Vec3[]): Vec3 | undefined =>
    unit(list.reduce<Vec3>((s, n) => [s[0] + n[0], s[1] + n[1], s[2] + n[2]], [0, 0, 0]));
  // Two passes: a wide cut, then a narrow one around the cleaner mean. One bad
  // neighbour spoils two adjacent normals; on a steep plane they can stay inside a
  // single 30° cut and still pull the mean by 5° (found by property D5).
  let current = mean(normals);
  if (!current) return undefined;
  for (const deg of [outlierDeg, outlierDeg / 3]) {
    const cosMax = Math.cos((deg * Math.PI) / 180);
    const ref: Vec3 = current;
    const kept = normals.filter((n) => dot(n, ref) >= cosMax);
    const next = kept.length >= 2 ? mean(kept) : undefined;
    if (!next) break;
    current = next;
  }
  return current;
}
