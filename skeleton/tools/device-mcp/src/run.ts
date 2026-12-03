/**
 * Process helpers: every external tool runs through execFile with an argument
 * array (no local shell) and a time limit.
 */
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { locate, type Host } from '../../doctor/src/locate.ts';
import { parseAdbDevices, type AdbDevice } from '../../doctor/src/parsers.ts';
import { withSerial } from './adb.ts';

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

const host: Host = {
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

const cache = new Map<string, string>();
export function tool(name: 'adb' | 'ffmpeg'): string {
  const known = cache.get(name);
  if (known) return known;
  const path = locate(host, name);
  if (!path) {
    throw new Error(
      name === 'adb'
        ? 'adb not found. Install the Android SDK Platform-Tools (see npm run doctor).'
        : 'ffmpeg not found. Install it (Windows: winget install Gyan.FFmpeg).',
    );
  }
  cache.set(name, path);
  return path;
}

/** ffprobe ships next to ffmpeg. */
export function ffprobePath(): string {
  return tool('ffmpeg').replace(
    /ffmpeg(\.exe)?$/i,
    (_m, ext: string | undefined) => `ffprobe${ext ?? ''}`,
  );
}

export function run(file: string, args: readonly string[], timeoutMs = 20_000): Promise<RunResult> {
  return new Promise((resolve) => {
    execFile(
      file,
      args,
      { timeout: timeoutMs, windowsHide: true, maxBuffer: 32 * 1024 * 1024 },
      (error, stdout, stderr) => {
        const code = error ? (typeof error.code === 'number' ? error.code : 1) : 0;
        resolve({ code, stdout: String(stdout), stderr: String(stderr) });
      },
    );
  });
}

export function runBinary(
  file: string,
  args: readonly string[],
  timeoutMs = 20_000,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      { timeout: timeoutMs, windowsHide: true, encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
  });
}

export function spawnTool(file: string, args: readonly string[]): ChildProcess {
  return spawn(file, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
}

export async function devices(): Promise<AdbDevice[]> {
  const r = await run(tool('adb'), ['devices', '-l']);
  return parseAdbDevices(r.stdout);
}

/** ANDROID_SERIAL, else the first authorised device. */
export async function defaultSerial(): Promise<string> {
  if (process.env.ANDROID_SERIAL) return process.env.ANDROID_SERIAL;
  const list = await devices();
  const phone = list.find((d) => d.state === 'device');
  if (!phone) {
    const unauthorized = list.some((d) => d.state === 'unauthorized');
    throw new Error(
      unauthorized
        ? 'The phone is connected but not authorised: unlock it and accept "Allow USB debugging?".'
        : 'No phone found. Connect it with a data cable and enable USB debugging (skill: device-test-session).',
    );
  }
  return phone.serial;
}

export function adb(
  serial: string,
  args: readonly string[],
  timeoutMs?: number,
): Promise<RunResult> {
  return run(tool('adb'), withSerial(serial, args), timeoutMs);
}
