/**
 * The pure part of `@hauntkit/assets`, for the browser and for Node tools: the
 * `asset.json` contract, the checks, levels of detail by screen share, and credits.
 */
export {
  ASSET_VERSION,
  MAX_LEVELS,
  ORIGINS,
  assetJsonSchema,
  assetSchema,
  levelSchema,
  parseAsset,
  provenanceSchema,
} from './schema.ts';
export type { AssetLevel, AssetManifest } from './schema.ts';
export {
  ASSET_RULES,
  KNOWN_LICENSES,
  SUPPORTED_EXTENSIONS,
  checkAsset,
  checkBudget,
  checkLicense,
  checkPivot,
  checkScale,
  hasErrors,
} from './check.ts';
export type { AssetProblem, GlbSummary, ProblemCode, Severity } from './check.ts';
export { LOD_RULES, fovFromProjection, levelDistances, screenShare } from './lod.ts';
export { VAT_RULES, fromHalf, toHalf, vatBytes, vatFrame, vatLayout, vatTexel } from './vat.ts';
export type { VatLayout } from './vat.ts';
export { MOTIONS, encodeVat, moveVertex } from './vat-bake.ts';
export type { Motion } from './vat-bake.ts';
export { MAX_ANIMATIONS, animationSchema } from './schema.ts';
export type { AssetAnimation } from './schema.ts';
export { checkAnimations } from './check.ts';
export { creditLine, creditOf } from './credits.ts';
export type { AssetCredit } from './credits.ts';
