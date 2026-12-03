/**
 * The spaces module (Task 9, requirements 3.1 to 3.6): marks that survive the
 * session. The person aims at two reference points the app names (A, then B)
 * and presses "Here" for each; the marks are saved in the frame they define.
 * In a later session the same two points put every mark back, with a check
 * that they are the same points and the expected error at the farthest mark.
 *
 *   const marks = createMarksModule({ kinds });
 *   const space = createSpacesModule({ id: 'home', marks, points: ['app.pointA.legend', 'app.pointB.legend'] });
 *   createARApp({ ..., modules: [marks, space] });
 */
import type { ARAppContext, ViewerModule } from '../app.ts';
import type { Vec3 } from '../geometry.ts';
import {
  expectedErrorM,
  frameFromPoints,
  fromWorldFrame,
  pairMatches,
  separationM,
  WORLD_FRAME,
  type Frame,
} from './align.ts';
import type { MarksModule } from './marks-module.ts';
import { parseSpace, spaceStorageKey, type SavedSpace } from './space-schema.ts';

export interface SpacesModuleOptions {
  /** Space id, unique within the app ("home", "classroom"). */
  id: string;
  marks: MarksModule;
  /** i18n keys naming reference points A and B ("a corner of the table"). */
  points: readonly [string, string];
  /** Surfaces the reference points may lie on (default horizontal). */
  surface?: 'horizontal' | 'vertical' | 'any';
  /** Where spaces are kept (default `localStorage`). */
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
}

export type SpaceState = 'none' | 'saved' | 'defining' | 'returning' | 'aligned';

export interface SpacesModule extends ViewerModule {
  state(): SpaceState;
  saved(): SavedSpace | undefined;
}

export const SPACES_MODULE_ID = 'spaces';
const LEVEL_ID = 'hk-space';
const POINTS_ID = 'hk-space-points';
const MISMATCH_ID = 'hk-space-mismatch';

function defaultStorage(): SpacesModuleOptions['storage'] {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

export function createSpacesModule(options: SpacesModuleOptions): SpacesModule {
  const { marks } = options;
  const storage = options.storage ?? defaultStorage();
  let ctx: ARAppContext | undefined;
  let state: SpaceState = 'none';
  let saved: SavedSpace | undefined;
  let aligned = false;
  let lastMismatchCm: number | undefined;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  let taps: Vec3[] = [];
  let lastLegendMs = 0;
  let floorAtTaps: (number | undefined)[] = [];

  const key = (): string => spaceStorageKey(ctx?.manifest.id ?? 'app', options.id);

  const load = (): void => {
    try {
      const raw = storage?.getItem(key());
      saved = raw ? parseSpace(JSON.parse(raw)) : undefined;
    } catch {
      saved = undefined;
    }
  };

  /** Saves the marks as they are now (in the space frame) with the reference data. */
  const write = (separationM: number, heightsM?: [number, number]): void => {
    const space: SavedSpace = {
      version: 1,
      appId: ctx?.manifest.id ?? 'app',
      id: options.id,
      separationM,
      ...(heightsM ? { heightsM } : saved?.heightsM ? { heightsM: saved.heightsM } : {}),
      marks: marks.list().map((m) => ({ ...m, p: [...m.p] as [number, number, number] })),
      savedAt: new Date().toISOString(),
    };
    saved = space;
    try {
      storage?.setItem(key(), JSON.stringify(space));
    } catch {
      // storage full or blocked: the space lives until the page closes
    }
  };

  /** The farthest mark from A, for the error line (3.5). */
  const farthestM = (): number =>
    marks.list().reduce((r, m) => Math.max(r, Math.hypot(m.p[0], m.p[2])), 0);

  const finishDefine = (a: Vec3, b: Vec3, frame: Frame, separationM: number): void => {
    const c = ctx;
    if (!c) return;
    // Marks made so far move into the new frame, where they stay put in the world.
    const converted = marks
      .list()
      .map((m) => ({ ...m, p: fromWorldFrame(frame, marks.worldOf(m)) }));
    marks.setFrame(frame);
    marks.restore(converted);
    const fa = floorAtTaps[0];
    const fb = floorAtTaps[1];
    const heights: [number, number] | undefined =
      fa !== undefined && fb !== undefined ? [a[1] - fa, b[1] - fb] : undefined;
    write(separationM, heights);
    aligned = true;
    state = 'aligned';
    c.events.push('space-saved', { id: options.id, marks: marks.list().length, separationM });
    // Done: back to the root row.
    c.ui.menu.close(LEVEL_ID);
    c.ui.notice('viewer.space.saved.toast', { n: marks.list().length });
  };

  const applyReturn = (frame: Frame): void => {
    const c = ctx;
    if (!c || !saved) return;
    marks.setFrame(frame);
    marks.restore(saved.marks);
    aligned = true;
    state = 'aligned';
    const cm = Math.round(expectedErrorM(farthestM(), saved.separationM) * 100);
    c.events.push('space-aligned', {
      id: options.id,
      marks: saved.marks.length,
      mismatchCm: lastMismatchCm ?? null,
      expectedErrorCm: cm,
    });
    c.ui.menu.close(LEVEL_ID);
    c.ui.notice('viewer.space.aligned.toast', { cm });
  };

  const askPoints = (mode: 'defining' | 'returning'): void => {
    const c = ctx;
    if (!c) return;
    taps = [];
    floorAtTaps = [];
    state = mode;
    c.setAiming(SPACES_MODULE_ID, true, options.surface ?? 'horizontal');
    c.ui.menu.open({
      id: POINTS_ID,
      title: mode === 'defining' ? 'viewer.space.save.label' : 'viewer.space.return.label',
      legend: () => {
        // Returning, the second point is the one at the saved distance from the first:
        // the line shows both distances live (FN-021: people did not remember the points).
        const first = taps[0];
        const t = c.candidate();
        if (mode === 'returning' && saved && first && taps.length === 1 && t && !t.far)
          return c.i18n.t('viewer.space.point2.legend', {
            now: separationM(first, t.position).toFixed(2),
            saved: saved.separationM.toFixed(2),
          });
        return c.i18n.t('viewer.space.point.legend', {
          n: taps.length + 1,
          hint: c.i18n.t(options.points[Math.min(1, taps.length)] ?? options.points[0]),
        });
      },
      items: () => [
        {
          type: 'button',
          label: 'viewer.space.here.label',
          icon: taps.length === 0 ? '①' : '②',
          onPress: () => {
            const t = c.candidate();
            if (!t || t.far) {
              c.ui.notice('viewer.marks.noTarget.toast');
              return;
            }
            taps.push(t.position);
            floorAtTaps.push(c.floorY());
            if (taps.length < 2) {
              c.ui.menu.refresh();
              return;
            }
            const [a, b] = taps as [Vec3, Vec3];
            const f = frameFromPoints(a, b);
            if ('error' in f) {
              taps = [a];
              floorAtTaps = floorAtTaps.slice(0, 1);
              c.ui.notice('viewer.space.tooClose.toast');
              c.ui.menu.refresh();
              return;
            }
            c.ui.menu.close(POINTS_ID);
            if (mode === 'defining') {
              finishDefine(a, b, f.frame, f.separationM);
              return;
            }
            if (!saved) return;
            lastMismatchCm = Math.round((f.separationM - saved.separationM) * 100);
            if (pairMatches(saved.separationM, f.separationM)) {
              applyReturn(f.frame);
              return;
            }
            // Not the same two points, or tapped in the other order: say so (3.4).
            c.events.push('space-mismatch', { savedM: saved.separationM, nowM: f.separationM });
            const savedS = saved.separationM.toFixed(2);
            const nowS = f.separationM.toFixed(2);
            c.ui.menu.open({
              id: MISMATCH_ID,
              title: 'viewer.space.mismatch.title',
              legend: () => c.i18n.t('viewer.space.mismatch.legend', { saved: savedS, now: nowS }),
              items: [
                {
                  type: 'button',
                  label: 'viewer.space.retry.label',
                  icon: '↺',
                  onPress: () => {
                    c.ui.menu.close(MISMATCH_ID);
                    askPoints('returning');
                  },
                },
                {
                  type: 'button',
                  label: 'viewer.space.accept.label',
                  icon: '✓',
                  onPress: () => {
                    c.ui.menu.close(MISMATCH_ID);
                    applyReturn(f.frame);
                  },
                },
              ],
              onClose: () => {
                if (state === 'returning') state = saved ? 'saved' : 'none';
              },
            });
          },
        },
      ],
      onClose: () => {
        c.setAiming(SPACES_MODULE_ID, false);
        if ((state === 'defining' || state === 'returning') && taps.length < 2)
          state = aligned ? 'aligned' : saved ? 'saved' : 'none';
      },
    });
  };

  const openLevel = (): void => {
    const c = ctx;
    if (!c) return;
    c.ui.menu.open({
      id: LEVEL_ID,
      title: 'viewer.space.title',
      legend: 'viewer.space.legend',
      items: () => [
        {
          type: 'button',
          label: 'viewer.space.return.label',
          icon: '⤾',
          hidden: () => !saved || aligned,
          onPress: () => askPoints('returning'),
        },
        {
          type: 'button',
          label: 'viewer.space.save.label',
          icon: '💾',
          hidden: () => !!saved && !aligned,
          onPress: () => {
            if (aligned && saved) {
              write(saved.separationM);
              c.ui.notice('viewer.space.saved.toast', { n: marks.list().length });
              return;
            }
            askPoints('defining');
          },
        },
        {
          type: 'button',
          label: 'viewer.space.forget.label',
          icon: '🗑',
          danger: true,
          hidden: () => !saved,
          onPress: () => {
            void c.ui
              .confirm({
                title: 'viewer.confirm.forgetSpace.title',
                text: 'viewer.confirm.forgetSpace.legend',
                action: 'viewer.space.forget.label',
                icon: '🗑',
              })
              .then((yes) => {
                if (!yes) return;
                try {
                  storage?.removeItem(key());
                } catch {
                  // nothing stored
                }
                saved = undefined;
                aligned = false;
                state = 'none';
                c.events.push('space-forgotten', { id: options.id });
                c.ui.notice('viewer.space.forgotten.toast');
              });
          },
        },
      ],
    });
  };

  const module: SpacesModule = {
    id: SPACES_MODULE_ID,
    requires: ['marks'],
    setup(c) {
      ctx = c;
      load();
      state = saved ? 'saved' : 'none';
      c.ui.button({
        id: LEVEL_ID,
        icon: '⌖',
        label: 'viewer.space.label',
        phase: 'session',
        onPress: openLevel,
      });
      // While aligned, every change to the marks is saved (3.6).
      marks.onChange(() => {
        if (!aligned || !saved) return;
        if (saveTimer) clearTimeout(saveTimer);
        const separationM = saved.separationM;
        saveTimer = setTimeout(() => write(separationM), 500);
      });
    },
    onFrame(c, f) {
      if (taps.length === 1 && c.ui.menu.isOpen(POINTS_ID) && f.timeMs - lastLegendMs > 300) {
        lastLegendMs = f.timeMs;
        c.ui.menu.refreshLine();
      }
    },
    onSessionStart() {
      load();
      aligned = false;
      state = saved ? 'saved' : 'none';
    },
    onSessionEnd() {
      if (saveTimer) clearTimeout(saveTimer);
      aligned = false;
      state = saved ? 'saved' : 'none';
      marks.setFrame(WORLD_FRAME);
    },
    telemetry() {
      return {
        state,
        saved: saved !== undefined,
        separationM: saved ? Math.round(saved.separationM * 100) / 100 : null,
        lastMismatchCm: lastMismatchCm ?? null,
        savedMarks: saved?.marks.length ?? 0,
      };
    },
    state: () => state,
    saved: () => saved,
  };
  return module;
}
