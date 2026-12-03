/**
 * Surface tracker: turns per-frame plane observations into surfaces with a
 * stable key, a stable/candidate state, hysteresis on their geometry, and the
 * person's correction (requirements 1.1 to 1.4; properties S1 to S4).
 * Pure: the caller passes the time and the set of surfaces in use.
 */
import { distance } from '../geometry.ts';
import { normalAngle, observePlane, type PlaneObservation } from './observation.ts';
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

/**
 * A stable horizontal surface does not sink (FN-024). On a glossy, sunlit floor the
 * platform merged the floor with its mirror image 24 cm below it; the merged plane
 * then sank 20 cm in 40 s while the table stayed put, the cube anchored to it sank
 * into the floor, and the table read 103 cm instead of 80. Real floors and tables do
 * not move, so a stable horizontal surface keeps the height it had when it became
 * stable (or any higher one the platform reports later): reports more than `maxM`
 * below it are pinned back to it. World corrections move this height with the
 * content's anchor (`shiftTrusted`), and the person can release it (find the floor
 * again, forget all). The 4 cm are ours: twice the floor-memory tolerance.
 */
export const SINK = { maxM: 0.04 } as const;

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
  /** Horizontal, stable: the height it may not sink below by more than `SINK.maxM`. */
  readonly trustedY?: number;
  /** How far the platform's last report lay below `trustedY` when pinned (metres). */
  readonly sunkM?: number;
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
  | { type: 'surface-inherited'; key: string; from: string; to: string }
  /** The platform reported a stable surface sinking; it was kept at its height (FN-024). */
  | { type: 'surface-pinned'; key: string; sunkM: number };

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

function sinks(o: PlaneObservation): boolean {
  return o.orientation === 'horizontal' && o.normal[1] > 0;
}

/**
 * Applies the no-sinking rule to one report of a stable surface: the report as it may
 * be published, the new trusted height, and how far it sank when it was pinned.
 */
export function pinSinking(
  trustedY: number | undefined,
  obs: PlaneObservation,
): { obs: PlaneObservation; trustedY: number | undefined; sunkM?: number } {
  if (!sinks(obs)) return { obs, trustedY: undefined };
  const y = obs.centre[1];
  if (trustedY === undefined || y > trustedY) return { obs, trustedY: y };
  if (y >= trustedY - SINK.maxM) return { obs, trustedY };
  const dy = trustedY - y;
  const [px, py, pz] = obs.pose.position;
  const pinned = observePlane({
    id: obs.id,
    orientation: obs.orientation,
    pose: { position: [px, py + dy, pz], orientation: obs.pose.orientation },
    polygon: obs.polygon,
    ...(obs.label ? { label: obs.label } : {}),
  });
  return { obs: pinned, trustedY, sunkM: dy };
}

/** Surfaces keep their place relative to the content when the world is corrected. */
export function shiftTrusted(state: TrackerState, dy: number): TrackerState {
  if (dy === 0) return state;
  return {
    ...state,
    surfaces: state.surfaces.map((s) =>
      s.trustedY === undefined ? s : { ...s, trustedY: s.trustedY + dy },
    ),
  };
}

/** Lets every surface follow the platform's height again (the person asked to look again). */
export function releaseTrusted(state: TrackerState): TrackerState {
  return { ...state, surfaces: state.surfaces.map(untrusted) };
}

/** The next state of a surface's trust and pin, from one report; emits when a pin starts. */
function withPin(
  s: Surface,
  obs: PlaneObservation,
  stable: boolean,
  events: TrackerEvent[],
): { obs: PlaneObservation; trust: Pick<Surface, 'trustedY' | 'sunkM'> } {
  if (!stable) return { obs, trust: {} };
  const r = pinSinking(s.trustedY, obs);
  if (r.sunkM !== undefined && s.sunkM === undefined)
    events.push({ type: 'surface-pinned', key: s.key, sunkM: Math.round(r.sunkM * 1000) / 1000 });
  return {
    obs: r.obs,
    trust: {
      ...(r.trustedY !== undefined ? { trustedY: r.trustedY } : {}),
      ...(r.sunkM !== undefined ? { sunkM: r.sunkM } : {}),
    },
  };
}

/** A surface without its trust fields (they are set again from the next report). */
function untrusted(s: Surface): Surface {
  if (s.trustedY === undefined && s.sunkM === undefined) return s;
  const copy: { -readonly [K in keyof Surface]?: Surface[K] } = { ...s };
  delete copy.trustedY;
  delete copy.sunkM;
  return copy as Surface;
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
      const stable =
        existing.stable || isStable({ ...existing, updates: existing.updates + 1 }, nowMs);
      const pin = withPin(existing, obs, stable, events);
      const publish = differsBeyondHysteresis(existing.published, pin.obs);
      const updated: Surface = {
        ...untrusted(existing),
        ...pin.trust,
        lastSeenMs: nowMs,
        updates: existing.updates + 1,
        published: publish ? pin.obs : existing.published,
        version: publish ? existing.version + 1 : existing.version,
        stable,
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
      const pin = withPin(heir, obs, heir.stable, events);
      next.push({
        ...untrusted(heir),
        ...pin.trust,
        platformId: obs.id,
        lastSeenMs: nowMs,
        updates: heir.updates + 1,
        published: pin.obs,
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
        return copy as Surface;
      }
      return { ...s, correction };
    }),
  };
}
