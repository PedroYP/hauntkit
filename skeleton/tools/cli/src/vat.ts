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
  parseAsset,
  toHalf,
  vatLayout,
  vatTexel,
  type AssetAnimation,
  type AssetManifest,
} from '@hauntkit/assets/contract';
import { gltfIO } from './inspect.ts';
import { writeJson } from './json.ts';

export const MOTIONS = ['float', 'shamble'] as const;
export type Motion = (typeof MOTIONS)[number];

type V3 = [number, number, number];

/**
 * Where a vertex at rest `p` is at clip position `u` (0 to 1) for a model `h` tall.
 * `float`: bobs and waves its lower half, a ghost. `shamble`: leans side to side from
 * its base and dips, a zombie's lurch. Both loop: u = 0 and u = 1 give the same point.
 */
export function moveVertex(motion: Motion, p: V3, u: number, h: number): V3 {
  const a = 2 * Math.PI * u;
  const y = Math.max(0, Math.min(1, h > 0 ? p[1] / h : 0));
  if (motion === 'float') {
    const tail = (1 - y) ** 2;
    return [
      p[0] + 0.08 * h * tail * Math.sin(a + 3 * y),
      p[1] + 0.05 * h * Math.sin(a),
      p[2] + 0.04 * h * tail * Math.cos(a + 3 * y),
    ];
  }
  // A lean of up to 0.1 rad (about 6°) about the base's z axis, and a dip at each side.
  const lean = 0.1 * Math.sin(a);
  const dip = -0.02 * h * Math.abs(Math.sin(a));
  const c = Math.cos(lean);
  const s = Math.sin(lean);
  return [p[0] * c + p[1] * s, -p[0] * s + p[1] * c + dip, p[2]];
}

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

/** The texture's bytes: little-endian half floats, RGBA per texel, A = 1. */
export function encodeVat(
  rest: readonly V3[],
  frames: number,
  move: (p: V3, u: number) => V3,
): { bytes: Uint8Array; width: number } {
  const layout = vatLayout(rest.length, frames);
  const view = new DataView(new ArrayBuffer(layout.width * layout.height * 8));
  for (let f = 0; f < frames; f += 1) {
    const u = f / frames;
    rest.forEach((p, v) => {
      const q = move(p, u);
      const [x, y] = vatTexel(v, f, layout);
      const at = (y * layout.width + x) * 8;
      view.setUint16(at, toHalf(q[0]), true);
      view.setUint16(at + 2, toHalf(q[1]), true);
      view.setUint16(at + 4, toHalf(q[2]), true);
      view.setUint16(at + 6, toHalf(1), true);
    });
  }
  return { bytes: new Uint8Array(view.buffer), width: layout.width };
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
  const doc = await (await gltfIO()).read(join(dir, file));
  const rest = scenePositions(doc);
  if (rest.length === 0) throw new Error(`${file} has no triangle vertices to move`);
  const height = asset.sizeM.height;
  const { bytes, width } = encodeVat(rest, frames, (p, u) =>
    moveVertex(options.motion, p, u, height),
  );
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
