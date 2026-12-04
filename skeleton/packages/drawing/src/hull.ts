/**
 * Shape from two to four views (T13, ADR-029, DW-06): the front drawing is inflated (as in
 * one view, DW-02), then each horizontal slice is fitted to the side drawing: its centre
 * goes to the side silhouette's centre, and its thickest point reaches the side
 * silhouette exactly. A top view, when given, cuts the shape like a visual hull. A front
 * circle and a side circle give a sphere, where the plain visual hull from the same two
 * views is 27 % too large (ADR-004). The surface is extracted with surface nets. Pure.
 */
import type { Box } from './image.ts';
import { inflate } from './inflate.ts';

/** A mask resampled to exactly `cols` × `rows` cells (area average), with no margin. */
export function resampleTo(
  mask: Uint8Array,
  w: number,
  box: Box,
  cols: number,
  rows: number,
): Uint8Array {
  const out = new Uint8Array(cols * rows);
  const sx = (box.x1 - box.x0) / cols;
  const sy = (box.y1 - box.y0) / rows;
  for (let y = 0; y < rows; y += 1) {
    const y0 = box.y0 + Math.floor(y * sy);
    const y1 = Math.max(y0 + 1, box.y0 + Math.floor((y + 1) * sy));
    for (let x = 0; x < cols; x += 1) {
      const x0 = box.x0 + Math.floor(x * sx);
      const x1 = Math.max(x0 + 1, box.x0 + Math.floor((x + 1) * sx));
      let on = 0;
      for (let yy = y0; yy < y1; yy += 1)
        for (let xx = x0; xx < x1; xx += 1) on += mask[yy * w + xx] ?? 0;
      out[y * cols + x] = on * 2 >= (y1 - y0) * (x1 - x0) ? 1 : 0;
    }
  }
  return out;
}

/** Signed distance to a mask's outline (positive inside), chamfer 3-4, in cells. */
export function signedDistance(mask: Uint8Array, w: number, h: number): Float32Array {
  const far = 1e9;
  const pass = (inside: boolean): Float32Array => {
    const d = new Float32Array(w * h);
    for (let i = 0; i < w * h; i += 1) d[i] = (mask[i] === 1) === inside ? far : 0;
    const at = (x: number, y: number): number =>
      x < 0 || y < 0 || x >= w || y >= h ? (inside ? 0 : far) : (d[y * w + x] ?? far);
    for (let y = 0; y < h; y += 1)
      for (let x = 0; x < w; x += 1) {
        const i = y * w + x;
        d[i] = Math.min(
          d[i] ?? far,
          at(x - 1, y) + 3,
          at(x, y - 1) + 3,
          at(x - 1, y - 1) + 4,
          at(x + 1, y - 1) + 4,
        );
      }
    for (let y = h - 1; y >= 0; y -= 1)
      for (let x = w - 1; x >= 0; x -= 1) {
        const i = y * w + x;
        d[i] = Math.min(
          d[i] ?? far,
          at(x + 1, y) + 3,
          at(x, y + 1) + 3,
          at(x + 1, y + 1) + 4,
          at(x - 1, y + 1) + 4,
        );
      }
    return d;
  };
  const inD = pass(true);
  const outD = pass(false);
  return Float32Array.from(inD, (v, i) => (mask[i] ? v / 3 : -(outD[i] ?? 0) / 3));
}

/** Runs of a mask row: [start, end) cell intervals. */
function runs(mask: Uint8Array, w: number, y: number): [number, number][] {
  const out: [number, number][] = [];
  let start = -1;
  for (let x = 0; x <= w; x += 1) {
    const on = x < w && mask[y * w + x] === 1;
    if (on && start < 0) start = x;
    if (!on && start >= 0) {
      out.push([start, x]);
      start = -1;
    }
  }
  return out;
}

export interface HullInput {
  /** The front silhouette: `fx` × `rows` cells. */
  front: Uint8Array;
  fx: number;
  /** The side silhouette, the subject facing right (+Z): `sz` × `rows` cells. */
  side: Uint8Array;
  sz: number;
  rows: number;
  /** Optional top silhouette, `fx` × `sz` (rows run towards the front: the subject's front is at the bottom of the page). */
  top?: Uint8Array;
}

export interface Field {
  /** Samples at cell centres, positive inside; one empty cell of margin all round. */
  readonly values: Float32Array;
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
}

/** The implicit shape; x right, y up (row 0 is the bottom), z towards the front. */
export function hullField(input: HullInput): Field {
  const { front, fx, side, sz, rows, top } = input;
  const nx = fx + 2;
  const ny = rows + 2;
  const nz = sz + 2;
  const values = new Float32Array(nx * ny * nz).fill(-1);
  const heights = inflate(front, fx, rows);
  const frontSd = signedDistance(front, fx, rows);
  const topSd = top ? signedDistance(top, fx, sz) : undefined;
  // Side runs per row; a row the side drawing misses borrows the nearest one.
  const sideRuns = Array.from({ length: rows }, (_, r) => runs(side, sz, r));
  const nearest = (r: number): [number, number][] => {
    for (let d = 0; d < rows; d += 1) {
      const a = sideRuns[r - d];
      if (a && a.length > 0) return a;
      const b = sideRuns[r + d];
      if (b && b.length > 0) return b;
    }
    return [];
  };
  for (let r = 0; r < rows; r += 1) {
    // Masks have row 0 at the top; the field has y = 0 at the bottom.
    const y = rows - 1 - r + 1;
    let rowMax = 0;
    for (let x = 0; x < fx; x += 1) rowMax = Math.max(rowMax, heights[r * fx + x] ?? 0);
    const slices = nearest(r).map(([a, b]) => ({ c: (a + b) / 2, half: (b - a) / 2 }));
    for (let x = 0; x < fx; x += 1) {
      const inFront = front[r * fx + x] === 1;
      const share = rowMax > 0 ? (heights[r * fx + x] ?? 0) / rowMax : 0;
      for (let z = 0; z < sz; z += 1) {
        const zc = z + 0.5;
        let v = -Infinity;
        for (const s of slices) {
          const d = Math.abs(zc - s.c);
          v = Math.max(v, inFront ? share * s.half - d : (frontSd[r * fx + x] ?? -1) - d);
        }
        if (!Number.isFinite(v)) v = -1;
        if (topSd) v = Math.min(v, topSd[z * fx + x] ?? -1);
        values[(z + 1) * nx * ny + y * nx + (x + 1)] = v;
      }
    }
  }
  return { values, nx, ny, nz };
}

export interface RawMesh {
  /** Cell units, the field's frame. */
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
}

/** Surface nets: one vertex per cell the surface crosses, one quad per crossed edge. */
export function surfaceNets(field: Field): RawMesh {
  const { values, nx, ny, nz } = field;
  const at = (x: number, y: number, z: number): number => values[z * nx * ny + y * nx + x] ?? -1;
  const vertexOf = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cellId = (x: number, y: number, z: number): number =>
    z * (nx - 1) * (ny - 1) + y * (nx - 1) + x;
  const positions: number[] = [];
  const corners: [number, number, number][] = [];
  for (let k = 0; k < 8; k += 1) corners.push([k & 1, (k >> 1) & 1, (k >> 2) & 1]);
  const edges: [number, number][] = [
    [0, 1],
    [2, 3],
    [4, 5],
    [6, 7],
    [0, 2],
    [1, 3],
    [4, 6],
    [5, 7],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
  ];
  for (let z = 0; z < nz - 1; z += 1)
    for (let y = 0; y < ny - 1; y += 1)
      for (let x = 0; x < nx - 1; x += 1) {
        const v = corners.map(([a, b, c]) => at(x + a, y + b, z + c));
        const inside = v.map((s) => s > 0);
        if (inside.every((s) => s) || inside.every((s) => !s)) continue;
        let sx = 0;
        let sy = 0;
        let sz2 = 0;
        let n = 0;
        for (const [p, q] of edges) {
          if (inside[p] === inside[q]) continue;
          const vp = v[p] ?? 0;
          const vq = v[q] ?? 0;
          const t = vp / (vp - vq);
          const [ax, ay, az] = corners[p] ?? [0, 0, 0];
          const [bx, by, bz] = corners[q] ?? [0, 0, 0];
          sx += ax + t * (bx - ax);
          sy += ay + t * (by - ay);
          sz2 += az + t * (bz - az);
          n += 1;
        }
        vertexOf[cellId(x, y, z)] = positions.length / 3;
        positions.push(x + sx / n, y + sy / n, z + sz2 / n);
      }
  const indices: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean): void => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) indices.push(a, c, b, a, d, c);
    else indices.push(a, b, c, a, c, d);
  };
  // Each edge between two samples with different signs joins the 4 cells around it.
  for (let z = 1; z < nz - 1; z += 1)
    for (let y = 1; y < ny - 1; y += 1)
      for (let x = 0; x < nx - 1; x += 1) {
        const a = at(x, y, z) > 0;
        if (a === at(x + 1, y, z) > 0) continue;
        quad(
          vertexOf[cellId(x, y - 1, z - 1)] ?? -1,
          vertexOf[cellId(x, y, z - 1)] ?? -1,
          vertexOf[cellId(x, y, z)] ?? -1,
          vertexOf[cellId(x, y - 1, z)] ?? -1,
          !a,
        );
      }
  for (let z = 1; z < nz - 1; z += 1)
    for (let y = 0; y < ny - 1; y += 1)
      for (let x = 1; x < nx - 1; x += 1) {
        const a = at(x, y, z) > 0;
        if (a === at(x, y + 1, z) > 0) continue;
        quad(
          vertexOf[cellId(x - 1, y, z - 1)] ?? -1,
          vertexOf[cellId(x - 1, y, z)] ?? -1,
          vertexOf[cellId(x, y, z)] ?? -1,
          vertexOf[cellId(x, y, z - 1)] ?? -1,
          !a,
        );
      }
  for (let z = 0; z < nz - 1; z += 1)
    for (let y = 1; y < ny - 1; y += 1)
      for (let x = 1; x < nx - 1; x += 1) {
        const a = at(x, y, z) > 0;
        if (a === at(x, y, z + 1) > 0) continue;
        quad(
          vertexOf[cellId(x - 1, y - 1, z)] ?? -1,
          vertexOf[cellId(x, y - 1, z)] ?? -1,
          vertexOf[cellId(x, y, z)] ?? -1,
          vertexOf[cellId(x - 1, y, z)] ?? -1,
          !a,
        );
      }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

/** Volume enclosed by a closed mesh (divergence theorem), in its units cubed. */
export function meshVolume(positions: ArrayLike<number>, indices: ArrayLike<number>): number {
  let v = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const a = (indices[t] ?? 0) * 3;
    const b = (indices[t + 1] ?? 0) * 3;
    const c = (indices[t + 2] ?? 0) * 3;
    const [ax, ay, az] = [positions[a] ?? 0, positions[a + 1] ?? 0, positions[a + 2] ?? 0];
    const [bx, by, bz] = [positions[b] ?? 0, positions[b + 1] ?? 0, positions[b + 2] ?? 0];
    const [cx, cy, cz] = [positions[c] ?? 0, positions[c + 1] ?? 0, positions[c + 2] ?? 0];
    v += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }
  return v;
}
