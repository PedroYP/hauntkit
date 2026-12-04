/**
 * A sample model written by code: a 30 cm ghost with a wavy hem and two eyes, about
 * 23,000 triangles, so its levels of detail are worth building. It follows the asset
 * contract by construction: metres, +Y up, the face towards +Z, the lowest point of the
 * hem at y = 0 and the body centred on the vertical axis. Pure geometry, no glTF.
 */

export interface MeshData {
  readonly positions: Float32Array<ArrayBuffer>;
  readonly normals: Float32Array<ArrayBuffer>;
  readonly indices: Uint32Array<ArrayBuffer>;
}

export const GHOST = {
  heightM: 0.3,
  radiusM: 0.085,
  /** The body widens by this share of the radius towards the hem. */
  flare: 0.3,
  hemWaveM: 0.025,
  hemWaves: 6,
  segments: 160,
  rings: 70,
  /** Share of the rings spent on the round top. */
  capShare: 0.3,
  eyeRadiusM: 0.013,
  eyeHeightM: 0.2,
  eyeSpacingM: 0.034,
  eyeSegments: 16,
  eyeRings: 10,
} as const;

type V3 = [number, number, number];

/** Radius and height of the body at t (0 at the top, 1 at the hem), before the hem wave. */
export function ghostProfile(t: number): { y: number; r: number } {
  const H = GHOST.heightM;
  const R = GHOST.radiusM;
  if (t <= GHOST.capShare) {
    const a = (t / GHOST.capShare) * (Math.PI / 2);
    return { y: H - R + R * Math.cos(a), r: R * Math.sin(a) };
  }
  const u = (t - GHOST.capShare) / (1 - GHOST.capShare);
  return { y: (H - R) * (1 - u), r: R * (1 + GHOST.flare * u * u) };
}

/** Area-weighted vertex normals. */
function vertexNormals(positions: Float32Array, indices: Uint32Array): Float32Array<ArrayBuffer> {
  const n = new Float32Array(positions.length);
  const p = (i: number): V3 => [
    positions[3 * i] ?? 0,
    positions[3 * i + 1] ?? 0,
    positions[3 * i + 2] ?? 0,
  ];
  for (let t = 0; t < indices.length; t += 3) {
    const ia = indices[t] ?? 0;
    const ib = indices[t + 1] ?? 0;
    const ic = indices[t + 2] ?? 0;
    const [a, b, c] = [p(ia), p(ib), p(ic)];
    const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const f: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const i of [ia, ib, ic])
      for (let k = 0; k < 3; k += 1) n[3 * i + k] = (n[3 * i + k] ?? 0) + (f[k] ?? 0);
  }
  for (let i = 0; i < n.length; i += 3) {
    const len = Math.hypot(n[i] ?? 0, n[i + 1] ?? 0, n[i + 2] ?? 0) || 1;
    n[i] = (n[i] ?? 0) / len;
    n[i + 1] = (n[i + 1] ?? 0) / len;
    n[i + 2] = (n[i + 2] ?? 0) / len;
  }
  return n;
}

/**
 * Triangles facing away from `centre(i)`: each triangle is flipped when its face normal
 * points towards the centre of the shape at its first vertex. Robust to winding mistakes.
 */
function outward(
  positions: number[],
  tris: [number, number, number][],
  away: (p: V3) => V3,
): Uint32Array<ArrayBuffer> {
  const out = new Uint32Array(tris.length * 3);
  const p = (i: number): V3 => [
    positions[3 * i] ?? 0,
    positions[3 * i + 1] ?? 0,
    positions[3 * i + 2] ?? 0,
  ];
  tris.forEach(([a, b, c], t) => {
    const [pa, pb, pc] = [p(a), p(b), p(c)];
    const u: V3 = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
    const v: V3 = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]];
    const f: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const centroid: V3 = [
      (pa[0] + pb[0] + pc[0]) / 3,
      (pa[1] + pb[1] + pc[1]) / 3,
      (pa[2] + pb[2] + pc[2]) / 3,
    ];
    const d = away(centroid);
    const flip = f[0] * d[0] + f[1] * d[1] + f[2] * d[2] < 0;
    out.set(flip ? [a, c, b] : [a, b, c], t * 3);
  });
  return out;
}

/** The body: a lathe of `ghostProfile`, closed at the top, open at the wavy hem. */
export function ghostBody(
  segments: number = GHOST.segments,
  rings: number = GHOST.rings,
): MeshData {
  const pos: number[] = [0, GHOST.heightM, 0];
  for (let k = 1; k <= rings; k += 1) {
    const t = k / rings;
    const { y, r } = ghostProfile(t);
    const u = Math.max(0, (t - GHOST.capShare) / (1 - GHOST.capShare));
    for (let j = 0; j < segments; j += 1) {
      const a = (2 * Math.PI * j) / segments;
      // The hem waves up and down; its lowest points touch y = 0.
      const wave = GHOST.hemWaveM * ((1 + Math.sin(GHOST.hemWaves * a)) / 2) * u ** 4;
      pos.push(r * Math.sin(a), y + wave, r * Math.cos(a));
    }
  }
  const at = (k: number, j: number): number => 1 + (k - 1) * segments + (j % segments);
  const tris: [number, number, number][] = [];
  for (let j = 0; j < segments; j += 1) tris.push([0, at(1, j), at(1, j + 1)]);
  for (let k = 1; k < rings; k += 1)
    for (let j = 0; j < segments; j += 1) {
      tris.push([at(k, j), at(k + 1, j), at(k + 1, j + 1)]);
      tris.push([at(k, j), at(k + 1, j + 1), at(k, j + 1)]);
    }
  const positions = new Float32Array(pos);
  // Away from the vertical axis, or up near the top.
  const indices = outward(pos, tris, ([x, y, z]) =>
    y > GHOST.heightM - GHOST.radiusM ? [x, y - (GHOST.heightM - GHOST.radiusM), z] : [x, 0, z],
  );
  return { positions, normals: vertexNormals(positions, indices), indices };
}

/** One eye: a sphere set into the face, at `side` −1 (left) or +1 (right). */
export function ghostEye(side: -1 | 1): MeshData {
  const R = GHOST.eyeRadiusM;
  const y0 = GHOST.eyeHeightM;
  // The body's surface at the eye's height, from the profile.
  let r: number = GHOST.radiusM;
  for (let i = 0; i <= 1000; i += 1) {
    const p = ghostProfile(i / 1000);
    if (p.y <= y0) {
      r = p.r;
      break;
    }
  }
  const x0 = side * GHOST.eyeSpacingM;
  const z0 = Math.sqrt(Math.max(0, r * r - x0 * x0)) - R * 0.4;
  const pos: number[] = [];
  const S = GHOST.eyeSegments;
  const L = GHOST.eyeRings;
  for (let i = 0; i <= L; i += 1) {
    const phi = (Math.PI * i) / L;
    for (let j = 0; j < S; j += 1) {
      const th = (2 * Math.PI * j) / S;
      pos.push(
        x0 + R * Math.sin(phi) * Math.cos(th),
        y0 + R * Math.cos(phi),
        z0 + R * Math.sin(phi) * Math.sin(th),
      );
    }
  }
  const at = (i: number, j: number): number => i * S + (j % S);
  const tris: [number, number, number][] = [];
  for (let i = 0; i < L; i += 1)
    for (let j = 0; j < S; j += 1) {
      if (i > 0) tris.push([at(i, j), at(i + 1, j), at(i, j + 1)]);
      if (i < L - 1) tris.push([at(i, j + 1), at(i + 1, j), at(i + 1, j + 1)]);
    }
  const positions = new Float32Array(pos);
  const indices = outward(pos, tris, ([x, y, z]) => [x - x0, y - y0, z - z0]);
  return { positions, normals: vertexNormals(positions, indices), indices };
}

/** Bounds of several meshes. */
export function boundsOf(meshes: readonly MeshData[]): { min: V3; max: V3 } {
  const min: V3 = [Infinity, Infinity, Infinity];
  const max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const m of meshes)
    for (let i = 0; i < m.positions.length; i += 3)
      for (let k = 0; k < 3; k += 1) {
        const v = m.positions[i + k] ?? 0;
        if (v < (min[k] ?? Infinity)) min[k] = v;
        if (v > (max[k] ?? -Infinity)) max[k] = v;
      }
  return { min, max };
}
