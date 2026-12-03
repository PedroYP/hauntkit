/**
 * The 1€ filter: a low-pass filter whose cutoff rises with speed, so slow
 * movements are smoothed (no jitter) and fast ones follow quickly (no lag).
 * Casiez, Roussel, Vogel (2012), CHI '12, pp. 2527–2530,
 * https://doi.org/10.1145/2207676.2208639. Parameter values here are ours.
 *
 * Each output is a convex combination of the previous output and the input,
 * so it never overshoots (property S9).
 */
import type { Vec3 } from '../geometry.ts';

export interface OneEuroOptions {
  /** Cutoff at rest, Hz: lower means smoother when still. */
  readonly minCutoffHz: number;
  /** How fast the cutoff grows with speed: higher means less lag when moving. */
  readonly beta: number;
  /** Cutoff for the speed estimate, Hz. */
  readonly dCutoffHz: number;
}

/** Reticle position in metres (tuned on the desktop emulator; to be checked on the phone). */
export const RETICLE_FILTER: OneEuroOptions = { minCutoffHz: 1.5, beta: 4, dCutoffHz: 1 };

function alpha(dtS: number, cutoffHz: number): number {
  const tau = 1 / (2 * Math.PI * cutoffHz);
  return 1 / (1 + tau / dtS);
}

export class OneEuroFilter {
  private readonly options: OneEuroOptions;
  private x: number | undefined;
  private dx = 0;
  private tMs: number | undefined;
  constructor(options: OneEuroOptions) {
    this.options = options;
  }

  filter(value: number, tMs: number): number {
    if (this.x === undefined || this.tMs === undefined) {
      this.x = value;
      this.dx = 0;
      this.tMs = tMs;
      return value;
    }
    const dtS = (tMs - this.tMs) / 1000;
    if (!(dtS > 0)) return this.x;
    this.tMs = tMs;
    const rawDx = (value - this.x) / dtS;
    this.dx += alpha(dtS, this.options.dCutoffHz) * (rawDx - this.dx);
    const cutoff = this.options.minCutoffHz + this.options.beta * Math.abs(this.dx);
    this.x += alpha(dtS, cutoff) * (value - this.x);
    return this.x;
  }

  reset(): void {
    this.x = undefined;
    this.tMs = undefined;
    this.dx = 0;
  }
}

export interface Vec3Filter {
  filter(v: Vec3, tMs: number): Vec3;
  reset(): void;
}

export function createVec3Filter(options: OneEuroOptions): Vec3Filter {
  const axes = [new OneEuroFilter(options), new OneEuroFilter(options), new OneEuroFilter(options)];
  return {
    filter(v, tMs) {
      return [
        axes[0]?.filter(v[0], tMs) ?? v[0],
        axes[1]?.filter(v[1], tMs) ?? v[1],
        axes[2]?.filter(v[2], tMs) ?? v[2],
      ];
    },
    reset() {
      for (const a of axes) a.reset();
    },
  };
}
