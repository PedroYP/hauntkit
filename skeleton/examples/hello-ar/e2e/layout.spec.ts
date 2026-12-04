/**
 * Measured layout of the AR interface (rules UI-01, UI-03, UI-04, UI-07):
 * one-row bar, level within 20 % of the viewport height, no text overflow,
 * targets of at least 44 × 44 px, in English and Spanish, at three widths.
 * Also confirmations (UI-06) and notices over legends (UI-05).
 */
import { expect, test, type Page } from '@playwright/test';

const VIEWPORTS = [
  { width: 360, height: 780 },
  { width: 393, height: 852 },
  { width: 412, height: 915 },
];
const LANGS = ['en', 'es'] as const;

interface Measure {
  rootRowHeight: number;
  rowsWrap: boolean;
  levelHeight: number;
  dockHeight: number;
  overflowing: string[];
  smallTargets: string[];
}

async function measure(page: Page): Promise<Measure> {
  return page.evaluate(() => {
    const visible = (el: Element): boolean => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
    };
    const rows = [...document.querySelectorAll('.hk-row')].filter(visible) as HTMLElement[];
    const rowsWrap = rows.some((row) => {
      const tops = new Set(
        [...row.children].filter(visible).map((c) => Math.round(c.getBoundingClientRect().top)),
      );
      return tops.size > 1;
    });
    const texts = [
      ...document.querySelectorAll(
        '.hk-line, .hk-level__path, .hk-button__label, .hk-slider__label',
      ),
    ].filter(visible);
    const overflowing = texts
      .filter((el) => {
        const e = el as HTMLElement;
        // Labels inside a scrollable row are allowed to be wider than the row, not than themselves.
        return e.scrollWidth > e.clientWidth + 1;
      })
      .map((el) => `${el.className}: ${el.textContent ?? ''}`);
    const targets = [...document.querySelectorAll('.hk-ui button, .hk-ui input')].filter(visible);
    const smallTargets = targets
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width < 44 - 0.5 || r.height < 44 - 0.5;
      })
      .map(
        (el) =>
          `${el.className} ${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`,
      );
    const h = (sel: string): number => {
      const el = document.querySelector(sel);
      return el && visible(el) ? el.getBoundingClientRect().height : 0;
    };
    return {
      rootRowHeight: h('.hk-row--root'),
      rowsWrap,
      levelHeight: h('.hk-level'),
      dockHeight: h('.hk-dock'),
      overflowing,
      smallTargets,
    };
  });
}

for (const viewport of VIEWPORTS) {
  for (const lang of LANGS) {
    test(`bar layout ${viewport.width}x${viewport.height} ${lang}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto(`/?preview&lang=${lang}`);
      await page.locator('.hk-button--primary').click();
      const gear = page.locator('[data-hk-button="hk-settings"]');
      await expect(gear).toBeVisible();

      const root = await measure(page);
      expect(root.rowsWrap, 'root row wraps').toBe(false);
      expect(root.rootRowHeight).toBeLessThanOrEqual(56);
      expect(root.overflowing, 'text overflow (root)').toEqual([]);
      expect(root.smallTargets, 'targets under 44 px (root)').toEqual([]);

      // The gear sits in the bottom-right corner, outside the scrolling row (UI-12).
      const g = await gear.boundingBox();
      const row = await page.locator('.hk-row--root').boundingBox();
      expect((g?.x ?? 0) + (g?.width ?? 0)).toBeGreaterThan(viewport.width - 24);
      expect(g?.x ?? 0).toBeGreaterThanOrEqual((row?.x ?? 0) + (row?.width ?? 0));
      await expect(gear).toHaveAttribute('aria-label', lang === 'en' ? /^Settings/ : /^Ajustes/);

      // The column unfolds above the bar, inside the screen, with full-size targets.
      await gear.click();
      await expect(page.locator('.hk-settings')).toBeVisible();
      await expect(gear).toHaveAttribute('aria-expanded', 'true');
      const open = await measure(page);
      expect(open.overflowing, 'text overflow (settings)').toEqual([]);
      expect(open.smallTargets, 'targets under 44 px (settings)').toEqual([]);
      const col = await page.locator('.hk-settings').boundingBox();
      const rows = await page.locator('.hk-rows').boundingBox();
      expect(col?.x ?? -1).toBeGreaterThanOrEqual(0);
      expect((col?.x ?? 0) + (col?.width ?? 0)).toBeLessThanOrEqual(viewport.width);
      expect((col?.y ?? 0) + (col?.height ?? 0)).toBeLessThanOrEqual(rows?.y ?? 0);
      expect(col?.y ?? -1).toBeGreaterThanOrEqual(0);

      // A submenu in the column opens its level in the bar, and the column steps aside.
      const colour = page
        .locator('.hk-settings .hk-button--submenu')
        .filter({ hasText: lang === 'en' ? 'Colour' : 'Color' });
      await expect(colour).toContainText(lang === 'en' ? 'Colour: Orange' : 'Color: Naranja');
      await colour.click();
      await expect(page.locator('.hk-settings')).toBeHidden();
      await expect(page.locator('.hk-level__path')).toHaveText(lang === 'en' ? 'Colour' : 'Color');
      const level = await measure(page);
      expect(level.rowsWrap, 'level row wraps').toBe(false);
      expect(level.dockHeight / viewport.height, 'dock share of the screen').toBeLessThanOrEqual(
        0.2,
      );
      expect(level.overflowing, 'text overflow (level)').toEqual([]);
      expect(level.smallTargets, 'targets under 44 px (level)').toEqual([]);
      await page.locator('.hk-level__back').click();
      await expect(page.locator('.hk-level')).toBeHidden();

      // The kit's Surfaces section fits the same budgets (FN-022).
      await gear.click();
      await page
        .locator('.hk-settings .hk-button--submenu')
        .filter({ hasText: lang === 'en' ? 'Surfaces' : 'Superficies' })
        .click();
      await expect(page.locator('.hk-level__path')).toHaveText(
        lang === 'en' ? 'Surfaces' : 'Superficies',
      );
      const review = await measure(page);
      expect(review.rowsWrap, 'surfaces row wraps').toBe(false);
      expect(review.overflowing, 'text overflow (surfaces)').toEqual([]);
      expect(review.smallTargets, 'targets under 44 px (surfaces)').toEqual([]);
      await page.locator('.hk-level__back').click();
      await expect(page.locator('.hk-level')).toBeHidden();
    });
  }
}

test('the settings column closes on a tap outside, and the left hand moves it (UI-12)', async ({
  page,
}) => {
  await page.goto('/?preview&lang=en');
  await page.locator('.hk-button--primary').click();
  const gear = page.locator('[data-hk-button="hk-settings"]');
  await gear.click();
  await expect(page.locator('.hk-settings')).toBeVisible();
  // A toggle acts in place: the column stays open.
  await page.locator('[data-hk-button="hello-spin"]').click();
  await expect(page.locator('[data-hk-button="hello-spin"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('.hk-settings')).toBeVisible();
  // A tap on the scene closes it and places nothing.
  await page.mouse.click(60, 200);
  await expect(page.locator('.hk-settings')).toBeHidden();
  await expect(gear).toHaveAttribute('aria-expanded', 'false');

  // Left hand: the gear and the column move to the left corner, and the choice is kept.
  await gear.click();
  await page.locator('[data-hk-button="hk-hand"]').click();
  const g = await gear.boundingBox();
  expect(g?.x ?? 999).toBeLessThan(24);
  const col = await page.locator('.hk-settings').boundingBox();
  expect(col?.x ?? 999).toBeLessThan(24);
  expect(await page.evaluate(() => localStorage.getItem('hk.viewer.hand'))).toBe('left');
  await page.reload();
  await page.locator('.hk-button--primary').click();
  // CI renders slowly: wait for the gear before reading where it is.
  await expect(gear).toBeVisible();
  await expect.poll(async () => (await gear.boundingBox())?.x ?? 999).toBeLessThan(24);
  await page.evaluate(() => localStorage.removeItem('hk.viewer.hand'));
});
test('choosing at the end of a long row keeps it in view, and reopening shows the choice (FN-034)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/?preview&lang=es');
  await page.locator('.hk-button--primary').click();
  const gear = page.locator('[data-hk-button="hk-settings"]');
  const open = async () => {
    await gear.click();
    await page.locator('[data-hk-button="hello-crowd"]').click();
    await expect(page.locator('.hk-level__path')).toHaveText('Multitud');
  };
  /** Whether the chosen option lies whole inside the row. */
  const chosenInView = () =>
    page.evaluate(() => {
      const row = document.querySelector('.hk-level .hk-row')?.getBoundingClientRect();
      const c = document
        .querySelector('.hk-level .hk-row [aria-checked="true"]')
        ?.getBoundingClientRect();
      return !!row && !!c && c.left >= row.left - 1 && c.right <= row.right + 1;
    });
  await open();
  const last = page.locator('.hk-level .hk-button--choice', { hasText: 'Grupo que se mece' });
  await last.click();
  await expect(last).toHaveAttribute('aria-checked', 'true');
  expect(await chosenInView(), 'after choosing').toBe(true);
  await page.locator('.hk-level__back').click();
  await open();
  expect(await chosenInView(), 'after reopening').toBe(true);
});

test('reset asks first, Cancel keeps the placement, the action resets', async ({ page }) => {
  await page.goto('/?preview&lang=en');
  await page.locator('.hk-button--primary').click();
  await page.locator('[data-hk-button="hk-reset"]').click();
  await expect(page.locator('.hk-level__path')).toHaveText('Place it again?');
  const buttons = page.locator('.hk-level .hk-row .hk-button');
  await expect(buttons.first()).toContainText('Cancel');
  await expect(buttons.last()).toHaveClass(/hk-button--danger/);
  await buttons.first().click();
  await expect(page.locator('.hk-level')).toBeHidden();
  const placed = () =>
    page.evaluate(
      () => (window as unknown as { __hk: { state(): { placed: boolean } } }).__hk.state().placed,
    );
  expect(await placed()).toBe(true);

  await page.locator('[data-hk-button="hk-reset"]').click();
  await page.locator('.hk-level .hk-button--danger').click();
  await expect.poll(placed).toBe(true); // the preview places again on its table
  const events = await page.evaluate(() =>
    (window as unknown as { __hk: { events(): { type: string; data: unknown }[] } }).__hk
      .events()
      .map((e) => `${e.type} ${JSON.stringify(e.data)}`),
  );
  expect(events).toContain('reset {}');
  // UI actions are in the event log for phone sessions: the press, the level, the answer.
  expect(events).toContain('ui-press {"button":"hk-reset"}');
  expect(events.filter((e) => e.startsWith('ui-confirm')).map((e) => e.endsWith('true}'))).toEqual([
    false,
    true,
  ]);
});

test('a notice replaces the level legend for its duration, then the legend returns', async ({
  page,
}) => {
  await page.goto('/?preview&lang=en');
  await page.locator('.hk-button--primary').click();
  await page.locator('[data-hk-button="hk-settings"]').click();
  await page.locator('[data-hk-button="hello-colour"]').click();
  const line = page.locator('.hk-line');
  await expect(line).toHaveClass(/hk-line--legend/);
  const legend = (await line.textContent()) ?? '';
  expect(legend).not.toBe('');

  await page.evaluate(() => {
    const hk = (
      window as unknown as {
        __hk: { ctx: { ui: { notice(text: () => string, p: object, ms: number): void } } };
      }
    ).__hk;
    hk.ctx.ui.notice(() => 'Test notice', {}, 1500);
  });
  await expect(line).toHaveText('Test notice');
  await expect(line).toHaveClass(/hk-line--notice/);
  // A repaint of the level (choosing an option) must not overwrite the notice (UI-05).
  await page.locator('.hk-level .hk-button--choice', { hasText: 'Blue' }).click();
  await expect(line).toHaveText('Test notice');
  await expect(line).toHaveText(legend, { timeout: 3000 });
  await expect(line).not.toHaveClass(/hk-line--notice/);
});

test('edge arrows stay on screen, with the label towards the centre (UI-09)', async ({ page }) => {
  await page.goto('/?preview&lang=en');
  await page.locator('.hk-button--primary').click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __hk: { state(): { placed: boolean } } }).__hk.state().placed,
      ),
    )
    .toBe(true);

  for (const side of [1, -1]) {
    // A target 20 m to the camera's right (or left): always off screen.
    await page.evaluate((s) => {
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
      hk.ctx.ui.edge.track('e2e-target', {
        label: 'app.cube.label',
        position: () =>
          new Vector(s, 0, 0).applyQuaternion(cam.quaternion).multiplyScalar(20).add(cam.position),
      });
    }, side);
    const node = page.locator('.hk-edge').last();
    await expect(node).toBeVisible();
    const box = await node.evaluate((el) => {
      const r = (sel: string) => {
        const b = el.querySelector(sel)?.getBoundingClientRect();
        return b ? { left: b.left, right: b.right, top: b.top, bottom: b.bottom } : undefined;
      };
      return {
        arrow: r('.hk-edge__arrow'),
        label: r('.hk-edge__label'),
        w: innerWidth,
        h: innerHeight,
      };
    });
    for (const part of [box.arrow, box.label]) {
      expect(part).toBeDefined();
      if (!part) continue;
      expect(part.left, 'inside the left edge').toBeGreaterThanOrEqual(0);
      expect(part.right, 'inside the right edge').toBeLessThanOrEqual(box.w);
      expect(part.top).toBeGreaterThanOrEqual(0);
      expect(part.bottom).toBeLessThanOrEqual(box.h);
    }
    if (box.arrow && box.label) {
      if (side > 0) expect(box.label.right).toBeLessThanOrEqual(box.arrow.left);
      else expect(box.label.left).toBeGreaterThanOrEqual(box.arrow.right);
    }
  }
});

test('an arrow at the bottom edge stays above the dock when a level opens (FN-017)', async ({
  page,
}) => {
  await page.goto('/?preview&lang=en');
  await page.locator('.hk-button--primary').click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __hk: { state(): { placed: boolean } } }).__hk.state().placed,
      ),
    )
    .toBe(true);
  // A target straight behind the camera: its arrow points down, at the bottom edge.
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
    hk.ctx.ui.edge.track('e2e-behind', {
      label: 'app.cube.label',
      position: () =>
        new Vector(0, 0, 1).applyQuaternion(cam.quaternion).multiplyScalar(5).add(cam.position),
    });
  });
  const arrowBottom = () =>
    page.evaluate(
      () =>
        document.querySelector('.hk-edge:last-child .hk-edge__arrow')?.getBoundingClientRect()
          .bottom ?? NaN,
    );
  const dockTop = () =>
    page.evaluate(() => document.querySelector('.hk-dock')?.getBoundingClientRect().top ?? NaN);
  await expect(page.locator('.hk-edge').last()).toBeVisible();
  expect(await arrowBottom()).toBeLessThanOrEqual(await dockTop());
  await page.locator('[data-hk-button="hk-settings"]').click();
  await page.locator('[data-hk-button="hello-colour"]').click();
  await expect(page.locator('.hk-level')).toBeVisible();
  await expect.poll(async () => (await arrowBottom()) <= (await dockTop())).toBe(true);
});

test('exit with content asks first; back cancels', async ({ page }) => {
  await page.goto('/?preview&lang=es');
  await page.locator('.hk-button--primary').click();
  await page.locator('[data-hk-button="hk-exit"]').click();
  await expect(page.locator('.hk-level__path')).toHaveText('¿Salir de la AR?');
  await expect(page.locator('.hk-line')).toHaveText('Se pierde lo que colocaste.');
  await page.locator('.hk-level__back').click();
  await expect(page.locator('.hk-level')).toBeHidden();
  await page.locator('[data-hk-button="hk-exit"]').click();
  await page.locator('.hk-level .hk-button--danger').click();
  await expect(page.locator('.hk-start')).toBeVisible();
});
