/**
 * The spaces module (Task 9, requirements 3.1 to 3.7): marks that survive the
 * session. The person aims at two fixed points they can find again (A, then B:
 * any surface, any recognisable detail such as a corner) and presses "Here" for
 * each; the marks are saved in the frame they define. In a later session the
 * same two points put every mark back, with a check that they are the same
 * points and the expected error at the farthest mark. Returning, the line says
 * what each point lay on, a pin marks point 1 and a ring shows where point 2
 * must be (FN-022).
 *
 *   const marks = createMarksModule({ kinds });
 *   const space = createSpacesModule({ id: 'home', marks });
 *   createARApp({ ..., modules: [marks, space] });
 */
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineLoop,
} from 'three';
import type { ARAppContext, CandidateInfo, ViewerModule } from '../app.ts';
import type { Vec3 } from '../geometry.ts';
import {
  frameFromPoints,
  fromWorldFrame,
  nearMiss,
  pairMatches,
  returnErrorM,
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
  /**
   * i18n keys naming reference points A and B. The default asks for any fixed detail
   * ("a corner or another fixed detail"); an app that knows the place can be specific
   * ("the left corner of the counter"). Never name a surface the person may not have.
   */
  points?: readonly [string, string];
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
export const DEFAULT_POINTS: readonly [string, string] = [
  'viewer.space.pointA.legend',
  'viewer.space.pointB.legend',
];
/** Presses of "Aquí" closer together than this are one press (a double tap, FN-028). */
const HERE_REPEAT_MS = 700;
/** A second point this close to the first is the first one again. */
const SAME_POINT_M = 0.1;
/** Segments of the ring that shows where point 2 must be. */
const RING_SEGMENTS = 96;
type PointSurface = NonNullable<CandidateInfo['surface']>;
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
  const points = options.points ?? DEFAULT_POINTS;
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
  /** A second press this soon after the first is a double tap, not a point (FN-028). */
  let lastHereMs = -Infinity;
  let surfaceAtTaps: (PointSurface | undefined)[] = [];

  // The guide: a pin at point 1 once tapped, and, returning, the ring at the saved
  // distance from it, at point 2's saved height when both heights are known.
  const guide = new Group();
  guide.name = 'hk-space-guide';
  guide.visible = false;
  const guideMaterial = new LineBasicMaterial({
    color: new Color('#ffffff'),
    transparent: true,
    opacity: 0.85,
    depthTest: false,
  });
  const circle = (radiusM: number): BufferGeometry => {
    const pts: number[] = [];
    for (let i = 0; i < RING_SEGMENTS; i += 1) {
      const a = (i / RING_SEGMENTS) * Math.PI * 2;
      pts.push(Math.cos(a) * radiusM, 0, Math.sin(a) * radiusM);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pts, 3));
    return g;
  };
  const pin = new LineLoop(circle(0.04), guideMaterial);
  const ring = new LineLoop(circle(1), guideMaterial);
  pin.renderOrder = ring.renderOrder = 998;
  guide.add(pin, ring);
  const showGuide = (mode: 'defining' | 'returning'): void => {
    const first = taps[0];
    if (!first || taps.length !== 1) {
      guide.visible = false;
      return;
    }
    guide.visible = true;
    pin.position.set(first[0], first[1] + 0.005, first[2]);
    ring.visible = mode === 'returning' && saved !== undefined;
    if (!ring.visible || !saved) return;
    const dy = saved.heightsM ? saved.heightsM[1] - saved.heightsM[0] : 0;
    ring.position.set(first[0], first[1] + dy + 0.005, first[2]);
    ring.scale.setScalar(saved.separationM);
  };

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
  const write = (
    separationM: number,
    heightsM?: [number, number],
    pointSurfaces?: [PointSurface, PointSurface],
  ): void => {
    const space: SavedSpace = {
      version: 1,
      appId: ctx?.manifest.id ?? 'app',
      id: options.id,
      separationM,
      ...(heightsM ? { heightsM } : saved?.heightsM ? { heightsM: saved.heightsM } : {}),
      ...(pointSurfaces
        ? { pointSurfaces }
        : saved?.pointSurfaces
          ? { pointSurfaces: saved.pointSurfaces }
          : {}),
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
    const sa = surfaceAtTaps[0];
    const sb = surfaceAtTaps[1];
    write(separationM, heights, sa && sb ? [sa, sb] : undefined);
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
    // A pair accepted with a difference counts it in the error (FN-029).
    const cm = Math.round(
      returnErrorM(farthestM(), saved.separationM, (lastMismatchCm ?? 0) / 100) * 100,
    );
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
    surfaceAtTaps = [];
    guide.visible = false;
    state = mode;
    c.setAiming(SPACES_MODULE_ID, true, options.surface ?? 'horizontal');
    c.ui.menu.open({
      id: POINTS_ID,
      title: mode === 'defining' ? 'viewer.space.save.label' : 'viewer.space.return.label',
      legend: () => pointLegend(c, mode),
      items: () => [
        {
          type: 'button',
          label: 'viewer.space.here.label',
          icon: taps.length === 0 ? '①' : '②',
          onPress: () => {
            const now = performance.now();
            if (now - lastHereMs < HERE_REPEAT_MS) return;
            lastHereMs = now;
            const t = c.candidate();
            if (!t || t.far) {
              c.ui.notice('viewer.marks.noTarget.toast');
              return;
            }
            // Still on point 1: the person has not moved the ring yet; say what to do.
            const first = taps[0];
            if (first && taps.length === 1 && separationM(first, t.position) < SAME_POINT_M) {
              c.ui.notice('viewer.space.movePoint.toast');
              return;
            }
            taps.push(t.position);
            floorAtTaps.push(c.floorY());
            surfaceAtTaps.push(t.surface);
            showGuide(mode);
            if (taps.length < 2) {
              c.ui.menu.refresh();
              return;
            }
            const [a, b] = taps as [Vec3, Vec3];
            const f = frameFromPoints(a, b);
            if ('error' in f) {
              taps = [a];
              floorAtTaps = floorAtTaps.slice(0, 1);
              surfaceAtTaps = surfaceAtTaps.slice(0, 1);
              showGuide(mode);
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
            // Not the same two points: say so (3.4). A near miss is most likely the same
            // points aimed less precisely: "use anyway" first, with the difference in the
            // line (FN-027). A larger difference means other points: the marks would land
            // in the wrong places, so only tapping again is offered (FN-029: 2.1 m off).
            c.events.push('space-mismatch', { savedM: saved.separationM, nowM: f.separationM });
            const savedS = saved.separationM.toFixed(2);
            const nowS = f.separationM.toFixed(2);
            const near = nearMiss(saved.separationM, f.separationM);
            const diffCm = Math.round(Math.abs(f.separationM - saved.separationM) * 100);
            const retry = {
              type: 'button' as const,
              label: 'viewer.space.retry.label',
              icon: '↺',
              onPress: () => {
                c.ui.menu.close(MISMATCH_ID);
                askPoints('returning');
              },
            };
            const accept = {
              type: 'button' as const,
              label: 'viewer.space.accept.label',
              icon: '✓',
              onPress: () => {
                c.ui.menu.close(MISMATCH_ID);
                applyReturn(f.frame);
              },
            };
            c.ui.menu.open({
              id: MISMATCH_ID,
              title: near ? 'viewer.space.nearMiss.title' : 'viewer.space.mismatch.title',
              legend: () =>
                near
                  ? c.i18n.t('viewer.space.nearMiss.legend', { cm: diffCm })
                  : c.i18n.t('viewer.space.mismatch.legend', { saved: savedS, now: nowS }),
              items: near ? [accept, retry] : [retry],
              onClose: () => {
                if (state === 'returning') state = saved ? 'saved' : 'none';
              },
            });
          },
        },
      ],
      onClose: () => {
        c.setAiming(SPACES_MODULE_ID, false);
        guide.visible = false;
        if ((state === 'defining' || state === 'returning') && taps.length < 2)
          state = aligned ? 'aligned' : saved ? 'saved' : 'none';
      },
    });
  };

  /**
   * The line while aiming. Defining: which point, what the reticle is on, and what to
   * choose. Returning: what the point lay on when saved, then, after point 1, both
   * distances live (FN-021: people did not remember the points).
   */
  const pointLegend = (c: ARAppContext, mode: 'defining' | 'returning'): string => {
    const n = taps.length + 1;
    const i = Math.min(1, taps.length);
    const first = taps[0];
    const t = c.candidate();
    const name = (k: PointSurface): string => c.i18n.t(`viewer.surface.${k}.label`);
    if (mode === 'returning' && saved) {
      if (first && taps.length === 1 && t && !t.far)
        return c.i18n.t('viewer.space.point2.legend', {
          now: separationM(first, t.position).toFixed(2),
          saved: saved.separationM.toFixed(2),
        });
      const k = saved.pointSurfaces?.[i];
      const h = saved.heightsM?.[i];
      // The ring is on a surface: is it the kind the point was on? Returning, the table
      // may not be detected yet in the new session (FN-026): say so instead of guessing.
      if (k && t && !t.far)
        return t.surface === k
          ? c.i18n.t('viewer.space.returnOn.legend', { n, surface: name(k) })
          : c.i18n.t('viewer.space.notYet.legend', { n, surface: name(k) });
      if (k && k !== 'floor' && h !== undefined)
        return c.i18n.t('viewer.space.wasOnHeight.legend', {
          n,
          surface: name(k),
          cm: Math.round(h * 100),
        });
      if (k) return c.i18n.t('viewer.space.wasOn.legend', { n, surface: name(k) });
    }
    const hint = c.i18n.t(points[i] ?? points[0]);
    if (t?.surface && !t.far)
      return c.i18n.t('viewer.space.pointOn.legend', { n, surface: name(t.surface), hint });
    return c.i18n.t('viewer.space.point.legend', { n, hint });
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
          onPress: () => {
            if (aligned && saved) {
              write(saved.separationM);
              c.ui.notice('viewer.space.saved.toast', { n: marks.list().length });
              return;
            }
            const define = (): void => {
              askPoints('defining');
              // What makes a good point, once, while the person looks for the first one.
              c.ui.notice('viewer.space.choose.toast', {}, 6000);
            };
            if (!saved) {
              define();
              return;
            }
            // A saved place is replaced only after a question: it holds marks (UI-06, FN-027).
            const count = saved.marks.length;
            void c.ui
              .confirm({
                title: 'viewer.confirm.replaceSpace.title',
                text: () => c.i18n.t('viewer.confirm.replaceSpace.legend', { n: count }),
                action: 'viewer.space.replace.label',
                icon: '💾',
              })
              .then((yes) => {
                if (yes) define();
              });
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
      c.scene.add(guide);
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
      // The line names the surface under the reticle and the live distance: keep it fresh.
      if (c.ui.menu.isOpen(POINTS_ID) && f.timeMs - lastLegendMs > 300) {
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
      guide.visible = false;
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
