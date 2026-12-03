/**
 * Two-point frames and realignment (requirements 3.1 to 3.5; properties A1 to
 * A5). A frame has its origin at reference point A, its +x axis towards B on
 * the floor plane and +y up. The same two physical points tapped in another
 * session give the transform that puts every saved point back. Pure.
 */
import type { Vec3 } from '../geometry.ts';

export const ALIGN = {
  /** A and B must be at least this far apart on the floor plane. */
  minSeparationM: 0.5,
  /**
   * A new pair matches the saved one within max(absolute, relative × saved distance).
   * 5 cm and 5 % until FN-027: on the phone, pairs of the same corners came back 7 cm off,
   * because aiming the ring at a corner already misses by 2 to 3 cm per point.
   */
  mismatchAbsM: 0.08,
  mismatchRel: 0.06,
  /** Up to this difference the pair is most likely the same points: "use anyway" comes first. */
  nearMissM: 0.2,
  /** Assumed error of one tap, metres. */
  tapErrorM: 0.02,
} as const;

/** Frame → world: rotate about +y by `yaw` (radians), then add `origin`. */
export interface Frame {
  readonly origin: Vec3;
  readonly yaw: number;
}

export const WORLD_FRAME: Frame = { origin: [0, 0, 0], yaw: 0 };

/** Horizontal distance between two points. */
export function separationM(a: Vec3, b: Vec3): number {
  return Math.hypot(b[0] - a[0], b[2] - a[2]);
}

/**
 * The frame from two reference points, or a reason it cannot be built.
 * Rotating +x by `yaw` about +y gives (cos yaw, 0, −sin yaw): it points from A to B.
 */
export function frameFromPoints(
  a: Vec3,
  b: Vec3,
): { frame: Frame; separationM: number } | { error: 'too-close' } {
  const s = separationM(a, b);
  if (!(s >= ALIGN.minSeparationM)) return { error: 'too-close' };
  const yaw = Math.atan2(-(b[2] - a[2]), b[0] - a[0]);
  return { frame: { origin: a, yaw }, separationM: s };
}

export function toWorldFrame(f: Frame, p: Vec3): Vec3 {
  const c = Math.cos(f.yaw);
  const s = Math.sin(f.yaw);
  return [f.origin[0] + c * p[0] + s * p[2], f.origin[1] + p[1], f.origin[2] - s * p[0] + c * p[2]];
}

export function fromWorldFrame(f: Frame, w: Vec3): Vec3 {
  const dx = w[0] - f.origin[0];
  const dz = w[2] - f.origin[2];
  const c = Math.cos(f.yaw);
  const s = Math.sin(f.yaw);
  return [c * dx - s * dz, w[1] - f.origin[1], s * dx + c * dz];
}

/** A mismatch small enough that the same points, aimed less precisely, explain it. */
export function nearMiss(savedM: number, newM: number): boolean {
  return Math.abs(newM - savedM) <= ALIGN.nearMissM;
}

/** Whether a new pair of taps matches the saved separation (A3). */
export function pairMatches(savedM: number, newM: number): boolean {
  const tolerance = Math.max(ALIGN.mismatchAbsM, ALIGN.mismatchRel * savedM);
  return Math.abs(newM - savedM) <= tolerance;
}

/**
 * Expected position error at distance `rM` from A after a realignment with
 * separation `dM` (A5): one tap error at A, plus the turn error from both taps
 * (about 2e/d radians) times the distance.
 */
export function expectedErrorM(
  rM: number,
  dM: number,
  tapErrorM: number = ALIGN.tapErrorM,
): number {
  return tapErrorM * (1 + (2 * Math.max(0, rM)) / Math.max(dM, ALIGN.minSeparationM));
}

/**
 * Expected error after a return whose pair differed from the saved one by `mismatchM`.
 * The distance between two taps changes by at most the sum of their errors, so at least
 * one tap was off by half the difference: the estimate uses that, never less than the
 * usual tap error. On the phone a pair 2.1 m off was accepted and the line said ±7 cm,
 * the estimate for a perfect pair (FN-029).
 */
export function returnErrorM(rM: number, dM: number, mismatchM: number): number {
  const tap = Math.max(ALIGN.tapErrorM, Math.abs(mismatchM) / 2);
  return expectedErrorM(rM, dM, tap);
}
