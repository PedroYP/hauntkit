/**
 * Vertex animation textures (VAT; ADR-027, CR-03): an animation baked as the position of
 * every vertex of one level at every frame, so a crowd plays it in the vertex shader
 * with no skeleton. Pure: the layout, the frame at a time, and half-float numbers; shared
 * by the browser player and the `hk` command that writes the files. Properties AS8, AS9.
 *
 * File: `<name>.vat.bin`, little-endian IEEE 754 half floats, RGBA per texel (A = 1).
 * Vertex `v` at frame `f` sits at x = v mod width, y = f × rowsPerFrame + ⌊v / width⌋.
 * Positions are in the model's own frame (metres, +Y up, base centre at the origin).
 */

export const VAT_RULES = {
  /** WebGL 2 guarantees textures of 2048 px; phones often allow more, but not all. */
  maxTexturePx: 2048,
  maxFrames: 256,
  maxFps: 60,
  /** RGBA, two bytes each. */
  bytesPerTexel: 8,
} as const;

export interface VatLayout {
  width: number;
  rowsPerFrame: number;
  height: number;
}

/** The texture's size for this many vertices and frames, rows wrapped at `maxWidth`. */
export function vatLayout(
  vertices: number,
  frames: number,
  maxWidth: number = VAT_RULES.maxTexturePx,
): VatLayout {
  const v = Math.max(1, Math.floor(vertices));
  const width = Math.min(v, Math.max(1, Math.floor(maxWidth)));
  const rowsPerFrame = Math.ceil(v / width);
  return { width, rowsPerFrame, height: rowsPerFrame * Math.max(1, Math.floor(frames)) };
}

/** The texel of vertex `vertex` at frame `frame`. */
export function vatTexel(vertex: number, frame: number, layout: VatLayout): [number, number] {
  return [vertex % layout.width, frame * layout.rowsPerFrame + Math.floor(vertex / layout.width)];
}

export function vatBytes(layout: VatLayout): number {
  return layout.width * layout.height * VAT_RULES.bytesPerTexel;
}

/**
 * The two frames to blend at time `timeS` for a member whose phase (0 to 1) shifts it
 * along the clip, and the blend weight. A clip that does not loop holds its last frame.
 */
export function vatFrame(
  timeS: number,
  phase: number,
  clip: { frames: number; fps: number; loop: boolean },
): { f0: number; f1: number; t: number } {
  const frames = Math.max(1, Math.floor(clip.frames));
  if (frames === 1) return { f0: 0, f1: 0, t: 0 };
  const durationS = frames / Math.max(1e-6, clip.fps);
  const raw = timeS / durationS + phase;
  if (!clip.loop && raw >= 1) return { f0: frames - 1, f1: frames - 1, t: 0 };
  const along = (((raw % 1) + 1) % 1) * frames;
  const f0 = Math.min(frames - 1, Math.floor(along));
  const t = along - f0;
  const f1 = clip.loop ? (f0 + 1) % frames : Math.min(frames - 1, f0 + 1);
  return { f0, f1, t };
}

/** A number as an IEEE 754 half float (round to nearest even), as its 16 bits. */
export function toHalf(value: number): number {
  const f32 = new Float32Array(1);
  const u32 = new Uint32Array(f32.buffer);
  f32[0] = value;
  const x = u32[0] ?? 0;
  const sign = (x >>> 16) & 0x8000;
  const exp = (x >>> 23) & 0xff;
  let mant = x & 0x7fffff;
  if (exp === 0xff) return sign | 0x7c00 | (mant ? 0x200 : 0);
  let e = exp - 127 + 15;
  if (e >= 0x1f) return sign | 0x7c00;
  if (e <= 0) {
    if (e < -10) return sign;
    mant |= 0x800000;
    const shift = 14 - e;
    let half = mant >>> shift;
    const rest = mant & ((1 << shift) - 1);
    const mid = 1 << (shift - 1);
    if (rest > mid || (rest === mid && half & 1)) half += 1;
    return sign | half;
  }
  let half = (e << 10) | (mant >>> 13);
  const rest = mant & 0x1fff;
  if (rest > 0x1000 || (rest === 0x1000 && half & 1)) half += 1;
  if ((half & 0x7c00) === 0x7c00) e = 0x1f;
  return sign | (e === 0x1f ? 0x7c00 : half);
}

/** The number a half float's 16 bits stand for. */
export function fromHalf(bits: number): number {
  const sign = bits & 0x8000 ? -1 : 1;
  const exp = (bits >>> 10) & 0x1f;
  const mant = bits & 0x3ff;
  if (exp === 0) return sign * 2 ** -14 * (mant / 1024);
  if (exp === 0x1f) return mant ? Number.NaN : sign * Number.POSITIVE_INFINITY;
  return sign * 2 ** (exp - 15) * (1 + mant / 1024);
}
