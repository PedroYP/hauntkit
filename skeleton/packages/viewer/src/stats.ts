/**
 * Rolling frame statistics: fps, loop-cost and frame-interval percentiles over
 * the last N frames. Feeds telemetry and the adaptive quality controller.
 */

/** Nearest-rank percentile (q in [0, 1]) of a non-empty list. */
export function percentile(values: readonly number[], q: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[rank] ?? 0;
}

export interface FrameStatsSnapshot {
  samples: number;
  fps: number;
  loopP50Ms: number;
  loopP90Ms: number;
  /** 90th percentile of the time between frames (slow frames, whatever their cause). */
  frameP90Ms: number;
}

export interface FrameStats {
  push(deltaMs: number, loopCostMs: number): void;
  snapshot(): FrameStatsSnapshot;
  reset(): void;
}

export function createFrameStats(capacity = 120): FrameStats {
  let deltas: number[] = [];
  let costs: number[] = [];
  return {
    push(deltaMs, loopCostMs) {
      if (!Number.isFinite(deltaMs) || !Number.isFinite(loopCostMs)) return;
      deltas.push(deltaMs);
      costs.push(loopCostMs);
      if (deltas.length > capacity) {
        deltas = deltas.slice(-capacity);
        costs = costs.slice(-capacity);
      }
    },
    snapshot() {
      const total = deltas.reduce((a, b) => a + b, 0);
      const round = (v: number): number => Math.round(v * 10) / 10;
      return {
        samples: deltas.length,
        fps: total > 0 ? round((1000 * deltas.length) / total) : 0,
        loopP50Ms: round(percentile(costs, 0.5)),
        loopP90Ms: round(percentile(costs, 0.9)),
        frameP90Ms: round(percentile(deltas, 0.9)),
      };
    },
    reset() {
      deltas = [];
      costs = [];
    },
  };
}
