import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../geometry.ts';
import { distance } from '../geometry.ts';
import {
  ALIGN,
  expectedErrorM,
  frameFromPoints,
  fromWorldFrame,
  nearMiss,
  pairMatches,
  returnErrorM,
  separationM,
  toWorldFrame,
  type Frame,
} from './align.ts';
import { FAR, farBlockedByDepth, farHit, farUncertaintyM } from './far.ts';
import {
  addMark,
  clearMarks,
  EMPTY_MARKS,
  MARKS,
  removeMark,
  restoreMarks,
  undoMark,
  type MarkList,
} from './marks.ts';
import { parseSpace, spaceSchema } from './space-schema.ts';

const coord = fc.double({ min: -20, max: 20, noNaN: true });
const vec = fc.tuple(coord, fc.double({ min: -2, max: 2, noNaN: true }), coord);
const near = (a: Vec3, b: Vec3, eps = 1e-6): boolean => distance(a, b) <= eps;

// ---------- far placement ----------

describe('far placement (F1 to F3)', () => {
  const dirArb = fc.tuple(
    fc.double({ min: -1, max: 1, noNaN: true }),
    fc.double({ min: -1, max: 0.2, noNaN: true }),
    fc.double({ min: -1, max: 1, noNaN: true }),
  );

  it('F1/F2: the point lies on the floor and on the ray, or there is a reason for none', () => {
    fc.assert(
      fc.property(vec, dirArb, fc.double({ min: -2, max: 2, noNaN: true }), (o, d, floorY) => {
        const hit = farHit(o, d, floorY, 60);
        const len = Math.hypot(...d);
        const h = o[1] - floorY;
        const depression =
          len > 0 ? (Math.atan2(-d[1], Math.hypot(d[0], d[2])) * 180) / Math.PI : 0;
        if (!hit) {
          // Refused: no direction, not above the floor, too flat, or too far.
          if (len > 0 && h > 0 && depression >= FAR.minDepressionDeg) {
            const t = h / (-d[1] / len);
            const dist = t * (Math.hypot(d[0], d[2]) / len);
            expect(dist).toBeGreaterThan(60);
          }
          return;
        }
        expect(h).toBeGreaterThan(0);
        expect(depression).toBeGreaterThanOrEqual(FAR.minDepressionDeg - 1e-9);
        expect(hit.point[1]).toBeCloseTo(floorY, 9);
        // On the ray, in front: point − origin is a positive multiple of the direction.
        const v: Vec3 = [hit.point[0] - o[0], hit.point[1] - o[1], hit.point[2] - o[2]];
        const k = Math.hypot(...v) / len;
        expect(near(v, [d[0] * k, d[1] * k, d[2] * k], 1e-6 * Math.max(1, k))).toBe(true);
        expect(hit.distanceM).toBeLessThanOrEqual(60 + 1e-9);
      }),
    );
  });

  it('F2: a ray less than 3° below the horizon gives nothing', () => {
    fc.assert(
      fc.property(fc.double({ min: -10, max: 2.99, noNaN: true }), (deg) => {
        const a = (deg * Math.PI) / 180;
        expect(farHit([0, 1.4, 0], [Math.cos(a), -Math.sin(a), 0], 0, 1e6)).toBeUndefined();
      }),
    );
  });

  it('F3: the uncertainty is never negative and grows with distance at a fixed height', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.3, max: 3, noNaN: true }),
        fc.double({ min: 3, max: 80, noNaN: true }),
        fc.double({ min: 3, max: 80, noNaN: true }),
        (h, a1, a2) => {
          const [steep, shallow] = a1 >= a2 ? [a1, a2] : [a2, a1];
          const uSteep = farUncertaintyM(h, steep);
          const uShallow = farUncertaintyM(h, shallow);
          expect(uSteep).toBeGreaterThanOrEqual(0);
          // A shallower ray reaches farther and is less certain.
          expect(uShallow).toBeGreaterThanOrEqual(uSteep - 1e-9);
        },
      ),
    );
    // About 26.7 m at 1.4 m height and 3°; a 0.5° error then moves it by several metres.
    const hit = farHit([0, 1.4, 0], [Math.cos(0.0524), -Math.sin(0.0524), 0], 0);
    expect(hit?.distanceM).toBeCloseTo(26.7, 0);
    expect(hit?.uncertaintyM).toBeGreaterThan(4);
  });

  it('F4: depth blocks a far point only when something real is clearly in front of it', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 1, max: 60, noNaN: true }),
        fc.array(fc.option(fc.double({ min: 0.05, max: 80, noNaN: true }), { nil: undefined }), {
          maxLength: 9,
        }),
        (pointM, depths) => {
          const valid = depths.filter((d): d is number => d !== undefined);
          const margin = Math.max(FAR.depthMarginM, FAR.depthMarginRel * pointM);
          const blocked = farBlockedByDepth(pointM, depths);
          // Too few readings: nothing is known, nothing is blocked.
          if (valid.length < FAR.depthMinSamples) expect(blocked).toBe(false);
          // Every reading clearly in front: blocked; none clearly in front: never blocked.
          if (valid.length >= FAR.depthMinSamples && valid.every((d) => d < pointM - margin))
            expect(blocked).toBe(true);
          if (valid.every((d) => d >= pointM - margin)) expect(blocked).toBe(false);
        },
      ),
    );
    // FN-030: a plain wall 2 m away in front of a far point 6.5 m away.
    expect(farBlockedByDepth(6.5, [2, 2.1, 1.9, undefined, 2])).toBe(true);
    // The open floor at the far point itself, read with depth noise.
    expect(farBlockedByDepth(6.5, [6.1, 6.9, 5.4])).toBe(false);
  });
});

// ---------- marks ----------

describe('marks (M1)', () => {
  const op = fc.oneof(
    fc.record({ t: fc.constant('add' as const), kind: fc.constantFrom('a', 'b', 'c') }),
    fc.record({ t: fc.constant('undo' as const) }),
    fc.record({ t: fc.constant('remove' as const), i: fc.nat(30) }),
    fc.record({ t: fc.constant('clear' as const) }),
  );

  it('unique ids, undo removes the last added, never more than max, clear leaves none', () => {
    fc.assert(
      fc.property(fc.array(op, { maxLength: 120 }), fc.integer({ min: 1, max: 25 }), (ops, max) => {
        let list: MarkList = EMPTY_MARKS;
        const seen = new Set<string>();
        for (const o of ops) {
          if (o.t === 'add') {
            const r = addMark(
              list,
              { kind: o.kind, p: [0, 0, 0], orientation: 'horizontal', far: false, atMs: 0 },
              max,
            );
            if ('error' in r) expect(list.marks.length).toBe(max);
            else {
              expect(seen.has(r.mark.id)).toBe(false);
              seen.add(r.mark.id);
            }
            list = r.list;
          } else if (o.t === 'undo') {
            const last = list.marks.at(-1);
            const r = undoMark(list);
            expect(r.removed).toEqual(last);
            expect(r.list.marks).toEqual(list.marks.slice(0, -1));
            list = r.list;
          } else if (o.t === 'remove') {
            const target = list.marks[o.i % Math.max(1, list.marks.length)];
            list = target ? removeMark(list, target.id) : list;
            if (target) expect(list.marks.some((m) => m.id === target.id)).toBe(false);
          } else {
            list = clearMarks(list);
            expect(list.marks).toHaveLength(0);
          }
          expect(list.marks.length).toBeLessThanOrEqual(max);
          expect(new Set(list.marks.map((m) => m.id)).size).toBe(list.marks.length);
        }
        // Restoring continues the sequence: no id is reused.
        const restored = restoreMarks(list.marks);
        const r = addMark(restored, {
          kind: 'a',
          p: [0, 0, 0],
          orientation: 'vertical',
          far: false,
          atMs: 1,
        });
        if (!('error' in r)) expect(list.marks.some((m) => m.id === r.mark.id)).toBe(false);
      }),
    );
    expect(MARKS.max).toBe(200);
  });
});

// ---------- alignment ----------

describe('two-point alignment (A1 to A5)', () => {
  const pairArb = fc.tuple(vec, vec).filter(([a, b]) => separationM(a, b) >= ALIGN.minSeparationM);

  it('A1: with exact taps, saved points come back where they were, distances kept', () => {
    fc.assert(
      fc.property(
        pairArb,
        fc.array(vec, { minLength: 1, maxLength: 8 }),
        fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
        vec,
        (pair, points, turn, move) => {
          const [a, b] = pair;
          const saved = frameFromPoints(a, b);
          if ('error' in saved) return;
          // The next session's world differs by a turn about +y and a move.
          const session: Frame = { origin: move, yaw: turn };
          const a2 = toWorldFrame(session, a);
          const b2 = toWorldFrame(session, b);
          const next = frameFromPoints(a2, b2);
          if ('error' in next) throw new Error('separation is kept by a rigid move');
          expect(next.separationM).toBeCloseTo(saved.separationM, 9);
          for (const p of points) {
            const inFrame = fromWorldFrame(saved.frame, p);
            const back = toWorldFrame(next.frame, inFrame);
            expect(near(back, toWorldFrame(session, p), 1e-6)).toBe(true);
          }
          expect(near(toWorldFrame(next.frame, [0, 0, 0]), a2, 1e-9)).toBe(true);
        },
      ),
    );
  });

  it('A1: a different A height moves every point by the same offset', () => {
    fc.assert(
      fc.property(pairArb, vec, fc.double({ min: -0.3, max: 0.3, noNaN: true }), (pair, p, dy) => {
        const [a, b] = pair;
        const f1 = frameFromPoints(a, b);
        const f2 = frameFromPoints([a[0], a[1] + dy, a[2]], b);
        if ('error' in f1 || 'error' in f2) return;
        const local = fromWorldFrame(f1.frame, p);
        const w = toWorldFrame(f2.frame, local);
        expect(w[1] - p[1]).toBeCloseTo(dy, 9);
        expect(Math.hypot(w[0] - p[0], w[2] - p[2])).toBeLessThan(1e-9);
      }),
    );
  });

  it('A2: frame → world → frame returns every point', () => {
    fc.assert(
      fc.property(vec, fc.double({ min: -7, max: 7, noNaN: true }), vec, (origin, yaw, p) => {
        const f: Frame = { origin, yaw };
        expect(near(fromWorldFrame(f, toWorldFrame(f, p)), p, 1e-9)).toBe(true);
        expect(near(toWorldFrame(f, fromWorldFrame(f, p)), p, 1e-9)).toBe(true);
      }),
    );
  });

  it('A3: a new pair matches exactly within max(8 cm, 6 %) (FN-027)', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.5, max: 30, noNaN: true }),
        fc.double({ min: -3, max: 3, noNaN: true }),
        (d, delta) => {
          const tol = Math.max(ALIGN.mismatchAbsM, ALIGN.mismatchRel * d);
          expect(tol).toBeGreaterThanOrEqual(0.08);
          expect(pairMatches(d, d + delta)).toBe(Math.abs(delta) <= tol);
        },
      ),
    );
  });

  it('A4: pairs closer than 0.5 m on the floor plane are refused', () => {
    fc.assert(
      fc.property(
        vec,
        fc.double({ min: 0, max: 0.499, noNaN: true }),
        fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
        fc.double({ min: -1, max: 1, noNaN: true }),
        (a, s, ang, dy) => {
          const b: Vec3 = [a[0] + s * Math.cos(ang), a[1] + dy, a[2] + s * Math.sin(ang)];
          expect(frameFromPoints(a, b)).toEqual({ error: 'too-close' });
        },
      ),
    );
  });

  it('A5: the expected error is at least the tap error and grows with the distance from A', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 50, noNaN: true }),
        fc.double({ min: 0, max: 50, noNaN: true }),
        fc.double({ min: 0.5, max: 10, noNaN: true }),
        (r1, r2, d) => {
          const [lo, hi] = r1 <= r2 ? [r1, r2] : [r2, r1];
          expect(expectedErrorM(lo, d)).toBeGreaterThanOrEqual(ALIGN.tapErrorM);
          expect(expectedErrorM(hi, d)).toBeGreaterThanOrEqual(expectedErrorM(lo, d));
        },
      ),
    );
    // 2 cm taps 1 m apart: 10 cm of error at 2 m from A.
    expect(expectedErrorM(2, 1)).toBeCloseTo(0.1, 12);
  });

  it('A6: a return accepted with a difference never claims less error than a perfect pair', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 50, noNaN: true }),
        fc.double({ min: 0.5, max: 10, noNaN: true }),
        fc.double({ min: -3, max: 3, noNaN: true }),
        fc.double({ min: -3, max: 3, noNaN: true }),
        (r, d, m1, m2) => {
          const [lo, hi] = Math.abs(m1) <= Math.abs(m2) ? [m1, m2] : [m2, m1];
          expect(returnErrorM(r, d, lo)).toBeGreaterThanOrEqual(expectedErrorM(r, d));
          expect(returnErrorM(r, d, hi)).toBeGreaterThanOrEqual(returnErrorM(r, d, lo));
          // At least one tap was off by half the difference.
          expect(returnErrorM(r, d, hi)).toBeGreaterThanOrEqual(Math.abs(hi) / 2 - 1e-12);
        },
      ),
    );
    // The FN-029 pair, 0.56 m saved and 2.66 m tapped, marks 1 m away: not ±7 cm.
    expect(returnErrorM(1, 0.56, 2.1)).toBeGreaterThan(3);
    expect(returnErrorM(1, 0.56, 0)).toBeCloseTo(expectedErrorM(1, 0.56), 12);
  });
});

describe('space schema', () => {
  it('accepts a saved space and refuses broken ones', () => {
    const ok = {
      version: 1,
      appId: 'hello-ar',
      id: 'home',
      separationM: 1.2,
      heightsM: [0.8, 0.8],
      marks: [
        { id: 'm1', kind: 'exit', p: [1, 0, 2], orientation: 'horizontal', far: false, atMs: 3 },
      ],
      savedAt: '2026-12-03T08:00:00.000Z',
    };
    expect(parseSpace(ok)).toBeDefined();
    expect(spaceSchema.safeParse({ ...ok, version: 2 }).success).toBe(false);
    expect(parseSpace({ ...ok, separationM: 0.2 })).toBeUndefined();
    expect(
      parseSpace({ ...ok, marks: [{ ...ok.marks[0], p: [1, Number.NaN, 2] }] }),
    ).toBeUndefined();
  });
});

describe('a near miss (FN-027)', () => {
  it('is any difference up to 20 cm, and every match is one', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.5, max: 10, noNaN: true }),
        fc.double({ min: -0.5, max: 0.5, noNaN: true }),
        (d, delta) => {
          expect(nearMiss(d, d + delta)).toBe(Math.abs(delta) <= ALIGN.nearMissM);
          if (pairMatches(d, d + delta) && ALIGN.mismatchRel * d <= ALIGN.nearMissM)
            expect(nearMiss(d, d + delta)).toBe(true);
        },
      ),
    );
  });
});
