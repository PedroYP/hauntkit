/**
 * Reading GLB files in Node with glTF Transform (requirements 2.2 to 2.5): the summary
 * the pure checks of `@hauntkit/assets/contract` compare with `asset.json`, and the
 * glTF I/O the level builder uses. Meshopt-compressed files are decoded.
 */
import { statSync } from 'node:fs';
import { basename } from 'node:path';
import { Logger, NodeIO, Primitive, type Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { getBounds } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import type { GlbSummary } from '@hauntkit/assets/contract';

let io: NodeIO | undefined;
/** Warnings and errors only: the transforms' progress lines are noise in a check. */
export const QUIET = new Logger(Logger.Verbosity.WARN);

/** One I/O for the whole run, with every extension and the Meshopt codec. */
export async function gltfIO(): Promise<NodeIO> {
  if (io) return io;
  await MeshoptDecoder.ready;
  await MeshoptEncoder.ready;
  io = new NodeIO().setLogger(QUIET).registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'meshopt.decoder': MeshoptDecoder,
    'meshopt.encoder': MeshoptEncoder,
  });
  return io;
}

/** Triangles of one primitive; points and lines have none. */
function primitiveTriangles(p: Primitive): number {
  const count = p.getIndices()?.getCount() ?? p.getAttribute('POSITION')?.getCount() ?? 0;
  switch (p.getMode()) {
    case Primitive.Mode.TRIANGLES:
      return Math.floor(count / 3);
    case Primitive.Mode.TRIANGLE_STRIP:
    case Primitive.Mode.TRIANGLE_FAN:
      return Math.max(0, count - 2);
    default:
      return 0;
  }
}

/** The summary of a document already read; `file` and `bytes` describe where it came from. */
export function summarize(doc: Document, file: string, bytes: number): GlbSummary {
  const root = doc.getRoot();
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  let triangles = 0;
  let vertices = 0;
  let min: [number, number, number] = [0, 0, 0];
  let max: [number, number, number] = [0, 0, 0];
  if (scene) {
    scene.traverse((node) => {
      const mesh = node.getMesh();
      if (!mesh) return;
      for (const p of mesh.listPrimitives()) {
        const t = primitiveTriangles(p);
        triangles += t;
        // The order a vertex animation texture uses (scenePositions in vat.ts).
        if (t > 0) vertices += p.getAttribute('POSITION')?.getCount() ?? 0;
      }
    });
    const b = getBounds(scene);
    if (b.min.every(Number.isFinite) && b.max.every(Number.isFinite)) {
      min = [b.min[0], b.min[1], b.min[2]];
      max = [b.max[0], b.max[1], b.max[2]];
    }
  }
  let maxTexturePx = 0;
  for (const t of root.listTextures()) {
    const size = t.getSize();
    if (size) maxTexturePx = Math.max(maxTexturePx, size[0], size[1]);
  }
  return {
    file,
    bytes,
    min,
    max,
    triangles,
    vertices,
    materials: root.listMaterials().length,
    maxTexturePx,
    extensions: root.listExtensionsUsed().map((e) => e.extensionName),
  };
}

/** Reads one GLB and summarizes it. */
export async function inspectGlb(path: string): Promise<GlbSummary> {
  const doc = await (await gltfIO()).read(path);
  return summarize(doc, basename(path), statSync(path).size);
}
