/**
 * Pure parsers for the output of the tools the doctor runs.
 * They never throw: unknown input yields `undefined` or an empty list.
 */

export interface AdbDevice {
  serial: string;
  /** adb state: device, unauthorized, offline, no permissions, recovery, ... */
  state: string;
  model?: string;
  product?: string;
  device?: string;
  transportId?: string;
}

export interface NvidiaGpu {
  name: string;
  memoryMiB: number;
  driver: string;
}

const ADB_STATES = [
  'device',
  'unauthorized',
  'offline',
  'no permissions',
  'bootloader',
  'recovery',
  'sideload',
  'host',
  'authorizing',
  'connecting',
] as const;

/** First `major.minor[.patch]` found in the text. */
export function parseVersion(text: string): string | undefined {
  const match = /(\d+)\.(\d+)(?:\.(\d+))?/.exec(text);
  if (!match) return undefined;
  return match[3] === undefined ? `${match[1]}.${match[2]}` : `${match[1]}.${match[2]}.${match[3]}`;
}

/** Compares dotted versions numerically. Missing parts count as 0. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((p) => Number.parseInt(p, 10) || 0);
  const pb = b.split('.').map((p) => Number.parseInt(p, 10) || 0);
  const length = Math.max(pa.length, pb.length);
  for (let i = 0; i < length; i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return Math.sign(diff);
  }
  return 0;
}

/** Parses `adb devices -l`. Ignores daemon banners and blank lines. */
export function parseAdbDevices(stdout: string): AdbDevice[] {
  const devices: AdbDevice[] = [];
  const statePattern = ADB_STATES.map((s) => s.replace(' ', '\\s')).join('|');
  const line = new RegExp(`^(\\S+)\\s+(${statePattern})\\b(.*)$`);
  for (const raw of stdout.split(/\r?\n/)) {
    const text = raw.trim();
    if (text === '' || text.startsWith('*') || text.startsWith('List of devices')) continue;
    const match = line.exec(text);
    if (!match) continue;
    const device: AdbDevice = {
      serial: match[1] ?? '',
      state: (match[2] ?? '').replace(/\s+/, ' '),
    };
    const rest = match[3] ?? '';
    for (const prop of rest.matchAll(/(\w+):(\S+)/g)) {
      const key = prop[1];
      const value = prop[2] ?? '';
      if (key === 'model') device.model = value;
      else if (key === 'product') device.product = value;
      else if (key === 'device') device.device = value;
      else if (key === 'transport_id') device.transportId = value;
    }
    devices.push(device);
  }
  return devices;
}

/**
 * Parses `nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader,nounits`.
 * GPU names may contain commas in theory, so the last two fields are taken from the right.
 */
export function parseNvidiaSmi(stdout: string): NvidiaGpu[] {
  const gpus: NvidiaGpu[] = [];
  for (const raw of stdout.split(/\r?\n/)) {
    const text = raw.trim();
    if (text === '') continue;
    const parts = text.split(',').map((p) => p.trim());
    if (parts.length < 3) continue;
    const driver = parts[parts.length - 1] ?? '';
    const memoryMiB = Number.parseInt(parts[parts.length - 2] ?? '', 10);
    const name = parts.slice(0, -2).join(', ');
    if (!Number.isFinite(memoryMiB) || name === '') continue;
    gpus.push({ name, memoryMiB, driver });
  }
  return gpus;
}

/** Parses `blender --version`; Blender may print warnings before the banner. */
export function parseBlenderVersion(stdout: string): string | undefined {
  const match = /^Blender\s+(\d+\.\d+(?:\.\d+)?)/m.exec(stdout);
  return match?.[1];
}

/** Parses `ffmpeg -version`: "ffmpeg version 8.0.1-full_build-..." */
export function parseFfmpegVersion(stdout: string): string | undefined {
  const match = /ffmpeg version n?(\d+\.\d+(?:\.\d+)?)/i.exec(stdout);
  return match?.[1];
}

/** Parses `git --version`: "git version 2.48.1.windows.1" */
export function parseGitVersion(stdout: string): string | undefined {
  const match = /git version (\d+\.\d+(?:\.\d+)?)/.exec(stdout);
  return match?.[1];
}

/** First `versionName=` in `dumpsys package <pkg>` output (installed app version). */
export function parsePackageVersionName(stdout: string): string | undefined {
  const match = /versionName=(\S+)/.exec(stdout);
  return match?.[1];
}

/** `adb shell getprop <key>` returns the value plus a newline. */
export function parseGetprop(stdout: string): string | undefined {
  const value = stdout.trim();
  return value === '' ? undefined : value;
}
