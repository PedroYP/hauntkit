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
  /** A pixel this much darker than the brightest nearby (radius 3) is a line, not a fill. */
  lineDarkness: 0.6,
  /** Passes filling the lines with the colours around them (lines up to about 2 × this wide). */
  lineFillPasses: 8,
} as const;

/**
 * The back from the front: the fill colours without the lines, blurred. Blurred lines darken
 * the colours they cross (FN-035: a yellow cat's back came out olive), so line pixels take
 * their neighbours' fill before the blur.
 */
export function backFromFront(front: RgbaImage, inside: Uint8Array): RgbaImage {
  const fills = {
    width: front.width,
    height: front.height,
    data: Uint8ClampedArray.from(front.data),
  };
  bleed(fills, notLines(front, inside), TEXTURE.lineFillPasses);
  return blur(fills, Math.max(front.width, front.height) * TEXTURE.backBlur);
}

/** Pixels inside the drawing that are fills (1), not lines: lines are much darker than nearby. */
function notLines(img: RgbaImage, inside: Uint8Array): Uint8Array {
  const { width: w, height: h, data } = img;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i += 1)
    lum[i] =
      0.299 * (data[i * 4] ?? 0) + 0.587 * (data[i * 4 + 1] ?? 0) + 0.114 * (data[i * 4 + 2] ?? 0);
  const out = new Uint8Array(w * h);
  const r = 3;
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      if (!inside[i]) continue;
      let max = 0;
      for (let dy = -r; dy <= r; dy += 1)
        for (let dx = -r; dx <= r; dx += 1) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < w && yy < h && inside[yy * w + xx])
            max = Math.max(max, lum[yy * w + xx] ?? 0);
        }
      out[i] = (lum[i] ?? 0) >= TEXTURE.lineDarkness * max ? 1 : 0;
    }
  return out;
}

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
  const back = backFromFront(front, inside);
  const data = new Uint8ClampedArray(fw * 2 * fh * 4);
  for (let y = 0; y < fh; y += 1) {
    data.set(front.data.subarray(y * fw * 4, (y + 1) * fw * 4), y * fw * 2 * 4);
    data.set(back.data.subarray(y * fw * 4, (y + 1) * fw * 4), (y * fw * 2 + fw) * 4);
  }
  // Opaque: the paper's alpha (or a PNG's) must not make the model see-through.
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  return { width: fw * 2, height: fh, data };
}
