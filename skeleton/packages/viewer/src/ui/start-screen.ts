/**
 * Intro stage: shown before the scene, so it may use the full screen.
 * It states what the app needs, why the 3D view is used when AR is not
 * available, and how camera images are handled.
 */
import type { ARAppContext } from '../app.ts';
import type { Capability } from '../config.ts';
import { isHandheld } from '../platform/device.ts';
import type { PreviewReason } from '../platform/select.ts';
import { rotateTo, screenShape } from './orientation.ts';

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function capabilityList(ctx: ARAppContext, missing: readonly Capability[]): string {
  return missing.map((c) => ctx.i18n.t(`viewer.capability.${c}.label`)).join(', ');
}

const REASON_KEY: Record<PreviewReason, string> = {
  noXr: 'viewer.preview.reason.noXr.legend',
  noAr: 'viewer.preview.reason.noAr.legend',
  requested: 'viewer.preview.reason.requested.legend',
  missing: 'viewer.preview.reason.missing.legend',
  denied: 'viewer.ar.denied.legend',
  failed: 'viewer.ar.failed.legend',
};

export interface StartScreenActions {
  onStart: () => void;
  /** Why the previous session ended, when the viewer ended it (for example idle). */
  note?: { key: string; params?: Record<string, string | number> };
}

export function renderStartScreen(ctx: ARAppContext, actions: StartScreenActions): void {
  ctx.overlay.querySelector('.hk-start')?.remove();
  const screen = el('section', 'hk-start');
  screen.setAttribute('aria-labelledby', 'hk-start-title');
  ctx.overlay.appendChild(screen);
  /** The last turn asked for, so the event log records each change once. */
  let asked: string | undefined;

  const paint = (): void => {
    if (!screen.isConnected) return;
    const { t } = ctx.i18n;
    const req = ctx.requirements();
    const choice = ctx.choice();
    screen.replaceChildren();

    const title = el('h1', 'hk-start__title', t(ctx.manifest.title));
    title.id = 'hk-start-title';
    screen.appendChild(title);

    if (req.mode === 'unsupported') {
      screen.appendChild(el('h2', 'hk-start__subtitle', t('viewer.unsupported.title')));
      screen.appendChild(
        el(
          'p',
          'hk-start__body',
          t('viewer.unsupported.body', { features: capabilityList(ctx, req.missing) }),
        ),
      );
    } else {
      const ar = choice.platform !== 'preview';
      if (actions.note) {
        const note = el('p', 'hk-start__legend', t(actions.note.key, actions.note.params));
        note.setAttribute('role', 'status');
        screen.appendChild(note);
      }
      if (ar) {
        screen.appendChild(el('p', 'hk-start__body', t('viewer.camera.permission.body')));
      } else {
        const key = REASON_KEY[choice.reason ?? 'noAr'];
        screen.appendChild(
          el('p', 'hk-start__legend', t(key, { features: capabilityList(ctx, req.missing) })),
        );
      }
      // Chrome keeps the orientation the AR session starts in: turn the phone first (UI-13).
      const turn = rotateTo(
        ctx.manifest.orientation,
        screenShape(window.innerWidth, window.innerHeight),
        isHandheld(),
      );
      if (turn !== asked) {
        asked = turn;
        ctx.events.push('rotate-request', { to: turn ?? null });
      }
      if (turn) {
        const ask = el('p', 'hk-start__legend hk-start__rotate', t(`viewer.rotate.${turn}.legend`));
        ask.id = 'hk-start-rotate';
        ask.setAttribute('role', 'status');
        ask.dataset.rotate = turn;
        screen.appendChild(ask);
        screen.appendChild(el('p', 'hk-start__legend', t('viewer.rotate.locked.legend')));
      }
      const start = el(
        'button',
        'hk-button hk-button--primary',
        t(ar ? 'viewer.start.ar.label' : 'viewer.start.preview.label'),
      );
      start.type = 'button';
      start.dataset.hkControl = '';
      if (turn) {
        start.disabled = true;
        start.setAttribute('aria-describedby', 'hk-start-rotate');
      }
      start.addEventListener('click', () => {
        screen.remove();
        actions.onStart();
      });
      screen.appendChild(start);
      // The app's own pages, before AR (for example its drawing page).
      if (ctx.manifest.links.length > 0) {
        const links = el('div', 'hk-start__links');
        for (const link of ctx.manifest.links) {
          const a = el('a', 'hk-button hk-button--small hk-start__link');
          // The app's own pages keep the language the person chose.
          a.href = link.href.startsWith('https://')
            ? link.href
            : `${link.href}${link.href.includes('?') ? '&' : '?'}lang=${encodeURIComponent(ctx.i18n.lang)}`;
          a.textContent = `${link.icon ? `${link.icon} ` : ''}${t(link.label)}`;
          links.appendChild(a);
        }
        screen.appendChild(links);
      }
    }

    const langs = el('div', 'hk-start__languages');
    langs.setAttribute('role', 'group');
    langs.setAttribute('aria-label', t('viewer.language.label'));
    for (const lang of ctx.i18n.languages) {
      const b = el('button', 'hk-button hk-button--small', lang.toUpperCase());
      b.type = 'button';
      b.setAttribute('aria-pressed', String(lang === ctx.i18n.lang));
      b.addEventListener('click', () => ctx.i18n.setLanguage(lang));
      langs.appendChild(b);
    }
    screen.appendChild(langs);
  };

  paint();
  const unsubscribe = ctx.i18n.onChange(paint);
  // Turning the phone resizes the page: the request and the start button follow.
  const onResize = (): void => paint();
  window.addEventListener('resize', onResize);
  new MutationObserver((_, observer) => {
    if (!screen.isConnected) {
      unsubscribe();
      window.removeEventListener('resize', onResize);
      observer.disconnect();
    }
  }).observe(ctx.overlay, { childList: true });
}

export function renderErrorScreen(container: HTMLElement, message: string): void {
  const screen = el('section', 'hk-start hk-start--error');
  screen.appendChild(el('h1', 'hk-start__title', 'Configuration error'));
  screen.appendChild(el('pre', 'hk-start__pre', message));
  container.appendChild(screen);
}
