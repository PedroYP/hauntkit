/**
 * Motions written by code, baked as vertex animation textures (ADR-027): so any model can
 * move for free, in the browser (a drawing just made) and in Node (`hk assets vat`). Pure.
 */
import { toHalf, vatLayout, vatTexel } from './vat.ts';

export const MOTIONS = ['float', 'shamble'] as const;
export type Motion = (typeof MOTIONS)[number];

type V3 = [number, number, number];

/**
 * Where a vertex at rest `p` is at clip position `u` (0 to 1) for a model `h` tall.
 * `float`: bobs and waves its lower half, a ghost. `shamble`: leans side to side from
 * its base and dips, a zombie's lurch. Both loop: u = 0 and u = 1 give the same point.
 */
export function moveVertex(motion: Motion, p: V3, u: number, h: number): V3 {
  const a = 2 * Math.PI * u;
  const y = Math.max(0, Math.min(1, h > 0 ? p[1] / h : 0));
  if (motion === 'float') {
    const tail = (1 - y) ** 2;
    return [
      p[0] + 0.08 * h * tail * Math.sin(a + 3 * y),
      p[1] + 0.05 * h * Math.sin(a),
      p[2] + 0.04 * h * tail * Math.cos(a + 3 * y),
    ];
  }
  // A lean of up to 0.1 rad (about 6°) about the base's z axis, and a dip at each side.
  const lean = 0.1 * Math.sin(a);
  const dip = -0.02 * h * Math.abs(Math.sin(a));
  const c = Math.cos(lean);
  const s = Math.sin(lean);
  return [p[0] * c + p[1] * s, -p[0] * s + p[1] * c + dip, p[2]];
}

/** The texture's bytes: little-endian half floats, RGBA per texel, A = 1. */
export function encodeVat(
  rest: readonly V3[],
  frames: number,
  move: (p: V3, u: number) => V3,
): { bytes: Uint8Array; width: number } {
  const layout = vatLayout(rest.length, frames);
  const view = new DataView(new ArrayBuffer(layout.width * layout.height * 8));
  for (let f = 0; f < frames; f += 1) {
    const u = f / frames;
    rest.forEach((p, v) => {
      const q = move(p, u);
      const [x, y] = vatTexel(v, f, layout);
      const at = (y * layout.width + x) * 8;
      view.setUint16(at, toHalf(q[0]), true);
      view.setUint16(at + 2, toHalf(q[1]), true);
      view.setUint16(at + 4, toHalf(q[2]), true);
      view.setUint16(at + 6, toHalf(1), true);
    });
  }
  return { bytes: new Uint8Array(view.buffer), width: layout.width };
}
