import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import en from './locales/en.json';
import es from './locales/es.json';
import {
  BUDGETS,
  checkStrings,
  createTranslator,
  interpolate,
  mergeDictionaries,
  resolveLanguage,
} from './strings.ts';

describe('viewer strings', () => {
  it('have the same keys in English and Spanish, within budget', () => {
    expect(checkStrings({ en, es })).toEqual([]);
  });
});

describe('checkStrings (P5)', () => {
  const key = fc
    .tuple(
      fc.stringMatching(/^[a-z]{1,6}$/),
      fc.stringMatching(/^[a-z]{1,6}$/),
      fc.constantFrom('label', 'legend', 'body'),
    )
    .map(([a, b, s]) => `${a}.${b}.${s}`);
  // Visible strings always contain at least one letter; whitespace-only text is reported as empty.
  const dict = fc.dictionary(key, fc.stringMatching(/^[A-Za-z][A-Za-z ]{0,19}$/), {
    minKeys: 1,
    maxKeys: 8,
  });

  it('accepts identical key sets within budget', () => {
    fc.assert(
      fc.property(dict, (d) => {
        expect(checkStrings({ en: d, es: { ...d } })).toEqual([]);
      }),
    );
  });

  it('reports every key removed from a language', () => {
    fc.assert(
      fc.property(dict, fc.nat(), (d, n) => {
        const keys = Object.keys(d);
        const removed = keys[n % keys.length] ?? '';
        const es2 = Object.fromEntries(Object.entries(d).filter(([k]) => k !== removed));
        const problems = checkStrings({ en: d, es: es2 });
        expect(problems).toContainEqual(
          expect.objectContaining({ lang: 'es', key: removed, kind: 'missing' }),
        );
      }),
    );
  });

  it('flags budgets, placeholders and untyped keys', () => {
    const long = 'x'.repeat((BUDGETS.legend ?? 52) + 1);
    const problems = checkStrings({
      en: { 'a.legend': 'Hi {name}', 'b.legend': long, 'c.misc': 'z' },
      es: { 'a.legend': 'Hola {nombre}', 'b.legend': 'ok', 'c.misc': 'z' },
    });
    expect(problems.map((p) => `${p.lang}:${p.key}:${p.kind}`).sort()).toEqual(
      ['en:b.legend:over-budget', 'en:c.misc:unknown-type', 'es:a.legend:placeholders'].sort(),
    );
  });
});

describe('interpolate (P6)', () => {
  it('replaces provided placeholders and keeps unknown ones', () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^[a-z]{1,8}$/),
        fc.stringMatching(/^[a-z]{1,8}$/),
        fc.string(),
        (a, b, value) => {
          fc.pre(a !== b);
          const out = interpolate(`{${a}} and {${b}}`, { [a]: value });
          expect(out).toBe(`${value} and {${b}}`);
        },
      ),
    );
  });
});

describe('resolveLanguage', () => {
  const available = ['en', 'es'];
  it('follows query, stored, browser, fallback', () => {
    expect(resolveLanguage({ available, query: 'es', stored: 'en', browser: ['en-US'] })).toBe(
      'es',
    );
    expect(resolveLanguage({ available, query: 'fr', stored: 'es', browser: ['en-US'] })).toBe(
      'es',
    );
    expect(resolveLanguage({ available, browser: ['fr-FR', 'es-PE'] })).toBe('es');
    expect(resolveLanguage({ available, browser: ['de'] })).toBe('en');
  });
});

describe('createTranslator', () => {
  it('falls back to English, then to the key, and notifies changes', () => {
    const dicts = mergeDictionaries(
      { en: { 'a.label': 'Start', 'b.label': 'Only EN' } },
      { es: { 'a.label': 'Iniciar' } },
    );
    const t = createTranslator(dicts, 'es');
    expect(t.t('a.label')).toBe('Iniciar');
    expect(t.t('b.label')).toBe('Only EN');
    expect(t.t('missing.label')).toBe('missing.label');
    const seen: string[] = [];
    t.onChange((l) => seen.push(l));
    t.setLanguage('en');
    t.setLanguage('xx');
    expect(seen).toEqual(['en']);
    expect(t.lang).toBe('en');
  });

  it('lets app strings override viewer strings', () => {
    const merged = mergeDictionaries({ en: { 'a.label': 'viewer' } }, { en: { 'a.label': 'app' } });
    expect(merged.en?.['a.label']).toBe('app');
  });
});
