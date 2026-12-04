import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { parseAsset } from '@hauntkit/assets/contract';
import { buildLevels, defaultScreens, findAssets, sampleGhost, validateAsset } from './assets.ts';
import { boundsOf, GHOST, ghostBody, ghostEye } from './ghost.ts';
import { gltfIO, inspectGlb } from './inspect.ts';
import { MOTIONS, moveVertex } from './vat.ts';
import { buildDrawingAsset } from './drawing.ts';
import { encodePng, orient } from './image-io.ts';
import { runStudio } from './studio.ts';
import { animateDrawing, findBlender, walkMotion } from './animate.ts';

const ROOT = resolve(import.meta.dirname, '..', '..', '..', '..');
const tmp = mkdtempSync(join(tmpdir(), 'hk-assets-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('the sample ghost geometry', () => {
  it('follows the contract by construction: base at y = 0, centred, 30 cm tall, normals out', () => {
    const body = ghostBody();
    const eyes = [ghostEye(-1), ghostEye(1)];
    const { min, max } = boundsOf([body, ...eyes]);
    expect(min[1]).toBeCloseTo(0, 6);
    expect(max[1]).toBeCloseTo(GHOST.heightM, 6);
    expect(Math.abs(min[0] + max[0])).toBeLessThan(1e-6);
    expect(Math.abs(min[2] + max[2])).toBeLessThan(1e-3);
    // Body normals point away from the axis (or up on the round top).
    let inward = 0;
    for (let i = 0; i < body.positions.length; i += 3) {
      const [x = 0, y = 0, z = 0] = body.positions.subarray(i, i + 3);
      const [nx = 0, ny = 0, nz = 0] = body.normals.subarray(i, i + 3);
      const top = y > GHOST.heightM - GHOST.radiusM;
      const d = top
        ? nx * x + ny * (y - (GHOST.heightM - GHOST.radiusM)) + nz * z
        : nx * x + nz * z;
      if (d < 0) inward += 1;
    }
    expect(inward).toBe(0);
    expect(body.indices.length / 3).toBe(GHOST.segments * (2 * GHOST.rings - 1));
  });
});

describe('hk assets', () => {
  it('writes the ghost with three levels that pass every check (3.1, 2.7)', async () => {
    const dir = join(tmp, 'ghost');
    const asset = await sampleGhost(dir, ROOT);
    expect(asset.levels.map((l) => l.file)).toEqual([
      'ghost-lod0.glb',
      'ghost-lod1.glb',
      'ghost-lod2.glb',
    ]);
    expect(asset.levels.map((l) => l.screen)).toEqual(defaultScreens(3));
    const [l0, l1, l2] = asset.levels.map((l) => l.triangles);
    expect(l1).toBeLessThan((l0 ?? 0) * 0.3);
    expect(l2).toBeLessThan((l1 ?? 0) * 0.5);
    const { problems } = await validateAsset(join(dir, 'asset.json'));
    expect(problems).toEqual([]);
    // Every level is Meshopt-compressed.
    const s = await inspectGlb(join(dir, 'ghost-lod1.glb'));
    expect(s.extensions).toContain('EXT_meshopt_compression');
    expect(findAssets([tmp])).toEqual([join(dir, 'asset.json')]);
    // The float loop (ADR-027): baked on the least detailed level, its size fits the layout.
    const [anim] = asset.animations ?? [];
    expect(anim?.level).toBe(2);
    expect(anim?.vertices).toBe((await inspectGlb(join(dir, 'ghost-lod2.glb'))).vertices);
    if (anim) {
      const file = join(dir, anim.file);
      const bytes = readFileSync(file);
      writeFileSync(file, bytes.subarray(8));
      const cut = await validateAsset(join(dir, 'asset.json'));
      expect(cut.problems.map((p) => p.code)).toEqual(['vat-size']);
      writeFileSync(file, bytes);
    }
  }, 60_000);

  it('builds a validated asset from a front and a side drawing, with a crowd motion (T13)', async () => {
    const dir = join(tmp, 'zombie');
    const paper = (draw: (x: number, y: number) => boolean): string => {
      const w = 300;
      const h = 400;
      const data = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y += 1)
        for (let x = 0; x < w; x += 1) {
          const p = 236 - (30 * x) / w;
          data.set(draw(x, y) ? [90, 170, 80, 255] : [p, p, p, 255], (y * w + x) * 4);
        }
      const file = join(tmp, `${Math.random().toString(36).slice(2)}.png`);
      writeFileSync(file, encodePng({ width: w, height: h, data }));
      return file;
    };
    const front = paper((x, y) => ((x - 150) / 70) ** 2 + ((y - 200) / 170) ** 2 <= 1);
    const side = paper((x, y) => ((x - 150) / 35) ** 2 + ((y - 200) / 170) ** 2 <= 1);
    const r = await buildDrawingAsset(dir, {
      views: { front, side },
      heightM: 1.7,
      id: 'zombie',
      title: 'Zombie',
      author: 'Test',
      license: 'CC0-1.0',
      motion: 'shamble',
    });
    expect(r.problems.filter((p) => p.severity === 'error')).toEqual([]);
    expect(r.drawingProblems).toEqual([]);
    expect(r.asset.levels.map((l) => l.file)).toEqual(['zombie-lod0.glb', 'zombie-lod1.glb']);
    expect(r.asset.sizeM.height).toBeCloseTo(1.7, 3);
    // Width from the front (140 px of 340), depth from the side (70 px of 340).
    expect(r.asset.sizeM.width / 1.7).toBeCloseTo(140 / 340, 1);
    expect(r.asset.sizeM.depth / 1.7).toBeCloseTo(70 / 340, 1);
    expect(r.asset.provenance.origin).toBe('drawing');
    expect(r.asset.animations?.[0]?.name).toBe('shamble');
    const s = await inspectGlb(join(dir, 'zombie-lod0.glb'));
    expect(s.extensions).toContain('EXT_meshopt_compression');
    expect(s.maxTexturePx).toBe(1024);
    // One drawing only: the thickness must be given (ADR-004).
    await expect(
      buildDrawingAsset(join(tmp, 'flat'), {
        views: { front },
        heightM: 1.7,
        id: 'flat',
        title: 'Flat',
        author: 'Test',
        license: 'CC0-1.0',
      }),
    ).rejects.toThrow(/thickness/);
  }, 60_000);

  it('runs a Studio folder: asset, renders, scores, report and review page (T14)', async () => {
    const folder = join(tmp, 'studio-zombie');
    mkdirSync(folder, { recursive: true });
    const draw = (name: string, inside: (x: number, y: number) => boolean): void => {
      const w = 300;
      const h = 400;
      const data = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y += 1)
        for (let x = 0; x < w; x += 1) {
          const p = 236 - (30 * x) / w;
          data.set(inside(x, y) ? [90, 170, 80, 255] : [p, p, p, 255], (y * w + x) * 4);
        }
      writeFileSync(join(folder, name), encodePng({ width: w, height: h, data }));
    };
    draw('front.png', (x, y) => ((x - 150) / 70) ** 2 + ((y - 200) / 170) ** 2 <= 1);
    draw('side.png', (x, y) => ((x - 150) / 35) ** 2 + ((y - 200) / 170) ** 2 <= 1);
    // What the asset-artist agent writes after reading the drawings.
    writeFileSync(
      join(folder, 'interpretation.json'),
      JSON.stringify({
        version: 1,
        subject: 'humanoid',
        title: 'Test zombie',
        views: { front: 'front.png', side: 'side.png' },
        height: { suggestedM: 1.7, reason: 'As tall as an adult.' },
        sideFacesRight: true,
      }),
    );
    const out = join(tmp, 'studio-asset');
    const r = await runStudio(folder, { out, author: 'Test', license: 'CC0-1.0' });
    expect(r.iou.front ?? 0).toBeGreaterThan(0.9);
    expect(r.iou.side ?? 0).toBeGreaterThan(0.9);
    expect(r.problems.filter((p) => p.severity === 'error')).toEqual([]);
    for (const v of ['front', 'side', 'back', 'top', 'three-quarter'])
      expect(existsSync(join(folder, 'renders', `${v}.png`))).toBe(true);
    const report = JSON.parse(readFileSync(join(folder, 'report.json'), 'utf8')) as {
      asset: string;
      iou: unknown;
    };
    expect(report.iou).toEqual(r.iou);
    expect(existsSync(join(folder, report.asset))).toBe(true);
    const page = readFileSync(join(folder, 'review.html'), 'utf8');
    expect(page).toContain('Not approved yet');
    expect(page).toContain('renders/three-quarter.png');
    // A review that approves while a gate fails is refused.
    writeFileSync(
      join(folder, 'review.json'),
      JSON.stringify({
        version: 1,
        iou: { front: 0.5 },
        findings: [{ severity: 'error', text: 'The arms are missing.' }],
        verdict: 'looks-right',
      }),
    );
    const again = await runStudio(folder, { out, author: 'Test', license: 'CC0-1.0' });
    expect(again.problems.map((p) => p.file)).toContain('review.json');
  }, 60_000);

  // Blender is on the team's computer, not on CI: this test runs where Blender is found.
  it.skipIf(findBlender() === undefined)(
    'rigs a drawn figure in Blender and bakes a walk that loops and moves its legs (T15)',
    async () => {
      const folder = join(tmp, 'walker');
      mkdirSync(folder, { recursive: true });
      const w = 300;
      const h = 400;
      const inside = (x: number, y: number): boolean =>
        ((x - 150) / 45) ** 2 + ((y - 70) / 45) ** 2 <= 1 ||
        (x >= 110 && x <= 190 && y >= 110 && y <= 250) ||
        (x >= 112 && x <= 140 && y >= 250 && y <= 380) ||
        (x >= 160 && x <= 188 && y >= 250 && y <= 380);
      const data = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y += 1)
        for (let x = 0; x < w; x += 1)
          data.set(inside(x, y) ? [80, 150, 70, 255] : [235, 233, 228, 255], (y * w + x) * 4);
      writeFileSync(join(folder, 'front.png'), encodePng({ width: w, height: h, data }));
      const out = join(tmp, 'walker-asset');
      await buildDrawingAsset(out, {
        views: { front: join(folder, 'front.png') },
        heightM: 1.7,
        depthM: 0.4,
        id: 'walker',
        title: 'Walker',
        author: 'Test',
        license: 'CC0-1.0',
      });
      const r = await animateDrawing(join(out, 'asset.json'), { clip: 'walk' });
      expect(r.bones).toEqual(expect.arrayContaining(['hips', 'spine', 'leg.L', 'leg.R']));
      const { problems } = await validateAsset(join(out, 'asset.json'));
      expect(problems.filter((p) => p.severity === 'error')).toEqual([]);
      // The feet move forward and back by several centimetres, and the cycle loops.
      const motion = await walkMotion(join(out, 'asset.json'), 'walk');
      expect(motion.feetM).toBeGreaterThan(0.05);
      expect(motion.loopGapM).toBeLessThan(motion.feetM / 2);
      expect(motion.lowestM).toBeGreaterThan(-0.05);
    },
    180_000,
  );

  it('reads the orientation a phone wrote into a photo', () => {
    // 2 × 1 pixels, red then blue; orientation 6 turns them into 1 × 2, red on top.
    const img = {
      width: 2,
      height: 1,
      data: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]),
    };
    const turned = orient(img, 6);
    expect([turned.width, turned.height]).toEqual([1, 2]);
    expect(Array.from(turned.data.subarray(0, 4))).toEqual([255, 0, 0, 255]);
    expect(orient(img, 1)).toBe(img);
  });

  it('bakes motions that loop and leave a zombie standing where it was', () => {
    for (const motion of MOTIONS) {
      for (const p of [
        [0, 0, 0],
        [0.05, 0.1, -0.02],
        [-0.1, 0.3, 0.04],
      ] as [number, number, number][]) {
        const start = moveVertex(motion, p, 0, 0.3);
        const end = moveVertex(motion, p, 1, 0.3);
        start.forEach((c, i) => expect(c).toBeCloseTo(end[i] ?? NaN, 9));
      }
    }
    // The lurch turns about the base: the base's centre does not slide.
    const base = moveVertex('shamble', [0, 0, 0], 0.25, 1.7);
    expect(base[0]).toBeCloseTo(0, 12);
    expect(base[1]).toBeLessThanOrEqual(0);
  });

  it('finds a model turned Z-up and a wrong declared count, with their fixes', async () => {
    const dir = join(tmp, 'ghost');
    const io = await gltfIO();
    // Turn level 2 by +90° about X: the height now lies along z.
    const doc = await io.read(join(dir, 'ghost-lod2.glb'));
    const s = Math.SQRT1_2;
    for (const node of doc.getRoot().listNodes()) node.setRotation([s, 0, 0, s]);
    await io.write(join(dir, 'ghost-lod2.glb'), doc);
    const path = join(dir, 'asset.json');
    const json = JSON.parse(readFileSync(path, 'utf8')) as {
      levels: { triangles: number }[];
    };
    const level1 = json.levels[1];
    if (level1) level1.triangles += 1;
    writeFileSync(path, JSON.stringify(json));
    const { problems } = await validateAsset(path);
    const codes = problems.map((p) => `${p.code}:${p.file}`);
    expect(codes).toContain('z-up:ghost-lod2.glb');
    expect(codes).toContain('triangles-declared:ghost-lod1.glb');
    expect(problems.find((p) => p.code === 'z-up')?.message).toMatch(/−90° about X/);
  }, 60_000);

  it('refuses simplified levels for a no-derivatives license', async () => {
    const dir = join(tmp, 'ghost');
    const path = join(dir, 'asset.json');
    const parsed = parseAsset(JSON.parse(readFileSync(path, 'utf8')));
    if (!parsed.ok) throw new Error(parsed.issues.join('\n'));
    const asset = {
      ...parsed.asset,
      provenance: {
        ...parsed.asset.provenance,
        license: 'CC-BY-ND-4.0',
        sourceUrl: 'https://example.org/m',
      },
    };
    writeFileSync(path, JSON.stringify(asset));
    await expect(buildLevels(path)).rejects.toThrow(/forbids changed versions/);
  });
});
