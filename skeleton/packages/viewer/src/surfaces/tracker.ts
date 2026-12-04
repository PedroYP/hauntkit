/**
 * Surface tracker: turns per-frame plane observations into surfaces with a
 * stable key, a stable/candidate state, hysteresis on their geometry, and the
 * person's correction (requirements 1.1 to 1.4; properties S1 to S4).
 * Pure: the caller passes the time and the set of surfaces in use.
 */
import { distance } from '../geometry.ts';
import { normalAngle, type PlaneObservation } from './observation.ts';
import { coverage } from './polygon.ts';

/** Nuernberger et al. 2016, p. 3: constraints are used after five frames. */
export const STABLE_MIN_UPDATES = 5;
/** Our addition, so a burst of fast frames is not enough. */
export const STABLE_MIN_AGE_MS = 1000;
/** Nuernberger et al. 2016, p. 3 used one second; phones drop planes for longer (ours). */
export const FORGET_AFTER_MS = 2000;
export const HYSTERESIS = {
  positionM: 0.01,
  normalRad: (1.5 * Math.PI) / 180,
  extentM: 0.02,
} as const;
/** A new platform id takes over an old surface when its geometry matches. */
export const INHERIT = {
  heightM: 0.03,
  normalRad: (10 * Math.PI) / 180,
  overlap: 0.5,
  /**
   * A forgotten stable surface waits this long for a plane with its geometry, which then
   * takes over its key and the person's correction. 5 s until FN-022: after a tracking
   * loss the platform may report its planes again as new ones many seconds later.
   */
  keepForgottenMs: 60_000,
} as const;

/*
 * Planes follow the platform's height. A rule that kept a stable surface from sinking
 * (FN-024) was withdrawn after FN-025: on the same sunlit glossy floor the platform's
 * floor planes jumped up as well as down, by up to 30 cm, so keeping the highest report
 * kept a wrong one. Depth decides the content's height instead (TR-19, ADR-021).
 */

export type Correction = 'floor' | 'table' | 'wall' | 'ignored';

export interface Surface {
  /** Viewer key (`s1`, `s2`…): survives platform id changes. */
  readonly key: string;
  readonly platformId: string;
  readonly firstSeenMs: number;
  readonly lastSeenMs: number;
  readonly updates: number;
  readonly stable: boolean;
  /** Geometry after hysteresis: what the rest of the viewer uses. */
  readonly published: PlaneObservation;
  /** Increases every time `published` changes (cache key). */
  readonly version: number;
  readonly correction?: Correction;
  /** The surface's area when the person answered: an answer covers what was seen then. */
  readonly correctedAreaM2?: number;
}

interface Forgotten {
  readonly surface: Surface;
  readonly forgottenMs: number;
}

export interface TrackerState {
  readonly surfaces: readonly Surface[];
  readonly forgotten: readonly Forgotten[];
  readonly nextKey: number;
}

export const EMPTY_TRACKER: TrackerState = { surfaces: [], forgotten: [], nextKey: 1 };

export type TrackerEvent =
  | { type: 'surface-stable'; key: string }
  | { type: 'surface-forgotten'; key: string }
  | { type: 'surface-inherited'; key: string; from: string; to: string };

/** True when the observation is far enough from the published geometry to replace it. */
export function differsBeyondHysteresis(a: PlaneObservation, b: PlaneObservation): boolean {
  return (
    distance(a.centre, b.centre) > HYSTERESIS.positionM ||
    normalAngle(a.normal, b.normal) > HYSTERESIS.normalRad ||
    Math.abs(a.extentM[0] - b.extentM[0]) > HYSTERESIS.extentM ||
    Math.abs(a.extentM[1] - b.extentM[1]) > HYSTERESIS.extentM ||
    a.orientation !== b.orientation ||
    a.label !== b.label
  );
}

/** Same physical plane, reported under another id (requirement 1.4). */
export function sameGeometry(old: PlaneObservation, next: PlaneObservation): boolean {
  if (old.orientation !== next.orientation) return false;
  if (normalAngle(old.normal, next.normal) > INHERIT.normalRad) return false;
  if (old.orientation === 'horizontal') {
    if (Math.abs(old.centre[1] - next.centre[1]) > INHERIT.heightM) return false;
    return (
      coverage(next.outlineXZ, [old.outlineXZ]) >= INHERIT.overlap ||
      coverage(old.outlineXZ, [next.outlineXZ]) >= INHERIT.overlap
    );
  }
  const d: [number, number, number] = [
    next.centre[0] - old.centre[0],
    next.centre[1] - old.centre[1],
    next.centre[2] - old.centre[2],
  ];
  const offPlane = Math.abs(d[0] * old.normal[0] + d[1] * old.normal[1] + d[2] * old.normal[2]);
  if (offPlane > INHERIT.heightM) return false;
  const reach =
    (Math.max(old.extentM[0], old.extentM[1]) + Math.max(next.extentM[0], next.extentM[1])) / 2;
  return Math.hypot(d[0], d[1], d[2]) <= reach;
}

function isStable(s: { updates: number; firstSeenMs: number }, nowMs: number): boolean {
  return s.updates >= STABLE_MIN_UPDATES && nowMs - s.firstSeenMs >= STABLE_MIN_AGE_MS;
}

/**
 * One frame. `inUse` holds keys that must not be forgotten (content rests on them).
 * Corrected surfaces are in use too.
 */
export function trackSurfaces(
  state: TrackerState,
  observations: readonly PlaneObservation[],
  nowMs: number,
  inUse: ReadonlySet<string> = new Set(),
): { state: TrackerState; events: TrackerEvent[] } {
  const events: TrackerEvent[] = [];
  const byPlatform = new Map(state.surfaces.map((s) => [s.platformId, s]));
  const seenIds = new Set(observations.map((o) => o.id));
  // Surfaces whose platform id is gone this frame may be taken over by a new id.
  const orphans = state.surfaces.filter((s) => !seenIds.has(s.platformId));
  const taken = new Set<string>();
  const forgottenPool = state.forgotten.filter(
    (f) => nowMs - f.forgottenMs <= INHERIT.keepForgottenMs,
  );
  const revived = new Set<string>();
  let nextKey = state.nextKey;
  const next: Surface[] = [];

  for (const obs of observations) {
    const existing = byPlatform.get(obs.id);
    if (existing) {
      const publish = differsBeyondHysteresis(existing.published, obs);
      const updated: Surface = {
        ...existing,
        lastSeenMs: nowMs,
        updates: existing.updates + 1,
        published: publish ? obs : existing.published,
        version: publish ? existing.version + 1 : existing.version,
        stable: existing.stable || isStable({ ...existing, updates: existing.updates + 1 }, nowMs),
      };
      if (updated.stable && !existing.stable)
        events.push({ type: 'surface-stable', key: updated.key });
      next.push(updated);
      continue;
    }
    const heir =
      orphans.find((s) => !taken.has(s.key) && sameGeometry(s.published, obs)) ??
      forgottenPool.find(
        (f) => !revived.has(f.surface.key) && sameGeometry(f.surface.published, obs),
      )?.surface;
    if (heir) {
      taken.add(heir.key);
      revived.add(heir.key);
      events.push({ type: 'surface-inherited', key: heir.key, from: heir.platformId, to: obs.id });
      next.push({
        ...heir,
        platformId: obs.id,
        lastSeenMs: nowMs,
        updates: heir.updates + 1,
        published: obs,
        version: heir.version + 1,
      });
      continue;
    }
    const fresh: Surface = {
      key: `s${nextKey}`,
      platformId: obs.id,
      firstSeenMs: nowMs,
      lastSeenMs: nowMs,
      updates: 1,
      stable: false,
      published: obs,
      version: 1,
    };
    nextKey += 1;
    next.push(fresh);
  }

  const forgotten: Forgotten[] = forgottenPool.filter((f) => !revived.has(f.surface.key));
  for (const s of orphans) {
    if (taken.has(s.key)) continue;
    const keep =
      nowMs - s.lastSeenMs <= FORGET_AFTER_MS || inUse.has(s.key) || s.correction !== undefined;
    if (keep) {
      next.push(s);
    } else {
      // Only surfaces that were shown wait for an heir; candidates simply go.
      if (s.stable) forgotten.push({ surface: s, forgottenMs: nowMs });
      events.push({ type: 'surface-forgotten', key: s.key });
    }
  }
  return { state: { surfaces: next, forgotten, nextKey }, events };
}

/** Stores (or clears) the person's correction. Unknown keys change nothing. */
export function correctSurface(
  state: TrackerState,
  key: string,
  correction: Correction | undefined,
): TrackerState {
  return {
    ...state,
    surfaces: state.surfaces.map((s) => {
      if (s.key !== key) return s;
      if (correction === undefined) {
        const copy: { -readonly [K in keyof Surface]?: Surface[K] } = { ...s };
        delete copy.correction;
        delete copy.correctedAreaM2;
        return copy as Surface;
      }
      return { ...s, correction, correctedAreaM2: s.published.areaM2 };
    }),
  };
}
