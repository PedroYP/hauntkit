/**
 * Floor memory (requirements 3.1 to 3.3; property S7). The floor is what
 * heights are measured from, so it changes slowly: down only with a large
 * enough surface; up only when nothing holds the current floor any more and a
 * large surface has stayed above it for 10 s; and never against the person's answer.
 */

/*
 * Since FN-022, a floor held by a surface that turned out to be a reflection is
 * dropped at once and chosen again from the remaining evidence: on a glossy floor
 * the mirror image of the room can be found first, and the real floor then read
 * as "Table · 80 cm" until the 10 s rise.
 */

export const FLOOR_MEMORY = {
  /** The first floor needs at least this much area. */
  initialMinAreaM2: 0.25,
  lowerMinAreaM2: 0.5,
  raiseMinAreaM2: 1.0,
  raiseAfterMs: 10_000,
  /** Differences smaller than this are the same floor. */
  toleranceM: 0.02,
  /** A candidate this close to the current floor still supports it: no raising. */
  supportM: 0.08,
} as const;

export interface FloorMemory {
  readonly y?: number;
  readonly source?: 'user' | 'detected';
  /** A higher floor waiting for its 10 s of evidence. */
  readonly risingY?: number;
  readonly risingSinceMs?: number;
}

export const EMPTY_FLOOR: FloorMemory = {};

export interface FloorEvidence {
  readonly y: number;
  readonly areaM2: number;
}

function settled(y: number, source: 'user' | 'detected'): FloorMemory {
  return { y, source };
}

/**
 * One frame. `candidates` are stable horizontal surfaces that pass the floor
 * geometry rules (`isFloorCandidate`) and are not ignored.
 */
export function updateFloor(
  memory: FloorMemory,
  candidates: readonly FloorEvidence[],
  nowMs: number,
  /** Heights of surfaces ignored as reflections or impossible floors this frame. */
  rejectedY: readonly number[] = [],
): FloorMemory {
  if (memory.source === 'user') return memory;
  const t = FLOOR_MEMORY.toleranceM;
  let mem = memory;
  if (mem.y !== undefined) {
    const current = mem.y;
    const near = (y: number): boolean => Math.abs(y - current) <= FLOOR_MEMORY.supportM;
    // The floor stood on a surface that is now known to be a reflection: choose again.
    if (!candidates.some((c) => near(c.y)) && rejectedY.some(near)) mem = EMPTY_FLOOR;
  }
  if (mem.y === undefined) {
    const first = [...candidates]
      .filter((c) => c.areaM2 >= FLOOR_MEMORY.initialMinAreaM2)
      .sort((a, b) => b.areaM2 - a.areaM2)[0];
    return first ? settled(first.y, 'detected') : mem;
  }
  const current = mem.y;
  const lower = candidates
    .filter((c) => c.y < current - t && c.areaM2 >= FLOOR_MEMORY.lowerMinAreaM2)
    .sort((a, b) => a.y - b.y)[0];
  if (lower) return settled(lower.y, 'detected');

  // While a surface still holds the current floor, a higher one is furniture, not a
  // better floor (a large low table is about 1 m below a phone held at chest height).
  const supported = candidates.some((c) => Math.abs(c.y - current) <= FLOOR_MEMORY.supportM);
  if (supported) return settled(current, 'detected');

  const higher = candidates
    .filter((c) => c.y > current + t && c.areaM2 >= FLOOR_MEMORY.raiseMinAreaM2)
    .sort((a, b) => b.areaM2 - a.areaM2)[0];
  if (!higher) return settled(current, 'detected');
  if (
    mem.risingY === undefined ||
    mem.risingSinceMs === undefined ||
    Math.abs(mem.risingY - higher.y) > t
  ) {
    return { y: current, source: 'detected', risingY: higher.y, risingSinceMs: nowMs };
  }
  if (nowMs - mem.risingSinceMs >= FLOOR_MEMORY.raiseAfterMs) return settled(higher.y, 'detected');
  return mem;
}

/** The person said "this is the floor": detection no longer changes it. */
export function setUserFloor(y: number): FloorMemory {
  return settled(y, 'user');
}

/** Keeps the floor relative to the placed content when the anchor moves (3.1). */
export function shiftFloor(mem: FloorMemory, dy: number): FloorMemory {
  if (mem.y === undefined || dy === 0) return mem;
  return {
    ...mem,
    y: mem.y + dy,
    ...(mem.risingY !== undefined ? { risingY: mem.risingY + dy } : {}),
  };
}
