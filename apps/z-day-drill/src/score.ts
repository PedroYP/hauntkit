/** The drill's timing and the best time kept on this device. Pure except for storage. */

const KEY = 'hk.z-day-drill.best';

export const DRILL = {
  /** Within this distance of a danger mark (metres, on the floor) you are in its zone. */
  dangerM: 1.0,
  /** Within this distance of a safe spot you are in it. */
  safeM: 0.8,
  /**
   * While it shakes you only move to shelter a few steps away (do not run to other rooms,
   * earthquakecountry.org/dropcoverholdon): farther safe spots do not count.
   */
  safeNearM: 3,
  /** Drop, cover and hold on for this long in a safe spot while it shakes. */
  holdS: 5,
  /** Within this distance of an escape point it counts as passed. */
  routeM: 0.8,
  /** Radius of the evacuation zone's gold ring; within `zoneM` of its centre you made it. */
  zoneRadiusM: 0.6,
  zoneM: 0.9,
  /** The time to get out: a base, plus some per metre of the way, within limits. */
  baseS: 10,
  perMetreS: 4,
  minS: 15,
  maxS: 90,
  /** Zombies per danger mark. */
  zombiesPerDanger: 3,
} as const;

/** Seconds allowed to walk a way this long (metres), without the time to hold on. */
export function timeAllowedS(wayM: number): number {
  const s = DRILL.baseS + DRILL.perMetreS * Math.max(0, wayM);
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
