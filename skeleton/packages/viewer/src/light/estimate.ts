/**
 * Virtual light that follows the room (requirements 4.1 to 4.3). The scale of
 * WebXR light estimates differs between phones, so the estimate is used
 * relatively: intensity follows the current level against a slow reference of
 * this session, within 40 % to 150 % of the default light. The tint and the
 * direction come from the main light. Pure.
 */
import type { Vec3 } from '../geometry.ts';

export interface LightSample {
  /** RGB of the main light, linear, each >= 0. */
  primary: Vec3;
  /** Unit vector towards the main light. */
  direction: Vec3;
  /** RGB of the first spherical harmonics coefficient (ambient). */
  ambient: Vec3;
}

export const LIGHT = {
  /** Time constant of the visible light (smoothing), milliseconds. */
  tauMs: 600,
  /** Time constant of the session's reference level, milliseconds. */
  referenceTauMs: 20_000,
  /**
   * For the first seconds of tracking the reference follows faster: the camera's
   * exposure is still settling, and a low first sample made content 150 % bright
   * for about 10 s on the phone (FN-017).
   */
  warmupMs: 5000,
  warmupTauMs: 1000,
  minScale: 0.4,
  maxScale: 1.5,
  /** Share of white mixed into the tint, so colour casts stay mild. */
  whiteMix: 0.5,
} as const;

export interface LightState {
  /** Latest raw level (for the dark cause and telemetry). */
  readonly raw?: number;
  /** Smoothed level. */
  readonly level?: number;
  /** Slow reference level, updated only while tracking is trusted. */
  readonly reference?: number;
  /** Trusted time the reference has been following, milliseconds. */
  readonly referenceAgeMs?: number;
  readonly tint: Vec3;
  readonly direction?: Vec3;
}

export const INITIAL_LIGHT: LightState = { tint: [1, 1, 1] };

const luma = (c: Vec3): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** One number for how much light the estimate reports. */
export function lightLevel(s: LightSample): number {
  return Math.max(0, luma(s.primary)) + Math.max(0, luma(s.ambient));
}

/** Exponential smoothing step: never overshoots, and a constant input stays constant. */
export function emaStep(prev: number, next: number, dtMs: number, tauMs: number): number {
  if (!Number.isFinite(prev) || prev === next) return next;
  const dt = Math.max(0, dtMs);
  const alpha = tauMs <= 0 ? 1 : 1 - Math.exp(-dt / tauMs);
  return prev + alpha * (next - prev);
}

/** The main light's colour normalised to its brightest channel, mixed with white. */
export function tintOf(primary: Vec3, whiteMix: number = LIGHT.whiteMix): Vec3 {
  const max = Math.max(primary[0], primary[1], primary[2]);
  if (!(max > 0)) return [1, 1, 1];
  const mix = (c: number): number => whiteMix + (1 - whiteMix) * Math.max(0, c / max);
  return [mix(primary[0]), mix(primary[1]), mix(primary[2])];
}

function normalise(v: Vec3): Vec3 | undefined {
  const n = Math.hypot(v[0], v[1], v[2]);
  return n > 1e-6 ? [v[0] / n, v[1] / n, v[2] / n] : undefined;
}

export function stepLight(
  s: LightState,
  sample: LightSample | undefined,
  dtMs: number,
  trusted: boolean,
): LightState {
  if (!sample) return s;
  const raw = lightLevel(sample);
  if (!Number.isFinite(raw)) return s;
  const level = s.level === undefined ? raw : emaStep(s.level, raw, dtMs, LIGHT.tauMs);
  const age = s.referenceAgeMs ?? 0;
  const referenceTau = age < LIGHT.warmupMs ? LIGHT.warmupTauMs : LIGHT.referenceTauMs;
  const reference =
    s.reference === undefined
      ? raw
      : trusted
        ? emaStep(s.reference, raw, dtMs, referenceTau)
        : s.reference;
  const referenceAgeMs = trusted ? age + Math.max(0, dtMs) : age;
  const target = tintOf(sample.primary);
  const tint: Vec3 = [
    emaStep(s.tint[0], target[0], dtMs, LIGHT.tauMs),
    emaStep(s.tint[1], target[1], dtMs, LIGHT.tauMs),
    emaStep(s.tint[2], target[2], dtMs, LIGHT.tauMs),
  ];
  // A zero intensity means "no estimate" (Lighting Estimation spec): keep the direction.
  const hasLight = Math.max(sample.primary[0], sample.primary[1], sample.primary[2]) > 0;
  const towards = hasLight ? normalise(sample.direction) : undefined;
  let direction = s.direction;
  if (towards) {
    direction = s.direction
      ? (normalise([
          emaStep(s.direction[0], towards[0], dtMs, LIGHT.tauMs),
          emaStep(s.direction[1], towards[1], dtMs, LIGHT.tauMs),
          emaStep(s.direction[2], towards[2], dtMs, LIGHT.tauMs),
        ]) ?? towards)
      : towards;
  }
  return { raw, level, reference, referenceAgeMs, tint, ...(direction ? { direction } : {}) };
}

/** Intensity scale for the default lights; 1 without an estimate. */
export function lightScale(s: LightState): number {
  if (s.level === undefined || s.reference === undefined || !(s.reference > 0)) return 1;
  const r = s.level / s.reference;
  if (!Number.isFinite(r)) return 1;
  return Math.min(LIGHT.maxScale, Math.max(LIGHT.minScale, r));
}
