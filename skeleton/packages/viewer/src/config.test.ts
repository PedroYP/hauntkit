import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CAPABILITIES, ConfigError, parseManifest, parseTheme } from './config.ts';

const valid = { version: 1, id: 'hello-ar', title: 'app.title.title' } as const;

describe('parseManifest', () => {
  it('fills defaults', () => {
    const m = parseManifest(valid);
    expect(m.capabilities).toEqual({ required: [], optional: [] });
    expect(m.fallback).toBe('preview');
    expect(m.placement.surface).toBe('horizontal');
    expect(m.orientation).toBe('portrait');
  });

  it('accepts the three orientations and names a wrong one (UI-13)', () => {
    for (const o of ['portrait', 'landscape', 'any'] as const)
      expect(parseManifest({ ...valid, orientation: o }).orientation).toBe(o);
    expect(() => parseManifest({ ...valid, orientation: 'sideways' })).toThrow(/orientation/);
  });

  it('names every invalid field by its path', () => {
    try {
      parseManifest({
        version: 2,
        id: 'Hello AR',
        title: '',
        capabilities: { required: ['teleport'] },
      });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ConfigError);
      const paths = (err as ConfigError).issues.map((i) => i.path);
      expect(paths).toEqual(
        expect.arrayContaining(['version', 'id', 'title', 'capabilities.required[0]']),
      );
      expect((err as ConfigError).message).toMatch(/capabilities\.required\[0\]/);
    }
  });

  it('rejects a capability listed as both required and optional', () => {
    expect(() =>
      parseManifest({ ...valid, capabilities: { required: ['hitTest'], optional: ['hitTest'] } }),
    ).toThrow(/both required and optional/);
  });

  it('every invalid manifest yields issues whose paths appear in the message (P1)', () => {
    const badField = fc.oneof(
      fc.record({ id: fc.constantFrom('', 'UPPER', 'with space', '-x') }),
      fc.record({ version: fc.integer().filter((v) => v !== 1) }),
      fc.record({ fallback: fc.string().filter((s) => s !== 'preview' && s !== 'none') }),
      fc.record({
        capabilities: fc.record({
          required: fc.array(
            fc.string().filter((s) => !(CAPABILITIES as readonly string[]).includes(s)),
            {
              minLength: 1,
              maxLength: 3,
            },
          ),
        }),
      }),
    );
    fc.assert(
      fc.property(badField, (patch) => {
        let error: unknown;
        try {
          parseManifest({ ...valid, ...patch });
        } catch (e) {
          error = e;
        }
        expect(error).toBeInstanceOf(ConfigError);
        const ce = error as ConfigError;
        expect(ce.issues.length).toBeGreaterThan(0);
        for (const issue of ce.issues) {
          expect(issue.path).not.toBe('');
          expect(ce.message).toContain(issue.path);
        }
      }),
    );
  });
});

describe('parseTheme', () => {
  it('defaults to a 44 px button height', () => {
    expect(parseTheme(undefined).buttonHeightPx).toBe(44);
  });

  it('refuses touch targets smaller than 44 px', () => {
    expect(() => parseTheme({ buttonHeightPx: 36 })).toThrow(/buttonHeightPx: must be at least 44/);
  });
});
