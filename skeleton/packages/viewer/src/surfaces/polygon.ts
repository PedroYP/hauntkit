/**
 * 2D polygon helpers for plane footprints. Pure, no three.js.
 * Points are [x, y] pairs; for horizontal planes the pair is world (x, z).
 */

export type P2 = readonly [number, number];
export type Polygon = readonly P2[];

export interface Box2 {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** Absolute area (shoelace formula). Degenerate polygons have area 0. */
export function polygonArea(poly: Polygon): number {
  let twice = 0;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (!a || !b) continue;
    twice += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(twice) / 2;
}

/** Area-weighted centroid; the mean of the points when the area is (almost) zero. */
export function polygonCentroid(poly: Polygon): P2 {
  if (poly.length === 0) return [0, 0];
  let twice = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (!a || !b) continue;
    const cross = a[0] * b[1] - b[0] * a[1];
    twice += cross;
    cx += (a[0] + b[0]) * cross;
    cy += (a[1] + b[1]) * cross;
  }
  if (Math.abs(twice) < 1e-12) {
    const sx = poly.reduce((s, p) => s + p[0], 0);
    const sy = poly.reduce((s, p) => s + p[1], 0);
    return [sx / poly.length, sy / poly.length];
  }
  return [cx / (3 * twice), cy / (3 * twice)];
}

export function bounds(poly: Polygon): Box2 {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of poly) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  return { minX, maxX, minY, maxY };
}

/** Even-odd rule (ray casting). Points exactly on an edge may fall either way. */
export function pointInPolygon(p: P2, poly: Polygon): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const a = poly[i];
    const b = poly[j];
    if (!a || !b) continue;
    if (a[1] > p[1] !== b[1] > p[1]) {
      const x = ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0];
      if (p[0] < x) inside = !inside;
    }
  }
  return inside;
}

/** Distance from a point to a polygon: 0 inside, otherwise to its nearest edge. */
export function distanceToPolygon(p: P2, poly: Polygon): number {
  if (poly.length === 0) return Infinity;
  if (poly.length >= 3 && pointInPolygon(p, poly)) return 0;
  let best = Infinity;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (!a || !b) continue;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy;
    const t =
      len2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy)));
  }
  return best;
}

/**
 * World points that do not lie under a higher horizontal surface (its footprint at
 * least `minGapM` above the point). A floor label under a table top would look as
 * if it named the table (FN-017).
 */
export function pointsNotUnder(
  points: readonly (readonly [number, number, number])[],
  covers: readonly { outlineXZ: Polygon; y: number }[],
  minGapM: number,
): (readonly [number, number, number])[] {
  return points.filter(
    (p) => !covers.some((c) => c.y >= p[1] + minGapM && pointInPolygon([p[0], p[2]], c.outlineXZ)),
  );
}

export const MAX_COVERAGE_CELLS = 2500;

/**
 * Fraction of the target polygon covered by the union of the coverers,
 * measured on a grid of cell centres inside the target (requirement 2.5).
 * The cell grows for large targets so at most about MAX_COVERAGE_CELLS cells are used.
 */
export function coverage(target: Polygon, coverers: readonly Polygon[], cellM = 0.05): number {
  if (target.length < 3 || coverers.length === 0) return 0;
  const box = bounds(target);
  const area = (box.maxX - box.minX) * (box.maxY - box.minY);
  const cell = Math.max(cellM, Math.sqrt(area / MAX_COVERAGE_CELLS));
  const boxes = coverers.map(bounds);
  let inside = 0;
  let covered = 0;
  for (let x = box.minX + cell / 2; x < box.maxX; x += cell) {
    for (let y = box.minY + cell / 2; y < box.maxY; y += cell) {
      const p: P2 = [x, y];
      if (!pointInPolygon(p, target)) continue;
      inside += 1;
      for (let k = 0; k < coverers.length; k += 1) {
        const b = boxes[k];
        const poly = coverers[k];
        if (!b || !poly || x < b.minX || x > b.maxX || y < b.minY || y > b.maxY) continue;
        if (pointInPolygon(p, poly)) {
          covered += 1;
          break;
        }
      }
    }
  }
  if (inside === 0) {
    // Smaller than one cell: judge by the centroid.
    const c = polygonCentroid(target);
    return coverers.some((poly) => pointInPolygon(c, poly)) ? 1 : 0;
  }
  return covered / inside;
}
