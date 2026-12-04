/**
 * Assets (T10, ADR-024) in the 3D view: the ghost loads from its asset.json with
 * Meshopt geometry, rests on its base, has three levels whose switching distances
 * follow the camera's field of view, and its credit shows in Settings › Model.
 */
import { expect, test, type Page } from '@playwright/test';

interface Hk {
  __hk: {
    state(): { placed: boolean };
    events(): { type: string; data: Record<string, unknown> }[];
    ctx: {
      camera: { projectionMatrix: { elements: number[] } };
      content: { getObjectByName(n: string): unknown };
    };
  };
}

async function place(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.locator('.hk-button--primary').click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as Hk).__hk.state().placed))
    .toBe(true);
}

const events = (page: Page, type: string) =>
  page.evaluate(
    (t) =>
      (window as unknown as Hk).__hk
        .events()
        .filter((e) => e.type === t)
        .map((e) => e.data),
    type,
  );

test('the ghost loads its levels, rests on its base and switches at the computed distances', async ({
  page,
}) => {
  await place(page, '/?preview&model=ghost&lang=en');
  await expect.poll(async () => (await events(page, 'asset-ready')).length).toBe(1);
  const [ready] = await events(page, 'asset-ready');
  expect(ready).toMatchObject({ id: 'ghost', ok: true, levels: 3 });
  expect((await events(page, 'asset-loaded'))[0]?.firstMs).toBeGreaterThan(0);

  const r = await page.evaluate(() => {
    interface V3 {
      y: number;
      clone(): V3;
      applyMatrix4(m: unknown): V3;
    }
    interface Obj {
      name: string;
      parent: Obj | null;
      matrixWorld: unknown;
      geometry?: { computeBoundingBox(): void; boundingBox: { min: V3 } };
      traverse(f: (o: Obj) => void): void;
      updateWorldMatrix(p: boolean, c: boolean): void;
      getWorldPosition(v: V3): V3;
      position: { constructor: new () => V3 };
    }
    interface Lod extends Obj {
      levels: { distance: number; object: Obj }[];
      getObjectForDistance(d: number): Obj | null;
    }
    const hk = (window as unknown as Hk).__hk;
    const lod = hk.ctx.content.getObjectByName('hk-asset-ghost') as Lod;
    const cube = hk.ctx.content.getObjectByName('hello-cube') as Obj | undefined;
    lod.updateWorldMatrix(true, true);
    // The lowest point of the most detailed level, in the world, against the model's origin.
    let minY = Infinity;
    lod.levels[0]?.object.traverse((o) => {
      if (!o.geometry) return;
      o.geometry.computeBoundingBox();
      minY = Math.min(minY, o.geometry.boundingBox.min.clone().applyMatrix4(o.matrixWorld).y);
    });
    const Vector = lod.position.constructor;
    const baseY = lod.getWorldPosition(new Vector()).y;
    const d = lod.levels.map((l) => l.distance);
    const at = (x: number): string => lod.getObjectForDistance(x)?.name ?? '';
    const m5 = hk.ctx.camera.projectionMatrix.elements[5] ?? 1;
    return {
      parent: lod.parent?.name,
      cubeShown: Boolean(cube?.parent),
      names: lod.levels.map((l) => l.object.name),
      distances: d,
      fovDeg: (2 * Math.atan(1 / m5) * 180) / Math.PI,
      near: at((d[1] ?? 1) * 0.5),
      middle: at(((d[1] ?? 1) + (d[2] ?? 2)) / 2),
      far: at((d[2] ?? 2) * 2),
      baseOffsetM: minY - baseY,
    };
  });
  expect(r.parent).toBe('hello-model');
  expect(r.cubeShown).toBe(false);
  expect(r.names).toEqual(['level-0', 'level-1', 'level-2']);
  // d = h / (2 · tan(fov / 2) · s), with h = 0.3 m and the shares 0.25 and 0.08 of asset.json.
  const k = 2 * Math.tan((r.fovDeg * Math.PI) / 360);
  expect(r.distances[1]).toBeCloseTo(0.3 / (k * 0.25), 3);
  expect(r.distances[2]).toBeCloseTo(0.3 / (k * 0.08), 3);
  expect([r.near, r.middle, r.far]).toEqual(['level-0', 'level-1', 'level-2']);
  // It rests on its base: the lowest point of the hem at the model's origin (within 2 mm).
  expect(Math.abs(r.baseOffsetM)).toBeLessThan(0.002);
});

test('Settings › Model shows the credit, and the cube stays the default', async ({ page }) => {
  await place(page, '/?preview&lang=en');
  const shown = () =>
    page.evaluate(() => {
      const c = (window as unknown as Hk).__hk.ctx.content;
      const parent = (n: string) =>
        (c.getObjectByName(n) as { parent: { name: string } | null } | undefined)?.parent?.name ??
        null;
      return { cube: parent('hello-cube'), ghost: parent('hk-asset-ghost') };
    });
  expect((await shown()).cube).toBe('hello-model');
  await expect.poll(async () => (await events(page, 'asset-loaded')).length).toBe(1);

  await page.locator('[data-hk-button="hello-settings"]').click();
  await page.locator('.hk-level .hk-button--submenu', { hasText: 'Model' }).click();
  const line = page.locator('.hk-line');
  await expect(line).toHaveText('The cube is part of hello-ar (MIT)');
  await page.locator('.hk-level .hk-button--choice', { hasText: 'Ghost' }).click();
  await expect(line).toHaveText('Credits: Ghost · HauntKit contributors · CC0-1.0');
  expect(await shown()).toEqual({ cube: null, ghost: 'hello-model' });
  await page.locator('.hk-level .hk-button--choice', { hasText: 'Cube' }).click();
  await expect(line).toHaveText('The cube is part of hello-ar (MIT)');
  expect((await shown()).cube).toBe('hello-model');
});
