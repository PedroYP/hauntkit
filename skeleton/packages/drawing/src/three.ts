/**
 * The browser side of `@hauntkit/drawing`: a photo file to pixels (with the camera's own
 * rotation applied), and a drawing's model to three.js objects that follow the asset
 * contract. A crowd of the drawing can move with a baked motion (ADR-027).
 */
import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  HalfFloatType,
  LinearFilter,
  Mesh,
  MeshStandardMaterial,
  NearestFilter,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
} from 'three';
import { encodeVat, moveVertex, vatLayout, type Motion } from '@hauntkit/assets/contract';
import type { DrawingModel } from './drawing.ts';
import type { RgbaImage } from './image.ts';

/**
 * Pixels of a photo or image file, at most `maxSide` across. `createImageBitmap` applies
 * the photo's orientation tag, so a phone photo taken upright stays upright.
 */
export async function imageFromBlob(blob: Blob, maxSide = 1024): Promise<RgbaImage> {
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('no 2D canvas');
  g.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const data = g.getImageData(0, 0, width, height).data;
  return { width, height, data };
}

/** The atlas as a texture; v = 0 is the image's top row (no flip). */
export function atlasTexture(img: RgbaImage): DataTexture {
  const t = new DataTexture(
    new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength),
    img.width,
    img.height,
    RGBAFormat,
    UnsignedByteType,
  );
  t.colorSpace = SRGBColorSpace;
  t.magFilter = LinearFilter;
  t.minFilter = LinearFilter;
  t.generateMipmaps = false;
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}

/** One level as a mesh: its base's centre at the origin, metres, the drawing facing +Z. */
export function drawingMesh(
  model: DrawingModel,
  level = 0,
  texture: DataTexture = atlasTexture(model.texture),
): Mesh {
  const data = model.levels[level];
  if (!data) throw new Error(`the drawing has no level ${level}`);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(data.normals, 3));
  geometry.setAttribute('uv', new BufferAttribute(data.uvs, 2));
  geometry.setIndex(new BufferAttribute(data.indices, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const material = new MeshStandardMaterial({ map: texture, roughness: 0.85, metalness: 0 });
  const mesh = new Mesh(geometry, material);
  mesh.name = `hk-drawing-lod${level}`;
  return mesh;
}

/** A looping motion for one level, ready for a crowd (`{ kind: 'vat', clip }`). */
export function drawingMotion(
  model: DrawingModel,
  level: number,
  motion: Motion,
  options: { frames?: number; fps?: number } = {},
): {
  texture: DataTexture;
  vertices: number;
  frames: number;
  fps: number;
  loop: boolean;
  width: number;
  rowsPerFrame: number;
} {
  const data = model.levels[level];
  if (!data) throw new Error(`the drawing has no level ${level}`);
  const frames = options.frames ?? 24;
  const fps = options.fps ?? 12;
  const rest: [number, number, number][] = [];
  for (let i = 0; i < data.positions.length; i += 3)
    rest.push([data.positions[i] ?? 0, data.positions[i + 1] ?? 0, data.positions[i + 2] ?? 0]);
  const { bytes, width } = encodeVat(rest, frames, (p, u) =>
    moveVertex(motion, p, u, model.sizeM.height),
  );
  const layout = vatLayout(rest.length, frames);
  const texture = new DataTexture(
    new Uint16Array(bytes.buffer),
    layout.width,
    layout.height,
    RGBAFormat,
    HalfFloatType,
  );
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.flipY = false;
  texture.needsUpdate = true;
  return {
    texture,
    vertices: rest.length,
    frames,
    fps,
    loop: true,
    width,
    rowsPerFrame: layout.rowsPerFrame,
  };
}
