/**
 * Which root bar buttons are visible. The scanning stage belongs to the
 * viewer, so app buttons appear only once content is placed; without
 * tracking only the always-available controls remain (exit).
 */
import type { TrackingState } from '../platform/adapter.ts';
import type { Stage } from '../placement.ts';

export type Phase = 'experience' | 'scanning' | 'always';

export function isPhaseVisible(phase: Phase, stage: Stage, tracking: TrackingState): boolean {
  if (stage === 'intro') return false;
  if (phase === 'always') return true;
  if (tracking === 'lost') return false;
  return phase === stage;
}
