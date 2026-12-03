/**
 * The marks module (Task 9, requirements 2.1 to 2.7): the person aims with the
 * reticle and tags what is there with a kind the app defines. Marks are pins
 * in their kind's colour; the nearest carry a one-line label. The bar holds the
 * whole tool: one button per kind, Undo and Delete all (UI-01, UI-06).
 *
 *   const marks = createMarksModule({ kinds: [{ id: 'exit', label: 'app.exit.label', icon: '🚪', colour: '#69f0ae' }] });
 *   createARApp({ ..., modules: [marks] });
 */
import {
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import type { ARAppContext, ViewerModule } from '../app.ts';
import type { Vec3 } from '../geometry.ts';
import { createSurfaceChips, type ChipItem, type SurfaceChips } from '../ui/surface-chips.ts';
import { fromWorldFrame, toWorldFrame, WORLD_FRAME, type Frame } from './align.ts';
import { farWords } from './far.ts';
import {
  addMark,
  clearMarks,
  countByKind,
  EMPTY_MARKS,
  MARKS,
  removeMark,
  restoreMarks,
  undoMark,
  type Mark,
  type MarkList,
} from './marks.ts';

export interface MarkKind {
  id: string;
  /** i18n key of the kind's name ("Window"). */
  label: string;
  icon: string;
  /** CSS colour of the pin and the label's edge. */
  colour: string;
}

export interface MarksModuleOptions {
  kinds: readonly MarkKind[];
  /** At most this many marks (default 200). */
  max?: number;
  /** Which surfaces marks may go on while the tool is open (default any). */
  surface?: 'horizontal' | 'vertical' | 'any';
}

export interface MarksModule extends ViewerModule {
  /** Adds a mark of `kind` at the reticle; returns it, or why not. */
  add(kind: string): Mark | 'no-target' | 'full' | 'unknown-kind';
  undo(): Mark | undefined;
  remove(id: string): void;
  /** Deletes every mark without asking (the bar's Delete all asks first). */
  clear(): void;
  list(): readonly Mark[];
  /** World position of a mark in this session. */
  worldOf(mark: Mark): Vec3;
  /** The frame marks are kept in; changing it moves no mark in the frame. */
  frame(): Frame;
  setFrame(frame: Frame): void;
  /** Replaces all marks (for example from a saved space), in the current frame. */
  restore(marks: readonly Mark[]): void;
  onChange(cb: (marks: readonly Mark[]) => void): () => void;
}

export const MARKS_MODULE_ID = 'marks';
const LEVEL_ID = 'hk-marks';
const PIN_STEM_M = 0.1;
const MAX_LABELS = 6;

export function createMarksModule(options: MarksModuleOptions): MarksModule {
  if (options.kinds.length === 0 || options.kinds.length > MARKS.maxKinds)
    throw new Error(
      `createMarksModule: between 1 and ${MARKS.maxKinds} kinds, got ${options.kinds.length}.`,
    );
  const max = options.max ?? MARKS.max;
  const kinds = new Map(options.kinds.map((k) => [k.id, k]));
  let ctx: ARAppContext | undefined;
  let list: MarkList = EMPTY_MARKS;
  let frame: Frame = WORLD_FRAME;
  let chips: SurfaceChips | undefined;
  const root = new Group();
  root.name = 'hk-marks';
  const pins = new Map<string, Group>();
  const listeners = new Set<(marks: readonly Mark[]) => void>();
  let lastLegendMs = 0;
  const stemGeometry = new CylinderGeometry(0.004, 0.004, PIN_STEM_M, 8).translate(
    0,
    PIN_STEM_M / 2,
    0,
  );
  const headGeometry = new SphereGeometry(0.018, 16, 12);
  const materials = new Map<string, MeshStandardMaterial>();
  const material = (k: MarkKind): MeshStandardMaterial => {
    let m = materials.get(k.id);
    if (!m) {
      m = new MeshStandardMaterial({ color: new Color(k.colour), roughness: 0.5 });
      materials.set(k.id, m);
    }
    return m;
  };

  const changed = (): void => {
    rebuildPins();
    ctx?.ui.menu.refresh();
    for (const cb of listeners) cb(list.marks);
  };

  const worldOf = (m: Mark): Vec3 => toWorldFrame(frame, m.p);

  function rebuildPins(): void {
    const keep = new Set(list.marks.map((m) => m.id));
    for (const [id, g] of pins) {
      if (keep.has(id)) continue;
      root.remove(g);
      pins.delete(id);
    }
    for (const m of list.marks) {
      const k = kinds.get(m.kind);
      if (!k) continue;
      let g = pins.get(m.id);
      if (!g) {
        g = new Group();
        g.name = `hk-mark-${m.id}`;
        const mat = material(k);
        const head = new Mesh(headGeometry, mat);
        if (m.orientation === 'horizontal') {
          head.position.y = PIN_STEM_M;
          g.add(new Mesh(stemGeometry, mat));
        }
        g.add(head);
        root.add(g);
        pins.set(m.id, g);
      }
      const w = worldOf(m);
      g.position.set(w[0], w[1], w[2]);
    }
  }

  const name = (k: MarkKind): string => `${k.icon} ${ctx?.i18n.t(k.label) ?? k.id}`;

  const openLevel = (): void => {
    const c = ctx;
    if (!c) return;
    c.setAiming(MARKS_MODULE_ID, true, options.surface ?? 'any');
    c.ui.menu.open({
      id: LEVEL_ID,
      title: 'viewer.marks.title',
      legend: () => {
        const t = c.candidate();
        return t?.far && t.uncertaintyM !== undefined
          ? c.i18n.t(
              'viewer.marks.far.legend',
              farWords({ distanceM: t.distanceM, uncertaintyM: t.uncertaintyM }),
            )
          : c.i18n.t('viewer.marks.legend');
      },
      items: () => [
        ...options.kinds.map((k) => ({
          type: 'button' as const,
          label: () => c.i18n.t(k.label),
          icon: k.icon,
          onPress: () => {
            const r = module.add(k.id);
            if (r === 'no-target') c.ui.notice('viewer.marks.noTarget.toast');
            else if (r === 'full') c.ui.notice('viewer.marks.full.toast', { n: max });
            else if (typeof r === 'object')
              c.ui.notice('viewer.marks.added.toast', { kind: name(k) });
          },
        })),
        {
          type: 'button' as const,
          label: 'viewer.marks.undo.label',
          icon: '↶',
          disabled: () => list.marks.length === 0,
          onPress: () => {
            const m = module.undo();
            const k = m ? kinds.get(m.kind) : undefined;
            if (k) c.ui.notice('viewer.marks.undone.toast', { kind: name(k) });
          },
        },
        {
          type: 'button' as const,
          label: 'viewer.marks.clear.label',
          icon: '🗑',
          danger: true,
          disabled: () => list.marks.length === 0,
          onPress: () => {
            const n = list.marks.length;
            void c.ui
              .confirm({
                title: 'viewer.confirm.clearMarks.title',
                text: () => c.i18n.t('viewer.confirm.clearMarks.legend', { n }),
                action: 'viewer.marks.clear.label',
                icon: '🗑',
              })
              .then((yes) => {
                if (!yes) return;
                module.clear();
                c.ui.notice('viewer.marks.cleared.toast');
              });
          },
        },
      ],
      onClose: () => c.setAiming(MARKS_MODULE_ID, false),
    });
  };

  const module: MarksModule = {
    id: MARKS_MODULE_ID,
    setup(c) {
      ctx = c;
      c.scene.add(root);
      chips = createSurfaceChips(c.overlay);
      const dock = c.overlay.querySelector('.hk-dock');
      if (dock)
        new ResizeObserver(() =>
          chips?.setBottomInset(dock.getBoundingClientRect().height || 120),
        ).observe(dock);
      c.ui.button({
        id: LEVEL_ID,
        icon: '📍',
        label: () =>
          list.marks.length > 0
            ? `${c.i18n.t('viewer.marks.label')} · ${list.marks.length}`
            : c.i18n.t('viewer.marks.label'),
        phase: 'session',
        onPress: openLevel,
      });
    },
    onFrame(c, frameInfo) {
      root.visible = c.stage() !== 'intro';
      // The legend follows the reticle (far distance) without rebuilding the buttons.
      if (c.ui.menu.isOpen(LEVEL_ID) && frameInfo.timeMs - lastLegendMs > 300) {
        lastLegendMs = frameInfo.timeMs;
        c.ui.menu.refreshLine();
      }
      if (!chips) return;
      const cam = c.camera.getWorldPosition(new Vector3());
      // The nearest marks carry a label, like surface chips (TR-03); the rest are pins.
      const items: (ChipItem & { d: number })[] = [];
      for (const m of list.marks) {
        const k = kinds.get(m.kind);
        if (!k) continue;
        const w = worldOf(m);
        const top: Vec3 =
          m.orientation === 'horizontal' ? [w[0], w[1] + PIN_STEM_M + 0.04, w[2]] : w;
        items.push({
          key: m.id,
          kind: m.kind,
          colour: k.colour,
          doubt: false,
          text: name(k),
          world: top,
          d: Math.hypot(top[0] - cam.x, top[1] - cam.y, top[2] - cam.z),
        });
        // Far pins grow with distance so they stay visible.
        const g = pins.get(m.id);
        if (g)
          g.scale.setScalar(m.far ? Math.max(1, Math.hypot(w[0] - cam.x, w[2] - cam.z) / 1.5) : 1);
      }
      items.sort((a, b) => a.d - b.d);
      chips.update(c.camera, items.slice(0, MAX_LABELS), c.stage() !== 'intro');
    },
    onSessionEnd() {
      // This session's coordinates end with it: marks without a saved space are gone.
      list = EMPTY_MARKS;
      frame = WORLD_FRAME;
      changed();
    },
    telemetry() {
      return { count: list.marks.length, byKind: countByKind(list) };
    },
    add(kindId) {
      const c = ctx;
      const k = kinds.get(kindId);
      if (!k) return 'unknown-kind';
      const t = c?.candidate();
      if (!c || !t) return 'no-target';
      const r = addMark(
        list,
        {
          kind: k.id,
          p: fromWorldFrame(frame, t.position),
          orientation: t.orientation,
          far: t.far,
          atMs: Math.round(performance.now()),
        },
        max,
      );
      if ('error' in r) return 'full';
      list = r.list;
      c.events.push('mark-added', {
        id: r.mark.id,
        kind: k.id,
        far: t.far,
        surface: t.surface ?? null,
      });
      changed();
      return r.mark;
    },
    undo() {
      const r = undoMark(list);
      list = r.list;
      if (r.removed) {
        ctx?.events.push('mark-undone', { id: r.removed.id });
        changed();
      }
      return r.removed;
    },
    remove(id) {
      list = removeMark(list, id);
      ctx?.events.push('mark-removed', { id });
      changed();
    },
    clear() {
      const n = list.marks.length;
      list = clearMarks(list);
      ctx?.events.push('marks-cleared', { n });
      changed();
    },
    list: () => list.marks,
    worldOf,
    frame: () => frame,
    setFrame(next) {
      frame = next;
      changed();
    },
    restore(marks) {
      list = restoreMarks(marks.filter((m) => kinds.has(m.kind)));
      changed();
    },
    onChange(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    dispose() {
      chips?.dispose();
      root.removeFromParent();
      stemGeometry.dispose();
      headGeometry.dispose();
      for (const m of materials.values()) m.dispose();
    },
  };
  return module;
}
