/**
 * Whether a correction contradicts what was measured (requirement 8.3; property S11).
 * The person's answer still wins (TR-04), but a floor with a real surface well
 * below it, or a table at the floor's level, is most likely a mis-tap or a
 * misunderstanding, so the viewer asks once before applying it (FN-022).
 */
import { FLOOR_RULES } from './classify.ts';
import type { SurfaceSystem } from './system.ts';
import type { Correction } from './tracker.ts';

export type CorrectionDoubt =
  /** Floor: a real horizontal surface lies `cm` lower. */
  | { reason: 'surfaceBelow'; cm: number }
  /** Floor: the floor already known lies `cm` lower. */
  | { reason: 'aboveFloor'; cm: number }
  /** Table: it is within `cm` of the floor's level. */
  | { reason: 'atFloor'; cm: number };

/** Which corrections make sense for a surface's orientation. */
export function correctionsFor(orientation: 'horizontal' | 'vertical'): Correction[] {
  return orientation === 'horizontal' ? ['floor', 'table', 'ignored'] : ['wall', 'ignored'];
}

export function correctionDoubt(
  state: SurfaceSystem,
  key: string,
  correction: Correction,
): CorrectionDoubt | undefined {
  const target = state.tracker.surfaces.find((s) => s.key === key);
  if (!target || target.published.orientation !== 'horizontal') return undefined;
  const y = target.published.centre[1];
  if (correction === 'floor') {
    const below = state.classified
      .filter(
        (c) =>
          c.key !== key &&
          c.orientation === 'horizontal' &&
          c.kind !== 'ignored' &&
          c.areaM2 >= FLOOR_RULES.levelMinAreaM2 &&
          c.heightM <= y - FLOOR_RULES.levelGapM,
      )
      .sort((a, b) => a.heightM - b.heightM)[0];
    if (below) return { reason: 'surfaceBelow', cm: Math.round((y - below.heightM) * 100) };
    const floor = state.floor.y;
    if (floor !== undefined && state.userFloorKey !== key && y - floor >= FLOOR_RULES.levelGapM)
      return { reason: 'aboveFloor', cm: Math.round((y - floor) * 100) };
    return undefined;
  }
  if (correction === 'table') {
    const floor = state.floor.y;
    if (
      floor !== undefined &&
      state.userFloorKey !== key &&
      Math.abs(y - floor) <= FLOOR_RULES.sameLevelM
    )
      return { reason: 'atFloor', cm: Math.round(Math.abs(y - floor) * 100) };
  }
  return undefined;
}
