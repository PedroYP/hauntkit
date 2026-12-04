/**
 * A model from two to four drawings (T13, ADR-029): the front, the side (the subject facing
 * right), and optionally the top and the back. Each drawing is scaled to the subject's full
 * height, so drawings made at different sizes still agree. Shape: `hullField`. Colours:
 * each triangle takes the view it faces (front, back, side, top), so every side shows what
 * was drawn for it. Pure; the Studio runs it in Node (`hk drawing build`).
 */
import { drawingProblems, type DrawingModel, type DrawingProblem } from './drawing.ts';
import { downscale, type Box, type RgbaImage } from './image.ts';
import { hullField, resampleTo, surfaceNets } from './hull.ts';
import type { MeshData } from './mesh.ts';
import { segmentDrawing, type Segmentation } from './segment.ts';
import { backFromFront } from './texture.ts';
import type { ViewKind } from './views.ts';

export const MULTIVIEW = {
  /** Cells from the base to the top of each level. */
  levelRows: [72, 32],
  /** Side of each tile of the 2 × 2 atlas. */
  tile: 512,
  segmentSide: 256,
} as const;

export interface ViewPhotos {
  front: RgbaImage;
  side?: RgbaImage;
  top?: RgbaImage;
  back?: RgbaImage;
}

export interface MultiviewModel extends DrawingModel {
  /** The problems of each view, by view. */
  readonly viewProblems: Readonly<Partial<Record<ViewKind, readonly DrawingProblem[]>>>;
  /** Where each drawing was found, for scoring the model's outlines against them. */
  readonly views: Readonly<Partial<Record<ViewKind, Segmentation>>>;
}

/** Bilinear resize to exactly w × h. */
export function resize(img: RgbaImage, w: number, h: number): RgbaImage {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    const fy = Math.min(img.height - 1, Math.max(0, ((y + 0.5) * img.height) / h - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(img.height - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < w; x += 1) {
      const fx = Math.min(img.width - 1, Math.max(0, ((x + 0.5) * img.width) / w - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(img.width - 1, x0 + 1);
      const tx = fx - x0;
      for (let c = 0; c < 4; c += 1) {
        const p = (yy: number, xx: number): number => img.data[(yy * img.width + xx) * 4 + c] ?? 0;
        const top = p(y0, x0) * (1 - tx) + p(y0, x1) * tx;
        const bottom = p(y1, x0) * (1 - tx) + p(y1, x1) * tx;
        out[(y * w + x) * 4 + c] = top * (1 - ty) + bottom * ty;
      }
    }
  }
  return { width: w, height: h, data: out };
}

/** One view's tile: the drawing's box stretched to the tile, colours spread past the outline. */
function tileOf(
  photo: RgbaImage,
  seg: Segmentation,
  size: number,
): { tile: RgbaImage; inside: Uint8Array } {
  const sx = photo.width / seg.width;
  const sy = photo.height / seg.height;
  const box = seg.box;
  const x0 = Math.floor(box.x0 * sx);
  const y0 = Math.floor(box.y0 * sy);
  const w = Math.max(1, Math.ceil(box.x1 * sx) - x0);
  const h = Math.max(1, Math.ceil(box.y1 * sy) - y0);
  const cropped: RgbaImage = {
    width: w,
    height: h,
    data: (() => {
      const d = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y += 1)
        for (let x = 0; x < w; x += 1) {
          const i =
            (Math.min(photo.height - 1, y0 + y) * photo.width + Math.min(photo.width - 1, x0 + x)) *
            4;
          d.set(photo.data.subarray(i, i + 4), (y * w + x) * 4);
        }
      return d;
    })(),
  };
  const tile = resize(cropped, size, size);
  // Paper outside the drawing takes the nearest drawn colour (as in one view, DW-04).
  const inside = new Uint8Array(size * size);
  for (let y = 0; y < size; y += 1)
    for (let x = 0; x < size; x += 1) {
      const mx = Math.min(
        seg.width - 1,
        Math.floor(box.x0 + ((x + 0.5) / size) * (box.x1 - box.x0)),
      );
      const my = Math.min(
        seg.height - 1,
        Math.floor(box.y0 + ((y + 0.5) / size) * (box.y1 - box.y0)),
      );
      inside[y * size + x] = seg.mask[my * seg.width + mx] ?? 0;
    }
  const known = Uint8Array.from(inside);
  for (let pass = 0; pass < 10; pass += 1) {
    const add: number[] = [];
    for (let y = 0; y < size; y += 1)
      for (let x = 0; x < size; x += 1) {
        const i = y * size + x;
        if (known[i]) continue;
        const sum = [0, 0, 0];
        let n = 0;
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= size || yy >= size || !known[yy * size + xx]) continue;
          for (let c = 0; c < 3; c += 1)
            sum[c] = (sum[c] ?? 0) + (tile.data[(yy * size + xx) * 4 + c] ?? 0);
          n += 1;
        }
        if (n === 0) continue;
        for (let c = 0; c < 3; c += 1) tile.data[i * 4 + c] = (sum[c] ?? 0) / n;
        add.push(i);
      }
    for (const i of add) known[i] = 1;
  }
  for (let i = 3; i < tile.data.length; i += 4) tile.data[i] = 255;
  return { tile, inside };
}

/** Tiles: 0 front, 1 back, 2 side, 3 top; laid out 2 × 2. */
function atlasOf(tiles: readonly RgbaImage[], size: number): RgbaImage {
  const w = size * 2;
  const data = new Uint8ClampedArray(w * w * 4);
  tiles.forEach((t, k) => {
    const ox = (k % 2) * size;
    const oy = Math.floor(k / 2) * size;
    for (let y = 0; y < size; y += 1)
      data.set(t.data.subarray(y * size * 4, (y + 1) * size * 4), ((oy + y) * w + ox) * 4);
  });
  return { width: w, height: w, data };
}

function boxHeight(b: Box): number {
  return Math.max(1, b.y1 - b.y0);
}

interface Chart {
  tile: number;
  uv: (p: [number, number, number]) => [number, number];
}

export function drawingFromViews(
  photos: ViewPhotos,
  options: { heightM: number; levelRows?: readonly number[] },
): MultiviewModel {
  const segs: Partial<Record<ViewKind, Segmentation>> = {};
  const viewProblems: Partial<Record<ViewKind, DrawingProblem[]>> = {};
  for (const view of ['front', 'side', 'top', 'back'] as const) {
    const photo = photos[view];
    if (!photo) continue;
    const seg = segmentDrawing(downscale(photo, MULTIVIEW.segmentSide));
    segs[view] = seg;
    viewProblems[view] = drawingProblems(seg);
  }
  const front = segs.front;
  const side = segs.side;
  const problems = [...new Set(Object.values(viewProblems).flat())];
  const empty: MultiviewModel = {
    levels: [],
    texture: { width: 1, height: 1, data: new Uint8ClampedArray([255, 255, 255, 255]) },
    segmentation: front ?? segmentDrawing(downscale(photos.front, MULTIVIEW.segmentSide)),
    problems: problems.length > 0 ? problems : ['no-drawing'],
    sizeM: { width: 0, height: 0, depth: 0 },
    viewProblems,
    views: segs,
  };
  if (
    !front ||
    !side ||
    viewProblems.front?.includes('no-drawing') ||
    viewProblems.side?.includes('no-drawing')
  )
    return empty;

  const size = MULTIVIEW.tile;
  const frontView = tileOf(photos.front, front, size);
  const frontTile = frontView.tile;
  const backSeg = segs.back;
  // Without a back drawing, the front's colours without its lines or face (DW-04).
  const backTile =
    photos.back && backSeg && !viewProblems.back?.includes('no-drawing')
      ? tileOf(photos.back, backSeg, size).tile
      : backFromFront(frontTile, frontView.inside);
  const sideTile = tileOf(photos.side ?? photos.front, side, size).tile;
  const topSeg = segs.top;
  const hasTop =
    photos.top !== undefined && topSeg !== undefined && !viewProblems.top?.includes('no-drawing');
  const topTile =
    hasTop && photos.top && topSeg ? tileOf(photos.top, topSeg, size).tile : frontTile;
  const texture = atlasOf([frontTile, backTile, sideTile, topTile], size);

  const levels: MeshData[] = [];
  let widthM = 0;
  let depthM = 0;
  for (const rows of options.levelRows ?? MULTIVIEW.levelRows) {
    // One cell size for every view: each drawing is scaled to the subject's height.
    const fx = Math.max(
      2,
      Math.round((rows * (front.box.x1 - front.box.x0)) / boxHeight(front.box)),
    );
    const sz = Math.max(2, Math.round((rows * (side.box.x1 - side.box.x0)) / boxHeight(side.box)));
    const fm = resampleTo(front.mask, front.width, front.box, fx, rows);
    const sm = resampleTo(side.mask, side.width, side.box, sz, rows);
    const tm =
      hasTop && topSeg ? resampleTo(topSeg.mask, topSeg.width, topSeg.box, fx, sz) : undefined;
    const raw = surfaceNets(
      hullField({ front: fm, fx, side: sm, sz, rows, ...(tm ? { top: tm } : {}) }),
    );
    const nv = raw.positions.length / 3;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let v = 0; v < nv; v += 1) {
      const x = raw.positions[v * 3] ?? 0;
      const y = raw.positions[v * 3 + 1] ?? 0;
      const z = raw.positions[v * 3 + 2] ?? 0;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
    if (nv === 0 || maxY <= minY) return empty;
    const s = options.heightM / (maxY - minY);
    const sxLevel = levels.length > 0 && widthM > 0 ? widthM / (maxX - minX) : s;
    const szLevel = levels.length > 0 && depthM > 0 ? depthM / (maxZ - minZ) : s;
    // Charts by the direction a triangle faces; UVs from the field position (cell units).
    const u = (p: number, n: number): number => Math.min(1, Math.max(0, (p - 0.5) / n));
    const charts: Chart[] = [
      { tile: 0, uv: ([x, y]) => [u(x, fx), 1 - u(y, rows)] },
      { tile: 1, uv: ([x, y]) => [photos.back ? 1 - u(x, fx) : u(x, fx), 1 - u(y, rows)] },
      { tile: 2, uv: ([, y, z]) => [u(z, sz), 1 - u(y, rows)] },
      // Faces up or down: the top drawing, or else the front drawing seen through.
      {
        tile: hasTop ? 3 : 0,
        uv: ([x, y, z]) => (hasTop ? [u(x, fx), u(z, sz)] : [u(x, fx), 1 - u(y, rows)]),
      },
    ];
    // Smooth normals on the welded mesh.
    const acc = new Float64Array(nv * 3);
    const tris = raw.indices.length / 3;
    const faceN: [number, number, number][] = [];
    for (let t = 0; t < tris; t += 1) {
      const [a, b, c] = [
        raw.indices[t * 3] ?? 0,
        raw.indices[t * 3 + 1] ?? 0,
        raw.indices[t * 3 + 2] ?? 0,
      ];
      const P = (i: number): [number, number, number] => [
        raw.positions[i * 3] ?? 0,
        raw.positions[i * 3 + 1] ?? 0,
        raw.positions[i * 3 + 2] ?? 0,
      ];
      const [pa, pb, pc] = [P(a), P(b), P(c)];
      const e1 = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
      const e2 = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]];
      const n: [number, number, number] = [
        (e1[1] ?? 0) * (e2[2] ?? 0) - (e1[2] ?? 0) * (e2[1] ?? 0),
        (e1[2] ?? 0) * (e2[0] ?? 0) - (e1[0] ?? 0) * (e2[2] ?? 0),
        (e1[0] ?? 0) * (e2[1] ?? 0) - (e1[1] ?? 0) * (e2[0] ?? 0),
      ];
      faceN.push(n);
      for (const i of [a, b, c]) {
        acc[i * 3] = (acc[i * 3] ?? 0) + n[0];
        acc[i * 3 + 1] = (acc[i * 3 + 1] ?? 0) + n[1];
        acc[i * 3 + 2] = (acc[i * 3 + 2] ?? 0) + n[2];
      }
    }
    // Each triangle's chart; vertices are copied once per chart they are used in.
    const copies = new Map<string, number>();
    const pos: number[] = [];
    const nor: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    for (let t = 0; t < tris; t += 1) {
      const [nx, ny, nz] = faceN[t] ?? [0, 0, 1];
      const ax = Math.abs(nx);
      const ay = Math.abs(ny);
      const az = Math.abs(nz);
      const chart = az >= ax && az >= ay ? (nz >= 0 ? 0 : 1) : ax >= ay ? 2 : 3;
      const c = charts[chart];
      if (!c) continue;
      for (let k = 0; k < 3; k += 1) {
        const i = raw.indices[t * 3 + k] ?? 0;
        const key = `${i}:${chart}`;
        let copy = copies.get(key);
        if (copy === undefined) {
          copy = pos.length / 3;
          copies.set(key, copy);
          const p: [number, number, number] = [
            raw.positions[i * 3] ?? 0,
            raw.positions[i * 3 + 1] ?? 0,
            raw.positions[i * 3 + 2] ?? 0,
          ];
          pos.push(
            (p[0] - (minX + maxX) / 2) * sxLevel,
            (p[1] - minY) * s,
            (p[2] - (minZ + maxZ) / 2) * szLevel,
          );
          const len = Math.hypot(acc[i * 3] ?? 0, acc[i * 3 + 1] ?? 0, acc[i * 3 + 2] ?? 0) || 1;
          nor.push(
            (acc[i * 3] ?? 0) / len,
            (acc[i * 3 + 1] ?? 0) / len,
            (acc[i * 3 + 2] ?? 0) / len,
          );
          const [tu, tv] = c.uv(p);
          uvs.push(((c.tile % 2) + tu) / 2, (Math.floor(c.tile / 2) + tv) / 2);
        }
        idx.push(copy);
      }
    }
    const level: MeshData = {
      positions: Float32Array.from(pos),
      normals: Float32Array.from(nor),
      uvs: Float32Array.from(uvs),
      indices: Uint32Array.from(idx),
      sizeM: {
        width: (maxX - minX) * sxLevel,
        height: options.heightM,
        depth: (maxZ - minZ) * szLevel,
      },
      triangles: idx.length / 3,
    };
    if (levels.length === 0) {
      widthM = level.sizeM.width;
      depthM = level.sizeM.depth;
    }
    levels.push(level);
  }
  const main = levels[0];
  return {
    levels,
    texture,
    segmentation: front,
    problems,
    sizeM: main?.sizeM ?? { width: 0, height: 0, depth: 0 },
    viewProblems,
    views: segs,
  };
}
