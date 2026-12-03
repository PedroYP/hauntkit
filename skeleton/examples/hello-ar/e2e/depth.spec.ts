/**
 * Depth occlusion (T08) on the desktop: the 3D view with an injected depth
 * frame (a wall facing the camera at a given distance). A wall in front of the
 * cube hides it; a wall behind it does not; without depth nothing changes.
 * The pixel under the cube's centre is read right after a render.
 */
import { expect, test, type Page } from '@playwright/test';

interface PixelResult {
  rgb: number[];
  status: string;
  occlusion: boolean;
}

/** Injects a wall at `distanceM` (or none), waits two frames, renders and reads the cube's pixel. */
function cubePixel(page: Page, distanceM: number | null): Promise<PixelResult> {
  return page.evaluate(async (d) => {
    interface V3 {
      project(camera: unknown): V3;
      x: number;
      y: number;
    }
    const hk = (
      window as unknown as {
        __hk: {
          module(id: string): { inject(m: number | undefined): void; status(): string };
          telemetry(): { modules: { depth: { occlusion: boolean } } };
          simulate: { tier(t: string): void };
          ctx: {
            renderer: {
              render(s: unknown, c: unknown): void;
              getContext(): WebGL2RenderingContext;
            };
            scene: unknown;
            camera: unknown;
            content: {
              getObjectByName(n: string): {
                position: { constructor: new () => V3 };
                getWorldPosition(v: V3): V3;
              };
            };
          };
        };
      }
    ).__hk;
    hk.simulate.tier('high');
    const depth = hk.module('depth');
    depth.inject(d ?? undefined);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const { renderer, scene, camera, content } = hk.ctx;
    const cube = content.getObjectByName('hello-cube');
    const Vector = cube.position.constructor;
    const p = cube.getWorldPosition(new Vector()).project(camera);
    renderer.render(scene, camera);
    const gl = renderer.getContext();
    const x = Math.round(((p.x + 1) / 2) * gl.drawingBufferWidth);
    const y = Math.round(((p.y + 1) / 2) * gl.drawingBufferHeight);
    const buf = new Uint8Array(4);
    gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    return {
      rgb: Array.from(buf.slice(0, 3)),
      status: depth.status(),
      occlusion: hk.telemetry().modules.depth.occlusion,
    };
  }, distanceM);
}

const distance = (a: number[], b: number[]): number =>
  Math.hypot(...a.map((v, i) => v - (b[i] ?? 0)));

test('seen from below, a table top hides the cube resting on it (FN-019)', async ({ page }) => {
  await page.goto('/?preview&lang=en');
  await page.locator('.hk-button--primary').click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __hk: { state(): { placed: boolean } } }).__hk.state().placed,
      ),
    )
    .toBe(true);
  // The simulated table must be a stable, classified surface first (TR-01: 1 s).
  await page.waitForTimeout(1500);
  const read = await page.evaluate(() => {
    interface O {
      visible: boolean;
      position: { set(x: number, y: number, z: number): void };
      lookAt(x: number, y: number, z: number): void;
      updateMatrixWorld(): void;
    }
    const hk = (
      window as unknown as {
        __hk: {
          ctx: {
            renderer: {
              render(s: unknown, c: unknown): void;
              getContext(): WebGL2RenderingContext;
            };
            scene: { getObjectByName(n: string): O | undefined };
            camera: O & { updateProjectionMatrix(): void };
          };
        };
      }
    ).__hk;
    const { renderer, scene, camera } = hk.ctx;
    // Without the preview's own table mesh, only the viewer's table occluder can hide the cube.
    const env = scene.getObjectByName('hk-preview-environment');
    const occluders = scene.getObjectByName('hk-surface-occluders');
    if (!env || !occluders) return null;
    env.visible = false;
    // Below the table, looking up at the cube on its top (0.75 m).
    camera.position.set(0.2, 0.35, 0.9);
    camera.lookAt(0, 0.8, 0);
    camera.updateMatrixWorld();
    const gl = renderer.getContext();
    const pixel = (): number[] => {
      renderer.render(scene, camera);
      const buf = new Uint8Array(4);
      // The cube's centre lies on the view axis: the middle of the drawing buffer.
      gl.readPixels(
        Math.round(gl.drawingBufferWidth / 2),
        Math.round(gl.drawingBufferHeight / 2),
        1,
        1,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        buf,
      );
      return Array.from(buf.slice(0, 3));
    };
    const hidden = pixel();
    occluders.visible = false;
    const shown = pixel();
    occluders.visible = true;
    env.visible = true;
    return { hidden, shown };
  });
  expect(read).not.toBeNull();
  if (!read) return;
  const gap = Math.hypot(...read.hidden.map((v, i) => v - (read.shown[i] ?? 0)));
  expect(
    gap,
    `with occluder ${read.hidden.join(',')}, without ${read.shown.join(',')}`,
  ).toBeGreaterThan(60);
});

test('depth: a real wall in front hides the cube, one behind it does not', async ({ page }) => {
  await page.goto('/?preview&lang=en');
  await page.locator('.hk-button--primary').click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __hk: { state(): { placed: boolean } } }).__hk.state().placed,
      ),
    )
    .toBe(true);
  // Let the orbit camera settle (it is damped) and the cube appear.
  await page.waitForTimeout(1500);

  const none = await cubePixel(page, null);
  expect(none.status).toBe('unavailable'); // the 3D view has no depth
  expect(none.occlusion).toBe(false);

  // The camera is about 1.6 m from the cube: a wall at 3 m is behind it.
  const behind = await cubePixel(page, 3);
  expect(behind.status).toBe('ok');
  expect(behind.occlusion).toBe(true);
  expect(distance(behind.rgb, none.rgb)).toBeLessThan(12);

  // A wall at 0.5 m is in front: the cube is hidden, the background shows.
  const front = await cubePixel(page, 0.5);
  expect(front.occlusion).toBe(true);
  expect(distance(front.rgb, none.rgb)).toBeGreaterThan(60);
  // Back to no depth: the cube returns.
  const again = await cubePixel(page, null);
  expect(distance(again.rgb, none.rgb)).toBeLessThan(12);
});

test('the far guard: a real wall in front of a far point blocks it, one behind it does not (PL-01, FN-030)', async ({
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
  await page.waitForTimeout(1500);
  /** Injects a wall at `wallM` (or none), waits two frames, checks a point 6 m ahead. */
  const verdict = (wallM: number | null): Promise<string> =>
    page.evaluate(async (d) => {
      interface V3 {
        x: number;
        y: number;
        z: number;
        applyMatrix4(m: unknown): V3;
      }
      const hk = (
        window as unknown as {
          __hk: {
            module(id: string): {
              inject(m: number | undefined): void;
              farCheck(p: [number, number, number]): string;
            };
            ctx: {
              camera: {
                matrixWorld: unknown;
                position: { constructor: new (...a: number[]) => V3 };
              };
            };
          };
        }
      ).__hk;
      const depth = hk.module('depth');
      depth.inject(d ?? undefined);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const Vector = hk.ctx.camera.position.constructor;
      // 6 m straight ahead of the camera, in the world.
      const p = new Vector(0, 0, -6).applyMatrix4(hk.ctx.camera.matrixWorld);
      return depth.farCheck([p.x, p.y, p.z]);
    }, wallM);

  expect(await verdict(null)).toBe('clear'); // the 3D view has no depth
  expect(await verdict(2)).toBe('blocked'); // the plain wall of FN-030, 2 m away
  expect(await verdict(8)).toBe('clear'); // a wall behind the point
  expect(await verdict(5.5)).toBe('clear'); // within depth noise of the point
  expect(await verdict(null)).toBe('clear');
});

test('depth puts the cube on the real surface it sees, and leaves it when depth agrees (TR-19, FN-025)', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/?preview&lang=en');
  await page.locator('.hk-button--primary').click();
  type Hk = {
    __hk: {
      state(): { placed: boolean };
      module(id: string): { injectFloor(y: number | undefined): void };
      simulate: { tier(t: string): void };
      events(): { type: string; data: Record<string, unknown> }[];
      ctx: {
        content: {
          updateWorldMatrix(p: boolean, c: boolean): void;
          matrixWorld: { elements: number[] };
        };
      };
    };
  };
  await expect
    .poll(() => page.evaluate(() => (window as unknown as Hk).__hk.state().placed))
    .toBe(true);
  const baseY = (): Promise<number> =>
    page.evaluate(() => {
      const c = (window as unknown as Hk).__hk.ctx.content;
      c.updateWorldMatrix(true, false);
      return c.matrixWorld.elements[13] ?? Number.NaN;
    });
  const start = await baseY();

  // Depth sees the surface 8 cm above the cube's base: after three agreeing measurements
  // (about 1.5 s) the cube moves onto it, and the line says so.
  await page.evaluate((y) => {
    const hk = (window as unknown as Hk).__hk;
    hk.simulate.tier('high');
    hk.module('depth').injectFloor(y);
  }, start + 0.08);
  await expect(page.locator('.hk-line')).toHaveText(/^It moved [789] cm to match the room$/, {
    timeout: 10_000,
  });
  expect(Math.abs((await baseY()) - (start + 0.08))).toBeLessThan(0.015);

  // Depth now agrees with the base: nothing moves any more.
  await page.waitForTimeout(2500);
  const settled = await baseY();
  expect(Math.abs(settled - (start + 0.08))).toBeLessThan(0.015);
  const confirmations = await page.evaluate(() =>
    (window as unknown as Hk).__hk.events().filter((e) => e.type === 'support-confirmed'),
  );
  expect(confirmations.filter((e) => e.data.moved === true)).toHaveLength(1);

  // A surface farther than the 20 cm window is not the support: the cube stays.
  await page.evaluate(
    (y) => (window as unknown as Hk).__hk.module('depth').injectFloor(y),
    settled - 0.3,
  );
  await page.waitForTimeout(2500);
  expect(await baseY()).toBeCloseTo(settled, 3);
  await page.evaluate(() => (window as unknown as Hk).__hk.module('depth').injectFloor(undefined));
});
