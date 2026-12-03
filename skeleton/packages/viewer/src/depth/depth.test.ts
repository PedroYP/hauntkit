import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../geometry.ts';
import { depthAtView, IDENTITY_UV, metresBuffer, toBufferUV, type DepthFrame } from './frame.ts';
import { projectView, ringNormal, transformPoint, unprojectView, windowDepth } from './geometry.ts';
import {
  DEPTH,
  depthStatus,
  depthWanted,
  floorBandM,
  isFresh,
  occlusionBiasM,
  stepSupportCheck,
  SUPPORT_CHECK,
  supportHeightM,
} from './rules.ts';

/** A phone-like perspective projection (column-major), slightly off-centre. */
function projection(fovYDeg = 60, aspect = 0.46, near = 0.01, far = 200, cx = 0.01, cy = -0.02) {
  const f = 1 / Math.tan((fovYDeg * Math.PI) / 360);
  const p = new Array<number>(16).fill(0);
  p[0] = f / aspect;
  p[5] = f;
  p[8] = cx;
  p[9] = cy;
  p[10] = (far + near) / (near - far);
  p[11] = -1;
  p[14] = (2 * far * near) / (near - far);
  return p;
}

const unitArb = fc.double({ min: 0, max: 1, noNaN: true });
const depthArb = fc.double({ min: 0.05, max: 20, noNaN: true });

describe('rules (D1, D2, D6)', () => {
  it('D1: the bias is between 2 and 6 cm and never decreases with distance', () => {
    fc.assert(
      fc.property(depthArb, depthArb, (a, b) => {
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        expect(occlusionBiasM(lo)).toBeGreaterThanOrEqual(DEPTH.biasBaseM);
        expect(occlusionBiasM(hi)).toBeLessThanOrEqual(DEPTH.biasMaxM);
        expect(occlusionBiasM(lo)).toBeLessThanOrEqual(occlusionBiasM(hi));
      }),
    );
  });

  it('D2: the floor band stays within [2.5, 20] cm, follows the formula and grows with the noise', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: -0.5, max: 0.5, noNaN: true }), { minLength: 12, maxLength: 80 }),
        fc.double({ min: 1, max: 4, noNaN: true }),
        (residuals, k) => {
          const band = floorBandM(residuals);
          expect(band).toBeDefined();
          if (band === undefined) return;
          expect(band).toBeGreaterThanOrEqual(DEPTH.bandMinM);
          expect(band).toBeLessThanOrEqual(DEPTH.bandMaxM);
          const louder = floorBandM(residuals.map((r) => r * k));
          expect(louder ?? 0).toBeGreaterThanOrEqual(band - 1e-12);
        },
      ),
    );
    expect(floorBandM(Array.from({ length: 20 }, () => 0.02))).toBeCloseTo(1.4 * 0.02 + 0.01, 12);
    expect(floorBandM([0.01, 0.02])).toBeUndefined();
  });

  it('D6: occlusion uses frames up to 250 ms old, queries up to 800 ms', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5000 }),
        fc.integer({ min: -100, max: 2000 }),
        (t, age) => {
          expect(isFresh(t, t + age, DEPTH.occlusionFreshMs)).toBe(age >= 0 && age <= 250);
          expect(isFresh(t, t + age, DEPTH.queryFreshMs)).toBe(age >= 0 && age <= 800);
        },
      ),
    );
    expect(isFresh(undefined, 10, 250)).toBe(false);
  });

  it('status and activity: depth runs only while something uses it', () => {
    const base = { available: true, wanted: true, validShare: 0.8, nowMs: 1000 };
    expect(depthStatus({ ...base, available: false })).toBe('unavailable');
    expect(depthStatus({ ...base, wanted: false })).toBe('off');
    expect(depthStatus(base)).toBe('waiting');
    expect(depthStatus({ ...base, lastFrameMs: 900 })).toBe('ok');
    expect(depthStatus({ ...base, lastFrameMs: 500 })).toBe('stale');
    const on = { occlusion: true, placed: true, tier: 'medium' as const, nowMs: 5000 };
    expect(depthWanted(on)).toBe(true);
    expect(depthWanted({ ...on, placed: false })).toBe(false);
    expect(depthWanted({ ...on, tier: 'low' })).toBe(false);
    expect(depthWanted({ ...on, occlusion: false, lastQueryMs: 4000 })).toBe(true);
    expect(depthWanted({ ...on, occlusion: false, lastQueryMs: 2000 })).toBe(false);
  });
});

describe('sampling (D3)', () => {
  const frame = (data: Uint16Array, w: number, h: number, uv = IDENTITY_UV): DepthFrame => ({
    width: w,
    height: h,
    data,
    rawValueToMeters: 0.001,
    uvTransform: uv,
    timeMs: 0,
  });

  it('reads the value at the transformed coordinates; invalid and outside points give nothing', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 1, max: 12 }),
        unitArb,
        unitArb,
        (w, h, u, v) => {
          const data = new Uint16Array(w * h).map((_, i) => (i % 5 === 0 ? 0 : 500 + i));
          const f = frame(data, w, h);
          const col = Math.min(w - 1, Math.floor(u * w));
          const row = Math.min(h - 1, Math.floor(v * h));
          const raw = data[row * w + col] ?? 0;
          const d = depthAtView(f, u, v);
          if (raw === 0) expect(d).toBeUndefined();
          else expect(d).toBeCloseTo(raw * 0.001, 12);
          expect(depthAtView(f, u + 1.01, v)).toBeUndefined();
          expect(depthAtView(f, u, -0.01)).toBeUndefined();
        },
      ),
    );
  });

  it('applies the view-to-buffer transform (a landscape buffer for a portrait view)', () => {
    // Rotate 90°: buffer x = v, buffer y = 1 − u.
    const rot = [0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 1];
    expect(toBufferUV(rot, 0.25, 0.75)).toEqual([0.75, 0.75]);
    const data = new Uint16Array([1000, 2000, 3000, 4000]); // 2 × 2
    const f = frame(data, 2, 2, rot);
    // u = 0.1, v = 0.9 → buffer (0.9, 0.9) → row 1, col 1 → 4000.
    expect(depthAtView(f, 0.1, 0.9)).toBeCloseTo(4, 12);
    expect(Array.from(metresBuffer(f))).toEqual([1, 2, 3, 4]);
  });
});

describe('geometry (D4, D5)', () => {
  const proj = projection();

  it('D4: projecting an unprojected point returns its view coordinates and depth', () => {
    fc.assert(
      fc.property(unitArb, unitArb, depthArb, (u, v, d) => {
        const p = unprojectView(u, v, d, proj);
        expect(p[2]).toBeCloseTo(-d, 9);
        const back = projectView(p, proj);
        expect(back?.u).toBeCloseTo(u, 9);
        expect(back?.v).toBeCloseTo(v, 9);
        expect(back?.d).toBeCloseTo(d, 9);
        const w = windowDepth(d, proj);
        expect(w).toBeGreaterThanOrEqual(0);
        expect(w).toBeLessThanOrEqual(1);
      }),
    );
  });

  it('window depth grows with distance, so a nearer real point hides a farther virtual one', () => {
    fc.assert(
      fc.property(depthArb, depthArb, (a, b) => {
        fc.pre(Math.abs(a - b) > 1e-3);
        const [near, far] = a < b ? [a, b] : [b, a];
        expect(windowDepth(near, proj)).toBeLessThan(windowDepth(far, proj));
      }),
    );
  });

  it('transforms points with a column-major matrix', () => {
    const m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 2, 3, 4, 1];
    expect(transformPoint(m, [1, 1, 1])).toEqual([3, 4, 5]);
  });

  /** Ray-plane intersection: the view-space point under (u, v) on the plane n · p = c. */
  function planeSampler(n: Vec3, c: number, spike?: { u: number; v: number }) {
    return (u: number, v: number): Vec3 | undefined => {
      const dir = unprojectView(u, v, 1, proj);
      const denom = n[0] * dir[0] + n[1] * dir[1] + n[2] * dir[2];
      if (Math.abs(denom) < 1e-6) return undefined;
      let t = c / denom;
      if (!(t > 0.05)) return undefined;
      if (spike && Math.abs(u - spike.u) < 1e-9 && Math.abs(v - spike.v) < 1e-9) t *= 1.3;
      return unprojectView(u, v, t, proj);
    };
  }

  const angleDeg = (a: Vec3, b: Vec3): number =>
    (Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180) / Math.PI;

  it('D5: on a plane, the ring normal is within 2° of the plane normal, unit and facing the camera', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -0.8, max: 0.8, noNaN: true }),
        fc.double({ min: -0.8, max: 0.8, noNaN: true }),
        fc.double({ min: 0.5, max: 4, noNaN: true }),
        fc.double({ min: 0.3, max: 0.7, noNaN: true }),
        fc.double({ min: 0.3, max: 0.7, noNaN: true }),
        fc.boolean(),
        (a, b, dist, u, v, withSpike) => {
          // A plane facing the camera roughly: normal towards +z (the camera looks down −z).
          const raw: Vec3 = [a, b, 1];
          const len = Math.hypot(...raw);
          const n: Vec3 = [raw[0] / len, raw[1] / len, raw[2] / len];
          const c = -dist * n[2]; // passes through (0, 0, −dist)
          const spike = withSpike ? { u: u + 0.02, v } : undefined;
          const sample = planeSampler(n, c, spike);
          fc.pre(sample(u, v) !== undefined);
          const got = ringNormal(sample, u, v);
          expect(got).toBeDefined();
          if (!got) return;
          expect(Math.hypot(...got)).toBeCloseTo(1, 9);
          const centre = sample(u, v) as Vec3;
          expect(got[0] * -centre[0] + got[1] * -centre[1] + got[2] * -centre[2]).toBeGreaterThan(
            0,
          );
          expect(angleDeg(got, n)).toBeLessThan(2);
        },
      ),
      // A steep plane with a bad neighbour: one 30° cut left a 5.5° error (job t08-b).
      { examples: [[0.7943913857995, 0.7999999999999836, 0.5, 0.37398084350938776, 0.3, true]] },
    );
  });
});

describe('the support check (D7, D8; TR-19, FN-024, FN-025)', () => {
  it('D7: points of a real floor at any offset within the window give that floor, whatever stands far away', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -0.19, max: 0.19, noNaN: true }),
        fc.array(
          fc.tuple(
            fc.double({ min: -0.55, max: 0.55, noNaN: true }),
            fc.double({ min: -0.4, max: 0.4, noNaN: true }),
          ),
          {
            minLength: SUPPORT_CHECK.minPoints,
            maxLength: 60,
          },
        ),
        fc.array(
          fc.tuple(
            fc.double({ min: 1, max: 3, noNaN: true }),
            fc.double({ min: -1, max: 1, noNaN: true }),
          ),
          { maxLength: 20 },
        ),
        (offset, near, far) => {
          const base: Vec3 = [0.3, -0.9, -1.2];
          // The floor, `offset` from the base, within the radius (|x|, |z| ≤ 0.4 keeps it inside).
          const floor = near.map(
            ([dx, dz]) => [base[0] + dx * 0.7, base[1] + offset, base[2] + dz] as Vec3,
          );
          // A wall and furniture far away, or far above, never count.
          const other = far.map(
            ([dx, dy]) => [base[0] + dx, base[1] + 0.5 + Math.abs(dy), base[2]] as Vec3,
          );
          const y = supportHeightM([...floor, ...other], base);
          expect(y).toBeCloseTo(base[1] + offset, 9);
        },
      ),
    );
  });

  it('D7: a noisy measurement, spread wider than 4 cm, gives no height (FN-026)', () => {
    fc.assert(
      fc.property(
        fc.double({ min: SUPPORT_CHECK.maxSpreadM + 0.005, max: 0.38, noNaN: true }),
        (spread) => {
          const base: Vec3 = [0, -1, 0];
          // Half the points at one height, half at another: the interquartile range is the spread.
          const pts = Array.from(
            { length: 40 },
            (_, i) => [((i % 8) - 4) * 0.05, -1 - 0.19 + (i % 2) * spread, 0.1] as Vec3,
          );
          expect(supportHeightM(pts, base)).toBeUndefined();
        },
      ),
    );
  });

  it('D7: too few points near the base give no height', () => {
    const base: Vec3 = [0, 0, 0];
    const few = Array.from(
      { length: SUPPORT_CHECK.minPoints - 1 },
      (_, i) => [i * 0.01, 0.05, 0] as Vec3,
    );
    expect(supportHeightM(few, base)).toBeUndefined();
    const outside = Array.from({ length: 40 }, (_, i) => [1 + i * 0.01, 0, 0] as Vec3);
    expect(supportHeightM(outside, base)).toBeUndefined();
  });

  it('D8: a height is confirmed only after three agreeing measurements in a row; a gap starts over', () => {
    fc.assert(
      fc.property(
        fc.array(fc.option(fc.double({ min: -1.1, max: -0.7, noNaN: true }), { nil: undefined }), {
          maxLength: 40,
        }),
        (measurements) => {
          let heights: number[] = [];
          const run: (number | undefined)[] = [];
          for (const m of measurements) {
            const r = stepSupportCheck(heights, m);
            heights = r.heights;
            if (m === undefined) {
              run.length = 0;
              expect(r.confirmedY).toBeUndefined();
              continue;
            }
            run.push(m);
            const last = run.slice(-SUPPORT_CHECK.needed) as number[];
            if (r.confirmedY !== undefined) {
              expect(last).toHaveLength(SUPPORT_CHECK.needed);
              expect(Math.max(...last) - Math.min(...last)).toBeLessThanOrEqual(
                SUPPORT_CHECK.agreeM,
              );
              expect(r.confirmedY).toBeGreaterThanOrEqual(Math.min(...last));
              expect(r.confirmedY).toBeLessThanOrEqual(Math.max(...last));
              run.length = 0;
            }
          }
        },
      ),
    );
  });
});
