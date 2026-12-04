/** The language for the app's own pages (menu, drawing page), the same rule as the viewer's. */
import {
  createTranslator,
  LANGUAGE_STORAGE_KEY,
  resolveLanguage,
  type Translator,
} from '@hauntkit/viewer';
import en from './locales/en.json';
import es from './locales/es.json';

export const STRINGS = { en, es };

function stored(): string | null {
  try {
    return window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function pageTranslator(): Translator {
  const lang = resolveLanguage({
    available: ['en', 'es'],
    query: new URLSearchParams(location.search).get('lang'),
    stored: stored(),
    browser: navigator.languages,
  });
  const t = createTranslator(STRINGS, lang);
  document.documentElement.lang = t.lang;
  return t;
}

export function keepLanguage(lang: string): void {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // storage blocked: the choice lasts until the page closes
  }
}
