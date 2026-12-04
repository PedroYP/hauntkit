/**
 * Z-Day Drill's menu: what the drill is, in three steps, and the way in. Before AR, so it
 * may use the whole screen. The thumbnail is the zombie's own drawing on paper.
 */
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
  const words = el('div', 'menu__words');
  words.append(
    el('h1', 'menu__title', t('app.title.title')),
    el('p', 'menu__lead', t('menu.lead.body')),
  );
  const thumb = el('div', 'menu__thumb');
  const img = el('img', 'menu__thumb-img');
  img.src = './zombie-drawing.jpg';
  img.alt = '';
  thumb.append(img);
  head.append(words, thumb);

  const steps = el('ol', 'menu__steps');
  [1, 2, 3].forEach((n) => {
    const li = el('li', 'menu__step');
    li.append(
      el('span', 'menu__n', String(n)),
      el('h2', 'menu__h', t(`menu.step${n}.title`)),
      el('p', 'menu__p', t(`menu.step${n}.body`)),
    );
    steps.append(li);
  });

  const actions = el('div', 'menu__actions');
  const play = el('a', 'menu__play', t('menu.play.label'));
  play.href = `./play.html?lang=${lang}`;
  actions.append(play);

  const notes: HTMLElement[] = [el('p', 'menu__zombie', t('menu.zombie.body'))];
  const best = bestTime();
  if (best !== undefined)
    notes.unshift(el('p', 'menu__best', t('menu.best.body', { time: formatTime(best) })));
  notes.push(el('p', 'menu__safety', t('menu.safety.body')));

  root.append(top, head, steps, actions, ...notes);
}

paint();
