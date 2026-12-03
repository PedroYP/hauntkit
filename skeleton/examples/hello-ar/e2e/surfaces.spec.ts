/**
 * Surfaces in the emulated room (IWER + synthetic environment): planes become
 * classified surfaces with chips; the surface under the reticle can be
 * corrected from the bar; placement lands on the surface's height (T06).
 */
import { expect, test, type Page } from '@playwright/test';

interface SurfaceInfo {
  key: string;
  kind: string;
  doubt: boolean;
  chip: boolean;
  reason?: string;
  name: string;
  heightM: number;
  orientation: string;
}
interface Surfaces {
  floor: { y?: number; source?: string };
  cameraMaxY: number | null;
  list: SurfaceInfo[];
}
type Hk = {
  __hk: {
    state(): { stage: string; placed: boolean; candidate: boolean };
    surfaces(): Surfaces;
    events(): { type: string; data: Record<string, unknown> }[];
  };
};

const surfaces = (page: Page): Promise<Surfaces> =>
  page.evaluate(() => (window as unknown as Hk).__hk.surfaces());
const state = (page: Page) => page.evaluate(() => (window as unknown as Hk).__hk.state());

test('emulated room: surfaces are classified, shown, corrected and used for placement', async ({
  page,
}) => {
  await page.goto('/?emulate&lang=en');
  await expect(page.getByRole('button', { name: 'Start AR' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Start AR' }).click();
  await expect.poll(async () => (await state(page)).stage, { timeout: 20_000 }).toBe('scanning');

  // A floor is found and every stable surface has exactly one kind.
  await expect
    .poll(async () => (await surfaces(page)).list.some((s) => s.kind === 'floor'), {
      timeout: 20_000,
    })
    .toBe(true);
  const found = await surfaces(page);
  expect(found.floor.source).toBe('detected');
  for (const s of found.list)
    expect(['floor', 'table', 'wall', 'side', 'ignored']).toContain(s.kind);

  // Chips: one line each, never controls; at least the floor is labelled.
  const chips = page.locator('.hk-chip:not([hidden])');
  await expect(chips.first()).toBeVisible();
  expect(await chips.count()).toBeLessThanOrEqual(6);
  expect(
    await page.evaluate(() =>
      [...document.querySelectorAll('.hk-chip')].every(
        (c) => getComputedStyle(c).pointerEvents === 'none' || c.closest('.hk-chips') !== null,
      ),
    ),
  ).toBe(true);

  // The default view hits furniture that is not a plane, so nothing is named there.
  // Look almost straight down, at open floor, like a person aiming at the floor.
  await page.evaluate(() => {
    const dev = (
      window as unknown as {
        __hkDevice: {
          device: { quaternion: { set(x: number, y: number, z: number, w: number): void } };
        };
      }
    ).__hkDevice.device;
    const pitch = (80 * Math.PI) / 180;
    dev.quaternion.set(-Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2));
  });

  // The reticle lies on a surface: the bar names it and lets the person correct it.
  const surfaceButton = page.locator('[data-hk-button="hk-surface"]');
  await expect(surfaceButton).toBeVisible({ timeout: 10_000 });
  await surfaceButton.click();
  await expect(page.locator('.hk-level__path')).toHaveText('This surface');
  await page.locator('.hk-level .hk-button--choice', { hasText: 'Floor' }).click();
  await expect(page.locator('.hk-line')).toHaveText('Surface marked: Floor');
  await expect.poll(async () => (await surfaces(page)).floor.source).toBe('user');
  const corrected = await page.evaluate(() =>
    (window as unknown as Hk).__hk.events().filter((e) => e.type === 'surface-corrected'),
  );
  expect(corrected).toHaveLength(1);

  // Placement on the corrected floor: named from the classifier, snapped to its height.
  // A tap within 700 ms of a bar control is ignored on purpose (UI-10), so wait first.
  await expect.poll(async () => (await state(page)).candidate, { timeout: 10_000 }).toBe(true);
  await page.waitForTimeout(900);
  await page.mouse.click(196, 300);
  await expect.poll(async () => (await state(page)).placed, { timeout: 10_000 }).toBe(true);
  const placed = await page.evaluate(() =>
    (window as unknown as Hk).__hk.events().filter((e) => e.type === 'placed'),
  );
  expect(placed).toHaveLength(1);
  expect(placed[0]?.data.surface).toBe('floor');
  expect(Math.abs(Number(placed[0]?.data.snapM))).toBeLessThanOrEqual(0.05);

  // In the experience stage the surfaces step aside.
  await expect(page.locator('.hk-chip:not([hidden])')).toHaveCount(0);
});
