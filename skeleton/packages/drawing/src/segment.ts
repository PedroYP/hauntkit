/**
 * Finding the drawing in a photo of paper (DW-01, ADR-028). Ink is darker than the
 * paper around it in at least one channel; the paper's own colour is estimated locally
 * (the brightest value nearby), so shadows and uneven light do not count as ink. The
 * shape is everything the outside cannot reach: a closed outline is filled. Only the
 * largest piece is kept. A PNG with transparency uses its alpha instead.
 */
import type { Box, RgbaImage } from './image.ts';

export const SEGMENT = {
  /** Ink must stand out from the paper by at least this much (0 to 255). */
  minContrast: 30,
  /** Half-size of the window for the local paper colour, as a share of the longest side. */
  paperWindow: 1 / 12,
  /** Ink standing out less than this from the paper is faint (pencil, poor light). */
  faintContrast: 60,
  /** Gaps in a line up to about twice this many pixels are closed. */
  closeRadius: 2,
  /** Share of pixels with alpha below 128 that makes the image a cut-out. */
  alphaShare: 0.01,
} as const;

export interface Segmentation {
  readonly width: number;
  readonly height: number;
  /** 1 inside the drawing, 0 outside; row 0 is the top. */
  readonly mask: Uint8Array;
  /** Pixels inside. */
  readonly area: number;
  /** The drawing's bounding box (x1, y1 excluded); empty when nothing was found. */
  readonly box: Box;
  /** The drawing reaches the image's edge: part of it may be cut off. */
  readonly touchesBorder: boolean;
  /** The ink threshold used (Otsu's, at least SEGMENT.minContrast; 0 to 255). */
  readonly threshold: number;
  /** How much the ink stands out from the paper: the 90th percentile over ink pixels (0 to 255). */
  readonly contrast: number;
  readonly source: 'ink' | 'alpha';
}

/** Max filter of radius r along rows, then columns. */
function localMax(channel: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const tmp = new Uint8Array(w * h);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1) {
      let m = 0;
      for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k += 1)
        m = Math.max(m, channel[y * w + k] ?? 0);
      tmp[y * w + x] = m;
    }
  for (let x = 0; x < w; x += 1)
    for (let y = 0; y < h; y += 1) {
      let m = 0;
      for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k += 1)
        m = Math.max(m, tmp[k * w + x] ?? 0);
      out[y * w + x] = m;
    }
  return out;
}

/** Otsu's threshold of a 0..255 histogram. */
export function otsu(values: Uint8Array): number {
  const hist = new Float64Array(256);
  for (const v of values) hist[v] = (hist[v] ?? 0) + 1;
  const total = values.length;
  let sum = 0;
  for (let i = 0; i < 256; i += 1) sum += i * (hist[i] ?? 0);
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let threshold = 0;
  for (let t = 0; t < 256; t += 1) {
    wB += hist[t] ?? 0;
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * (hist[t] ?? 0);
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) {
      best = between;
      threshold = t;
    }
  }
  return threshold;
}

function dilate(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1) {
      if (!mask[y * w + x]) continue;
      for (let dy = -r; dy <= r; dy += 1)
        for (let dx = -r; dx <= r; dx += 1) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < w && yy < h && dx * dx + dy * dy <= r * r)
            out[yy * w + xx] = 1;
        }
    }
  return out;
}

function erode(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const inverted = mask.map((v) => (v ? 0 : 1));
  // Outside the image counts as paper only for the outside fill, not here.
  return dilate(inverted, w, h, r).map((v) => (v ? 0 : 1));
}

/** Pixels of `free` (1) reachable from the image's edge, 4-connected. */
function reachableFromEdge(free: Uint8Array, w: number, h: number): Uint8Array {
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (i: number): void => {
    if (free[i] && !seen[i]) {
      seen[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < w; x += 1) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 0; y < h; y += 1) {
    push(y * w);
    push(y * w + w - 1);
  }
  while (stack.length > 0) {
    const i = stack.pop() ?? 0;
    const x = i % w;
    const y = (i - x) / w;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (y > 0) push(i - w);
    if (y < h - 1) push(i + w);
  }
  return seen;
}

/** The largest 8-connected piece of `mask`. */
export function largestComponent(mask: Uint8Array, w: number, h: number): Uint8Array {
  const label = new Int32Array(w * h).fill(-1);
  let best = -1;
  let bestSize = 0;
  let next = 0;
  for (let start = 0; start < w * h; start += 1) {
    if (!mask[start] || label[start] !== -1) continue;
    const id = next++;
    let size = 0;
    const stack = [start];
    label[start] = id;
    while (stack.length > 0) {
      const i = stack.pop() ?? 0;
      size += 1;
      const x = i % w;
      const y = (i - x) / w;
      for (let dy = -1; dy <= 1; dy += 1)
        for (let dx = -1; dx <= 1; dx += 1) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const j = yy * w + xx;
          if (mask[j] && label[j] === -1) {
            label[j] = id;
            stack.push(j);
          }
        }
    }
    if (size > bestSize) {
      bestSize = size;
      best = id;
    }
  }
  return Uint8Array.from(label, (l) => (l === best && best >= 0 ? 1 : 0));
}

function summarize(
  mask: Uint8Array,
  w: number,
  h: number,
  threshold: number,
  source: Segmentation['source'],
  contrast = 255,
): Segmentation {
  let area = 0;
  let touches = false;
  const box: Box = { x0: w, y0: h, x1: 0, y1: 0 };
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1) {
      if (!mask[y * w + x]) continue;
      area += 1;
      box.x0 = Math.min(box.x0, x);
      box.y0 = Math.min(box.y0, y);
      box.x1 = Math.max(box.x1, x + 1);
      box.y1 = Math.max(box.y1, y + 1);
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touches = true;
    }
  if (area === 0) Object.assign(box, { x0: 0, y0: 0, x1: 0, y1: 0 });
  return {
    width: w,
    height: h,
    mask,
    area,
    box,
    touchesBorder: touches,
    threshold,
    contrast,
    source,
  };
}

export function segmentDrawing(img: RgbaImage): Segmentation {
  const { width: w, height: h, data } = img;
  const n = w * h;
  let transparent = 0;
  for (let i = 0; i < n; i += 1) if ((data[i * 4 + 3] ?? 255) < 128) transparent += 1;
  if (transparent / n > SEGMENT.alphaShare) {
    const alpha = new Uint8Array(n);
    for (let i = 0; i < n; i += 1) alpha[i] = (data[i * 4 + 3] ?? 0) >= 128 ? 1 : 0;
    return summarize(largestComponent(alpha, w, h), w, h, 128, 'alpha');
  }
  const r = Math.max(4, Math.round(Math.max(w, h) * SEGMENT.paperWindow));
  const contrast = new Uint8Array(n);
  const channels = [0, 1, 2].map((c) =>
    Uint8Array.from({ length: n }, (_, i) => data[i * 4 + c] ?? 0),
  );
  const papers = channels.map((ch) => localMax(ch, w, h, r));
  for (let i = 0; i < n; i += 1) {
    let m = 0;
    for (let c = 0; c < 3; c += 1) m = Math.max(m, (papers[c]?.[i] ?? 0) - (channels[c]?.[i] ?? 0));
    contrast[i] = m;
  }
  const threshold = Math.max(SEGMENT.minContrast, otsu(contrast));
  let ink: Uint8Array = Uint8Array.from(contrast, (v) => (v > threshold ? 1 : 0));
  const inkValues = Array.from(contrast)
    .filter((v) => v > threshold)
    .sort((a, b) => a - b);
  const inkContrast = inkValues[Math.floor(inkValues.length * 0.9)] ?? 0;
  ink = erode(dilate(ink, w, h, SEGMENT.closeRadius), w, h, SEGMENT.closeRadius);
  const outside = reachableFromEdge(
    ink.map((v) => (v ? 0 : 1)),
    w,
    h,
  );
  const inside = outside.map((v) => (v ? 0 : 1));
  return summarize(largestComponent(inside, w, h), w, h, threshold, 'ink', inkContrast);
}
