/**
 * Tracking recovery as a pure state machine (requirements 1.1 to 1.6):
 *
 *   ok ──untrusted──▶ wobble ──0.9 s──▶ lost ──trusted──▶ resuming ──5 frames, 0.5 s──▶ ok
 *          ▲             │ trusted                ▲            │ untrusted
 *          └─────────────┘                        └────────────┘
 *
 * A short loss (wobble) ends on the first trusted frame without any message.
 * Once the strip is shown, the content stays hidden until tracking has been
 * steady again, so it never reappears in a wrong place for a few frames.
 */
import type { TrackingState } from '../platform/adapter.ts';
import type { LossCause } from './cause.ts';

export const RECOVERY = {
  /** The strip appears after this much continuous loss. */
  stripAfterMs: 900,
  /** "Place again" is offered after this much loss. */
  optionsAfterMs: 5000,
  /** After a loss this long, a placement may have moved: ask the person. */
  staleAfterMs: 9000,
  /** Consecutive trusted frames needed to leave the strip. */
  resumeFrames: 5,
  /** And at least this long since tracking came back. */
  resumeMinMs: 500,
} as const;

export type RecoveryPhase = 'ok' | 'wobble' | 'lost' | 'resuming';

export interface RecoveryState {
  readonly phase: RecoveryPhase;
  readonly lossStartMs?: number;
  readonly resumeStartMs?: number;
  readonly trustedFrames: number;
  readonly strip: boolean;
  readonly options: boolean;
  readonly stale: boolean;
  readonly cause?: LossCause;
}

export const INITIAL_RECOVERY: RecoveryState = {
  phase: 'ok',
  trustedFrames: 0,
  strip: false,
  options: false,
  stale: false,
};

export type RecoveryEvent =
  | { type: 'tracking-loss'; cause: LossCause }
  | { type: 'recovery-strip'; cause: LossCause; lostMs: number }
  | { type: 'recovery-cause'; cause: LossCause }
  | { type: 'recovery-options'; lostMs: number }
  | { type: 'recovery-stale'; lostMs: number }
  | {
      type: 'recovered';
      lostMs: number;
      strip: boolean;
      stale: boolean;
      cause: LossCause;
    };

export interface RecoveryInput {
  nowMs: number;
  tracking: TrackingState;
  /** Probable cause, evaluated only while tracking is not trusted. */
  cause: () => LossCause;
}

/** Only a full pose is trusted: an estimated one (`limited`) is not. */
export const isTrusted = (tracking: TrackingState): boolean => tracking === 'tracking';

/** Content may be drawn only when the phase is `ok` (R4). */
export const contentTrusted = (s: RecoveryState): boolean => s.phase === 'ok';

export function stepRecovery(
  s: RecoveryState,
  input: RecoveryInput,
): { state: RecoveryState; events: RecoveryEvent[] } {
  const { nowMs, tracking } = input;
  const events: RecoveryEvent[] = [];
  // Starting the camera is not a loss (FN-008).
  if (tracking === 'initializing' && s.phase === 'ok') return { state: s, events };

  if (isTrusted(tracking)) {
    switch (s.phase) {
      case 'ok':
        return { state: s, events };
      case 'wobble': {
        const start = s.lossStartMs ?? nowMs;
        events.push({
          type: 'recovered',
          lostMs: Math.round(nowMs - start),
          strip: false,
          stale: false,
          cause: s.cause ?? 'unknown',
        });
        return { state: INITIAL_RECOVERY, events };
      }
      case 'lost':
        return {
          state: { ...s, phase: 'resuming', resumeStartMs: nowMs, trustedFrames: 1 },
          events,
        };
      case 'resuming': {
        const frames = s.trustedFrames + 1;
        const since = s.resumeStartMs ?? nowMs;
        if (frames >= RECOVERY.resumeFrames && nowMs - since >= RECOVERY.resumeMinMs) {
          events.push({
            type: 'recovered',
            lostMs: Math.round(since - (s.lossStartMs ?? since)),
            strip: s.strip,
            stale: s.stale,
            cause: s.cause ?? 'unknown',
          });
          return { state: INITIAL_RECOVERY, events };
        }
        return { state: { ...s, trustedFrames: frames }, events };
      }
    }
  }

  // Not trusted: lost, limited, or initializing again inside a loss.
  const cause = input.cause();
  if (s.phase === 'ok') {
    events.push({ type: 'tracking-loss', cause });
    return {
      state: { ...INITIAL_RECOVERY, phase: 'wobble', lossStartMs: nowMs, cause },
      events,
    };
  }
  const start = s.lossStartMs ?? nowMs;
  const lostMs = nowMs - start;
  let next: RecoveryState = {
    ...s,
    phase: s.phase === 'wobble' ? 'wobble' : 'lost',
    trustedFrames: 0,
  };
  if (next.phase === 'lost') {
    const { resumeStartMs: _, ...rest } = next;
    next = rest;
  }
  if (!next.strip && lostMs >= RECOVERY.stripAfterMs) {
    next = { ...next, phase: 'lost', strip: true, cause };
    events.push({ type: 'recovery-strip', cause, lostMs: Math.round(lostMs) });
  } else if (next.strip && cause !== next.cause) {
    next = { ...next, cause };
    events.push({ type: 'recovery-cause', cause });
  } else if (!next.strip && cause !== next.cause) {
    next = { ...next, cause };
  }
  if (!next.options && lostMs >= RECOVERY.optionsAfterMs) {
    next = { ...next, options: true };
    events.push({ type: 'recovery-options', lostMs: Math.round(lostMs) });
  }
  if (!next.stale && lostMs >= RECOVERY.staleAfterMs) {
    next = { ...next, stale: true };
    events.push({ type: 'recovery-stale', lostMs: Math.round(lostMs) });
  }
  return { state: next, events };
}
