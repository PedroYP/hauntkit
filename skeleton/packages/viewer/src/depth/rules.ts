/**
 * Depth rules (requirements 2 to 4; properties D1, D2 and D6): how far real
 * depth is pushed back, how wide the floor band is, when a depth frame is fresh
 * enough, and when depth sensing should run at all. Pure.
 */
import type { DeviceTier } from '../capabilities.ts';
import { percentile } from '../stats.ts';

export const DEPTH = {
  /** Real depth is pushed away from the camera by base + perM · d, at most maxM. */
  biasBaseM: 0.02,
  biasPerM: 0.02,
  biasMaxM: 0.06,
  /** Depth beyond this never hides content (ARCore is most accurate up to about 5 m). */
  maxOccluderM: 6,
  /** Floor band: factor × noise p75 + add, within [min, max]. */
  bandFactor: 1.4,
  bandAddM: 0.01,
  bandMinM: 0.025,
  /**
   * At most 12 cm: on the phone the band reached 20 cm, counting chair legs and boxes
   * near the floor as floor noise, and a wide band also stops a hand above a table
   * from hiding anything (FN-019).
   */
  bandMaxM: 0.12,
  /** Band until the noise has been measured. */
  bandDefaultM: 0.05,
  bandEveryMs: 500,
  bandMinPoints: 12,
  /** Points this close to the floor count as floor when measuring its noise. */
  bandNearM: 0.1,
  occlusionFreshMs: 250,
  queryFreshMs: 800,
  /** Depth keeps running this long after the last query. */
  queryKeepAliveMs: 2000,
} as const;

/** How far real depth at distance d is pushed away from the camera (metres). */
export function occlusionBiasM(d: number): number {
  return Math.min(DEPTH.biasMaxM, DEPTH.biasBaseM + DEPTH.biasPerM * Math.max(0, d));
}

/**
 * Floor band from the floor's depth noise (distances of depth points to the floor);
 * undefined with fewer than `bandMinPoints` points.
 */
export function floorBandM(residualsM: readonly number[]): number | undefined {
  const r = residualsM.filter((x) => Number.isFinite(x)).map((x) => Math.abs(x));
  if (r.length < DEPTH.bandMinPoints) return undefined;
  const band = DEPTH.bandFactor * percentile(r, 0.75) + DEPTH.bandAddM;
  return Math.min(DEPTH.bandMaxM, Math.max(DEPTH.bandMinM, band));
}

/**
 * The support check (TR-19): depth measures the real surface around placed content.
 * On a sunlit glossy floor the platform's floor plane moved by 10 to 30 cm while depth
 * stayed with the real floor: content that followed the plane, or stayed at the plane's
 * first height, was hidden by depth inside the floor (FN-024, FN-025). The values are ours.
 */
export const SUPPORT_CHECK = {
  everyMs: 500,
  /** Depth samples across the view (columns, rows). */
  grid: [12, 16],
  /** Points within this horizontal distance of the content's base... */
  radiusM: 0.6,
  /** ...and within this height of it count as its support. */
  windowM: 0.2,
  minPoints: 12,
  /**
   * A measurement whose heights spread more than this (interquartile range) is skipped:
   * on the glossy floor one noisy episode, with the floor band at its 12 cm ceiling,
   * confirmed a height 12 cm too low and the cube took three moves to come back (FN-026).
   */
  maxSpreadM: 0.04,
  /** After a move, the check waits this long before it may move the content again. */
  cooldownMs: 3000,
  /**
   * Depth counts only this long after it became fresh: depth from motion needs the phone
   * to move first, and the first move after placement was 8 cm off (FN-028).
   */
  warmupMs: 2000,
  /** The content moves only when its support lies at least this far from its base... */
  minOffsetM: 0.03,
  /** ...in `needed` measurements in a row that agree within `agreeM` (3 until FN-028). */
  needed: 4,
  agreeM: 0.02,
  /** Resting on the floor, the floor memory follows depth when it is this far off. */
  floorOffM: 0.04,
} as const;

/**
 * Height of the real surface under content whose base is at `base` (world points from
 * depth): the median height of points near the base, or undefined with too few.
 */
export function supportHeightM(
  points: readonly (readonly number[])[],
  base: readonly number[],
): number | undefined {
  const [bx = 0, by = 0, bz = 0] = base;
  const ys = points
    .filter(
      ([x = Number.NaN, y = Number.NaN, z = Number.NaN]) =>
        Number.isFinite(x) &&
        Number.isFinite(y) &&
        Number.isFinite(z) &&
        Math.hypot(x - bx, z - bz) <= SUPPORT_CHECK.radiusM &&
        Math.abs(y - by) <= SUPPORT_CHECK.windowM,
    )
    .map((p) => p[1] ?? 0);
  if (ys.length < SUPPORT_CHECK.minPoints) return undefined;
  if (percentile(ys, 0.75) - percentile(ys, 0.25) > SUPPORT_CHECK.maxSpreadM) return undefined;
  return percentile(ys, 0.5);
}

/**
 * One measurement into the check. A missing measurement starts it over; `needed`
 * measurements in a row within `agreeM` of each other confirm their median.
 */
export function stepSupportCheck(
  heights: readonly number[],
  measured: number | undefined,
): { heights: number[]; confirmedY?: number } {
  if (measured === undefined) return { heights: [] };
  const next = [...heights, measured].slice(-SUPPORT_CHECK.needed);
  if (next.length < SUPPORT_CHECK.needed) return { heights: next };
  if (Math.max(...next) - Math.min(...next) > SUPPORT_CHECK.agreeM) return { heights: next };
  return { heights: [], confirmedY: percentile(next, 0.5) };
}

/** A frame is fresh when it is at most `maxAgeMs` old (and not from the future). */
export function isFresh(frameTimeMs: number | undefined, nowMs: number, maxAgeMs: number): boolean {
  if (frameTimeMs === undefined) return false;
  const age = nowMs - frameTimeMs;
  return age >= 0 && age <= maxAgeMs;
}

export type DepthStatus = 'off' | 'unavailable' | 'waiting' | 'ok' | 'stale';

export function depthStatus(input: {
  available: boolean;
  wanted: boolean;
  lastFrameMs?: number;
  validShare: number;
  nowMs: number;
}): DepthStatus {
  if (!input.available) return 'unavailable';
  if (!input.wanted) return 'off';
  if (input.lastFrameMs === undefined || input.validShare === 0) return 'waiting';
  return isFresh(input.lastFrameMs, input.nowMs, DEPTH.occlusionFreshMs) ? 'ok' : 'stale';
}

/** Depth runs only while something uses it (requirement 4.1). */
export function depthWanted(input: {
  occlusion: boolean;
  placed: boolean;
  tier: DeviceTier;
  lastQueryMs?: number;
  nowMs: number;
}): boolean {
  const queried =
    input.lastQueryMs !== undefined && input.nowMs - input.lastQueryMs <= DEPTH.queryKeepAliveMs;
  return (input.occlusion && input.placed && input.tier !== 'low') || queried;
}
