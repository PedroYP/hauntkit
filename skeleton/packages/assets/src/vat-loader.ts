/**
 * Loads a vertex animation texture listed in `asset.json` (ADR-027) as a three.js
 * half-float texture, read texel by texel in the vertex shader (no filtering).
 *
 *   const clip = await loadVat(ghost, 'float');
 *   crowds.add({ source: ghost.levelObject(clip.level), motion: { kind: 'vat', clip }, ... });
 */
import { DataTexture, HalfFloatType, NearestFilter, RGBAFormat } from 'three';
import { AssetLoadError, type LoadedAsset } from './loader.ts';
import { vatBytes, vatLayout } from './vat.ts';

export interface VatClip {
  readonly name: string;
  /** The level whose vertices it moves (manifest numbering). */
  readonly level: number;
  readonly texture: DataTexture;
  readonly vertices: number;
  readonly frames: number;
  readonly fps: number;
  readonly loop: boolean;
  readonly width: number;
  readonly rowsPerFrame: number;
}

export async function loadVat(
  asset: Pick<LoadedAsset, 'manifest' | 'url'>,
  name: string,
  options: { fetch?: typeof fetch } = {},
): Promise<VatClip> {
  const anim = asset.manifest.animations?.find((a) => a.name === name);
  if (!anim) throw new AssetLoadError(asset.url, `no animation "${name}"`);
  const href = new URL(anim.file, asset.url).href;
  const doFetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  let buffer: ArrayBuffer;
  try {
    const res = await doFetch(href);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    buffer = await res.arrayBuffer();
  } catch (e) {
    throw new AssetLoadError(href, e instanceof Error ? e.message : String(e));
  }
  const layout = vatLayout(anim.vertices, anim.frames, anim.width);
  if (buffer.byteLength !== vatBytes(layout))
    throw new AssetLoadError(
      href,
      `${buffer.byteLength} bytes, expected ${vatBytes(layout)}: bake the animation again`,
    );
  // The file is little-endian; so is every phone and computer the kit targets.
  const texture = new DataTexture(
    new Uint16Array(buffer),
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
  texture.name = `hk-vat-${asset.manifest.id}-${name}`;
  return {
    name,
    level: anim.level,
    texture,
    vertices: anim.vertices,
    frames: anim.frames,
    fps: anim.fps,
    loop: anim.loop,
    width: layout.width,
    rowsPerFrame: layout.rowsPerFrame,
  };
}
