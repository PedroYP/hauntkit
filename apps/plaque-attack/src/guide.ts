/**
 * Guide cards over the AR view. A translucent dark backdrop shows the card sits on top of
 * the scene; a big title, a burst of drawings with captions, then either "tap the screen
 * to start" (one tap anywhere closes it) or buttons (the result card). Also the big
 * flashes. Adapted from Z-Day Drill's guide cards (ADR-031).
 */
export type Tone = 'brush' | 'game' | 'teeth' | 'win' | 'fail';

export interface Slide {
  /** Static SVG from guide-art.ts. */
  art: string;
  caption?: string;
}

export interface Card {
  tone: Tone;
  kicker?: string;
  title: string;
  lead?: string;
  slides?: readonly Slide[];
  stats?: readonly { label: string; value: string }[];
  /** "Tap the screen to start": one tap anywhere closes the card. */
  tap?: string;
  buttons?: readonly { label: string; primary?: boolean; onPress: () => void }[];
}

export interface Guide {
  /** Resolves when the card closes. */
  show(card: Card): Promise<void>;
  close(): void;
  isOpen(): boolean;
  flash(text: string, tone: Tone, durationMs?: number): void;
  shaking(on: boolean): void;
}

const SLIDE_MS = 1700;
/** The touch that opened a card must not also close it. */
const TAP_GUARD_MS = 700;

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
};

/** `onOpen` tells the app a card took the screen (it captures taps meanwhile). */
export function createGuide(overlay: HTMLElement, onOpen: (open: boolean) => void): Guide {
  let current: { root: HTMLElement; timer: number; done: () => void } | undefined;
  let throb: HTMLElement | undefined;

  const close = (): void => {
    const c = current;
    if (!c) return;
    current = undefined;
    window.clearInterval(c.timer);
    c.root.remove();
    onOpen(false);
    c.done();
  };

  const show = (card: Card): Promise<void> => {
    close();
    return new Promise((resolve) => {
      const root = el('div', 'pa-guide');
      root.dataset.tone = card.tone;
      // The viewer ignores taps on controls: no placement, no mark (UI-10).
      root.dataset.hkControl = '';
      root.setAttribute('role', 'dialog');
      root.setAttribute('aria-modal', 'true');
      root.setAttribute('aria-labelledby', 'pa-guide-title');
      root.tabIndex = -1;
      const box = el('div', 'pa-guide__box');
      if (card.kicker) box.append(el('p', 'pa-guide__kicker', card.kicker));
      const title = el('h2', 'pa-guide__title', card.title);
      title.id = 'pa-guide-title';
      box.append(title);
      if (card.lead) box.append(el('p', 'pa-guide__lead', card.lead));

      const slides = card.slides ?? [];
      let timer = 0;
      if (slides.length > 0) {
        const frame = el('div', 'pa-guide__slides');
        frame.setAttribute('role', 'img');
        frame.setAttribute(
          'aria-label',
          slides
            .map((s) => s.caption)
            .filter(Boolean)
            .join(', '),
        );
        const caption = el('p', 'pa-guide__caption');
        caption.setAttribute('aria-hidden', 'true');
        const dots = el('div', 'pa-guide__dots');
        const views = slides.map((s) => {
          const v = el('div', 'pa-guide__slide');
          // Our own static drawings (guide-art.ts), never user input.
          v.innerHTML = s.art;
          frame.append(v);
          if (slides.length > 1) dots.append(el('span', ''));
          return v;
        });
        let at = -1;
        const next = (): void => {
          at = (at + 1) % slides.length;
          views.forEach((v, i) => v.toggleAttribute('data-on', i === at));
          [...dots.children].forEach((d, i) => d.toggleAttribute('data-on', i === at));
          caption.textContent = slides[at]?.caption ?? '';
        };
        next();
        if (slides.length > 1) timer = window.setInterval(next, SLIDE_MS);
        box.append(frame);
        if (slides.some((s) => s.caption)) box.append(caption);
        if (slides.length > 1) box.append(dots);
      }

      if (card.stats?.length) {
        const stats = el('div', 'pa-guide__stats');
        for (const s of card.stats) {
          const stat = el('div', 'pa-stat');
          stat.append(el('div', 'pa-stat__value', s.value), el('div', 'pa-stat__label', s.label));
          stats.append(stat);
        }
        box.append(stats);
      }

      let first: HTMLButtonElement | undefined;
      if (card.buttons?.length) {
        const row = el('div', 'pa-guide__buttons');
        for (const b of card.buttons) {
          const button = el(
            'button',
            b.primary ? 'pa-guide__button pa-guide__button--primary' : 'pa-guide__button',
            b.label,
          );
          button.type = 'button';
          button.addEventListener('click', (e) => {
            e.stopPropagation();
            close();
            b.onPress();
          });
          first ??= button;
          row.append(button);
        }
        box.append(row);
      }

      if (card.tap) {
        box.append(el('p', 'pa-guide__tap', card.tap));
        const shownMs = performance.now();
        const dismiss = (): void => {
          if (performance.now() - shownMs > TAP_GUARD_MS) close();
        };
        root.addEventListener('click', dismiss);
        root.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') dismiss();
        });
      }

      root.append(box);
      overlay.append(root);
      current = { root, timer, done: resolve };
      onOpen(true);
      (first ?? root).focus({ preventScroll: true });
    });
  };

  return {
    show,
    close,
    isOpen: () => current !== undefined,
    flash(text, tone, durationMs = 1400) {
      for (const old of overlay.querySelectorAll('.pa-flash')) old.remove();
      const f = el('div', 'pa-flash', text);
      f.dataset.tone = tone;
      f.setAttribute('role', 'status');
      f.style.animationDuration = `${durationMs}ms`;
      overlay.append(f);
      window.setTimeout(() => f.remove(), durationMs);
    },
    shaking(on) {
      if (on && !throb) {
        throb = el('div', 'pa-throb');
        throb.setAttribute('aria-hidden', 'true');
        overlay.append(throb);
      } else if (!on && throb) {
        throb.remove();
        throb = undefined;
      }
    },
  };
}
