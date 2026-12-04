/**
 * One step per frame: track → classify → floor memory. Pure; app.ts keeps the
 * state and turns the events into the event log.
 */
import {
  classifySurfaces,
  isFloorCandidate,
  LOCAL_FLOOR,
  type ClassifiedSurface,
  type FloorRef,
  type SeenFrom,
  type SurfaceKind,
} from './classify.ts';
import { distanceToPolygon } from './polygon.ts';
import {
  EMPTY_FLOOR,
  setDepthFloor,
  setUserFloor,
  shiftFloor,
  updateFloor,
  type FloorMemory,
  type FloorSource,
} from './floor.ts';
import type { Vec3 } from '../geometry.ts';
import type { PlaneObservation } from './observation.ts';
import type { SnapTarget } from './candidate.ts';
import {
  correctSurface,
  EMPTY_TRACKER,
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
  | { type: 'floor'; y: number; source: FloorSource; fromY: number | null }
  /** A corrected surface grew beyond RENEW_GROWTH: its answer was dropped. */
  | {
      type: 'surface-renewed';
      key: string;
      correction: Correction;
      fromAreaM2: number;
      toAreaM2: number;
    }
  /** The floor's surface turned out to be a reflection, and nothing else holds a floor. */
  | { type: 'floor-cleared'; fromY: number };

function floorRef(mem: FloorMemory): FloorRef | undefined {
  if (mem.y === undefined || mem.source === undefined) return undefined;
  return { y: mem.y, source: mem.source, ...(mem.at ? { at: mem.at } : {}) };
}

/**
 * An answer covers the surface as the person saw it (FN-032). The platform merges planes
 * as it sees more: in one courtyard a floor grew from 2.7 to 72 m² under one key, so an
 * area marked "No es superficie" could swallow the floor around it. When a corrected
 * surface grows beyond this factor of its area at the answer, the answer is dropped and
 * the surface is evaluated again (the viewer says so). The factor is ours.
 */
export const RENEW_GROWTH = 2;

/** The floor memory takes evidence only this far (horizontally) from the camera. */
export const FLOOR_EVIDENCE_RADIUS_M = LOCAL_FLOOR.radiusM;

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
  let floorMemory = state.floor;
  let userFloorKey = state.userFloorKey;
  if (input.observations) {
    const r = trackSurfaces(tracker, input.observations, input.nowMs, input.inUse);
    tracker = r.state;
    events.push(...r.events);
    // Answers about surfaces that have since grown well beyond what the person saw.
    for (const s of tracker.surfaces) {
      if (
        !s.correction ||
        s.correctedAreaM2 === undefined ||
        s.published.areaM2 <= RENEW_GROWTH * s.correctedAreaM2
      )
        continue;
      events.push({
        type: 'surface-renewed',
        key: s.key,
        correction: s.correction,
        fromAreaM2: Math.round(s.correctedAreaM2 * 100) / 100,
        toAreaM2: Math.round(s.published.areaM2 * 100) / 100,
      });
      tracker = correctSurface(tracker, s.key, undefined);
      if (s.key === userFloorKey) {
        floorMemory = EMPTY_FLOOR;
        userFloorKey = undefined;
      }
    }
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
    floor: floorMemory,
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
        floor: floorRef(floorMemory),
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

  // The floor memory is the floor around the person: in a large space far planes lie
  // at other heights (drift, FN-032), and taking the lowest anywhere made it jump.
  const outlines = new Map(tracker.surfaces.map((s) => [s.key, s.published.outlineXZ]));
  const nearCamera = (key: string): boolean => {
    const outline = outlines.get(key);
    if (!input.camera || !outline) return true;
    return (
      distanceToPolygon([input.camera[0], input.camera[2]], outline) <= FLOOR_EVIDENCE_RADIUS_M
    );
  };
  const evidence = classified
    .filter(
      (c) =>
        c.orientation === 'horizontal' &&
        c.kind !== 'ignored' &&
        c.reason !== 'user' &&
        ((c.reason === 'label' && c.kind === 'floor') ||
          isFloorCandidate(c.heightM, c.areaM2, cameraMaxY)) &&
        nearCamera(c.key),
    )
    .map((c) => ({ y: c.heightM, areaM2: c.areaM2 }));
  const rejected = classified
    .filter((c) => c.reason === 'reflection' || c.reason === 'too-low')
    .map((c) => c.heightM);
  const floor = updateFloor(floorMemory, evidence, input.nowMs, rejected);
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
      ...(userFloorKey !== undefined ? { userFloorKey } : {}),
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
 * person marked are dropped; other corrections stay.
 */
export function redetectFloor(state: SurfaceSystem): SurfaceSystem {
  const tracker: TrackerState = {
    ...state.tracker,
    surfaces: state.tracker.surfaces.map((s) => {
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
 * Depth measured the floor (TR-19) at world (x, z) `at`: every height is measured from
 * it at once, and mirror images are judged near where it was measured (FN-032).
 */
export function confirmFloorByDepth(
  state: SurfaceSystem,
  y: number,
  at?: readonly [number, number],
): SurfaceSystem {
  const floor = setDepthFloor(state.floor, y, at);
  if (floor === state.floor) return state;
  return { ...state, floor, signature: '', setSignature: '' };
}

/**
 * Evaluates every surface again (FN-032): every answer the person gave is dropped, a
 * floor they marked goes back to detection, surfaces and a floor measured by depth stay.
 */
export function reevaluateSurfaces(state: SurfaceSystem): SurfaceSystem {
  const tracker: TrackerState = {
    ...state.tracker,
    surfaces: state.tracker.surfaces.map((s) => {
      if (s.correction === undefined) return s;
      const copy: { -readonly [K in keyof Surface]?: Surface[K] } = { ...s };
      delete copy.correction;
      delete copy.correctedAreaM2;
      return copy as Surface;
    }),
  };
  const floor = state.floor.source === 'user' ? EMPTY_FLOOR : state.floor;
  return reclassifyNext(state, { tracker, floor, userFloorKey: undefined });
}

/**
 * The floor near a world point (x, z) (FN-032): the nearest sure floor surface within
 * reach, otherwise the remembered floor. Far placement aims from the camera's floor.
 */
export function floorNear(state: SurfaceSystem, x: number, z: number): number | undefined {
  const byKey = new Map(state.tracker.surfaces.map((s) => [s.key, s]));
  let best: { d: number; y: number } | undefined;
  for (const c of state.classified) {
    if (c.kind !== 'floor' || c.doubt || c.orientation !== 'horizontal') continue;
    const s = byKey.get(c.key);
    if (!s) continue;
    const d = distanceToPolygon([x, z], s.published.outlineXZ);
    if (d <= LOCAL_FLOOR.radiusM && (!best || d < best.d)) best = { d, y: c.heightM };
  }
  // A floor the person marked or depth measured is better than a plane at its level.
  const f = state.floor;
  if (
    best &&
    f.y !== undefined &&
    f.source !== 'detected' &&
    Math.abs(best.y - f.y) <= LOCAL_FLOOR.sameFloorM
  )
    return f.y;
  return best?.y ?? f.y;
}

export function shiftSurfaceFloor(state: SurfaceSystem, dy: number): SurfaceSystem {
  const floor = shiftFloor(state.floor, dy);
  return floor === state.floor ? state : { ...state, floor };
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
