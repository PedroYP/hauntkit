/**
 * One plane as the platform reports it in one frame, with the derived values
 * the surface rules need. Built by the adapters from WebXR `XRPlane`s or from
 * the preview's simulated planes.
 */
import { quatConjugate, rotate, type Quat, type Vec3 } from '../geometry.ts';
import type { Pose } from '../platform/adapter.ts';
import { bounds, polygonArea, polygonCentroid, type P2, type Polygon } from './polygon.ts';

export type PlaneOrientation = 'horizontal' | 'vertical';

export interface PlaneObservation {
  /** Platform id, stable while the platform keeps the same plane object. */
  readonly id: string;
  readonly orientation: PlaneOrientation;
  /** Plane space: local +Y is the normal, the polygon lies on local y = 0. */
  readonly pose: Pose;
  /** Polygon in plane space, as (x, z) pairs. */
  readonly polygon: Polygon;
  /** World position of the polygon's centroid. */
  readonly centre: Vec3;
  /** World unit normal. */
  readonly normal: Vec3;
  readonly areaM2: number;
  /** Size of the polygon's bounding box in plane space (x, z). */
  readonly extentM: readonly [number, number];
  /** World footprint as (x, z) pairs: meaningful for horizontal planes. */
  readonly outlineXZ: Polygon;
  /** The platform's semantic label ("floor", "table", "wall"…), when it gives one. */
  readonly label?: string;
}

export function toWorld(pose: Pose, local: Vec3): Vec3 {
  const r = rotate(pose.orientation as Quat, local);
  return [r[0] + pose.position[0], r[1] + pose.position[1], r[2] + pose.position[2]];
}

export function toLocal(pose: Pose, world: Vec3): Vec3 {
  const d: Vec3 = [
    world[0] - pose.position[0],
    world[1] - pose.position[1],
    world[2] - pose.position[2],
  ];
  return rotate(quatConjugate(pose.orientation as Quat), d);
}

export function observePlane(input: {
  id: string;
  orientation?: PlaneOrientation;
  pose: Pose;
  polygon: Polygon;
  label?: string;
}): PlaneObservation {
  const { pose, polygon } = input;
  const normal = rotate(pose.orientation as Quat, [0, 1, 0]);
  const c = polygonCentroid(polygon);
  const box = bounds(polygon);
  const orientation: PlaneOrientation =
    input.orientation ?? (Math.abs(normal[1]) >= 0.7 ? 'horizontal' : 'vertical');
  const outlineXZ: P2[] = polygon.map(([x, z]) => {
    const w = toWorld(pose, [x, 0, z]);
    return [w[0], w[2]];
  });
  return {
    id: input.id,
    orientation,
    pose,
    polygon,
    centre: toWorld(pose, [c[0], 0, c[1]]),
    normal,
    areaM2: polygonArea(polygon),
    extentM: polygon.length > 0 ? [box.maxX - box.minX, box.maxY - box.minY] : [0, 0],
    outlineXZ,
    ...(input.label ? { label: input.label } : {}),
  };
}

/** Angle between two unit normals, radians. */
export function normalAngle(a: Vec3, b: Vec3): number {
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return Math.acos(Math.max(-1, Math.min(1, dot)));
}
