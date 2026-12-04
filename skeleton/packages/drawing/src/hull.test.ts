import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { hullField, meshVolume, surfaceNets, type RawMesh } from './hull.ts';
import { addsShape, nextView, sizesToAsk, SUBJECTS, VIEW_STANDARD, VIEWS_MAX } from './views.ts';

const disc = (n: number, rx: number, ry: number): Uint8Array => {
  const m = new Uint8Array(n * n);
  for (let y = 0; y < n; y += 1)
    for (let x = 0; x < n; x += 1)
      m[y * n + x] = ((x + 0.5 - n / 2) / rx) ** 2 + ((y + 0.5 - n / 2) / ry) ** 2 <= 1 ? 1 : 0;
  return m;
};

function closed(mesh: RawMesh): boolean {
  const edges = new Map<string, number>();
  for (let t = 0; t < mesh.indices.length; t += 3)
    for (let k = 0; k < 3; k += 1) {
      const p = mesh.indices[t + k] ?? 0;
      const q = mesh.indices[t + ((k + 1) % 3)] ?? 0;
      const key = p < q ? `${p},${q}` : `${q},${p}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  return [...edges.values()].every((n) => n === 2);
}

describe('DW-06: shape from two to four views', () => {
  it('a front circle and a side circle give a sphere, not the 27 % larger hull', () => {
    const n = 48;
    const r = 20;
    const c = disc(n, r, r);
    const mesh = surfaceNets(hullField({ front: c, fx: n, side: c, sz: n, rows: n }));
    expect(closed(mesh)).toBe(true);
    const v = meshVolume(mesh.positions, mesh.indices);
    const sphere = (4 / 3) * Math.PI * r ** 3;
    // Outward faces: a positive volume, within 6 % of the sphere's.
    expect(v).toBeGreaterThan(0);
    expect(Math.abs(v / sphere - 1)).toBeLessThan(0.06);
  });

  it('the side view sets the thickness: a thin side makes a thin model', () => {
    const n = 40;
    const front = disc(n, 16, 18);
    const thin = disc(n, 5, 18);
    const thick = disc(n, 15, 18);
    const depth = (side: Uint8Array): number => {
      const m = surfaceNets(hullField({ front, fx: n, side, sz: n, rows: n }));
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 2; i < m.positions.length; i += 3) {
        lo = Math.min(lo, m.positions[i] ?? 0);
        hi = Math.max(hi, m.positions[i] ?? 0);
      }
      return hi - lo;
    };
    const a = depth(thin);
    const b = depth(thick);
    expect(a).toBeGreaterThan(8);
    expect(a).toBeLessThan(12);
    expect(b).toBeGreaterThan(27);
    expect(b).toBeLessThan(32);
  });

  it(
    'a top view cuts the shape; the model is closed for random ellipses',
    { timeout: 30_000 },
    () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 8, max: 18 }),
          fc.integer({ min: 8, max: 18 }),
          fc.integer({ min: 6, max: 18 }),
          (rx, ry, rz) => {
            const n = 40;
            const front = disc(n, rx, ry);
            const side = disc(n, rz, ry);
            const without = surfaceNets(hullField({ front, fx: n, side, sz: n, rows: n }));
            // A top view narrower than the side cuts the depth.
            const top = disc(n, rx, Math.max(3, rz / 2));
            const withTop = surfaceNets(hullField({ front, fx: n, side, sz: n, rows: n, top }));
            expect(closed(without)).toBe(true);
            expect(closed(withTop)).toBe(true);
            expect(meshVolume(withTop.positions, withTop.indices)).toBeLessThan(
              meshVolume(without.positions, without.indices),
            );
          },
        ),
        { numRuns: 8 },
      );
    },
  );
});

describe('the view standard (ADR-004)', () => {
  it('never more than 4 views, never the back for shape, every class starts with a shape view', () => {
    for (const subject of SUBJECTS) {
      const steps = VIEW_STANDARD[subject];
      expect(steps.length).toBeLessThanOrEqual(VIEWS_MAX);
      expect(steps[0]?.gain).toBe('shape');
      for (const s of steps) if (s.view === 'back') expect(s.gain).toBe('colour');
      // Asking view after view walks the standard in order, then stops.
      const have: (typeof steps)[number]['view'][] = [];
      for (const s of steps) {
        expect(nextView(subject, have)?.view).toBe(s.view);
        have.push(s.view);
      }
      expect(nextView(subject, have)).toBeUndefined();
    }
    expect(nextView('humanoid', ['front', 'side'], { shapeOnly: true })).toBeUndefined();
    expect(addsShape('back', ['front'])).toBe(false);
    expect(addsShape('side', ['front'])).toBe(true);
  });
  it('asks for the thickness only while one shape view is in', () => {
    expect(sizesToAsk(['front'])).toEqual(['height', 'depth']);
    expect(sizesToAsk(['front', 'back'])).toEqual(['height', 'depth']);
    expect(sizesToAsk(['front', 'side'])).toEqual(['height']);
  });
});
