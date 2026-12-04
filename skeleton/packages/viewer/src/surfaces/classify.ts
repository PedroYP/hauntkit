/**
 * Classification with doubt (requirements 2.1 to 2.8 and 8.1 to 8.4; property S5).
 * Phones give no labels, so the type comes from the platform's semantic label
 * when there is one, from geometry, from where the camera has been, from the
 * other surfaces, and from the person's corrections.
 */
import type { Vec3 } from '../geometry.ts';
import { toLocal, toWorld, type PlaneObservation } from './observation.ts';
import {
  coverage,
  distanceToPolygon,
  pointInPolygon,
  polygonCentroid,
  type P2,
} from './polygon.ts';
import type { FloorSource } from './floor.ts';
import type { Surface } from './tracker.ts';

/** `unknown`: horizontal, and the viewer cannot tell floor from table yet ("Floor or table?"). */
export type SurfaceKind = 'floor' | 'table' | 'unknown' | 'wall' | 'side' | 'ignored';
export type IgnoreReason =
  | 'reflection'
  | 'too-low'
  | 'below-floor'
  | 'ceiling'
  | 'user'
  /** The platform's semantic label decided (headsets with a room model). */
  | 'label';

export const FLOOR_RULES = {
  /**
   * A floor is at least this far below the highest camera point. Until T07 a surface
   * of 1.2 m² only 0.3 m below also counted; on the phone a large table seen from a
   * chair became the floor that way (FN-017), so area no longer makes a floor.
   */
  minDropM: 1.0,
  /** Without a floor, a surface this large and this far below is "Floor?" (shown only). */
  doubtAreaM2: 1.2,
  /**
   * Without a floor, a surface at least this far below the highest camera point may be
   * the floor seen by someone sitting, or a low table seen standing: "Floor or table?"
   * (FN-021, FN-022). Closer to the camera than this, it is "Table?".
   */
  doubtMinDropM: 0.6,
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
  /**
   * Two horizontal surfaces this far apart in height are on different levels: the
   * upper one cannot be the floor, the lower one may be (FN-022).
   */
  levelGapM: 0.3,
  /** Surfaces smaller than this are not used as evidence for another one's level. */
  levelMinAreaM2: 0.3,
} as const;

export const WALL_MIN_AREA_M2 = 0.3;
export const CHIP_MIN_AREA_M2 = 0.15;

export const REFLECTION = {
  /** Covered at least this much by large planes above it: a mirror image. */
  coverage: 0.6,
  minGapM: 0.12,
  coverMinAreaM2: 1.0,
  cellM: 0.05,
  /**
   * A horizontal surface first seen through a wall at least this large, and at least
   * `behindMinM` behind it, was seen in a mirror or a window: nobody sees through walls.
   * Since FN-022 the same holds for a surface seen through another horizontal surface
   * (a glossy floor shows the table's mirror image under the floor).
   */
  wallMinAreaM2: 0.3,
  behindMinM: 0.1,
  /** Share of a surface's sample points that must lie behind a surface (FN-022). */
  seenThroughShare: 0.75,
} as const;

/**
 * Semantic labels of the WebXR plane detection module that map to a kind
 * (https://immersive-web.github.io/plane-detection/, read 2026-12-03). Phones with
 * ARCore give none today; headsets with a room model do.
 */
export const SEMANTIC_KINDS: Readonly<
  Record<string, { kind: SurfaceKind; orientation: 'horizontal' | 'vertical' }>
> = {
  floor: { kind: 'floor', orientation: 'horizontal' },
  table: { kind: 'table', orientation: 'horizontal' },
  desk: { kind: 'table', orientation: 'horizontal' },
  ceiling: { kind: 'ignored', orientation: 'horizontal' },
  wall: { kind: 'wall', orientation: 'vertical' },
  door: { kind: 'wall', orientation: 'vertical' },
  window: { kind: 'wall', orientation: 'vertical' },
};

export interface FloorRef {
  readonly y: number;
  readonly source: FloorSource;
  /** Where depth measured the floor (world x, z), for a floor of source `depth`. */
  readonly at?: P2;
}

/**
 * Floors are local (FN-032). In a 30 m courtyard the platform reported the same flat
 * concrete from −1.0 to −1.6 m in one session, so one floor height for the whole space
 * turned floor patches into "tables" and a floor answer hid five floors as reflections.
 * Heights are measured from the floor near each surface; the values are ours.
 */
export const LOCAL_FLOOR = {
  /** A floor this close (horizontally) to a surface is the one its height counts from. */
  radiusM: 5,
  /** A horizontal surface this large is never a table: it is a floor or another level. */
  maxTableAreaM2: 4,
  /**
   * Below a floor the person marked, a surface is a mirror image only when the marked
   * floor covers at least this share of it: a reflection lies under the real surface.
   */
  mirrorCover: 0.5,
  /** Below a floor measured by depth, only surfaces this close to the measurement. */
  depthMirrorRadiusM: 2,
  /** A floor plane this close to a floor the person marked or depth measured is that floor. */
  sameFloorM: 0.12,
} as const;

/** Where the camera was when a surface became stable, and the surface as it was then. */
export interface SeenFrom {
  readonly eye: Vec3;
  readonly plane: PlaneObservation;
}

export interface ClassifyContext {
  /** Highest camera height seen in this session (world y). */
  readonly cameraMaxY: number | undefined;
  readonly floor: FloorRef | undefined;
  /** Where each surface was first seen from (world), by surface key. */
  readonly eyes?: ReadonlyMap<string, SeenFrom>;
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

/** Whether a horizontal surface at height `y` may be a floor (area no longer matters, FN-017). */
export function isFloorCandidate(
  y: number,
  _areaM2: number,
  cameraMaxY: number | undefined,
): boolean {
  if (cameraMaxY === undefined) return false;
  const drop = cameraMaxY - y;
  return drop >= FLOOR_RULES.minDropM && drop <= FLOOR_RULES.maxDropM;
}

/**
 * Whether the line from `eye` to `point` passes through the plane's polygon, with the
 * point at least `REFLECTION.behindMinM` behind the plane. Works for walls and for
 * horizontal surfaces alike (plane space: +Y is the normal).
 */
export function seenThroughWall(eye: Vec3, point: Vec3, wall: PlaneObservation): boolean {
  const e = toLocal(wall.pose, eye);
  const p = toLocal(wall.pose, point);
  if (e[1] * p[1] >= 0 || Math.abs(p[1]) < REFLECTION.behindMinM) return false;
  const t = e[1] / (e[1] - p[1]);
  const q: P2 = [e[0] + t * (p[0] - e[0]), e[2] + t * (p[2] - e[2])];
  return pointInPolygon(q, wall.polygon);
}

/** The centroid and up to 8 points between it and the vertices (world). */
export function samplePoints(plane: PlaneObservation): Vec3[] {
  const poly = plane.polygon;
  const [cx, cz] = polygonCentroid(poly);
  const points: Vec3[] = [toWorld(plane.pose, [cx, 0, cz])];
  const stride = Math.max(1, Math.ceil(poly.length / 8));
  for (let i = 0; i < poly.length; i += stride) {
    const p = poly[i];
    if (p) points.push(toWorld(plane.pose, [cx + 0.7 * (p[0] - cx), 0, cz + 0.7 * (p[1] - cz)]));
  }
  return points;
}

/** Share of `points` that, seen from `eye`, lie behind at least one of `occluders`. */
export function seenThroughShare(
  eye: Vec3,
  points: readonly Vec3[],
  occluders: readonly PlaneObservation[],
): number {
  if (points.length === 0 || occluders.length === 0) return 0;
  const hidden = points.filter((p) => occluders.some((o) => seenThroughWall(eye, p, o))).length;
  return hidden / points.length;
}

function withFloorHeight(
  base: Omit<ClassifiedSurface, 'heightAboveFloorM'>,
  floorY: number | undefined,
): ClassifiedSurface {
  if (base.kind !== 'table' || floorY === undefined) return base;
  return { ...base, heightAboveFloorM: base.heightM - floorY };
}

/** Horizontal distance between two footprints (0 when one holds the other's centroid). */
function footprintDistance(a: PlaneObservation, b: PlaneObservation): number {
  return Math.min(
    distanceToPolygon(polygonCentroid(a.outlineXZ), b.outlineXZ),
    distanceToPolygon(polygonCentroid(b.outlineXZ), a.outlineXZ),
  );
}

/** The semantic label's kind, when it is known and fits the surface's orientation. */
function labelKind(s: Surface): SurfaceKind | undefined {
  const label = s.published.label?.trim().toLowerCase();
  if (!label) return undefined;
  const m = SEMANTIC_KINDS[label];
  return m && m.orientation === s.published.orientation ? m.kind : undefined;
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
  // Surfaces that hide what lies behind them: walls, and horizontal surfaces (FN-022).
  const opaque = stable.filter(
    (s) => s.published.areaM2 >= REFLECTION.wallMinAreaM2 && s.correction !== 'ignored',
  );

  // The floors the person marked: a mirror image lies under one of them (FN-032).
  const marked = horizontals
    .filter((s) => s.correction === 'floor')
    .map((s) => s.published.outlineXZ);
  const underMarkedFloor = (p: PlaneObservation): boolean => {
    const f = ctx.floor;
    if (!f || f.source === 'detected') return false;
    if (f.source === 'depth')
      return (
        f.at === undefined || distanceToPolygon(f.at, p.outlineXZ) <= LOCAL_FLOOR.depthMirrorRadiusM
      );
    return (
      marked.length === 0 ||
      coverage(p.outlineXZ, marked, REFLECTION.cellM) >= LOCAL_FLOOR.mirrorCover
    );
  };

  // Pass 1: why a horizontal surface is not real (reflections and impossible heights).
  const ignoredWhy = new Map<string, IgnoreReason>();
  for (const s of horizontals) {
    if (s.correction) continue;
    const lk = labelKind(s);
    if (lk) continue;
    const p = s.published;
    const heightM = p.centre[1];
    let why: IgnoreReason | undefined;
    // Under a floor the person marked, or near where depth measured it, and below it:
    // a mirror image (FN-024). Only there: elsewhere in a large space a lower plane is
    // the same floor measured with drift (FN-032).
    if (
      ctx.floor !== undefined &&
      ctx.floor.source !== 'detected' &&
      heightM < ctx.floor.y - FLOOR_RULES.sameLevelM &&
      underMarkedFloor(p)
    )
      why = 'reflection';
    else if (ctx.cameraMaxY !== undefined && ctx.cameraMaxY - heightM > FLOOR_RULES.maxDropM)
      why = 'too-low';
    else {
      const above = coverers
        .filter((c) => c.key !== s.key && c.published.centre[1] >= heightM + REFLECTION.minGapM)
        .map((c) => c.published.outlineXZ);
      if (above.length > 0 && coverage(p.outlineXZ, above, REFLECTION.cellM) >= REFLECTION.coverage)
        why = 'reflection';
    }
    // Judged from where the camera was when the surface appeared, at the points it had
    // then: a mirror image is seen through the mirror, the wall behind it, or the glossy
    // floor it lies under; a real surface is seen directly.
    const seen = ctx.eyes?.get(s.key);
    if (!why && seen) {
      const others = opaque.filter((o) => o.key !== s.key).map((o) => o.published);
      if (
        seenThroughShare(seen.eye, samplePoints(seen.plane), others) >= REFLECTION.seenThroughShare
      )
        why = 'reflection';
    }
    if (why) ignoredWhy.set(s.key, why);
  }

  // Real horizontal levels, as evidence for each other's type (FN-022).
  const levels = horizontals
    .filter(
      (s) =>
        !ignoredWhy.has(s.key) &&
        s.correction !== 'ignored' &&
        labelKind(s) !== 'ignored' &&
        s.published.areaM2 >= FLOOR_RULES.levelMinAreaM2,
    )
    .map((s) => ({ key: s.key, y: s.published.centre[1] }));

  // Floors that stand on their own (FN-032): the person's or the platform's floor, a
  // surface well below the camera, or a large one below it. A candidate with a real
  // level well below it nearby is furniture (a low table), not a floor.
  const dropOf = (y: number): number | undefined =>
    ctx.cameraMaxY === undefined ? undefined : ctx.cameraMaxY - y;
  const fixedFloor = (s: Surface): boolean => s.correction === 'floor' || labelKind(s) === 'floor';
  const anchorCandidates = horizontals.filter((s) => {
    if (fixedFloor(s)) return true;
    if (s.correction || labelKind(s) || ignoredWhy.has(s.key)) return false;
    const y = s.published.centre[1];
    const drop = dropOf(y);
    return (
      isFloorCandidate(y, s.published.areaM2, ctx.cameraMaxY) ||
      (s.published.areaM2 >= LOCAL_FLOOR.maxTableAreaM2 &&
        drop !== undefined &&
        drop >= FLOOR_RULES.doubtMinDropM)
    );
  });
  const anchors = anchorCandidates.filter(
    (s) =>
      fixedFloor(s) ||
      !anchorCandidates.some(
        (o) =>
          o !== s &&
          o.published.areaM2 >= FLOOR_RULES.levelMinAreaM2 &&
          o.published.centre[1] <= s.published.centre[1] - FLOOR_RULES.levelGapM &&
          footprintDistance(o.published, s.published) <= LOCAL_FLOOR.radiusM,
      ),
  );
  const anchorKeys = new Set(anchors.map((a) => a.key));
  /** A floor plane at a floor the person marked or depth measured counts at that height. */
  const anchorY = (a: Surface): number => {
    const y = a.published.centre[1];
    const f = ctx.floor;
    return f && f.source !== 'detected' && Math.abs(y - f.y) <= LOCAL_FLOOR.sameFloorM ? f.y : y;
  };
  /** The floor a surface's height counts from: the nearest floor within reach, else the memory. */
  const localFloorY = (s: Surface): number | undefined => {
    let best: { d: number; y: number } | undefined;
    for (const a of anchors) {
      if (a.key === s.key) continue;
      const d = footprintDistance(a.published, s.published);
      if (d <= LOCAL_FLOOR.radiusM && (!best || d < best.d)) best = { d, y: anchorY(a) };
    }
    return best?.y ?? ctx.floor?.y;
  };

  return stable.map((s): ClassifiedSurface => {
    const p = s.published;
    const heightM = p.centre[1];
    const base = { key: s.key, orientation: p.orientation, heightM, areaM2: p.areaM2 };

    // The person's answer comes first (2.7), then the platform's label (8.4).
    if (s.correction) {
      const kind: SurfaceKind = s.correction;
      return withFloorHeight(
        { ...base, kind, doubt: false, chip: kind !== 'ignored', reason: 'user' },
        localFloorY(s),
      );
    }
    const lk = labelKind(s);
    if (lk) {
      return withFloorHeight(
        { ...base, kind: lk, doubt: false, chip: lk !== 'ignored', reason: 'label' },
        localFloorY(s),
      );
    }

    if (p.orientation === 'vertical') {
      const kind: SurfaceKind = p.areaM2 >= WALL_MIN_AREA_M2 ? 'wall' : 'side';
      return { ...base, kind, doubt: false, chip: p.areaM2 >= CHIP_MIN_AREA_M2 };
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
    const why = ignoredWhy.get(s.key);
    if (why) return ignored(why);

    // A floor on its own: sure when well below the camera, "Floor?" when only large.
    if (anchorKeys.has(s.key))
      return {
        ...base,
        kind: 'floor',
        doubt: !isFloorCandidate(heightM, p.areaM2, ctx.cameraMaxY),
        chip: true,
      };
    // Large surfaces are floors or other levels, never tables (FN-032: an 18 m² "table").
    const tableOrLevel = (doubt: boolean): ClassifiedSurface =>
      p.areaM2 >= LOCAL_FLOOR.maxTableAreaM2
        ? { ...base, kind: 'floor', doubt: true, chip: true }
        : { ...base, kind: 'table', doubt, chip: true };

    const floorY = localFloorY(s);
    if (floorY !== undefined) {
      if (Math.abs(heightM - floorY) <= FLOOR_RULES.sameLevelM)
        return { ...base, kind: 'floor', doubt: false, chip: true };
      if (heightM > floorY + FLOOR_RULES.lowSurfaceMaxM)
        return withFloorHeight(tableOrLevel(false), floorY);
      if (heightM > floorY + FLOOR_RULES.sameLevelM)
        return { ...base, kind: 'floor', doubt: true, chip: true };
      // Below the floor near it: a lower floor (the memory may follow) or noise.
      if (isFloorCandidate(heightM, p.areaM2, ctx.cameraMaxY))
        return { ...base, kind: 'floor', doubt: true, chip: true };
      return ignored('below-floor');
    }
    if (isFloorCandidate(heightM, p.areaM2, ctx.cameraMaxY))
      return { ...base, kind: 'floor', doubt: false, chip: true };
    // No floor yet. Another real level tells which one is higher: something lies well
    // below this surface, so it is not the floor; or something lies well above it, so
    // it is the lower one, probably the floor (FN-022).
    const others = levels.filter((l) => l.key !== s.key);
    if (others.some((l) => l.y <= heightM - FLOOR_RULES.levelGapM)) return tableOrLevel(true);
    if (others.some((l) => l.y >= heightM + FLOOR_RULES.levelGapM))
      return { ...base, kind: 'floor', doubt: true, chip: true };
    const drop = ctx.cameraMaxY === undefined ? undefined : ctx.cameraMaxY - heightM;
    if (drop !== undefined && drop >= FLOOR_RULES.doubtMinDropM) {
      // A large surface well below the camera is probably the floor seen by someone
      // sitting (FN-021). Shown as "Floor?", never floor evidence (only the 1.0 m rule
      // is), so a large low table or its reflection never becomes the floor (FN-017).
      if (p.areaM2 >= FLOOR_RULES.doubtAreaM2)
        return { ...base, kind: 'floor', doubt: true, chip: true };
      // The floor from a chair, or a low table from standing: the viewer cannot tell,
      // and says so instead of guessing "Table?" on the floor (FN-022).
      return { ...base, kind: 'unknown', doubt: true, chip: true };
    }
    // Close under the camera: a table, with doubt (2.3); never one this large.
    if (p.areaM2 >= LOCAL_FLOOR.maxTableAreaM2)
      return { ...base, kind: 'unknown', doubt: true, chip: true };
    return { ...base, kind: 'table', doubt: true, chip: true };
  });
}
