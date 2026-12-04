/**
 * @hauntkit/assets: the `asset.json` contract and the browser loader (Task 10, ADR-024).
 * Node tools import `@hauntkit/assets/contract`, which has no three.js loaders.
 */
export * from './contract.ts';
export { AssetLoadError, loadAsset } from './loader.ts';
export type { AssetReady, LoadAssetOptions, LoadedAsset } from './loader.ts';
export { loadVat } from './vat-loader.ts';
export type { VatClip } from './vat-loader.ts';
