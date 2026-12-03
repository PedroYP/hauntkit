/**
 * Floor and table consistency, surfaces kept across losses, and the Surfaces
 * section's operations (FN-022; requirements 8 to 10 of viewer-surfaces;
 * properties S11 to S14).
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { quatMultiply, type Quat, type Vec3 } from '../geometry.ts';
import type { Pose } from '../platform/adapter.ts';
import { classifySurfaces, FLOOR_RULES, type ClassifiedSurface } from './classify.ts';
import { EMPTY_FLOOR, updateFloor, type FloorMemory } from './floor.ts';
import { observePlane, type PlaneObservation } from './observation.ts';
import { correctionDoubt, correctionsFor } from './plausible.ts';
import {
  correctSurfaceKind,
  EMPTY_SURFACES,
  forgetSurfaces,
  redetectFloor,
  stepSurfaces,
  type SurfaceSystem,
} from './system.ts';
import {
  EMPTY_TRACKER,
  FORGET_AFTER_MS,
  HYSTERESIS,
  INHERIT,
  releaseTrusted,
  shiftTrusted,
  SINK,
  trackSurfaces,
  type Surface,
  type TrackerState,
} from './tracker.ts';

// ---------- builders ----------

const yawQ = (yaw: number): Quat => [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
const tiltX = (a: number): Quat => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];

function rect(w: number, d: number): [number, number][] {
  return [
    [-w / 2, -d / 2],
    [w / 2, -d / 2],
    [w / 2, d / 2],
    [-w / 2, d / 2],
  ];
}

function horizontal(id: string, at: Vec3, w: number, d: number, label?: string): PlaneObservation {
  const pose: Pose = { position: at, orientation: [0, 0, 0, 1] };
  return observePlane({
    id,
    orientation: 'horizontal',
    pose,
    polygon: rect(w, d),
    ...(label ? { label } : {}),
  });
}

function vertical(id: string, at: Vec3, w: number, h: number, label?: string): PlaneObservation {
  const pose: Pose = { position: at, orientation: quatMultiply(yawQ(0), tiltX(Math.PI / 2)) };
  return observePlane({
    id,
    orientation: 'vertical',
    pose,
    polygon: rect(w, h),
    ...(label ? { label } : {}),
  });
}

function stable(key: string, plane: PlaneObservation, correction?: Surface['correction']): Surface {
  return {
    key,
    platformId: plane.id,
    firstSeenMs: 0,
    lastSeenMs: 0,
    updates: 10,
    stable: true,
    published: plane,
    version: 1,
    ...(correction ? { correction } : {}),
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

/** Runs steps until classification settles (the first step classifies at once). */
function settle(sys: SurfaceSystem, cameraY: number, nowMs = 10_000): SurfaceSystem {
  let s = sys;
  for (let i = 0; i < 3; i += 1) s = stepSurfaces(s, { cameraY, nowMs: nowMs + i * 300 }).state;
  return s;
}

// ---------- S11: levels without a known floor ----------

describe('without a floor, other levels tell floor from table (S11)', () => {
  it('a surface with a real level well below it is never the floor; the lower one is "Floor?"', () => {
    fc.assert(
      fc.property(
        fc.double({ min: FLOOR_RULES.levelGapM + 0.01, max: 0.95, noNaN: true }),
        fc.double({ min: 0.3, max: 0.9, noNaN: true }),
        (gap, camAboveLow) => {
          // The camera stays less than 1.0 m above both: no floor candidate yet.
          const lowY = 0;
          const highY = lowY + gap;
          const cameraMaxY = lowY + Math.min(0.99, gap + camAboveLow);
          const low = stable('low', horizontal('l', [0, lowY, -1], 1, 1));
          const high = stable('high', horizontal('h', [1.5, highY, -1], 0.8, 0.6));
          const out = classifySurfaces([low, high], { cameraMaxY, floor: undefined });
          expect(byKey(out, 'high')).toMatchObject({ kind: 'table', doubt: true });
          expect(byKey(out, 'low')).toMatchObject({ kind: 'floor', doubt: true });
        },
      ),
    );
  });

  it('a small surface well under the camera and alone is "Floor or table?", never "Table?" (FN-022)', () => {
    fc.assert(
      fc.property(
        fc.double({
          min: FLOOR_RULES.doubtMinDropM,
          max: FLOOR_RULES.minDropM - 0.001,
          noNaN: true,
        }),
        fc.double({ min: 0.2, max: 1.0, noNaN: true }),
        (drop, side) => {
          const s = stable('s', horizontal('s', [0, 1.3 - drop, -1], side, side));
          const [c] = classifySurfaces([s], { cameraMaxY: 1.3, floor: undefined });
          expect(c).toMatchObject({ kind: 'unknown', doubt: true, chip: true });
        },
      ),
    );
  });
});

// ---------- S12: reflections seen through a surface, and the floor they held ----------

describe('reflections seen through a horizontal surface, and the floor memory (S12)', () => {
  it("a surface first seen through the floor (a glossy floor's mirror image) is a reflection", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.9, max: 1.6, noNaN: true }),
        fc.double({ min: 0.2, max: 2.1, noNaN: true }),
        fc.double({ min: -0.5, max: 0.5, noNaN: true }),
        (eyeY, depth, x) => {
          fc.pre(eyeY + depth <= FLOOR_RULES.maxDropM - 0.05);
          const eye: Vec3 = [x, eyeY, 1];
          const ghostAt: Vec3 = [x, -depth, -1];
          // The floor plane where the line of sight crosses y = 0; under 1.0 m², so the
          // coverage rule (TR-05) does not decide here.
          const t = eyeY / (eyeY + depth);
          const cross: Vec3 = [x, 0, 1 + t * (ghostAt[2] - 1)];
          const floor = stable('floor', horizontal('f', cross, 0.95, 0.95));
          const ghost = stable('ghost', horizontal('g', ghostAt, 0.3, 0.3));
          const eyes = new Map([['ghost', { eye, plane: ghost.published }]]);
          const out = classifySurfaces([floor, ghost], {
            cameraMaxY: eyeY,
            floor: undefined,
            eyes,
          });
          expect(byKey(out, 'ghost')).toMatchObject({ kind: 'ignored', reason: 'reflection' });
          // Seen from beside it instead, the same surface is real.
          const beside = new Map([
            ['ghost', { eye: [x + 6, eyeY, -1] as Vec3, plane: ghost.published }],
          ]);
          const real = classifySurfaces([floor, ghost], {
            cameraMaxY: eyeY,
            floor: undefined,
            eyes: beside,
          });
          expect(byKey(real, 'ghost')?.kind).not.toBe('ignored');
        },
      ),
    );
  });

  it('a floor held by a surface that became a reflection is dropped at once and chosen again', () => {
    const evidence = fc.array(
      fc.record({
        y: fc.double({ min: -0.3, max: 0.3, noNaN: true }),
        areaM2: fc.double({ min: 0.1, max: 3, noNaN: true }),
      }),
      { maxLength: 3 },
    );
    fc.assert(
      fc.property(
        fc.double({ min: -1.2, max: -0.5, noNaN: true }),
        evidence,
        fc.integer({ min: 0, max: 60_000 }),
        (wrongY, candidates, nowMs) => {
          const mem: FloorMemory = { y: wrongY, source: 'detected' };
          const next = updateFloor(mem, candidates, nowMs, [wrongY + 0.01]);
          expect(next).toEqual(updateFloor(EMPTY_FLOOR, candidates, nowMs));
          // Without the reflection, the old floor would have stayed (it rises only after 10 s).
          const kept = updateFloor(mem, candidates, nowMs);
          expect(kept.y).toBe(wrongY);
        },
      ),
    );
  });

  it('never drops a floor the person marked, nor one a surface still holds', () => {
    fc.assert(
      fc.property(fc.double({ min: -1, max: 1, noNaN: true }), (y) => {
        const user: FloorMemory = { y, source: 'user' };
        expect(updateFloor(user, [], 0, [y])).toBe(user);
        const held = updateFloor({ y, source: 'detected' }, [{ y, areaM2: 2 }], 0, [y]);
        expect(held.y).toBe(y);
      }),
    );
  });
});

// ---------- semantic labels ----------

describe('semantic labels from the platform', () => {
  it('a known label of the right orientation decides; corrections still win', () => {
    const floor = stable('f', horizontal('f', [0, 0.7, 0], 1, 1, 'floor'));
    const desk = stable('d', horizontal('d', [2, 0.1, 0], 1, 1, 'desk'));
    const ceiling = stable('c', horizontal('c', [0, 2.5, 0], 2, 2, 'ceiling'));
    const door = stable('door', vertical('door', [0, 1, -2], 0.9, 2, 'door'));
    const wrong = stable('w', vertical('w', [3, 1, -2], 1, 1, 'floor'));
    const corrected = stable('x', horizontal('x', [5, 0.7, 0], 1, 1, 'floor'), 'table');
    const out = classifySurfaces([floor, desk, ceiling, door, wrong, corrected], {
      cameraMaxY: 1.5,
      floor: undefined,
    });
    expect(byKey(out, 'f')).toMatchObject({ kind: 'floor', doubt: false, reason: 'label' });
    expect(byKey(out, 'd')).toMatchObject({ kind: 'table', reason: 'label' });
    expect(byKey(out, 'c')).toMatchObject({ kind: 'ignored', chip: false });
    expect(byKey(out, 'door')).toMatchObject({ kind: 'wall', reason: 'label' });
    expect(byKey(out, 'w')?.reason).toBeUndefined();
    expect(byKey(out, 'x')).toMatchObject({ kind: 'table', reason: 'user' });
  });

  it('a labelled floor is floor evidence whatever the camera height', () => {
    const floor = stable('f', horizontal('f', [0, -0.4, 0], 2, 2, 'floor'));
    const sys = settle(systemWith([floor]), 0);
    expect(sys.floor).toMatchObject({ y: -0.4, source: 'detected' });
  });
});

// ---------- S13: corrections, finding the floor again, forgetting ----------

describe('the Surfaces section operations (S13)', () => {
  const table = (): Surface => stable('t', horizontal('t', [0, 0.75, -1], 1.2, 0.7));
  const floorS = (): Surface => stable('f', horizontal('f', [0, 0, -1.5], 3, 3));

  it('"Automatic" gives a surface back to detection, and a marked floor goes with it', () => {
    let sys = settle(systemWith([table(), floorS()]), 1.4);
    sys = correctSurfaceKind(sys, 't', 'floor');
    expect(sys.floor).toEqual({ y: 0.75, source: 'user' });
    sys = correctSurfaceKind(sys, 't', undefined);
    expect(sys.tracker.surfaces.find((s) => s.key === 't')?.correction).toBeUndefined();
    sys = settle(sys, 1.4);
    expect(sys.floor).toMatchObject({ y: 0, source: 'detected' });
    expect(sys.classified.find((c) => c.key === 't')?.kind).toBe('table');
  });

  it('marking a second floor gives the first one back to detection', () => {
    let sys = settle(systemWith([table(), floorS()]), 1.4);
    sys = correctSurfaceKind(sys, 't', 'floor');
    sys = correctSurfaceKind(sys, 'f', 'floor');
    expect(sys.tracker.surfaces.find((s) => s.key === 't')?.correction).toBeUndefined();
    expect(sys.floor).toEqual({ y: 0, source: 'user' });
  });

  it('a correction keeps where each surface was first seen from (the reflection rules need it)', () => {
    const eyes = new Map([['t', { eye: [0, 1.4, 1] as Vec3, plane: table().published }]]);
    const sys = correctSurfaceKind(systemWith([table(), floorS()], { eyes }), 'f', 'floor');
    expect(sys.eyes).toBe(eyes);
  });

  it('finding the floor again drops the floor and every floor mark, and keeps other corrections', () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom<Surface['correction']>('floor', 'table', 'ignored', undefined), {
          minLength: 2,
          maxLength: 2,
        }),
        ([ct, cf]) => {
          const sys = redetectFloor(
            systemWith([stable('t', table().published, ct), stable('f', floorS().published, cf)], {
              floor: { y: 0, source: 'user' },
              userFloorKey: 'f',
            }),
          );
          expect(sys.floor).toEqual({});
          expect(sys.userFloorKey).toBeUndefined();
          const after = sys.tracker.surfaces.map((s) => s.correction);
          expect(after).toEqual([ct, cf].map((c) => (c === 'floor' ? undefined : c)));
          expect(sys.signature).toBe('');
        },
      ),
    );
  });

  it('forgetting all keeps the camera height and never reuses a key', () => {
    let sys = settle(systemWith([table(), floorS()]), 1.4);
    sys = forgetSurfaces(sys);
    expect(sys.tracker.surfaces).toHaveLength(0);
    expect(sys.floor).toEqual({});
    expect(sys.cameraMaxY).toBe(1.4);
    const r = trackSurfaces(sys.tracker, [horizontal('again', [0, 0, 0], 1, 1)], 0);
    expect(r.state.surfaces[0]?.key).toBe('s3');
  });
});

// ---------- S11b: plausibility of corrections ----------

describe('corrections that contradict the measured heights are asked again (S11b)', () => {
  it('a floor with a real surface well below it, or above the floor, or a table at floor level', () => {
    fc.assert(
      fc.property(
        // Not lower than the floor's tolerance, so the floor memory stays at 0.
        fc.double({ min: -0.015, max: 1.2, noNaN: true }),
        fc.constantFrom<'floor' | 'table'>('floor', 'table'),
        (y, kind) => {
          const target = stable('x', horizontal('x', [0, y, -1], 0.8, 0.8));
          const floorS = stable('f', horizontal('f', [2, 0, -1], 3, 3));
          const sys = settle(systemWith([target, floorS]), 1.5);
          const doubt = correctionDoubt(sys, 'x', kind);
          const floorKnown = sys.floor.y === 0;
          expect(floorKnown).toBe(true);
          if (kind === 'floor') {
            const shouldAsk = y >= FLOOR_RULES.levelGapM;
            expect(doubt !== undefined).toBe(shouldAsk);
            if (doubt) expect(doubt.reason).toBe('surfaceBelow');
          } else {
            const atFloor = Math.abs(y) <= FLOOR_RULES.sameLevelM;
            expect(doubt !== undefined).toBe(atFloor);
            if (doubt) expect(doubt).toMatchObject({ reason: 'atFloor' });
          }
        },
      ),
    );
  });

  it('offers only the kinds that fit the orientation', () => {
    expect(correctionsFor('horizontal')).toEqual(['floor', 'table', 'ignored']);
    expect(correctionsFor('vertical')).toEqual(['wall', 'ignored']);
  });
});

// ---------- S14: surfaces kept across losses ----------

describe('surfaces come back with their key and correction after a loss (S14)', () => {
  it('planes reported again under new ids within the memory keep key and correction', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: FORGET_AFTER_MS + 1, max: INHERIT.keepForgottenMs }),
        fc.constantFrom<Surface['correction']>('table', undefined),
        (gapMs, correction) => {
          // A stable surface (corrected or not), then the platform stops reporting it.
          const a = horizontal('old', [0.4, 0.74, -1], 1.2, 0.7);
          let s: TrackerState = EMPTY_TRACKER;
          for (let t = 0; t <= 1200; t += 100) s = trackSurfaces(s, [a], t).state;
          const key = s.surfaces[0]?.key ?? '';
          expect(s.surfaces[0]?.stable).toBe(true);
          if (correction) s = { ...s, surfaces: s.surfaces.map((x) => ({ ...x, correction })) };
          s = trackSurfaces(s, [], 1200 + FORGET_AFTER_MS + 1).state;
          const b = horizontal('new', [0.41, 0.75, -1], 1.25, 0.7);
          s = trackSurfaces(s, [b], 1200 + FORGET_AFTER_MS + 1 + gapMs).state;
          const heir = s.surfaces.find((x) => x.platformId === 'new');
          expect(heir?.key).toBe(key);
          expect(heir?.stable).toBe(true);
          expect(heir?.correction).toBe(correction);
        },
      ),
    );
  });

  it('a surface that was never stable is not brought back', () => {
    const a = horizontal('old', [0, 0.74, -1], 1.2, 0.7);
    let s = trackSurfaces(EMPTY_TRACKER, [a], 0).state;
    s = trackSurfaces(s, [], FORGET_AFTER_MS + 1).state;
    expect(s.surfaces).toHaveLength(0);
    s = trackSurfaces(s, [horizontal('new', [0, 0.74, -1], 1.2, 0.7)], FORGET_AFTER_MS + 100).state;
    expect(s.surfaces[0]?.key).not.toBe('s1');
  });
});

// ---------- S15: stable surfaces do not sink ----------

describe('a stable horizontal surface does not sink (S15, FN-024)', () => {
  const stableAfter = (obs: PlaneObservation): TrackerState => {
    let s: TrackerState = EMPTY_TRACKER;
    for (let t = 0; t <= 1200; t += 100) s = trackSurfaces(s, [obs], t).state;
    return s;
  };

  it('never publishes a height more than 4 cm below the highest height reported while stable', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: -0.3, max: 0.1, noNaN: true }), { minLength: 1, maxLength: 40 }),
        (offsets) => {
          let s = stableAfter(horizontal('f', [0, 0, -1], 3, 3));
          let highest = 0;
          let t = 1300;
          for (const dy of offsets) {
            t += 100;
            s = trackSurfaces(s, [horizontal('f', [0, dy, -1], 3, 3)], t).state;
            highest = Math.max(highest, dy);
            const pub = s.surfaces[0]?.published.centre[1] ?? Number.NaN;
            expect(pub).toBeGreaterThanOrEqual(highest - SINK.maxM - 1e-9);
            // Within the band the platform's height is used as reported (hysteresis aside).
            if (dy >= highest - SINK.maxM)
              expect(Math.abs(pub - dy)).toBeLessThanOrEqual(HYSTERESIS.positionM + 1e-9);
            else expect(s.surfaces[0]?.sunkM).toBeCloseTo(highest - dy, 9);
          }
        },
      ),
    );
  });

  it('the pin keeps the outline the platform reports, and says so once', () => {
    let s = stableAfter(horizontal('f', [0, 0, -1], 2, 2));
    const r = trackSurfaces(s, [horizontal('f', [0.2, -0.2, -1], 3, 2.5)], 1300);
    s = r.state;
    const pub = s.surfaces[0]?.published;
    expect(pub?.centre[1]).toBeCloseTo(0, 9);
    expect(pub?.areaM2).toBeCloseTo(7.5, 6);
    expect(r.events.filter((e) => e.type === 'surface-pinned')).toHaveLength(1);
    const again = trackSurfaces(s, [horizontal('f', [0.2, -0.21, -1], 3, 2.5)], 1400);
    expect(again.events.filter((e) => e.type === 'surface-pinned')).toHaveLength(0);
  });

  it('candidates and walls follow the platform; world corrections and "find the floor again" move or release the pin', () => {
    // Not yet stable: a candidate follows every report.
    let c = trackSurfaces(EMPTY_TRACKER, [horizontal('c', [0, 0, -1], 1, 1)], 0).state;
    c = trackSurfaces(c, [horizontal('c', [0, -0.3, -1], 1, 1)], 100).state;
    expect(c.surfaces[0]?.published.centre[1]).toBeCloseTo(-0.3, 9);
    // A wall has no trusted height.
    const w = trackSurfaces(EMPTY_TRACKER, [vertical('w', [0, 1, -2], 2, 2)], 0).state;
    expect(w.surfaces[0]?.trustedY).toBeUndefined();
    // A world correction moves the kept height with the content's anchor.
    let s = stableAfter(horizontal('f', [0, 0, -1], 3, 3));
    s = shiftTrusted(s, -0.1);
    s = trackSurfaces(s, [horizontal('f', [0, -0.1, -1], 3, 3)], 1300).state;
    expect(s.surfaces[0]?.sunkM).toBeUndefined();
    // Releasing lets the next report set the height again.
    const sunk = trackSurfaces(s, [horizontal('f', [0, -0.3, -1], 3, 3)], 1400).state;
    expect(sunk.surfaces[0]?.published.centre[1]).toBeCloseTo(-0.1, 9);
    const freed = trackSurfaces(releaseTrusted(sunk), [horizontal('f', [0, -0.3, -1], 3, 3)], 1500);
    expect(freed.state.surfaces[0]?.published.centre[1]).toBeCloseTo(-0.3, 9);
    expect(freed.state.surfaces[0]?.trustedY).toBeCloseTo(-0.3, 9);
  });

  it('the floor memory does not follow a floor plane that sinks towards its mirror image', () => {
    const floor = horizontal('f', [0, -0.8, -1], 3, 3);
    let sys = { ...EMPTY_SURFACES, tracker: stableAfter(floor) };
    sys = settle(sys, 0.45, 1300);
    expect(sys.floor.y).toBeCloseTo(-0.8, 9);
    for (let i = 1; i <= 20; i += 1) {
      const sunk = horizontal('f', [0, -0.8 - i * 0.012, -1], 3.2, 3.2);
      sys = stepSurfaces(sys, { observations: [sunk], cameraY: 0.45, nowMs: 2000 + i * 300 }).state;
    }
    // It follows the plane only within the 4 cm band, not 24 cm down to the mirror image.
    expect(sys.floor.y).toBeGreaterThanOrEqual(-0.8 - SINK.maxM - 1e-9);
    // Finding the floor again takes the platform's height as it is now.
    sys = redetectFloor(sys);
    const now = horizontal('f', [0, -1.04, -1], 3.2, 3.2);
    for (let i = 0; i < 3; i += 1)
      sys = stepSurfaces(sys, { observations: [now], cameraY: 0.45, nowMs: 9000 + i * 300 }).state;
    expect(sys.floor.y).toBeCloseTo(-1.04, 9);
  });
});
