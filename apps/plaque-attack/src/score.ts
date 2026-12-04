/** The game's clock and the best time kept on this device. Pure except for storage. */

const KEY = 'hk.plaque-attack.best';

export const GAME = {
  /** Seconds to clear all the plaque. */
  lengthS: 60,
  /** Seconds of aiming that brush one blob away. */
  scrubS: 0.9,
} as const;

/** "0:27" */
export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function bestTime(): number | undefined {
  try {
    const v = Number(window.localStorage.getItem(KEY));
    return Number.isFinite(v) && v > 0 ? v : undefined;
  } catch {
    return undefined;
  }
}

/** Keeps a won game's time when it beats the best; returns the best now. */
export function keepBest(seconds: number): number {
  const best = bestTime();
  if (best !== undefined && best <= seconds) return best;
  try {
    window.localStorage.setItem(KEY, String(Math.round(seconds * 10) / 10));
  } catch {
    // storage blocked
  }
  return seconds;
}
