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
