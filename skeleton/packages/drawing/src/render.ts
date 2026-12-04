/**
 * Renders of a model without a GPU (T14, DW-07): orthographic views from the front, side,
 * back and top, and a three-quarter view, with its texture and simple light. Kiro reads
 * them to review the model against the drawings, and the silhouettes give a number: how
 * much each view's outline matches its drawing (intersection over union). Pure.
 */
import type { RgbaImage } from './image.ts';
import type { MeshData } from './mesh.ts';
import type { ViewKind } from './views.ts';

export type RenderView = ViewKind | 'three-quarter';

/** Screen x, screen y (down), depth (towards the viewer) of a model point for a view. */
function project(view: RenderView, x: number, y: number, z: number): [number, number, number] {
  switch (view) {
    case 'front':
      return [x, -y, z];
    case 'back':
      return [-x, -y, -z];
    // The subject facing right, as in its side drawing.
    case 'side':
      return [z, -y, -x];
    // Seen from above, the subject's front at the bottom of the page.
    case 'top':
      return [x, z, y];
    case 'three-quarter': {
      const a = Math.PI / 5;
      const e = Math.PI / 12;
      const rx = x * Math.cos(a) + z * Math.sin(a);
      const rz = -x * Math.sin(a) + z * Math.cos(a);
      return [rx, -(y * Math.cos(e) - rz * Math.sin(e)), y * Math.sin(e) + rz * Math.cos(e)];
    }
  }
}

interface Projected {
  sx: Float64Array;
  sy: Float64Array;
  depth: Float64Array;
  scale: number;
}

function projectAll(
  mesh: MeshData,
  view: RenderView,
  w: number,
  h: number,
  margin: number,
): Projected {
  const n = mesh.positions.length / 3;
  const px = new Float64Array(n);
  const py = new Float64Array(n);
  const pd = new Float64Array(n);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i += 1) {
    const [a, b, c] = project(
      view,
      mesh.positions[i * 3] ?? 0,
      mesh.positions[i * 3 + 1] ?? 0,
      mesh.positions[i * 3 + 2] ?? 0,
    );
    px[i] = a;
    py[i] = b;
    pd[i] = c;
    minX = Math.min(minX, a);
    maxX = Math.max(maxX, a);
    minY = Math.min(minY, b);
    maxY = Math.max(maxY, b);
  }
  const scale = Math.min(
    (w * (1 - 2 * margin)) / Math.max(1e-9, maxX - minX),
    (h * (1 - 2 * margin)) / Math.max(1e-9, maxY - minY),
  );
  const ox = w / 2 - ((minX + maxX) / 2) * scale;
  const oy = h / 2 - ((minY + maxY) / 2) * scale;
  return {
    sx: px.map((v) => v * scale + ox),
    sy: py.map((v) => v * scale + oy),
    depth: pd,
    scale,
  };
}

/** Each covered pixel's triangle and barycentric weights, nearest triangle first. */
function rasterize(
  mesh: MeshData,
  p: Projected,
  w: number,
  h: number,
  onPixel: (i: number, t: number, b0: number, b1: number, b2: number) => void,
): void {
  const zbuf = new Float64Array(w * h).fill(-Infinity);
  const tris = mesh.indices.length / 3;
  for (let t = 0; t < tris; t += 1) {
    const a = mesh.indices[t * 3] ?? 0;
    const b = mesh.indices[t * 3 + 1] ?? 0;
    const c = mesh.indices[t * 3 + 2] ?? 0;
    const ax = p.sx[a] ?? 0;
    const ay = p.sy[a] ?? 0;
    const bx = p.sx[b] ?? 0;
    const by = p.sy[b] ?? 0;
    const cx = p.sx[c] ?? 0;
    const cy = p.sy[c] ?? 0;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-12) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y += 1)
      for (let x = x0; x <= x1; x += 1) {
        const qx = x + 0.5;
        const qy = y + 0.5;
        const w0 = ((bx - qx) * (cy - qy) - (by - qy) * (cx - qx)) / area;
        const w1 = ((cx - qx) * (ay - qy) - (cy - qy) * (ax - qx)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < -1e-9 || w1 < -1e-9 || w2 < -1e-9) continue;
        const d = w0 * (p.depth[a] ?? 0) + w1 * (p.depth[b] ?? 0) + w2 * (p.depth[c] ?? 0);
        const i = y * w + x;
        if (d <= (zbuf[i] ?? -Infinity)) continue;
        zbuf[i] = d;
        onPixel(i, t, w0, w1, w2);
      }
  }
}

/** The model's outline seen from a view: 1 where it covers the pixel. */
export function silhouette(mesh: MeshData, view: RenderView, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  rasterize(mesh, projectAll(mesh, view, w, h, 0), w, h, (i) => {
    out[i] = 1;
  });
  return out;
}

/** A shaded, textured picture of the model on a dark background. */
export function renderView(
  mesh: MeshData,
  texture: RgbaImage,
  view: RenderView,
  size = 384,
): RgbaImage {
  const w = size;
  const h = size;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i += 1) data.set([24, 24, 32, 255], i * 4);
  const p = projectAll(mesh, view, w, h, 0.06);
  // Light from the upper left, in front of the viewer.
  const [lx, ly, lz] = [-0.4, 0.6, 0.7];
  rasterize(mesh, p, w, h, (i, t, b0, b1, b2) => {
    const v = [
      mesh.indices[t * 3] ?? 0,
      mesh.indices[t * 3 + 1] ?? 0,
      mesh.indices[t * 3 + 2] ?? 0,
    ];
    const wts = [b0, b1, b2];
    let u = 0;
    let vv = 0;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    v.forEach((k, j) => {
      const wt = wts[j] ?? 0;
      u += wt * (mesh.uvs[k * 2] ?? 0);
      vv += wt * (mesh.uvs[k * 2 + 1] ?? 0);
      const [px, py, pz] = project(
        view,
        mesh.normals[k * 3] ?? 0,
        mesh.normals[k * 3 + 1] ?? 0,
        mesh.normals[k * 3 + 2] ?? 0,
      );
      nx += wt * px;
      ny += wt * -py;
      nz += wt * pz;
    });
    const len = Math.hypot(nx, ny, nz) || 1;
    const lambert = Math.max(0, (nx * lx + ny * ly + nz * lz) / len);
    const shade = 0.45 + 0.55 * lambert;
    const tx = Math.min(texture.width - 1, Math.max(0, Math.floor(u * texture.width)));
    const ty = Math.min(texture.height - 1, Math.max(0, Math.floor(vv * texture.height)));
    const ti = (ty * texture.width + tx) * 4;
    data[i * 4] = (texture.data[ti] ?? 0) * shade;
    data[i * 4 + 1] = (texture.data[ti + 1] ?? 0) * shade;
    data[i * 4 + 2] = (texture.data[ti + 2] ?? 0) * shade;
  });
  return { width: w, height: h, data };
}

/** A mask's box, as [x0, y0, x1, y1] (x1, y1 excluded); undefined when empty. */
function boxOf(
  mask: Uint8Array,
  w: number,
  h: number,
): [number, number, number, number] | undefined {
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1)
      if (mask[y * w + x]) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x + 1);
        y1 = Math.max(y1, y + 1);
      }
  return x1 < 0 ? undefined : [x0, y0, x1, y1];
}

/**
 * How well the model's outline from `view` matches a drawing's mask: both are fitted to
 * the same grid by their boxes, so paper size and position do not count. 0 to 1.
 */
export function silhouetteIoU(
  mesh: MeshData,
  view: RenderView,
  drawing: { mask: Uint8Array; width: number; height: number },
  cells = 96,
): number {
  const db = boxOf(drawing.mask, drawing.width, drawing.height);
  if (!db) return 0;
  const aspect = (db[2] - db[0]) / Math.max(1, db[3] - db[1]);
  const gh = cells;
  const gw = Math.max(1, Math.round(cells * aspect));
  const model = silhouette(mesh, view, gw, gh);
  let inter = 0;
  let union = 0;
  for (let y = 0; y < gh; y += 1)
    for (let x = 0; x < gw; x += 1) {
      const dx = Math.min(
        drawing.width - 1,
        Math.floor(db[0] + ((x + 0.5) / gw) * (db[2] - db[0])),
      );
      const dy = Math.min(
        drawing.height - 1,
        Math.floor(db[1] + ((y + 0.5) / gh) * (db[3] - db[1])),
      );
      const a = drawing.mask[dy * drawing.width + dx] === 1;
      const b = model[y * gw + x] === 1;
      if (a && b) inter += 1;
      if (a || b) union += 1;
    }
  return union === 0 ? 0 : inter / union;
}
