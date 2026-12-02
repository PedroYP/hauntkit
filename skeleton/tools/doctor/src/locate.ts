/**
 * Finds tool executables on PATH or in their usual install folders.
 * The file system and environment are injected so the search is testable.
 */
import { compareVersions, parseVersion } from './parsers.ts';

export interface HostFs {
  exists(path: string): boolean;
  /** Names of the entries of a directory; empty when it does not exist. */
  list(path: string): string[];
}

export interface Host {
  platform: NodeJS.Platform;
  env: Record<string, string | undefined>;
  fs: HostFs;
  homedir: string;
}

export type ToolName =
  'adb' | 'blender' | 'nvidia-smi' | 'ffmpeg' | 'scrcpy' | 'git' | 'uv' | 'python';

function join(host: Host, ...parts: string[]): string {
  const sep = host.platform === 'win32' ? '\\' : '/';
  return parts
    .filter((p) => p !== '')
    .map((p, i) => (i === 0 ? p.replace(/[\\/]+$/, '') : p.replace(/^[\\/]+|[\\/]+$/g, '')))
    .join(sep);
}

/** Searches PATH (with PATHEXT on Windows). */
export function which(host: Host, command: string): string | undefined {
  const pathValue = host.env.PATH ?? host.env.Path ?? '';
  const dirs = pathValue.split(host.platform === 'win32' ? ';' : ':').filter((d) => d !== '');
  const exts =
    host.platform === 'win32'
      ? (host.env.PATHEXT ?? '.EXE;.CMD;.BAT;.COM').split(';').map((e) => e.toLowerCase())
      : [''];
  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = join(host, dir, command + ext);
      if (host.fs.exists(candidate)) return candidate;
    }
  }
  return undefined;
}

/** Picks the entry with the highest version number in its name, e.g. "Blender 5.3". */
function newestByVersion(names: string[]): string | undefined {
  return [...names]
    .filter((n) => parseVersion(n) !== undefined)
    .sort((a, b) => compareVersions(parseVersion(b) ?? '0', parseVersion(a) ?? '0'))[0];
}

/** Well-known install locations when a tool is not on PATH. */
export function knownLocations(host: Host, tool: ToolName): string[] {
  const { env, platform } = host;
  const out: string[] = [];
  const win = platform === 'win32';
  const exe = win ? '.exe' : '';
  switch (tool) {
    case 'adb': {
      for (const sdk of [env.ANDROID_HOME, env.ANDROID_SDK_ROOT]) {
        if (sdk) out.push(join(host, sdk, 'platform-tools', `adb${exe}`));
      }
      if (win && env.LOCALAPPDATA)
        out.push(join(host, env.LOCALAPPDATA, 'Android', 'Sdk', 'platform-tools', 'adb.exe'));
      if (platform === 'darwin')
        out.push(join(host, host.homedir, 'Library', 'Android', 'sdk', 'platform-tools', 'adb'));
      if (platform === 'linux')
        out.push(join(host, host.homedir, 'Android', 'Sdk', 'platform-tools', 'adb'));
      break;
    }
    case 'blender': {
      if (env.BLENDER_EXE) out.push(env.BLENDER_EXE);
      if (win) {
        for (const root of [env.ProgramFiles, env['ProgramFiles(x86)']]) {
          if (!root) continue;
          const base = join(host, root, 'Blender Foundation');
          const newest = newestByVersion(host.fs.list(base));
          if (newest) out.push(join(host, base, newest, 'blender.exe'));
        }
      }
      if (platform === 'darwin') out.push('/Applications/Blender.app/Contents/MacOS/Blender');
      if (platform === 'linux') out.push('/usr/bin/blender', '/snap/bin/blender');
      break;
    }
    case 'nvidia-smi': {
      if (win) {
        if (env.SystemRoot) out.push(join(host, env.SystemRoot, 'System32', 'nvidia-smi.exe'));
        if (env.ProgramFiles)
          out.push(join(host, env.ProgramFiles, 'NVIDIA Corporation', 'NVSMI', 'nvidia-smi.exe'));
      } else {
        out.push('/usr/bin/nvidia-smi');
      }
      break;
    }
    case 'ffmpeg':
    case 'scrcpy': {
      // winget installs portable packages under %LOCALAPPDATA%\Microsoft\WinGet\Packages\<id>\...
      if (win && env.LOCALAPPDATA) {
        const packages = join(host, env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Packages');
        const prefix = tool === 'ffmpeg' ? 'gyan.ffmpeg' : 'genymobile.scrcpy';
        for (const pkg of host.fs
          .list(packages)
          .filter((n) => n.toLowerCase().startsWith(prefix))) {
          const pkgDir = join(host, packages, pkg);
          for (const inner of host.fs.list(pkgDir)) {
            out.push(join(host, pkgDir, inner, 'bin', `${tool}.exe`));
            out.push(join(host, pkgDir, inner, `${tool}.exe`));
          }
        }
      }
      break;
    }
    case 'uv': {
      out.push(join(host, host.homedir, '.local', 'bin', `uv${exe}`));
      break;
    }
    case 'git':
    case 'python':
      break;
  }
  return out;
}

/** PATH first, then the known locations. */
export function locate(host: Host, tool: ToolName): string | undefined {
  const onPath = which(host, tool);
  if (onPath) return onPath;
  return knownLocations(host, tool).find((p) => host.fs.exists(p));
}
