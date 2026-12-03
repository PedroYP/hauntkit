import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createFrameStats, percentile } from './stats.ts';

const values = fc.array(fc.double({ min: 0, max: 500, noNaN: true }), {
  minLength: 1,
  maxLength: 200,
});

describe('percentile', () => {
  it('stays within the range and grows with q', () => {
    fc.assert(
      fc.property(
        values,
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (v, a, b) => {
          const [lo, hi] = a <= b ? [a, b] : [b, a];
          expect(percentile(v, lo)).toBeGreaterThanOrEqual(Math.min(...v));
          expect(percentile(v, hi)).toBeLessThanOrEqual(Math.max(...v));
          expect(percentile(v, lo)).toBeLessThanOrEqual(percentile(v, hi));
          expect(v).toContain(percentile(v, hi));
        },
      ),
    );
  });

  it('uses nearest rank', () => {
    expect(percentile([5, 1, 4, 2, 3], 0.5)).toBe(3);
    expect(percentile([10, 20, 30, 40, 50, 60, 70, 80, 90, 100], 0.9)).toBe(90);
  });
});

describe('createFrameStats', () => {
  it('reports fps from frame deltas and keeps only the last frames', () => {
    const stats = createFrameStats(10);
    for (let i = 0; i < 30; i += 1) stats.push(i < 20 ? 100 : 50, 8);
    const s = stats.snapshot();
    expect(s.samples).toBe(10);
    expect(s.fps).toBe(20);
    expect(s.loopP90Ms).toBe(8);
    expect(s.frameP90Ms).toBe(50);
  });

  it('ignores non-finite samples', () => {
    const stats = createFrameStats();
    stats.push(Number.NaN, 1);
    expect(stats.snapshot().samples).toBe(0);
  });
});
