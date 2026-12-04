/**
 * The pure part of `@hauntkit/drawing`, for the browser and for Node tools (the Studio,
 * T13): pixels in, a model that follows the asset contract out.
 */
export { createImage, crop, downscale } from './image.ts';
export type { Box, RgbaImage } from './image.ts';
export { largestComponent, otsu, SEGMENT, segmentDrawing } from './segment.ts';
export type { Segmentation } from './segment.ts';
export { INFLATE, inflate } from './inflate.ts';
export { buildMesh, MESH, resampleMask } from './mesh.ts';
export type { Grid, MeshData, MeshOptions } from './mesh.ts';
export { blur, drawingAtlas, TEXTURE } from './texture.ts';
export { DRAWING, drawingManifest, drawingProblems, drawingToModel } from './drawing.ts';
export type { DrawingModel, DrawingOptions, DrawingProblem } from './drawing.ts';
export { hullField, meshVolume, resampleTo, signedDistance, surfaceNets } from './hull.ts';
export type { Field, HullInput, RawMesh } from './hull.ts';
export { drawingFromViews, MULTIVIEW, resize } from './multiview.ts';
export type { MultiviewModel, ViewPhotos } from './multiview.ts';
export {
  addsShape,
  nextView,
  sizesToAsk,
  SUBJECTS,
  VIEW_KINDS,
  VIEW_STANDARD,
  VIEWS_MAX,
} from './views.ts';
export type { Subject, ViewGain, ViewKind, ViewStep } from './views.ts';
export { renderView, silhouette, silhouetteIoU } from './render.ts';
export type { RenderView } from './render.ts';
export {
  findingSchema,
  interpretationJsonSchema,
  interpretationSchema,
  reviewJsonSchema,
  reviewSchema,
  STUDIO,
  studioProblems,
} from './studio.ts';
export type { Interpretation, Review, StudioProblem } from './studio.ts';
export { RIG, rigBones, weldPositions } from './rig.ts';
export type { Bone } from './rig.ts';
