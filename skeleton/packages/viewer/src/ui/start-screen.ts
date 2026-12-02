/**
 * Intro stage: shown before the scene, so it may use the full screen.
 * It states what the app needs, why the 3D view is used when AR is not
 * available, and how camera images are handled. Replaced by the level bar
 * once the experience starts.
 */
import type { ARAppContext } from '../app.ts';
import type { Capability } from '../config.ts';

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

export function renderStartScreen(ctx: ARAppContext, actions: { onStart: () => void }): void {
  const screen = el('section', 'hk-start');
  screen.setAttribute('aria-labelledby', 'hk-start-title');
  ctx.overlay.appendChild(screen);

  const paint = (): void => {
    const { t } = ctx.i18n;
    const req = ctx.requirements();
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
      const ar = ctx.choice.platform !== 'preview';
      if (!ar) {
        const reason = ctx.choice.reason ?? 'noAr';
        const key =
          req.missing.length > 0
            ? 'viewer.preview.reason.missing.legend'
            : reason === 'noXr'
              ? 'viewer.preview.reason.noXr.legend'
              : 'viewer.preview.reason.noAr.legend';
        screen.appendChild(
          el('p', 'hk-start__legend', t(key, { features: capabilityList(ctx, req.missing) })),
        );
      } else {
        screen.appendChild(el('p', 'hk-start__body', t('viewer.camera.permission.body')));
      }
      const start = el(
        'button',
        'hk-button hk-button--primary',
        t(ar ? 'viewer.start.ar.label' : 'viewer.start.preview.label'),
      );
      start.type = 'button';
      start.addEventListener('click', () => {
        screen.remove();
        actions.onStart();
      });
      screen.appendChild(start);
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
  ctx.i18n.onChange(paint);
}

export function renderErrorScreen(container: HTMLElement, message: string): void {
  const screen = el('section', 'hk-start hk-start--error');
  screen.appendChild(el('h1', 'hk-start__title', 'Configuration error'));
  screen.appendChild(el('pre', 'hk-start__pre', message));
  container.appendChild(screen);
}
