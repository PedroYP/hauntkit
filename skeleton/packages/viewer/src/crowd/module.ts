/**
 * The crowd module (Task 11, ADR-027): apps add crowds with a model, a formation and a
 * motion; the module keeps them within the quality tier's budget (CR-02) and moves them
 * every frame. When the tier drops and members that were shown disappear, the person is
 * told once ("nothing in silence").
 *
 *   const crowds = createCrowdModule();
 *   createARApp({ modules: [crowds], build(ctx) {
 *     crowds.add({ id: 'ghosts', source: model, formation: { kind: 'ring', count: 12, spacingM: 0.25 } });
 *   } });
 */
import { Vector3, type Object3D } from 'three';
import type { ARAppContext, ViewerModule } from '../app.ts';
import type { DeviceTier } from '../capabilities.ts';
import type { Vec3 } from '../geometry.ts';
import type { FrameInfo } from '../platform/adapter.ts';
import { crowdCounts } from './budget.ts';
import { buildCrowd, type Crowd } from './crowd.ts';
import { formation, type FormationSpec } from './formation.ts';
import type { CrowdMotion } from './motion.ts';

export const CROWD_MODULE_ID = 'crowds';

export interface CrowdSpec {
  /** Unique among this module's crowds; adding the same id again replaces the crowd. */
  id: string;
  /** The model each member copies (for an asset, one light level). */
  source: Object3D;
  formation: FormationSpec;
  motion?: CrowdMotion;
  /** The crowd's floor: it is added under this object (default: the app's content). */
  parent?: Object3D;
  /** The crowd's centre in the parent's coordinates (default: the origin). */
  at?: Vec3;
  /**
   * `parent` (default): members stand on the parent's y = 0 plane, for example the table
   * the content was placed on. `floor`: they stand on the floor the viewer knows, under
   * that centre, wherever the content is; until the floor is known they stand on the parent.
   */
  ground?: 'parent' | 'floor';
}

export interface CrowdHandle {
  readonly id: string;
  readonly crowd: Crowd;
  remove(): void;
}

export interface CrowdModule extends ViewerModule {
  add(spec: CrowdSpec): CrowdHandle;
  get(id: string): CrowdHandle | undefined;
  list(): CrowdHandle[];
}

export interface CrowdModuleOptions {
  /** Tell the person when the tier hides members they saw (default true). */
  announce?: boolean;
}

export function createCrowdModule(options: CrowdModuleOptions = {}): CrowdModule {
  const announce = options.announce ?? true;
  let ctx: ARAppContext | undefined;
  const crowds = new Map<string, Crowd>();
  /** Crowds that stand on the floor, with their centre in the parent's coordinates. */
  const onFloor = new Map<string, Vec3>();
  let tier: DeviceTier | undefined;
  const v = new Vector3();

  /** Members per crowd for this tier, in the order the crowds were added. */
  const recount = (reason: 'add' | 'tier'): void => {
    if (!ctx) return;
    const now = ctx.tier();
    tier = now;
    const list = [...crowds.entries()];
    const counts = crowdCounts(
      list.map(([, c]) => ({ requested: c.capacity, triangles: c.trianglesPerMember })),
      now,
    );
    let hidden = 0;
    list.forEach(([id, c], i) => {
      const n = counts[i] ?? 0;
      const before = c.shown();
      c.show(n);
      if (n !== before || reason === 'add')
        ctx?.events.push('crowd-size', { id, requested: c.capacity, shown: n, tier: now });
      if (reason === 'tier' && n < before) hidden += before - n;
    });
    if (hidden > 0 && announce && ctx.stage() === 'experience')
      ctx.ui.notice('viewer.crowd.fewer.toast');
  };

  const remove = (id: string): void => {
    const c = crowds.get(id);
    if (!c) return;
    c.dispose();
    crowds.delete(id);
    onFloor.delete(id);
    ctx?.events.push('crowd-removed', { id });
    recount('tier');
  };

  const handle = (id: string, crowd: Crowd): CrowdHandle => ({
    id,
    crowd,
    remove: () => remove(id),
  });

  return {
    id: CROWD_MODULE_ID,
    setup(c) {
      ctx = c;
      tier = c.tier();
    },
    add(spec) {
      if (!ctx) throw new Error('Add crowds in build() or later: the crowd module is not set up.');
      if (crowds.has(spec.id)) remove(spec.id);
      const placements = formation(spec.formation);
      const crowd = buildCrowd(spec.source, placements, {
        ...(spec.motion ? { motion: spec.motion } : {}),
        name: `hk-crowd-${spec.id}`,
      });
      const at = spec.at ?? [0, 0, 0];
      crowd.object.position.set(at[0], at[1], at[2]);
      (spec.parent ?? ctx.content).add(crowd.object);
      crowds.set(spec.id, crowd);
      if (spec.ground === 'floor') onFloor.set(spec.id, at);
      recount('add');
      return handle(spec.id, crowd);
    },
    get(id) {
      const c = crowds.get(id);
      return c ? handle(id, c) : undefined;
    },
    list: () => [...crowds.entries()].map(([id, c]) => handle(id, c)),
    onFrame(c: ARAppContext, frame: FrameInfo) {
      if (c.tier() !== tier) recount('tier');
      const t = frame.timeMs / 1000;
      for (const crowd of crowds.values()) crowd.update(t);
      // Crowds on the floor follow the floor's height under their centre.
      const floorY = c.floorY();
      for (const [id, at] of onFloor) {
        const object = crowds.get(id)?.object;
        const parent = object?.parent;
        if (!object || !parent) continue;
        parent.updateWorldMatrix(true, false);
        v.set(at[0], at[1], at[2]).applyMatrix4(parent.matrixWorld);
        if (floorY !== undefined) v.y = floorY;
        parent.worldToLocal(v);
        object.position.set(at[0], v.y, at[2]);
      }
    },
    telemetry() {
      let members = 0;
      let requested = 0;
      let drawCalls = 0;
      let triangles = 0;
      for (const c of crowds.values()) {
        members += c.shown();
        requested += c.capacity;
        if (c.shown() > 0) drawCalls += c.drawCalls;
        triangles += c.shown() * c.trianglesPerMember;
      }
      return { crowds: crowds.size, members, requested, drawCalls, triangles };
    },
    dispose() {
      for (const id of [...crowds.keys()]) remove(id);
    },
  };
}
