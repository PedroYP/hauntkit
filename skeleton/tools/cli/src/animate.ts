/**
 * `hk drawing animate <asset.json> --clip walk|zombie` (T15, ADR-030, DW-08): a rig and a walk
 * cycle for a drawn model, made by Blender headless, baked as a vertex animation texture
 * for crowds (ADR-027). Without Blender the code-written motions remain (`hk assets vat`).
 *
 * The level's vertices are welded by position for Blender (UV seams become one vertex),
 * then each GLB vertex takes its welded vertex's motion, in the crowd's vertex order.
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Primitive } from '@gltf-transform/core';
import {
  fromHalf,
  parseAsset,
  toHalf,
  vatLayout,
  vatTexel,
  type AssetAnimation,
  type AssetManifest,
} from '@hauntkit/assets/contract';
import { rigBones, weldPositions } from '@hauntkit/drawing/core';
import { locate } from '../../doctor/src/locate.ts';
import { realHost } from '../../doctor/src/probe.ts';
import { gltfIO } from './inspect.ts';
import { writeJson } from './json.ts';

export const CLIPS = ['walk', 'zombie'] as const;
export type Clip = (typeof CLIPS)[number];

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'blender', 'rig_walk.py');

/** Blender as the doctor finds it: BLENDER_EXE, PATH, then the usual install folders. */
export function findBlender(): string | undefined {
  return locate(realHost(), 'blender');
}

type Mat4 = readonly number[];

/** A column-major 4 × 4 matrix applied to a point. */
export function applyMatrix(
  m: Mat4,
  p: readonly [number, number, number],
): [number, number, number] {
  return apply(m, p[0], p[1], p[2]);
}

function apply(m: Mat4, x: number, y: number, z: number): [number, number, number] {
  return [
    (m[0] ?? 1) * x + (m[4] ?? 0) * y + (m[8] ?? 0) * z + (m[12] ?? 0),
    (m[1] ?? 0) * x + (m[5] ?? 1) * y + (m[9] ?? 0) * z + (m[13] ?? 0),
    (m[2] ?? 0) * x + (m[6] ?? 0) * y + (m[10] ?? 1) * z + (m[14] ?? 0),
  ];
}

/** The inverse of an affine column-major 4 × 4 matrix. */
export function invertAffine(m: Mat4): number[] {
  const a = m[0] ?? 1;
  const b = m[4] ?? 0;
  const c = m[8] ?? 0;
  const d = m[1] ?? 0;
  const e = m[5] ?? 1;
  const f = m[9] ?? 0;
  const g = m[2] ?? 0;
  const h = m[6] ?? 0;
  const i = m[10] ?? 1;
  const k = 1 / (a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g) || 1e-12);
  // Rows of the inverse of the 3 × 3 part.
  const r0 = [(e * i - f * h) * k, (c * h - b * i) * k, (b * f - c * e) * k] as const;
  const r1 = [(f * g - d * i) * k, (a * i - c * g) * k, (c * d - a * f) * k] as const;
  const r2 = [(d * h - e * g) * k, (b * g - a * h) * k, (a * e - b * d) * k] as const;
  const t = [m[12] ?? 0, m[13] ?? 0, m[14] ?? 0] as const;
  const dot = (r: readonly [number, number, number]): number =>
    r[0] * t[0] + r[1] * t[1] + r[2] * t[2];
  return [
    r0[0],
    r1[0],
    r2[0],
    0,
    r0[1],
    r1[1],
    r2[1],
    0,
    r0[2],
    r1[2],
    r2[2],
    0,
    -dot(r0),
    -dot(r1),
    -dot(r2),
    1,
  ];
}

/**
 * Positions (metres, the scene's frame) and triangles of a GLB's triangle primitives, in
 * crowd order, and each vertex's node matrix. Compressed files store positions quantised
 * in their mesh's own frame, with the scale on the node (ADR-030): the matrix brings them to
 * metres, and its inverse brings a baked motion back to the mesh's frame.
 */
export async function levelGeometry(file: string): Promise<{
  positions: Float32Array;
  indices: Uint32Array;
  matrices: number[][];
  matrixOf: Uint32Array;
}> {
  const doc = await (await gltfIO()).read(file);
  const root = doc.getRoot();
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  const pos: number[] = [];
  const idx: number[] = [];
  const matrices: number[][] = [];
  const matrixOf: number[] = [];
  scene?.traverse((node) => {
    const m = Array.from(node.getWorldMatrix());
    const k = matrices.length;
    let used = false;
    for (const p of node.getMesh()?.listPrimitives() ?? []) {
      const position = p.getAttribute('POSITION');
      if (!position || p.getMode() !== Primitive.Mode.TRIANGLES) continue;
      used = true;
      const base = pos.length / 3;
      const v: number[] = [];
      for (let i = 0; i < position.getCount(); i += 1) {
        position.getElement(i, v);
        pos.push(...apply(m, v[0] ?? 0, v[1] ?? 0, v[2] ?? 0));
        matrixOf.push(k);
      }
      const indices = p.getIndices();
      const count = indices ? indices.getCount() : position.getCount();
      for (let i = 0; i < count; i += 1)
        idx.push(base + (indices ? (indices.getScalar(i) ?? 0) : i));
    }
    if (used) matrices.push(m);
  });
  return {
    positions: Float32Array.from(pos),
    indices: Uint32Array.from(idx),
    matrices,
    matrixOf: Uint32Array.from(matrixOf),
  };
}

/**
 * Per-frame welded positions (metres) back to every GLB vertex, in its mesh's own frame
 * (`inverses[matrixOf[v]]`), as the VAT file's bytes.
 */
export function encodeBaked(
  baked: Float32Array,
  map: Uint32Array,
  welded: number,
  frames: number,
  inverses: readonly (readonly number[])[] = [],
  matrixOf: Uint32Array = new Uint32Array(map.length),
): { bytes: Uint8Array; width: number } {
  const vertices = map.length;
  const layout = vatLayout(vertices, frames);
  const view = new DataView(new ArrayBuffer(layout.width * layout.height * 8));
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (let f = 0; f < frames; f += 1)
    for (let v = 0; v < vertices; v += 1) {
      const w = map[v] ?? 0;
      const at3 = (f * welded + w) * 3;
      const inv = inverses[matrixOf[v] ?? 0] ?? identity;
      const p = apply(inv, baked[at3] ?? 0, baked[at3 + 1] ?? 0, baked[at3 + 2] ?? 0);
      const [x, y] = vatTexel(v, f, layout);
      const at = (y * layout.width + x) * 8;
      view.setUint16(at, toHalf(p[0]), true);
      view.setUint16(at + 2, toHalf(p[1]), true);
      view.setUint16(at + 4, toHalf(p[2]), true);
      view.setUint16(at + 6, toHalf(1), true);
    }
  return { bytes: new Uint8Array(view.buffer), width: layout.width };
}

function run(
  cmd: string,
  args: string[],
  timeoutMs: number,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(
      cmd,
      args,
      { timeout: timeoutMs, maxBuffer: 32 * 1024 * 1024, windowsHide: true },
      (err, stdout, stderr) => {
        if (err)
          reject(
            new Error(
              `Blender failed: ${stderr.trim().split('\n').slice(-3).join(' ') || err.message}`,
            ),
          );
        else resolve({ stdout, stderr });
      },
    );
  });
}

/**
 * How a baked clip moves, in metres: the largest forward-and-back travel of the lowest
 * vertices (the feet), the gap between the last frame and the first (a loop's seam is
 * about one frame's step), and the lowest point reached (the floor is at 0).
 */
export async function walkMotion(
  path: string,
  name: string,
): Promise<{ feetM: number; loopGapM: number; lowestM: number }> {
  const asset = parseAsset(JSON.parse(readFileSync(path, 'utf8')));
  if (!asset.ok) throw new Error(asset.issues.join('; '));
  const anim = asset.asset.animations?.find((a) => a.name === name);
  const file = anim ? asset.asset.levels[anim.level]?.file : undefined;
  if (!anim || !file) throw new Error(`no animation "${name}"`);
  const dir = dirname(path);
  const g = await levelGeometry(join(dir, file));
  const raw = readFileSync(join(dir, anim.file));
  const vat = new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
  const layout = vatLayout(anim.vertices, anim.frames, anim.width);
  const at = (v: number, f: number): [number, number, number] => {
    const [x, y] = vatTexel(v, f, layout);
    const i = (y * layout.width + x) * 4;
    const m = g.matrices[g.matrixOf[v] ?? 0] ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    return applyMatrix(m, [
      fromHalf(vat[i] ?? 0),
      fromHalf(vat[i + 1] ?? 0),
      fromHalf(vat[i + 2] ?? 0),
    ]);
  };
  let feetM = 0;
  let loopGapM = 0;
  let lowestM = Infinity;
  const height = asset.asset.sizeM.height;
  for (let v = 0; v < anim.vertices; v += 1) {
    const low = (g.positions[v * 3 + 1] ?? 1) < 0.08 * height;
    let zMin = Infinity;
    let zMax = -Infinity;
    for (let f = 0; f < anim.frames; f += 1) {
      const p = at(v, f);
      lowestM = Math.min(lowestM, p[1]);
      zMin = Math.min(zMin, p[2]);
      zMax = Math.max(zMax, p[2]);
    }
    if (low) feetM = Math.max(feetM, zMax - zMin);
    const a = at(v, 0);
    const b = at(v, anim.frames - 1);
    loopGapM = Math.max(loopGapM, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
  }
  return { feetM, loopGapM, lowestM };
}

export interface AnimateResult {
  animation: AssetAnimation;
  bones: string[];
  weights: string;
  ms: number;
}

export async function animateDrawing(
  path: string,
  options: { clip: Clip; frames?: number; fps?: number; blender?: string; keepBlend?: boolean },
): Promise<AnimateResult> {
  const started = performance.now();
  const blender = options.blender ?? findBlender();
  if (!blender || !existsSync(blender))
    throw new Error(
      'Blender was not found (set BLENDER_EXE, or install it from blender.org). Without it, "hk assets vat --motion shamble" still gives crowds a motion.',
    );
  const parsed = parseAsset(JSON.parse(readFileSync(path, 'utf8')));
  if (!parsed.ok) throw new Error(`${path}: ${parsed.issues.join('; ')}`);
  const asset = parsed.asset;
  const level = asset.levels.length - 1;
  const file = asset.levels[level]?.file;
  if (!file) throw new Error(`${path}: no level to animate`);
  const dir = dirname(path);
  const geometry = await levelGeometry(join(dir, file));
  const weld = weldPositions(geometry.positions, geometry.indices);
  // Bones from the most detailed level: a light level merges thin legs into one line
  // (ADR-030). Every level has the same size, so the bones fit the light one too.
  const detailed = asset.levels[0]?.file;
  const shape = detailed && detailed !== file ? await levelGeometry(join(dir, detailed)) : geometry;
  const bones = rigBones(shape.positions, shape.indices);
  const frames = options.frames ?? 24;
  const fps = options.fps ?? 12;
  const work = mkdtempSync(join(tmpdir(), 'hk-rig-'));
  try {
    const spec = join(work, 'in.json');
    const out = join(work, 'out.bin');
    writeFileSync(
      spec,
      JSON.stringify({
        positions: Array.from(weld.positions),
        triangles: Array.from(weld.triangles),
        bones,
        clip: options.clip,
        frames,
        heightM: asset.sizeM.height,
      }),
    );
    const blend = options.keepBlend ? join(dir, `${asset.id}-${options.clip}.blend`) : undefined;
    const { stdout } = await run(
      blender,
      [
        '-b',
        '--factory-startup',
        '--python-exit-code',
        '1',
        '-P',
        SCRIPT,
        '--',
        spec,
        out,
        ...(blend ? [blend] : []),
      ],
      180_000,
    );
    const raw = readFileSync(out);
    const welded = weld.positions.length / 3;
    if (raw.byteLength !== frames * welded * 12)
      throw new Error(
        `Blender wrote ${raw.byteLength} bytes, expected ${frames * welded * 12}: the mesh changed in Blender.`,
      );
    const baked = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
    const { bytes, width } = encodeBaked(
      baked,
      weld.map,
      welded,
      frames,
      geometry.matrices.map(invertAffine),
      geometry.matrixOf,
    );
    const name = options.clip;
    const vatFile = `${asset.id}-${name}.vat.bin`;
    writeFileSync(join(dir, vatFile), bytes);
    const animation: AssetAnimation = {
      name,
      kind: 'vat',
      level,
      file: vatFile,
      vertices: weld.map.length,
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
    const again = parseAsset(next);
    if (!again.ok) throw new Error(`the baked animation does not fit: ${again.issues.join('; ')}`);
    await writeJson(path, next);
    const weights = /weights: (\w+)/.exec(stdout)?.[1] ?? 'unknown';
    return {
      animation,
      bones: bones.map((b) => b.name),
      weights,
      ms: Math.round(performance.now() - started),
    };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
