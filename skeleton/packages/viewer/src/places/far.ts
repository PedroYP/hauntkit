/**
 * Far placement (requirements 1.1 and 1.2; properties F1 to F3): the
 * screen-centre ray against the known floor, beyond the reach of hit-test,
 * with the error a small pitch error makes at that distance. Pure.
 */
import type { Vec3 } from '../geometry.ts';

export const FAR = {
  /** The ray must point at least this far below the horizon (degrees). */
  minDepressionDeg: 3,
  /** Default maximum distance (metres); the manifest may set another. */
  maxM: 60,
  /** Pitch error assumed for the uncertainty (degrees). */
  pitchErrorDeg: 0.5,
  /**
   * Depth closer than the far point by more than max(absolute, relative × its depth)
   * means something real stands in front: a wall the platform has not found as a plane.
   * On the phone a plain wall 2 m away got a far target 6 to 7.6 m behind it (FN-030).
   */
  depthMarginM: 0.5,
  depthMarginRel: 0.25,
  /** Depth samples needed around the far point. */
  depthMinSamples: 3,
  /** With depth available, the far target waits this long for a first depth frame. */
  depthWaitMs: 1500,
} as const;

export interface FarHit {
  point: Vec3;
  /** Horizontal distance from the camera, metres. */
  distanceM: number;
  /** Distance error from `pitchErrorDeg`, metres (towards the camera is smaller). */
  uncertaintyM: number;
  depressionDeg: number;
}

const rad = (deg: number): number => (deg * Math.PI) / 180;

/** Horizontal distance error for a camera `heightM` above the floor, at depression `alphaDeg`. */
export function farUncertaintyM(
  heightM: number,
  alphaDeg: number,
  pitchErrorDeg: number = FAR.pitchErrorDeg,
): number {
  const near = heightM / Math.tan(rad(alphaDeg));
  const shallow = alphaDeg - pitchErrorDeg;
  // A ray this shallow may not meet the floor at all: the error is unbounded.
  if (shallow <= 0) return Infinity;
  return Math.max(0, heightM / Math.tan(rad(shallow)) - near);
}

/**
 * Where a ray from `origin` along `dir` meets the floor at height `floorY`, or
 * undefined when it points too flat, from below the floor, or too far.
 */
export function farHit(
  origin: Vec3,
  dir: Vec3,
  floorY: number,
  maxM: number = FAR.maxM,
): FarHit | undefined {
  const len = Math.hypot(dir[0], dir[1], dir[2]);
  if (!(len > 0)) return undefined;
  const d: Vec3 = [dir[0] / len, dir[1] / len, dir[2] / len];
  const heightM = origin[1] - floorY;
  if (!(heightM > 0)) return undefined;
  const horizontal = Math.hypot(d[0], d[2]);
  const depressionDeg = (Math.atan2(-d[1], horizontal) * 180) / Math.PI;
  if (depressionDeg < FAR.minDepressionDeg) return undefined;
  const t = heightM / -d[1];
  const point: Vec3 = [origin[0] + t * d[0], floorY, origin[2] + t * d[2]];
  const distanceM = Math.hypot(point[0] - origin[0], point[2] - origin[2]);
  if (distanceM > maxM) return undefined;
  return {
    point,
    distanceM,
    uncertaintyM: farUncertaintyM(heightM, depressionDeg),
    depressionDeg,
  };
}

/**
 * Whether real depth around the far point shows something in front of it. `pointDepthM`
 * is the far point's distance from the camera plane; `depthsM` are depth readings at and
 * around its place in the view (undefined where depth is invalid). With too few readings
 * nothing is known, and the point is not blocked: depth on phones ends at about 8 m,
 * so an open floor beyond that reads invalid.
 */
export function farBlockedByDepth(
  pointDepthM: number,
  depthsM: readonly (number | undefined)[],
): boolean {
  const valid = depthsM
    .filter((d): d is number => d !== undefined && Number.isFinite(d) && d > 0)
    .sort((a, b) => a - b);
  if (valid.length < FAR.depthMinSamples) return false;
  const mid = valid.length / 2;
  const median =
    valid.length % 2 === 1
      ? (valid[Math.floor(mid)] ?? 0)
      : ((valid[mid - 1] ?? 0) + (valid[mid] ?? 0)) / 2;
  const margin = Math.max(FAR.depthMarginM, FAR.depthMarginRel * pointDepthM);
  return median < pointDepthM - margin;
}

/** Rounded distance and uncertainty for the line ("≈ 23 m ± 2 m"). */
export function farWords(hit: { distanceM: number; uncertaintyM: number }): {
  d: number;
  u: number | string;
} {
  const u = hit.uncertaintyM;
  return {
    d: Math.round(hit.distanceM),
    u: Number.isFinite(u) ? Math.max(1, Math.round(u)) : '?',
  };
}
