/**
 * What the scanning line says (requirement 6.1): the one thing that is missing.
 */
import type { TrackingState } from '../platform/adapter.ts';
import type { ClassifiedSurface } from './classify.ts';

export type ScanHint = 'starting' | 'lost' | 'tap' | 'move' | 'needVertical' | 'aim';

export const SCAN_HINT_KEYS: Readonly<Record<ScanHint, string>> = {
  starting: 'viewer.scan.starting.hint',
  lost: 'viewer.tracking.lost.hint',
  tap: 'viewer.scan.tap.hint',
  move: 'viewer.scan.move.hint',
  needVertical: 'viewer.scan.needVertical.hint',
  aim: 'viewer.scan.aim.hint',
};

export function scanHint(input: {
  tracking: TrackingState;
  candidate: boolean;
  need: 'horizontal' | 'vertical' | 'any';
  surfaces: readonly ClassifiedSurface[];
}): ScanHint {
  if (input.tracking === 'initializing') return 'starting';
  if (input.tracking === 'lost') return 'lost';
  if (input.candidate) return 'tap';
  const usable = input.surfaces.filter((s) => s.kind !== 'ignored');
  if (input.need === 'vertical')
    return usable.some((s) => s.orientation === 'vertical') ? 'aim' : 'needVertical';
  const found =
    input.need === 'any' ? usable.length > 0 : usable.some((s) => s.orientation === 'horizontal');
  return found ? 'aim' : 'move';
}
