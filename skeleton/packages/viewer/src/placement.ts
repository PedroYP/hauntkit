/**
 * Stage and placement rules as a pure reducer. The app feeds it inputs and
 * performs the effects it returns, so "one touch, one owner" and the stage
 * logic are testable without WebXR.
 */
import type { Platform } from './capabilities.ts';

export type Stage = 'intro' | 'scanning' | 'experience';

/** A touch on a viewer control also arrives as a WebXR select; ignore selects for this long. */
export const CONTROL_GUARD_MS = 700;

export interface PlacementState {
  readonly stage: Stage;
  readonly placed: boolean;
  /** Placement was requested and the adapter has not answered yet. */
  readonly pending: boolean;
  readonly candidate: boolean;
  /** UI modes that currently own touches. */
  readonly captures: readonly string[];
  readonly guardUntilMs: number;
}

export type PlacementInput =
  | { type: 'start'; platform: Platform }
  | { type: 'candidate'; present: boolean }
  | { type: 'select'; nowMs: number }
  | { type: 'controlTouch'; nowMs: number }
  | { type: 'capture'; owner: string; active: boolean }
  | { type: 'placed' }
  | { type: 'placeFailed' }
  | { type: 'reset' }
  | { type: 'exit' };

export type PlacementEffect = 'requestPlacement' | 'clearPlacement';

export interface PlacementResult {
  state: PlacementState;
  effects: PlacementEffect[];
}

export const INITIAL_PLACEMENT: PlacementState = {
  stage: 'intro',
  placed: false,
  pending: false,
  candidate: false,
  captures: [],
  guardUntilMs: 0,
};

export function canPlace(s: PlacementState, nowMs: number): boolean {
  return (
    s.stage === 'scanning' &&
    !s.placed &&
    !s.pending &&
    s.candidate &&
    s.captures.length === 0 &&
    nowMs >= s.guardUntilMs
  );
}

function stageFor(placed: boolean, inSession: boolean): Stage {
  if (!inSession) return 'intro';
  return placed ? 'experience' : 'scanning';
}

export function reducePlacement(s: PlacementState, input: PlacementInput): PlacementResult {
  const none = (state: PlacementState): PlacementResult => ({ state, effects: [] });
  switch (input.type) {
    case 'start':
      // The preview places by itself on a simulated table, so it asks right away.
      if (input.platform === 'preview') {
        return {
          state: { ...INITIAL_PLACEMENT, stage: 'scanning', pending: true },
          effects: ['requestPlacement'],
        };
      }
      return none({ ...INITIAL_PLACEMENT, stage: 'scanning' });
    case 'candidate':
      return none({ ...s, candidate: input.present });
    case 'select':
      if (!canPlace(s, input.nowMs)) return none(s);
      return { state: { ...s, pending: true }, effects: ['requestPlacement'] };
    case 'controlTouch':
      return none({ ...s, guardUntilMs: Math.max(s.guardUntilMs, input.nowMs + CONTROL_GUARD_MS) });
    case 'capture': {
      const others = s.captures.filter((c) => c !== input.owner);
      return none({ ...s, captures: input.active ? [...others, input.owner] : others });
    }
    case 'placed':
      if (s.stage === 'intro') return none(s);
      return none({ ...s, placed: true, pending: false, stage: stageFor(true, true) });
    case 'placeFailed':
      return none({ ...s, pending: false });
    case 'reset':
      if (s.stage === 'intro') return none(s);
      return {
        state: { ...s, placed: false, pending: false, stage: stageFor(false, true) },
        effects: ['clearPlacement'],
      };
    case 'exit':
      return none({ ...INITIAL_PLACEMENT });
  }
}
