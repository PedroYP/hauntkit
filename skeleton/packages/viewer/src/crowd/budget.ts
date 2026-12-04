/**
 * How many crowd members the phone draws (CR-02, ADR-027): a cap per quality tier on
 * members and on triangles across all crowds. Pure; property C5 in crowd.test.ts.
 * The numbers are our choice, to be checked against the frame rate on the phone (FN-034).
 */
import type { DeviceTier } from '../capabilities.ts';

export const CROWD_BUDGET = {
  members: { low: 24, medium: 60, high: 150 },
  triangles: { low: 60_000, medium: 150_000, high: 300_000 },
} as const satisfies Record<string, Record<DeviceTier, number>>;

/**
 * Members to show for each crowd. Every crowd keeps the same share of what it asked for,
 * the largest share the tier's budget allows, and at least one member when it asked for
 * any. So a higher tier never shows fewer members of any crowd: when the tier rises,
 * nothing the person sees disappears.
 */
export function crowdCounts(
  crowds: readonly { requested: number; triangles: number }[],
  tier: DeviceTier,
): number[] {
  const members: number = CROWD_BUDGET.members[tier];
  const triangles: number = CROWD_BUDGET.triangles[tier];
  const asked = crowds.map((c) => Math.max(0, Math.floor(c.requested)));
  const cost = crowds.map((c) => Math.max(1, Math.ceil(c.triangles)));
  const shown = (share: number): number[] =>
    asked.map((a) => (a === 0 ? 0 : Math.max(1, Math.min(a, Math.floor(share * a + 1e-9)))));
  const fits = (counts: readonly number[]): boolean => {
    let m = 0;
    let t = 0;
    counts.forEach((n, i) => {
      m += n;
      t += n * (cost[i] ?? 1);
    });
    return m <= members && t <= triangles;
  };
  if (fits(shown(1))) return shown(1);
  // The share only makes counts grow: the largest share that fits, by bisection.
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2;
    if (fits(shown(mid))) lo = mid;
    else hi = mid;
  }
  return shown(lo);
}
