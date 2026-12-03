/**
 * The effective placement candidate (requirements 4.1 and 4.3; S8, S10):
 * - a grace period, so one or two dropped hit-test frames do not make the
 *   reticle and the "tap to place" line blink (FN-006: 14 changes in 130 s);
 * - snapping onto the surface the hit lies on, so content sits at the
 *   surface's height instead of where a noisy hit landed.
 */
import type { Vec3 } from '../geometry.ts';
import type { Candidate } from '../platform/adapter.ts';
import { toLocal, type PlaneObservation } from './observation.ts';
import { pointInPolygon } from './polygon.ts';

export const CANDIDATE_GRACE_MS = 300;
export const SNAP_MAX_M = 0.05;

export interface GraceState {
  readonly last?: Candidate;
  readonly lastSeenMs?: number;
}

export const EMPTY_GRACE: GraceState = {};

export function graceCandidate(
  state: GraceState,
  hit: Candidate | undefined,
  nowMs: number,
): { state: GraceState; candidate: Candidate | undefined; stale: boolean } {
  if (hit) return { state: { last: hit, lastSeenMs: nowMs }, candidate: hit, stale: false };
  if (
    state.last &&
    state.lastSeenMs !== undefined &&
    nowMs - state.lastSeenMs <= CANDIDATE_GRACE_MS
  )
    return { state, candidate: state.last, stale: true };
  return { state: EMPTY_GRACE, candidate: undefined, stale: false };
}

export interface SnapTarget {
  readonly key: string;
  readonly plane: PlaneObservation;
}

export interface Snapped {
  readonly candidate: Candidate;
  /** Surface the candidate lies on, when one was found. */
  readonly surfaceKey?: string;
  /** Distance moved to reach the surface (signed along world y for horizontal surfaces). */
  readonly offsetM: number;
}

/** Height of the plane at (x, z): the point on the plane straight above or below. */
function planeHeightAt(plane: PlaneObservation, x: number, z: number): number {
  const [nx, ny, nz] = plane.normal;
  const [cx, cy, cz] = plane.centre;
  return cy - (nx * (x - cx) + nz * (z - cz)) / ny;
}

/**
 * Moves a candidate onto the stable surface it lies on, by at most SNAP_MAX_M.
 * Horizontal surfaces change only the height; vertical ones move along the normal.
 */
export function snapCandidate(c: Candidate, targets: readonly SnapTarget[]): Snapped {
  const p = c.pose.position;
  let best: { key: string; position: Vec3; offset: number } | undefined;
  for (const t of targets) {
    const plane = t.plane;
    if (c.orientation !== plane.orientation) continue;
    const local = toLocal(plane.pose, p);
    if (!pointInPolygon([local[0], local[2]], plane.polygon)) continue;
    if (plane.orientation === 'horizontal') {
      if (Math.abs(plane.normal[1]) < 1e-6) continue;
      const y = planeHeightAt(plane, p[0], p[2]);
      const offset = y - p[1];
      if (Math.abs(offset) > SNAP_MAX_M) continue;
      if (!best || Math.abs(offset) < Math.abs(best.offset))
        best = { key: t.key, position: [p[0], y, p[2]], offset };
    } else {
      const offset = -local[1];
      if (Math.abs(offset) > SNAP_MAX_M) continue;
      const [nx, ny, nz] = plane.normal;
      if (!best || Math.abs(offset) < Math.abs(best.offset))
        best = {
          key: t.key,
          position: [p[0] + nx * offset, p[1] + ny * offset, p[2] + nz * offset],
          offset,
        };
    }
  }
  if (!best) return { candidate: c, offsetM: 0 };
  return {
    candidate: { ...c, pose: { ...c.pose, position: best.position } },
    surfaceKey: best.key,
    offsetM: best.offset,
  };
}
