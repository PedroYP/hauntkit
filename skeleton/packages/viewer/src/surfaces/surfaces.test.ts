import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createVec3Filter, OneEuroFilter, RETICLE_FILTER } from '../filters/one-euro.ts';
import type { Quat } from '../geometry.ts';
import { quatMultiply } from '../geometry.ts';
import type { Candidate, Pose } from '../platform/adapter.ts';
import {
  CANDIDATE_GRACE_MS,
  EMPTY_GRACE,
  graceCandidate,
  SNAP_MAX_M,
  snapCandidate,
} from './candidate.ts';
import {
  classifySurfaces,
  FLOOR_RULES,
  isFloorCandidate,
  LOCAL_FLOOR,
  REFLECTION,
  type FloorRef,
} from './classify.ts';
import { FLOOR_MEMORY, setUserFloor, updateFloor, type FloorMemory } from './floor.ts';
import { scanHint } from './guidance.ts';
import { observePlane, type PlaneObservation } from './observation.ts';
import { coverage, pointInPolygon, pointsNotUnder, polygonArea, type P2 } from './polygon.ts';
import { correctSurfaceKind, EMPTY_SURFACES, stepSurfaces } from './system.ts';
import {
  correctSurface,
  EMPTY_TRACKER,
  FORGET_AFTER_MS,
  HYSTERESIS,
  STABLE_MIN_AGE_MS,
  STABLE_MIN_UPDATES,
  trackSurfaces,
  type Surface,
  type TrackerState,
} from './tracker.ts';

// ---------- builders ----------

const yawQ = (yaw: number): Quat => [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
const tiltX = (a: number): Quat => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];
/** Vertical plane: local +Y (normal) turned to +Z, then yawed. */
const verticalQ = (yaw: number): Quat => quatMultiply(yawQ(yaw), tiltX(Math.PI / 2));

function rect(w: number, d: number): P2[] {
  return [
    [-w / 2, -d / 2],
    [w / 2, -d / 2],
    [w / 2, d / 2],
    [-w / 2, d / 2],
  ];
}

function horizontalPlane(
  id: string,
  at: readonly [number, number, number],
  w: number,
  d: number,
  yaw = 0,
  tilt = 0,
): PlaneObservation {
  const pose: Pose = { position: at, orientation: quatMultiply(yawQ(yaw), tiltX(tilt)) };
  return observePlane({ id, orientation: 'horizontal', pose, polygon: rect(w, d) });
}

function verticalPlane(
  id: string,
  at: readonly [number, number, number],
  w: number,
  h: number,
  yaw = 0,
): PlaneObservation {
  return observePlane({
    id,
    orientation: 'vertical',
    pose: { position: at, orientation: verticalQ(yaw) },
    polygon: rect(w, h),
  });
}

function stableSurface(key: string, plane: PlaneObservation, correction?: Surface['correction']) {
  const s: Surface = {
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
  return s;
}

const size = fc.double({ min: 0.1, max: 3, noNaN: true });
const coord = fc.double({ min: -3, max: 3, noNaN: true });
const angle = fc.double({ min: -Math.PI, max: Math.PI, noNaN: true });

// ---------- S6: polygons and coverage ----------

describe('labels never sit under a table top (FN-017)', () => {
  it('drops exactly the points inside a footprint at least the gap above them', () => {
    const table = { outlineXZ: rect(1.2, 0.7), y: 0.74 };
    fc.assert(
      fc.property(coord, coord, fc.double({ min: -0.5, max: 1, noNaN: true }), (x, z, y) => {
        const kept = pointsNotUnder([[x, y, z]], [table], 0.08);
        const under = table.y >= y + 0.08 && pointInPolygon([x, z], table.outlineXZ);
        expect(kept.length).toBe(under ? 0 : 1);
      }),
    );
  });
});

describe('polygons and coverage (S6)', () => {
  it('rectangles have their area, contain their centre, and cover themselves', () => {
    fc.assert(
      fc.property(size, size, coord, coord, angle, (w, d, x, z, yaw) => {
        const p = horizontalPlane('a', [x, 0, z], w, d, yaw);
        expect(polygonArea(p.polygon)).toBeCloseTo(w * d, 9);
        expect(pointInPolygon([x, z], p.outlineXZ)).toBe(true);
        expect(coverage(p.outlineXZ, [p.outlineXZ])).toBe(1);
      }),
    );
  });

  it('is 0 for a disjoint coverer, stays in [0, 1] and never falls when a coverer is added', () => {
    fc.assert(
      fc.property(size, size, coord, coord, coord, coord, size, (w, d, ax, az, bx, bz, s) => {
        const t = horizontalPlane('t', [0, 0, 0], w, d).outlineXZ;
        const far = horizontalPlane('f', [w + 10, 0, 0], 1, 1).outlineXZ;
        expect(coverage(t, [far])).toBe(0);
        const a = horizontalPlane('a', [ax, 0, az], s, s).outlineXZ;
        const b = horizontalPlane('b', [bx, 0, bz], s, s).outlineXZ;
        const one = coverage(t, [a]);
        const two = coverage(t, [a, b]);
        expect(one).toBeGreaterThanOrEqual(0);
        expect(two).toBeLessThanOrEqual(1);
        expect(two).toBeGreaterThanOrEqual(one);
      }),
    );
  });
});

// ---------- S1, S2: stability and forgetting ----------

const POOL = [
  horizontalPlane('p0', [0, 0, 0], 2, 2),
  horizontalPlane('p1', [5, 0.75, 0], 1, 0.6),
  verticalPlane('p2', [0, 1, -5], 3, 2.5),
];

describe('tracker: stability and forgetting (S1, S2)', () => {
  it('is stable only after 5 updates and 1 s; never forgets a surface in use; drops the rest after 2 s', () => {
    const frame = fc.record({
      dtMs: fc.integer({ min: 5, max: 900 }),
      seen: fc.subarray([0, 1, 2]),
    });
    fc.assert(
      fc.property(fc.array(frame, { minLength: 1, maxLength: 60 }), (frames) => {
        let state: TrackerState = EMPTY_TRACKER;
        let now = 0;
        let p0Key: string | undefined;
        for (const f of frames) {
          now += f.dtMs;
          const inUse = new Set(p0Key ? [p0Key] : []);
          const obs = f.seen.map((i) => POOL[i]).filter((o): o is PlaneObservation => !!o);
          state = trackSurfaces(state, obs, now, inUse).state;
          p0Key ??= state.surfaces.find((s) => s.platformId === 'p0')?.key;
          const keys = state.surfaces.map((s) => s.key);
          expect(new Set(keys).size).toBe(keys.length);
          for (const s of state.surfaces) {
            if (s.stable) {
              expect(s.updates).toBeGreaterThanOrEqual(STABLE_MIN_UPDATES);
              expect(s.lastSeenMs - s.firstSeenMs).toBeGreaterThanOrEqual(0);
              expect(now - s.firstSeenMs).toBeGreaterThanOrEqual(STABLE_MIN_AGE_MS);
            }
            if (now - s.lastSeenMs > FORGET_AFTER_MS) expect(s.key).toBe(p0Key);
          }
          if (p0Key) expect(state.surfaces.some((s) => s.key === p0Key)).toBe(true);
        }
      }),
    );
  });
});

// ---------- S3: hysteresis ----------

describe('tracker: hysteresis (S3)', () => {
  const small = (limit: number) =>
    fc.double({ min: -limit * 0.95, max: limit * 0.95, noNaN: true });
  it('keeps the published geometry for changes within the thresholds', () => {
    const p = HYSTERESIS.positionM / Math.sqrt(3);
    fc.assert(
      fc.property(
        small(p),
        small(p),
        small(p),
        small(HYSTERESIS.normalRad),
        small(HYSTERESIS.extentM),
        (dx, dy, dz, tilt, dw) => {
          const base = horizontalPlane('a', [1, 0.7, 1], 1, 0.6);
          let s = trackSurfaces(EMPTY_TRACKER, [base], 0).state;
          const moved = horizontalPlane('a', [1 + dx, 0.7 + dy, 1 + dz], 1 + dw, 0.6, 0, tilt);
          s = trackSurfaces(s, [moved], 16).state;
          expect(s.surfaces[0]?.published).toBe(base);
          expect(s.surfaces[0]?.version).toBe(1);
        },
      ),
    );
  });

  it('publishes a change beyond any one threshold', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('position', 'normal', 'extent'),
        fc.double({ min: 1.2, max: 20, noNaN: true }),
        (which, factor) => {
          const base = horizontalPlane('a', [0, 0.7, 0], 1, 0.6);
          let s = trackSurfaces(EMPTY_TRACKER, [base], 0).state;
          const moved =
            which === 'position'
              ? horizontalPlane('a', [HYSTERESIS.positionM * factor, 0.7, 0], 1, 0.6)
              : which === 'normal'
                ? horizontalPlane(
                    'a',
                    [0, 0.7, 0],
                    1,
                    0.6,
                    0,
                    Math.min(1, HYSTERESIS.normalRad * factor),
                  )
                : horizontalPlane('a', [0, 0.7, 0], 1 + HYSTERESIS.extentM * factor, 0.6);
          s = trackSurfaces(s, [moved], 16).state;
          expect(s.surfaces[0]?.published).toBe(moved);
          expect(s.surfaces[0]?.version).toBe(2);
        },
      ),
    );
  });
});

// ---------- S4: identity ----------

describe('tracker: identity across platform ids (S4)', () => {
  it('a corrected surface keeps its key and correction when the platform renames it', () => {
    fc.assert(
      fc.property(
        size,
        size,
        coord,
        coord,
        fc.double({ min: -0.02, max: 0.02, noNaN: true }),
        fc.constantFrom<'floor' | 'table' | 'wall' | 'ignored'>(
          'floor',
          'table',
          'wall',
          'ignored',
        ),
        fc.integer({ min: 0, max: 4000 }),
        (w, d, x, z, dy, correction, gapMs) => {
          const a = horizontalPlane('old', [x, 0.5, z], w, d);
          let s = trackSurfaces(EMPTY_TRACKER, [a], 0).state;
          const key = s.surfaces[0]?.key ?? '';
          s = correctSurface(s, key, correction);
          // The platform drops the plane for a while, then reports it under a new id.
          s = trackSurfaces(s, [], gapMs).state;
          const b = horizontalPlane('new', [x, 0.5 + dy, z], w * 1.1, d * 1.1);
          s = trackSurfaces(s, [b], gapMs + 16).state;
          const heir = s.surfaces.find((t) => t.platformId === 'new');
          expect(heir?.key).toBe(key);
          expect(heir?.correction).toBe(correction);
          expect(s.surfaces.filter((t) => t.key === key)).toHaveLength(1);
        },
      ),
    );
  });
});

// ---------- S5: classification ----------

describe('classification with doubt (S5)', () => {
  const plane = fc.record({
    y: fc.double({ min: -1.5, max: 1.6, noNaN: true }),
    w: size,
    d: size,
    x: coord,
    z: coord,
    correction: fc.option(
      fc.constantFrom<'floor' | 'table' | 'wall' | 'ignored'>('floor', 'table', 'wall', 'ignored'),
    ),
  });
  const floorRef = fc.option(
    fc.record({
      y: fc.double({ min: -0.5, max: 0.5, noNaN: true }),
      source: fc.constantFrom<'user' | 'detected'>('user', 'detected'),
    }),
  );

  it('gives one class per stable surface and applies the rules in order', () => {
    fc.assert(
      fc.property(
        fc.array(plane, { maxLength: 8 }),
        fc.double({ min: 1.0, max: 2.0, noNaN: true }),
        floorRef,
        (planes, cameraMaxY, floor) => {
          const surfaces = planes.map((p, i) =>
            stableSurface(
              `s${i}`,
              horizontalPlane(`p${i}`, [p.x, p.y, p.z], p.w, p.d),
              p.correction ?? undefined,
            ),
          );
          const out = classifySurfaces(surfaces, {
            cameraMaxY,
            floor: (floor ?? undefined) as FloorRef | undefined,
          });
          expect(out.map((c) => c.key)).toEqual(surfaces.map((s) => s.key));
          for (const [i, c] of out.entries()) {
            const s = surfaces[i];
            if (!s) continue;
            if (s.correction) {
              expect(c.kind).toBe(s.correction);
              expect(c.doubt).toBe(false);
              continue;
            }
            const y = s.published.centre[1];
            if (cameraMaxY - y > FLOOR_RULES.maxDropM) expect(c.kind).toBe('ignored');
            // Below a floor the person marked, and under it: a mirror image. Elsewhere in
            // the space a lower plane is the same floor measured with drift (FN-032).
            const marked = surfaces
              .filter((m) => m.correction === 'floor')
              .map((m) => m.published.outlineXZ);
            const underMarked =
              marked.length === 0 ||
              coverage(s.published.outlineXZ, marked, REFLECTION.cellM) >= LOCAL_FLOOR.mirrorCover;
            if (floor?.source === 'user' && y < floor.y - FLOOR_RULES.sameLevelM && underMarked)
              expect(c.kind).toBe('ignored');
            // Without a floor nothing but a floor is sure: tables and "floor or table"
            // carry doubt (FN-022), unless a sure floor nearby gives them a height.
            const sureFloor = out.some((o) => o.kind === 'floor' && !o.doubt);
            if (!floor && !sureFloor && c.kind !== 'floor' && c.kind !== 'ignored') {
              expect(['table', 'unknown']).toContain(c.kind);
              expect(c.doubt).toBe(true);
            }
            if (c.kind === 'ignored') expect(c.chip).toBe(false);
          }
        },
      ),
    );
  });

  it('ignores a plane under a large plane at least 12 cm above it (reflection)', () => {
    fc.assert(
      fc.property(
        // Shallow enough that the 2.2 m "too low" rule (checked first) does not apply.
        fc.double({ min: REFLECTION.minGapM, max: 0.7, noNaN: true }),
        fc.double({ min: 0.2, max: 0.9, noNaN: true }),
        coord,
        coord,
        (gap, frac, x, z) => {
          const floor = stableSurface('floor', horizontalPlane('f', [x, 0, z], 3, 3));
          const mirror = stableSurface(
            'mirror',
            horizontalPlane('m', [x, -gap, z], 3 * frac, 3 * frac),
          );
          const out = classifySurfaces([floor, mirror], { cameraMaxY: 1.4, floor: undefined });
          expect(out.find((c) => c.key === 'mirror')).toMatchObject({
            kind: 'ignored',
            reason: 'reflection',
          });
          expect(out.find((c) => c.key === 'floor')?.kind).toBe('floor');
        },
      ),
    );
  });

  it('walls, sides and chips follow the area thresholds', () => {
    fc.assert(
      fc.property(size, size, (w, h) => {
        const s = stableSurface('v', verticalPlane('v', [0, 1, -2], w, h));
        const [c] = classifySurfaces([s], { cameraMaxY: 1.5, floor: undefined });
        const area = w * h;
        expect(c?.kind).toBe(area >= 0.3 ? 'wall' : 'side');
        expect(c?.chip).toBe(area >= 0.15);
      }),
    );
  });

  it('with a known floor, measures tables from it', () => {
    const table = stableSurface('t', horizontalPlane('t', [0, 0.74, 0], 1.2, 0.7));
    const [c] = classifySurfaces([table], { cameraMaxY: 1.5, floor: { y: 0, source: 'detected' } });
    expect(c).toMatchObject({ kind: 'table', doubt: false });
    expect(c?.heightAboveFloorM).toBeCloseTo(0.74, 9);
  });

  it('without a floor, a surface less than 1.0 m below the highest camera point is never a sure floor nor floor evidence (FN-017, FN-021)', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: FLOOR_RULES.minDropM - 0.001, noNaN: true }),
        fc.double({ min: 0.5, max: 3, noNaN: true }),
        (drop, side) => {
          const big = stableSurface('big', horizontalPlane('big', [0, 1.2 - drop, 0], side, side));
          const [c] = classifySurfaces([big], { cameraMaxY: 1.2, floor: undefined });
          const below = drop >= FLOOR_RULES.doubtMinDropM;
          const doubtFloor = below && side * side >= FLOOR_RULES.doubtAreaM2;
          const huge = side * side >= LOCAL_FLOOR.maxTableAreaM2;
          // Large and well below: "Floor?"; well below: "Floor or table?" (FN-022);
          // close under the camera: "Table?", or "Floor or table?" when too large for a
          // table (FN-032). Never a sure floor.
          expect(c).toMatchObject({
            kind: doubtFloor ? 'floor' : below || huge ? 'unknown' : 'table',
            doubt: true,
          });
          expect(isFloorCandidate(1.2 - drop, side * side, 1.2)).toBe(false);
          // And the floor memory never takes it.
          const sys = stepSurfaces(
            { ...EMPTY_SURFACES, tracker: { ...EMPTY_TRACKER, surfaces: [big] } },
            { cameraY: 1.2, nowMs: 5000 },
          );
          expect(sys.state.floor.y).toBeUndefined();
        },
      ),
    );
  });

  it('a horizontal surface first seen through a wall is a reflection; one seen directly is not', () => {
    // A 2 × 2 m wall in the plane z = -1, facing the room (+Z), and a "table" behind it.
    const wall = stableSurface('wall', verticalPlane('w', [0, 1, -1], 2, 2));
    fc.assert(
      fc.property(
        fc.double({ min: -0.6, max: 0.6, noNaN: true }),
        fc.double({ min: 0.2, max: 1.5, noNaN: true }),
        fc.double({ min: 0.3, max: 3, noNaN: true }),
        (x, behind, eyeZ) => {
          const ghost = stableSurface(
            'ghost',
            // Wholly behind the wall, as a mirror image is (its near edge `behind` beyond it).
            horizontalPlane('g', [x, 0.8, -1 - behind - 0.25], 0.5, 0.5),
          );
          const eye: readonly [number, number, number] = [0, 1.2, eyeZ];
          const seen = classifySurfaces([wall, ghost], {
            cameraMaxY: 1.2,
            floor: undefined,
            eyes: new Map([['ghost', { eye, plane: ghost.published }]]),
          });
          expect(seen.find((c) => c.key === 'ghost')).toMatchObject({
            kind: 'ignored',
            reason: 'reflection',
          });
          // The same surface in front of the wall, or without a recorded eye, stays a surface.
          const real = stableSurface(
            'real',
            horizontalPlane('r', [x, 0.8, -1 + behind / 2], 0.5, 0.5),
          );
          const direct = classifySurfaces([wall, real, ghost], {
            cameraMaxY: 1.2,
            floor: undefined,
            eyes: new Map([['real', { eye, plane: real.published }]]),
          });
          expect(direct.find((c) => c.key === 'real')?.kind).toBe('table');
          expect(direct.find((c) => c.key === 'ghost')?.kind).toBe('table');
        },
      ),
    );
  });

  it('a large surface 8 to 25 cm above the floor is "Floor?", not a table (FN-014)', () => {
    fc.assert(
      fc.property(
        fc.double({
          min: FLOOR_RULES.sameLevelM + 0.001,
          max: FLOOR_RULES.lowSurfaceMaxM,
          noNaN: true,
        }),
        (h) => {
          const low = stableSurface('low', horizontalPlane('low', [1, h, 0], 1.5, 1.2));
          const [c] = classifySurfaces([low], {
            cameraMaxY: 1.0,
            floor: { y: 0, source: 'detected' },
          });
          expect(c).toMatchObject({ kind: 'floor', doubt: true, chip: true });
        },
      ),
    );
  });
});

// ---------- S7: floor memory ----------

describe('floor memory (S7)', () => {
  const evidence = fc.array(
    fc.record({
      y: fc.constantFrom(-0.6, -0.3, 0, 0.01, 0.4, 0.8),
      areaM2: fc.constantFrom(0.1, 0.3, 0.6, 1.1, 2),
    }),
    { maxLength: 3 },
  );
  const frames = fc.array(fc.record({ dtMs: fc.integer({ min: 16, max: 3000 }), evidence }), {
    maxLength: 60,
  });

  it('never changes a floor marked by the person', () => {
    fc.assert(
      fc.property(fc.double({ min: -1, max: 1, noNaN: true }), frames, (y, fs) => {
        let mem = setUserFloor(y);
        let t = 0;
        for (const f of fs) {
          t += f.dtMs;
          mem = updateFloor(mem, f.evidence, t);
          expect(mem).toEqual({ y, source: 'user' });
        }
      }),
    );
  });

  it('lowers only with 0.5 m² and rises only after 10 s of 1.0 m² evidence', () => {
    fc.assert(
      fc.property(frames, (fs) => {
        let mem: FloorMemory = {};
        let t = 0;
        const history: { t: number; evidence: { y: number; areaM2: number }[] }[] = [];
        for (const f of fs) {
          t += f.dtMs;
          history.push({ t, evidence: f.evidence });
          const before = mem.y;
          mem = updateFloor(mem, f.evidence, t);
          if (before === undefined || mem.y === undefined || mem.y === before) continue;
          const now = mem.y;
          if (now < before) {
            expect(
              f.evidence.some((e) => e.y === now && e.areaM2 >= FLOOR_MEMORY.lowerMinAreaM2),
            ).toBe(true);
          } else {
            // Never raised while a surface still held the old floor.
            expect(f.evidence.some((e) => Math.abs(e.y - before) <= FLOOR_MEMORY.supportM)).toBe(
              false,
            );
            const window = history.filter((h) => h.t >= t - FLOOR_MEMORY.raiseAfterMs);
            const start = history.find((h) => h.t <= t - FLOOR_MEMORY.raiseAfterMs);
            expect(start).toBeDefined();
            for (const h of window)
              expect(
                h.evidence.some(
                  (e) => Math.abs(e.y - now) <= 0.04 && e.areaM2 >= FLOOR_MEMORY.raiseMinAreaM2,
                ),
              ).toBe(true);
          }
        }
      }),
    );
  });
});

// ---------- S8: grace ----------

describe('candidate grace period (S8)', () => {
  const hit: Candidate = {
    pose: { position: [0, 0, -1], orientation: [0, 0, 0, 1] },
    orientation: 'horizontal',
    distanceM: 1,
  };
  it('reports a candidate only if a hit was seen in the last 300 ms', () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({ dtMs: fc.integer({ min: 1, max: 250 }), present: fc.boolean() }), {
          maxLength: 50,
        }),
        (frames) => {
          let state = EMPTY_GRACE;
          let t = 0;
          let lastHit: number | undefined;
          for (const f of frames) {
            t += f.dtMs;
            if (f.present) lastHit = t;
            const r = graceCandidate(state, f.present ? hit : undefined, t);
            state = r.state;
            const expected = lastHit !== undefined && t - lastHit <= CANDIDATE_GRACE_MS;
            expect(r.candidate !== undefined).toBe(expected);
            expect(r.stale).toBe(expected && !f.present);
          }
        },
      ),
    );
  });
});

// ---------- S9: 1€ filter ----------

describe('1€ filter (S9)', () => {
  it('never overshoots and reproduces a constant input exactly', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            dtMs: fc.integer({ min: 1, max: 100 }),
            v: fc.double({ min: -5, max: 5, noNaN: true }),
          }),
          { minLength: 1, maxLength: 60 },
        ),
        fc.double({ min: -5, max: 5, noNaN: true }),
        (samples, constant) => {
          const f = new OneEuroFilter(RETICLE_FILTER);
          let t = 0;
          let prev: number | undefined;
          for (const s of samples) {
            t += s.dtMs;
            const out = f.filter(s.v, t);
            if (prev === undefined) expect(out).toBe(s.v);
            else {
              const lo = Math.min(prev, s.v) - 1e-12;
              const hi = Math.max(prev, s.v) + 1e-12;
              expect(out).toBeGreaterThanOrEqual(lo);
              expect(out).toBeLessThanOrEqual(hi);
            }
            prev = out;
          }
          const c = createVec3Filter(RETICLE_FILTER);
          for (let i = 0; i < 10; i += 1) {
            // Numeric equality: -0 and +0 are the same position.
            for (const v of c.filter([constant, constant, constant], i * 16))
              expect(v - constant).toBe(0);
          }
        },
      ),
    );
  });
});

// ---------- S10: snap ----------

describe('snap to the surface (S10)', () => {
  /** A point at fractions (u, v) of a w × d rectangle, `offset` above the (tilted) plane. */
  function setup(w: number, d: number, yaw: number, tilt: number, u: number, v: number) {
    const plane = horizontalPlane('p', [0.3, 0.74, -0.2], w, d, yaw, tilt);
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    const x = 0.3 + c * u * w + sn * v * d;
    const z = -0.2 - sn * u * w + c * v * d;
    const [nx, ny, nz] = plane.normal;
    const planeY = 0.74 - (nx * (x - 0.3) + nz * (z + 0.2)) / ny;
    return { plane, x, z, planeY };
  }
  const cand = (x: number, y: number, z: number): Candidate => ({
    pose: { position: [x, y, z], orientation: [0, 0, 0, 1] },
    orientation: 'horizontal',
    distanceM: 1,
  });
  const big = fc.double({ min: 0.5, max: 3, noNaN: true });
  const tilt = fc.double({ min: -0.08, max: 0.08, noNaN: true });

  it('inside the surface: moves only the height onto it, when within 5 cm', () => {
    fc.assert(
      fc.property(
        big,
        big,
        angle,
        tilt,
        fc.double({ min: -0.45, max: 0.45, noNaN: true }),
        fc.double({ min: -0.45, max: 0.45, noNaN: true }),
        fc.double({ min: -0.2, max: 0.2, noNaN: true }),
        (w, d, yaw, t, u, v, offset) => {
          const { plane, x, z, planeY } = setup(w, d, yaw, t, u, v);
          const r = snapCandidate(cand(x, planeY + offset, z), [{ key: 'p', plane }]);
          const p = r.candidate.pose.position;
          expect(p[0]).toBe(x);
          expect(p[2]).toBe(z);
          if (Math.abs(offset) <= SNAP_MAX_M) {
            expect(r.surfaceKey).toBe('p');
            expect(p[1]).toBeCloseTo(planeY, 9);
          } else {
            expect(r.surfaceKey).toBeUndefined();
            expect(p[1]).toBe(planeY + offset);
          }
        },
      ),
    );
  });

  it('outside the surface: never moves the candidate', () => {
    fc.assert(
      fc.property(
        big,
        big,
        angle,
        tilt,
        fc.double({ min: 0.7, max: 2, noNaN: true }),
        fc.double({ min: -2, max: 2, noNaN: true }),
        fc.double({ min: -0.05, max: 0.05, noNaN: true }),
        (w, d, yaw, t, u, v, offset) => {
          const { plane, x, z, planeY } = setup(w, d, yaw, t, u, v);
          const r = snapCandidate(cand(x, planeY + offset, z), [{ key: 'p', plane }]);
          expect(r.surfaceKey).toBeUndefined();
          expect(r.candidate.pose.position).toEqual([x, planeY + offset, z]);
        },
      ),
    );
  });
});

// ---------- system and guidance ----------

describe('surface system', () => {
  it('keeps the floor when a large low table is a floor candidate by height (found in the emulated room)', () => {
    let sys = EMPTY_SURFACES;
    const floor = horizontalPlane('f', [0, -1.6, -0.5], 5, 5.8);
    // 1.25 m², 1.0 m below the camera: passes the floor geometry rule.
    const lowTable = horizontalPlane('t', [0, -1.15, -2.78], 1.9, 0.66);
    for (let i = 0; i <= 1500; i += 1)
      sys = stepSurfaces(sys, {
        observations: [floor, lowTable],
        cameraY: -0.15,
        nowMs: i * 16,
      }).state;
    expect(sys.floor.y).toBeCloseTo(-1.6, 6);
    const table = sys.classified.find((c) => c.kind === 'table');
    expect(table?.heightAboveFloorM).toBeCloseTo(0.45, 6);
  });

  it('finds the floor and a table in a simulated room, and keeps a correction', () => {
    let sys = EMPTY_SURFACES;
    const floor = horizontalPlane('f', [0, 0, 0], 4, 4);
    const table = horizontalPlane('t', [0.5, 0.74, -1], 1.2, 0.7);
    for (let i = 0; i <= 80; i += 1)
      sys = stepSurfaces(sys, { observations: [floor, table], cameraY: 1.45, nowMs: i * 16 }).state;
    const kinds = Object.fromEntries(sys.classified.map((c) => [c.key, c]));
    expect(sys.floor).toMatchObject({ y: 0, source: 'detected' });
    expect(
      Object.values(kinds)
        .map((c) => c.kind)
        .sort(),
    ).toEqual(['floor', 'table']);
    const tableKey = sys.classified.find((c) => c.kind === 'table')?.key ?? '';
    expect(sys.classified.find((c) => c.key === tableKey)?.heightAboveFloorM).toBeCloseTo(0.74, 6);

    sys = correctSurfaceKind(sys, tableKey, 'ignored');
    sys = stepSurfaces(sys, { observations: [floor, table], cameraY: 1.45, nowMs: 2000 }).state;
    expect(sys.classified.find((c) => c.key === tableKey)).toMatchObject({
      kind: 'ignored',
      reason: 'user',
    });
  });

  it('reclassifies growing planes at most every 200 ms, corrections at once (FN-014)', () => {
    let sys = EMPTY_SURFACES;
    const floor = horizontalPlane('f', [0, 0, 0], 4, 4);
    let t = 0;
    for (; t <= 1600; t += 16)
      sys = stepSurfaces(sys, {
        observations: [floor, horizontalPlane('t', [0.5, 0.74, -1], 1.2, 0.7)],
        cameraY: 1.45,
        nowMs: t,
      }).state;
    // The table grows 3 cm every frame for 1 s: past the hysteresis every time.
    let runs = 0;
    const start = t;
    for (let i = 1; t <= start + 1000; i += 1, t += 16) {
      const before = sys.classified;
      sys = stepSurfaces(sys, {
        observations: [floor, horizontalPlane('t', [0.5, 0.74, -1], 1.2 + 0.03 * i, 0.7)],
        cameraY: 1.45,
        nowMs: t,
      }).state;
      if (sys.classified !== before) runs += 1;
    }
    expect(runs).toBeGreaterThanOrEqual(4);
    expect(runs).toBeLessThanOrEqual(6);
    const tableKey = sys.classified.find((c) => c.kind === 'table')?.key ?? '';
    const before = sys.classified;
    sys = correctSurfaceKind(sys, tableKey, 'ignored');
    sys = stepSurfaces(sys, { observations: [floor], cameraY: 1.45, nowMs: t }).state;
    expect(sys.classified).not.toBe(before);
    expect(sys.classified.find((c) => c.key === tableKey)?.reason).toBe('user');
  });

  it('says what is missing while scanning', () => {
    const base = { candidate: false, need: 'horizontal' as const, surfaces: [] };
    expect(scanHint({ ...base, tracking: 'initializing' })).toBe('starting');
    expect(scanHint({ ...base, tracking: 'lost' })).toBe('lost');
    expect(scanHint({ ...base, tracking: 'tracking' })).toBe('move');
    expect(scanHint({ ...base, tracking: 'tracking', candidate: true })).toBe('tap');
    expect(scanHint({ ...base, tracking: 'tracking', need: 'vertical' })).toBe('needVertical');
  });
});
