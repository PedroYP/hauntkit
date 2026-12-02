import { describe, expect, it } from 'vitest';
import type { Host } from './locate.ts';
import { knownLocations, locate, which } from './locate.ts';

function fakeHost(
  files: string[],
  env: Record<string, string>,
  platform: NodeJS.Platform = 'win32',
): Host {
  const set = new Set(files.map((f) => f.toLowerCase()));
  return {
    platform,
    env,
    homedir: platform === 'win32' ? 'C:\\Users\\dev' : '/home/dev',
    fs: {
      exists: (p) => set.has(p.toLowerCase()),
      list: (dir) => {
        const prefix =
          dir.toLowerCase().replace(/[\\/]+$/, '') + (platform === 'win32' ? '\\' : '/');
        const names = new Set<string>();
        for (const f of files) {
          if (f.toLowerCase().startsWith(prefix)) {
            const rest = f.slice(prefix.length);
            const name = rest.split(/[\\/]/)[0];
            if (name) names.add(name);
          }
        }
        return [...names];
      },
    },
  };
}

describe('which', () => {
  it('finds a command on PATH using PATHEXT on Windows', () => {
    const host = fakeHost(['C:\\tools\\ffmpeg.exe'], {
      PATH: 'C:\\Windows;C:\\tools',
      PATHEXT: '.COM;.EXE',
    });
    expect(which(host, 'ffmpeg')).toBe('C:\\tools\\ffmpeg.exe');
  });

  it('returns undefined when absent', () => {
    expect(which(fakeHost([], { PATH: 'C:\\tools' }), 'adb')).toBeUndefined();
  });
});

describe('locate', () => {
  it('finds adb in the default Android SDK folder when not on PATH', () => {
    const adb = 'C:\\Users\\dev\\AppData\\Local\\Android\\Sdk\\platform-tools\\adb.exe';
    const host = fakeHost([adb], {
      PATH: 'C:\\Windows',
      LOCALAPPDATA: 'C:\\Users\\dev\\AppData\\Local',
    });
    expect(locate(host, 'adb')).toBe(adb);
  });

  it('prefers the newest Blender install folder', () => {
    const host = fakeHost(
      [
        'C:\\Program Files\\Blender Foundation\\Blender 4.2\\blender.exe',
        'C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe',
        'C:\\Program Files\\Blender Foundation\\Blender 5.10\\blender.exe',
      ],
      { PATH: '', ProgramFiles: 'C:\\Program Files' },
    );
    expect(locate(host, 'blender')).toBe(
      'C:\\Program Files\\Blender Foundation\\Blender 5.10\\blender.exe',
    );
  });

  it('honours BLENDER_EXE first', () => {
    const custom = 'D:\\apps\\blender\\blender.exe';
    const host = fakeHost([custom], {
      PATH: '',
      BLENDER_EXE: custom,
      ProgramFiles: 'C:\\Program Files',
    });
    expect(knownLocations(host, 'blender')[0]).toBe(custom);
    expect(locate(host, 'blender')).toBe(custom);
  });

  it('finds ffmpeg inside a winget package folder', () => {
    const ffmpeg =
      'C:\\Users\\dev\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Source\\ffmpeg-8.0.1-full_build\\bin\\ffmpeg.exe';
    const host = fakeHost([ffmpeg], { PATH: '', LOCALAPPDATA: 'C:\\Users\\dev\\AppData\\Local' });
    expect(locate(host, 'ffmpeg')).toBe(ffmpeg);
  });

  it('uses POSIX locations on Linux', () => {
    const host = fakeHost(
      ['/home/dev/Android/Sdk/platform-tools/adb'],
      { PATH: '/usr/bin' },
      'linux',
    );
    expect(locate(host, 'adb')).toBe('/home/dev/Android/Sdk/platform-tools/adb');
  });
});
