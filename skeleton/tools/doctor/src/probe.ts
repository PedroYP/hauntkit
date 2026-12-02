/**
 * Runs the external tools and collects a Probe. Each command has a timeout and
 * a failure never aborts the whole run: a tool that cannot run counts as missing.
 */
import { execFile } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Host } from './locate.ts';
import { locate } from './locate.ts';
import {
  parseAdbDevices,
  parseBlenderVersion,
  parseFfmpegVersion,
  parseGetprop,
  parseGitVersion,
  parseNvidiaSmi,
  parsePackageVersionName,
  parseVersion,
} from './parsers.ts';
import type { PhoneInfo, Probe } from './report.ts';

const COMMAND_TIMEOUT_MS = 20_000;

interface RunResult {
  ok: boolean;
  stdout: string;
}

function run(file: string, args: string[], timeoutMs = COMMAND_TIMEOUT_MS): Promise<RunResult> {
  return new Promise((resolve) => {
    execFile(
      file,
      args,
      { timeout: timeoutMs, windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
      (error, stdout, stderr) => {
        const text = `${stdout ?? ''}${stderr ?? ''}`;
        resolve({ ok: error === null, stdout: text });
      },
    );
  });
}

export function realHost(): Host {
  return {
    platform: process.platform,
    env: process.env,
    homedir: homedir(),
    fs: {
      exists: (p) => existsSync(p),
      list: (p) => {
        try {
          return readdirSync(p);
        } catch {
          return [];
        }
      },
    },
  };
}

async function probePhone(
  adb: string,
  serial: string,
  model: string | undefined,
): Promise<PhoneInfo> {
  const shell = (cmd: string[]) => run(adb, ['-s', serial, 'shell', ...cmd]);
  const [android, arcore, chrome] = await Promise.all([
    shell(['getprop', 'ro.build.version.release']),
    shell(['dumpsys', 'package', 'com.google.ar.core']),
    shell(['dumpsys', 'package', 'com.android.chrome']),
  ]);
  const info: PhoneInfo = { serial };
  if (model) info.model = model;
  const androidVersion = android.ok ? parseGetprop(android.stdout) : undefined;
  if (androidVersion) info.android = androidVersion;
  const arcoreVersion = arcore.ok ? parsePackageVersionName(arcore.stdout) : undefined;
  if (arcoreVersion) info.arcore = arcoreVersion;
  const chromeVersion = chrome.ok ? parsePackageVersionName(chrome.stdout) : undefined;
  if (chromeVersion) info.chrome = chromeVersion;
  return info;
}

export interface ProbeOptions {
  /** Repository root, used to check that dependencies are installed. */
  root: string;
  /** Skip the phone details (faster session start). */
  skipPhoneDetails?: boolean;
}

export async function collectProbe(host: Host, options: ProbeOptions): Promise<Probe> {
  const probe: Probe = {
    node: process.versions.node,
    depsInstalled: host.fs.exists(join(options.root, 'node_modules')),
    gpus: [],
  };

  const paths = {
    git: locate(host, 'git'),
    adb: locate(host, 'adb'),
    ffmpeg: locate(host, 'ffmpeg'),
    scrcpy: locate(host, 'scrcpy'),
    blender: locate(host, 'blender'),
    nvidia: locate(host, 'nvidia-smi'),
    uv: locate(host, 'uv'),
  };

  const tasks: Promise<void>[] = [];

  if (paths.git) {
    const git = paths.git;
    tasks.push(
      run(git, ['--version']).then((r) => {
        const v = r.ok ? parseGitVersion(r.stdout) : undefined;
        if (v) probe.git = v;
      }),
    );
  }
  if (paths.ffmpeg) {
    const ffmpeg = paths.ffmpeg;
    tasks.push(
      run(ffmpeg, ['-version']).then((r) => {
        const v = r.ok ? parseFfmpegVersion(r.stdout) : undefined;
        if (v) probe.ffmpeg = v;
      }),
    );
  }
  if (paths.scrcpy) {
    const scrcpy = paths.scrcpy;
    tasks.push(
      run(scrcpy, ['--version']).then((r) => {
        const v = r.ok ? parseVersion(r.stdout) : undefined;
        if (v) probe.scrcpy = v;
      }),
    );
  }
  if (paths.blender) {
    const blender = paths.blender;
    tasks.push(
      run(blender, ['--version'], 40_000).then((r) => {
        const v = parseBlenderVersion(r.stdout);
        if (v) probe.blender = { path: blender, version: v };
      }),
    );
  }
  if (paths.nvidia) {
    const nvidia = paths.nvidia;
    tasks.push(
      run(nvidia, [
        '--query-gpu=name,memory.total,driver_version',
        '--format=csv,noheader,nounits',
      ]).then((r) => {
        if (r.ok) probe.gpus = parseNvidiaSmi(r.stdout);
      }),
    );
  }
  if (paths.uv) {
    const uv = paths.uv;
    tasks.push(
      run(uv, ['--version']).then((r) => {
        const v = r.ok ? parseVersion(r.stdout) : undefined;
        if (v) probe.uv = v;
      }),
    );
  }
  if (paths.adb) {
    const adb = paths.adb;
    tasks.push(
      run(adb, ['devices', '-l']).then(async (r) => {
        const devices = r.ok ? parseAdbDevices(r.stdout) : [];
        probe.adb = { path: adb, devices };
        const phone = devices.find((d) => d.state === 'device');
        if (phone && !options.skipPhoneDetails) {
          probe.phone = await probePhone(adb, phone.serial, phone.model);
        } else if (phone) {
          probe.phone = { serial: phone.serial, ...(phone.model ? { model: phone.model } : {}) };
        }
      }),
    );
  }

  await Promise.all(tasks);
  return probe;
}
