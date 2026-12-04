/**
 * `hk assets vat` (ADR-027, CR-03): bakes a vertex animation texture for one level of an
 * asset. The motions here are written by code, so every model can move for free; models
 * with their own animation get their textures from the Studio's Blender scripts (task 15)
 * in the same format (`@hauntkit/assets/contract`, vat.ts).
 *
 * Positions stay in each mesh's own coordinates, so node transforms still apply. Vertices
 * go in the order a crowd reads them: nodes in scene order, primitives in mesh order,
 * triangle primitives only (the same as `vertices` in the GLB summary).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Primitive, type Document } from '@gltf-transform/core';
import {
  encodeVat,
  moveVertex,
  parseAsset,
  type AssetAnimation,
  type AssetManifest,
  type Motion,
} from '@hauntkit/assets/contract';

import { applyMatrix, invertAffine, levelGeometry } from './animate.ts';

import { writeJson } from './json.ts';

// The motions themselves live in the asset contract (vat-bake.ts), shared with the browser.
export { MOTIONS, moveVertex, type Motion } from '@hauntkit/assets/contract';

type V3 = [number, number, number];

/** Rest positions of every vertex, in crowd order, each in its own mesh's coordinates. */
export function scenePositions(doc: Document): V3[] {
  const root = doc.getRoot();
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  const out: V3[] = [];
  scene?.traverse((node) => {
    for (const p of node.getMesh()?.listPrimitives() ?? []) {
      const mode = p.getMode();
      const triangles =
        mode === Primitive.Mode.TRIANGLES ||
        mode === Primitive.Mode.TRIANGLE_STRIP ||
        mode === Primitive.Mode.TRIANGLE_FAN;
      const position = p.getAttribute('POSITION');
      if (!triangles || !position) continue;
      const v: number[] = [];
      for (let i = 0; i < position.getCount(); i += 1) {
        position.getElement(i, v);
        out.push([v[0] ?? 0, v[1] ?? 0, v[2] ?? 0]);
      }
    }
  });
  return out;
}

export interface BakeOptions {
  motion: Motion;
  /** Default: the least detailed level (crowds draw many copies). */
  level?: number;
  frames?: number;
  fps?: number;
  name?: string;
}

/** Bakes the texture next to the asset and lists it in `asset.json` (replacing a same name). */
export async function bakeVat(path: string, options: BakeOptions): Promise<AssetAnimation> {
  const parsed = parseAsset(JSON.parse(readFileSync(path, 'utf8')));
  if (!parsed.ok) throw new Error(`${path}: ${parsed.issues.join('; ')}`);
  const asset = parsed.asset;
  const level = options.level ?? asset.levels.length - 1;
  const file = asset.levels[level]?.file;
  if (!file) throw new Error(`${path}: there is no level ${level}`);
  const frames = options.frames ?? 24;
  const fps = options.fps ?? 12;
  const name = options.name ?? options.motion;
  const dir = dirname(path);
  // Positions in metres for the motion, then back to each mesh's own frame for the shader:
  // compressed files keep their positions quantised, with the scale on the node (ADR-030).
  const g = await levelGeometry(join(dir, file));
  if (g.positions.length === 0) throw new Error(`${file} has no triangle vertices to move`);
  const inverses = g.matrices.map(invertAffine);
  const rest: V3[] = [];
  for (let v = 0; v < g.positions.length / 3; v += 1)
    rest.push([g.positions[v * 3] ?? 0, g.positions[v * 3 + 1] ?? 0, g.positions[v * 3 + 2] ?? 0]);
  const height = asset.sizeM.height;
  let at = 0;
  const { bytes, width } = encodeVat(rest, frames, (p, u) => {
    // encodeVat walks the vertices in order for each frame.
    const v = at % rest.length;
    at += 1;
    const inv = inverses[g.matrixOf[v] ?? 0];
    const q = moveVertex(options.motion, p, u, height);
    return inv ? applyMatrix(inv, q) : q;
  });
  const vatFile = `${asset.id}-${name}.vat.bin`;
  writeFileSync(join(dir, vatFile), bytes);
  const animation: AssetAnimation = {
    name,
    kind: 'vat',
    level,
    file: vatFile,
    vertices: rest.length,
    frames,
    fps,
    loop: true,
    encoding: 'float16',
    width,
  };
  const next: AssetManifest = {
    ...asset,
    animations: [...(asset.animations ?? []).filter((a) => a.name !== name), animation],
  };
  // The checks run on the result: a size or layout mistake fails here, not in the phone.
  const again = parseAsset(next);
  if (!again.ok) throw new Error(`the baked animation does not fit: ${again.issues.join('; ')}`);
  await writeJson(path, next);
  return animation;
}
