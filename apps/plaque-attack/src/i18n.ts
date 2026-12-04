/**
 * The app's language. English is the default: the `?lang=` link, then the stored choice,
 * then English, never the browser's language (judges are international).
 */
import { createTranslator, LANGUAGE_STORAGE_KEY, type Translator } from '@hauntkit/viewer';
import en from './locales/en.json';
import es from './locales/es.json';

export const STRINGS = { en, es };
const LANGS = ['en', 'es'];

function stored(): string | null {
  try {
    return window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function appLanguage(): string {
  const query = new URLSearchParams(location.search).get('lang');
  if (query && LANGS.includes(query)) return query;
  const kept = stored();
  return kept && LANGS.includes(kept) ? kept : 'en';
}

export function pageTranslator(): Translator {
  const t = createTranslator(STRINGS, appLanguage());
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

/** The AR page always carries `?lang=`, so the viewer starts in the app's language. */
export function pinLanguageInUrl(): void {
  const url = new URL(location.href);
  if (url.searchParams.get('lang')) return;
  url.searchParams.set('lang', appLanguage());
  history.replaceState(null, '', url);
}
