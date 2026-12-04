/**
 * Stage flow on desktop: the 3D preview, and real WebXR code paths against the
 * IWER emulator with a synthetic room (`?emulate`).
 */
import { expect, test, type Page } from '@playwright/test';

interface ViewerState {
  stage: string;
  placed: boolean;
  candidate: boolean;
  anchored: boolean;
  platform: string;
  lastError: unknown;
  capabilities: { hitTest: boolean; anchors: boolean };
}

const state = (page: Page): Promise<ViewerState> =>
  page.evaluate(() => (window as unknown as { __hk: { state(): ViewerState } }).__hk.state());

test('preview: intro, then content placed on the simulated table', async ({ page }) => {
  await page.goto('/?preview&lang=en');
  await expect(page.getByRole('heading', { name: 'Hello AR' })).toBeVisible();
  await expect(page.getByText('3D view requested in the address (?preview).')).toBeVisible();
  await page.getByRole('button', { name: 'Open 3D view' }).click();
  await expect.poll(async () => (await state(page)).placed).toBe(true);
  const s = await state(page);
  expect(s.stage).toBe('experience');
  expect(s.platform).toBe('preview');
  expect(s.lastError).toBeNull();
  expect(await page.evaluate(() => document.body.dataset.stage)).toBe('experience');
});

test('language switch repaints the intro', async ({ page }) => {
  await page.goto('/?preview&lang=en');
  await page.getByRole('button', { name: 'ES' }).click();
  await expect(page.getByRole('heading', { name: 'Hola AR' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Abrir vista 3D' })).toBeVisible();
});

test('emulated AR: scan, see a candidate, tap to place, exit', async ({ page }) => {
  // CI (software WebGL) took 22 to 41 s for this test (2026-12-04), near the 60 s default.
  test.setTimeout(150_000);
  await page.goto('/?emulate&lang=en');
  await expect(page.getByRole('button', { name: 'Start AR' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Start AR' }).click();

  await expect.poll(async () => (await state(page)).stage, { timeout: 20_000 }).toBe('scanning');
  const caps = (await state(page)).capabilities;
  expect(caps.hitTest).toBe(true);

  await expect.poll(async () => (await state(page)).candidate, { timeout: 20_000 }).toBe(true);
  await expect(page.locator('.hk-line')).toHaveText('Tap to place it here');

  await page.mouse.click(196, 300);
  await expect.poll(async () => (await state(page)).placed, { timeout: 10_000 }).toBe(true);
  const placed = await state(page);
  expect(placed.stage).toBe('experience');
  expect(placed.lastError).toBeNull();

  // Content is placed, so Exit asks first (UI-06).
  await page.locator('[data-hk-button="hk-exit"]').click();
  await expect(page.locator('.hk-level__path')).toHaveText('Exit AR?');
  await page.locator('.hk-level .hk-button--danger').click();
  await expect.poll(async () => (await state(page)).stage, { timeout: 10_000 }).toBe('intro');
  await expect(page.getByRole('button', { name: 'Start AR' })).toBeVisible();
});

test('the camera dimmer: in the settings column, three steps, never while scanning (UI-11, UI-12)', async ({
  page,
}) => {
  // Two placements and seven presses: with software WebGL (CI) the page runs at about
  // 10 frames per second. CI took 1.3 to 2.5 min for this test (2026-12-04): 300 s.
  test.setTimeout(300_000);
  type Hk = {
    __hk: {
      telemetry(): { dim: number };
      ctx: { scene: { getObjectByName(n: string): { visible: boolean } | undefined } };
    };
  };
  const dim = (): Promise<number> =>
    page.evaluate(() => (window as unknown as Hk).__hk.telemetry().dim);
  await page.goto('/?emulate&lang=en');
  await page.getByRole('button', { name: 'Start AR' }).click();
  await expect.poll(async () => (await state(page)).candidate, { timeout: 20_000 }).toBe(true);
  const gear = page.locator('[data-hk-button="hk-settings"]');
  const dimmer = page.locator('[data-hk-button="hk-dim"]');
  // Scanning: the gear is there (Surfaces, the hand), the dimmer is not offered.
  await gear.click();
  await expect(page.locator('[data-hk-button="hk-surfaces"]')).toBeVisible();
  await expect(dimmer).toHaveCount(0);
  await gear.click();
  await expect(page.locator('.hk-settings')).toBeHidden();
  await page.waitForTimeout(900);
  await page.mouse.click(196, 300);
  await expect.poll(async () => (await state(page)).placed, { timeout: 10_000 }).toBe(true);
  // Placed: the dimmer sits closest to the gear, 44 px, with its value in its label.
  await gear.click();
  await expect(dimmer).toBeVisible();
  await expect(dimmer).toHaveText('◐Dim: 100 %');
  const box = await dimmer.boundingBox();
  const top = await page.locator('.hk-settings__item').last().boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  // The column grows upwards from the gear: the dimmer is lowest, the last entry highest.
  expect(box?.y ?? 0).toBeGreaterThan(top?.y ?? 0);
  await dimmer.click();
  await expect(dimmer).toHaveText('◐Dim: 65 %');
  await expect.poll(dim).toBe(0.35);
  await dimmer.click();
  await expect(dimmer).toHaveText('◐Dim: 35 %');
  await expect.poll(dim).toBe(0.65);
  // Placing again returns to scanning: the room shows in full, and the choice is kept.
  await page.locator('[data-hk-button="hk-reset"]').click();
  await expect(page.locator('.hk-settings')).toBeHidden();
  await page.locator('.hk-level .hk-button--danger').click();
  await expect.poll(async () => (await state(page)).stage).toBe('scanning');
  await expect.poll(dim).toBe(0);
  await expect.poll(async () => (await state(page)).candidate, { timeout: 20_000 }).toBe(true);
  await page.waitForTimeout(900);
  await page.mouse.click(196, 300);
  await expect.poll(async () => (await state(page)).placed, { timeout: 10_000 }).toBe(true);
  await expect.poll(dim).toBe(0.65);
  await gear.click();
  await dimmer.click();
  await expect(dimmer).toHaveText('◐Dim: 100 %');
  await expect.poll(dim).toBe(0);
  expect(
    await page.evaluate(
      () => (window as unknown as Hk).__hk.ctx.scene.getObjectByName('hk-dimmer')?.visible,
    ),
  ).toBe(false);
});
