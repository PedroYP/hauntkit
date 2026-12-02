/**
 * Lifecycle hook dispatch. A throwing hook never stops the viewer: the error
 * is recorded with the hook's name and the loop keeps running.
 */

export const HOOK_NAMES = [
  'build',
  'onStart',
  'onPlace',
  'onFrame',
  'onQualityChange',
  'onReset',
  'onExit',
] as const;
export type HookName = (typeof HOOK_NAMES)[number];

export interface HookError {
  hook: string;
  message: string;
  stack?: string;
  /** How many times this hook has failed so far. */
  count: number;
}

type ArgsOf<F> = F extends (...args: infer P) => unknown ? P : never;
type HookKeys<H> = {
  [K in keyof H]-?: NonNullable<H[K]> extends (...args: never[]) => unknown ? K : never;
}[keyof H] &
  string;

export interface Dispatcher<H extends object> {
  /** Calls a hook synchronously; returns false if it threw. */
  call<K extends HookKeys<H>>(name: K, ...args: ArgsOf<NonNullable<H[K]>>): boolean;
  /** Awaits a hook that may be async; returns false if it threw or rejected. */
  callAsync<K extends HookKeys<H>>(name: K, ...args: ArgsOf<NonNullable<H[K]>>): Promise<boolean>;
  lastError(): HookError | undefined;
  errorCount(name?: string): number;
}

export function createDispatcher<H extends object>(
  hooks: H,
  report: (error: HookError) => void = () => undefined,
): Dispatcher<H> {
  let last: HookError | undefined;
  const counts = new Map<string, number>();
  const lookup = (name: string): ((...a: unknown[]) => unknown) | undefined => {
    const fn = (hooks as Record<string, unknown>)[name];
    return typeof fn === 'function' ? (fn as (...a: unknown[]) => unknown).bind(hooks) : undefined;
  };

  const fail = (hook: string, err: unknown): void => {
    const count = (counts.get(hook) ?? 0) + 1;
    counts.set(hook, count);
    const e = err instanceof Error ? err : new Error(String(err));
    last = { hook, message: e.message, count, ...(e.stack ? { stack: e.stack } : {}) };
    report(last);
  };

  return {
    call(name, ...args) {
      const fn = lookup(name);
      if (!fn) return true;
      try {
        const result = fn(...args);
        if (result instanceof Promise) result.catch((err: unknown) => fail(name, err));
        return true;
      } catch (err) {
        fail(name, err);
        return false;
      }
    },
    async callAsync(name, ...args) {
      const fn = lookup(name);
      if (!fn) return true;
      try {
        await fn(...args);
        return true;
      } catch (err) {
        fail(name, err);
        return false;
      }
    },
    lastError: () => last,
    errorCount(name) {
      if (name === undefined) return [...counts.values()].reduce((a, b) => a + b, 0);
      return counts.get(name) ?? 0;
    },
  };
}
