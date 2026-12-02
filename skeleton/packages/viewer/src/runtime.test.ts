import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createEventLog } from './events.ts';
import { createDispatcher } from './lifecycle.ts';
import { ModuleGraphError, orderModules } from './modules.ts';
import { choosePlatform, readUrlFlags } from './platform/select.ts';
import { themeToCssVariables } from './theme.ts';
import { parseTheme } from './config.ts';

describe('createDispatcher', () => {
  it('records a throwing hook and keeps going', () => {
    const reported: string[] = [];
    let after = 0;
    const d = createDispatcher(
      {
        onFrame: () => {
          throw new Error('boom');
        },
        onStart: () => {
          after += 1;
        },
      },
      (e) => reported.push(`${e.hook}:${e.message}`),
    );
    expect(d.call('onFrame')).toBe(false);
    expect(d.call('onFrame')).toBe(false);
    expect(d.call('onStart')).toBe(true);
    expect(after).toBe(1);
    expect(d.lastError()).toMatchObject({ hook: 'onFrame', message: 'boom', count: 2 });
    expect(reported).toEqual(['onFrame:boom', 'onFrame:boom']);
  });

  it('captures async rejections', async () => {
    const d = createDispatcher({
      build: async () => {
        throw new Error('late');
      },
    });
    expect(await d.callAsync('build')).toBe(false);
    expect(d.lastError()?.hook).toBe('build');
  });

  it('treats a missing hook as success', () => {
    expect(createDispatcher<{ onExit?: () => void }>({}).call('onExit')).toBe(true);
  });
});

describe('orderModules (P4)', () => {
  it('orders every module once, after its dependencies', () => {
    // Random DAG: module i may depend only on modules with a smaller index.
    const dag = fc.integer({ min: 1, max: 12 }).chain((n) =>
      fc.tuple(
        ...Array.from({ length: n }, (_, i) =>
          fc
            .uniqueArray(fc.integer({ min: 0, max: Math.max(0, i - 1) }), { maxLength: i })
            .map((deps) => ({
              id: `m${i}`,
              requires: i === 0 ? [] : deps.map((d) => `m${d}`),
            })),
        ),
      ),
    );
    fc.assert(
      fc.property(dag, fc.infiniteStream(fc.nat()), (mods, randoms) => {
        const shuffled = [...mods].sort(() => (randoms.next().value % 3) - 1);
        const ordered = orderModules(shuffled);
        expect(ordered.map((m) => m.id).sort()).toEqual(mods.map((m) => m.id).sort());
        const index = new Map(ordered.map((m, i) => [m.id, i]));
        for (const m of ordered)
          for (const d of m.requires) expect(index.get(d)).toBeLessThan(index.get(m.id) ?? -1);
      }),
    );
  });

  it('names missing and circular dependencies', () => {
    expect(() => orderModules([{ id: 'a', requires: ['b'] }])).toThrow(/"a" requires "b"/);
    expect(() =>
      orderModules([
        { id: 'a', requires: ['b'] },
        { id: 'b', requires: ['a'] },
      ]),
    ).toThrow(ModuleGraphError);
    expect(() => orderModules([{ id: 'a' }, { id: 'a' }])).toThrow(/registered twice/);
  });
});

describe('createEventLog (P7)', () => {
  it('stays bounded and protects fixed fields', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 50 }),
        fc.array(
          fc.tuple(
            fc.constantFrom('a', 'b', 'c'),
            fc.dictionary(fc.constantFrom('t', 'type', 'mode', 'x'), fc.integer()),
          ),
          {
            maxLength: 120,
          },
        ),
        (capacity, pushes) => {
          let clock = 0;
          const log = createEventLog({ capacity, now: () => (clock += 1) });
          log.setMode('preview');
          for (const [type, data] of pushes) {
            const e = log.push(type, data);
            expect(e.type).toBe(type);
            expect(e.mode).toBe('preview');
            expect(typeof e.t).toBe('number');
          }
          expect(log.all().length).toBeLessThanOrEqual(capacity);
          expect(log.count()).toBe(pushes.length);
        },
      ),
    );
  });

  it('renames colliding data keys instead of dropping them', () => {
    const e = createEventLog({ now: () => 0 }).push('push', { type: 'block', x: 1 });
    expect(e.type).toBe('push');
    expect(e.data).toEqual({ data_type: 'block', x: 1 });
  });
});

describe('choosePlatform', () => {
  const base = {
    hasWebXR: true,
    arSupported: true,
    emulate: false,
    forcePreview: false,
    webxrAdapter: true,
  };
  it('prefers AR when supported, and explains every fallback', () => {
    expect(choosePlatform(base)).toEqual({ platform: 'webxr' });
    expect(choosePlatform({ ...base, hasWebXR: false })).toEqual({
      platform: 'preview',
      reason: 'noXr',
    });
    expect(choosePlatform({ ...base, arSupported: false })).toEqual({
      platform: 'preview',
      reason: 'noAr',
    });
    expect(choosePlatform({ ...base, forcePreview: true })).toEqual({
      platform: 'preview',
      reason: 'requested',
    });
    expect(choosePlatform({ ...base, emulate: true })).toEqual({ platform: 'emulated' });
  });

  it('reads URL flags', () => {
    expect(readUrlFlags('?emulate&lang=es')).toEqual({
      emulate: true,
      forcePreview: false,
      lang: 'es',
    });
  });
});

describe('themeToCssVariables', () => {
  it('writes every token as a CSS custom property, numbers in px', () => {
    const vars = themeToCssVariables(parseTheme({ accent: '#00ffaa', radiusPx: 8 }));
    expect(vars['--hk-accent']).toBe('#00ffaa');
    expect(vars['--hk-radius']).toBe('8px');
    expect(vars['--hk-button-height']).toBe('44px');
    expect(Object.keys(vars)).toHaveLength(13);
  });
});
