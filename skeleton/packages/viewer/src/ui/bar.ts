/**
 * The contextual bar: the only place the viewer and apps put controls during
 * the experience (rule UI-01). Bottom of the screen, within thumb reach:
 *   [one line: notice / status / legend]
 *   [level: breadcrumbs with a fixed back control]
 *   [one scrollable row: root buttons, or the open level's items] [pinned] [⚙]
 * Pinned controls keep their place at the right end of the row, at the root and in
 * levels, and never scroll away. The last one is the settings gear (UI-12): it unfolds
 * a column of the viewer's and the app's settings above itself, the camera dimmer first.
 * On a landscape screen the same parts stand as a column on the side edge, crumbs on
 * top, the row scrolling down, the gear at the bottom corner; the line runs along the
 * bottom of the scene (UI-13). The DOM is the same; only the stylesheet changes.
 * Pure rules live in level-stack.ts, phase.ts and orientation.ts.
 */
import type { Translator } from '../i18n/strings.ts';
import type { TrackingState } from '../platform/adapter.ts';
import type { Stage } from '../placement.ts';
import {
  backLevel,
  breadcrumbs,
  closedIds,
  closeLevel,
  EMPTY_STACK,
  once,
  openLevel,
  topLevel,
  type LevelStack,
} from './level-stack.ts';
import { isPhaseVisible, type Phase } from './phase.ts';
import type { Insets } from './edge.ts';
import type { BarLayout } from './orientation.ts';

/** In the side layout, the line runs along the bottom of the scene: one line and a margin. */
export const SIDE_LINE_RESERVE_PX = 56;

/** An i18n key, or a function returning text that is already translated. */
export type Text = string | (() => string);

interface ItemBase {
  /** Short visible label (i18n key or function). */
  label: Text;
  icon?: string;
  /** Long help: shown as the tooltip and accessible description. */
  help?: Text;
  hidden?: () => boolean;
  disabled?: () => boolean;
}

export type Item =
  | (ItemBase & { type: 'button'; onPress: () => void; danger?: boolean })
  | (ItemBase & { type: 'toggle'; checked: () => boolean; onToggle: (next: boolean) => void })
  | (ItemBase & {
      type: 'options';
      value: () => string;
      choices: { value: string; label: Text; icon?: string }[];
      onChoose: (value: string) => void;
    })
  | (ItemBase & {
      type: 'slider';
      min: number;
      max: number;
      step: number;
      value: () => number;
      format?: (value: number) => string;
      onInput: (value: number) => void;
    })
  | (ItemBase & { type: 'submenu'; valueLabel?: () => string; level: () => Level })
  | (ItemBase & { type: 'text' })
  | { type: 'node'; node: HTMLElement; hidden?: () => boolean };

export interface Level {
  id: string;
  title: Text;
  legend?: Text;
  items: Item[] | (() => Item[]);
  /** Return true when back was handled inside the level (the level stays). */
  onBack?: () => boolean;
  onClose?: () => void;
  /** Breadcrumbs start here. */
  root?: boolean;
  /** No back control: closes by choosing an option or by the viewer. */
  noBack?: boolean;
  /** Owned by the viewer: stays visible while tracking is lost (recovery). */
  viewer?: boolean;
}

export interface RootButton {
  id: string;
  label: Text;
  icon?: string;
  help?: Text;
  phase?: Phase;
  onPress: () => void;
  hidden?: () => boolean;
}

/** A pinned control: one tap acts, and its label shows the current value. */
export interface PinnedButton extends RootButton {
  /** Exposed as `aria-pressed` (the label shows the value too: never colour alone). */
  pressed?: () => boolean;
}

/**
 * One entry of the settings column (UI-12): any item, with an id (`data-hk-button`),
 * a phase like root buttons, and an order (lower sits closer to the gear).
 */
export type SettingItem = Exclude<Item, { type: 'node' }> & {
  id: string;
  phase?: Phase;
  order?: number;
};

export type Hand = 'right' | 'left';

export interface ConfirmOptions {
  title: Text;
  /** One line: what is lost. */
  text: Text;
  /** Label of the destructive action. */
  action: Text;
  icon?: string;
}

export interface HintHandle {
  show(): void;
  hide(): void;
}

export interface Bar {
  readonly root: HTMLElement;
  button(button: RootButton): () => void;
  /** Adds a pinned control at the right end of the row (UI-11); returns a remover. */
  pin(button: PinnedButton): () => void;
  /**
   * The settings gear (UI-12): a ⚙ pinned at the bottom corner of the bar that unfolds
   * a vertical column of the viewer's and the app's settings.
   */
  readonly settings: {
    add(item: SettingItem): () => void;
    open(): void;
    close(): void;
    isOpen(): boolean;
    /** Which bottom corner holds the gear: the right (default) or the left. */
    setHand(hand: Hand): void;
    hand(): Hand;
  };
  readonly menu: {
    open(level: Level): void;
    back(): void;
    close(id: string): void;
    closeAll(): void;
    refresh(): void;
    /** Repaints only the line (a legend that follows the reticle), never the buttons. */
    refreshLine(): void;
    isOpen(id?: string): boolean;
    readonly depth: number;
  };
  confirm(options: ConfirmOptions): Promise<boolean>;
  notice(text: Text, params?: Record<string, string | number>, durationMs?: number): void;
  /**
   * Persistent one-line status (for example scanning coaching); undefined clears it.
   * `warning` marks a problem the person must act on (the recovery strip).
   */
  status(
    text: Text | undefined,
    params?: Record<string, string | number>,
    tone?: 'info' | 'warning',
  ): void;
  hint(options: { icon: string; text: Text; gesture?: 'tap' | 'swipe-up' | 'drag' }): HintHandle;
  setContext(context: { stage: Stage; tracking: TrackingState }): void;
  /**
   * Along the bottom edge (default), or as a column on the side edge of the hand that
   * holds the gear, for landscape screens (UI-13).
   */
  setLayout(layout: BarLayout): void;
  layout(): BarLayout;
  /**
   * Space the bar takes at each screen edge, in CSS px: arrows and labels in the scene
   * keep out of it (UI-09). Cached; refreshed when the bar changes size or place.
   */
  insets(): Insets;
  show(): void;
  hide(): void;
  dispose(): void;
}

export interface BarOptions {
  i18n: Translator;
  /** A touch on any control: arms the placement guard. */
  onControlTouch: (nowMs: number) => void;
  /** Number of open levels changed: levels capture taps (no placement while open). */
  onDepthChange: (depth: number) => void;
  /** Diagnostics: root presses, levels opened and closed, confirmation results, notices. */
  onEvent?: (type: string, data: Record<string, unknown>) => void;
  /** The space the bar takes changed (a level opened, the layout or the hand changed). */
  onInsets?: (insets: Insets) => void;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

export function createBar(overlay: HTMLElement, options: BarOptions): Bar {
  const { i18n } = options;
  const tr = (text: Text | undefined, params?: Record<string, string | number>): string =>
    text === undefined ? '' : typeof text === 'function' ? text() : i18n.t(text, params);

  const root = el('div', 'hk-ui');
  root.hidden = true;
  const dock = el('div', 'hk-dock');
  const hintLine = el('p', 'hk-hint');
  hintLine.hidden = true;
  const line = el('p', 'hk-line');
  line.setAttribute('role', 'status');
  line.setAttribute('aria-live', 'polite');
  const levelView = el('section', 'hk-level');
  levelView.hidden = true;
  const crumbs = el('div', 'hk-level__crumbs');
  const backButton = el('button', 'hk-button hk-button--icon hk-level__back');
  backButton.type = 'button';
  backButton.textContent = '‹';
  const crumbText = el('span', 'hk-level__path');
  crumbs.append(backButton, crumbText);
  const levelRow = el('div', 'hk-row');
  levelView.append(crumbs, levelRow);
  const rootRow = el('div', 'hk-row hk-row--root');
  const rowsMain = el('div', 'hk-rows__main');
  rowsMain.append(levelView, rootRow);
  const pinSlot = el('div', 'hk-pin');
  pinSlot.hidden = true;
  const rows = el('div', 'hk-rows');
  rows.append(rowsMain, pinSlot);
  // The settings column unfolds above the gear, over the scene's lower corner (UI-12).
  const column = el('div', 'hk-settings');
  column.id = 'hk-settings';
  column.hidden = true;
  column.setAttribute('role', 'group');
  dock.append(column, hintLine, line, rows);
  root.append(dock);
  overlay.appendChild(root);

  // A touch on a control must not also place content in the scene (UI-10).
  const isControl = (target: EventTarget | null): boolean =>
    target instanceof Element &&
    target.closest('button, input, select, a, [data-hk-control]') !== null;
  const onBeforeSelect = (e: Event): void => {
    // While the settings column is open, a touch on the scene only closes it.
    if (
      settingsOpen ||
      isControl(e.target) ||
      (e.target instanceof Element && dock.contains(e.target))
    )
      e.preventDefault();
  };
  const onPointerDown = (e: PointerEvent): void => {
    if (isControl(e.target)) options.onControlTouch(performance.now());
    const inside =
      e.target instanceof Element &&
      (column.contains(e.target) || e.target.closest('[data-hk-button="hk-settings"]') !== null);
    if (settingsOpen && !inside) {
      // The closing touch must not place content either.
      options.onControlTouch(performance.now());
      setSettingsOpen(false);
    }
  };
  overlay.addEventListener('beforexrselect', onBeforeSelect);
  // On the document: in the 3D view the canvas is outside the overlay, and a touch there
  // must close the settings column too.
  document.addEventListener('pointerdown', onPointerDown, { capture: true });

  let stack: LevelStack = EMPTY_STACK;
  const levels = new Map<string, Level>();
  const buttons: RootButton[] = [];
  const pins: PinnedButton[] = [];
  let context: { stage: Stage; tracking: TrackingState } = {
    stage: 'intro',
    tracking: 'initializing',
  };
  let statusText:
    { text: Text; params: Record<string, string | number>; tone: 'info' | 'warning' } | undefined;
  let noticeText: string | undefined;
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  let activeHint: { icon: string; text: Text; gesture: string } | undefined;
  let confirmCount = 0;
  const settingItems: SettingItem[] = [];
  let settingsOpen = false;
  let hand: Hand = 'right';
  let layout: BarLayout = 'bottom';
  let insets: Insets = { top: 0, right: 0, bottom: 120, left: 0 };
  /** Reads the bar's place on the screen (only on changes, never per frame). */
  const measureInsets = (): void => {
    const none = { top: 0, right: 0, bottom: 0, left: 0 };
    let next: Insets;
    if (root.hidden) next = { ...none, bottom: 120 };
    else if (layout === 'bottom') next = { ...none, bottom: dock.offsetHeight || 120 };
    else {
      const r = rows.getBoundingClientRect();
      // The settings column lines up beside the bar's column (UI-12, UI-13).
      root.style.setProperty('--hk-side-w', `${Math.round(r.width)}px`);
      next =
        hand === 'left'
          ? { ...none, left: Math.round(r.right), bottom: SIDE_LINE_RESERVE_PX }
          : {
              ...none,
              right: Math.round(window.innerWidth - r.left),
              bottom: SIDE_LINE_RESERVE_PX,
            };
    }
    const same =
      next.top === insets.top &&
      next.right === insets.right &&
      next.bottom === insets.bottom &&
      next.left === insets.left;
    insets = next;
    if (!same) options.onInsets?.(insets);
  };
  const sizeObserver =
    typeof ResizeObserver === 'function' ? new ResizeObserver(() => measureInsets()) : undefined;
  sizeObserver?.observe(dock);
  sizeObserver?.observe(rows);
  /** Open levels and the settings column both capture taps on the scene. */
  const captureDepth = (): number => stack.length + (settingsOpen ? 1 : 0);
  const setSettingsOpen = (open: boolean): void => {
    if (open === settingsOpen) return;
    settingsOpen = open;
    emit(open ? 'ui-open' : 'ui-close', { level: 'hk-settings', depth: captureDepth() });
    options.onDepthChange(captureDepth());
    paintSettings();
  };
  const visibleSettings = (): SettingItem[] =>
    settingItems
      .filter(
        (s) =>
          isPhaseVisible(s.phase ?? 'session', context.stage, context.tracking) &&
          !(s.hidden?.() ?? false),
      )
      .sort((a, b) => (a.order ?? 50) - (b.order ?? 50));

  /** The level whose items the row shows now (undefined at the root). */
  let shownLevelId: string | undefined;
  /** Scrolls the row only as far as needed to show its chosen option whole. */
  const revealChosen = (row: HTMLElement): void => {
    const chosen = row.querySelector('[aria-checked="true"]');
    if (!(chosen instanceof HTMLElement)) return;
    const r = row.getBoundingClientRect();
    const c = chosen.getBoundingClientRect();
    if (layout === 'side') {
      if (c.bottom > r.bottom) row.scrollTop += c.bottom - r.bottom;
    } else if (c.right > r.right) row.scrollLeft += c.right - r.right;
  };
  /** The fade on the side that hides more items: across in the bottom bar, down in the column. */
  const updateFades = (row: HTMLElement): void => {
    const side = layout === 'side';
    const max = side ? row.scrollHeight - row.clientHeight : row.scrollWidth - row.clientWidth;
    const at = side ? row.scrollTop : row.scrollLeft;
    row.classList.toggle('hk-row--more-left', !side && at > 2);
    row.classList.toggle('hk-row--more-right', !side && at < max - 2);
    row.classList.toggle('hk-row--more-up', side && at > 2);
    row.classList.toggle('hk-row--more-down', side && at < max - 2);
  };
  for (const row of [rootRow, levelRow])
    row.addEventListener('scroll', () => updateFades(row), { passive: true });

  const makeButton = (
    label: string,
    icon: string | undefined,
    help: string,
    className = '',
  ): HTMLButtonElement => {
    const b = el('button', `hk-button ${className}`.trim());
    b.type = 'button';
    if (icon) {
      const i = el('span', 'hk-button__icon');
      i.setAttribute('aria-hidden', 'true');
      i.textContent = icon;
      b.append(i);
    }
    const t = el('span', 'hk-button__label');
    t.textContent = label;
    b.append(t);
    b.title = help || label;
    b.setAttribute('aria-label', help ? `${label}. ${help}` : label);
    return b;
  };

  const renderItem = (item: Item): HTMLElement | undefined => {
    if (item.hidden?.()) return undefined;
    if (item.type === 'node') return item.node;
    const label = tr(item.label);
    const help = tr(item.help);
    const disabled = item.disabled?.() ?? false;
    switch (item.type) {
      case 'button': {
        const b = makeButton(label, item.icon, help, item.danger ? 'hk-button--danger' : '');
        b.disabled = disabled;
        b.addEventListener('click', () => item.onPress());
        return b;
      }
      case 'toggle': {
        const checked = item.checked();
        const b = makeButton(label, checked ? '✓' : (item.icon ?? '○'), help, 'hk-button--toggle');
        b.setAttribute('aria-pressed', String(checked));
        b.disabled = disabled;
        b.addEventListener('click', () => {
          item.onToggle(!item.checked());
          paint();
        });
        return b;
      }
      case 'options': {
        const group = el('div', 'hk-options');
        group.setAttribute('role', 'radiogroup');
        group.setAttribute('aria-label', label);
        const current = item.value();
        for (const choice of item.choices) {
          const chosen = choice.value === current;
          const b = makeButton(
            tr(choice.label),
            chosen ? '●' : (choice.icon ?? '○'),
            '',
            'hk-button--choice',
          );
          b.setAttribute('role', 'radio');
          b.setAttribute('aria-checked', String(chosen));
          b.disabled = disabled;
          b.addEventListener('click', () => {
            item.onChoose(choice.value);
            paint();
          });
          group.append(b);
        }
        return group;
      }
      case 'slider': {
        const wrap = el('label', 'hk-slider');
        const name = el('span', 'hk-slider__label');
        const out = el('output', 'hk-slider__value');
        const input = el('input', 'hk-slider__input');
        input.type = 'range';
        input.min = String(item.min);
        input.max = String(item.max);
        input.step = String(item.step);
        input.value = String(item.value());
        input.disabled = disabled;
        input.setAttribute('aria-label', label);
        const show = (): void => {
          out.textContent = item.format ? item.format(Number(input.value)) : input.value;
        };
        name.textContent = label;
        show();
        input.addEventListener('input', () => {
          item.onInput(Number(input.value));
          show();
        });
        wrap.append(name, input, out);
        wrap.title = help || label;
        return wrap;
      }
      case 'submenu': {
        const value = item.valueLabel?.();
        const b = makeButton(
          value ? `${label}: ${value}` : label,
          item.icon,
          help,
          'hk-button--submenu',
        );
        const chevron = el('span', 'hk-button__chevron');
        chevron.setAttribute('aria-hidden', 'true');
        chevron.textContent = '›';
        b.append(chevron);
        b.disabled = disabled;
        b.addEventListener('click', () => api.menu.open(item.level()));
        return b;
      }
      case 'text': {
        const s = el('span', 'hk-text');
        s.textContent = label;
        return s;
      }
    }
  };

  /**
   * The column and the gear's state only. Opening or closing the column never rebuilds
   * the row: a touch that closes it may be landing on a root button (UI-12).
   */
  function paintSettings(): void {
    pinSlot
      .querySelector('[data-hk-button="hk-settings"]')
      ?.setAttribute('aria-expanded', String(settingsOpen));
    column.hidden = !settingsOpen;
    column.setAttribute('aria-label', i18n.t('viewer.settings.label'));
    column.classList.toggle('hk-settings--open', settingsOpen);
    if (!settingsOpen) {
      column.replaceChildren();
      return;
    }
    column.replaceChildren(
      ...visibleSettings().flatMap((s, i) => {
        const node = renderItem(s);
        if (!node) return [];
        const wrap = el('div', 'hk-settings__item');
        wrap.style.setProperty('--i', String(i));
        if (node instanceof HTMLButtonElement) node.dataset.hkButton = s.id;
        wrap.dataset.hkSetting = s.id;
        // A level opens in the bar: the column steps aside.
        if (s.type === 'submenu') node.addEventListener('click', () => setSettingsOpen(false));
        node.addEventListener('click', () => emit('ui-press', { button: s.id }));
        wrap.append(node);
        return [wrap];
      }),
    );
  }

  function paintLine(): void {
    const top = topLevel(stack);
    const level = top ? levels.get(top.id) : undefined;
    const text =
      noticeText ??
      (level ? tr(level.legend) : statusText ? tr(statusText.text, statusText.params) : '');
    line.textContent = text;
    line.hidden = text === '';
    line.classList.toggle('hk-line--notice', noticeText !== undefined);
    line.classList.toggle('hk-line--legend', noticeText === undefined && level !== undefined);
    line.classList.toggle(
      'hk-line--warning',
      noticeText === undefined && level === undefined && statusText?.tone === 'warning',
    );
  }

  function paint(): void {
    const lost = context.tracking === 'lost';
    root.dataset.tracking = context.tracking;
    const top = topLevel(stack);
    const level = top ? levels.get(top.id) : undefined;
    const levelVisible = level !== undefined && (!lost || level.viewer === true);

    levelView.hidden = !levelVisible;
    rootRow.hidden = levelVisible;
    if (!levelVisible) shownLevelId = undefined;
    root.classList.toggle('hk-ui--level', levelVisible);

    if (level && levelVisible) {
      const path = breadcrumbs(
        stack.map((l) => ({ ...l, title: tr(levels.get(l.id)?.title ?? l.title) })),
      );
      crumbText.textContent = path.join(' › ');
      backButton.hidden = level.noBack === true;
      backButton.setAttribute('aria-label', i18n.t('viewer.back.label'));
      backButton.title = i18n.t('viewer.back.label');
      const items = typeof level.items === 'function' ? level.items() : level.items;
      // A repaint of the same level keeps the row where it is: choosing an option at the
      // end of a long row must not hide it (FN-034). A new level starts at its beginning,
      // scrolled just enough to show the chosen option.
      const sameLevel = shownLevelId === level.id;
      const keepLeft = levelRow.scrollLeft;
      const keepTop = levelRow.scrollTop;
      levelRow.replaceChildren(
        ...items.map(renderItem).filter((n): n is HTMLElement => n !== undefined),
      );
      if (sameLevel) {
        levelRow.scrollLeft = keepLeft;
        levelRow.scrollTop = keepTop;
      } else {
        levelRow.scrollLeft = 0;
        levelRow.scrollTop = 0;
        revealChosen(levelRow);
      }
      shownLevelId = level.id;
      updateFades(levelRow);
    } else {
      rootRow.replaceChildren(
        ...buttons
          .filter(
            (b) =>
              isPhaseVisible(b.phase ?? 'experience', context.stage, context.tracking) &&
              !(b.hidden?.() ?? false),
          )
          .map((b) => {
            const node = makeButton(tr(b.label), b.icon, tr(b.help));
            node.dataset.hkButton = b.id;
            node.addEventListener('click', () => {
              emit('ui-press', { button: b.id });
              b.onPress();
            });
            return node;
          }),
      );
      updateFades(rootRow);
    }

    const pinned = pins.filter(
      (b) =>
        isPhaseVisible(b.phase ?? 'experience', context.stage, context.tracking) &&
        !(b.hidden?.() ?? false),
    );
    const pinnedNodes = pinned.map((b) => {
      const node = makeButton(tr(b.label), b.icon, tr(b.help), 'hk-button--pin');
      node.dataset.hkButton = b.id;
      if (b.pressed) node.setAttribute('aria-pressed', String(b.pressed()));
      node.addEventListener('click', () => {
        emit('ui-press', { button: b.id });
        b.onPress();
        paint();
      });
      return node;
    });

    // The gear (UI-12): only its icon; its name is spoken and shown as the tooltip.
    const settings = visibleSettings();
    if (settings.length === 0 && settingsOpen) {
      settingsOpen = false;
      options.onDepthChange(captureDepth());
    }
    if (settings.length > 0) {
      const gear = makeButton(
        i18n.t('viewer.settings.label'),
        '⚙',
        i18n.t('viewer.settings.hint'),
        'hk-button--pin hk-button--gear',
      );
      // The name stays as aria-label and tooltip; only the icon shows.
      gear.querySelector('.hk-button__label')?.remove();
      gear.dataset.hkButton = 'hk-settings';
      gear.setAttribute('aria-expanded', String(settingsOpen));
      gear.setAttribute('aria-controls', column.id);
      gear.addEventListener('click', () => {
        emit('ui-press', { button: 'hk-settings' });
        setSettingsOpen(!settingsOpen);
      });
      pinnedNodes.push(gear);
    }
    pinSlot.replaceChildren(...pinnedNodes);
    pinSlot.hidden = pinnedNodes.length === 0;
    paintSettings();

    const showHint = activeHint !== undefined && !levelVisible && !lost;
    hintLine.hidden = !showHint;
    if (showHint && activeHint) {
      hintLine.dataset.gesture = activeHint.gesture;
      hintLine.textContent = `${activeHint.icon} ${tr(activeHint.text)}`;
    }
    paintLine();
  }

  const emit = (type: string, data: Record<string, unknown>): void => options.onEvent?.(type, data);

  function setStack(next: LevelStack): void {
    const closed = closedIds(stack, next);
    const depthBefore = stack.length;
    stack = next;
    for (const id of closed) {
      const level = levels.get(id);
      levels.delete(id);
      emit('ui-close', { level: id, depth: stack.length });
      level?.onClose?.();
    }
    if (depthBefore !== stack.length) options.onDepthChange(captureDepth());
    paint();
  }

  backButton.addEventListener('click', () => api.menu.back());
  const unsubscribe = i18n.onChange(() => paint());
  const onResize = (): void => {
    updateFades(rootRow);
    updateFades(levelRow);
    measureInsets();
  };
  window.addEventListener('resize', onResize);

  const api: Bar = {
    root,
    button(button) {
      buttons.push(button);
      paint();
      return () => {
        const i = buttons.indexOf(button);
        if (i >= 0) buttons.splice(i, 1);
        paint();
      };
    },
    pin(button) {
      pins.push(button);
      paint();
      return () => {
        const i = pins.indexOf(button);
        if (i >= 0) pins.splice(i, 1);
        paint();
      };
    },
    settings: {
      add(item) {
        settingItems.push(item);
        paint();
        return () => {
          const i = settingItems.indexOf(item);
          if (i >= 0) settingItems.splice(i, 1);
          paint();
        };
      },
      open: () => setSettingsOpen(true),
      close: () => setSettingsOpen(false),
      isOpen: () => settingsOpen,
      setHand(next) {
        hand = next;
        root.classList.toggle('hk-ui--left', hand === 'left');
        paint();
        // In the side layout the whole column changes edge.
        measureInsets();
      },
      hand: () => hand,
    },
    menu: {
      open(level) {
        const entry = {
          id: level.id,
          title: typeof level.title === 'string' ? level.title : level.id,
          ...(level.root ? { root: true } : {}),
          ...(level.noBack ? { noBack: true } : {}),
        };
        const next = openLevel(stack, entry);
        // Replacing a level with the same id closes the old one first.
        const replaced = stack.some((l) => l.id === level.id);
        if (replaced) {
          const old = levels.get(level.id);
          levels.delete(level.id);
          old?.onClose?.();
        }
        levels.set(level.id, level);
        emit('ui-open', { level: level.id, depth: next.length });
        setStack(next);
      },
      back() {
        const top = topLevel(stack);
        if (!top) return;
        const handled = levels.get(top.id)?.onBack?.() ?? false;
        setStack(backLevel(stack, handled));
      },
      close(id) {
        setStack(closeLevel(stack, id));
      },
      closeAll() {
        setStack(EMPTY_STACK);
      },
      refresh() {
        paint();
      },
      refreshLine() {
        paintLine();
      },
      isOpen(id) {
        return id === undefined ? stack.length > 0 : stack.some((l) => l.id === id);
      },
      get depth() {
        return stack.length;
      },
    },
    confirm(o) {
      confirmCount += 1;
      const id = `hk-confirm-${confirmCount}`;
      return new Promise<boolean>((resolve) => {
        const result = once<boolean>((value) => {
          emit('ui-confirm', { level: id, result: value });
          resolve(value);
        });
        api.menu.open({
          id,
          title: o.title,
          legend: o.text,
          viewer: true,
          items: [
            {
              type: 'button',
              label: 'viewer.cancel.label',
              icon: '↩',
              onPress: () => api.menu.close(id),
            },
            {
              type: 'button',
              label: o.action,
              icon: o.icon ?? '⚠',
              danger: true,
              onPress: () => {
                result.settle(true);
                api.menu.close(id);
              },
            },
          ],
          // Back, Cancel, replacement or the session ending: all resolve false.
          onClose: () => result.settle(false),
        });
      });
    },
    notice(text, params, durationMs = 4000) {
      noticeText = tr(text, params);
      emit('ui-notice', { text: noticeText, durationMs });
      paintLine();
      if (noticeTimer) clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => {
        noticeText = undefined;
        paintLine();
      }, durationMs);
    },
    status(text, params = {}, tone = 'info') {
      const next = text === undefined ? undefined : { text, params, tone };
      const same =
        next?.text === statusText?.text &&
        next?.tone === statusText?.tone &&
        JSON.stringify(next?.params) === JSON.stringify(statusText?.params);
      if (same) return;
      statusText = next;
      paintLine();
    },
    hint(h) {
      const entry = { icon: h.icon, text: h.text, gesture: h.gesture ?? 'tap' };
      return {
        show() {
          activeHint = entry;
          paint();
        },
        hide() {
          if (activeHint === entry) activeHint = undefined;
          paint();
        },
      };
    },
    setContext(next) {
      if (next.stage === context.stage && next.tracking === context.tracking) return;
      context = next;
      paint();
    },
    setLayout(next) {
      if (next === layout) return;
      layout = next;
      root.classList.toggle('hk-ui--side', layout === 'side');
      emit('ui-layout', { layout });
      paint();
      measureInsets();
    },
    layout: () => layout,
    insets: () => insets,
    show() {
      root.hidden = false;
      paint();
      measureInsets();
    },
    hide() {
      root.hidden = true;
    },
    dispose() {
      unsubscribe();
      sizeObserver?.disconnect();
      window.removeEventListener('resize', onResize);
      if (noticeTimer) clearTimeout(noticeTimer);
      overlay.removeEventListener('beforexrselect', onBeforeSelect);
      document.removeEventListener('pointerdown', onPointerDown, { capture: true });
      root.remove();
    },
  };
  return api;
}
