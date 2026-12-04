/**
 * The model's colours come from the person's own drawing (DW-04, ADR-003): the front is
 * the drawing as it was photographed; the back is the same drawing blurred, so it keeps
 * the colours and loses the face. Colours spread past the outline, so filtering never
 * shows the paper at the model's edge. One atlas: front on the left, back on the right.
 */
import { crop, downscale, type Box, type RgbaImage } from './image.ts';

export const TEXTURE = {
  /** Longest side of each half of the atlas (AS-03 allows up to 2048 for the whole). */
  maxSide: 512,
  /** Passes spreading the drawing's colours over the paper around it. */
  bleedPasses: 6,
  /** Blur radius of the back, as a share of the longest side. */
  backBlur: 0.05,
} as const;

/** Spreads colours from inside the mask to the pixels around it. */
function bleed(img: RgbaImage, inside: Uint8Array, passes: number): void {
  const { width: w, height: h, data } = img;
  const known = Uint8Array.from(inside);
  for (let pass = 0; pass < passes; pass += 1) {
    const add: number[] = [];
    for (let y = 0; y < h; y += 1)
      for (let x = 0; x < w; x += 1) {
        const i = y * w + x;
        if (known[i]) continue;
        const sum = [0, 0, 0];
        let n = 0;
        for (let dy = -1; dy <= 1; dy += 1)
          for (let dx = -1; dx <= 1; dx += 1) {
            const xx = x + dx;
            const yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
            const j = yy * w + xx;
            if (!known[j]) continue;
            for (let c = 0; c < 3; c += 1) sum[c] = (sum[c] ?? 0) + (data[j * 4 + c] ?? 0);
            n += 1;
          }
        if (n === 0) continue;
        for (let c = 0; c < 3; c += 1) data[i * 4 + c] = (sum[c] ?? 0) / n;
        add.push(i);
      }
    for (const i of add) known[i] = 1;
  }
}

/** Separable box blur with running sums, three passes (close to a Gaussian). */
export function blur(img: RgbaImage, radius: number): RgbaImage {
  const { width: w, height: h } = img;
  let src = Float32Array.from(img.data);
  const r = Math.max(1, Math.round(radius));
  for (let pass = 0; pass < 3; pass += 1)
    for (const horizontal of [true, false]) {
      const dst = new Float32Array(src.length);
      const len = horizontal ? w : h;
      const lines = horizontal ? h : w;
      const at = (line: number, k: number): number => (horizontal ? line * w + k : k * w + line);
      for (let line = 0; line < lines; line += 1)
        for (let c = 0; c < 4; c += 1) {
          // The window [k − r, k + r] clipped to the line; its sum moves one pixel at a time.
          let sum = 0;
          for (let o = 0; o <= Math.min(len - 1, r); o += 1) sum += src[at(line, o) * 4 + c] ?? 0;
          for (let k = 0; k < len; k += 1) {
            const lo = Math.max(0, k - r);
            const hi = Math.min(len - 1, k + r);
            dst[at(line, k) * 4 + c] = sum / (hi - lo + 1);
            if (k + r + 1 < len) sum += src[at(line, k + r + 1) * 4 + c] ?? 0;
            if (k - r >= 0) sum -= src[at(line, k - r) * 4 + c] ?? 0;
          }
        }
      src = dst;
    }
  return { width: w, height: h, data: Uint8ClampedArray.from(src) };
}

/**
 * The atlas for a drawing found at `box` of a segmentation `segWidth` pixels wide, in the
 * original photo `original` (any size: the box is scaled to it).
 */
export function drawingAtlas(
  original: RgbaImage,
  mask: Uint8Array,
  segWidth: number,
  segHeight: number,
  box: Box,
): RgbaImage {
  const sx = original.width / segWidth;
  const sy = original.height / segHeight;
  const full = crop(original, {
    x0: Math.floor(box.x0 * sx),
    y0: Math.floor(box.y0 * sy),
    x1: Math.ceil(box.x1 * sx),
    y1: Math.ceil(box.y1 * sy),
  });
  const front = downscale(full, TEXTURE.maxSide);
  const fw = front.width;
  const fh = front.height;
  const inside = new Uint8Array(fw * fh);
  for (let y = 0; y < fh; y += 1)
    for (let x = 0; x < fw; x += 1) {
      const mx = Math.min(segWidth - 1, Math.floor(box.x0 + ((x + 0.5) / fw) * (box.x1 - box.x0)));
      const my = Math.min(segHeight - 1, Math.floor(box.y0 + ((y + 0.5) / fh) * (box.y1 - box.y0)));
      inside[y * fw + x] = mask[my * segWidth + mx] ?? 0;
    }
  bleed(front, inside, TEXTURE.bleedPasses);
  const back = blur(front, Math.max(fw, fh) * TEXTURE.backBlur);
  const data = new Uint8ClampedArray(fw * 2 * fh * 4);
  for (let y = 0; y < fh; y += 1) {
    data.set(front.data.subarray(y * fw * 4, (y + 1) * fw * 4), y * fw * 2 * 4);
    data.set(back.data.subarray(y * fw * 4, (y + 1) * fw * 4), (y * fw * 2 + fw) * 4);
  }
  // Opaque: the paper's alpha (or a PNG's) must not make the model see-through.
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  return { width: fw * 2, height: fh, data };
}
