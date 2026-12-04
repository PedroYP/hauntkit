/**
 * Levels of detail by screen share (requirements 3.2 and 3.3; property AS2; ADR-024).
 * A level shows from the share of the view's height the object fills, as engines do
 * (Unity's "% screen size"), so the same asset switches at the same apparent size on
 * every phone. three.js's LOD switches by distance: these functions convert. Pure.
 */

export const LOD_RULES = {
  /** Fraction of the switching distance the camera must pass before switching back. */
  hysteresis: 0.15,
  /** Assumed vertical field of view until the camera's own is known (degrees). */
  defaultFovDeg: 60,
  /** A change of field of view smaller than this keeps the distances (degrees). */
  refitDeg: 1,
} as const;

const rad = (deg: number): number => (deg * Math.PI) / 180;

/** Share of the view's height an object `heightM` tall fills at `distanceM`. */
export function screenShare(heightM: number, distanceM: number, fovYDeg: number): number {
  if (!(distanceM > 0)) return Infinity;
  return heightM / (2 * distanceM * Math.tan(rad(fovYDeg) / 2));
}

/**
 * The distance from which each level shows, most detailed first. Level i shows while the
 * object fills at least `screens[i]` of the view's height, so level i + 1 starts where
 * the share falls below `screens[i]`: d = h / (2 · tan(fov / 2) · s). Level 0 starts at 0.
 */
export function levelDistances(
  heightM: number,
  fovYDeg: number,
  screens: readonly number[],
): number[] {
  const k = 2 * Math.tan(rad(fovYDeg) / 2);
  return screens.map((_, i) => {
    if (i === 0) return 0;
    const prev = screens[i - 1] ?? 0;
    return prev > 0 ? heightM / (k * prev) : Infinity;
  });
}

/** Vertical field of view of a projection matrix (column-major, three.js `elements`), degrees. */
export function fovFromProjection(elements: ArrayLike<number>): number | undefined {
  const m5 = elements[5];
  if (m5 === undefined || !(m5 > 0)) return undefined;
  return (2 * Math.atan(1 / m5) * 180) / Math.PI;
}
