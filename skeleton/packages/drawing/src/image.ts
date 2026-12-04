/**
 * Images as plain RGBA pixels, the same in the browser (ImageData) and in Node, so the
 * drawing core is pure and testable. Row 0 is the top of the image.
 */

export interface RgbaImage {
  readonly width: number;
  readonly height: number;
  /** width × height × 4 bytes: R, G, B, A. */
  readonly data: Uint8ClampedArray;
}

export function createImage(width: number, height: number, fill = [255, 255, 255, 255]): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) data.set(fill, i * 4);
  return { width, height, data };
}

/** Averages pixels down so the longest side is at most `maxSide` (box filter). */
export function downscale(img: RgbaImage, maxSide: number): RgbaImage {
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  if (scale >= 1) return img;
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));
  const out = new Uint8ClampedArray(width * height * 4);
  const sx = img.width / width;
  const sy = img.height / height;
  for (let y = 0; y < height; y += 1) {
    const y0 = Math.floor(y * sy);
    const y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy));
    for (let x = 0; x < width; x += 1) {
      const x0 = Math.floor(x * sx);
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx));
      const sum = [0, 0, 0, 0];
      for (let yy = y0; yy < y1; yy += 1)
        for (let xx = x0; xx < x1; xx += 1) {
          const i = (yy * img.width + xx) * 4;
          for (let c = 0; c < 4; c += 1) sum[c] = (sum[c] ?? 0) + (img.data[i + c] ?? 0);
        }
      const n = (y1 - y0) * (x1 - x0);
      const o = (y * width + x) * 4;
      for (let c = 0; c < 4; c += 1) out[o + c] = (sum[c] ?? 0) / n;
    }
  }
  return { width, height, data: out };
}

/** A rectangle of pixels, `x1` and `y1` excluded. */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function crop(img: RgbaImage, box: Box): RgbaImage {
  const width = Math.max(1, box.x1 - box.x0);
  const height = Math.max(1, box.y1 - box.y0);
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const sy = Math.min(img.height - 1, Math.max(0, box.y0 + y));
    for (let x = 0; x < width; x += 1) {
      const sx = Math.min(img.width - 1, Math.max(0, box.x0 + x));
      out.set(
        img.data.subarray((sy * img.width + sx) * 4, (sy * img.width + sx) * 4 + 4),
        (y * width + x) * 4,
      );
    }
  }
  return { width, height, data: out };
}
