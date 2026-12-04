/**
 * A photo of a drawing to a model (T12, ADR-028): find the drawing, inflate it, mesh it at
 * one or more levels of detail, and texture it from the photo. Every problem the person
 * can fix is named (DW-05): nothing found, cut off by the photo's edge, too small, too
 * faint. Pure: the browser and Node give it pixels.
 */
import type { AssetManifest } from '@hauntkit/assets/contract';
import { downscale, type RgbaImage } from './image.ts';
import { inflate } from './inflate.ts';
import { buildMesh, resampleMask, type MeshData } from './mesh.ts';
import { SEGMENT, segmentDrawing, type Segmentation } from './segment.ts';
import { drawingAtlas } from './texture.ts';

export const DRAWING = {
  /** Longest side of the image the drawing is looked for in. */
  segmentSide: 256,
  /** Cells across the most detailed level, then lighter levels (for crowds). */
  levelCells: [96, 40],
  /** Less than this share of the image is not a drawing. */
  minAreaShare: 0.005,
  /** A drawing narrower than this many pixels (of segmentSide) is too small to model well. */
  minSidePx: 40,
  /** Heights the person may declare, metres. */
  minHeightM: 0.02,
  maxHeightM: 5,
} as const;

export type DrawingProblem = 'no-drawing' | 'touches-border' | 'small' | 'faint';

export interface DrawingOptions {
  /** The real height, metres (ADR-004: always asked). */
  heightM: number;
  /** Front-to-back thickness of the thickest part (ADR-004: asked with one view); default round. */
  depthM?: number;
  /** Cells across each level, most detailed first (default DRAWING.levelCells). */
  levelCells?: readonly number[];
}

export interface DrawingModel {
  /** Most detailed first; empty when no drawing was found. */
  readonly levels: readonly MeshData[];
  readonly texture: RgbaImage;
  readonly segmentation: Segmentation;
  readonly problems: readonly DrawingProblem[];
  readonly sizeM: { width: number; height: number; depth: number };
}

export function drawingProblems(seg: Segmentation): DrawingProblem[] {
  const out: DrawingProblem[] = [];
  if (seg.area < DRAWING.minAreaShare * seg.width * seg.height) return ['no-drawing'];
  if (seg.touchesBorder) out.push('touches-border');
  if (Math.max(seg.box.x1 - seg.box.x0, seg.box.y1 - seg.box.y0) < DRAWING.minSidePx)
    out.push('small');
  if (seg.source === 'ink' && seg.contrast < SEGMENT.faintContrast) out.push('faint');
  return out;
}

export function drawingToModel(photo: RgbaImage, options: DrawingOptions): DrawingModel {
  const heightM = Math.min(DRAWING.maxHeightM, Math.max(DRAWING.minHeightM, options.heightM));
  const small = downscale(photo, DRAWING.segmentSide);
  const segmentation = segmentDrawing(small);
  const problems = drawingProblems(segmentation);
  if (problems.includes('no-drawing'))
    return {
      levels: [],
      texture: { width: 1, height: 1, data: new Uint8ClampedArray([255, 255, 255, 255]) },
      segmentation,
      problems,
      sizeM: { width: 0, height: 0, depth: 0 },
    };
  // The main level sets the real width and depth; lighter levels take them, so every level
  // has the size `asset.json` declares (AS-01).
  const levels: MeshData[] = [];
  for (const cells of options.levelCells ?? DRAWING.levelCells) {
    const grid = resampleMask(segmentation.mask, segmentation.width, segmentation.box, cells);
    const heights = inflate(grid.mask, grid.width, grid.height);
    const main = levels[0];
    const depthM = options.depthM ?? main?.sizeM.depth;
    levels.push(
      buildMesh(grid, heights, {
        heightM,
        ...(depthM !== undefined ? { depthM } : {}),
        ...(main ? { widthM: main.sizeM.width } : {}),
      }),
    );
  }
  const texture = drawingAtlas(
    photo,
    segmentation.mask,
    segmentation.width,
    segmentation.height,
    segmentation.box,
  );
  const first = levels[0];
  return {
    levels,
    texture,
    segmentation,
    problems,
    sizeM: first?.sizeM ?? { width: 0, height: 0, depth: 0 },
  };
}

/** The `asset.json` of a drawing's model, for saving it as an asset (T13 writes the files). */
export function drawingManifest(
  model: DrawingModel,
  meta: { id: string; title: string; author: string; license: string },
): AssetManifest {
  const round = (x: number): number => Math.round(x * 10_000) / 10_000;
  const screens =
    model.levels.length === 1
      ? [0]
      : model.levels.map((_, i, all) => (i === all.length - 1 ? 0 : 0.25 / (i + 1)));
  return {
    version: 1,
    id: meta.id,
    title: meta.title,
    sizeM: {
      width: round(model.sizeM.width),
      height: round(model.sizeM.height),
      depth: round(model.sizeM.depth),
    },
    axes: { units: 'm', up: '+Y', forward: '+Z', pivot: 'base-centre' },
    levels: model.levels.map((level, i) => ({
      file: `${meta.id}-lod${i}.glb`,
      triangles: level.triangles,
      screen: screens[i] ?? 0,
    })),
    provenance: { origin: 'drawing', license: meta.license, author: meta.author },
  };
}
