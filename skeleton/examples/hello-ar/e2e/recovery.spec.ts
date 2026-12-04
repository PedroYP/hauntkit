/**
 * Tracking care in the emulated room (T07): a short loss passes without noise;
 * a long one shows the strip, hides the content and app controls, offers
 * "Place again", and after 9 s asks whether the content is still in place;
 * a move above 5 cm is announced; an idle session warns and then ends.
 * Losses, moves and idle time are forced with window.__hk.simulate.
 */
import { expect, test, type Page } from '@playwright/test';

type Hk = {
  __hk: {
    state(): { stage: string; placed: boolean; candidate: boolean };
    events(): { type: string; data: Record<string, unknown> }[];
    ctx: { anchorRoot: { visible: boolean } };
    simulate: {
      loss(ms: number, tracking?: 'lost' | 'limited'): void;
      anchorMove(d: [number, number, number]): void;
      idleFor(ms: number): void;
    };
  };
};

const state = (page: Page) => page.evaluate(() => (window as unknown as Hk).__hk.state());
const eventCount = (page: Page, type: string) =>
  page.evaluate(
    (t) => (window as unknown as Hk).__hk.events().filter((e) => e.type === t).length,
    type,
  );
const contentVisible = (page: Page) =>
  page.evaluate(() => (window as unknown as Hk).__hk.ctx.anchorRoot.visible);

test('emulated AR: losses, the recovery strip, an announced move and an idle end', async ({
  page,
}) => {
  // CI runners render WebGL in software at a few frames per second, and every timer here is
  // counted in frames: the timeouts below are generous on purpose.
  test.setTimeout(240_000);
  await page.goto('/?emulate&lang=en');
  await expect(page.getByRole('button', { name: 'Start AR' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Start AR' }).click();
  await expect.poll(async () => (await state(page)).candidate, { timeout: 20_000 }).toBe(true);
  await page.mouse.click(196, 300);
  await expect.poll(async () => (await state(page)).placed, { timeout: 10_000 }).toBe(true);
  await expect.poll(() => contentVisible(page)).toBe(true);
  const line = page.locator('.hk-line');
  // App and viewer settings live behind the gear (UI-12); it steps aside without tracking.
  const settings = page.locator('[data-hk-button="hk-settings"]');
  await expect(settings).toBeVisible();

  // A short loss (0.7 s): no strip, no notice, the content returns at once (1.1).
  await page.evaluate(() => (window as unknown as Hk).__hk.simulate.loss(700));
  await expect.poll(() => eventCount(page, 'recovered'), { timeout: 15_000 }).toBe(1);
  expect(await eventCount(page, 'recovery-strip')).toBe(0);
  await expect(page.locator('.hk-line--warning')).toHaveCount(0);
  expect(await contentVisible(page)).toBe(true);

  // A long loss (12 s, so that even at a few frames per second the measured loss passes 9 s):
  // the strip after 0.9 s, app controls step aside, content hidden (1.2).
  await page.evaluate(() => (window as unknown as Hk).__hk.simulate.loss(12_000));
  const strip = page.locator('.hk-line.hk-line--warning');
  await expect(strip).toHaveText('Lost track: aim at a lit area with some detail', {
    timeout: 20_000,
  });
  expect(await contentVisible(page)).toBe(false);
  await expect(settings).toHaveCount(0);
  // After 5 s, "Place again" is offered next to Exit (1.3).
  await expect(page.locator('[data-hk-button="hk-recover-reset"]')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator('[data-hk-button="hk-exit"]')).toBeVisible();

  // Tracking returns after 12 s: the viewer asks whether the content is where it was (1.5).
  await expect(page.locator('.hk-level__path')).toHaveText('Is it where it was?', {
    timeout: 40_000,
  });
  expect(await contentVisible(page)).toBe(true);
  await page.locator('.hk-level .hk-button', { hasText: 'Keep it here' }).click();
  await expect(page.locator('.hk-level')).toBeHidden();
  await expect(settings).toBeVisible();
  const recovered = await page.evaluate(() =>
    (window as unknown as Hk).__hk.events().filter((e) => e.type === 'recovered'),
  );
  expect(recovered.at(-1)?.data).toMatchObject({ strip: true, stale: true, cause: 'unknown' });

  // A move above 5 cm is announced with its size (3.2).
  await page.waitForTimeout(4500); // let the recovery notice expire
  await page.evaluate(() => (window as unknown as Hk).__hk.simulate.anchorMove([0.12, 0, 0]));
  await expect(line).toHaveText('It moved 12 cm to match the room', { timeout: 20_000 });

  // Idle: a warning after 60 s without touch or movement, the end after 90 s (6.2).
  await page.waitForTimeout(4500);
  await page.evaluate(() => (window as unknown as Hk).__hk.simulate.idleFor(61_000));
  await expect(strip).toContainText('AR ends in', { timeout: 20_000 });
  await page.evaluate(() => (window as unknown as Hk).__hk.simulate.idleFor(30_000));
  await expect.poll(async () => (await state(page)).stage, { timeout: 30_000 }).toBe('intro');
  await expect(page.getByText('AR closed after 90 s without use, to save battery')).toBeVisible();
  expect(await eventCount(page, 'idle-end')).toBe(1);
});
