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
