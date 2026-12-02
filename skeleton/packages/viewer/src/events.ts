/**
 * Bounded event log for diagnostics. Fixed fields cannot be overwritten by
 * event data: a `type` inside the data never replaces the event's type.
 */

export interface ViewerEvent {
  /** Milliseconds since the log was created. */
  readonly t: number;
  readonly type: string;
  /** Run mode when the event happened (ar, preview, emulated). */
  readonly mode: string;
  readonly data: Readonly<Record<string, unknown>>;
}

export const DEFAULT_EVENT_CAPACITY = 400;
const FIXED_FIELDS = new Set(['t', 'type', 'mode']);

export interface EventLog {
  push(type: string, data?: Record<string, unknown>): ViewerEvent;
  setMode(mode: string): void;
  all(): readonly ViewerEvent[];
  last(type?: string): ViewerEvent | undefined;
  count(type?: string): number;
  clear(): void;
}

export function createEventLog(options: { capacity?: number; now?: () => number } = {}): EventLog {
  const capacity = Math.max(1, options.capacity ?? DEFAULT_EVENT_CAPACITY);
  const now = options.now ?? (() => performance.now());
  const start = now();
  let mode = 'init';
  let events: ViewerEvent[] = [];
  const counts = new Map<string, number>();

  return {
    push(type, data = {}) {
      const clean: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(data)) clean[FIXED_FIELDS.has(k) ? `data_${k}` : k] = v;
      const event: ViewerEvent = Object.freeze({
        t: Math.round(now() - start),
        type,
        mode,
        data: Object.freeze(clean),
      });
      events.push(event);
      if (events.length > capacity) events = events.slice(events.length - capacity);
      counts.set(type, (counts.get(type) ?? 0) + 1);
      return event;
    },
    setMode(next) {
      mode = next;
    },
    all: () => events,
    last(type) {
      for (let i = events.length - 1; i >= 0; i -= 1) {
        const e = events[i];
        if (e && (type === undefined || e.type === type)) return e;
      }
      return undefined;
    },
    /** Total count since creation, including events already dropped from the buffer. */
    count(type) {
      if (type === undefined) return [...counts.values()].reduce((a, b) => a + b, 0);
      return counts.get(type) ?? 0;
    },
    clear() {
      events = [];
      counts.clear();
    },
  };
}
