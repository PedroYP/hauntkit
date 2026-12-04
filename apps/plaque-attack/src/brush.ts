/**
 * The toothbrush and the arrows that show each motion, in millimetres in a jaw's frame
 * (they follow the jaw when it opens). The brush's bristle tips sit at its origin and
 * point along -Y; the handle runs along +X.
 *
 * Techniques (as taught in dental school, simplified for the demo):
 * - Modified Bass: bristles at 45° to the gum line, short back-and-forth strokes on two or
 *   three teeth at a time, then a sweep away from the gum towards the biting edge.
 * - Fones (children): teeth closed, big circles over the outer surfaces of both jaws;
 *   small circles inside; back and forth on the chewing surfaces.
 */
import {
  AdditiveBlending,
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  TubeGeometry,
  Vector3,
  type Curve,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Jaw, Mouth, Side, Surface, SurfaceFrame } from './mouth.ts';

export const ACCENT = '#3fd8c2';
const BRISTLE_MM = 9;

export function createBrush(): Group {
  const brush = new Group();
  brush.name = 'pa-brush';
  const handleMat = new MeshStandardMaterial({ color: ACCENT, roughness: 0.35 });
  const gripMat = new MeshStandardMaterial({ color: '#1d6f66', roughness: 0.6 });
  const tuftMat = new MeshStandardMaterial({ color: '#f4fbff', roughness: 0.8 });
  const tuftMat2 = new MeshStandardMaterial({ color: '#8ff0e2', roughness: 0.8 });
  const head = new Mesh(new RoundedBoxGeometry(24, 4, 9, 3, 1.6), handleMat);
  head.position.set(2, BRISTLE_MM + 2, 0);
  brush.add(head);
  const tuft = new CylinderGeometry(0.85, 0.85, BRISTLE_MM, 8).translate(0, BRISTLE_MM / 2, 0);
  for (let i = 0; i < 7; i++)
    for (let j = 0; j < 3; j++) {
      const m = new Mesh(tuft, (i + j) % 2 === 0 ? tuftMat : tuftMat2);
      m.position.set(-8 + i * 3, 0, -2.6 + j * 2.6);
      brush.add(m);
    }
  const neck = new Mesh(new CylinderGeometry(2, 2.6, 26, 16).rotateZ(Math.PI / 2), handleMat);
  neck.position.set(27, BRISTLE_MM + 2.5, 0);
  const handle = new Mesh(new RoundedBoxGeometry(46, 7, 10, 3, 3), handleMat);
  handle.position.set(62, BRISTLE_MM + 4.5, 0);
  handle.rotation.z = 0.08;
  const grip = new Mesh(new RoundedBoxGeometry(26, 7.6, 10.6, 3, 3), gripMat);
  grip.position.set(66, BRISTLE_MM + 4.8, 0);
  grip.rotation.z = 0.08;
  brush.add(neck, handle, grip);
  return brush;
}

/**
 * Puts the brush's bristle tips at `at`, the bristles towards the tooth (against
 * `normal`) and tilted `tiltDeg` towards the gum, the handle along `handle`.
 */
export function poseBrush(
  brush: Group,
  at: Vector3,
  normal: Vector3,
  up: Vector3,
  handle: Vector3,
  tiltDeg: number,
): void {
  const a = (tiltDeg * Math.PI) / 180;
  // Bristles point into the tooth, tilted towards the gum (against `up`).
  const bristles = normal
    .clone()
    .multiplyScalar(-Math.cos(a))
    .addScaledVector(up, -Math.sin(a))
    .normalize();
  const yAxis = bristles.clone().negate();
  const xAxis = handle.clone().addScaledVector(yAxis, -handle.dot(yAxis));
  if (xAxis.lengthSq() < 1e-6) xAxis.set(1, 0, 0);
  xAxis.normalize();
  const zAxis = new Vector3().crossVectors(xAxis, yAxis).normalize();
  brush.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(xAxis, yAxis, zAxis));
  brush.position.copy(at).addScaledVector(normal, 0.4);
}

export type Motion =
  'hold' | 'scrub' | 'sweep' | 'travel' | 'vertical' | 'circle' | 'circlet' | 'chew';

export interface BrushStep {
  /** i18n key of the bar's line for this step. */
  legend: string;
  open: number;
  jaw: Jaw;
  side: Side;
  index: number;
  surface: Surface;
  along: number;
  motion: Motion;
  tiltDeg: number;
}

const step = (
  legend: string,
  open: number,
  where: [Jaw, Side, number, Surface, number],
  motion: Motion,
  tiltDeg: number,
): BrushStep => ({
  legend,
  open,
  jaw: where[0],
  side: where[1],
  index: where[2],
  surface: where[3],
  along: where[4],
  motion,
  tiltDeg,
});

export const TECHNIQUES = {
  bass: [
    step('app.bass.s1.legend', 0.7, ['lower', 'left', 2, 'outer', 0.12], 'hold', 45),
    step('app.bass.s2.legend', 0.7, ['lower', 'left', 2, 'outer', 0.12], 'scrub', 45),
    step('app.bass.s3.legend', 0.7, ['lower', 'left', 2, 'outer', 0.12], 'sweep', 45),
    step('app.bass.s4.legend', 0.7, ['lower', 'left', 0, 'outer', 0.12], 'travel', 45),
    step('app.bass.s5.legend', 1, ['lower', 'left', 4, 'inner', 0.15], 'sweep', 45),
    step('app.bass.s6.legend', 1, ['lower', 'left', 0, 'inner', 0.3], 'vertical', 20),
    step('app.bass.s7.legend', 1, ['lower', 'left', 5, 'top', 0], 'chew', 0),
    step('app.bass.s8.legend', 0.7, ['lower', 'left', 0, 'outer', 0.12], 'travel', 45),
  ],
  fones: [
    step('app.fones.s1.legend', 0, ['lower', 'left', 2, 'outer', 1], 'hold', 0),
    step('app.fones.s2.legend', 0, ['lower', 'left', 2, 'outer', 1], 'circle', 0),
    step('app.fones.s3.legend', 1, ['lower', 'left', 4, 'inner', 0.5], 'circlet', 0),
    step('app.fones.s4.legend', 1, ['lower', 'left', 5, 'top', 0], 'chew', 0),
    step('app.fones.s5.legend', 0, ['lower', 'left', 2, 'outer', 1], 'circle', 0),
  ],
} as const satisfies Record<string, readonly BrushStep[]>;
export type Technique = keyof typeof TECHNIQUES;

const lerpFrames = (a: SurfaceFrame, b: SurfaceFrame, k: number): SurfaceFrame => ({
  position: a.position.clone().lerp(b.position, k),
  normal: a.normal.clone().lerp(b.normal, k).normalize(),
  up: a.up.clone(),
  forward: a.forward.clone().lerp(b.forward, k).normalize(),
});

/** Where the brush is at time `t` (seconds into the step), in the jaw's frame. */
export function brushAt(mouth: Mouth, s: BrushStep, t: number, brush: Group): void {
  let f = mouth.frame(s.jaw, s.side, s.index, s.surface, s.along);
  let tilt = s.tiltDeg;
  const at = f.position.clone();
  const handle = f.forward.clone();
  const cycle = (period: number): number => (t % period) / period;
  switch (s.motion) {
    case 'hold':
      at.addScaledVector(f.normal, 0.6 * (1 - Math.min(1, t)));
      break;
    case 'scrub':
      at.addScaledVector(f.forward, 1.6 * Math.sin(t * Math.PI * 2 * 3.5));
      break;
    case 'sweep': {
      const c = cycle(1.6);
      const k = c < 0.3 ? 0 : Math.min(1, (c - 0.3) / 0.45);
      const e = k * k * (3 - 2 * k);
      if (c < 0.3) at.addScaledVector(f.forward, 1.4 * Math.sin(t * Math.PI * 2 * 4));
      const edge = mouth.frame(s.jaw, s.side, s.index, s.surface, 0.95);
      at.lerp(edge.position, e);
      tilt = s.tiltDeg + (-20 - s.tiltDeg) * e;
      break;
    }
    case 'travel': {
      const pos = cycle(7) * 6;
      const i = Math.floor(pos);
      const a = mouth.frame(s.jaw, s.side, i, s.surface, s.along);
      const b = mouth.frame(s.jaw, s.side, Math.min(6, i + 1), s.surface, s.along);
      f = lerpFrames(a, b, pos - i);
      at.copy(f.position).addScaledVector(f.forward, 1.4 * Math.sin(t * Math.PI * 2 * 3.5));
      handle.copy(f.forward);
      break;
    }
    case 'vertical':
      at.addScaledVector(f.up, 2.2 * Math.sin(t * Math.PI * 2 * 2.5));
      handle.copy(f.up).negate();
      break;
    case 'circle':
    case 'circlet': {
      const r = s.motion === 'circle' ? 7 : 3;
      const w = t * Math.PI * 2 * (s.motion === 'circle' ? 1.1 : 1.8);
      at.addScaledVector(f.forward, r * Math.cos(w)).addScaledVector(f.up, r * Math.sin(w));
      break;
    }
    case 'chew':
      at.addScaledVector(f.forward, 3 * Math.sin(t * Math.PI * 2 * 2.5));
      break;
  }
  poseBrush(brush, at, f.normal, f.up, handle, tilt);
}

// Arrows

const arrowMat = new MeshBasicMaterial({
  color: ACCENT,
  transparent: true,
  opacity: 0.95,
  depthWrite: false,
});
const cometMat = new MeshBasicMaterial({
  color: '#ffffff',
  transparent: true,
  opacity: 0.9,
  blending: AdditiveBlending,
  depthWrite: false,
});
const headGeometry = new ConeGeometry(2, 4.4, 18);
const cometGeometry = new SphereGeometry(1.3, 12, 10);

export interface Arrow {
  readonly group: Group;
  update(timeS: number): void;
}

/** A glowing arrow along `points` with a head at the end (and the start, `both`). */
export function arrowAlong(points: readonly Vector3[], both: boolean, closed = false): Arrow {
  const group = new Group();
  const curve: Curve<Vector3> = new CatmullRomCurve3([...points], closed);
  group.add(new Mesh(new TubeGeometry(curve, 64, 0.9, 10, closed), arrowMat));
  const head = (u: number, flip: boolean): void => {
    const cone = new Mesh(headGeometry, arrowMat);
    const dir = curve.getTangentAt(u).normalize();
    if (flip) dir.negate();
    cone.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir));
    cone.position.copy(curve.getPointAt(u)).addScaledVector(dir, 1.6);
    group.add(cone);
  };
  if (!closed) head(1, false);
  if (both) head(0, true);
  // A bright bead runs along the arrow, in its direction.
  const comet = new Mesh(cometGeometry, cometMat);
  group.add(comet);
  return {
    group,
    update(timeS) {
      const u = both ? 0.5 + 0.5 * Math.sin(timeS * 4) : (timeS * 0.8) % 1;
      comet.position.copy(curve.getPointAt(Math.min(1, Math.max(0, u))));
      arrowMat.opacity = 0.75 + 0.25 * Math.sin(timeS * 5);
    },
  };
}

/** The arrow that shows step `s`'s motion, just outside the tooth surface. */
export function arrowFor(mouth: Mouth, s: BrushStep): Arrow | undefined {
  const f = mouth.frame(s.jaw, s.side, s.index, s.surface, s.along);
  const out = (p: Vector3, d = 9): Vector3 => p.clone().addScaledVector(f.normal, d);
  const line = (c: Vector3, dir: Vector3, half: number): Vector3[] => [
    c.clone().addScaledVector(dir, -half),
    c.clone(),
    c.clone().addScaledVector(dir, half),
  ];
  switch (s.motion) {
    case 'hold': {
      if (s.tiltDeg === 0) return undefined;
      // Towards the gum line at the brush's angle.
      const a = (s.tiltDeg * Math.PI) / 180;
      const dir = f.normal.clone().multiplyScalar(-Math.cos(a)).addScaledVector(f.up, -Math.sin(a));
      const end = f.position.clone().addScaledVector(f.normal, 3);
      return arrowAlong(
        [end.clone().addScaledVector(dir, -16), end.clone().addScaledVector(dir, -8), end],
        false,
      );
    }
    case 'scrub':
    case 'chew': {
      const c = s.motion === 'chew' ? f.position.clone().addScaledVector(f.up, 9) : out(f.position);
      return arrowAlong(line(c, f.forward, 7), true);
    }
    case 'vertical':
      return arrowAlong(line(out(f.position), f.up, 6), true);
    case 'sweep': {
      const a = mouth.frame(s.jaw, s.side, s.index, s.surface, 0.05);
      const b = mouth.frame(s.jaw, s.side, s.index, s.surface, 0.55);
      const c = mouth.frame(s.jaw, s.side, s.index, s.surface, 1.05);
      return arrowAlong(
        [out(a.position, 8), out(b.position, 11), out(c.position.addScaledVector(f.up, 3), 8)],
        false,
      );
    }
    case 'travel': {
      const pts = [0, 2, 4, 6].map((i) => {
        const g = mouth.frame(s.jaw, s.side, i, s.surface, s.along);
        return g.position.clone().addScaledVector(g.normal, 10);
      });
      return arrowAlong(pts, false);
    }
    case 'circle':
    case 'circlet': {
      const r = s.motion === 'circle' ? 9 : 4.5;
      const c = out(f.position, s.motion === 'circle' ? 10 : 7);
      const pts: Vector3[] = [];
      for (let i = 0; i <= 10; i++) {
        const w = (i / 10) * Math.PI * 1.7;
        pts.push(
          c
            .clone()
            .addScaledVector(f.forward, r * Math.cos(w))
            .addScaledVector(f.up, r * Math.sin(w)),
        );
      }
      return arrowAlong(pts, false);
    }
  }
}
