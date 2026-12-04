/**
 * `hk drawing build` (T13, ADR-029): the Studio's reproducible step from drawings to an asset
 * folder. One to four photos (front, side, top, back) become `asset.json` and one
 * Meshopt-compressed GLB per level, with the texture from the drawings, then the asset is
 * validated like any other (ADR-024). Optionally a crowd motion is baked (ADR-027).
 */
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Document } from '@gltf-transform/core';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import {
  drawingFromViews,
  drawingManifest,
  drawingToModel,
  sizesToAsk,
  type DrawingModel,
  type MeshData,
  type RgbaImage,
  type ViewKind,
} from '@hauntkit/drawing/core';
import { checkLicense, type AssetManifest, type AssetProblem } from '@hauntkit/assets/contract';
import { validateAsset } from './assets.ts';
import { encodePng, readImage } from './image-io.ts';
import { gltfIO, QUIET } from './inspect.ts';
import { writeJson } from './json.ts';
import { bakeVat, type Motion } from './vat.ts';

export interface DrawingBuild {
  /** Photo paths per view; the front is required. */
  views: Partial<Record<ViewKind, string>>;
  heightM: number;
  /** Needed with one view (ADR-004); ignored with a side view. */
  depthM?: number;
  id: string;
  title: string;
  author: string;
  license: string;
  sourceUrl?: string;
  /** The credit text; for a CC BY drawing without a source, "<title>" by <author>. */
  attribution?: string;
  motion?: Motion;
}

export interface DrawingBuildResult {
  asset: AssetManifest;
  problems: AssetProblem[];
  /** What each drawing showed that the person can fix (DW-05). */
  drawingProblems: string[];
  ms: number;
  /** The model in memory, for renders and scores (T14). */
  model: DrawingModel;
}

/** One level as a GLB document: positions, normals, UVs and the drawings as a PNG texture. */
function levelDocument(level: MeshData, png: Uint8Array, name: string): Document {
  const doc = new Document().setLogger(QUIET);
  const buffer = doc.createBuffer();
  const texture = doc.createTexture(`${name}-drawing`).setImage(png).setMimeType('image/png');
  const material = doc
    .createMaterial(`${name}-drawing`)
    .setBaseColorTexture(texture)
    .setRoughnessFactor(0.85)
    .setMetallicFactor(0);
  // Copies with their own ArrayBuffer, as glTF Transform's accessors expect.
  const accessor = (type: 'VEC3' | 'VEC2' | 'SCALAR', array: Float32Array | Uint32Array) =>
    doc
      .createAccessor()
      .setType(type)
      .setArray(array instanceof Float32Array ? new Float32Array(array) : new Uint32Array(array))
      .setBuffer(buffer);
  const primitive = doc
    .createPrimitive()
    .setAttribute('POSITION', accessor('VEC3', level.positions))
    .setAttribute('NORMAL', accessor('VEC3', level.normals))
    .setAttribute('TEXCOORD_0', accessor('VEC2', level.uvs))
    .setIndices(accessor('SCALAR', level.indices))
    .setMaterial(material);
  const mesh = doc.createMesh(name).addPrimitive(primitive);
  const scene = doc.createScene(name).addChild(doc.createNode(name).setMesh(mesh));
  doc.getRoot().setDefaultScene(scene);
  return doc;
}

export async function buildDrawingAsset(dir: string, b: DrawingBuild): Promise<DrawingBuildResult> {
  const started = performance.now();
  const front = b.views.front;
  if (!front) throw new Error('--front is required');
  const photos: Partial<Record<ViewKind, RgbaImage>> = {};
  for (const view of ['front', 'side', 'top', 'back'] as const) {
    const path = b.views[view];
    if (path) photos[view] = readImage(path);
  }
  const have = Object.keys(photos) as ViewKind[];
  if (sizesToAsk(have).includes('depth') && b.depthM === undefined)
    throw new Error(
      'With only a front drawing, give the thickness too (--depth, metres; ADR-004).',
    );
  const model: DrawingModel =
    photos.side && photos.front
      ? drawingFromViews(
          {
            front: photos.front,
            side: photos.side,
            ...(photos.top ? { top: photos.top } : {}),
            ...(photos.back ? { back: photos.back } : {}),
          },
          { heightM: b.heightM },
        )
      : drawingToModel(photos.front ?? readImage(front), {
          heightM: b.heightM,
          ...(b.depthM !== undefined ? { depthM: b.depthM } : {}),
        });
  if (model.levels.length === 0)
    throw new Error(`No model: ${model.problems.join(', ') || 'no drawing found'}.`);

  const out = resolve(dir);
  const base = drawingManifest(model, {
    id: b.id,
    title: b.title,
    author: b.author,
    license: b.license,
  });
  const manifest: AssetManifest = {
    ...base,
    provenance: {
      ...base.provenance,
      ...(b.sourceUrl ? { sourceUrl: b.sourceUrl } : {}),
      // The person's own drawing: credited as its title by its author unless told otherwise.
      ...(b.attribution
        ? { attribution: b.attribution }
        : b.license.startsWith('CC-BY') && !b.sourceUrl
          ? { attribution: `"${b.title}" by ${b.author}` }
          : {}),
      notes: `Built by "hk drawing build" from ${have.join(', ')} (ADR-028, ADR-029).`,
    },
  };
  // The license first: nothing is written for a license the kit cannot accept (ADR-008).
  const licence = checkLicense(manifest).filter((p) => p.severity === 'error');
  if (licence.length > 0) throw new Error(licence.map((p) => p.message).join(' '));
  mkdirSync(out, { recursive: true });
  const png = encodePng(model.texture);
  const io = await gltfIO();
  await MeshoptEncoder.ready;
  for (let i = 0; i < model.levels.length; i += 1) {
    const level = model.levels[i];
    const entry = manifest.levels[i];
    if (!level || !entry) continue;
    const doc = levelDocument(level, png, b.id);
    await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    await io.write(join(out, entry.file), doc);
  }
  const path = join(out, 'asset.json');
  await writeJson(path, manifest);
  if (b.motion) await bakeVat(path, { motion: b.motion });
  const { asset, problems } = await validateAsset(path);
  return {
    asset: asset ?? manifest,
    problems,
    drawingProblems: [...model.problems],
    ms: Math.round(performance.now() - started),
    model,
  };
}
