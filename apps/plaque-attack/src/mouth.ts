/**
 * A giant mouth built from code: 28 permanent teeth (no wisdom teeth) on two U-shaped
 * arches, pink gums, and jaws that open on a hinge at the back. Built in millimetres and
 * scaled ten times (1 mm is 1 cm), so a 5.5 cm arch becomes 55 cm across.
 *
 * Each crown starts as a sphere pushed towards a box, then shaped by its type: chisel
 * incisors, pointed canines, two-cusp premolars and four-cusp molars. Crown sizes are
 * rounded textbook values (mesiodistal width, crown height, labiolingual thickness).
 */
import {
  CatmullRomCurve3,
  Color,
  Group,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
} from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export type Jaw = 'upper' | 'lower';
/** The patient's side: their right is on the viewer's left. */
export type Side = 'right' | 'left';
export type ToothType = 'incisor' | 'canine' | 'premolar' | 'molar';
export type Surface = 'outer' | 'inner' | 'top';

export const TYPE_COLOURS: Readonly<Record<ToothType, string>> = {
  incisor: '#5ab8ff',
  canine: '#ffc65a',
  premolar: '#62e0a0',
  molar: '#c08bff',
};

/** Tooth 1 to 7 from the midline. */
const KINDS: readonly { type: ToothType; key: string }[] = [
  { type: 'incisor', key: 'central' },
  { type: 'incisor', key: 'lateral' },
  { type: 'canine', key: 'canine' },
  { type: 'premolar', key: 'premolar1' },
  { type: 'premolar', key: 'premolar2' },
  { type: 'molar', key: 'molar1' },
  { type: 'molar', key: 'molar2' },
];
/** [width, height, thickness] of each crown in mm, tooth 1 to 7. */
const SIZES: Readonly<Record<Jaw, readonly (readonly [number, number, number])[]>> = {
  upper: [
    [8.5, 10.5, 7],
    [6.5, 9, 6],
    [7.5, 10, 8],
    [7, 8.5, 9],
    [6.5, 8, 9],
    [10, 7.5, 11],
    [9, 7, 11],
  ],
  lower: [
    [5, 9, 6],
    [5.5, 9.5, 6],
    [7, 11, 7.5],
    [7, 8.5, 7.5],
    [7, 8, 8],
    [11, 7.5, 10.5],
    [10.5, 7, 10],
  ],
};
/** The arch: z = front - bend · x² (mm), the front teeth towards +Z. */
const ARCH: Readonly<Record<Jaw, { front: number; bend: number }>> = {
  upper: { front: 24, bend: 0.05 },
  lower: { front: 21, bend: 0.056 },
};
const GAP_MM = 0.4;
const HINGE_Z_MM = -34;
const MM = 0.01;

export interface Tooth {
  mesh: Mesh;
  material: MeshStandardMaterial;
  /** FDI number: quadrant (1 upper right, 2 upper left, 3 lower left, 4 lower right), tooth. */
  fdi: number;
  type: ToothType;
  jaw: Jaw;
  side: Side;
  /** 0 (central incisor) to 6 (second molar). */
  index: number;
  /** i18n key part: `app.tooth.<key>.label`. */
  key: string;
  size: readonly [number, number, number];
}

/** A point on a tooth, in its jaw's frame (mm): where a brush or a blob sits. */
export interface SurfaceFrame {
  position: Vector3;
  /** Out of the tooth's surface. */
  normal: Vector3;
  /** Towards the biting edge. */
  up: Vector3;
  /** Along the arch, towards the front of the mouth. */
  forward: Vector3;
}

export interface Mouth {
  /** Scaled to metres; add it to the placed content. */
  readonly root: Group;
  readonly teeth: readonly Tooth[];
  jaw(jaw: Jaw): Group;
  tooth(jaw: Jaw, side: Side, index: number): Tooth;
  /** `along`: 0 at the gum line, 1 at the biting edge (outer and inner surfaces). */
  frame(jaw: Jaw, side: Side, index: number, surface: Surface, along?: number): SurfaceFrame;
  /** 0 closed (edge to edge), 1 open; the jaws move there smoothly. */
  setOpen(k: number): void;
  update(dtS: number): void;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const bump = (x: number, z: number, cx: number, cz: number, s: number): number =>
  Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (s * s));

/** A crown with the cervical line at y 0, the biting edge up (+Y), the outer face at +Z. */
function crown(type: ToothType, [w, h, t]: readonly [number, number, number]): BufferGeometry {
  const sphere = new SphereGeometry(1, 30, 22);
  sphere.deleteAttribute('uv');
  sphere.deleteAttribute('normal');
  const g = mergeVertices(sphere);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const sx = p.getX(i);
    const sy = p.getY(i);
    const sz = p.getZ(i);
    // Towards a box with round edges.
    const bx = Math.sign(sx) * Math.abs(sx) ** 0.6;
    const by = Math.sign(sy) * Math.abs(sy) ** 0.7;
    const bz = Math.sign(sz) * Math.abs(sz) ** 0.6;
    const k = (by + 1) / 2;
    const top = smooth(0.35, 1, by);
    let width: number;
    let thick: number;
    let lift = 0;
    if (type === 'incisor') {
      width = 0.78 + 0.22 * k;
      thick = 1 - 0.72 * k ** 1.4;
    } else if (type === 'canine') {
      width = (0.86 + 0.24 * k) * (1 - 0.72 * k ** 3);
      thick = 1 - 0.4 * k;
      lift = 1.6 * top * (1 - Math.abs(bx));
    } else if (type === 'premolar') {
      width = 0.86 + 0.14 * k;
      thick = 0.9 + 0.1 * k;
      lift = top * (1.5 * bump(0, bz, 0, 0.45, 0.4) + 1.0 * bump(0, bz, 0, -0.45, 0.4) - 0.5);
    } else {
      width = 0.9 + 0.1 * k;
      thick = 0.9 + 0.1 * k;
      lift =
        top *
        (1.3 * (bump(bx, bz, 0.45, 0.45, 0.38) + bump(bx, bz, -0.45, 0.45, 0.38)) +
          1.0 * (bump(bx, bz, 0.45, -0.45, 0.38) + bump(bx, bz, -0.45, -0.45, 0.38)) -
          0.6);
    }
    p.setXYZ(i, (bx * w * width) / 2, k * h + lift, (bz * t * thick) / 2);
  }
  g.computeVertexNormals();
  return g;
}

interface ArchPoint {
  x: number;
  z: number;
  /** Unit tangent away from the midline, on the right half (x > 0). */
  tx: number;
  tz: number;
}

/** Points along one half of the arch, by arc length from the midline (mm). */
function archAt(jaw: Jaw, s: number): ArchPoint {
  const { front, bend } = ARCH[jaw];
  let x = 0;
  let len = 0;
  const step = 0.05;
  while (len < s) {
    const dz = 2 * bend * (x + step / 2) * step;
    len += Math.hypot(step, dz);
    x += step;
  }
  const slope = -2 * bend * x;
  const n = Math.hypot(1, slope);
  return { x, z: front - bend * x * x, tx: 1 / n, tz: slope / n };
}

export function createMouth(): Mouth {
  const root = new Group();
  root.name = 'pa-mouth';
  root.scale.setScalar(MM);
  const pivots: Record<Jaw, Group> = { upper: new Group(), lower: new Group() };
  const jaws: Record<Jaw, Group> = { upper: new Group(), lower: new Group() };
  for (const j of ['upper', 'lower'] as const) {
    pivots[j].position.z = HINGE_Z_MM;
    jaws[j].position.z = -HINGE_Z_MM;
    pivots[j].add(jaws[j]);
    root.add(pivots[j]);
  }
  const gumMaterial = new MeshStandardMaterial({ color: '#e8838f', roughness: 0.55 });
  const teeth: Tooth[] = [];
  const geometries = new Map<string, BufferGeometry>();

  for (const jaw of ['upper', 'lower'] as const) {
    const sizes = SIZES[jaw];
    let s = 0;
    const centres: number[] = [];
    for (const [w] of sizes) {
      centres.push(s + w / 2);
      s += w + GAP_MM;
    }
    for (const side of ['right', 'left'] as const) {
      // The patient's right is the viewer's left (-X).
      const sign = side === 'right' ? -1 : 1;
      KINDS.forEach((kind, index) => {
        const size = sizes[index] ?? [7, 8, 8];
        const at = archAt(jaw, centres[index] ?? 0);
        const key = `${jaw}-${index}`;
        let geometry = geometries.get(key);
        if (!geometry) {
          geometry = crown(kind.type, size);
          geometries.set(key, geometry);
        }
        const material = new MeshStandardMaterial({
          color: '#f6f1e6',
          roughness: 0.32,
          emissive: new Color('#000000'),
        });
        const mesh = new Mesh(geometry, material);
        // Outer face (+Z) along the arch's outward normal.
        const nx = -at.tz * sign;
        const nz = at.tx;
        const yaw = Math.atan2(nx, nz);
        const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw);
        if (jaw === 'upper')
          q.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI));
        mesh.quaternion.copy(q);
        mesh.position.set(sign * at.x, jaw === 'upper' ? size[1] : -size[1], at.z);
        const quadrant = jaw === 'upper' ? (side === 'right' ? 1 : 2) : side === 'left' ? 3 : 4;
        const tooth: Tooth = {
          mesh,
          material,
          fdi: quadrant * 10 + index + 1,
          type: kind.type,
          jaw,
          side,
          index,
          key: kind.key,
          size,
        };
        mesh.userData = { tooth };
        jaws[jaw].add(mesh);
        teeth.push(tooth);
      });
    }
    // The gum: a band along the arch at the necks of the teeth, closed at both ends.
    const ends = s - GAP_MM;
    const pts: Vector3[] = [];
    const gumY = jaw === 'upper' ? 12.8 : -12.6;
    for (let u = -ends; u <= ends + 1e-6; u += ends / 24) {
      const a = archAt(jaw, Math.abs(u));
      pts.push(new Vector3(Math.sign(u) * a.x, gumY, a.z));
    }
    const curve = new CatmullRomCurve3(pts);
    const gum = new Mesh(new TubeGeometry(curve, 96, 5.6, 14, false), gumMaterial);
    const first = pts[0];
    const last = pts[pts.length - 1];
    for (const end of [first, last]) {
      if (!end) continue;
      const cap = new Mesh(new SphereGeometry(5.6, 16, 12), gumMaterial);
      cap.position.copy(end);
      jaws[jaw].add(cap);
    }
    jaws[jaw].add(gum);
  }

  let open = 0.6;
  let openTarget = 0.6;
  const applyOpen = (): void => {
    pivots.upper.rotation.x = -0.32 * open;
    pivots.lower.rotation.x = 0.1 * open;
  };
  applyOpen();

  const find = (jaw: Jaw, side: Side, index: number): Tooth => {
    const t = teeth.find((x) => x.jaw === jaw && x.side === side && x.index === index);
    if (!t) throw new Error(`no tooth ${jaw} ${side} ${index}`);
    return t;
  };

  return {
    root,
    teeth,
    jaw: (j) => jaws[j],
    tooth: find,
    frame(jaw, side, index, surface, along = 0.4) {
      const t = find(jaw, side, index);
      const [, h, th] = t.size;
      const local =
        surface === 'top'
          ? new Vector3(0, h + 0.6, 0)
          : new Vector3(0, h * along, (surface === 'outer' ? 1 : -1) * (th / 2) * 0.92);
      const normal =
        surface === 'top' ? new Vector3(0, 1, 0) : new Vector3(0, 0, surface === 'outer' ? 1 : -1);
      const q = t.mesh.quaternion;
      const position = local.applyQuaternion(q).add(t.mesh.position);
      // Along the arch, towards the midline (the front of the mouth).
      const forward = new Vector3(1, 0, 0).applyQuaternion(q);
      forward.y = 0;
      if (forward.x * position.x > 0) forward.negate();
      return {
        position,
        normal: normal.applyQuaternion(q).normalize(),
        up: new Vector3(0, jaw === 'upper' ? -1 : 1, 0),
        forward: forward.normalize(),
      };
    },
    setOpen(k) {
      openTarget = Math.min(1, Math.max(0, k));
    },
    update(dtS) {
      if (Math.abs(open - openTarget) < 1e-3) return;
      open += (openTarget - open) * Math.min(1, dtS * 5);
      applyOpen();
    },
  };
}
