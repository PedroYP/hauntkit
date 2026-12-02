/**
 * Minimal in-session HUD until the level bar arrives (T05): one hint line at
 * the bottom and an exit control. Touches on controls never place content:
 * they cancel the WebXR select they would generate (`beforexrselect`) and
 * also arm the control guard.
 */
import type { Translator } from '../i18n/strings.ts';

export interface Hud {
  readonly root: HTMLElement;
  setHint(key: string | undefined, params?: Record<string, string | number>): void;
  /** Shows a one-line notice in place of the hint for a while. */
  notice(key: string, params?: Record<string, string | number>, durationMs?: number): void;
  show(): void;
  hide(): void;
  dispose(): void;
}

export interface HudOptions {
  i18n: Translator;
  onExit: () => void;
  onControlTouch: (nowMs: number) => void;
}

export function createHud(overlay: HTMLElement, options: HudOptions): Hud {
  const { i18n } = options;
  const root = document.createElement('div');
  root.className = 'hk-hud';
  root.hidden = true;

  const exit = document.createElement('button');
  exit.type = 'button';
  exit.className = 'hk-button hk-button--small hk-hud__exit';
  exit.dataset.hkControl = '';
  exit.addEventListener('click', () => options.onExit());

  const line = document.createElement('p');
  line.className = 'hk-hud__line';
  line.setAttribute('role', 'status');
  line.setAttribute('aria-live', 'polite');

  root.append(exit, line);
  overlay.appendChild(root);

  // A touch on a control must not also place content in the scene.
  const isControl = (target: EventTarget | null): boolean =>
    target instanceof Element &&
    target.closest('[data-hk-control], button, a, input, select, textarea') !== null;
  const onBeforeSelect = (e: Event): void => {
    if (isControl(e.target)) e.preventDefault();
  };
  const onPointerDown = (e: PointerEvent): void => {
    if (isControl(e.target)) options.onControlTouch(performance.now());
  };
  overlay.addEventListener('beforexrselect', onBeforeSelect);
  overlay.addEventListener('pointerdown', onPointerDown, { capture: true });

  let hint: { key: string; params: Record<string, string | number> } | undefined;
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  let noticeText: string | undefined;

  const paint = (): void => {
    exit.textContent = `✕ ${i18n.t('viewer.exit.label')}`;
    exit.setAttribute('aria-label', i18n.t('viewer.exit.label'));
    line.classList.toggle('hk-hud__line--notice', noticeText !== undefined);
    line.textContent = noticeText ?? (hint ? i18n.t(hint.key, hint.params) : '');
    line.hidden = line.textContent === '';
  };
  const unsubscribe = i18n.onChange(paint);
  paint();

  return {
    root,
    setHint(key, params = {}) {
      const next = key === undefined ? undefined : { key, params };
      if (next?.key === hint?.key && JSON.stringify(next?.params) === JSON.stringify(hint?.params))
        return;
      hint = next;
      paint();
    },
    notice(key, params = {}, durationMs = 4000) {
      noticeText = i18n.t(key, params);
      paint();
      if (noticeTimer) clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => {
        noticeText = undefined;
        paint();
      }, durationMs);
    },
    show() {
      root.hidden = false;
    },
    hide() {
      root.hidden = true;
    },
    dispose() {
      unsubscribe();
      if (noticeTimer) clearTimeout(noticeTimer);
      overlay.removeEventListener('beforexrselect', onBeforeSelect);
      overlay.removeEventListener('pointerdown', onPointerDown, { capture: true });
      root.remove();
    },
  };
}
