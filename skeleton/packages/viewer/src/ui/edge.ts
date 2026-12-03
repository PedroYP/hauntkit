/**
 * Edge indicators: where to draw an arrow for a target that is off screen.
 * Pure geometry in CSS pixels, so it is property-tested.
 */

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface EdgeInput {
  /** Normalised device coordinates of the projected target (x right, y up). */
  ndcX: number;
  ndcY: number;
  /** The target is behind the viewer (its projection is mirrored). */
  behind: boolean;
  width: number;
  height: number;
  /** Space kept free at each edge (safe area, the bar). */
  insets: Insets;
}

export type EdgePlacement =
  | { visible: false }
  | {
      visible: true;
      /** Arrow position in CSS px from the top-left corner. */
      x: number;
      y: number;
      /** Direction to the target in radians (0 = right, π/2 = down). */
      angle: number;
    };

/** The point is on screen and in front: no indicator. */
export function isOnScreen(ndcX: number, ndcY: number, behind: boolean): boolean {
  return !behind && Math.abs(ndcX) <= 1 && Math.abs(ndcY) <= 1;
}

export function edgePlacement(input: EdgeInput): EdgePlacement {
  const { ndcX, ndcY, behind, width, height, insets } = input;
  if (isOnScreen(ndcX, ndcY, behind)) return { visible: false };

  const cx = width / 2;
  const cy = height / 2;
  // Direction in screen pixels (y grows downwards). Behind the viewer the projection is mirrored.
  let dx = ndcX * (width / 2);
  let dy = -ndcY * (height / 2);
  if (behind) {
    dx = -dx;
    dy = -dy;
  }
  if (Math.hypot(dx, dy) < 1e-6) {
    // Straight behind: point down, the usual cue to turn around.
    dx = 0;
    dy = 1;
  }

  const left = insets.left;
  const right = width - insets.right;
  const top = insets.top;
  const bottom = height - insets.bottom;
  // The screen centre may be outside a very uneven inner rectangle: clamp it in.
  const ox = Math.min(Math.max(cx, left), right);
  const oy = Math.min(Math.max(cy, top), bottom);

  const tx = dx > 0 ? (right - ox) / dx : dx < 0 ? (left - ox) / dx : Number.POSITIVE_INFINITY;
  const ty = dy > 0 ? (bottom - oy) / dy : dy < 0 ? (top - oy) / dy : Number.POSITIVE_INFINITY;
  const t = Math.max(0, Math.min(tx, ty));
  return { visible: true, x: ox + dx * t, y: oy + dy * t, angle: Math.atan2(dy, dx) };
}
