import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  capabilitiesFromSession,
  deviceTier,
  evaluateRequirements,
  hasCapability,
  previewCapabilities,
  XR_FEATURE,
  xrFeaturesFor,
  type Capabilities,
} from './capabilities.ts';
import { orientationKind } from './platform/device.ts';
import { CAPABILITIES, type Capability } from './config.ts';

const capability = fc.constantFrom(...CAPABILITIES);
const capList = fc.uniqueArray(capability, { maxLength: CAPABILITIES.length });

const arCaps = (features: string[]): Capabilities =>
  capabilitiesFromSession({
    platform: 'webxr',
    enabledFeatures: features,
    geolocation: true,
    orientation: 'absolute',
  });

describe('xrFeaturesFor (P2)', () => {
  it('requests each WebXR feature once and never non-XR capabilities', () => {
    fc.assert(
      fc.property(capList, capList, (required, optional) => {
        const features = xrFeaturesFor({ required, optional });
        expect(new Set(features).size).toBe(features.length);
        expect(features).not.toContain('geolocation');
        expect(features).not.toContain('orientation');
        for (const c of [...required, ...optional]) {
          const f = XR_FEATURE[c];
          if (f) expect(features).toContain(f);
        }
      }),
    );
  });

  it('always asks for DOM overlay and hit-test', () => {
    expect(xrFeaturesFor({ required: [], optional: [] })).toEqual(['dom-overlay', 'hit-test']);
  });
});

describe('capabilitiesFromSession', () => {
  it('maps granted features and depth usage', () => {
    const caps = capabilitiesFromSession({
      platform: 'webxr',
      enabledFeatures: ['hit-test', 'anchors', 'depth-sensing', 'dom-overlay'],
      depthUsage: 'cpu-optimized',
      geolocation: false,
      orientation: 'none',
    });
    expect(caps).toMatchObject({
      hitTest: true,
      anchors: true,
      planes: false,
      depth: 'cpu',
      domOverlay: true,
      light: false,
    });
  });
});

describe('evaluateRequirements (P3)', () => {
  it('runs AR if and only if every required capability is granted', () => {
    const features = fc.uniqueArray(fc.constantFrom(...Object.values(XR_FEATURE)), {
      maxLength: 7,
    });
    fc.assert(
      fc.property(
        features,
        capList,
        fc.constantFrom('preview' as const, 'none' as const),
        (granted, required, fallback) => {
          const caps = arCaps(granted);
          const result = evaluateRequirements(caps, { required, optional: [] }, fallback);
          const allPresent = required.every((c: Capability) => hasCapability(caps, c));
          expect(result.mode === 'ar').toBe(allPresent);
          if (!allPresent)
            expect(result.mode).toBe(fallback === 'preview' ? 'preview' : 'unsupported');
          expect(result.missing).toEqual(required.filter((c) => !hasCapability(caps, c)));
        },
      ),
    );
  });

  it('never reports AR in the preview, even when everything is simulated', () => {
    const caps = previewCapabilities({ geolocation: true, touch: true });
    expect(
      evaluateRequirements(caps, { required: ['hitTest', 'anchors'], optional: [] }, 'preview'),
    ).toEqual({
      mode: 'preview',
      missing: [],
    });
  });
});

describe('deviceTier (P8)', () => {
  it('is monotonic: a higher loop cost never raises the tier', () => {
    const rank = { low: 0, medium: 1, high: 2 } as const;
    fc.assert(
      fc.property(
        fc.option(fc.integer({ min: 1, max: 16 }), { nil: undefined }),
        fc.option(fc.integer({ min: 1, max: 16 }), { nil: undefined }),
        fc.boolean(),
        fc.float({ min: 0, max: 200, noNaN: true }),
        fc.float({ min: 0, max: 200, noNaN: true }),
        (memoryGB, cores, depth, a, b) => {
          const caps = arCaps(depth ? ['depth-sensing'] : []);
          const base = { caps, ...(memoryGB ? { memoryGB } : {}), ...(cores ? { cores } : {}) };
          const [lo, hi] = a <= b ? [a, b] : [b, a];
          expect(rank[deviceTier({ ...base, loopP90Ms: hi })]).toBeLessThanOrEqual(
            rank[deviceTier({ ...base, loopP90Ms: lo })],
          );
        },
      ),
    );
  });

  it('classifies typical phones', () => {
    expect(deviceTier({ caps: arCaps(['depth-sensing']), memoryGB: 8, cores: 8 })).toBe('high');
    expect(deviceTier({ caps: arCaps([]), memoryGB: 8, cores: 8 })).toBe('medium');
    expect(deviceTier({ caps: arCaps(['depth-sensing']), memoryGB: 2, cores: 8 })).toBe('low');
    expect(
      deviceTier({ caps: arCaps(['depth-sensing']), memoryGB: 8, cores: 8, loopP90Ms: 50 }),
    ).toBe('low');
  });
});

describe('orientation capability from the sensor APIs (sensors.md)', () => {
  const none = {
    deviceOrientation: false,
    absoluteOrientationEvent: false,
    deviceMotion: false,
    genericSensors: [] as string[],
    vibration: false,
    geolocation: false,
    battery: false,
    pressure: false,
    wakeLock: false,
  };
  it('is absolute with a compass-referenced source, relative with plain events, else none', () => {
    expect(orientationKind(none)).toBe('none');
    expect(orientationKind({ ...none, deviceOrientation: true })).toBe('relative');
    expect(orientationKind({ ...none, genericSensors: ['RelativeOrientationSensor'] })).toBe(
      'relative',
    );
    expect(
      orientationKind({ ...none, deviceOrientation: true, absoluteOrientationEvent: true }),
    ).toBe('absolute');
    expect(orientationKind({ ...none, genericSensors: ['AbsoluteOrientationSensor'] })).toBe(
      'absolute',
    );
  });
});
