/**
 * Inflating a silhouette (DW-02, ADR-028): solve Poisson's equation ∇²u = −1 inside the
 * shape with u = 0 outside, then take h = √(2u). Across a strip of width W this gives a
 * half circle of radius W/2, so every part is about as thick as it is wide: arms stay
 * thin and the body round. Ink-and-Ray (Sýkora et al. 2014) and Monster Mash (Dvorožňák
 * et al. 2020) inflate drawings the same way. Pure: Gauss–Seidel with over-relaxation.
 */

export const INFLATE = {
  /** Stop when no cell changes by more than this share of the largest value. */
  tolerance: 1e-5,
  maxIterations: 4000,
} as const;

/** Heights in cell units (the same unit as the grid's spacing). 0 outside the mask. */
export function inflate(mask: Uint8Array, w: number, h: number): Float32Array {
  const u = new Float64Array(w * h);
  const inside: number[] = [];
  for (let i = 0; i < w * h; i += 1) if (mask[i]) inside.push(i);
  if (inside.length === 0) return new Float32Array(w * h);
  // The optimal over-relaxation for a square of side N is 2 / (1 + sin(π / N)).
  const n = Math.max(2, Math.max(w, h));
  const omega = 2 / (1 + Math.sin(Math.PI / n));
  const at = (i: number, x: number, y: number): number =>
    x < 0 || y < 0 || x >= w || y >= h || !mask[i] ? 0 : (u[i] ?? 0);
  for (let it = 0; it < INFLATE.maxIterations; it += 1) {
    let change = 0;
    let largest = 0;
    for (const i of inside) {
      const x = i % w;
      const y = (i - x) / w;
      const sum =
        at(i - 1, x - 1, y) + at(i + 1, x + 1, y) + at(i - w, x, y - 1) + at(i + w, x, y + 1);
      const old = u[i] ?? 0;
      const next = old + omega * ((sum + 1) / 4 - old);
      u[i] = next;
      change = Math.max(change, Math.abs(next - old));
      largest = Math.max(largest, next);
    }
    if (change <= INFLATE.tolerance * Math.max(1e-9, largest)) break;
  }
  return Float32Array.from(u, (v) => Math.sqrt(2 * Math.max(0, v)));
}
