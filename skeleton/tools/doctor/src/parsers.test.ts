import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  compareVersions,
  parseAdbDevices,
  parseBlenderVersion,
  parseFfmpegVersion,
  parseGitVersion,
  parseNvidiaSmi,
  parsePackageVersionName,
  parseVersion,
} from './parsers.ts';

describe('parseAdbDevices', () => {
  it('reads an authorized phone with its properties', () => {
    const out =
      'List of devices attached\r\n' +
      'ABC123XYZ              device product:pissarropro_global model:21091116UG device:pissarropro transport_id:1\r\n\r\n';
    expect(parseAdbDevices(out)).toEqual([
      {
        serial: 'ABC123XYZ',
        state: 'device',
        product: 'pissarropro_global',
        model: '21091116UG',
        device: 'pissarropro',
        transportId: '1',
      },
    ]);
  });

  it('ignores daemon banners and reads unauthorized and no-permission states', () => {
    const out = [
      '* daemon not running; starting now at tcp:5037',
      '* daemon started successfully',
      'List of devices attached',
      'SERIAL1\tunauthorized usb:1-1 transport_id:3',
      'SERIAL2\tno permissions (user in plugdev group); see [http://developer.android.com/tools/device.html]',
      '',
    ].join('\n');
    const devices = parseAdbDevices(out);
    expect(devices.map((d) => [d.serial, d.state])).toEqual([
      ['SERIAL1', 'unauthorized'],
      ['SERIAL2', 'no permissions'],
    ]);
  });

  it('returns an empty list when nothing is attached', () => {
    expect(parseAdbDevices('List of devices attached\n\n')).toEqual([]);
  });

  it('never throws on arbitrary text (property)', () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        expect(Array.isArray(parseAdbDevices(text))).toBe(true);
      }),
    );
  });

  it('round-trips generated device lines (property)', () => {
    const serial = fc.stringMatching(/^[A-Za-z0-9]{6,16}$/);
    const model = fc.stringMatching(/^[A-Za-z0-9_]{3,12}$/);
    fc.assert(
      fc.property(fc.array(fc.tuple(serial, model), { maxLength: 4 }), (rows) => {
        const text = [
          'List of devices attached',
          ...rows.map(([s, m]) => `${s}\tdevice model:${m}`),
        ].join('\n');
        const parsed = parseAdbDevices(text);
        expect(parsed.map((d) => d.serial)).toEqual(rows.map(([s]) => s));
        expect(parsed.map((d) => d.model)).toEqual(rows.map(([, m]) => m));
      }),
    );
  });
});

describe('parseNvidiaSmi', () => {
  it('reads a laptop GPU line', () => {
    expect(parseNvidiaSmi('NVIDIA GeForce RTX 4060 Laptop GPU, 8188, 566.14\r\n')).toEqual([
      { name: 'NVIDIA GeForce RTX 4060 Laptop GPU', memoryMiB: 8188, driver: '566.14' },
    ]);
  });

  it('reads several GPUs and skips malformed lines', () => {
    const out = 'GPU A, 4096, 550.1\nnot a gpu line\nGPU B, 24576, 550.1\n';
    expect(parseNvidiaSmi(out).map((g) => g.memoryMiB)).toEqual([4096, 24576]);
  });

  it('returns no GPU for error text', () => {
    expect(
      parseNvidiaSmi(
        'NVIDIA-SMI has failed because it could not communicate with the NVIDIA driver.',
      ),
    ).toEqual([]);
  });
});

describe('version parsers', () => {
  it('reads Blender even after warning lines', () => {
    expect(
      parseBlenderVersion(
        'Color management: using fallback mode\nBlender 5.3.0\n\tbuild date: 2026-11-01',
      ),
    ).toBe('5.3.0');
    expect(parseBlenderVersion('Blender 4.2\n')).toBe('4.2');
    expect(parseBlenderVersion('blender: command not found')).toBeUndefined();
  });

  it('reads ffmpeg, git and Android package versions', () => {
    expect(
      parseFfmpegVersion('ffmpeg version 8.0.1-full_build-www.gyan.dev Copyright (c) 2000-2026'),
    ).toBe('8.0.1');
    expect(parseGitVersion('git version 2.48.1.windows.1')).toBe('2.48.1');
    expect(
      parsePackageVersionName(
        '    versionCode=1\n    versionName=1.57.263040123\n    versionName=1.0',
      ),
    ).toBe('1.57.263040123');
    expect(parseVersion('uv 0.9.12 (abc 2026-11-20)')).toBe('0.9.12');
  });
});

describe('compareVersions', () => {
  const version = fc
    .array(fc.nat({ max: 999 }), { minLength: 1, maxLength: 4 })
    .map((p) => p.join('.'));

  it('is reflexive and antisymmetric (property)', () => {
    fc.assert(
      fc.property(version, version, (a, b) => {
        expect(compareVersions(a, a)).toBe(0);
        // Numeric equality: for equal versions -0 and +0 are the same answer.
        expect(compareVersions(a, b) + compareVersions(b, a)).toBe(0);
      }),
    );
  });

  it('treats missing parts as zero', () => {
    expect(compareVersions('4.2', '4.2.0')).toBe(0);
    expect(compareVersions('22.16.0', '22.12.0')).toBe(1);
    expect(compareVersions('5.10', '5.9')).toBe(1);
  });
});
