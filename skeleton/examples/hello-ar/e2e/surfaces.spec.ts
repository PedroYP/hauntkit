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
  // CI (software WebGL) took 27 to 42 s for this test (2026-12-04), near the 60 s default.
  test.setTimeout(150_000);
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
  // Choices fit the orientation, with "Evaluate again" to give the surface back (FN-022, FN-032).
  await expect(page.locator('.hk-level .hk-button--choice')).toHaveText([
    /Floor/,
    /Table/,
    /Not a surface/,
    /Evaluate again/,
  ]);
  await page.locator('.hk-level .hk-button--choice', { hasText: 'Floor' }).click();
  await expect(page.locator('.hk-line')).toHaveText('Floor set: heights from it');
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

type Plane = { key: string; correction: string | null; stable: boolean };
const planes = (page: Page): Promise<Plane[]> =>
  page.evaluate(
    () =>
      (window as unknown as { __hk: { surfaces(): { planes: Plane[] } } }).__hk.surfaces().planes,
  );
const lookDown = (page: Page, deg: number): Promise<void> =>
  page.evaluate((d) => {
    const dev = (
      window as unknown as {
        __hkDevice: {
          device: { quaternion: { set(x: number, y: number, z: number, w: number): void } };
        };
      }
    ).__hkDevice.device;
    const pitch = (d * Math.PI) / 180;
    dev.quaternion.set(-Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2));
  }, deg);

test('Relocate keeps surfaces and corrections; the Surfaces section reviews them with the content placed (FN-022)', async ({
  page,
}) => {
  // CI (software WebGL) took 1.2 to 1.9 min for this test (2026-12-04): 300 s.
  test.setTimeout(300_000);
  await page.goto('/?emulate&lang=en');
  await page.getByRole('button', { name: 'Start AR' }).click();
  await expect.poll(async () => (await state(page)).stage, { timeout: 20_000 }).toBe('scanning');
  await expect
    .poll(async () => (await surfaces(page)).list.some((s) => s.kind === 'floor'), {
      timeout: 20_000,
    })
    .toBe(true);

  // Mark the floor under the reticle, then place the cube.
  await lookDown(page, 80);
  const surfaceButton = page.locator('[data-hk-button="hk-surface"]');
  await expect(surfaceButton).toBeVisible({ timeout: 10_000 });
  await surfaceButton.click();
  await page.locator('.hk-level .hk-button--choice', { hasText: 'Floor' }).click();
  await expect.poll(async () => (await surfaces(page)).floor.source).toBe('user');
  const marked = (await planes(page)).find((p) => p.correction === 'floor');
  expect(marked).toBeDefined();
  const keysBefore = (await planes(page)).filter((p) => p.stable).map((p) => p.key);
  await page.waitForTimeout(900);
  await page.mouse.click(196, 300);
  await expect.poll(async () => (await state(page)).placed, { timeout: 10_000 }).toBe(true);

  // Anchors are never deleted during the session: deleting one raced with Chrome's frame
  // update and crashed Chrome on the phone (FN-023). Count calls from here on.
  await page.evaluate(() => {
    const w = window as unknown as {
      XRAnchor: { prototype: { delete(): void } };
      __hkAnchorDeletes: number;
    };
    const original = w.XRAnchor.prototype.delete;
    w.__hkAnchorDeletes = 0;
    w.XRAnchor.prototype.delete = function (this: unknown) {
      w.__hkAnchorDeletes += 1;
      original.call(this);
    };
  });

  // Place again ("Reubicar"): back to scanning with every surface and the correction still there.
  await page.locator('[data-hk-button="hk-reset"]').click();
  await page.locator('.hk-level .hk-button--danger', { hasText: 'Place again' }).click();
  await expect.poll(async () => (await state(page)).stage).toBe('scanning');
  await page.waitForTimeout(2500); // longer than the 2 s after which an unseen surface goes
  const after = await planes(page);
  for (const key of keysBefore) expect(after.map((p) => p.key)).toContain(key);
  expect(after.find((p) => p.key === marked?.key)?.correction).toBe('floor');
  expect((await surfaces(page)).floor.source).toBe('user');
  await expect(page.locator('.hk-chip:not([hidden])').first()).toBeVisible();

  // Place again, then open Settings › Surfaces: the surfaces show over the placed cube.
  await page.waitForTimeout(900);
  await page.mouse.click(196, 300);
  await expect.poll(async () => (await state(page)).placed, { timeout: 10_000 }).toBe(true);
  await expect(page.locator('.hk-chip:not([hidden])')).toHaveCount(0);
  // Placed twice with one reset in between, and no anchor deleted (FN-023).
  expect(
    await page.evaluate(
      () => (window as unknown as { __hkAnchorDeletes: number }).__hkAnchorDeletes,
    ),
  ).toBe(0);
  await page.locator('[data-hk-button="hk-settings"]').click();
  await page.locator('[data-hk-button="hk-surfaces"]').click();
  await expect(page.locator('.hk-level__path')).toHaveText('Surfaces');
  await expect(page.locator('.hk-chip:not([hidden])').first()).toBeVisible();
  expect((await state(page)).placed).toBe(true);

  // The surface under the reticle can be given back to detection.
  const fix = page.locator('.hk-level .hk-button').filter({ hasText: /^◇\s*Floor$/ });
  await expect(fix).toBeVisible({ timeout: 10_000 });
  await fix.click();
  await page.locator('.hk-level .hk-button--choice', { hasText: 'Evaluate again' }).click();
  // Detection takes over at once: it finds the floor again and says so. With the cube on
  // the floor, depth may then confirm that floor (TR-19): either source is detection's.
  await expect(page.locator('.hk-line')).toHaveText(
    /Evaluating it again|Floor found: heights from it/,
  );
  await expect.poll(async () => (await surfaces(page)).floor.source).toMatch(/^(detected|depth)$/);
  await expect(page.locator('.hk-level__path')).toHaveText('Surfaces');

  // Find the floor again: the floor is chosen again from what the camera sees.
  const floorEventsBefore = await page.evaluate(
    () =>
      (
        window as unknown as { __hk: { events(): { type: string; data: { fromY?: unknown } }[] } }
      ).__hk
        .events()
        .filter((e) => e.type === 'floor' && e.data.fromY === null).length,
  );
  await page.locator('.hk-level .hk-button', { hasText: 'Find the floor again' }).click();
  await expect
    .poll(async () =>
      page.evaluate(
        () =>
          (
            window as unknown as {
              __hk: { events(): { type: string; data: { fromY?: unknown } }[] };
            }
          ).__hk
            .events()
            .filter((e) => e.type === 'floor' && e.data.fromY === null).length,
      ),
    )
    .toBeGreaterThan(floorEventsBefore);
  await expect.poll(async () => (await surfaces(page)).floor.source).toMatch(/^(detected|depth)$/);

  // Forget all, after a confirmation: the surfaces come back with new keys.
  const maxKey = Math.max(...(await planes(page)).map((p) => Number(p.key.slice(1))));
  await page.locator('.hk-level .hk-button--danger', { hasText: 'Forget all' }).click();
  await expect(page.locator('.hk-level__path')).toContainText('Forget them all?');
  await page.locator('.hk-level .hk-button--danger', { hasText: 'Forget all' }).click();
  await expect(page.locator('.hk-line')).toHaveText('Forgotten: they return as I see them');
  await expect
    .poll(async () => (await planes(page)).filter((p) => p.stable).length, { timeout: 10_000 })
    .toBeGreaterThan(0);
  for (const p of await planes(page)) expect(Number(p.key.slice(1))).toBeGreaterThan(maxKey);
  expect((await state(page)).placed).toBe(true);

  // Leaving the section (one level, opened from the gear) ends the review: no chips.
  await page.locator('.hk-level__back').click();
  await expect(page.locator('.hk-level')).toBeHidden();
  await expect(page.locator('.hk-chip:not([hidden])')).toHaveCount(0);
  const reviewEvents = await page.evaluate(() =>
    (window as unknown as Hk).__hk.events().filter((e) => e.type === 'surfaces-review'),
  );
  expect(reviewEvents.length).toBeGreaterThanOrEqual(1);
});

test('"Not a surface" can be taken back: the area stays outlined and "Evaluate again" comes first (FN-032)', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.goto('/?emulate&lang=en');
  await page.getByRole('button', { name: 'Start AR' }).click();
  await expect.poll(async () => (await state(page)).stage, { timeout: 20_000 }).toBe('scanning');
  await expect
    .poll(async () => (await surfaces(page)).list.some((s) => s.kind === 'floor'), {
      timeout: 20_000,
    })
    .toBe(true);
  await lookDown(page, 80);
  const surfaceButton = page.locator('[data-hk-button="hk-surface"]');
  await expect(surfaceButton).toBeVisible({ timeout: 10_000 });
  await surfaceButton.click();
  await page.locator('.hk-level .hk-button--choice', { hasText: 'Not a surface' }).click();
  await expect(page.locator('.hk-line')).toContainText('Surface set to: Not a surface');
  const struck = (await planes(page)).find((p) => p.correction === 'ignored');
  expect(struck).toBeDefined();

  // Still under the reticle: the button names it, and the area is outlined, not filled.
  await expect(surfaceButton).toContainText('Not a surface', { timeout: 10_000 });
  // A surface drawn as an outline only: its fill hidden, its line shown.
  const outline = await page.evaluate(() => {
    type Obj = { visible: boolean; children: Obj[] };
    const scene = (
      window as unknown as {
        __hk: { ctx: { scene: { getObjectByName(n: string): Obj | undefined } } };
      }
    ).__hk.ctx.scene;
    const overlay = scene.getObjectByName('hk-surface-overlay');
    return (overlay?.children ?? []).some(
      (g) => g.children[0]?.visible === false && g.children[1]?.visible === true,
    );
  });
  expect(outline).toBe(true);

  // Taking it back: "Evaluate again" is the first choice, and the floor returns.
  await surfaceButton.click();
  await expect(page.locator('.hk-level .hk-button--choice').first()).toHaveText(/Evaluate again/);
  await page.locator('.hk-level .hk-button--choice', { hasText: 'Evaluate again' }).click();
  await expect(page.locator('.hk-line')).toHaveText('Evaluating it again');
  await expect
    .poll(async () => (await planes(page)).find((p) => p.key === struck?.key)?.correction ?? null)
    .toBeNull();
  await expect
    .poll(async () => (await surfaces(page)).list.find((s) => s.key === struck?.key)?.kind)
    .toBe('floor');
});
