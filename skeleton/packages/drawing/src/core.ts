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
