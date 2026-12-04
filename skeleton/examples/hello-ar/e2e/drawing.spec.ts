/**
 * Drawing to 3D in the browser (T12, ADR-028, DW-01 to DW-05): a photo of a drawing on the
 * drawing page becomes a model at the height the person sets; problems are named; the
 * model is placed in the 3D view at its real size, and can make a crowd.
 */
import { expect, test, type Page } from '@playwright/test';

/** A "photo" of a drawing made in the page: paper with a shadow, a figure in ink. */
async function givePhoto(page: Page, kind: 'figure' | 'blank'): Promise<void> {
  await page.evaluate(async (k) => {
    const c = document.createElement('canvas');
    c.width = 600;
    c.height = 800;
    const g = c.getContext('2d');
    if (!g) throw new Error('no canvas');
    const grad = g.createLinearGradient(0, 0, 600, 0);
    grad.addColorStop(0, '#f2f0ea');
    grad.addColorStop(1, '#c8c4bc');
    g.fillStyle = grad;
    g.fillRect(0, 0, 600, 800);
    if (k === 'figure') {
      g.fillStyle = '#5fae4f';
      g.strokeStyle = '#1d1d24';
      g.lineWidth = 8;
      const shape = (): void => {
        g.beginPath();
        g.arc(300, 190, 80, 0, Math.PI * 2); // head
        g.rect(220, 260, 160, 260); // body
        g.rect(120, 290, 100, 50); // arms
        g.rect(380, 290, 100, 50);
        g.rect(230, 520, 55, 200); // legs
        g.rect(315, 520, 55, 200);
      };
      shape();
      g.fill('nonzero');
      g.stroke();
      g.fillStyle = '#1d1d24';
      g.fillRect(270, 170, 14, 14); // eyes
      g.fillRect(316, 170, 14, 14);
    }
    const blob = await new Promise<Blob>((ok) =>
      c.toBlob((b) => ok(b ?? new Blob()), 'image/jpeg', 0.9),
    );
    const input = document.querySelector<HTMLInputElement>('.hk-drawing__input');
    if (!input) throw new Error('no file input');
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'drawing.jpg', { type: 'image/jpeg' }));
    input.files = dt.files;
    input.dispatchEvent(new Event('change'));
  }, kind);
}

type Stats = {
  ms: number;
  problems: string[];
  sizeM: { width: number; height: number; depth: number };
  triangles: number[];
};
const stats = (page: Page) =>
  page.evaluate(() => (window as unknown as { __hkDrawing?: Stats }).__hkDrawing);

test('a photo of a drawing becomes a model at the height set, ready for AR (DW-01 to DW-03)', async ({
  page,
}) => {
  await page.goto('/drawing.html?lang=es');
  await expect(page.locator('.hk-drawing__status')).toHaveText(
    'Toma una foto de tu dibujo para empezar.',
  );
  await expect(page.getByRole('button', { name: 'Verlo en AR' })).toBeDisabled();
  await givePhoto(page, 'figure');
  await expect(page.locator('.hk-drawing__status')).toHaveText(
    /^Listo: 30 cm de alto y \d+ cm de grosor\.$/,
    {
      timeout: 20_000,
    },
  );
  const s = await stats(page);
  expect(s?.problems).toEqual([]);
  expect(s?.sizeM.height).toBeCloseTo(0.3, 6);
  // The figure is 360 × 550 px: its width follows the drawing's proportions.
  expect((s?.sizeM.width ?? 0) / (s?.sizeM.height ?? 1)).toBeGreaterThan(0.55);
  expect((s?.sizeM.width ?? 0) / (s?.sizeM.height ?? 1)).toBeLessThan(0.75);
  expect(s?.triangles[0] ?? Infinity).toBeLessThanOrEqual(50_000);
  expect(s?.triangles[1] ?? Infinity).toBeLessThan(s?.triangles[0] ?? 0);

  // A thicker model when asked: the thickness slider scales the depth.
  const depthBefore = s?.sizeM.depth ?? 0;
  await page.locator('.hk-drawing__slider input').nth(1).fill('150');
  await page.locator('.hk-drawing__slider input').nth(1).dispatchEvent('change');
  await expect
    .poll(async () => (await stats(page))?.sizeM.depth ?? 0)
    .toBeCloseTo(depthBefore * 1.5, 4);

  // In AR (the 3D view on desktop): the drawing stands on the table at its real size.
  await page.getByRole('button', { name: 'Verlo en AR' }).click();
  await expect(page).toHaveURL(/\?model=drawing/);
  await page.locator('.hk-button--primary').click();
  const height = () =>
    page.evaluate(() => {
      type O = { getObjectByName(n: string): unknown };
      const hk = (
        window as unknown as { __hk: { ctx: { content: O }; state(): { placed: boolean } } }
      ).__hk;
      const mesh = hk.ctx.content.getObjectByName('hk-drawing-lod0') as
        { geometry: { boundingBox: { min: { y: number }; max: { y: number } } } } | undefined;
      const b = mesh?.geometry.boundingBox;
      return b ? b.max.y - b.min.y : NaN;
    });
  await expect.poll(height, { timeout: 20_000 }).toBeCloseTo(0.3, 4);

  // A crowd of the drawing: zombies from a drawing, one draw call for all of them.
  await page.goto('/?preview&model=drawing&crowd=ring&lang=es');
  await page.locator('.hk-button--primary').click();
  const crowd = () =>
    page.evaluate(() =>
      (
        window as unknown as {
          __hk: {
            module(id: string): { telemetry(): { members: number; drawCalls: number } } | undefined;
          };
        }
      ).__hk
        .module('crowds')
        ?.telemetry(),
    );
  await expect.poll(async () => (await crowd())?.members ?? 0, { timeout: 20_000 }).toBe(12);
  expect((await crowd())?.drawCalls).toBe(1);
});

test('blank paper is named, and AR stays closed (DW-05)', async ({ page }) => {
  await page.goto('/drawing.html?lang=en');
  await givePhoto(page, 'blank');
  await expect(page.locator('.hk-drawing__status')).toHaveText(
    'No drawing found: use light paper and good light.',
    { timeout: 20_000 },
  );
  await expect(page.locator('.hk-drawing__status')).toHaveClass(/hk-line--warning/);
  await expect(page.getByRole('button', { name: 'See it in AR' })).toBeDisabled();
});

test('the start screen links to the drawing page, before AR', async ({ page }) => {
  await page.goto('/?preview&lang=es');
  const link = page.getByRole('link', { name: /Dibujar un modelo/ });
  // The page keeps the language chosen here.
  await expect(link).toHaveAttribute('href', './drawing.html?lang=es');
  const box = await link.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  await link.click();
  await expect(page.locator('.hk-start__title')).toHaveText('Dibujo a 3D');
});
