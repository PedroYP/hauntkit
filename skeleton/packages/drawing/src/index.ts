/**
 * @hauntkit/drawing: a photo of a drawing becomes a rounded 3D model at its real size
 * (T12, ADR-003, ADR-028). Node tools import `@hauntkit/drawing/core` (no three.js).
 */
export * from './core.ts';
export { atlasTexture, drawingMesh, drawingMotion, imageFromBlob } from './three.ts';
