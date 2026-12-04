/** The drill's timing and the best time kept on this device. Pure except for storage. */

const KEY = 'hk.z-day-drill.best';

export const DRILL = {
  /** Within this distance of a danger mark (metres, on the floor) you are in its zone. */
  dangerM: 1.0,
  /** Within this distance of an exit mark you are out. */
  exitM: 0.8,
  /** The time to get out: a base, plus some per metre to the nearest exit, within limits. */
  baseS: 10,
  perMetreS: 4,
  minS: 15,
  maxS: 60,
  /** Zombies per danger mark. */
  zombiesPerDanger: 3,
} as const;

/** Seconds allowed for a drill that starts this far (metres) from the nearest exit. */
export function timeAllowedS(nearestExitM: number): number {
  const s = DRILL.baseS + DRILL.perMetreS * Math.max(0, nearestExitM);
  return Math.round(Math.min(DRILL.maxS, Math.max(DRILL.minS, s)));
}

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

/** Keeps a safe drill's time when it beats the best; returns the best now. */
export function keepBest(seconds: number): number {
  const best = bestTime();
  if (best === undefined || seconds < best) {
    try {
      window.localStorage.setItem(KEY, String(Math.round(seconds * 10) / 10));
    } catch {
      // storage blocked
    }
    return seconds;
  }
  return best;
}
