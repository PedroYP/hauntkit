/**
 * Pure helpers for adb: argument builders, shell quoting and parsers.
 * Nothing here spawns a process.
 */

export const CHROME_PACKAGE = 'com.android.chrome';
export const CHROME_COMPONENT = 'com.android.chrome/com.google.android.apps.chrome.Main';
export const DEVTOOLS_SOCKET = 'localabstract:chrome_devtools_remote';
export const DEVTOOLS_PORT = 9222;

/** Quotes a string for a POSIX shell (the phone's /system/bin/sh). */
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/** Prefixes adb arguments with the device serial when one is given. */
export function withSerial(serial: string | undefined, args: readonly string[]): string[] {
  return serial ? ['-s', serial, ...args] : [...args];
}

/**
 * Device shell command that opens a URL in Chrome. Only http(s) URLs are
 * accepted; the URL is quoted because `&` would split the command (FN-003).
 */
export function buildOpenUrl(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Not a valid URL: ${url}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Only http and https URLs can be opened (got ${parsed.protocol})`);
  }
  return `am start -W -a android.intent.action.VIEW -d ${shellQuote(parsed.toString())} -n ${CHROME_COMPONENT}`;
}

/** Local port to reverse for a URL served by this machine, if any. */
export function localPort(url: string): number | undefined {
  try {
    const u = new URL(url);
    if (u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') return undefined;
    if (u.port !== '') return Number(u.port);
    return u.protocol === 'https:' ? 443 : 80;
  } catch {
    return undefined;
  }
}

export interface Focus {
  /** Window title as dumpsys reports it, e.g. "com.android.chrome/...Main" or "NotificationShade". */
  window: string;
  package?: string;
}

/** Parses `dumpsys window` for the window that has focus. */
export function parseFocus(dumpsysWindow: string): Focus | undefined {
  const match = /mCurrentFocus=Window\{\S+ u\d+ ([^}\s]+)\}/.exec(dumpsysWindow);
  if (!match?.[1]) return undefined;
  const window = match[1];
  const slash = window.indexOf('/');
  return slash > 0 ? { window, package: window.slice(0, slash) } : { window };
}

export function isChromeForeground(focus: Focus | undefined): boolean {
  return focus?.package === CHROME_PACKAGE;
}

export interface Battery {
  levelPercent?: number;
  /** Battery temperature in °C. */
  temperatureC?: number;
  status?: 'charging' | 'discharging' | 'not-charging' | 'full' | 'unknown';
  plugged: boolean;
}

const BATTERY_STATUS: Record<string, Battery['status']> = {
  '1': 'unknown',
  '2': 'charging',
  '3': 'discharging',
  '4': 'not-charging',
  '5': 'full',
};

export function parseBattery(dumpsys: string): Battery {
  const field = (name: string): string | undefined =>
    new RegExp(`^\\s*${name}:\\s*(.+)$`, 'm').exec(dumpsys)?.[1]?.trim();
  const level = Number(field('level'));
  const temp = Number(field('temperature'));
  const status = field('status');
  const plugged = ['AC powered', 'USB powered', 'Wireless powered'].some(
    (n) => field(n) === 'true',
  );
  const out: Battery = { plugged };
  if (Number.isFinite(level)) out.levelPercent = level;
  if (Number.isFinite(temp)) out.temperatureC = temp / 10;
  const s = status ? BATTERY_STATUS[status] : undefined;
  if (s) out.status = s;
  return out;
}

export interface Thermal {
  /** 0 none, 1 light, 2 moderate, 3 severe, 4 critical, 5 emergency, 6 shutdown. */
  status?: number;
  temperatures: { name: string; type: number; valueC: number }[];
}

const TEMPERATURE = /Temperature\{mValue=([-\d.]+), mType=(-?\d+), mName=([^,]+), mStatus=-?\d+\}/g;

export function parseThermal(dumpsys: string): Thermal {
  const status = /Thermal Status:\s*(\d+)/.exec(dumpsys)?.[1];
  const marker = dumpsys.indexOf('Current temperatures from HAL');
  const section = marker >= 0 ? dumpsys.slice(marker) : dumpsys;
  const seen = new Set<string>();
  const temperatures: Thermal['temperatures'] = [];
  for (const m of section.matchAll(TEMPERATURE)) {
    const name = (m[3] ?? '').trim();
    if (seen.has(name)) continue;
    seen.add(name);
    temperatures.push({ name, type: Number(m[2]), valueC: Number(m[1]) });
  }
  return { ...(status !== undefined ? { status: Number(status) } : {}), temperatures };
}

export const THERMAL_STATUS_NAMES = [
  'none',
  'light',
  'moderate',
  'severe',
  'critical',
  'emergency',
  'shutdown',
];

/** Keeps the log lines that match the filter, newest last, at most `limit`. */
export function filterLog(text: string, filter: RegExp, limit: number): string[] {
  return text
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '' && filter.test(line))
    .slice(-limit);
}
