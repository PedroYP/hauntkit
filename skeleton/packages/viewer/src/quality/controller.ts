/**
 * Adaptive quality (requirements 5.1 to 5.4): the tier steps down one level
 * after 3 s of slow frames and up one level after 15 s of fast frames, never
 * above a cap set by the device's base tier, a low battery and the system's
 * compute pressure. The asymmetry keeps the tier from oscillating. Pure.
 */
import type { DeviceTier } from '../capabilities.ts';

export const QUALITY = {
  downAfterMs: 3000,
  upAfterMs: 15_000,
  slowLoopP90Ms: 28,
  slowFrameP90Ms: 50,
  fastLoopP90Ms: 14,
  fastFrameP90Ms: 40,
  /** Frames needed in the statistics before judging. */
  minSamples: 30,
  lowBatteryLevel: 0.15,
} as const;

export type Pressure = 'nominal' | 'fair' | 'serious' | 'critical';

const TIERS: readonly DeviceTier[] = ['low', 'medium', 'high'];
const rank = (t: DeviceTier): number => TIERS.indexOf(t);
const byRank = (r: number): DeviceTier => TIERS[Math.max(0, Math.min(2, r))] ?? 'low';

export interface QualityState {
  readonly tier: DeviceTier;
  readonly base: DeviceTier;
  readonly slowSinceMs?: number;
  readonly fastSinceMs?: number;
}

export interface QualityInput {
  nowMs: number;
  loopP90Ms: number;
  frameP90Ms: number;
  samples: number;
  battery?: { level: number; charging: boolean };
  pressure?: Pressure;
}

export type QualityReason = 'slow' | 'fast' | 'battery' | 'pressure';

export interface QualityChange {
  from: DeviceTier;
  to: DeviceTier;
  reason: QualityReason;
}

export function initialQuality(base: DeviceTier): QualityState {
  return { tier: base, base };
}

/** Highest tier allowed now, and what limits it below the base tier. */
export function qualityCap(
  base: DeviceTier,
  battery?: QualityInput['battery'],
  pressure?: Pressure,
): { cap: DeviceTier; reason?: 'battery' | 'pressure' } {
  let cap = rank(base);
  let reason: 'battery' | 'pressure' | undefined;
  if (battery && !battery.charging && battery.level <= QUALITY.lowBatteryLevel) {
    cap = 0;
    reason = 'battery';
  }
  const limit = pressure === 'critical' ? 0 : pressure === 'serious' ? 1 : 2;
  if (limit < cap) {
    cap = limit;
    reason = 'pressure';
  }
  return { cap: byRank(cap), ...(reason ? { reason } : {}) };
}

export function stepQuality(
  s: QualityState,
  input: QualityInput,
): { state: QualityState; change?: QualityChange } {
  const { cap, reason: capReason } = qualityCap(s.base, input.battery, input.pressure);
  if (rank(s.tier) > rank(cap)) {
    return {
      state: { tier: cap, base: s.base },
      change: { from: s.tier, to: cap, reason: capReason ?? 'battery' },
    };
  }
  if (input.samples < QUALITY.minSamples) return { state: s };

  const slow = input.loopP90Ms > QUALITY.slowLoopP90Ms || input.frameP90Ms > QUALITY.slowFrameP90Ms;
  const fast = input.loopP90Ms < QUALITY.fastLoopP90Ms && input.frameP90Ms < QUALITY.fastFrameP90Ms;
  const { nowMs } = input;

  if (slow) {
    const since = s.slowSinceMs ?? nowMs;
    if (nowMs - since >= QUALITY.downAfterMs && rank(s.tier) > 0) {
      const to = byRank(rank(s.tier) - 1);
      return { state: { tier: to, base: s.base }, change: { from: s.tier, to, reason: 'slow' } };
    }
    return { state: { tier: s.tier, base: s.base, slowSinceMs: since } };
  }
  if (fast) {
    const since = s.fastSinceMs ?? nowMs;
    if (nowMs - since >= QUALITY.upAfterMs && rank(s.tier) < rank(cap)) {
      const to = byRank(rank(s.tier) + 1);
      return { state: { tier: to, base: s.base }, change: { from: s.tier, to, reason: 'fast' } };
    }
    return { state: { tier: s.tier, base: s.base, fastSinceMs: since } };
  }
  return { state: { tier: s.tier, base: s.base } };
}

/** Translucent surface fills drawn at once, per tier. */
export const SURFACE_FILLS_BY_TIER: Readonly<Record<DeviceTier, number>> = {
  high: 8,
  medium: 6,
  low: 3,
};

/** Highest pixel ratio of the 3D view, per tier. */
export const PREVIEW_PIXEL_RATIO_BY_TIER: Readonly<Record<DeviceTier, number>> = {
  high: 2,
  medium: 1.5,
  low: 1,
};
