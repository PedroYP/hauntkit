/**
 * The level stack behind the contextual bar. Pure: the DOM bar renders it.
 * Opening a level replaces what was shown; back restores it.
 */

export interface LevelEntry {
  readonly id: string;
  /** Already translated title (breadcrumb text). */
  readonly title: string;
  /** Breadcrumbs start at this level instead of continuing from below. */
  readonly root?: boolean;
  /** No back control: closes only by choosing an option or by the viewer. */
  readonly noBack?: boolean;
}

export type LevelStack = readonly LevelEntry[];

export const EMPTY_STACK: LevelStack = [];

/**
 * Opens a level. If a level with the same id is already open, the stack is cut
 * back to it and it is replaced, so an id never appears twice.
 */
export function openLevel(stack: LevelStack, level: LevelEntry): LevelStack {
  const existing = stack.findIndex((l) => l.id === level.id);
  const base = existing >= 0 ? stack.slice(0, existing) : stack;
  return [...base, level];
}

/**
 * Back from the top level. `handled` means the level resolved back itself (for
 * example by cancelling a tool), so nothing is closed. Levels without back
 * ignore it.
 */
export function backLevel(stack: LevelStack, handled = false): LevelStack {
  const top = stack.at(-1);
  if (!top || handled || top.noBack) return stack;
  return stack.slice(0, -1);
}

/** Closes a level and everything opened above it. Unknown ids change nothing. */
export function closeLevel(stack: LevelStack, id: string): LevelStack {
  const index = stack.findIndex((l) => l.id === id);
  return index < 0 ? stack : stack.slice(0, index);
}

/** Titles from the last root level (inclusive) to the top. */
export function breadcrumbs(stack: LevelStack): string[] {
  let start = 0;
  stack.forEach((l, i) => {
    if (l.root) start = i;
  });
  return stack.slice(start).map((l) => l.title);
}

export function topLevel(stack: LevelStack): LevelEntry | undefined {
  return stack.at(-1);
}

/** Ids that left the stack between two states (their onClose must run). */
export function closedIds(before: LevelStack, after: LevelStack): string[] {
  const kept = new Set(after.map((l) => l.id));
  return before.filter((l) => !kept.has(l.id)).map((l) => l.id);
}

/** Wraps a resolver so it runs exactly once; later calls are ignored. */
export function once<T>(resolve: (value: T) => void): {
  settle(value: T): boolean;
  readonly settled: boolean;
} {
  let settled = false;
  return {
    settle(value) {
      if (settled) return false;
      settled = true;
      resolve(value);
      return true;
    },
    get settled() {
      return settled;
    },
  };
}
