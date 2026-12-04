/**
 * The browser loader (requirements 4.1 to 4.5 and 3.2, 3.3; ADR-024). It fetches and
 * parses `asset.json`, loads the least detailed level first and returns as soon as it
 * shows, then adds the more detailed levels as they arrive. Levels live in a three.js
 * `LOD` whose switching distances come from each level's screen share and the camera's
 * field of view, with hysteresis. Meshopt geometry and WebP textures need no setup.
 *
 *   const ghost = await loadAsset('assets/ghost/asset.json');
 *   ctx.content.add(ghost.object);         // rests on its base, at its real size
 *   onFrame: ghost.fitToCamera(ctx.camera); // the phone's own field of view
 */
import { LOD, Mesh, type Camera, type Material, type Object3D, type Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { creditOf, type AssetCredit } from './credits.ts';
import { fovFromProjection, levelDistances, LOD_RULES } from './lod.ts';
import { parseAsset, type AssetManifest } from './schema.ts';

export class AssetLoadError extends Error {
  readonly url: string;
  readonly reason: string;
  constructor(url: string, reason: string) {
    super(`${url}: ${reason}`);
    this.name = 'AssetLoadError';
    this.url = url;
    this.reason = reason;
  }
}

export type AssetReady = { ok: true } | { ok: false; error: AssetLoadError };

export interface LoadedAsset {
  readonly manifest: AssetManifest;
  /** The `asset.json` URL, absolute. */
  readonly url: string;
  /** The model: its base's centre at the origin, metres, front facing +Z. */
  readonly object: LOD;
  readonly credit: AssetCredit;
  /** Settles when every level is in, or when one failed (it never rejects). */
  readonly ready: Promise<AssetReady>;
  /** The level drawn last (0 is the most detailed), in the manifest's numbering. */
  level(): number;
  /** How many levels are loaded. */
  loaded(): number;
  /**
   * One level's model (manifest numbering), once it is loaded; for crowds, which draw
   * copies of one level (ADR-027). Do not add it to the scene: it lives in the LOD.
   */
  levelObject(i: number): Object3D | undefined;
  /** Switching distances for this camera's field of view; cheap to call every frame. */
  fitToCamera(camera: Camera): void;
  dispose(): void;
}

export interface LoadAssetOptions {
  fetch?: typeof fetch;
  /** A GLTFLoader the app already set up (for its own decoders); Meshopt is added if missing. */
  gltfLoader?: GLTFLoader;
}

const baseHref = (): string => globalThis.location?.href ?? 'http://localhost/';

function reasonOf(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  // GLTFLoader's own words for a texture it cannot decode without a KTX2 loader.
  if (/KTX2|basisu/i.test(text)) return 'needs KTX2 textures, which the kit does not load yet';
  return text;
}

function disposeObject(root: Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    o.geometry.dispose();
    const materials: Material[] = Array.isArray(o.material) ? o.material : [o.material];
    for (const mat of materials) {
      for (const value of Object.values(mat)) {
        if (value && typeof value === 'object' && (value as Texture).isTexture)
          (value as Texture).dispose();
      }
      mat.dispose();
    }
  });
}

export async function loadAsset(url: string, options: LoadAssetOptions = {}): Promise<LoadedAsset> {
  const href = new URL(url, baseHref()).href;
  const doFetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  let json: unknown;
  try {
    const res = await doFetch(href);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    json = await res.json();
  } catch (e) {
    throw new AssetLoadError(href, reasonOf(e));
  }
  const parsed = parseAsset(json);
  if (!parsed.ok) throw new AssetLoadError(href, `asset.json: ${parsed.issues.join('; ')}`);
  const manifest = parsed.asset;

  const loader = options.gltfLoader ?? new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const levelUrl = (file: string): string => new URL(file, href).href;
  const loadLevel = async (i: number): Promise<Object3D> => {
    const level = manifest.levels[i];
    if (!level) throw new AssetLoadError(href, `no level ${i}`);
    try {
      const gltf = await loader.loadAsync(levelUrl(level.file));
      gltf.scene.name = `level-${i}`;
      return gltf.scene;
    } catch (e) {
      throw new AssetLoadError(levelUrl(level.file), reasonOf(e));
    }
  };

  const lod = new LOD();
  lod.name = `hk-asset-${manifest.id}`;
  const screens = manifest.levels.map((l) => l.screen);
  let fovDeg: number = LOD_RULES.defaultFovDeg;
  let distances = levelDistances(manifest.sizeM.height, fovDeg, screens);
  /** Manifest index of each loaded level object. */
  const indexOf = new Map<Object3D, number>();
  let disposed = false;

  const add = (object: Object3D, i: number): void => {
    indexOf.set(object, i);
    lod.addLevel(object, distances[i] ?? 0, LOD_RULES.hysteresis);
  };

  // The least detailed level first: it shows at once, at every distance.
  const last = manifest.levels.length - 1;
  add(await loadLevel(last), last);

  const ready: Promise<AssetReady> = (async () => {
    try {
      for (let i = last - 1; i >= 0; i -= 1) {
        const object = await loadLevel(i);
        if (disposed) {
          disposeObject(object);
          return { ok: true };
        }
        add(object, i);
      }
      return { ok: true };
    } catch (e) {
      return {
        ok: false,
        error: e instanceof AssetLoadError ? e : new AssetLoadError(href, reasonOf(e)),
      };
    }
  })();

  return {
    manifest,
    url: href,
    object: lod,
    credit: creditOf(manifest),
    ready,
    level() {
      const current = lod.levels[lod.getCurrentLevel()];
      return current ? (indexOf.get(current.object) ?? last) : last;
    },
    loaded: () => lod.levels.length,
    levelObject(i) {
      for (const [object, index] of indexOf) if (index === i) return object;
      return undefined;
    },
    fitToCamera(camera) {
      const fov = fovFromProjection(camera.projectionMatrix.elements);
      if (fov === undefined || Math.abs(fov - fovDeg) < LOD_RULES.refitDeg) return;
      fovDeg = fov;
      distances = levelDistances(manifest.sizeM.height, fovDeg, screens);
      // Distances keep the levels' order, so three.js's sorted list stays sorted.
      for (const level of lod.levels) {
        const i = indexOf.get(level.object);
        if (i !== undefined) level.distance = distances[i] ?? 0;
      }
    },
    dispose() {
      disposed = true;
      lod.removeFromParent();
      for (const level of [...lod.levels]) disposeObject(level.object);
    },
  };
}
