/**
 * Plaque blobs for the game: soft purple lumps with eyes, stuck near the gum line where
 * plaque builds up, plus the sparkles when one is brushed away. Millimetres, in a jaw's
 * frame, like the brush.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  IcosahedronGeometry,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Jaw, Mouth, Side, Surface, SurfaceFrame } from './mouth.ts';

export const PLAQUE = '#9b5cff';
const BLOB_MM = 3.4;

export interface Blob {
  group: Group;
  body: Mesh;
  jaw: Jaw;
  side: Side;
  index: number;
  surface: Surface;
  frame: SurfaceFrame;
  /** 1 fresh, 0 brushed away. */
  health: number;
  phase: number;
}

const bodyGeometry = (() => {
  const g = new IcosahedronGeometry(BLOB_MM, 3);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const v = new Vector3(p.getX(i), p.getY(i), p.getZ(i));
    const n = 1 + 0.12 * Math.sin(v.x * 2.1 + v.y * 1.3) + 0.1 * Math.sin(v.z * 2.7 - v.x * 1.1);
    v.multiplyScalar(n);
    v.z *= 0.6;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
})();
const bodyMat = new MeshStandardMaterial({
  color: PLAQUE,
  roughness: 0.85,
  emissive: new Color('#3a1670'),
});
const eyeGeometry = new SphereGeometry(1, 14, 10);
const pupilGeometry = new SphereGeometry(0.5, 10, 8);
const eyeMat = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.3 });
const pupilMat = new MeshStandardMaterial({ color: '#1a1022', roughness: 0.3 });

/** Where plaque goes: outer and inner surfaces near the gum, and molar tops. */
const SPOTS: readonly [Jaw, Side, number, Surface][] = [
  ['lower', 'left', 0, 'outer'],
  ['lower', 'right', 1, 'outer'],
  ['lower', 'left', 2, 'outer'],
  ['lower', 'right', 4, 'outer'],
  ['lower', 'left', 5, 'outer'],
  ['lower', 'right', 6, 'top'],
  ['upper', 'right', 0, 'outer'],
  ['upper', 'left', 1, 'outer'],
  ['upper', 'right', 2, 'outer'],
  ['upper', 'left', 3, 'outer'],
  ['upper', 'right', 5, 'outer'],
  ['lower', 'left', 3, 'inner'],
];

export function createBlobs(mouth: Mouth): Blob[] {
  return SPOTS.map(([jaw, side, index, surface], i) => {
    const frame = mouth.frame(jaw, side, index, surface, 0.2);
    const group = new Group();
    const body = new Mesh(bodyGeometry, bodyMat);
    body.userData = { blob: i };
    group.add(body);
    for (const sx of [-1, 1]) {
      const eye = new Mesh(eyeGeometry, eyeMat);
      eye.position.set(sx * 1.25, 0.9, BLOB_MM * 0.55);
      const pupil = new Mesh(pupilGeometry, pupilMat);
      pupil.position.set(sx * 1.25, 0.8, BLOB_MM * 0.55 + 0.7);
      group.add(eye, pupil);
    }
    // The blob's face (+Z) looks out of the tooth; its top (+Y) towards the biting edge.
    const z = frame.normal.clone();
    const y = frame.up.clone().addScaledVector(z, -frame.up.dot(z));
    if (y.lengthSq() < 1e-6) y.copy(frame.forward);
    y.normalize();
    const x = new Vector3().crossVectors(y, z).normalize();
    group.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
    group.position.copy(frame.position).addScaledVector(frame.normal, BLOB_MM * 0.35);
    mouth.jaw(jaw).add(group);
    return { group, body, jaw, side, index, surface, frame, health: 1, phase: i * 0.7 };
  });
}

/** Bobbing, and shrinking with health; `scrubbing` makes it shake. */
export function animateBlob(b: Blob, timeS: number, scrubbing: boolean): void {
  const s = b.health <= 0 ? 0 : 0.35 + 0.65 * b.health;
  const wobble = scrubbing ? 0.12 * Math.sin(timeS * 40) : 0.05 * Math.sin(timeS * 3 + b.phase);
  b.group.scale.set(s * (1 + wobble), s * (1 - wobble), s);
  b.group.visible = b.health > 0;
}

export interface Sparkles {
  readonly points: Points;
  burst(at: Vector3, colour: string): void;
  update(dtS: number): void;
}

/** A burst of sparks in world space (metres). */
export function createSparkles(capacity = 240): Sparkles {
  const pos = new Float32Array(capacity * 3);
  const col = new Float32Array(capacity * 3);
  const vel = new Float32Array(capacity * 3);
  const life = new Float32Array(capacity);
  const base = new Float32Array(capacity * 3);
  const g = new BufferGeometry();
  const posAttr = new BufferAttribute(pos, 3);
  const colAttr = new BufferAttribute(col, 3);
  g.setAttribute('position', posAttr);
  g.setAttribute('color', colAttr);
  const points = new Points(
    g,
    new PointsMaterial({
      size: 0.018,
      vertexColors: true,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );
  points.frustumCulled = false;
  let next = 0;
  const c = new Color();
  return {
    points,
    burst(at, colour) {
      c.set(colour);
      for (let n = 0; n < 40; n++) {
        const i = next;
        next = (next + 1) % capacity;
        const v = new Vector3(Math.random() - 0.5, Math.random() * 0.9, Math.random() - 0.5)
          .normalize()
          .multiplyScalar(0.25 + Math.random() * 0.45);
        pos.set([at.x, at.y, at.z], i * 3);
        vel.set([v.x, v.y, v.z], i * 3);
        const white = Math.random() < 0.4;
        base.set(white ? [1, 1, 1] : [c.r, c.g, c.b], i * 3);
        life[i] = 0.6 + Math.random() * 0.5;
      }
    },
    update(dtS) {
      for (let i = 0; i < capacity; i++) {
        const l = life[i] ?? 0;
        if (l <= 0) {
          col.set([0, 0, 0], i * 3);
          continue;
        }
        const nl = l - dtS;
        life[i] = nl;
        for (let k = 0; k < 3; k++) {
          const j = i * 3 + k;
          pos[j] = (pos[j] ?? 0) + (vel[j] ?? 0) * dtS;
          if (k === 1) vel[j] = (vel[j] ?? 0) - 0.9 * dtS;
          col[j] = (base[j] ?? 0) * Math.max(0, nl);
        }
      }
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
    },
  };
}
