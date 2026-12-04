import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  checkPivot,
  checkScale,
  type AssetManifest,
  type GlbSummary,
} from '@hauntkit/assets/contract';
import { drawingManifest, drawingToModel, type DrawingModel } from './drawing.ts';
import { createImage, type RgbaImage } from './image.ts';
import { inflate } from './inflate.ts';
import { drawingFromViews } from './multiview.ts';
import { buildMesh, type MeshData } from './mesh.ts';
import { segmentDrawing } from './segment.ts';

type Shape = (x: number, y: number) => boolean;

/** A photo of paper: a light gradient (a shadow), a little noise, and the shape in ink. */
function photo(
  w: number,
  h: number,
  shape: Shape,
  style: { outline?: number; fill?: [number, number, number]; seed?: number } = {},
): RgbaImage {
  const img = createImage(w, h);
  let s = style.seed ?? 1;
  const noise = (): number => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return (s / 2147483648 - 0.5) * 8;
  };
  const near = (x: number, y: number, r: number): boolean => {
    for (let dy = -r; dy <= r; dy += 1)
      for (let dx = -r; dx <= r; dx += 1) if (shape(x + dx, y + dy) !== shape(x, y)) return true;
    return false;
  };
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1) {
      // Paper from 235 to 190 across the photo: a shadow, not ink.
      const paper = 235 - (45 * x) / w + noise();
      let c: [number, number, number] = [paper, paper - 3, paper - 8];
      if (shape(x, y) && style.fill) c = style.fill;
      if (style.outline && shape(x, y) && near(x, y, style.outline)) c = [30, 30, 40];
      img.data.set([c[0], c[1], c[2], 255], (y * w + x) * 4);
    }
  return img;
}

const ellipse =
  (cx: number, cy: number, rx: number, ry: number): Shape =>
  (x, y) =>
    ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;

/** Intersection over union of the found mask and the true shape. */
function iou(img: RgbaImage, shape: Shape): number {
  const seg = segmentDrawing(img);
  let inter = 0;
  let union = 0;
  for (let y = 0; y < img.height; y += 1)
    for (let x = 0; x < img.width; x += 1) {
      const a = seg.mask[y * img.width + x] === 1;
      const b = shape(x, y);
      if (a && b) inter += 1;
      if (a || b) union += 1;
    }
  return union === 0 ? 1 : inter / union;
}

/** Each edge of the welded mesh belongs to exactly two triangles: the mesh is closed. */
function closed(mesh: MeshData): boolean {
  const id = new Map<string, number>();
  const weld = (v: number): number => {
    const k = [0, 1, 2].map((c) => Math.round((mesh.positions[v * 3 + c] ?? 0) * 1e6)).join(',');
    if (!id.has(k)) id.set(k, id.size);
    return id.get(k) ?? 0;
  };
  const edges = new Map<string, number>();
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const tri = [0, 1, 2].map((k) => weld(mesh.indices[t + k] ?? 0));
    for (let k = 0; k < 3; k += 1) {
      const p = tri[k] ?? 0;
      const q = tri[(k + 1) % 3] ?? 0;
      const key = p < q ? `${p},${q}` : `${q},${p}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  return [...edges.values()].every((n) => n === 2);
}

/** What the asset validator would read from this level's GLB. */
function summary(mesh: MeshData): GlbSummary {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let v = 0; v < mesh.positions.length / 3; v += 1)
    for (let c = 0; c < 3; c += 1) {
      const x = mesh.positions[v * 3 + c] ?? 0;
      min[c] = Math.min(min[c] ?? 0, x);
      max[c] = Math.max(max[c] ?? 0, x);
    }
  return {
    file: 'x-lod0.glb',
    bytes: 1000,
    min: [min[0] ?? 0, min[1] ?? 0, min[2] ?? 0],
    max: [max[0] ?? 0, max[1] ?? 0, max[2] ?? 0],
    triangles: mesh.triangles,
    materials: 1,
    maxTexturePx: 1024,
    extensions: [],
  };
}

const manifestOf = (model: DrawingModel): AssetManifest =>
  drawingManifest(model, { id: 'test', title: 'Test', author: 'Tester', license: 'CC0-1.0' });

describe('DW-01: finding the drawing', () => {
  it(
    'finds outlined and filled shapes under uneven light, at IoU ≥ 0.9',
    { timeout: 30_000 },
    () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 40, max: 70 }),
          fc.integer({ min: 40, max: 90 }),
          fc.boolean(),
          fc.integer({ min: 1, max: 1000 }),
          (rx, ry, outlineOnly, seed) => {
            const shape = ellipse(128, 120, rx, ry);
            const img = photo(
              256,
              240,
              shape,
              outlineOnly ? { outline: 2, seed } : { fill: [200, 60, 50], outline: 1, seed },
            );
            expect(iou(img, shape)).toBeGreaterThan(0.9);
          },
        ),
        { numRuns: 12 },
      );
    },
  );

  it('keeps the largest piece: a stray mark is left out', () => {
    const body = ellipse(100, 120, 50, 80);
    const dot = ellipse(220, 30, 6, 6);
    const img = photo(256, 240, (x, y) => body(x, y) || dot(x, y), { outline: 2 });
    const seg = segmentDrawing(img);
    expect(seg.mask[30 * 256 + 220]).toBe(0);
    expect(seg.mask[120 * 256 + 100]).toBe(1);
  });

  it('names what the person can fix: blank paper, a cut-off drawing', () => {
    expect(
      drawingToModel(
        photo(200, 200, () => false),
        { heightM: 0.3 },
      ).problems,
    ).toEqual(['no-drawing']);
    const cut = drawingToModel(photo(200, 200, ellipse(10, 100, 60, 60), { outline: 2 }), {
      heightM: 0.3,
    });
    expect(cut.problems).toContain('touches-border');
  });

  it('a cut-out with transparency uses its alpha', () => {
    const img = createImage(100, 100, [0, 0, 0, 0]);
    const shape = ellipse(50, 50, 30, 40);
    for (let y = 0; y < 100; y += 1)
      for (let x = 0; x < 100; x += 1)
        if (shape(x, y)) img.data.set([90, 200, 90, 255], (y * 100 + x) * 4);
    const seg = segmentDrawing(img);
    expect(seg.source).toBe('alpha');
    expect(seg.area).toBeGreaterThan(0.95 * Math.PI * 30 * 40);
  });
});

describe('DW-02 and DW-03: the model follows the asset contract', () => {
  // Ten models, each built twice: under the whole suite's parallel load it needs more than
  // the default 5 s (it timed out once at 13 s for the file).
  it(
    'is closed, at the declared height, on its base, centred, within the budget',
    { timeout: 60_000 },
    () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 30, max: 70 }),
          fc.integer({ min: 40, max: 95 }),
          fc.double({ min: 0.1, max: 2, noNaN: true }),
          fc.option(fc.double({ min: 0.02, max: 0.6, noNaN: true }), { nil: undefined }),
          (rx, ry, heightM, depthM) => {
            const img = photo(256, 240, ellipse(128, 120, rx, ry), { outline: 2 });
            const model = drawingToModel(img, {
              heightM,
              ...(depthM !== undefined ? { depthM } : {}),
            });
            expect(model.problems).toEqual([]);
            const manifest = manifestOf(model);
            for (const level of model.levels) {
              expect(closed(level)).toBe(true);
              const s = summary(level);
              // The validator's own checks: real size within 3 %, base at y = 0, centred.
              expect(checkScale(manifest, s)).toEqual([]);
              expect(checkPivot(manifest, s)).toEqual([]);
              expect(s.max[1] - s.min[1]).toBeCloseTo(heightM, 6);
              if (depthM !== undefined) expect(s.max[2] - s.min[2]).toBeCloseTo(depthM, 6);
              expect(level.triangles).toBeLessThanOrEqual(50_000);
            }
            // The lighter level really is lighter.
            expect(model.levels[1]?.triangles ?? 0).toBeLessThan(model.levels[0]?.triangles ?? 0);
          },
        ),
        { numRuns: 10 },
      );
    },
  );

  it('a part is as thick as it is wide: a thin arm is thinner than the body', () => {
    const w = 60;
    const h = 40;
    const mask = new Uint8Array(w * h);
    // A body 20 cells wide and an arm 4 cells wide.
    for (let y = 5; y < 35; y += 1) for (let x = 5; x < 25; x += 1) mask[y * w + x] = 1;
    for (let y = 18; y < 22; y += 1) for (let x = 25; x < 55; x += 1) mask[y * w + x] = 1;
    const heights = inflate(mask, w, h);
    expect(heights[20 * w + 15] ?? 0).toBeGreaterThan(3 * (heights[20 * w + 45] ?? 0));
    // Across a strip of width W the height is close to W / 2 (round cross-sections).
    expect(heights[20 * w + 45] ?? 0).toBeGreaterThan(1.8);
    expect(heights[20 * w + 45] ?? 0).toBeLessThan(2.6);
    const mesh = buildMesh(
      { mask, width: w, height: h, box: { x0: 5, y0: 5, x1: 55, y1: 35 } },
      heights,
      { heightM: 1 },
    );
    expect(closed(mesh)).toBe(true);
  });

  it('the drawing faces +Z: the front surface carries the left half of the atlas', () => {
    const model = drawingToModel(
      photo(256, 240, ellipse(128, 120, 60, 90), { fill: [40, 160, 60] }),
      { heightM: 0.3 },
    );
    const level = model.levels[0];
    let front = 0;
    let frontLeft = 0;
    for (let v = 0; v < (level?.positions.length ?? 0) / 3; v += 1) {
      if ((level?.positions[v * 3 + 2] ?? 0) <= 1e-6) continue;
      front += 1;
      if ((level?.uvs[v * 2] ?? 1) <= 0.5) frontLeft += 1;
    }
    expect(front).toBeGreaterThan(0);
    expect(frontLeft).toBe(front);
    // The texture is the drawing: its middle is the drawing's green, not paper.
    const t = model.texture;
    const mid = ((t.height >> 1) * t.width + (t.width >> 2)) * 4;
    expect(t.data[mid + 1] ?? 0).toBeGreaterThan((t.data[mid] ?? 0) + 60);
  });

  it('the back keeps the fill colour, without the dark lines (FN-035)', () => {
    // A yellow face with thick black lines across it, as in the phone test's cat.
    const face = ellipse(128, 120, 90, 100);
    const img = photo(256, 240, face, { fill: [230, 210, 60], outline: 3 });
    for (let y = 60; y < 180; y += 1)
      for (let x = 60; x < 196; x += 1)
        if (face(x, y) && (y % 24 < 5 || x % 30 < 4))
          img.data.set([25, 25, 30, 255], (y * 256 + x) * 4);
    const t = drawingToModel(img, { heightM: 0.3 }).texture;
    const half = t.width / 2;
    const at = (x: number): number[] => {
      const i = ((t.height >> 1) * t.width + x) * 4;
      return [t.data[i] ?? 0, t.data[i + 1] ?? 0, t.data[i + 2] ?? 0];
    };
    // The middle of the back half: still yellow (red and green high, blue low).
    const [r, g, b] = at(Math.round(half + half / 2));
    expect(r).toBeGreaterThan(170);
    expect(g).toBeGreaterThan(150);
    expect(b).toBeLessThan(110);
  });

  it('gives the same model for the same photo', () => {
    const img = photo(200, 220, ellipse(100, 110, 50, 80), { outline: 2 });
    const a = drawingToModel(img, { heightM: 1.7 });
    const b = drawingToModel(img, { heightM: 1.7 });
    expect(Array.from(a.levels[0]?.positions ?? [])).toEqual(
      Array.from(b.levels[0]?.positions ?? []),
    );
  });
});

describe('DW-06: a model from a front and a side drawing follows the contract', () => {
  it(
    'takes its width from the front, its depth from the side, at the declared height',
    { timeout: 30_000 },
    () => {
      const front = photo(256, 240, ellipse(128, 120, 40, 100), {
        fill: [200, 60, 50],
        outline: 2,
      });
      const side = photo(256, 240, ellipse(128, 120, 20, 100), { fill: [200, 60, 50], outline: 2 });
      const m = drawingFromViews({ front, side }, { heightM: 1.7 });
      expect(m.problems).toEqual([]);
      const manifest = manifestOf(m);
      for (const level of m.levels) {
        expect(closed(level)).toBe(true);
        expect(checkScale(manifest, summary(level))).toEqual([]);
        expect(checkPivot(manifest, summary(level))).toEqual([]);
        expect(level.triangles).toBeLessThanOrEqual(50_000);
      }
      // Front 80 × 200 px, side 40 × 200 px: width 0.4 and depth 0.2 of the height (±10 %).
      expect(m.sizeM.width / m.sizeM.height).toBeCloseTo(0.4, 1);
      expect(m.sizeM.depth / m.sizeM.height).toBeCloseTo(0.2, 1);
      expect(m.levels[1]?.triangles ?? 0).toBeLessThan(m.levels[0]?.triangles ?? 0);
      // A missing side drawing is named for that view.
      const blank = photo(256, 240, () => false);
      const noSide = drawingFromViews({ front, side: blank }, { heightM: 1.7 });
      expect(noSide.levels).toEqual([]);
      expect(noSide.viewProblems.side).toEqual(['no-drawing']);
    },
  );
});
