import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Probe } from './report.ts';
import { evaluate, exitCode, formatBrief, MIN_GPU_SHAPE_MIB } from './report.ts';

const base: Probe = { node: '26.14.0', depsInstalled: true, git: '2.48.1', gpus: [] };

describe('evaluate', () => {
  it('reports only the in-browser drawing tier on a bare machine', () => {
    const report = evaluate(base);
    expect(report.tiers.drawing).toMatchObject({
      instant: true,
      studioCpu: false,
      studioGpu: false,
    });
    expect(report.tiers.deviceTesting).toBe('unavailable');
  });

  it('enables every tier with Blender, an 8 GB NVIDIA GPU, uv, a phone and ffmpeg', () => {
    const report = evaluate({
      ...base,
      adb: { path: 'adb', devices: [{ serial: 'X', state: 'device', model: '21091116UG' }] },
      phone: {
        serial: 'X',
        model: '21091116UG',
        android: '12',
        arcore: '1.57.0',
        chrome: '151.0.1',
      },
      ffmpeg: '8.0.1',
      blender: { path: 'blender', version: '5.3.0' },
      gpus: [{ name: 'NVIDIA GeForce RTX 4060 Laptop GPU', memoryMiB: 8188, driver: '566.14' }],
      uv: '0.9.0',
    });
    expect(report.tiers.deviceTesting).toBe('ready');
    expect(report.tiers.drawing).toMatchObject({ studioCpu: true, studioGpu: true });
    expect(report.checks.find((c) => c.id === 'phone')?.detail).toBe('21091116UG, Android 12');
  });

  it('asks to accept the USB debugging prompt for an unauthorized phone', () => {
    const report = evaluate({
      ...base,
      adb: { path: 'adb', devices: [{ serial: 'X', state: 'unauthorized' }] },
    });
    const phone = report.checks.find((c) => c.id === 'phone');
    expect(phone?.status).toBe('warn');
    expect(phone?.hint).toMatch(/Allow USB debugging/);
    expect(report.tiers.deviceTesting).toBe('unavailable');
  });

  it('warns about an old Chrome on the phone', () => {
    const report = evaluate({
      ...base,
      adb: { path: 'adb', devices: [{ serial: 'X', state: 'device' }] },
      phone: { serial: 'X', chrome: '99.0.1' },
    });
    expect(report.checks.find((c) => c.id === 'chrome')?.status).toBe('warn');
  });

  it('GPU tier requires Blender and enough VRAM (property)', () => {
    fc.assert(
      fc.property(
        fc.nat({ max: 32_768 }),
        fc.boolean(),
        fc.boolean(),
        (vram, hasBlender, hasUv) => {
          const report = evaluate({
            ...base,
            gpus: [{ name: 'GPU', memoryMiB: vram, driver: '1' }],
            ...(hasBlender ? { blender: { path: 'b', version: '5.3.0' } } : {}),
            ...(hasUv ? { uv: '0.9.0' } : {}),
          });
          expect(report.tiers.drawing.studioGpu).toBe(
            hasBlender && hasUv && vram >= MIN_GPU_SHAPE_MIB,
          );
          expect(report.tiers.drawing.instant).toBe(true);
        },
      ),
    );
  });

  it('strict mode fails only on required checks', () => {
    expect(exitCode(evaluate(base), true)).toBe(0);
    expect(exitCode(evaluate({ ...base, depsInstalled: false }), true)).toBe(1);
    expect(exitCode(evaluate({ ...base, depsInstalled: false }), false)).toBe(0);
  });

  it('brief summary lists failures with their hint', () => {
    const text = formatBrief(evaluate({ ...base, depsInstalled: false }));
    expect(text).toMatch(/FAIL: npm dependencies/);
    expect(text).toMatch(/npm install/);
    expect(text).toMatch(/Drawing-to-3D tiers: instant \(browser\)/);
  });
});
