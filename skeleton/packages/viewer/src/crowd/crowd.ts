/**
 * A crowd: many copies of one model drawn with one `InstancedMesh` per mesh of the
 * model, so the number of draw calls does not grow with the number of members (CR-01,
 * ADR-027). Members stand on the crowd's y = 0 plane as the formation says; motion runs
 * in the vertex shader (motion.ts). Showing fewer members draws only the first ones.
 */
import {
  Box3,
  Float32BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import type { Placement } from './formation.ts';
import { crowdMaterial, crowdUniforms, type CrowdMotion, type CrowdUniforms } from './motion.ts';

export interface Crowd {
  /** Add it under the content (or any parent): members stand on its y = 0 plane. */
  readonly object: Group;
  /** Members the formation holds. */
  readonly capacity: number;
  readonly trianglesPerMember: number;
  /** One per mesh of the model, whatever the number of members. */
  readonly drawCalls: number;
  /** The model's height, metres, in its own coordinates. */
  readonly heightM: number;
  /** Draws the first `n` members (0 to capacity). */
  show(n: number): void;
  shown(): number;
  /** Moves the members to time `timeS` (seconds). */
  update(timeS: number): void;
  dispose(): void;
}

export class CrowdError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CrowdError';
  }
}

function triangles(g: BufferGeometry): number {
  const count = g.index ? g.index.count : (g.getAttribute('position')?.count ?? 0);
  return Math.floor(count / 3);
}

export function buildCrowd(
  source: Object3D,
  placements: readonly Placement[],
  options: { motion?: CrowdMotion; name?: string } = {},
): Crowd {
  const motion = options.motion ?? { kind: 'none' };
  const capacity = placements.length;
  source.updateWorldMatrix(true, true);
  const rootInverse = source.matrixWorld.clone().invert();
  const bounds = new Box3().setFromObject(source, true).applyMatrix4(rootInverse);
  const heightM = Math.max(1e-6, bounds.max.y - Math.min(0, bounds.min.y));
  const uniforms: CrowdUniforms = crowdUniforms(motion, heightM);

  const object = new Group();
  object.name = options.name ?? `hk-crowd-${source.name || 'model'}`;
  const meshes: InstancedMesh[] = [];
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  let vertexOffset = 0;
  let perMember = 0;

  // Members' transforms, shared by every mesh: position on y = 0, yaw, size.
  const memberMatrices = placements.map((p) =>
    new Matrix4().compose(
      new Vector3(p.x, 0, p.z),
      new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), p.yawRad),
      new Vector3(p.scale, p.scale, p.scale),
    ),
  );
  const phases = new Float32Array(placements.map((p) => p.phase));
  const maxScale = placements.reduce((m, p) => Math.max(m, p.scale), 1);

  source.traverse((o) => {
    if (!(o instanceof Mesh) || o instanceof InstancedMesh) return;
    // A copy: crowds draw light levels, and a shared buffer could not be released safely
    // (three.js caches vertex array states per geometry).
    const geometry = (o.geometry as BufferGeometry).clone();
    geometry.setAttribute('hkPhase', new InstancedBufferAttribute(phases, 1));
    const vertices = geometry.getAttribute('position')?.count ?? 0;
    if (motion.kind === 'vat') {
      // The texture's vertex order: meshes in traversal order, vertices in buffer order.
      const index = new Float32Array(vertices);
      for (let i = 0; i < vertices; i += 1) index[i] = vertexOffset + i;
      geometry.setAttribute('hkVertex', new Float32BufferAttribute(index, 1));
    }
    vertexOffset += vertices;
    perMember += triangles(geometry);
    const own: Material[] = Array.isArray(o.material) ? o.material : [o.material];
    const patched = own.map((m) => crowdMaterial(m, motion, uniforms));
    materials.push(...patched);
    const mesh = new InstancedMesh(geometry, patched.length === 1 ? patched[0] : patched, capacity);
    mesh.name = `${object.name}-${o.name || meshes.length}`;
    const local = rootInverse.clone().multiply(o.matrixWorld);
    const m = new Matrix4();
    memberMatrices.forEach((member, i) => mesh.setMatrixAt(i, m.multiplyMatrices(member, local)));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    // Motion moves vertices beyond the rest pose: keep members from being culled early.
    if (mesh.boundingSphere) mesh.boundingSphere.radius += 0.5 * heightM * maxScale;
    geometries.push(geometry);
    meshes.push(mesh);
    object.add(mesh);
  });

  if (motion.kind === 'vat' && vertexOffset !== motion.clip.vertices) {
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    throw new CrowdError(
      `The animation moves ${motion.clip.vertices} vertices, the model has ${vertexOffset}: use the level it was baked for.`,
    );
  }

  let count = capacity;
  return {
    object,
    capacity,
    trianglesPerMember: perMember,
    drawCalls: meshes.length,
    heightM,
    show(n) {
      count = Math.max(0, Math.min(capacity, Math.floor(n)));
      for (const mesh of meshes) mesh.count = count;
      object.visible = count > 0;
    },
    shown: () => count,
    update(timeS) {
      uniforms.hkTime.value = timeS;
    },
    dispose() {
      object.removeFromParent();
      for (const mesh of meshes) mesh.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
