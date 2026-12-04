/**
 * Marks and spaces in the emulated room (T09): marks are added from the bar and
 * undone; a space is saved from two aimed points; after the AR session ends and
 * a new one starts, returning to the space with the same two points puts the
 * mark back where it was, after the page is reloaded.
 */
import { expect, test, type Page } from '@playwright/test';

interface MarkInfo {
  id: string;
  kind: string;
  p: [number, number, number];
}
type Hk = {
  __hk: {
    state(): { stage: string; placed: boolean; candidate: boolean };
    module(id: string): {
      list(): MarkInfo[];
      worldOf(m: MarkInfo): [number, number, number];
      state?(): string;
    };
    events(): { type: string; data: Record<string, unknown> }[];
  };
  __hkDevice: { device: { quaternion: { set(x: number, y: number, z: number, w: number): void } } };
};

/** Turns the emulated phone: yaw about +y, then pitch down (degrees). */
async function aim(page: Page, yawDeg: number, pitchDownDeg: number): Promise<void> {
  await page.evaluate(
    ([yaw, pitch]) => {
      const y = ((yaw ?? 0) * Math.PI) / 360;
      const p = (-(pitch ?? 0) * Math.PI) / 360;
      // q = yaw(y) · pitch(p): (0, sin y, 0, cos y) · (sin p, 0, 0, cos p)
      const [qx, qy, qz, qw] = [
        Math.cos(y) * Math.sin(p),
        Math.sin(y) * Math.cos(p),
        -Math.sin(y) * Math.sin(p),
        Math.cos(y) * Math.cos(p),
      ];
      (window as unknown as Hk).__hkDevice.device.quaternion.set(qx, qy, qz, qw);
    },
    [yawDeg, pitchDownDeg],
  );
  await expect
    .poll(() => page.evaluate(() => (window as unknown as Hk).__hk.state().candidate), {
      timeout: 10_000,
    })
    .toBe(true);
  // Let the reticle settle on the new hit.
  await page.waitForTimeout(700);
}

const marksOf = (page: Page) =>
  page.evaluate(() => {
    const m = (window as unknown as Hk).__hk.module('marks');
    return m.list().map((x) => ({ ...x, world: m.worldOf(x) }));
  });

async function startAr(page: Page): Promise<void> {
  await expect(page.getByRole('button', { name: 'Start AR' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Start AR' }).click();
  await expect
    .poll(async () => (await page.evaluate(() => (window as unknown as Hk).__hk.state())).stage, {
      timeout: 20_000,
    })
    .toBe('scanning');
}

test('marks are added and undone; a saved space brings them back in a new session', async ({
  page,
}) => {
  // Two sessions, nine aims and a refused pair: with software WebGL (CI) the page runs at
  // about 10 frames per second. CI took 2.2 to 3.6 min for this test (2026-12-04): 420 s.
  test.setTimeout(420_000);
  await page.goto('/?emulate&lang=en');
  await page.evaluate(() => window.localStorage.removeItem('hk.space.hello-ar.room'));
  await startAr(page);
  const line = page.locator('.hk-line');

  // Marks from the bar, aimed at open floor.
  await aim(page, 0, 75);
  await page.locator('[data-hk-button="hk-marks"]').click();
  await expect(page.locator('.hk-level__path')).toHaveText('Marks');
  // A tap on the scene does not mark: the line says where the actions are (FN-021).
  await page.waitForTimeout(900); // past the control guard (UI-10)
  await page.mouse.click(196, 300);
  await expect(line).toHaveText('Use the buttons below, not the screen');
  expect(await marksOf(page)).toHaveLength(0);
  await page.locator('.hk-level .hk-button', { hasText: 'Hazard' }).click();
  await expect(line).toHaveText('Marked: ⚠ Hazard');
  await aim(page, 20, 70);
  await page.locator('.hk-level .hk-button', { hasText: 'Exit' }).click();
  expect(await marksOf(page)).toHaveLength(2);
  await page.locator('.hk-level .hk-button', { hasText: 'Undo' }).click();
  await expect(line).toHaveText('Removed: 🚪 Exit');
  const before = await marksOf(page);
  expect(before).toHaveLength(1);
  expect(before[0]?.kind).toBe('hazard');
  await page.locator('.hk-level__back').click();

  // Save the place from two aimed points about a metre apart.
  await page.locator('[data-hk-button="hk-space"]').click();
  await page.locator('.hk-level .hk-button', { hasText: 'Save place' }).click();
  // What makes a good point first, then which point, on what, and what to pick (FN-022).
  await expect(line).toHaveText('2 fixed corners: table, tile or door');
  await aim(page, -30, 55);
  await expect(line).toHaveText('Point 1 · Floor: a fixed corner', {
    timeout: 10_000,
  });
  await page.locator('.hk-level .hk-button', { hasText: 'Here' }).click();
  await expect(line).toHaveText('Point 2 · Floor: another, 50 cm+ away');
  await aim(page, 30, 55);
  await page.locator('.hk-level .hk-button', { hasText: 'Here' }).click();
  await expect(line).toHaveText('Place saved with 1 marks');
  const stored = await page.evaluate(() =>
    JSON.parse(window.localStorage.getItem('hk.space.hello-ar.room') ?? 'null'),
  );
  expect(stored?.marks).toHaveLength(1);
  expect(stored?.separationM).toBeGreaterThan(0.5);
  expect(stored?.pointSurfaces).toEqual(['floor', 'floor']);

  // End the session: marks without a space are gone, the space stays.
  await page.locator('[data-hk-button="hk-exit"]').click();
  await expect
    .poll(async () => (await page.evaluate(() => (window as unknown as Hk).__hk.state())).stage)
    .toBe('intro');
  expect(await marksOf(page)).toHaveLength(0);

  // A new page and session: return to the place with the same two points. The page is
  // reloaded because the emulator tilts the second session's world by the phone's last
  // pitch (its local space keeps a stale orientation); phones level it by gravity.
  await page.reload();
  await startAr(page);
  await aim(page, 0, 75);
  await page.locator('[data-hk-button="hk-space"]').click();
  // With a place saved, saving is still offered, and it asks before replacing (FN-027).
  await expect(line).toHaveText('Keep your marks to see them another day');
  await page.locator('.hk-level .hk-button', { hasText: 'Save place' }).click();
  await expect(page.locator('.hk-level__path')).toContainText('Replace the saved place?');
  await expect(line).toHaveText('Its 1 saved marks will be lost');
  await page.locator('.hk-level .hk-button', { hasText: 'Cancel' }).click();
  await page.locator('.hk-level .hk-button', { hasText: 'Return to place' }).click();
  // Returning, the line says what the point lay on, and whether the ring is on it now.
  await expect(line).toHaveText(/^Point 1( · Floor: the same as before|: it was on Floor)$/);
  await aim(page, -30, 55);
  await page.locator('.hk-level .hk-button', { hasText: 'Here' }).click();
  // Then the distance to point 1 against the saved one, and a ring where point 2 must be.
  await expect(line).toContainText('m from point 1; saved');
  const guide = await page.evaluate(() => {
    const scene = (
      window as unknown as {
        __hk: { ctx: { scene: { getObjectByName(n: string): { visible: boolean } | undefined } } };
      }
    ).__hk.ctx.scene;
    return scene.getObjectByName('hk-space-guide')?.visible ?? null;
  });
  expect(guide).toBe(true);
  // A second point well off the saved distance: other points, so "Use anyway" is not
  // offered, only tapping again (FN-029: a pair 2.1 m off was accepted on the phone).
  await aim(page, 30, 40);
  await page.locator('.hk-level .hk-button', { hasText: 'Here' }).click();
  await expect(page.locator('.hk-level__path')).toContainText('The points do not match');
  await expect(page.locator('.hk-level .hk-button', { hasText: 'Use anyway' })).toHaveCount(0);
  await page.locator('.hk-level .hk-button', { hasText: 'Tap again' }).click();
  await aim(page, -30, 55);
  await page.locator('.hk-level .hk-button', { hasText: 'Here' }).click();
  await expect(line).toContainText('m from point 1; saved');
  await aim(page, 30, 55);
  await page.locator('.hk-level .hk-button', { hasText: 'Here' }).click();
  await expect(line).toContainText('Back in place: ±');
  const after = await marksOf(page);
  expect(after).toHaveLength(1);
  const a: [number, number, number] = before[0]?.world ?? [0, 0, 0];
  const b: [number, number, number] = after[0]?.world ?? [9, 9, 9];
  expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeLessThan(0.03);
  const aligned = await page.evaluate(() =>
    (window as unknown as Hk).__hk.events().filter((e) => e.type === 'space-aligned'),
  );
  expect(aligned).toHaveLength(1);
});

test('far placement never puts the target behind a wall of the room', async ({ page }) => {
  await page.goto('/?emulate&lang=en');
  await startAr(page);
  // Let the room's walls become stable surfaces (TR-01), then look almost level, 4° down:
  // the ray meets the floor far beyond the room's walls.
  await page.waitForTimeout(3000);
  for (const yaw of [0, 90, 180, 270]) {
    await page.evaluate((y) => {
      const h = (y * Math.PI) / 360;
      const p = (-4 * Math.PI) / 360;
      (window as unknown as Hk).__hkDevice.device.quaternion.set(
        Math.cos(h) * Math.sin(p),
        Math.sin(h) * Math.cos(p),
        -Math.sin(h) * Math.sin(p),
        Math.cos(h) * Math.cos(p),
      );
    }, yaw);
    await page.waitForTimeout(800);
    const far = await page.evaluate(
      () =>
        (
          window as unknown as { __hk: { ctx: { candidate(): { far: boolean } | undefined } } }
        ).__hk.ctx.candidate()?.far ?? false,
    );
    expect(far, `yaw ${yaw}°`).toBe(false);
    await expect(page.locator('.hk-line')).not.toContainText('Far:');
  }
});
