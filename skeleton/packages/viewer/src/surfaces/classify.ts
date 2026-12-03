/**
 * Classification with doubt (requirements 2.1 to 2.7; property S5).
 * WebXR on phones gives no labels, so the type comes from geometry, from the
 * highest point the camera has been at, and from the person's corrections.
 */
import type { Surface } from './tracker.ts';
import { coverage } from './polygon.ts';

export type SurfaceKind = 'floor' | 'table' | 'wall' | 'side' | 'ignored';
export type IgnoreReason = 'reflection' | 'too-low' | 'below-floor' | 'ceiling' | 'user';

export const FLOOR_RULES = {
  /** A floor is at least this far below the highest camera point… */
  minDropM: 1.0,
  /** …or this large and at least `largeMinDropM` below it. */
  largeAreaM2: 1.2,
  largeMinDropM: 0.3,
  /** Deeper than this below the highest camera point: not a real floor. */
  maxDropM: 2.2,
  /** Within this of the floor, a horizontal surface is floor; above it, a table. */
  sameLevelM: 0.08,
  /**
   * Up to this height above the floor, a surface is shown as "Floor?" rather than
   * as a table: on the phone, a 1.87 m² plane 12 cm above the floor was most likely
   * floor reported at the wrong height (FN-014), and tables are rarely this low.
   */
  lowSurfaceMaxM: 0.25,
} as const;

export const WALL_MIN_AREA_M2 = 0.3;
export const CHIP_MIN_AREA_M2 = 0.15;

export const REFLECTION = {
  /** Covered at least this much by large planes above it: a mirror image. */
  coverage: 0.6,
  minGapM: 0.12,
  coverMinAreaM2: 1.0,
  cellM: 0.05,
} as const;

export interface FloorRef {
  readonly y: number;
  readonly source: 'user' | 'detected';
}

export interface ClassifyContext {
  /** Highest camera height seen in this session (world y). */
  readonly cameraMaxY: number | undefined;
  readonly floor: FloorRef | undefined;
}

export interface ClassifiedSurface {
  readonly key: string;
  readonly orientation: 'horizontal' | 'vertical';
  readonly kind: SurfaceKind;
  /** Shown with a question mark: the viewer is guessing. */
  readonly doubt: boolean;
  readonly chip: boolean;
  /** World height of the surface (centre). */
  readonly heightM: number;
  readonly heightAboveFloorM?: number;
  readonly areaM2: number;
  readonly reason?: IgnoreReason;
}

export function isFloorCandidate(
  y: number,
  areaM2: number,
  cameraMaxY: number | undefined,
): boolean {
  if (cameraMaxY === undefined) return false;
  const drop = cameraMaxY - y;
  if (drop > FLOOR_RULES.maxDropM) return false;
  return (
    drop >= FLOOR_RULES.minDropM ||
    (areaM2 >= FLOOR_RULES.largeAreaM2 && drop >= FLOOR_RULES.largeMinDropM)
  );
}

function withFloorHeight(
  base: Omit<ClassifiedSurface, 'heightAboveFloorM'>,
  floor: FloorRef | undefined,
): ClassifiedSurface {
  if (base.kind !== 'table' || !floor) return base;
  return { ...base, heightAboveFloorM: base.heightM - floor.y };
}

/** Classifies stable surfaces only; candidates are not shown or used. */
export function classifySurfaces(
  surfaces: readonly Surface[],
  ctx: ClassifyContext,
): ClassifiedSurface[] {
  const stable = surfaces.filter((s) => s.stable);
  const horizontals = stable.filter(
    (s) => s.published.orientation === 'horizontal' && s.published.normal[1] > 0,
  );
  const coverers = horizontals.filter(
    (s) => s.published.areaM2 >= REFLECTION.coverMinAreaM2 && s.correction !== 'ignored',
  );

  return stable.map((s): ClassifiedSurface => {
    const p = s.published;
    const heightM = p.centre[1];
    const base = { key: s.key, orientation: p.orientation, heightM, areaM2: p.areaM2 };

    if (p.orientation === 'vertical') {
      if (s.correction) {
        const kind: SurfaceKind = s.correction;
        return withFloorHeight(
          { ...base, kind, doubt: false, chip: kind !== 'ignored', reason: 'user' },
          ctx.floor,
        );
      }
      const kind: SurfaceKind = p.areaM2 >= WALL_MIN_AREA_M2 ? 'wall' : 'side';
      return { ...base, kind, doubt: false, chip: p.areaM2 >= CHIP_MIN_AREA_M2 };
    }

    // Horizontal. The person's answer comes first (2.7).
    if (s.correction) {
      const kind: SurfaceKind = s.correction;
      return withFloorHeight(
        { ...base, kind, doubt: false, chip: kind !== 'ignored', reason: 'user' },
        ctx.floor,
      );
    }
    const ignored = (reason: IgnoreReason): ClassifiedSurface => ({
      ...base,
      kind: 'ignored',
      doubt: false,
      chip: false,
      reason,
    });
    // Downward-facing horizontal planes are ceilings or undersides.
    if (p.normal[1] <= 0) return ignored('ceiling');
    if (ctx.floor?.source === 'user' && heightM < ctx.floor.y - FLOOR_RULES.sameLevelM)
      return ignored('reflection');
    if (ctx.cameraMaxY !== undefined && ctx.cameraMaxY - heightM > FLOOR_RULES.maxDropM)
      return ignored('too-low');
    const above = coverers
      .filter((c) => c.key !== s.key && c.published.centre[1] >= heightM + REFLECTION.minGapM)
      .map((c) => c.published.outlineXZ);
    if (above.length > 0 && coverage(p.outlineXZ, above, REFLECTION.cellM) >= REFLECTION.coverage)
      return ignored('reflection');

    const floor = ctx.floor;
    if (floor) {
      if (Math.abs(heightM - floor.y) <= FLOOR_RULES.sameLevelM)
        return { ...base, kind: 'floor', doubt: false, chip: true };
      if (heightM > floor.y + FLOOR_RULES.lowSurfaceMaxM)
        return withFloorHeight({ ...base, kind: 'table', doubt: false, chip: true }, floor);
      if (heightM > floor.y + FLOOR_RULES.sameLevelM)
        return { ...base, kind: 'floor', doubt: true, chip: true };
      // Below a detected floor: a lower floor (the memory may follow) or noise.
      if (isFloorCandidate(heightM, p.areaM2, ctx.cameraMaxY))
        return { ...base, kind: 'floor', doubt: true, chip: true };
      return ignored('below-floor');
    }
    if (isFloorCandidate(heightM, p.areaM2, ctx.cameraMaxY)) {
      const sure = ctx.cameraMaxY !== undefined && ctx.cameraMaxY - heightM >= FLOOR_RULES.minDropM;
      return { ...base, kind: 'floor', doubt: !sure, chip: true };
    }
    // No floor known yet: any other horizontal surface is a table, with doubt (2.3).
    return { ...base, kind: 'table', doubt: true, chip: true };
  });
}
