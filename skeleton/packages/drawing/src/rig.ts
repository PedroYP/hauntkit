import { silhouette } from './render.ts';

/**
 * Where a drawn model's bones go (T15, ADR-030, DW-08): a hip, a spine, two legs when the
 * lower body splits in two, and two arms when the upper body has parts out to the sides.
 * Found from horizontal slices of the model's vertices, so it works for any drawing; Blender
 * then weights and animates the rig. Pure. Coordinates: glTF (metres, +Y up, front +Z).
 */

export type V3 = [number, number, number];

export interface Bone {
  name: 'hips' | 'spine' | 'leg.L' | 'leg.R' | 'arm.L' | 'arm.R';
  head: V3;
  tail: V3;
  parent?: Bone['name'];
}

export const RIG = {
  slices: 32,
  /** A gap wider than this share of the width splits a slice into runs. */
  gapShare: 0.04,
  /**
   * Legs must reach at least this share of the height from the base. A child's cat with a
   * huge head has legs about 10 % of its height (ADR-030).
   */
  minLegShare: 0.06,
  /** Arms are compared with the rows this share of the height below and above them. */
  armBand: 0.06,
  /** Arms make their rows at least this many times as wide as the torso and the neck. */
  armWidening: 1.5,
} as const;

/** Positions shared by several vertices (seams, UV copies) become one; `map` gives each vertex its welded index. */
export function weldPositions(
  positions: ArrayLike<number>,
  indices: ArrayLike<number>,
  precisionM = 1e-5,
): { positions: Float32Array; triangles: Uint32Array; map: Uint32Array } {
  const n = positions.length / 3;
  const key = new Map<string, number>();
  const map = new Uint32Array(n);
  const out: number[] = [];
  for (let v = 0; v < n; v += 1) {
    const x = positions[v * 3] ?? 0;
    const y = positions[v * 3 + 1] ?? 0;
    const z = positions[v * 3 + 2] ?? 0;
    const k = `${Math.round(x / precisionM)},${Math.round(y / precisionM)},${Math.round(z / precisionM)}`;
    let id = key.get(k);
    if (id === undefined) {
      id = out.length / 3;
      key.set(k, id);
      out.push(x, y, z);
    }
    map[v] = id;
  }
  const tris: number[] = [];
  for (let t = 0; t < indices.length; t += 3) {
    const a = map[indices[t] ?? 0] ?? 0;
    const b = map[indices[t + 1] ?? 0] ?? 0;
    const c = map[indices[t + 2] ?? 0] ?? 0;
    // Triangles that collapse when welded carry no surface.
    if (a !== b && b !== c && a !== c) tris.push(a, b, c);
  }
  return { positions: Float32Array.from(out), triangles: Uint32Array.from(tris), map };
}

/** Runs of x values in one slice: [start, end] intervals, left to right. */
function runs(xs: number[], gap: number): [number, number][] {
  if (xs.length === 0) return [];
  xs.sort((a, b) => a - b);
  const out: [number, number][] = [];
  let start = xs[0] ?? 0;
  let last = start;
  for (const x of xs.slice(1)) {
    if (x - last > gap) {
      out.push([start, last]);
      start = x;
    }
    last = x;
  }
  out.push([start, last]);
  return out;
}

/**
 * The rig for a model: always hips and spine; legs and arms when the shape has them. The
 * shape is read from the model's front silhouette, rasterised from its triangles, so a
 * light level with few vertices still shows its thin legs (ADR-030).
 */
export function rigBones(positions: ArrayLike<number>, indices: ArrayLike<number>): Bone[] {
  const n = positions.length / 3;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let v = 0; v < n; v += 1) {
    minX = Math.min(minX, positions[v * 3] ?? 0);
    maxX = Math.max(maxX, positions[v * 3] ?? 0);
    minY = Math.min(minY, positions[v * 3 + 1] ?? 0);
    maxY = Math.max(maxY, positions[v * 3 + 1] ?? 0);
  }
  const height = Math.max(1e-6, maxY - minY);
  const width = Math.max(1e-6, maxX - minX);
  // Square cells; rows from the top, as the front view shows them.
  const rows = RIG.slices * 3;
  const cols = Math.max(4, Math.round((rows * width) / height));
  const mask = silhouette(
    {
      positions: Float32Array.from(positions),
      indices: Uint32Array.from(indices),
      normals: new Float32Array(),
      uvs: new Float32Array(),
      sizeM: { width, height, depth: 0 },
      triangles: indices.length / 3,
    },
    'front',
    cols,
    rows,
  );
  const xOf = (c: number): number => minX + ((c + 0.5) / cols) * width;
  const gapCells = Math.max(1, Math.round(RIG.gapShare * cols));
  /** Runs of each row in metres, rows counted from the base. */
  const sliceRuns = Array.from({ length: rows }, (_, s): [number, number][] => {
    const r = rows - 1 - s;
    const xs: number[] = [];
    for (let c = 0; c < cols; c += 1) if (mask[r * cols + c]) xs.push(c);
    return runs(xs, gapCells).map(([a, b]): [number, number] => [xOf(a), xOf(b)]);
  });
  const yOf = (s: number): number => minY + ((s + 0.5) / rows) * height;

  // Legs: from the base up, rows that split in two (or more) runs. A row or two where a
  // foot reaches across do not end them.
  let legTop = -1;
  let misses = 0;
  for (let s = 0; s < rows; s += 1) {
    if ((sliceRuns[s]?.length ?? 0) >= 2) {
      legTop = s;
      misses = 0;
    } else if (legTop >= 0 && misses < 2) misses += 1;
    else if (legTop >= 0 || s > rows * 0.05) break;
  }
  const hasLegs = legTop >= 0 && (legTop + 1) / rows >= RIG.minLegShare;
  const hipY = hasLegs ? yOf(legTop) : minY + 0.15 * height;
  const bones: Bone[] = [
    { name: 'hips', head: [0, minY + 0.02 * height, 0], tail: [0, hipY, 0] },
    { name: 'spine', head: [0, hipY, 0], tail: [0, maxY - 0.05 * height, 0], parent: 'hips' },
  ];
  if (hasLegs) {
    // The feet: the lowest row that splits.
    const base = sliceRuns.find((r) => r.length >= 2) ?? [];
    const left = base[0];
    const right = base[base.length - 1];
    if (left && right) {
      const lx = (left[0] + left[1]) / 2;
      const rx = (right[0] + right[1]) / 2;
      // glTF +X is the model's left side (its right is on the viewer's left in the front view).
      bones.push(
        { name: 'leg.L', head: [rx, hipY, 0], tail: [rx, minY, 0], parent: 'hips' },
        { name: 'leg.R', head: [lx, hipY, 0], tail: [lx, minY, 0], parent: 'hips' },
      );
    }
  }
  // Arms: above the hips, a band of rows clearly wider than the torso below it and the
  // neck above it (arms joined to the body), or rows whose outer parts stand apart from
  // the middle (arms drawn apart). A big head is wide over many rows and is not taken.
  const span = (s: number): [number, number] | undefined => {
    const r = sliceRuns[s];
    const first = r?.[0];
    const last = r?.[r.length - 1];
    return first && last ? [first[0], last[1]] : undefined;
  };
  const wide = (s: number): number => {
    const sp = span(s);
    return sp ? sp[1] - sp[0] : 0;
  };
  const k = Math.max(2, Math.round(rows * RIG.armBand));
  let best: { s: number; torso: [number, number] } | undefined;
  for (let s = legTop + 1 + k; s < Math.floor(rows * 0.85); s += 1) {
    const here = wide(s);
    const below = span(s - k);
    const r = sliceRuns[s] ?? [];
    let torso: [number, number] | undefined;
    if (r.length >= 3) {
      const mid = r[Math.floor(r.length / 2)];
      if (mid) torso = [mid[0], mid[1]];
    } else if (
      below &&
      here >= RIG.armWidening * (below[1] - below[0]) &&
      here >= RIG.armWidening * wide(Math.min(rows - 1, s + k))
    )
      torso = below;
    if (!torso) continue;
    if (!best || here > wide(best.s)) best = { s, torso };
  }
  if (best) {
    const y = yOf(best.s);
    const sp = span(best.s);
    if (sp)
      bones.push(
        { name: 'arm.R', head: [best.torso[0], y, 0], tail: [sp[0], y, 0], parent: 'spine' },
        { name: 'arm.L', head: [best.torso[1], y, 0], tail: [sp[1], y, 0], parent: 'spine' },
      );
  }
  return bones;
}
