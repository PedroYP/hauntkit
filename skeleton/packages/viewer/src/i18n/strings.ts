/**
 * Strings shown to end users. Keys are English identifiers ending in a type
 * suffix that sets a length budget, checked per language (see the viewer-core
 * design). English is the default and the fallback.
 */

export type Dictionary = Readonly<Record<string, string>>;
export type Dictionaries = Readonly<Record<string, Dictionary>>;

export const DEFAULT_LANGUAGE = 'en';
export const LANGUAGE_STORAGE_KEY = 'hk.lang';

/** Maximum characters per string type (key suffix). */
export const BUDGETS: Readonly<Record<string, number>> = {
  label: 24,
  title: 32,
  legend: 52,
  hint: 52,
  toast: 52,
  body: 280,
};

const PLACEHOLDER = /\{([a-zA-Z0-9_]+)\}/g;

export function placeholders(text: string): string[] {
  return [...new Set([...text.matchAll(PLACEHOLDER)].map((m) => m[1] ?? ''))].sort();
}

/** Replaces `{name}` with params.name; unknown placeholders stay visible. */
export function interpolate(
  text: string,
  params: Readonly<Record<string, string | number>> = {},
): string {
  return text.replace(PLACEHOLDER, (whole, name: string) =>
    Object.hasOwn(params, name) ? String(params[name]) : whole,
  );
}

export function suffixOf(key: string): string {
  const i = key.lastIndexOf('.');
  return i < 0 ? '' : key.slice(i + 1);
}

/** Budget check ignores placeholders' own length and counts them as their typical size. */
export function measuredLength(text: string): number {
  return text.replace(PLACEHOLDER, 'xxxx').length;
}

export interface StringProblem {
  lang: string;
  key: string;
  kind: 'missing' | 'extra' | 'placeholders' | 'unknown-type' | 'over-budget' | 'empty';
  detail: string;
}

/**
 * Compares every language against the reference language (English).
 * Returns an empty list when everything is consistent and within budget.
 */
export function checkStrings(dicts: Dictionaries, reference = DEFAULT_LANGUAGE): StringProblem[] {
  const problems: StringProblem[] = [];
  const ref = dicts[reference];
  if (!ref)
    return [{ lang: reference, key: '*', kind: 'missing', detail: `no "${reference}" dictionary` }];
  const refKeys = Object.keys(ref);

  for (const [lang, dict] of Object.entries(dicts)) {
    const keys = new Set(Object.keys(dict));
    for (const key of refKeys) {
      if (!keys.has(key))
        problems.push({ lang, key, kind: 'missing', detail: `missing in "${lang}"` });
    }
    for (const key of keys) {
      const text = dict[key] ?? '';
      if (!Object.hasOwn(ref, key)) {
        problems.push({ lang, key, kind: 'extra', detail: `not in "${reference}"` });
        continue;
      }
      if (text.trim() === '') problems.push({ lang, key, kind: 'empty', detail: 'empty string' });
      const type = suffixOf(key);
      const budget = BUDGETS[type];
      if (budget === undefined) {
        if (lang === reference) {
          problems.push({
            lang,
            key,
            kind: 'unknown-type',
            detail: `key must end in one of: ${Object.keys(BUDGETS)
              .map((s) => `.${s}`)
              .join(', ')}`,
          });
        }
      } else if (measuredLength(text) > budget) {
        problems.push({
          lang,
          key,
          kind: 'over-budget',
          detail: `${measuredLength(text)} > ${budget} characters`,
        });
      }
      const a = placeholders(ref[key] ?? '').join(',');
      const b = placeholders(text).join(',');
      if (a !== b)
        problems.push({ lang, key, kind: 'placeholders', detail: `{${b}} instead of {${a}}` });
    }
  }
  return problems;
}

export interface LanguageInputs {
  available: readonly string[];
  query?: string | null;
  stored?: string | null;
  browser?: readonly string[];
  fallback?: string;
}

/** `?lang=` query, then stored preference, then browser languages, then English. */
export function resolveLanguage(inputs: LanguageInputs): string {
  const fallback = inputs.fallback ?? DEFAULT_LANGUAGE;
  const pick = (candidate: string | null | undefined): string | undefined => {
    if (!candidate) return undefined;
    const lower = candidate.toLowerCase();
    if (inputs.available.includes(lower)) return lower;
    const primary = lower.split('-')[0] ?? '';
    return inputs.available.includes(primary) ? primary : undefined;
  };
  return (
    pick(inputs.query) ??
    pick(inputs.stored) ??
    (inputs.browser ?? []).map(pick).find((l) => l !== undefined) ??
    fallback
  );
}

export interface Translator {
  readonly lang: string;
  readonly languages: readonly string[];
  t(key: string, params?: Readonly<Record<string, string | number>>): string;
  has(key: string): boolean;
  setLanguage(lang: string): void;
  onChange(listener: (lang: string) => void): () => void;
}

/** Merges dictionaries; later layers override earlier ones key by key. */
export function mergeDictionaries(
  ...layers: Dictionaries[]
): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  for (const layer of layers) {
    for (const [lang, dict] of Object.entries(layer)) out[lang] = { ...(out[lang] ?? {}), ...dict };
  }
  return out;
}

export function createTranslator(
  dicts: Dictionaries,
  lang: string,
  fallback = DEFAULT_LANGUAGE,
): Translator {
  let current = Object.hasOwn(dicts, lang) ? lang : fallback;
  const listeners = new Set<(lang: string) => void>();
  return {
    get lang() {
      return current;
    },
    languages: Object.keys(dicts),
    t(key, params) {
      const text = dicts[current]?.[key] ?? dicts[fallback]?.[key];
      return text === undefined ? key : interpolate(text, params);
    },
    has: (key) => dicts[current]?.[key] !== undefined || dicts[fallback]?.[key] !== undefined,
    setLanguage(next) {
      if (!Object.hasOwn(dicts, next) || next === current) return;
      current = next;
      for (const l of listeners) l(current);
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
