/**
 * Session care: one step per frame over recovery, its cause, announced moves,
 * light and idle time. It owns no DOM and no platform object; it returns what
 * the app must do, so the whole flow can be tested with plain inputs.
 */
import type { Vec3 } from '../geometry.ts';
import {
  INITIAL_LIGHT,
  lightScale,
  stepLight,
  type LightSample,
  type LightState,
} from '../light/estimate.ts';
import type { Pose, TrackingState } from '../platform/adapter.ts';
import { IDLE, INITIAL_IDLE, shiftIdle, stepIdle, type IdleState } from '../session/idle.ts';
import { inferCause, motionSpeed, pushMotion, type MotionSample } from './cause.ts';
import { EMPTY_MOVES, watchFrom, watchMove, type MoveWatch } from './moves.ts';
import {
  contentTrusted,
  INITIAL_RECOVERY,
  isTrusted,
  stepRecovery,
  type RecoveryState,
} from './recovery.ts';

export interface CareFrame {
  nowMs: number;
  deltaMs: number;
  tracking: TrackingState;
  viewer?: Pose;
  /** The session and the page are visible. */
  visible: boolean;
  light?: LightSample;
  placed: boolean;
  /** Position of the placed content's anchor. */
  anchor?: Vec3;
  /** An AR session (idle ends it); false in the 3D view (idle releases the screen). */
  ar: boolean;
  /** A touch happened since the previous frame. */
  touched: boolean;
}

export interface LineText {
  key: string;
  params: Record<string, string | number>;
}

export interface CareOutput {
  /** Content may be drawn. */
  contentVisible: boolean;
  /** Tracking state for the bar: `lost` only while the strip shows. */
  uiTracking: TrackingState;
  /** Warning line (recovery strip or idle warning); undefined when none. */
  line?: LineText;
  notices: LineText[];
  /** Offer "Place again" in the root row. */
  offerReplace: boolean;
  /** Ask whether the content is where it was (after a long loss). */
  askStale?: { lostS: number };
  /** Hold the screen awake. */
  screen: boolean;
  end?: 'idle';
  light: { scale: number; tint: Vec3; direction?: Vec3; raw?: number };
  events: { type: string; data: Record<string, unknown> }[];
}

export interface CareSnapshot {
  phase: RecoveryState['phase'];
  cause: string | null;
  lightScale: number;
  lightRaw: number | null;
  idleS: number;
}

export interface Care {
  frame(f: CareFrame): CareOutput;
  /** Content was placed with its anchor here: watch moves from this point. */
  placedAt(anchor: Vec3): void;
  /** A new session or a reset placement. */
  reset(): void;
  snapshot(): CareSnapshot;
  /** Development helper: behave as if `ms` had already passed without use. */
  idleFor(ms: number): void;
}

const cm = (m: number): number => Math.round(m * 100);

export function createCare(): Care {
  let recovery: RecoveryState = INITIAL_RECOVERY;
  let moves: MoveWatch = EMPTY_MOVES;
  let light: LightState = INITIAL_LIGHT;
  let idle: IdleState = INITIAL_IDLE;
  let motion: MotionSample[] = [];
  let idleMs = 0;
  let warned = false;

  return {
    frame(f) {
      const events: CareOutput['events'] = [];
      const notices: LineText[] = [];
      const trusted = isTrusted(f.tracking);

      if (trusted && f.viewer) motion = pushMotion(motion, { tMs: f.nowMs, pose: f.viewer });
      light = stepLight(light, f.light, f.deltaMs, trusted);

      const step = stepRecovery(recovery, {
        nowMs: f.nowMs,
        tracking: f.tracking,
        cause: () =>
          inferCause({
            visible: f.visible,
            ...(light.raw !== undefined
              ? {
                  light: {
                    level: light.raw,
                    ...(light.reference !== undefined ? { reference: light.reference } : {}),
                  },
                }
              : {}),
            motion: motionSpeed(motion),
          }),
      });
      recovery = step.state;
      let askStale: CareOutput['askStale'];
      for (const e of step.events) {
        const { type, ...data } = e;
        events.push({ type, data });
        if (e.type !== 'recovered') continue;
        motion = [];
        if (!e.strip) continue;
        // A move during the loss is announced once, with the recovery message (3.2).
        const moved = f.placed && f.anchor ? watchMove(moves, f.anchor) : { state: moves };
        moves = moved.state;
        notices.push(
          moved.movedM !== undefined
            ? { key: 'viewer.recovery.moved.toast', params: { cm: cm(moved.movedM) } }
            : { key: 'viewer.recovery.back.toast', params: {} },
        );
        if (e.stale && f.placed) askStale = { lostS: Math.round(e.lostMs / 1000) };
      }

      const visible = contentTrusted(recovery);
      if (visible && f.placed && f.anchor && notices.length === 0) {
        const moved = watchMove(moves, f.anchor);
        moves = moved.state;
        if (moved.movedM !== undefined)
          notices.push({ key: 'viewer.content.moved.toast', params: { cm: cm(moved.movedM) } });
      }

      const idleStep = stepIdle(idle, {
        nowMs: f.nowMs,
        touched: f.touched,
        ...(f.viewer ? { viewer: f.viewer } : {}),
      });
      idle = idleStep.state;
      idleMs = idleStep.idleMs;
      if (idleStep.warn && !warned) {
        warned = true;
        events.push({ type: 'idle-warning', data: { idleMs: Math.round(idleMs) } });
      }
      if (!idleStep.warn) warned = false;
      const end = f.ar && idleStep.end ? ('idle' as const) : undefined;
      if (end) events.push({ type: 'idle-end', data: { idleMs: Math.round(idleMs) } });

      let line: LineText | undefined;
      if (recovery.strip)
        line = { key: `viewer.recovery.${recovery.cause ?? 'unknown'}.hint`, params: {} };
      else if (f.ar && idleStep.warn)
        line = {
          key: 'viewer.idle.warn.hint',
          params: { s: Math.max(0, Math.ceil((IDLE.endAfterMs - idleMs) / 1000)) },
        };

      return {
        contentVisible: visible,
        uiTracking: recovery.strip ? 'lost' : f.tracking === 'lost' ? 'limited' : f.tracking,
        ...(line ? { line } : {}),
        notices,
        offerReplace: recovery.strip && recovery.options && f.placed,
        ...(askStale ? { askStale } : {}),
        screen: f.ar || !idleStep.end,
        ...(end ? { end } : {}),
        light: {
          scale: lightScale(light),
          tint: light.tint,
          ...(light.direction ? { direction: light.direction } : {}),
          ...(light.raw !== undefined ? { raw: light.raw } : {}),
        },
        events,
      };
    },
    placedAt(anchor) {
      moves = watchFrom(anchor);
    },
    reset() {
      recovery = INITIAL_RECOVERY;
      moves = EMPTY_MOVES;
      light = INITIAL_LIGHT;
      idle = INITIAL_IDLE;
      motion = [];
      idleMs = 0;
      warned = false;
    },
    snapshot() {
      return {
        phase: recovery.phase,
        cause: recovery.cause ?? null,
        lightScale: Math.round(lightScale(light) * 100) / 100,
        lightRaw: light.raw === undefined ? null : Math.round(light.raw * 1000) / 1000,
        idleS: Math.round(idleMs / 1000),
      };
    },
    idleFor(ms) {
      idle = shiftIdle(idle, ms);
    },
  };
}
