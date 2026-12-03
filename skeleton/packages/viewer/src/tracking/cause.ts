/**
 * Why tracking was probably lost. WebXR only says that the pose is missing;
 * ARCore knows the reason (too little light, too much motion, too few
 * features, camera taken) but does not pass it to the page. The viewer infers
 * it from what it can see: session visibility, the light estimate and the
 * motion just before the loss (requirement 2.1). Pure.
 */
import type { Quat, Vec3 } from '../geometry.ts';
import type { Pose } from '../platform/adapter.ts';

export type LossCause = 'hidden' | 'dark' | 'fast' | 'unknown';

export const CAUSE_RULES = {
  /** Turning faster than this before the loss counts as fast motion (degrees per second). */
  fastDegPerS: 150,
  /** Moving faster than this before the loss counts as fast motion (metres per second). */
  fastMPerS: 1.2,
  /** Motion is judged over this window before the loss. */
  motionWindowMs: 400,
  /** Light below this share of the session's reference counts as dark. */
  darkRelative: 0.25,
  /** Light below this absolute level counts as dark (to be measured on the phone). */
  darkAbsolute: 0.02,
} as const;

export interface MotionSample {
  tMs: number;
  pose: Pose;
}

/** Angle between two orientations, in degrees, in [0, 180]. */
export function angleBetweenDeg(a: Quat, b: Quat): number {
  const dot = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]);
  return (2 * Math.acos(Math.min(1, dot)) * 180) / Math.PI;
}

function dist(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** Keeps the samples of the last `windowMs`, oldest first. */
export function pushMotion(
  history: readonly MotionSample[],
  sample: MotionSample,
  windowMs: number = CAUSE_RULES.motionWindowMs,
): MotionSample[] {
  const kept = history.filter((s) => sample.tMs - s.tMs <= windowMs && s.tMs < sample.tMs);
  kept.push(sample);
  return kept;
}

/**
 * Peak turning and moving speed between consecutive samples. Pairs closer than
 * 8 ms are skipped: their speeds are dominated by noise.
 */
export function motionSpeed(samples: readonly MotionSample[]): { degPerS: number; mPerS: number } {
  let degPerS = 0;
  let mPerS = 0;
  for (let i = 1; i < samples.length; i += 1) {
    const a = samples[i - 1];
    const b = samples[i];
    if (!a || !b) continue;
    const dtS = (b.tMs - a.tMs) / 1000;
    if (dtS < 0.008) continue;
    degPerS = Math.max(degPerS, angleBetweenDeg(a.pose.orientation, b.pose.orientation) / dtS);
    mPerS = Math.max(mPerS, dist(a.pose.position, b.pose.position) / dtS);
  }
  return { degPerS, mPerS };
}

export interface CauseInput {
  /** The session (or page) is visible to the person. */
  visible: boolean;
  /** Latest raw light level and the session's reference, when light estimation runs. */
  light?: { level: number; reference?: number };
  /** Peak speeds just before the loss. */
  motion?: { degPerS: number; mPerS: number };
}

export function isDark(light: CauseInput['light']): boolean {
  if (!light || !Number.isFinite(light.level)) return false;
  if (light.level < CAUSE_RULES.darkAbsolute) return true;
  const ref = light.reference;
  return ref !== undefined && ref > 0 && light.level < CAUSE_RULES.darkRelative * ref;
}

export function isFast(motion: CauseInput['motion']): boolean {
  if (!motion) return false;
  return motion.degPerS > CAUSE_RULES.fastDegPerS || motion.mPerS > CAUSE_RULES.fastMPerS;
}

/** The most likely cause, in a fixed order: hidden, dark, fast, unknown. */
export function inferCause(input: CauseInput): LossCause {
  if (!input.visible) return 'hidden';
  if (isDark(input.light)) return 'dark';
  if (isFast(input.motion)) return 'fast';
  return 'unknown';
}
