/**
 * The drill's zombie: drawn on paper (front, side and back), built with the Studio
 * (`hk drawing studio`, ADR-029) and rigged by Blender with a baked shamble (ADR-030).
 * It ships pre-built in `public/models/zombie/`, so the drill needs no build step.
 */
import { loadAsset, loadVat, type LoadedAsset, type VatClip } from '@hauntkit/assets';
import type { Object3D } from 'three';

export const ZOMBIE_URL = './models/zombie/asset.json';

export interface Zombie {
  asset: LoadedAsset;
  /** The light level, the one the walk was baked for: crowds copy it. */
  source: Object3D;
  clip: VatClip;
}

export async function loadZombie(): Promise<Zombie> {
  const asset = await loadAsset(ZOMBIE_URL);
  const clip = await loadVat(asset, 'zombie');
  const source = asset.levelObject(clip.level);
  if (!source) throw new Error('the zombie level for its walk is missing');
  return { asset, source, clip };
}
