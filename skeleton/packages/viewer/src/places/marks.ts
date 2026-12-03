/**
 * The list of marks (requirements 2.2 to 2.4; property M1). Pure: the module
 * draws them, the app defines their kinds.
 */
import type { Vec3 } from '../geometry.ts';

export interface Mark {
  readonly id: string;
  readonly kind: string;
  /** Position in the current frame (world, or a space's frame). */
  readonly p: Vec3;
  readonly orientation: 'horizontal' | 'vertical';
  readonly far: boolean;
  readonly atMs: number;
}

export const MARKS = { max: 200, maxKinds: 12 } as const;

export interface MarkList {
  readonly marks: readonly Mark[];
  /** Next id number; ids are never reused in a list. */
  readonly next: number;
}

export const EMPTY_MARKS: MarkList = { marks: [], next: 1 };

export type AddResult = { list: MarkList; mark: Mark } | { list: MarkList; error: 'full' };

export function addMark(
  list: MarkList,
  mark: Omit<Mark, 'id'>,
  max: number = MARKS.max,
): AddResult {
  if (list.marks.length >= max) return { list, error: 'full' };
  const m: Mark = { ...mark, id: `m${list.next}` };
  return { list: { marks: [...list.marks, m], next: list.next + 1 }, mark: m };
}

/** Removes the most recently added mark that is still there. */
export function undoMark(list: MarkList): { list: MarkList; removed?: Mark } {
  const last = list.marks.at(-1);
  if (!last) return { list };
  return { list: { ...list, marks: list.marks.slice(0, -1) }, removed: last };
}

export function removeMark(list: MarkList, id: string): MarkList {
  return { ...list, marks: list.marks.filter((m) => m.id !== id) };
}

export function clearMarks(list: MarkList): MarkList {
  return { ...list, marks: [] };
}

/** Rebuilds a list from saved marks, continuing the id sequence after the highest id. */
export function restoreMarks(marks: readonly Mark[]): MarkList {
  const n = marks.reduce((hi, m) => Math.max(hi, Number(/^m(\d+)$/.exec(m.id)?.[1] ?? 0)), 0);
  return { marks: [...marks], next: n + 1 };
}

export function countByKind(list: MarkList): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of list.marks) out[m.kind] = (out[m.kind] ?? 0) + 1;
  return out;
}
