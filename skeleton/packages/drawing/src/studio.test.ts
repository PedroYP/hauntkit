import { describe, expect, it } from 'vitest';
import { drawingToModel } from './drawing.ts';
import { createImage, type RgbaImage } from './image.ts';
import { drawingFromViews } from './multiview.ts';
import { renderView, silhouetteIoU } from './render.ts';
import { interpretationSchema, reviewSchema, studioProblems, STUDIO } from './studio.ts';

function paper(w: number, h: number, inside: (x: number, y: number) => boolean): RgbaImage {
  const img = createImage(w, h);
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1) {
      const p = 236 - (30 * x) / w;
      img.data.set(inside(x, y) ? [80, 160, 70, 255] : [p, p, p, 255], (y * w + x) * 4);
    }
  return img;
}
const ellipse = (cx: number, cy: number, rx: number, ry: number) => (x: number, y: number) =>
  ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;

describe('DW-07: the Studio scores and renders the model against its drawings', () => {
  it(
    'each outline matches its drawing at IoU ≥ 0.9; a wrong drawing scores low',
    { timeout: 30_000 },
    () => {
      const body = (x: number, y: number): boolean =>
        ellipse(128, 70, 30, 30)(x, y) || ellipse(128, 160, 50, 70)(x, y);
      const front = paper(256, 240, body);
      const side = paper(256, 240, ellipse(128, 120, 28, 100));
      const m = drawingFromViews({ front, side }, { heightM: 1.7 });
      const level = m.levels[0];
      if (!level || !m.views.front || !m.views.side) throw new Error('no model');
      expect(silhouetteIoU(level, 'front', m.views.front)).toBeGreaterThan(0.9);
      expect(silhouetteIoU(level, 'side', m.views.side)).toBeGreaterThan(0.9);
      // Scored against another drawing (a wide disc), the front outline does not match.
      const other = drawingToModel(paper(256, 240, ellipse(128, 120, 110, 40)), { heightM: 1 });
      expect(silhouetteIoU(level, 'front', other.segmentation)).toBeLessThan(STUDIO.minIoU);
      // Renders: the model is drawn in its colours over the dark background.
      const img = renderView(level, m.texture, 'three-quarter', 128);
      let green = 0;
      for (let i = 0; i < 128 * 128; i += 1)
        if ((img.data[i * 4 + 1] ?? 0) > (img.data[i * 4] ?? 0) + 30) green += 1;
      expect(green).toBeGreaterThan(128 * 128 * 0.1);
    },
  );

  it('gates: a poor outline is an error, a review cannot approve past an error', () => {
    expect(studioProblems({ iou: { front: 0.95, side: 0.9 } }).map((p) => p.severity)).toEqual([
      'warning',
    ]);
    expect(studioProblems({ iou: { front: 0.7 } })[0]?.severity).toBe('error');
    const review = reviewSchema.parse({
      version: 1,
      iou: { front: 0.7 },
      findings: [],
      verdict: 'looks-right',
      approved: { by: 'Ana', on: '2026-12-04' },
    });
    expect(studioProblems({ iou: { front: 0.7 } }, review).map((p) => p.message)).toContain(
      'Approved while a gate fails: fix the errors first.',
    );
  });

  it("Kiro's interpretation is a checked contract", () => {
    const ok = interpretationSchema.safeParse({
      version: 1,
      subject: 'humanoid',
      title: 'Zombi de Ana',
      views: { front: 'front.jpg', side: 'side.jpg' },
      height: { suggestedM: 1.7, reason: 'A grown-up zombie, as tall as a person.' },
      sideFacesRight: true,
      askNext: { view: 'back', reason: 'Only for its colours: the back of the shirt.' },
    });
    expect(ok.success).toBe(true);
    expect(
      interpretationSchema.safeParse({
        version: 1,
        subject: 'dragon',
        title: 'x',
        views: {},
        height: { suggestedM: 1, reason: 'x' },
      }).success,
    ).toBe(false);
  });
});
