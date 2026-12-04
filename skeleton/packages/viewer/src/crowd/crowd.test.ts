import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { DeviceTier } from '../capabilities.ts';
import { CROWD_BUDGET, crowdCounts } from './budget.ts';
import {
  clusterRadius,
  formation,
  spreadOrder,
  type FormationKind,
  type FormationSpec,
} from './formation.ts';
import { SWAY, swayOffset } from './motion.ts';

const kind = fc.constantFrom<FormationKind>('cluster', 'ring', 'line', 'grid');
const spec: fc.Arbitrary<FormationSpec> = fc.record({
  kind,
  count: fc.integer({ min: 1, max: 80 }),
  spacingM: fc.double({ min: 0.05, max: 2, noNaN: true }),
  seed: fc.integer({ min: 0, max: 1_000_000 }),
  scaleJitter: fc.double({ min: 0, max: 0.5, noNaN: true }),
});
const EPS = 1e-9;

describe('C1 to C4: formations (CR-01)', () => {
  it('C1: no two members stand closer than the spacing', () => {
    fc.assert(
      fc.property(spec, (s) => {
        const ps = formation(s);
        for (let i = 0; i < ps.length; i += 1)
          for (let j = i + 1; j < ps.length; j += 1) {
            const a = ps[i];
            const b = ps[j];
            if (a && b)
              expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(s.spacingM - EPS);
          }
      }),
    );
  });

  it('C2: never more than asked; a cluster, a grid and a default line or ring hold them all', () => {
    fc.assert(
      fc.property(spec, (s) => {
        const ps = formation(s);
        expect(ps.length).toBeLessThanOrEqual(s.count);
        // Defaults size the formation for its count.
        expect(ps.length).toBe(s.count);
      }),
    );
    // A ring too small for its members holds fewer: neighbours keep the spacing.
    expect(formation({ kind: 'ring', count: 20, spacingM: 0.5, radiusM: 0.5 }).length).toBe(6);
    expect(formation({ kind: 'line', count: 10, spacingM: 1, lengthM: 3 }).length).toBe(4);
  });

  it('C3: members stay inside the formation, with sizes and phases in range', () => {
    fc.assert(
      fc.property(spec, fc.double({ min: 0.5, max: 10, noNaN: true }), (s, r) => {
        const radiusM = s.kind === 'cluster' || s.kind === 'ring' ? r : undefined;
        const given = radiusM === undefined ? s : { ...s, radiusM };
        for (const p of formation(given)) {
          if (s.kind === 'cluster')
            expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(
              (radiusM ?? clusterRadius(s.count, s.spacingM)) + EPS,
            );
          if (s.kind === 'ring' && formation(given).length > 1)
            expect(Math.abs(Math.hypot(p.x, p.z) - r)).toBeLessThan(1e-6);
          if (s.kind === 'line') expect(p.z).toBe(0);
          expect(Math.abs(p.scale - 1)).toBeLessThanOrEqual(0.3 + EPS);
          expect(p.phase).toBeGreaterThanOrEqual(0);
          expect(p.phase).toBeLessThan(1);
        }
      }),
    );
  });

  it('C4: the same spec gives the same crowd; members facing the centre face it', () => {
    fc.assert(
      fc.property(spec, (s) => {
        expect(formation(s)).toEqual(formation(s));
        for (const p of formation({ ...s, facing: 'center' })) {
          const d = Math.hypot(p.x, p.z);
          if (d < 1e-6) continue;
          // The front (+Z) turned by yaw points to (sin, cos): towards the centre.
          const dot = (Math.sin(p.yawRad) * -p.x + Math.cos(p.yawRad) * -p.z) / d;
          expect(dot).toBeGreaterThan(0.999);
        }
      }),
    );
  });

  it('spread order: a permutation whose halves each cover the ring', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 300 }), (n) => {
        const order = spreadOrder(n);
        expect([...order].sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
        if (n >= 4) {
          const firstHalf = order.slice(0, Math.ceil(n / 2));
          // No gap in the first half is wider than a quarter of the sequence plus one.
          const sorted = [...firstHalf].sort((a, b) => a - b);
          const gaps = sorted.map((v, i) => (sorted[i + 1] ?? n + (sorted[0] ?? 0)) - v);
          expect(Math.max(...gaps)).toBeLessThanOrEqual(Math.ceil(n / 4) + 1);
        }
      }),
    );
  });
});

describe('C5: the budget per tier (CR-02)', () => {
  const tiers: DeviceTier[] = ['low', 'medium', 'high'];
  const crowds = fc.array(
    fc.record({
      requested: fc.integer({ min: 0, max: 400 }),
      triangles: fc.integer({ min: 1, max: 80_000 }),
    }),
    { maxLength: 5 },
  );
  it('never above what is asked, within the tier unless a crowd shows its one member', () => {
    fc.assert(
      fc.property(crowds, fc.constantFrom(...tiers), (cs, tier) => {
        const counts = crowdCounts(cs, tier);
        counts.forEach((n, i) => {
          const asked = cs[i]?.requested ?? 0;
          expect(n).toBeLessThanOrEqual(asked);
          if (asked > 0) expect(n).toBeGreaterThanOrEqual(1);
        });
        const overBudget = counts.reduce((sum, n) => sum + Math.max(0, n - 1), 0);
        const members = counts.reduce((a, b) => a + b, 0);
        if (overBudget > 0 || members > 0) {
          const ones = counts.filter((n) => n === 1).length;
          expect(members - ones).toBeLessThanOrEqual(CROWD_BUDGET.members[tier]);
        }
      }),
    );
  });
  it('a higher tier never shows fewer members', () => {
    fc.assert(
      fc.property(crowds, (cs) => {
        const [low, medium, high] = tiers.map((t) => crowdCounts(cs, t));
        const total = (a: number[] | undefined) => (a ?? []).reduce((x, y) => x + y, 0);
        expect(total(low)).toBeLessThanOrEqual(total(medium));
        expect(total(medium)).toBeLessThanOrEqual(total(high));
      }),
    );
  });
  it('the triangles of one crowd stay within the tier', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 400 }),
        fc.integer({ min: 1, max: 80_000 }),
        fc.constantFrom(...tiers),
        (requested, triangles, tier) => {
          const [n = 0] = crowdCounts([{ requested, triangles }], tier);
          if (n > 1) expect(n * triangles).toBeLessThanOrEqual(CROWD_BUDGET.triangles[tier]);
        },
      ),
    );
  });
});

describe('C6: sway (CR-03)', () => {
  it('the base never moves, and no point moves beyond the reach', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -1, max: 3, noNaN: true }),
        fc.double({ min: 0.05, max: 3, noNaN: true }),
        fc.double({ min: 0, max: 1e5, noNaN: true }),
        fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }),
        (y, h, t, phase) => {
          const [dx, dz] = swayOffset(y, h, t, phase);
          if (y <= 0) {
            expect(Math.abs(dx)).toBe(0);
            expect(Math.abs(dz)).toBe(0);
          }
          expect(Math.hypot(dx, dz)).toBeLessThanOrEqual(
            SWAY.amplitude * h * Math.hypot(1, 0.5) + EPS,
          );
        },
      ),
    );
  });
  it('members with different phases do not move in step', () => {
    const a = swayOffset(1, 1, 2, 0);
    const b = swayOffset(1, 1, 2, 0.25);
    expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(0.01);
  });
});
