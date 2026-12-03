/**
 * Session folders: every screenshot, recording, telemetry file and contact
 * sheet of a test session lives in sessions/<timestamp>-<label>/ (git-ignored).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

export function sanitizeLabel(label: string): string {
  const clean = label
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return clean === '' ? 'session' : clean;
}

/** `2026-12-02T16-40-05` in local time: sortable and valid on every file system. */
export function timestamp(date: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}T${p(date.getHours())}-${p(date.getMinutes())}-${p(date.getSeconds())}`;
}

export function sessionDirName(label: string, date: Date): string {
  return `${timestamp(date)}-${sanitizeLabel(label)}`;
}

export function ensureSessionDir(root: string, label: string, date = new Date()): string {
  const dir = join(root, 'sessions', sessionDirName(label, date));
  mkdirSync(dir, { recursive: true });
  return dir;
}
