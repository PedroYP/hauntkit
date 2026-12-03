/**
 * One step per frame: track → classify → floor memory. Pure; app.ts keeps the
 * state and turns the events into the event log.
 */
import {
  classifySurfaces,
  isFloorCandidate,
  type ClassifiedSurface,
  type FloorRef,
  type SeenFrom,
  type SurfaceKind,
} from './classify.ts';
import { EMPTY_FLOOR, setUserFloor, shiftFloor, updateFloor, type FloorMemory } from './floor.ts';
import type { Vec3 } from '../geometry.ts';
import type { PlaneObservation } from './observation.ts';
import type { SnapTarget } from './candidate.ts';
import {
  correctSurface,
  EMPTY_TRACKER,
  releaseTrusted,
  shiftTrusted,
  trackSurfaces,
  type Correction,
  type Surface,
  type TrackerEvent,
  type TrackerState,
} from './tracker.ts';

export interface SurfaceSystem {
  readonly tracker: TrackerState;
  readonly floor: FloorMemory;
  /** Key of the surface the person marked as the floor. */
  readonly userFloorKey?: string;
  readonly cameraMaxY?: number;
  readonly classified: readonly ClassifiedSurface[];
  /** Inputs of the last classification (classification is skipped when unchanged). */
  readonly signature: string;
  /** The part of the signature that is not geometry: which surfaces, corrections, floor. */
  readonly setSignature: string;
  readonly classifiedAtMs: number;
  /** Where the camera was when each surface became stable (for the seen-through rule). */
  readonly eyes?: ReadonlyMap<string, SeenFrom>;
}

/**
 * When only geometry changed (the platform grows its planes almost every frame),
 * classification runs at most this often. New surfaces, corrections and floor
 * changes are classified at once. On the phone the viewer's loop p90 rose to
 * 9–15 ms while scanning, against at most 7.8 ms before surfaces (FN-014);
 * reclassifying on every geometry change is one of the costs.
 */
export const CLASSIFY_MIN_INTERVAL_MS = 200;

export const EMPTY_SURFACES: SurfaceSystem = {
  tracker: EMPTY_TRACKER,
  floor: EMPTY_FLOOR,
  classified: [],
  signature: '',
  setSignature: '',
  classifiedAtMs: -Infinity,
};

export type SurfaceEvent =
  | TrackerEvent
  | {
      type: 'surface-kind';
      key: string;
      kind: SurfaceKind;
      doubt: boolean;
      reason?: string;
      areaM2: number;
      heightM: number;
    }
  | { type: 'floor'; y: number; source: 'user' | 'detected'; fromY: number | null }
  /** The floor's surface turned out to be a reflection, and nothing else holds a floor. */
  | { type: 'floor-cleared'; fromY: number };

function floorRef(mem: FloorMemory): FloorRef | undefined {
  return mem.y === undefined || mem.source === undefined
    ? undefined
    : { y: mem.y, source: mem.source };
}

function signaturesOf(sys: { tracker: TrackerState; floor: FloorMemory; cameraMaxY?: number }): {
  full: string;
  set: string;
} {
  const stable = sys.tracker.surfaces.filter((s) => s.stable);
  const floor = sys.floor.y === undefined ? '' : `${sys.floor.y.toFixed(3)}${sys.floor.source}`;
  const set = `${stable.map((s) => `${s.key}:${s.correction ?? ''}`).join(',')}|${floor}`;
  const cam = sys.cameraMaxY === undefined ? '' : Math.round(sys.cameraMaxY * 50); // 2 cm steps
  const geometry = stable.map((s) => s.version).join(',');
  return { full: `${set}|${geometry}|${cam}`, set };
}

export function stepSurfaces(
  state: SurfaceSystem,
  input: {
    observations?: readonly PlaneObservation[];
    cameraY?: number;
    /** Camera position this frame (world); recorded when a surface becomes stable. */
    camera?: Vec3;
    nowMs: number;
    inUse?: ReadonlySet<string>;
  },
): { state: SurfaceSystem; events: SurfaceEvent[] } {
  const events: SurfaceEvent[] = [];
  const cameraMaxY =
    input.cameraY === undefined
      ? state.cameraMaxY
      : Math.max(state.cameraMaxY ?? -Infinity, input.cameraY);

  let tracker = state.tracker;
  let eyes = state.eyes;
  if (input.observations) {
    const r = trackSurfaces(tracker, input.observations, input.nowMs, input.inUse);
    tracker = r.state;
    events.push(...r.events);
    for (const e of r.events) {
      const surface =
        e.type === 'surface-stable' ? tracker.surfaces.find((s) => s.key === e.key) : undefined;
      if (surface && input.camera) {
        const next = new Map(eyes);
        next.set(e.key, { eye: input.camera, plane: surface.published });
        eyes = next;
      } else if (e.type === 'surface-forgotten' && eyes?.has(e.key)) {
        const next = new Map(eyes);
        next.delete(e.key);
        eyes = next;
      }
    }
  }

  const partial = {
    tracker,
    floor: state.floor,
    ...(cameraMaxY !== undefined ? { cameraMaxY } : {}),
    ...(eyes ? { eyes } : {}),
  };
  const sig = signaturesOf(partial);
  const changed = sig.full !== state.signature;
  const urgent = state.signature === '' || sig.set !== state.setSignature;
  const due = input.nowMs - state.classifiedAtMs >= CLASSIFY_MIN_INTERVAL_MS;
  const reclassify = changed && (urgent || due);
  const classified = reclassify
    ? classifySurfaces(tracker.surfaces, {
        cameraMaxY,
        floor: floorRef(state.floor),
        ...(eyes ? { eyes } : {}),
      })
    : state.classified;
  // A deferred change keeps the old signature, so it is picked up when due.
  const signature = reclassify ? sig.full : state.signature;
  const setSignature = reclassify ? sig.set : state.setSignature;
  const classifiedAtMs = reclassify ? input.nowMs : state.classifiedAtMs;

  if (classified !== state.classified) {
    const before = new Map(state.classified.map((c) => [c.key, c]));
    for (const c of classified) {
      const b = before.get(c.key);
      if (b && b.kind === c.kind && b.doubt === c.doubt) continue;
      events.push({
        type: 'surface-kind',
        key: c.key,
        kind: c.kind,
        doubt: c.doubt,
        ...(c.reason ? { reason: c.reason } : {}),
        areaM2: Math.round(c.areaM2 * 100) / 100,
        heightM: Math.round(c.heightM * 1000) / 1000,
      });
    }
  }

  const evidence = classified
    .filter(
      (c) =>
        c.orientation === 'horizontal' &&
        c.kind !== 'ignored' &&
        c.reason !== 'user' &&
        ((c.reason === 'label' && c.kind === 'floor') ||
          isFloorCandidate(c.heightM, c.areaM2, cameraMaxY)),
    )
    .map((c) => ({ y: c.heightM, areaM2: c.areaM2 }));
  const rejected = classified
    .filter((c) => c.reason === 'reflection' || c.reason === 'too-low')
    .map((c) => c.heightM);
  const floor = updateFloor(state.floor, evidence, input.nowMs, rejected);
  if (floor.y === undefined && state.floor.y !== undefined)
    events.push({ type: 'floor-cleared', fromY: Math.round(state.floor.y * 1000) / 1000 });
  if (floor.y !== undefined && floor.y !== state.floor.y && floor.source)
    events.push({
      type: 'floor',
      y: Math.round(floor.y * 1000) / 1000,
      source: floor.source,
      fromY: state.floor.y === undefined ? null : Math.round(state.floor.y * 1000) / 1000,
    });

  return {
    state: {
      ...partial,
      floor,
      classified,
      signature,
      setSignature,
      classifiedAtMs,
      ...(state.userFloorKey !== undefined ? { userFloorKey: state.userFloorKey } : {}),
    },
    events,
  };
}

/** The same system, classified again on the next step (an empty signature forces it). */
function reclassifyNext(
  state: SurfaceSystem,
  parts: { tracker: TrackerState; floor: FloorMemory; userFloorKey: string | undefined },
): SurfaceSystem {
  return {
    tracker: parts.tracker,
    floor: parts.floor,
    classified: state.classified,
    signature: '',
    setSignature: '',
    classifiedAtMs: state.classifiedAtMs,
    ...(state.cameraMaxY !== undefined ? { cameraMaxY: state.cameraMaxY } : {}),
    ...(state.eyes ? { eyes: state.eyes } : {}),
    ...(parts.userFloorKey !== undefined ? { userFloorKey: parts.userFloorKey } : {}),
  };
}

/**
 * The person's answer for one surface (requirement 2.7); `undefined` gives the surface
 * back to detection (requirement 9.3). Marking a floor makes every height relative to
 * it at once; heights are measured by the platform, so only the labels change.
 */
export function correctSurfaceKind(
  state: SurfaceSystem,
  key: string,
  correction: Correction | undefined,
): SurfaceSystem {
  const surface = state.tracker.surfaces.find((s) => s.key === key);
  if (!surface) return state;
  let tracker = correctSurface(state.tracker, key, correction);
  let floor = state.floor;
  let userFloorKey = state.userFloorKey;
  if (correction === 'floor') {
    // One floor marked by the person: an older floor mark goes back to detection.
    if (userFloorKey !== undefined && userFloorKey !== key)
      tracker = correctSurface(tracker, userFloorKey, undefined);
    floor = setUserFloor(surface.published.centre[1]);
    userFloorKey = key;
  } else if (userFloorKey === key) {
    floor = EMPTY_FLOOR;
    userFloorKey = undefined;
  }
  return reclassifyNext(state, { tracker, floor, userFloorKey });
}

/**
 * Looks for the floor again (requirement 9.4): the remembered floor and any floor the
 * person marked are dropped, and pinned heights are released; other corrections stay.
 */
export function redetectFloor(state: SurfaceSystem): SurfaceSystem {
  // Looking again also lets surfaces follow the platform's heights again (FN-024).
  const released = releaseTrusted(state.tracker);
  const tracker: TrackerState = {
    ...released,
    surfaces: released.surfaces.map((s) => {
      if (s.correction !== 'floor') return s;
      const copy: { -readonly [K in keyof Surface]?: Surface[K] } = { ...s };
      delete copy.correction;
      return copy as Surface;
    }),
  };
  return reclassifyNext(state, { tracker, floor: EMPTY_FLOOR, userFloorKey: undefined });
}

/**
 * Forgets every surface, correction and the floor (requirement 9.5). The platform still
 * reports its planes, so they come back as new surfaces once stable again. Keys keep
 * counting, so an old key never names a new surface.
 */
export function forgetSurfaces(state: SurfaceSystem): SurfaceSystem {
  return {
    ...EMPTY_SURFACES,
    tracker: { ...EMPTY_TRACKER, nextKey: state.tracker.nextKey },
    ...(state.cameraMaxY !== undefined ? { cameraMaxY: state.cameraMaxY } : {}),
  };
}

/**
 * The content's anchor moved by `dy` (a world correction): the floor and every trusted
 * surface height move with it (requirement 3.1; FN-024).
 */
export function shiftSurfaceFloor(state: SurfaceSystem, dy: number): SurfaceSystem {
  const floor = shiftFloor(state.floor, dy);
  if (floor === state.floor && dy === 0) return state;
  return { ...state, floor, tracker: shiftTrusted(state.tracker, dy) };
}

export function surfaceByKey(state: SurfaceSystem, key: string): Surface | undefined {
  return state.tracker.surfaces.find((s) => s.key === key);
}

export function classifiedByKey(state: SurfaceSystem, key: string): ClassifiedSurface | undefined {
  return state.classified.find((c) => c.key === key);
}

/** Stable surfaces that content may snap to (not ignored). */
export function snapTargets(state: SurfaceSystem): SnapTarget[] {
  const usable = new Set(state.classified.filter((c) => c.kind !== 'ignored').map((c) => c.key));
  return state.tracker.surfaces
    .filter((s) => s.stable && usable.has(s.key))
    .map((s) => ({ key: s.key, plane: s.published }));
}

export function surfaceCounts(state: SurfaceSystem): Record<SurfaceKind, number> {
  const counts: Record<SurfaceKind, number> = {
    floor: 0,
    table: 0,
    unknown: 0,
    wall: 0,
    side: 0,
    ignored: 0,
  };
  for (const c of state.classified) counts[c.kind] += 1;
  return counts;
}
