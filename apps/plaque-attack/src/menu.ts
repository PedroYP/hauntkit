/**
 * Plaque Attack's menu: the three ways in, as big cards. Before AR, so it may use the
 * whole screen. English unless the person chose Spanish (src/i18n.ts).
 */
import { ART, type ArtId } from './art.ts';
import { keepLanguage, pageTranslator } from './i18n.ts';
import { bestTime, formatTime } from './score.ts';

const root = document.getElementById('menu');
if (!root) throw new Error('#menu is missing');
const i18n = pageTranslator();

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag);
  n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
};

const MODES: readonly { mode: string; art: ArtId; tone: string }[] = [
  { mode: 'brush', art: 'bass', tone: '#3fd8c2' },
  { mode: 'game', art: 'plaque', tone: '#b98bff' },
  { mode: 'teeth', art: 'molar', tone: '#5ab8ff' },
];

function paint(): void {
  if (!root) return;
  const t = i18n.t;
  const lang = i18n.lang;
  root.replaceChildren();

  const top = el('div', 'menu__top');
  top.append(el('p', 'menu__kicker', t('menu.kicker.label')));
  const langs = el('div', 'menu__langs');
  langs.setAttribute('role', 'group');
  langs.setAttribute('aria-label', t('menu.language.label'));
  for (const l of i18n.languages) {
    const b = el('button', 'menu__lang', l.toUpperCase());
    b.type = 'button';
    b.setAttribute('aria-pressed', String(l === lang));
    b.addEventListener('click', () => {
      i18n.setLanguage(l);
      keepLanguage(l);
      document.documentElement.lang = l;
      paint();
    });
    langs.append(b);
  }
  top.append(langs);

  const head = el('div', 'menu__head');
  head.append(
    el('h1', 'menu__title', t('app.title.title')),
    el('p', 'menu__lead', t('menu.lead.body')),
  );

  const cards = el('nav', 'menu__cards');
  for (const m of MODES) {
    const a = el('a', 'menu__card');
    a.href = `./play.html?mode=${m.mode}&lang=${lang}`;
    a.style.setProperty('--tone', m.tone);
    const art = el('div', 'menu__art');
    // Our own static drawings (art.ts), never user input.
    art.innerHTML = ART[m.art];
    const words = el('div', 'menu__words');
    words.append(
      el('h2', 'menu__h', t(`menu.${m.mode}.title`)),
      el('p', 'menu__p', t(`menu.${m.mode}.body`)),
    );
    a.append(art, words, el('span', 'menu__go', '→'));
    cards.append(a);
  }

  const notes: HTMLElement[] = [];
  const best = bestTime();
  if (best !== undefined)
    notes.push(el('p', 'menu__best', t('menu.best.body', { time: formatTime(best) })));
  notes.push(el('p', 'menu__note', t('menu.note.body')));

  root.append(top, head, cards, ...notes);
}

paint();
