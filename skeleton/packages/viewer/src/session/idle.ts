/**
 * Sessions nobody uses (requirement 6.2). A phone left on a table with AR on
 * keeps the camera, tracking and the screen busy and heats up (FN-013). When
 * nobody touches the screen and the phone does not move (or has no pose, for
 * example face down), the viewer warns at 60 s and ends AR at 90 s. Pure.
 */
import type { Pose } from '../platform/adapter.ts';
import { angleBetweenDeg } from '../tracking/cause.ts';
import { distance } from '../geometry.ts';

export const IDLE = {
  /** The phone counts as still within this distance of where it was (metres). */
  stillM: 0.02,
  /** And within this rotation (degrees). */
  stillDeg: 2,
  warnAfterMs: 60_000,
  endAfterMs: 90_000,
} as const;

export interface IdleState {
  /** Start of the current idle period. */
  readonly sinceMs?: number;
  /** Pose at the start of the idle period. */
  readonly ref?: Pose;
}

export const INITIAL_IDLE: IdleState = {};

export interface IdleInput {
  nowMs: number;
  viewer?: Pose;
  /** A touch happened since the previous step. */
  touched: boolean;
}

export interface IdleResult {
  state: IdleState;
  idleMs: number;
  warn: boolean;
  end: boolean;
}

function moved(a: Pose, b: Pose): boolean {
  return (
    distance(a.position, b.position) > IDLE.stillM ||
    angleBetweenDeg(a.orientation, b.orientation) > IDLE.stillDeg
  );
}

export function stepIdle(s: IdleState, input: IdleInput): IdleResult {
  const { nowMs, viewer } = input;
  const restart = (): IdleResult => ({
    state: { sinceMs: nowMs, ...(viewer ? { ref: viewer } : {}) },
    idleMs: 0,
    warn: false,
    end: false,
  });
  if (input.touched || s.sinceMs === undefined) return restart();
  if (viewer && s.ref && moved(s.ref, viewer)) return restart();
  // A pose after a period without one becomes the reference; no pose counts as still.
  const state: IdleState = s.ref || !viewer ? s : { ...s, ref: viewer };
  const idleMs = Math.max(0, nowMs - s.sinceMs);
  return {
    state,
    idleMs,
    warn: idleMs >= IDLE.warnAfterMs,
    end: idleMs >= IDLE.endAfterMs,
  };
}

/** Pretends the current idle period started `ms` earlier (development helper). */
export function shiftIdle(s: IdleState, ms: number): IdleState {
  return s.sinceMs === undefined ? s : { ...s, sinceMs: s.sinceMs - ms };
}
