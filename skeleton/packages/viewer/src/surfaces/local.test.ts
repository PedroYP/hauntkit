/**
 * Large spaces (FN-032; properties S17 to S20): floors are local, mirror images lie
 * under the floor they mirror, large surfaces are never tables, and answers about
 * surfaces that grew well beyond what the person saw are evaluated again.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../geometry.ts';
import type { Pose } from '../platform/adapter.ts';
import { classifySurfaces, LOCAL_FLOOR, type ClassifiedSurface } from './classify.ts';
import { setUserFloor } from './floor.ts';
import { observePlane, type PlaneObservation } from './observation.ts';
import {
  EMPTY_SURFACES,
  floorNear,
  reevaluateSurfaces,
  RENEW_GROWTH,
  stepSurfaces,
  type SurfaceSystem,
} from './system.ts';
import { EMPTY_TRACKER, type Surface } from './tracker.ts';

const rect = (w: number, d: number): [number, number][] => [
  [-w / 2, -d / 2],
  [w / 2, -d / 2],
  [w / 2, d / 2],
  [-w / 2, d / 2],
];

function horizontal(id: string, at: Vec3, w: number, d: number): PlaneObservation {
  const pose: Pose = { position: at, orientation: [0, 0, 0, 1] };
  return observePlane({ id, orientation: 'horizontal', pose, polygon: rect(w, d) });
}

function stable(
  key: string,
  plane: PlaneObservation,
  correction?: Surface['correction'],
  correctedAreaM2?: number,
): Surface {
  return {
    key,
    platformId: plane.id,
    firstSeenMs: 0,
    lastSeenMs: 0,
    updates: 10,
    stable: true,
    published: plane,
    version: 1,
    ...(correction ? { correction, correctedAreaM2: correctedAreaM2 ?? plane.areaM2 } : {}),
  };
}

const byKey = (out: readonly ClassifiedSurface[], key: string) => out.find((c) => c.key === key);

function systemWith(surfaces: Surface[], extra: Partial<SurfaceSystem> = {}): SurfaceSystem {
  return {
    ...EMPTY_SURFACES,
    tracker: { ...EMPTY_TRACKER, surfaces, nextKey: surfaces.length + 1 },
    ...extra,
  };
}

describe('floors are local (S17, FN-032)', () => {
  it('a table is measured from the floor near it, and a patch at that floor is floor', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -1.6, max: -1.2, noNaN: true }),
        fc.double({ min: -0.4, max: 0.4, noNaN: true }),
        fc.double({ min: 0.4, max: 1.1, noNaN: true }),
        (y1, drift, tableM) => {
          // The same floor 20 m away, reported at another height (drift).
          const y2 = y1 + drift;
          const f1 = stable('f1', horizontal('f1', [0, y1, 0], 6, 6));
          const f2 = stable('f2', horizontal('f2', [20, y2, 0], 6, 6));
          const t1 = stable('t1', horizontal('t1', [0.5, y1 + tableM, 0.5], 1, 0.6));
          const t2 = stable('t2', horizontal('t2', [20.5, y2 + tableM, 0.5], 1, 0.6));
          const patch = stable('p2', horizontal('p2', [22, y2 + 0.05, 2], 0.8, 0.8));
          const out = classifySurfaces([f1, f2, t1, t2, patch], {
            cameraMaxY: Math.max(y1, y2) + 1.4,
            // The remembered floor is the first one: far from the second table.
            floor: { y: y1, source: 'detected' },
          });
          for (const k of ['f1', 'f2', 'p2']) expect(byKey(out, k)?.kind).toBe('floor');
          for (const k of ['t1', 't2']) {
            expect(byKey(out, k)).toMatchObject({ kind: 'table', doubt: false });
            expect(byKey(out, k)?.heightAboveFloorM).toBeCloseTo(tableM, 9);
          }
        },
      ),
    );
  });

  it('floorNear gives the floor near a point, else the remembered one', () => {
    const f1 = stable('f1', horizontal('f1', [0, -1.3, 0], 6, 6));
    const f2 = stable('f2', horizontal('f2', [20, -1.1, 0], 6, 6));
    let sys = systemWith([f1, f2]);
    sys = stepSurfaces(sys, { cameraY: 0.2, camera: [0, 0.2, 0], nowMs: 5000 }).state;
    expect(floorNear(sys, 0, 0)).toBeCloseTo(-1.3, 9);
    expect(floorNear(sys, 21, 1)).toBeCloseTo(-1.1, 9);
    // Nothing near: the remembered floor.
    expect(floorNear(sys, 60, 60)).toBe(sys.floor.y);
  });
});

describe('mirror images lie under the floor they mirror (S18, FN-032)', () => {
  it('below a marked floor: under it, a reflection; elsewhere, the same floor with drift', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.09, max: 0.4, noNaN: true }),
        fc.double({ min: 8, max: 30, noNaN: true }),
        (gap, away) => {
          const marked = stable('m', horizontal('m', [0, -1.2, 0], 3, 3), 'floor');
          const under = stable('u', horizontal('u', [0.2, -1.2 - gap, 0.1], 2, 2));
          const elsewhere = stable('e', horizontal('e', [away, -1.2 - gap, 0], 6, 6));
          const out = classifySurfaces([marked, under, elsewhere], {
            cameraMaxY: 0.2,
            floor: setUserFloor(-1.2) as { y: number; source: 'user' },
          });
          expect(byKey(out, 'u')).toMatchObject({ kind: 'ignored', reason: 'reflection' });
          expect(byKey(out, 'e')?.kind).toBe('floor');
        },
      ),
    );
  });

  it('below a floor measured by depth: only near where depth measured it', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.09, max: 0.4, noNaN: true }),
        fc.double({ min: LOCAL_FLOOR.depthMirrorRadiusM + 3.1, max: 30, noNaN: true }),
        (gap, away) => {
          const near = stable('n', horizontal('n', [0.5, -1.2 - gap, 0], 1, 1));
          const far = stable('f', horizontal('f', [away, -1.2 - gap, 0], 6, 6));
          const out = classifySurfaces([near, far], {
            cameraMaxY: 0.2,
            floor: { y: -1.2, source: 'depth', at: [0, 0] },
          });
          expect(byKey(out, 'n')).toMatchObject({ kind: 'ignored', reason: 'reflection' });
          expect(byKey(out, 'f')?.kind).toBe('floor');
        },
      ),
    );
  });
});

describe('large surfaces are never tables (S19, FN-032)', () => {
  it('a surface of 4 m² or more is a floor or "Floor or table?", whatever its height', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            y: fc.double({ min: -1.8, max: 0.5, noNaN: true }),
            side: fc.double({ min: 0.3, max: 6, noNaN: true }),
            x: fc.double({ min: -20, max: 20, noNaN: true }),
          }),
          { maxLength: 6 },
        ),
        fc.option(fc.double({ min: -1.6, max: -0.8, noNaN: true }), { nil: undefined }),
        (planes, floorY) => {
          const surfaces = planes.map((p, i) =>
            stable(`s${i}`, horizontal(`p${i}`, [p.x, p.y, 0], p.side, p.side)),
          );
          const out = classifySurfaces(surfaces, {
            cameraMaxY: 0.4,
            floor: floorY === undefined ? undefined : { y: floorY, source: 'detected' },
          });
          for (const c of out)
            if (c.kind === 'table') expect(c.areaM2).toBeLessThan(LOCAL_FLOOR.maxTableAreaM2);
        },
      ),
    );
  });
});

describe('answers about surfaces that grew are evaluated again (S20, FN-032)', () => {
  it(`drops an answer beyond ${RENEW_GROWTH}× the area it was given for, keeps it otherwise`, () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.5, max: 3, noNaN: true }),
        // Away from the boundary itself, where the polygon's area rounds either way.
        fc.oneof(
          fc.double({ min: 1.05, max: RENEW_GROWTH - 0.01, noNaN: true }),
          fc.double({ min: RENEW_GROWTH + 0.01, max: 4, noNaN: true }),
        ),
        fc.constantFrom<'ignored' | 'table' | 'floor'>('ignored', 'table', 'floor'),
        (side, growth, correction) => {
          const before = horizontal('p', [0, -1.3, 0], side, side);
          const s = stable('s1', before, correction);
          let sys = systemWith([s]);
          if (correction === 'floor')
            sys = { ...sys, floor: setUserFloor(-1.3), userFloorKey: 's1' };
          const grown = horizontal('p', [0, -1.3, 0], side * growth, side);
          const r = stepSurfaces(sys, {
            observations: [grown],
            cameraY: 0.2,
            camera: [0, 0.2, 0],
            nowMs: 5000,
          });
          const after = r.state.tracker.surfaces.find((x) => x.key === 's1');
          const renewed = growth > RENEW_GROWTH;
          expect(r.events.some((e) => e.type === 'surface-renewed')).toBe(renewed);
          expect(after?.correction).toBe(renewed ? undefined : correction);
          if (correction === 'floor' && renewed) {
            expect(r.state.userFloorKey).toBeUndefined();
            expect(r.state.floor.source).not.toBe('user');
          }
        },
      ),
    );
  });

  it('"Volver a evaluar todas" drops every answer and a marked floor; a depth floor stays', () => {
    const a = stable('a', horizontal('a', [0, -1.3, 0], 2, 2), 'ignored');
    const b = stable('b', horizontal('b', [3, -1.25, 0], 2, 2), 'floor');
    const marked = reevaluateSurfaces(
      systemWith([a, b], { floor: setUserFloor(-1.25), userFloorKey: 'b' }),
    );
    expect(marked.tracker.surfaces.every((s) => s.correction === undefined)).toBe(true);
    expect(marked.floor).toEqual({});
    expect(marked.userFloorKey).toBeUndefined();
    const depth = reevaluateSurfaces(
      systemWith([a], { floor: { y: -1.28, source: 'depth', at: [0, 0] } }),
    );
    expect(depth.floor).toEqual({ y: -1.28, source: 'depth', at: [0, 0] });
  });
});
