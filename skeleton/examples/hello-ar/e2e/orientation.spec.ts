/**
 * Orientation (UI-13, ADR-026), measured in the 3D view:
 * - in landscape the bar is a column on the side edge, with the gear at the bottom corner,
 *   full-size targets, no text overflow and the settings column beside it;
 * - a handheld device held against the app's orientation is asked to turn before starting
 *   (Chrome keeps the orientation an AR session starts in), and a desktop window never is;
 * - `any` follows the screen during the session.
 */
import { expect, test, type Page } from '@playwright/test';

const LANDSCAPES = [
  { width: 780, height: 360 },
  { width: 852, height: 393 },
  { width: 915, height: 412 },
];
const LANGS = ['en', 'es'] as const;

type Box = { left: number; right: number; top: number; bottom: number; width: number };

interface SideMeasure {
  rows: Box;
  gear: Box;
  /** Visible bar buttons that stick out of the column. */
  outside: string[];
  /** The visible row's items do not stand in one column. */
  notColumn: boolean;
  overflowing: string[];
  smallTargets: string[];
}

async function measureSide(page: Page): Promise<SideMeasure> {
  return page.evaluate(() => {
    const box = (el: Element | null): Box => {
      const r = el?.getBoundingClientRect();
      return {
        left: r?.left ?? NaN,
        right: r?.right ?? NaN,
        top: r?.top ?? NaN,
        bottom: r?.bottom ?? NaN,
        width: r?.width ?? NaN,
      };
    };
    const visible = (el: Element): boolean => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const rowsEl = document.querySelector('.hk-rows');
    const rows = box(rowsEl);
    const buttons = [...document.querySelectorAll('.hk-rows button')].filter(visible);
    const outside = buttons
      .filter((b) => {
        const r = b.getBoundingClientRect();
        return r.left < rows.left - 1 || r.right > rows.right + 1;
      })
      .map((b) => b.textContent ?? '');
    const row = [...document.querySelectorAll('.hk-rows .hk-row')].find(visible);
    const lefts = new Set(
      [...(row?.children ?? [])]
        .filter(visible)
        .map((c) => Math.round(c.getBoundingClientRect().left)),
    );
    const texts = [
      ...document.querySelectorAll(
        '.hk-line, .hk-level__path, .hk-button__label, .hk-slider__label',
      ),
    ].filter(visible);
    const overflowing = texts
      .filter((el) => (el as HTMLElement).scrollWidth > (el as HTMLElement).clientWidth + 1)
      .map((el) => `${el.className}: ${el.textContent ?? ''}`);
    const smallTargets = [...document.querySelectorAll('.hk-ui button, .hk-ui input')]
      .filter(visible)
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width < 44 - 0.5 || r.height < 44 - 0.5;
      })
      .map((el) => el.className);
    return {
      rows,
      gear: box(document.querySelector('[data-hk-button="hk-settings"]')),
      outside,
      notColumn: lefts.size > 1,
      overflowing,
      smallTargets,
    };
  });
}

const layout = (page: Page) => page.evaluate(() => document.body.dataset.layout);

for (const viewport of LANDSCAPES) {
  for (const lang of LANGS) {
    test(`side bar ${viewport.width}x${viewport.height} ${lang}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto(`/?preview&orientation=landscape&lang=${lang}`);
      await page.locator('.hk-button--primary').click();
      const gear = page.locator('[data-hk-button="hk-settings"]');
      await expect(gear).toBeVisible();
      expect(await layout(page)).toBe('side');

      // A column on the right edge, at most 40 % of the width; the gear in the bottom corner.
      const root = await measureSide(page);
      expect(root.rows.right).toBeGreaterThan(viewport.width - 16);
      expect(root.rows.width / viewport.width, 'column share of the width').toBeLessThanOrEqual(
        0.4,
      );
      expect(root.gear.right).toBeGreaterThan(viewport.width - 24);
      expect(root.gear.bottom).toBeGreaterThan(viewport.height - 24);
      expect(root.notColumn, 'root items in one column').toBe(false);
      expect(root.outside, 'buttons outside the column').toEqual([]);
      expect(root.overflowing, 'text overflow (root)').toEqual([]);
      expect(root.smallTargets, 'targets under 44 px (root)').toEqual([]);

      // The settings column opens beside the bar's column, from the gear upwards.
      await gear.click();
      await expect(page.locator('.hk-settings')).toBeVisible();
      const col = await page.locator('.hk-settings').boundingBox();
      expect(col).not.toBeNull();
      if (col) {
        expect(col.x + col.width).toBeLessThanOrEqual(root.rows.left);
        expect(col.x).toBeGreaterThanOrEqual(0);
        expect(col.y).toBeGreaterThanOrEqual(0);
        expect(col.y + col.height).toBeGreaterThanOrEqual(root.gear.top);
        expect(col.y + col.height).toBeLessThanOrEqual(viewport.height);
      }
      const open = await measureSide(page);
      expect(open.overflowing, 'text overflow (settings)').toEqual([]);
      expect(open.smallTargets, 'targets under 44 px (settings)').toEqual([]);

      // A level: back on top of the column, the legend one line along the bottom of the scene.
      await page.locator('[data-hk-button="hello-colour"]').click();
      await expect(page.locator('.hk-settings')).toBeHidden();
      await expect(page.locator('.hk-level__path')).toHaveText(lang === 'en' ? 'Colour' : 'Color');
      const back = await page.locator('.hk-level__back').boundingBox();
      expect(back?.y ?? 999).toBeLessThan(64);
      const level = await measureSide(page);
      expect(level.notColumn, 'level items in one column').toBe(false);
      expect(level.outside, 'buttons outside the column (level)').toEqual([]);
      expect(level.overflowing, 'text overflow (level)').toEqual([]);
      expect(level.smallTargets, 'targets under 44 px (level)').toEqual([]);
      await expect(page.locator('.hk-line')).toBeVisible();
      const line = await page.locator('.hk-line').boundingBox();
      expect(line).not.toBeNull();
      if (line) {
        expect(line.height).toBeLessThanOrEqual(44);
        expect(line.y + line.height).toBeGreaterThan(viewport.height - 60);
        expect(line.x + line.width).toBeLessThanOrEqual(level.rows.left);
      }
      await page.locator('.hk-level__back').click();

      // The kit's Surfaces section fits the column too.
      await gear.click();
      await page.locator('[data-hk-button="hk-surfaces"]').click();
      await expect(page.locator('.hk-level__path')).toHaveText(
        lang === 'en' ? 'Surfaces' : 'Superficies',
      );
      const review = await measureSide(page);
      expect(review.outside, 'buttons outside the column (surfaces)').toEqual([]);
      expect(review.overflowing, 'text overflow (surfaces)').toEqual([]);
      expect(review.smallTargets, 'targets under 44 px (surfaces)').toEqual([]);
      expect(review.rows.width / viewport.width).toBeLessThanOrEqual(0.4);
    });
  }
}

test('left hand in landscape: the column stands on the left edge', async ({ page }) => {
  await page.setViewportSize({ width: 852, height: 393 });
  await page.goto('/?preview&orientation=landscape&lang=en');
  await page.locator('.hk-button--primary').click();
  const gear = page.locator('[data-hk-button="hk-settings"]');
  await gear.click();
  await page.locator('[data-hk-button="hk-hand"]').click();
  await expect.poll(async () => (await measureSide(page)).rows.left).toBeLessThan(16);
  const m = await measureSide(page);
  expect(m.gear.left).toBeLessThan(24);
  expect(m.gear.bottom).toBeGreaterThan(393 - 24);
  const col = await page.locator('.hk-settings').boundingBox();
  expect(col?.x ?? -1).toBeGreaterThanOrEqual(m.rows.right);
  await page.evaluate(() => localStorage.removeItem('hk.viewer.hand'));
});

test('on a short landscape screen every setting stays in view, in a second column (FN-033)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 780, height: 300 });
  for (const hand of ['right', 'left']) {
    await page.goto('/?preview&orientation=landscape&lang=es');
    await page.evaluate((h) => localStorage.setItem('hk.viewer.hand', h), hand);
    await page.reload();
    await page.locator('.hk-button--primary').click();
    await page.locator('[data-hk-button="hk-settings"]').click();
    await expect(page.locator('.hk-settings')).toBeVisible();
    const m = await page.evaluate(() => {
      const rows = document.querySelector('.hk-rows')?.getBoundingClientRect();
      const items = [...document.querySelectorAll('.hk-settings__item')].map((e) =>
        e.getBoundingClientRect(),
      );
      return {
        lefts: new Set(items.map((b) => Math.round(b.left))).size,
        out: items.filter((b) => b.top < 0 || b.bottom > innerHeight).length,
        onBar: items.filter((b) => rows && b.right > rows.left && b.left < rows.right).length,
        count: items.length,
      };
    });
    expect(m.count).toBeGreaterThan(5);
    expect(m.out, `${hand}: entries above or below the screen`).toBe(0);
    expect(m.onBar, `${hand}: entries over the bar's column`).toBe(0);
  }
  await page.evaluate(() => localStorage.removeItem('hk.viewer.hand'));
});

test('an edge arrow keeps out of the side column (UI-09)', async ({ page }) => {
  await page.setViewportSize({ width: 852, height: 393 });
  await page.goto('/?preview&orientation=landscape&lang=en');
  await page.locator('.hk-button--primary').click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __hk: { state(): { placed: boolean } } }).__hk.state().placed,
      ),
    )
    .toBe(true);
  // A target 20 m to the camera's right: its arrow sits on the right edge, left of the column.
  await page.evaluate(() => {
    interface V3 {
      applyQuaternion(q: unknown): V3;
      multiplyScalar(k: number): V3;
      add(v: V3): V3;
    }
    const hk = (
      window as unknown as {
        __hk: {
          ctx: {
            camera: {
              position: V3 & { constructor: new (x: number, y: number, z: number) => V3 };
              quaternion: unknown;
            };
            ui: { edge: { track(id: string, t: { label: string; position: () => V3 }): void } };
          };
        };
      }
    ).__hk;
    const cam = hk.ctx.camera;
    const Vector = cam.position.constructor;
    hk.ctx.ui.edge.track('e2e-right', {
      label: 'app.cube.label',
      position: () =>
        new Vector(1, 0, 0).applyQuaternion(cam.quaternion).multiplyScalar(20).add(cam.position),
    });
  });
  await expect(page.locator('.hk-edge').last()).toBeVisible();
  const arrowRight = () =>
    page.evaluate(
      () =>
        document.querySelector('.hk-edge:last-child .hk-edge__arrow')?.getBoundingClientRect()
          .right ?? NaN,
    );
  const rowsLeft = (await measureSide(page)).rows.left;
  await expect.poll(arrowRight).toBeLessThanOrEqual(rowsLeft);
});

test('a desktop window is never asked to turn, and a portrait app keeps the bottom bar', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?preview&lang=en');
  await expect(page.locator('.hk-start__rotate')).toHaveCount(0);
  await page.locator('.hk-button--primary').click();
  await expect(page.locator('[data-hk-button="hk-settings"]')).toBeVisible();
  expect(await layout(page)).toBe('bottom');
});

test.describe('on a touch phone', () => {
  test.use({ hasTouch: true, isMobile: true });

  test('held sideways, a portrait app asks to turn first; upright, it starts', async ({ page }) => {
    await page.setViewportSize({ width: 852, height: 393 });
    await page.goto('/?preview&lang=es');
    const start = page.locator('.hk-button--primary');
    await expect(page.locator('.hk-start__rotate')).toHaveText(
      'Pon el teléfono en vertical para empezar.',
    );
    await expect(start).toBeDisabled();
    await page.setViewportSize({ width: 393, height: 852 });
    await expect(page.locator('.hk-start__rotate')).toHaveCount(0);
    await expect(start).toBeEnabled();
    await start.tap();
    await expect(page.locator('[data-hk-button="hk-settings"]')).toBeVisible();
    expect(await layout(page)).toBe('bottom');

    // Turned during the 3D view (no AR lock there): one warning line until it is upright.
    await page.setViewportSize({ width: 852, height: 393 });
    const line = page.locator('.hk-line');
    await expect(line).toHaveText('Pon el teléfono en vertical');
    await expect(line).toHaveClass(/hk-line--warning/);
    expect(await layout(page)).toBe('bottom');
    await page.setViewportSize({ width: 393, height: 852 });
    await expect(line).not.toHaveText('Pon el teléfono en vertical');
    const requests = await page.evaluate(() =>
      (window as unknown as { __hk: { events(): { type: string; data: { to: unknown } }[] } }).__hk
        .events()
        .filter((e) => e.type === 'rotate-request')
        .map((e) => e.data.to),
    );
    expect(requests).toEqual(['portrait', null, 'portrait', null]);
  });

  test('held upright, a landscape app asks to turn sideways', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto('/?preview&orientation=landscape&lang=en');
    await expect(page.locator('.hk-start__rotate')).toHaveText('Turn the phone sideways to start.');
    await expect(page.locator('.hk-button--primary')).toBeDisabled();
    await page.setViewportSize({ width: 852, height: 393 });
    await expect(page.locator('.hk-button--primary')).toBeEnabled();
  });

  test('an app for any orientation never asks, and its bar follows the screen', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto('/?preview&orientation=any&lang=en');
    await expect(page.locator('.hk-start__rotate')).toHaveCount(0);
    await page.locator('.hk-button--primary').tap();
    await expect(page.locator('[data-hk-button="hk-settings"]')).toBeVisible();
    expect(await layout(page)).toBe('bottom');
    await page.setViewportSize({ width: 852, height: 393 });
    await expect.poll(() => layout(page)).toBe('side');
    await expect(page.locator('.hk-line--warning')).toHaveCount(0);
    expect((await measureSide(page)).rows.right).toBeGreaterThan(852 - 16);
    await page.setViewportSize({ width: 393, height: 852 });
    await expect.poll(() => layout(page)).toBe('bottom');
  });
});
