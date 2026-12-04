import { describe, expect, it } from 'vitest';
import { drawingToModel } from './drawing.ts';
import { createImage, type RgbaImage } from './image.ts';
import { rigBones, weldPositions } from './rig.ts';

/** A figure on paper: head, body, two arms out to the sides, two legs apart. */
function figure(): RgbaImage {
  const w = 300;
  const h = 400;
  const img = createImage(w, h);
  const inside = (x: number, y: number): boolean =>
    ((x - 150) / 45) ** 2 + ((y - 70) / 45) ** 2 <= 1 ||
    (x >= 110 && x <= 190 && y >= 110 && y <= 250) ||
    (x >= 40 && x <= 260 && y >= 130 && y <= 150) ||
    (x >= 112 && x <= 140 && y >= 250 && y <= 380) ||
    (x >= 160 && x <= 188 && y >= 250 && y <= 380);
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1)
      img.data.set(inside(x, y) ? [80, 150, 70, 255] : [235, 233, 228, 255], (y * w + x) * 4);
  return img;
}

describe('DW-08: a rig for a drawn model', () => {
  const model = drawingToModel(figure(), { heightM: 1.7 });
  const level = model.levels[0];
  if (!level) throw new Error('no model');

  it('finds hips, spine, two legs and two arms where the figure has them', () => {
    const bones = rigBones(level.positions, level.indices);
    const by = new Map(bones.map((b) => [b.name, b]));
    expect([...by.keys()].sort()).toEqual(['arm.L', 'arm.R', 'hips', 'leg.L', 'leg.R', 'spine']);
    // The legs stand apart, below the hips; the model's left (+X) leg is on +X.
    const l = by.get('leg.L');
    const r = by.get('leg.R');
    expect((l?.head[0] ?? 0) > 0).toBe(true);
    expect((r?.head[0] ?? 0) < 0).toBe(true);
    expect(l?.tail[1] ?? 1).toBeLessThan(0.05);
    // The hips are where the legs meet: about 130 / 340 of the height from the base.
    expect((by.get('hips')?.tail[1] ?? 0) / 1.7).toBeCloseTo(130 / 340, 1);
    // The arms are at shoulder height and reach out to the sides.
    expect((by.get('arm.L')?.tail[0] ?? 0) - (by.get('arm.L')?.head[0] ?? 0)).toBeGreaterThan(0.2);
    expect((by.get('arm.R')?.tail[0] ?? 0) - (by.get('arm.R')?.head[0] ?? 0)).toBeLessThan(-0.2);
  });

  it('a blob without legs or arms gets hips and a spine only', () => {
    const blob = createImage(200, 200);
    for (let y = 0; y < 200; y += 1)
      for (let x = 0; x < 200; x += 1)
        if (((x - 100) / 70) ** 2 + ((y - 100) / 80) ** 2 <= 1)
          blob.data.set([200, 60, 50, 255], (y * 200 + x) * 4);
    const m = drawingToModel(blob, { heightM: 0.5 }).levels[0];
    if (!m) throw new Error('no model');
    expect(rigBones(m.positions, m.indices).map((b) => b.name)).toEqual(['hips', 'spine']);
  });

  it('welding keeps every vertex mapped to a position it had, and drops collapsed triangles', () => {
    const w = weldPositions(level.positions, level.indices);
    expect(w.map.length).toBe(level.positions.length / 3);
    expect(w.positions.length / 3).toBeLessThan(level.positions.length / 3);
    for (let v = 0; v < w.map.length; v += 97) {
      const k = w.map[v] ?? 0;
      for (let c = 0; c < 3; c += 1)
        expect(
          Math.abs((w.positions[k * 3 + c] ?? 0) - (level.positions[v * 3 + c] ?? 0)),
        ).toBeLessThan(1e-5);
    }
    for (let t = 0; t < w.triangles.length; t += 3) {
      const [a, b, c] = [w.triangles[t], w.triangles[t + 1], w.triangles[t + 2]];
      expect(a !== b && b !== c && a !== c).toBe(true);
    }
  });
});
