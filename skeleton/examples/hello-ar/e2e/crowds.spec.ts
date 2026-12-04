/**
 * Crowds (T11, ADR-027, CR-01 to CR-03), in the 3D view:
 * - draw calls do not grow with the number of members (one per mesh of the model);
 * - the quality tier sets how many members show, and hiding members says so;
 * - members move (vertex animation texture, shader sway), and stand on the floor;
 * - Settings › Crowd turns them on and off.
 */
import { expect, test, type Page } from '@playwright/test';

interface CrowdTelemetry {
  crowds: number;
  members: number;
  requested: number;
  drawCalls: number;
  triangles: number;
}
type Hk = {
  __hk: {
    state(): { placed: boolean };
    telemetry(): { floorY: number | null };
    events(): { type: string; data: Record<string, unknown> }[];
    module(id: string):
      | {
          telemetry(): CrowdTelemetry;
          list(): { crowd: { object: { getWorldPosition(v: unknown): { y: number } } } }[];
        }
      | undefined;
    simulate: { tier(t: 'low' | 'medium' | 'high'): void };
    ctx: {
      renderer: { info: { render: { calls: number } } };
      camera: { position: { constructor: new () => unknown } };
    };
  };
};

const crowd = (page: Page) =>
  page.evaluate(() => (window as unknown as Hk).__hk.module('crowds')?.telemetry());
const calls = (page: Page) =>
  page.evaluate(() => (window as unknown as Hk).__hk.ctx.renderer.info.render.calls);

async function start(page: Page, query: string): Promise<void> {
  await page.goto(`/?preview&lang=en&model=ghost${query}`);
  await page.locator('.hk-button--primary').click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as Hk).__hk.state().placed))
    .toBe(true);
  // Every level of the ghost in: on a slow runner (CI) a level arriving between two
  // screenshots would change the picture of a still scene.
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          (window as unknown as Hk).__hk.events().some((e) => e.type === 'asset-ready'),
        ),
      { timeout: 30_000 },
    )
    .toBe(true);
}

test('one draw call per mesh, whatever the number of members (CR-01)', async ({ page }) => {
  await start(page, '');
  await page.evaluate(() => (window as unknown as Hk).__hk.simulate.tier('high'));
  await page.waitForTimeout(300);
  const without = await calls(page);

  await start(page, '&crowd=ring');
  await page.evaluate(() => (window as unknown as Hk).__hk.simulate.tier('high'));
  await expect.poll(async () => (await crowd(page))?.members).toBe(16);
  await page.waitForTimeout(300);
  const ring = await calls(page);

  await start(page, '&crowd=cluster');
  await page.evaluate(() => (window as unknown as Hk).__hk.simulate.tier('high'));
  await expect.poll(async () => (await crowd(page))?.members).toBe(120);
  await page.waitForTimeout(300);
  const cluster = await calls(page);
  const t = await crowd(page);

  // The ghost has two meshes (body and eyes): 16 or 120 members, two more draw calls.
  expect(t?.drawCalls).toBe(2);
  expect(ring - without).toBe(2);
  expect(cluster).toBe(ring);
  expect(t?.triangles).toBe(120 * 1654);
});

test('the tier sets how many show, and hiding members says so (CR-02)', async ({ page }) => {
  await start(page, '&crowd=cluster');
  const tier = (t: 'low' | 'medium' | 'high') =>
    page.evaluate((x) => (window as unknown as Hk).__hk.simulate.tier(x), t);
  await tier('high');
  await expect.poll(async () => (await crowd(page))?.members).toBe(120);
  await tier('medium');
  await expect.poll(async () => (await crowd(page))?.members).toBe(60);
  await expect(page.locator('.hk-line')).toHaveText('Fewer figures now, to keep the view smooth');
  await tier('low');
  await expect.poll(async () => (await crowd(page))?.members).toBe(24);
  // Back up: members come back, and nothing is announced.
  await tier('high');
  await expect.poll(async () => (await crowd(page))?.members).toBe(120);
  const sizes = await page.evaluate(() =>
    (window as unknown as Hk).__hk
      .events()
      .filter((e) => e.type === 'crowd-size')
      .map((e) => e.data.shown),
  );
  // In this order, though the viewer's own quality steps (slow CI frames) may add others.
  const order = [120, 60, 24, 120];
  let k = 0;
  for (const s of sizes) if (k < order.length && s === order[k]) k += 1;
  expect(k, `crowd sizes ${JSON.stringify(sizes)}`).toBe(order.length);
});

test('members move, and stand on the floor under the model on its table (CR-03)', async ({
  page,
}) => {
  const scene = { x: 0, y: 0, width: 393, height: 600 };
  for (const kind of ['ring', 'cluster', 'none'] as const) {
    await start(page, `&crowd=${kind}`);
    if (kind !== 'none')
      await expect.poll(async () => (await crowd(page))?.members).toBeGreaterThan(0);
    await page.waitForTimeout(800);
    // On a slow runner (CI) the viewer may change its quality tier, and with it the 3D
    // view's pixel ratio, between two screenshots: such a pair is taken again.
    const qualitySteps = () =>
      page.evaluate(
        () => (window as unknown as Hk).__hk.events().filter((e) => e.type === 'quality').length,
      );
    let a: Buffer = Buffer.alloc(0);
    let b: Buffer = Buffer.alloc(0);
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const before = await qualitySteps();
      a = await page.screenshot({ clip: scene });
      await page.waitForTimeout(600);
      b = await page.screenshot({ clip: scene });
      if ((await qualitySteps()) === before) break;
    }
    // Without a crowd nothing in the scene moves: the difference comes from the members.
    if (kind === 'none') expect(a.equals(b), 'a still scene').toBe(true);
    else expect(a.equals(b), `${kind}: members move`).toBe(false);
    if (kind === 'none') continue;
    const heights = await page.evaluate(() => {
      const hk = (window as unknown as Hk).__hk;
      const object = hk.module('crowds')?.list()[0]?.crowd.object;
      const Vector = hk.ctx.camera.position.constructor;
      return { crowdY: object?.getWorldPosition(new Vector()).y, floorY: hk.telemetry().floorY };
    });
    expect(heights.floorY).not.toBeNull();
    expect(Math.abs((heights.crowdY ?? NaN) - (heights.floorY ?? NaN))).toBeLessThan(0.001);
  }
});

test('Settings › Crowd turns the ghosts on and off', async ({ page }) => {
  await start(page, '');
  expect((await crowd(page))?.crowds).toBe(0);
  await page.locator('[data-hk-button="hk-settings"]').click();
  await page.locator('[data-hk-button="hello-crowd"]').click();
  await expect(page.locator('.hk-level__path')).toHaveText('Crowd');
  await page.locator('.hk-level .hk-button--choice', { hasText: 'Swaying group' }).click();
  await expect.poll(async () => (await crowd(page))?.members).toBeGreaterThan(0);
  await page.locator('.hk-level .hk-button--choice', { hasText: 'None' }).click();
  await expect.poll(async () => (await crowd(page))?.crowds).toBe(0);
  const removed = await page.evaluate(
    () => (window as unknown as Hk).__hk.events().filter((e) => e.type === 'crowd-removed').length,
  );
  expect(removed).toBe(1);
});
