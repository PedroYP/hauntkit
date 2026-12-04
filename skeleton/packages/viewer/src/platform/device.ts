/**
 * Device signals outside WebXR: screen wake lock, battery, compute pressure
 * and page visibility. Every API is optional and feature-detected; a missing
 * one simply reports nothing. This is the only file that calls them.
 *
 * - Screen Wake Lock: https://www.w3.org/TR/screen-wake-lock/ (read 2026-12-03). A lock is
 *   released when the page is hidden, so it is requested again when the page is visible.
 * - Battery Status: https://www.w3.org/TR/battery-status/ (read 2026-12-03).
 * - Compute Pressure: https://developer.mozilla.org/en-US/docs/Web/API/Compute_Pressure_API
 *   (read 2026-12-03): states nominal, fair, serious, critical.
 */
import type { Pressure } from '../quality/controller.ts';

export interface DeviceSignals {
  battery(): { level: number; charging: boolean } | undefined;
  pressure(): Pressure | undefined;
  pageVisible(): boolean;
  /** Hold the screen awake (true) or let it sleep (false). */
  holdScreen(on: boolean): void;
  screenHeld(): boolean;
  dispose(): void;
}

interface SentinelLike {
  readonly released: boolean;
  release(): Promise<void>;
  addEventListener(type: 'release', listener: () => void): void;
}
interface BatteryLike {
  readonly level: number;
  readonly charging: boolean;
  addEventListener(type: string, listener: () => void): void;
}
interface PressureRecordLike {
  readonly state: string;
}
interface PressureObserverLike {
  observe(source: string, options?: { sampleInterval?: number }): Promise<void>;
  disconnect(): void;
}
type PressureObserverCtor = new (
  callback: (records: PressureRecordLike[]) => void,
) => PressureObserverLike;

const PRESSURES: readonly Pressure[] = ['nominal', 'fair', 'serious', 'critical'];

/** Generic Sensor API classes (https://www.w3.org/TR/generic-sensor/, read 2026-12-03). */
const GENERIC_SENSORS = [
  'Accelerometer',
  'LinearAccelerationSensor',
  'GravitySensor',
  'Gyroscope',
  'AbsoluteOrientationSensor',
  'RelativeOrientationSensor',
  'Magnetometer',
  'AmbientLightSensor',
] as const;

/**
 * Which sensor and device APIs this browser exposes: feature detection only, so no
 * permission prompt and no sensor data (skeleton/docs/sensors.md says what each is
 * used for). Exposed is not the same as working: phones without a magnetometer still
 * expose the class, and some classes need a flag.
 */
export interface SensorSupport {
  deviceOrientation: boolean;
  /** `deviceorientationabsolute` (Chrome): compass-referenced orientation events. */
  absoluteOrientationEvent: boolean;
  deviceMotion: boolean;
  genericSensors: string[];
  vibration: boolean;
  geolocation: boolean;
  battery: boolean;
  pressure: boolean;
  wakeLock: boolean;
}

export function sensorSupport(): SensorSupport {
  const g = globalThis as Record<string, unknown>;
  const nav = navigator as Navigator & Record<string, unknown>;
  return {
    deviceOrientation: typeof g.DeviceOrientationEvent === 'function',
    absoluteOrientationEvent: 'ondeviceorientationabsolute' in globalThis,
    deviceMotion: typeof g.DeviceMotionEvent === 'function',
    genericSensors: GENERIC_SENSORS.filter((name) => typeof g[name] === 'function'),
    vibration: typeof nav.vibrate === 'function',
    geolocation: 'geolocation' in navigator,
    battery: typeof nav.getBattery === 'function',
    pressure: typeof g.PressureObserver === 'function',
    wakeLock: 'wakeLock' in navigator,
  };
}

/** The orientation capability: absolute (compass) when the browser offers it. */
export function orientationKind(
  s: SensorSupport = sensorSupport(),
): 'none' | 'relative' | 'absolute' {
  if (s.absoluteOrientationEvent || s.genericSensors.includes('AbsoluteOrientationSensor'))
    return 'absolute';
  return s.deviceOrientation || s.genericSensors.includes('RelativeOrientationSensor')
    ? 'relative'
    : 'none';
}

/**
 * A phone or tablet held in the hand: the primary pointer is a finger (Media Queries 4,
 * `pointer: coarse`). Only such a device is asked to turn (UI-13); a desktop window never is.
 */
export function isHandheld(): boolean {
  try {
    return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  } catch {
    return false;
  }
}

/**
 * Development builds only: counts `devicemotion` events, to measure on a phone whether
 * motion events keep arriving during an AR session and how often (FN-022 plan). It
 * reads no values. Production builds do not listen to motion at all.
 */
export function createMotionProbe(): { hz(): number; dispose(): void } {
  const times: number[] = [];
  const onMotion = (): void => {
    const now = performance.now();
    times.push(now);
    while (times.length > 0 && (times[0] ?? now) < now - 1000) times.shift();
  };
  window.addEventListener('devicemotion', onMotion);
  return {
    hz() {
      const now = performance.now();
      return times.filter((t) => t >= now - 1000).length;
    },
    dispose() {
      window.removeEventListener('devicemotion', onMotion);
    },
  };
}

export function createDeviceSignals(
  onChange: (what: 'battery' | 'pressure' | 'screen') => void = () => undefined,
): DeviceSignals {
  const nav = navigator as Navigator & {
    wakeLock?: { request(type: 'screen'): Promise<SentinelLike> };
    getBattery?: () => Promise<BatteryLike>;
  };
  let battery: { level: number; charging: boolean } | undefined;
  let pressure: Pressure | undefined;
  let wanted = false;
  let sentinel: SentinelLike | undefined;
  let requesting = false;
  let disposed = false;

  void nav
    .getBattery?.()
    .then((b) => {
      const read = (): void => {
        battery = { level: b.level, charging: b.charging };
        onChange('battery');
      };
      read();
      b.addEventListener('levelchange', read);
      b.addEventListener('chargingchange', read);
    })
    .catch(() => undefined);

  let observer: PressureObserverLike | undefined;
  const Ctor = (globalThis as { PressureObserver?: PressureObserverCtor }).PressureObserver;
  if (Ctor) {
    try {
      observer = new Ctor((records) => {
        const last = records.at(-1)?.state;
        const next = PRESSURES.find((p) => p === last);
        if (next && next !== pressure) {
          pressure = next;
          onChange('pressure');
        }
      });
      observer.observe('cpu', { sampleInterval: 2000 }).catch(() => undefined);
    } catch {
      observer = undefined;
    }
  }

  const acquire = (): void => {
    if (!wanted || sentinel || requesting || disposed || !nav.wakeLock) return;
    if (document.visibilityState !== 'visible') return;
    requesting = true;
    nav.wakeLock
      .request('screen')
      .then((s) => {
        requesting = false;
        if (!wanted || disposed) {
          void s.release();
          return;
        }
        sentinel = s;
        s.addEventListener('release', () => {
          if (sentinel === s) sentinel = undefined;
          onChange('screen');
        });
        onChange('screen');
      })
      .catch(() => {
        requesting = false;
      });
  };
  const onVisibility = (): void => acquire();
  document.addEventListener('visibilitychange', onVisibility);

  return {
    battery: () => battery,
    pressure: () => pressure,
    pageVisible: () => document.visibilityState === 'visible',
    holdScreen(on) {
      if (on === wanted) return;
      wanted = on;
      if (on) acquire();
      else if (sentinel) {
        const s = sentinel;
        sentinel = undefined;
        void s.release().catch(() => undefined);
      }
    },
    screenHeld: () => sentinel !== undefined && !sentinel.released,
    dispose() {
      disposed = true;
      wanted = false;
      document.removeEventListener('visibilitychange', onVisibility);
      observer?.disconnect();
      void sentinel?.release().catch(() => undefined);
      sentinel = undefined;
    },
  };
}
