/**
 * From an inflated silhouette to a closed mesh that follows the asset contract by
 * construction (DW-03, ADR-024, ADR-028): metres, +Y up, the drawing facing +Z, the base's
 * centre at the origin, the declared height exactly. The front is the drawing, the back
 * mirrors it, and a wall along the outline joins them, so the mesh is closed and even a
 * part one cell wide has thickness. Pure.
 */
import type { Box } from './image.ts';

export interface MeshData {
  /** x, y, z per vertex, metres. */
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  /** Atlas coordinates: the front in u 0 to 0.5, the back in 0.5 to 1; v = 0 is the top row. */
  readonly uvs: Float32Array;
  readonly indices: Uint32Array;
  readonly sizeM: { width: number; height: number; depth: number };
  readonly triangles: number;
}

export interface Grid {
  readonly mask: Uint8Array;
  readonly width: number;
  readonly height: number;
  /** The cells the texture covers (the drawing's box in this grid). */
  readonly box: Box;
}

export const MESH = {
  /** Passes of smoothing along the outline (it is a staircase of cells before). */
  outlineSmoothing: 3,
  /** Least half-thickness of a cell, in cells: thin strokes keep some volume. */
  minHalfCells: 0.5,
  /** The wall's colour is read this many cells inside the outline. */
  wallInwardCells: 1.5,
} as const;

/** Area-averaged resampling of a mask to at most `maxCells` across, with one empty cell around. */
export function resampleMask(mask: Uint8Array, w: number, box: Box, maxCells: number): Grid {
  const bw = box.x1 - box.x0;
  const bh = box.y1 - box.y0;
  const scale = Math.min(1, maxCells / Math.max(1, bw, bh));
  const cw = Math.max(1, Math.round(bw * scale));
  const ch = Math.max(1, Math.round(bh * scale));
  const gw = cw + 2;
  const gh = ch + 2;
  const out = new Uint8Array(gw * gh);
  const sx = bw / cw;
  const sy = bh / ch;
  for (let y = 0; y < ch; y += 1) {
    const y0 = box.y0 + Math.floor(y * sy);
    const y1 = Math.max(y0 + 1, box.y0 + Math.floor((y + 1) * sy));
    for (let x = 0; x < cw; x += 1) {
      const x0 = box.x0 + Math.floor(x * sx);
      const x1 = Math.max(x0 + 1, box.x0 + Math.floor((x + 1) * sx));
      let on = 0;
      for (let yy = y0; yy < y1; yy += 1)
        for (let xx = x0; xx < x1; xx += 1) on += mask[yy * w + xx] ?? 0;
      out[(y + 1) * gw + (x + 1)] = on * 2 >= (y1 - y0) * (x1 - x0) ? 1 : 0;
    }
  }
  return { mask: out, width: gw, height: gh, box: { x0: 1, y0: 1, x1: cw + 1, y1: ch + 1 } };
}

export interface MeshOptions {
  heightM: number;
  /** Front-to-back thickness of the thickest part; default: round cross-sections. */
  depthM?: number;
  /** The width, metres; default from the cells. Lighter levels take the main level's. */
  widthM?: number;
}

const EMPTY: MeshData = {
  positions: new Float32Array(),
  normals: new Float32Array(),
  uvs: new Float32Array(),
  indices: new Uint32Array(),
  sizeM: { width: 0, height: 0, depth: 0 },
  triangles: 0,
};

/** Triangles of each 2 × 2 block of cells, counter-clockwise seen from +Z (y grows down). */
function frontTriangles(inside: (x: number, y: number) => boolean, w: number, h: number): number[] {
  const out: number[] = [];
  for (let y = 0; y < h - 1; y += 1)
    for (let x = 0; x < w - 1; x += 1) {
      const a = inside(x, y) ? y * w + x : -1;
      const b = inside(x + 1, y) ? y * w + x + 1 : -1;
      const c = inside(x, y + 1) ? (y + 1) * w + x : -1;
      const d = inside(x + 1, y + 1) ? (y + 1) * w + x + 1 : -1;
      const n = [a, b, c, d].filter((v) => v >= 0).length;
      if (n === 4) out.push(c, d, b, c, b, a);
      else if (n === 3) {
        if (a < 0) out.push(c, d, b);
        else if (b < 0) out.push(c, d, a);
        else if (c < 0) out.push(d, b, a);
        else out.push(c, b, a);
      }
    }
  return out;
}

export function buildMesh(grid: Grid, heights: Float32Array, options: MeshOptions): MeshData {
  const { mask, width: w, height: h, box } = grid;
  const inside = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === 1;
  const cells: number[] = [];
  let yMin = h;
  let yMax = -1;
  for (let i = 0; i < w * h; i += 1)
    if (mask[i]) {
      cells.push(i);
      const y = Math.floor(i / w);
      yMin = Math.min(yMin, y);
      yMax = Math.max(yMax, y);
    }
  const front = frontTriangles(inside, w, h);
  if (cells.length === 0 || yMax <= yMin || front.length === 0) return EMPTY;

  // Outline: front edges used by one triangle only, directed as the triangle has them.
  const used = new Map<string, number>();
  const key = (p: number, q: number): string => (p < q ? `${p},${q}` : `${q},${p}`);
  for (let t = 0; t < front.length; t += 3)
    for (let k = 0; k < 3; k += 1) {
      const k2 = key(front[t + k] ?? 0, front[t + ((k + 1) % 3)] ?? 0);
      used.set(k2, (used.get(k2) ?? 0) + 1);
    }
  const outlineEdges: [number, number][] = [];
  for (let t = 0; t < front.length; t += 3)
    for (let k = 0; k < 3; k += 1) {
      const p = front[t + k] ?? 0;
      const q = front[t + ((k + 1) % 3)] ?? 0;
      if (used.get(key(p, q)) === 1) outlineEdges.push([p, q]);
    }

  // Cell positions in cells (x right, y up from the lowest row), the outline smoothed.
  const cx = new Float64Array(w * h);
  const cy = new Float64Array(w * h);
  for (const i of cells) {
    cx[i] = i % w;
    cy[i] = yMax - Math.floor(i / w);
  }
  const neighbours = new Map<number, number[]>();
  for (const [p, q] of outlineEdges) {
    neighbours.set(p, [...(neighbours.get(p) ?? []), q]);
    neighbours.set(q, [...(neighbours.get(q) ?? []), p]);
  }
  for (let pass = 0; pass < MESH.outlineSmoothing; pass += 1) {
    const next = new Map<number, [number, number]>();
    for (const [p, ns] of neighbours) {
      let sx = 0;
      let sy = 0;
      for (const q of ns) {
        sx += cx[q] ?? 0;
        sy += cy[q] ?? 0;
      }
      next.set(p, [
        0.5 * (cx[p] ?? 0) + (0.5 * sx) / ns.length,
        0.5 * (cy[p] ?? 0) + (0.5 * sy) / ns.length,
      ]);
    }
    for (const [p, [x, y]] of next) {
      cx[p] = x;
      cy[p] = y;
    }
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let hMax = 0;
  for (const i of cells) {
    minX = Math.min(minX, cx[i] ?? 0);
    maxX = Math.max(maxX, cx[i] ?? 0);
    minY = Math.min(minY, cy[i] ?? 0);
    maxY = Math.max(maxY, cy[i] ?? 0);
    hMax = Math.max(hMax, Math.max(MESH.minHalfCells, heights[i] ?? 0));
  }
  // Metres per cell: the declared height exactly, after smoothing.
  const s = options.heightM / Math.max(1e-9, maxY - minY);
  const sx = options.widthM !== undefined ? options.widthM / Math.max(1e-9, maxX - minX) : s;
  const zScale = options.depthM !== undefined ? options.depthM / (2 * hMax) : s;
  const midX = (minX + maxX) / 2;

  const bw = box.x1 - box.x0;
  const bh = box.y1 - box.y0;
  /**
   * Texture coordinates of a cell, optionally moved `inward` cells towards the inside: the
   * wall takes its colour from just inside the outline, where the photo is the drawing,
   * not the paper at its very edge (which would stripe the sides).
   */
  const uvAt = (i: number, inward = 0): [number, number] => {
    let x = i % w;
    let y = Math.floor(i / w);
    if (inward > 0) {
      let sx = 0;
      let sy = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy += 1)
        for (let dx = -1; dx <= 1; dx += 1)
          if ((dx || dy) && inside(x + dx, y + dy)) {
            sx += dx;
            sy += dy;
            n += 1;
          }
      const len = Math.hypot(sx, sy);
      if (n > 0 && len > 0) {
        x += (sx / len) * inward;
        y += (sy / len) * inward;
      }
    }
    return [
      Math.min(1, Math.max(0, (x + 0.5 - box.x0) / bw)),
      Math.min(1, Math.max(0, (y + 0.5 - box.y0) / bh)),
    ];
  };

  // Vertices: front, back, and the wall's own copies of the outline (front colours).
  const outlineCells = [...neighbours.keys()];
  const total = cells.length * 2 + outlineCells.length * 2;
  const positions = new Float32Array(total * 3);
  const uvs = new Float32Array(total * 2);
  /** Each vertex's place in the welded topology (normals): front or back of its cell. */
  const weld = new Int32Array(total);
  const frontOf = new Int32Array(w * h).fill(-1);
  const backOf = new Int32Array(w * h).fill(-1);
  const wallFront = new Int32Array(w * h).fill(-1);
  const wallBack = new Int32Array(w * h).fill(-1);
  let n = 0;
  const put = (
    i: number,
    side: 1 | -1,
    [u, v]: [number, number],
    to: Int32Array,
    weldTo: number,
  ): void => {
    const z = Math.max(MESH.minHalfCells, heights[i] ?? 0) * zScale * side;
    positions[n * 3] = ((cx[i] ?? 0) - midX) * sx;
    positions[n * 3 + 1] = ((cy[i] ?? 0) - minY) * s;
    positions[n * 3 + 2] = z;
    uvs[n * 2] = u;
    uvs[n * 2 + 1] = v;
    weld[n] = weldTo < 0 ? n : weldTo;
    to[i] = n;
    n += 1;
  };
  const front01 = (i: number, inward = 0): [number, number] => {
    const [u, v] = uvAt(i, inward);
    return [0.5 * u, v];
  };
  for (const i of cells) put(i, 1, front01(i), frontOf, -1);
  for (const i of cells) {
    const [u, v] = uvAt(i);
    put(i, -1, [0.5 + 0.5 * u, v], backOf, -1);
  }
  for (const i of outlineCells)
    put(i, 1, front01(i, MESH.wallInwardCells), wallFront, frontOf[i] ?? -1);
  for (const i of outlineCells)
    put(i, -1, front01(i, MESH.wallInwardCells), wallBack, backOf[i] ?? -1);

  const indices: number[] = [];
  for (let t = 0; t < front.length; t += 3) {
    const [a = 0, b = 0, c = 0] = [front[t], front[t + 1], front[t + 2]];
    indices.push(frontOf[a] ?? 0, frontOf[b] ?? 0, frontOf[c] ?? 0);
    indices.push(backOf[c] ?? 0, backOf[b] ?? 0, backOf[a] ?? 0);
  }
  // The wall: for each outline edge p → q (the inside on its left), a quad facing out.
  for (const [p, q] of outlineEdges) {
    const pf = wallFront[p] ?? 0;
    const qf = wallFront[q] ?? 0;
    const pb = wallBack[p] ?? 0;
    const qb = wallBack[q] ?? 0;
    indices.push(pf, pb, qb, pf, qb, qf);
  }

  // Normals on the welded topology: the wall's copies share their cell's normal.
  const acc = new Float64Array(total * 3);
  for (let t = 0; t < indices.length; t += 3) {
    const [p, q, r] = [indices[t] ?? 0, indices[t + 1] ?? 0, indices[t + 2] ?? 0];
    const ax = positions[p * 3] ?? 0;
    const ay = positions[p * 3 + 1] ?? 0;
    const az = positions[p * 3 + 2] ?? 0;
    const ux = (positions[q * 3] ?? 0) - ax;
    const uy = (positions[q * 3 + 1] ?? 0) - ay;
    const uz = (positions[q * 3 + 2] ?? 0) - az;
    const vx = (positions[r * 3] ?? 0) - ax;
    const vy = (positions[r * 3 + 1] ?? 0) - ay;
    const vz = (positions[r * 3 + 2] ?? 0) - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    for (const v of [p, q, r]) {
      const k = weld[v] ?? v;
      acc[k * 3] = (acc[k * 3] ?? 0) + nx;
      acc[k * 3 + 1] = (acc[k * 3 + 1] ?? 0) + ny;
      acc[k * 3 + 2] = (acc[k * 3 + 2] ?? 0) + nz;
    }
  }
  const normals = new Float32Array(total * 3);
  for (let v = 0; v < total; v += 1) {
    const k = weld[v] ?? v;
    const x = acc[k * 3] ?? 0;
    const y = acc[k * 3 + 1] ?? 0;
    const z = acc[k * 3 + 2] ?? 0;
    const len = Math.hypot(x, y, z) || 1;
    normals[v * 3] = x / len;
    normals[v * 3 + 1] = y / len;
    normals[v * 3 + 2] = z / len;
  }

  return {
    positions,
    normals,
    uvs,
    indices: Uint32Array.from(indices),
    sizeM: { width: (maxX - minX) * sx, height: options.heightM, depth: 2 * hMax * zScale },
    triangles: indices.length / 3,
  };
}
