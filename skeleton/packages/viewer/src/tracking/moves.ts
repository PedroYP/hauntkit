/**
 * Nothing moves in silence (requirement 3.2): the placed content's anchor is
 * compared with where the person last saw it, and a move above 5 cm is
 * announced with its size. Slow drift is announced too, once it adds up. Pure.
 */
import { distance, type Vec3 } from '../geometry.ts';

export const MOVE_ANNOUNCE_M = 0.05;

export interface MoveWatch {
  /** Where the content was when the person last saw it (or was told it moved). */
  readonly ref?: Vec3;
}

export const EMPTY_MOVES: MoveWatch = {};

/** Starts watching from a placement. */
export function watchFrom(position: Vec3): MoveWatch {
  return { ref: position };
}

/**
 * Compares the anchor with the reference. Returns the move to announce, in
 * metres, and moves the reference there; otherwise keeps the reference.
 */
export function watchMove(
  s: MoveWatch,
  position: Vec3,
  thresholdM: number = MOVE_ANNOUNCE_M,
): { state: MoveWatch; movedM?: number } {
  if (!s.ref) return { state: { ref: position } };
  const d = distance(s.ref, position);
  if (d > thresholdM) return { state: { ref: position }, movedM: d };
  return { state: s };
}
