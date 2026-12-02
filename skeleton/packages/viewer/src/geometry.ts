/**
 * Small pure geometry helpers on plain arrays, so placement rules can be
 * property-tested without three.js.
 */

export type Vec3 = readonly [number, number, number];
export type Quat = readonly [number, number, number, number];

/**
 * Yaw (rotation about +Y, radians) that turns the content's +Z axis towards
 * the viewer, using only the horizontal direction.
 * Rotating +Z by yaw gives (sin yaw, 0, cos yaw).
 */
export function faceUserYaw(target: Vec3, viewer: Vec3): number {
  const dx = viewer[0] - target[0];
  const dz = viewer[2] - target[2];
  if (Math.abs(dx) < 1e-9 && Math.abs(dz) < 1e-9) return 0;
  return Math.atan2(dx, dz);
}

export function yawQuat(yaw: number): Quat {
  return [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
}

export function quatMultiply(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

export function quatConjugate(q: Quat): Quat {
  return [-q[0], -q[1], -q[2], q[3]];
}

/** Rotates a vector by a unit quaternion. */
export function rotate(q: Quat, v: Vec3): Vec3 {
  const p: Quat = [v[0], v[1], v[2], 0];
  const r = quatMultiply(quatMultiply(q, p), quatConjugate(q));
  return [r[0], r[1], r[2]];
}

export type SurfaceOrientation = 'horizontal' | 'vertical' | 'other';

export const HORIZONTAL_MIN_NY = 0.7;
export const VERTICAL_MAX_ABS_NY = 0.35;

/** Y component of the pose's local +Y axis (the surface normal of a hit pose). */
export function normalY(q: Quat): number {
  return 1 - 2 * (q[0] * q[0] + q[2] * q[2]);
}

export function surfaceOrientation(q: Quat): SurfaceOrientation {
  const ny = normalY(q);
  if (ny >= HORIZONTAL_MIN_NY) return 'horizontal';
  if (Math.abs(ny) <= VERTICAL_MAX_ABS_NY) return 'vertical';
  return 'other';
}

export function acceptsSurface(
  wanted: 'horizontal' | 'vertical' | 'any',
  found: SurfaceOrientation,
): boolean {
  if (found === 'other') return false;
  return wanted === 'any' || wanted === found;
}

export function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
