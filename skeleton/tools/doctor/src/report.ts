/**
 * Turns raw probe results into checks and capability tiers.
 * Pure: no process or file access, so every rule is unit-tested.
 */
import type { AdbDevice, NvidiaGpu } from './parsers.ts';
import { compareVersions } from './parsers.ts';

/** Native TypeScript type stripping without a flag; also required by the AR emulator's dependencies. */
export const MIN_NODE = '22.18.0';
/** Oldest Blender the Studio scripts target (glTF exporter with the options we use). */
export const MIN_BLENDER = '4.2';
/** Local image-to-shape models need about 6 GB of VRAM for shape only (no texture). */
export const MIN_GPU_SHAPE_MIB = 6 * 1024 - 256;
/** Chrome versions older than this lack parts of the WebXR AR module set we request. */
export const MIN_CHROME_MAJOR = 120;

export type Status = 'ok' | 'warn' | 'missing' | 'fail';

export interface Check {
  id: string;
  label: string;
  status: Status;
  detail: string;
  /** What to do about it; only for non-ok checks. */
  hint?: string;
  /** Required checks fail the strict mode. */
  required: boolean;
}

export interface PhoneInfo {
  serial: string;
  model?: string;
  android?: string;
  arcore?: string;
  chrome?: string;
}

export interface Probe {
  node: string;
  depsInstalled: boolean;
  git?: string;
  adb?: { path: string; devices: AdbDevice[] };
  phone?: PhoneInfo;
  ffmpeg?: string;
  scrcpy?: string;
  blender?: { path: string; version: string };
  gpus: NvidiaGpu[];
  uv?: string;
  python?: string;
}

export type DeviceTier = 'ready' | 'partial' | 'unavailable';

export interface Tiers {
  /** Testing on a phone: adb + an authorized phone + ffmpeg for contact sheets. */
  deviceTesting: DeviceTier;
  drawing: {
    /** Drawing to 3D in the browser: always available. */
    instant: true;
    /** Studio pipeline with Blender on the CPU. */
    studioCpu: boolean;
    /** Studio pipeline with a local image-to-shape model on an NVIDIA GPU. */
    studioGpu: boolean;
    reason: string;
  };
}

export interface Report {
  checks: Check[];
  tiers: Tiers;
}

function chromeMajor(version: string | undefined): number | undefined {
  if (!version) return undefined;
  const major = Number.parseInt(version.split('.')[0] ?? '', 10);
  return Number.isFinite(major) ? major : undefined;
}

export function evaluate(probe: Probe): Report {
  const checks: Check[] = [];
  const add = (check: Check): void => {
    checks.push(check);
  };

  // Core
  const nodeOk = compareVersions(probe.node, MIN_NODE) >= 0;
  add({
    id: 'node',
    label: 'Node.js',
    status: nodeOk ? 'ok' : 'fail',
    detail: probe.node,
    required: true,
    ...(nodeOk ? {} : { hint: `Install Node.js ${MIN_NODE} or newer (https://nodejs.org).` }),
  });
  add({
    id: 'deps',
    label: 'npm dependencies',
    status: probe.depsInstalled ? 'ok' : 'fail',
    detail: probe.depsInstalled ? 'installed' : 'node_modules not found',
    required: true,
    ...(probe.depsInstalled ? {} : { hint: 'Run "npm install" at the repository root.' }),
  });
  add({
    id: 'git',
    label: 'git',
    status: probe.git ? 'ok' : 'fail',
    detail: probe.git ?? 'not found',
    required: true,
    ...(probe.git ? {} : { hint: 'Install git (https://git-scm.com).' }),
  });

  // Phone testing
  const authorized = probe.adb?.devices.filter((d) => d.state === 'device') ?? [];
  const unauthorized = probe.adb?.devices.filter((d) => d.state === 'unauthorized') ?? [];
  if (!probe.adb) {
    add({
      id: 'adb',
      label: 'adb (Android platform tools)',
      status: 'missing',
      detail: 'not found',
      required: false,
      hint: 'Install the Android SDK Platform-Tools and add them to PATH, or set ANDROID_HOME.',
    });
  } else {
    add({
      id: 'adb',
      label: 'adb (Android platform tools)',
      status: 'ok',
      detail: probe.adb.path,
      required: false,
    });
  }
  if (probe.adb) {
    if (authorized.length > 0) {
      const phone = probe.phone;
      const label = phone?.model ?? authorized[0]?.model ?? authorized[0]?.serial ?? 'phone';
      add({
        id: 'phone',
        label: 'Phone over USB',
        status: 'ok',
        detail: `${label}${phone?.android ? `, Android ${phone.android}` : ''}`,
        required: false,
      });
    } else if (unauthorized.length > 0) {
      add({
        id: 'phone',
        label: 'Phone over USB',
        status: 'warn',
        detail: 'connected but not authorized',
        required: false,
        hint: 'Unlock the phone and accept the "Allow USB debugging?" prompt.',
      });
    } else {
      add({
        id: 'phone',
        label: 'Phone over USB',
        status: 'missing',
        detail: 'no device',
        required: false,
        hint: 'Connect the phone with a data cable and enable USB debugging (skill: device-test-session).',
      });
    }
  }
  if (probe.phone) {
    add({
      id: 'arcore',
      label: 'Google Play Services for AR',
      status: probe.phone.arcore ? 'ok' : 'warn',
      detail: probe.phone.arcore ?? 'not installed',
      required: false,
      ...(probe.phone.arcore
        ? {}
        : { hint: 'Install or update "Google Play Services for AR" from the Play Store.' }),
    });
    const major = chromeMajor(probe.phone.chrome);
    const chromeOk = major !== undefined && major >= MIN_CHROME_MAJOR;
    add({
      id: 'chrome',
      label: 'Chrome on the phone',
      status: chromeOk ? 'ok' : 'warn',
      detail: probe.phone.chrome ?? 'not found',
      required: false,
      ...(chromeOk ? {} : { hint: `Update Chrome on the phone to ${MIN_CHROME_MAJOR} or newer.` }),
    });
  }
  add({
    id: 'ffmpeg',
    label: 'ffmpeg (contact sheets)',
    status: probe.ffmpeg ? 'ok' : 'missing',
    detail: probe.ffmpeg ?? 'not found',
    required: false,
    ...(probe.ffmpeg ? {} : { hint: 'Install ffmpeg (Windows: winget install Gyan.FFmpeg).' }),
  });
  add({
    id: 'scrcpy',
    label: 'scrcpy (screen mirroring, optional)',
    status: probe.scrcpy ? 'ok' : 'missing',
    detail: probe.scrcpy ?? 'not found',
    required: false,
    ...(probe.scrcpy
      ? {}
      : {
          hint: 'Optional: install scrcpy to mirror the phone (winget install Genymobile.scrcpy).',
        }),
  });

  // Studio tiers
  const blenderOk =
    probe.blender !== undefined && compareVersions(probe.blender.version, MIN_BLENDER) >= 0;
  add({
    id: 'blender',
    label: 'Blender (Studio pipeline)',
    status: probe.blender ? (blenderOk ? 'ok' : 'warn') : 'missing',
    detail: probe.blender ? `${probe.blender.version} at ${probe.blender.path}` : 'not found',
    required: false,
    ...(blenderOk
      ? {}
      : {
          hint: `Install Blender ${MIN_BLENDER}+ (winget install BlenderFoundation.Blender) or set BLENDER_EXE.`,
        }),
  });
  const bestGpu = [...probe.gpus].sort((a, b) => b.memoryMiB - a.memoryMiB)[0];
  const gpuOk = bestGpu !== undefined && bestGpu.memoryMiB >= MIN_GPU_SHAPE_MIB;
  add({
    id: 'gpu',
    label: 'NVIDIA GPU (local shape model)',
    status: bestGpu ? (gpuOk ? 'ok' : 'warn') : 'missing',
    detail: bestGpu
      ? `${bestGpu.name}, ${Math.round(bestGpu.memoryMiB / 1024)} GB VRAM`
      : 'none detected',
    required: false,
    ...(gpuOk
      ? {}
      : {
          hint: 'Optional: a local image-to-shape model needs an NVIDIA GPU with about 6 GB of VRAM.',
        }),
  });
  add({
    id: 'uv',
    label: 'uv (Python tool runner)',
    status: probe.uv ? 'ok' : 'missing',
    detail: probe.uv ?? 'not found',
    required: false,
    ...(probe.uv
      ? {}
      : {
          hint: 'Optional: needed for the GPU model server and the Blender MCP (winget install astral-sh.uv).',
        }),
  });

  const deviceTesting: DeviceTier =
    probe.adb && authorized.length > 0 ? (probe.ffmpeg ? 'ready' : 'partial') : 'unavailable';

  const studioGpu = blenderOk && gpuOk && probe.uv !== undefined;
  let reason: string;
  if (studioGpu)
    reason = 'Blender, an NVIDIA GPU and uv found: all three drawing tiers are available.';
  else if (blenderOk && gpuOk) reason = 'GPU tier needs uv to run the model server.';
  else if (blenderOk)
    reason = 'Blender found; the GPU tier needs an NVIDIA GPU with about 6 GB of VRAM.';
  else reason = 'Only the in-browser tier is available; install Blender for the Studio pipeline.';

  return {
    checks,
    tiers: { deviceTesting, drawing: { instant: true, studioCpu: blenderOk, studioGpu, reason } },
  };
}

const ICON: Record<Status, string> = { ok: '[ok]', warn: '[!!]', missing: '[--]', fail: '[XX]' };

/** Full human-readable report. */
export function formatFull(report: Report): string {
  const lines: string[] = ['HauntKit doctor', ''];
  for (const c of report.checks) {
    lines.push(`${ICON[c.status]} ${c.label}: ${c.detail}`);
    if (c.hint) lines.push(`      -> ${c.hint}`);
  }
  lines.push('', ...formatTiers(report.tiers));
  return lines.join('\n');
}

function formatTiers(tiers: Tiers): string[] {
  const d = tiers.drawing;
  const drawing = [
    'instant (browser)',
    d.studioCpu ? 'studio-cpu (Blender)' : '',
    d.studioGpu ? 'studio-gpu (NVIDIA)' : '',
  ]
    .filter((t) => t !== '')
    .join(', ');
  return [
    `Phone testing: ${tiers.deviceTesting}`,
    `Drawing-to-3D tiers: ${drawing}`,
    `  ${d.reason}`,
  ];
}

/** Short summary for the session-start hook: problems first, then tiers. */
export function formatBrief(report: Report): string {
  const problems = report.checks.filter(
    (c) => c.status === 'fail' || (c.status !== 'ok' && c.id === 'phone'),
  );
  const lines = ['HauntKit environment (doctor):'];
  const ok = report.checks.filter((c) => c.status === 'ok').map((c) => `${c.label} ${c.detail}`);
  if (ok.length > 0) lines.push(`- OK: ${ok.join('; ')}`);
  for (const p of problems)
    lines.push(
      `- ${p.status.toUpperCase()}: ${p.label}: ${p.detail}${p.hint ? ` (${p.hint})` : ''}`,
    );
  lines.push(...formatTiers(report.tiers).map((l) => `- ${l.trim()}`));
  return lines.join('\n');
}

/** Strict mode fails when a required check is not ok. */
export function exitCode(report: Report, strict: boolean): number {
  if (!strict) return 0;
  return report.checks.some((c) => c.required && c.status !== 'ok') ? 1 : 0;
}
