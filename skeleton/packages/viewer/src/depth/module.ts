/**
 * The depth module (Task 8): an optional viewer module that apps add with
 * `modules: [createDepthModule()]` and the `depth` capability in the manifest.
 * It hides virtual content behind real things, keeps the floor from cutting
 * the content's base, puts the content on the real surface depth sees under
 * it (TR-19), answers depth queries, and runs depth sensing only while
 * something uses it.
 */
import { Vector3 } from 'three';
import type { ARAppContext, FarVerdict, ViewerModule } from '../app.ts';
import type { Vec3 } from '../geometry.ts';
import { FAR, farBlockedByDepth } from '../places/far.ts';
import type { FrameInfo } from '../platform/adapter.ts';
import {
  constantDepthFrame,
  depthAtView,
  metresBuffer,
  validShare,
  type DepthFrame,
} from './frame.ts';
import { projectView, ringNormal, transformPoint, unprojectView } from './geometry.ts';
import { createOcclusionPass, type OcclusionPass } from './occlusion-pass.ts';
import {
  DEPTH,
  depthStatus,
  depthWanted,
  floorBandM,
  isFresh,
  stepSupportCheck,
  SUPPORT_CHECK,
  supportHeightM,
  type DepthStatus,
} from './rules.ts';

export interface DepthModuleOptions {
  /** Hide virtual content behind real things (default true). */
  occlusion?: boolean;
  /**
   * At the `low` quality tier: `pause` depth to spare the phone (default; the person is
   * told), or `keep` it when occlusion is what the app is about. On the team's phone the
   * tier was `low` for a whole test at 50 °C, so `pause` meant no occlusion (FN-019).
   */
  lowTier?: 'pause' | 'keep';
}

export interface DepthModule extends ViewerModule {
  status(): DepthStatus;
  occlusion(): boolean;
  setOcclusion(on: boolean): void;
  /** Depth in metres under view coordinates (origin top left, v down). */
  distanceAt(u: number, v: number): number | undefined;
  /** World point under view coordinates. */
  pointAt(u: number, v: number): Vec3 | undefined;
  /** World surface normal under view coordinates, facing the camera. */
  normalAt(u: number, v: number): Vec3 | undefined;
  /** Current floor band in metres. */
  band(): number;
  /** Whether something real stands in front of a far point (world); the viewer's far guard. */
  farCheck(point: Vec3): FarVerdict;
  /** Development helper: a wall at this distance replaces the platform's depth (undefined: stop). */
  inject(distanceM: number | undefined): void;
  /** Development helper: a horizontal floor at world height `y` replaces the platform's depth. */
  injectFloor(y: number | undefined): void;
}

export const DEPTH_MODULE_ID = 'depth';

const BAND_GRID = 8;
/** Close to the phone's 160 × 90 buffer, so sampled points lie close to the plane. */
const INJECTED_SIZE = 128;

/** A depth frame of a horizontal plane at world height `y` seen by the camera (development helper). */
function floorDepthFrame(
  y: number,
  cameraWorld: ArrayLike<number>,
  projection: ArrayLike<number>,
  timeMs: number,
): DepthFrame {
  const data = new Float32Array(INJECTED_SIZE * INJECTED_SIZE);
  const c = transformPoint(cameraWorld, [0, 0, 0]);
  for (let row = 0; row < INJECTED_SIZE; row += 1)
    for (let col = 0; col < INJECTED_SIZE; col += 1) {
      // The pixel's ray, at view depth 1: the plane's view depth is the ray's parameter.
      const q = unprojectView(
        (col + 0.5) / INJECTED_SIZE,
        (row + 0.5) / INJECTED_SIZE,
        1,
        projection,
      );
      const w = transformPoint(cameraWorld, q);
      const dy = w[1] - c[1];
      const t = dy < 0 ? (y - c[1]) / dy : -1;
      data[row * INJECTED_SIZE + col] = t > 0 ? t : 0;
    }
  return {
    width: INJECTED_SIZE,
    height: INJECTED_SIZE,
    data,
    rawValueToMeters: 1,
    uvTransform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    timeMs,
  };
}
/** The support band applies while the camera is at least this far above the surface. */
const SUPPORT_ABOVE_M = 0.05;
/** Depth is read at the far point and this far around it (view coordinates). */
const FAR_SAMPLE_OFFSET = 0.02;
/** A far check after this long without one waits again for a first depth frame. */
const FAR_ASK_GAP_MS = 1000;

export function createDepthModule(options: DepthModuleOptions = {}): DepthModule {
  let ctx: ARAppContext | undefined;
  let pass: OcclusionPass | undefined;
  let occlusionOn = options.occlusion ?? true;
  let latest: DepthFrame | undefined;
  let metres: Float32Array | undefined;
  let valid = 0;
  let band: number = DEPTH.bandDefaultM;
  let lastBandMs = -Infinity;
  let lastQueryMs: number | undefined;
  let wanted = false;
  let nowMs = 0;
  let injectedM: number | undefined;
  let injectedFloorY: number | undefined;
  let status: DepthStatus = 'off';
  const lowTier = options.lowTier ?? 'pause';
  let wasPausedForTier = false;
  let supportHeights: number[] = [];
  let lastSupportMs = -Infinity;
  let lastSupport: { measuredY: number | null; baseY: number } | undefined;
  let supportQuietUntilMs = -Infinity;
  /** When depth last became fresh and valid; undefined while it is not (warm-up, FN-028). */
  let depthOkSinceMs: number | undefined;
  let farWaitSinceMs = -Infinity;
  let lastFarAskMs = -Infinity;

  const available = (): boolean =>
    injectedM !== undefined ||
    injectedFloorY !== undefined ||
    (ctx?.capabilities().depth ?? 'none') === 'cpu';

  /** Frame usable for queries (fresher than 800 ms). */
  const queryFrame = (): DepthFrame | undefined => {
    lastQueryMs = nowMs;
    return latest && isFresh(latest.timeMs, nowMs, DEPTH.queryFreshMs) ? latest : undefined;
  };

  const viewPoint = (f: DepthFrame, u: number, v: number): Vec3 | undefined => {
    const d = depthAtView(f, u, v);
    if (d === undefined || !ctx) return undefined;
    return unprojectView(u, v, d, ctx.camera.projectionMatrix.elements);
  };

  /**
   * Noise of the support planes (the floor, and the surface the content rests on):
   * distances of depth points near them to the nearest one (2.4).
   */
  const measureBand = (f: DepthFrame, planes: readonly number[]): void => {
    if (!ctx || planes.length === 0) return;
    const world = ctx.camera.matrixWorld.elements;
    const residuals: number[] = [];
    for (let i = 0; i < BAND_GRID; i += 1) {
      for (let j = 0; j < BAND_GRID; j += 1) {
        const p = viewPoint(f, (i + 0.5) / BAND_GRID, (j + 0.5) / BAND_GRID);
        if (!p) continue;
        const y = transformPoint(world, p)[1];
        const r = Math.min(...planes.map((h) => Math.abs(y - h)));
        if (r <= DEPTH.bandNearM) residuals.push(r);
      }
    }
    band = floorBandM(residuals) ?? band;
  };
  const supportWorld = new Vector3();

  /**
   * The far check (PL-01): is something real in front of the far point? Asking keeps
   * depth running (a query), so the first ask waits for a first fresh frame, at most
   * `FAR.depthWaitMs`; without depth by then the point is not blocked (FN-030).
   */
  const farGuard = (point: Vec3): FarVerdict => {
    if (!ctx || !available()) return 'clear';
    if (nowMs - lastFarAskMs > FAR_ASK_GAP_MS) farWaitSinceMs = nowMs;
    lastFarAskMs = nowMs;
    const f = queryFrame();
    if (!f) return nowMs - farWaitSinceMs < FAR.depthWaitMs ? 'waiting' : 'clear';
    const cam = ctx.camera;
    const at = projectView(
      transformPoint(cam.matrixWorldInverse.elements, point),
      cam.projectionMatrix.elements,
    );
    if (!at) return 'clear';
    const o = FAR_SAMPLE_OFFSET;
    const offsets: readonly (readonly [number, number])[] = [
      [0, 0],
      [o, 0],
      [-o, 0],
      [0, o],
      [0, -o],
    ];
    const depths = offsets.map(([du, dv]) => depthAtView(f, at.u + du, at.v + dv));
    return farBlockedByDepth(at.d, depths) ? 'blocked' : 'clear';
  };

  /** Real points across the view (world), for the support check. */
  const gridPoints = (f: DepthFrame): Vec3[] => {
    if (!ctx) return [];
    const world = ctx.camera.matrixWorld.elements;
    const [cols, rows] = SUPPORT_CHECK.grid;
    const out: Vec3[] = [];
    for (let i = 0; i < cols; i += 1)
      for (let j = 0; j < rows; j += 1) {
        const p = viewPoint(f, (i + 0.5) / cols, (j + 0.5) / rows);
        if (p) out.push(transformPoint(world, p));
      }
    return out;
  };

  const module: DepthModule = {
    id: DEPTH_MODULE_ID,
    setup(c) {
      ctx = c;
      pass = createOcclusionPass();
      c.scene.add(pass.mesh);
      c.setFarGuard(farGuard);
    },
    onFrame(c, frame: FrameInfo) {
      nowMs = frame.timeMs;
      const incoming: DepthFrame | undefined =
        injectedM !== undefined
          ? constantDepthFrame(injectedM, frame.timeMs)
          : injectedFloorY !== undefined
            ? floorDepthFrame(
                injectedFloorY,
                c.camera.matrixWorld.elements,
                c.camera.projectionMatrix.elements,
                frame.timeMs,
              )
            : frame.depth;
      if (incoming) {
        latest = incoming;
        metres = metresBuffer(incoming, metres);
        valid = validShare(incoming);
        pass?.setDepth(metres, incoming.width, incoming.height, incoming.uvTransform);
      }
      const floorY = c.floorY();
      // The surface the content rests on gets the same band as the floor: on the phone,
      // depth noise of the table top cut the cube's base (FN-019).
      // Only while the camera looks down on that surface: from below, the band would also
      // remove the real table edge, which then no longer hid the cube (FN-020).
      const restY = c.placed() ? c.content.getWorldPosition(supportWorld).y : undefined;
      const supportY =
        restY !== undefined && c.camera.position.y > restY + SUPPORT_ABOVE_M ? restY : undefined;
      const planes = [floorY, supportY].filter((y): y is number => y !== undefined);
      if (latest && planes.length > 0 && nowMs - lastBandMs >= DEPTH.bandEveryMs) {
        lastBandMs = nowMs;
        measureBand(latest, planes);
      }
      pass?.setFloor(floorY, band);
      pass?.setSupport(supportY);

      // The support check (TR-19): seen from above, with fresh depth, is the content on
      // the real surface? Three agreeing measurements move it there (announced by the viewer).
      if (
        restY !== undefined &&
        supportY !== undefined &&
        latest &&
        isFresh(latest.timeMs, nowMs, DEPTH.queryFreshMs) &&
        nowMs >= supportQuietUntilMs &&
        depthOkSinceMs !== undefined &&
        nowMs - depthOkSinceMs >= SUPPORT_CHECK.warmupMs &&
        nowMs - lastSupportMs >= SUPPORT_CHECK.everyMs
      ) {
        lastSupportMs = nowMs;
        const base: Vec3 = [supportWorld.x, supportWorld.y, supportWorld.z];
        const measured = supportHeightM(gridPoints(latest), base);
        lastSupport = { measuredY: measured ?? null, baseY: restY };
        const step = stepSupportCheck(supportHeights, measured);
        supportHeights = step.heights;
        if (step.confirmedY !== undefined) {
          // Moves 3 cm or more are announced; let the content settle before the next one.
          if (Math.abs(step.confirmedY - restY) >= SUPPORT_CHECK.minOffsetM)
            supportQuietUntilMs = nowMs + SUPPORT_CHECK.cooldownMs;
          c.confirmSupport(step.confirmedY);
        }
      } else if (restY === undefined) {
        supportHeights = [];
        lastSupport = undefined;
      }

      const tier = lowTier === 'keep' && c.tier() === 'low' ? 'medium' : c.tier();
      const next = depthWanted({
        occlusion: occlusionOn,
        placed: c.placed(),
        tier,
        ...(lastQueryMs !== undefined ? { lastQueryMs } : {}),
        nowMs,
      });
      // Nothing in silence: occlusion that stops because the phone is busy is announced.
      const pausedForTier = occlusionOn && c.placed() && available() && tier === 'low';
      if (pausedForTier && !wasPausedForTier) c.ui.notice('viewer.depth.paused.toast');
      wasPausedForTier = pausedForTier;
      if (next !== wanted) {
        wanted = next;
        c.setDepthActive(wanted);
        c.events.push('depth-active', { active: wanted });
      }
      const before = status;
      status = depthStatus({
        available: available(),
        wanted,
        ...(latest ? { lastFrameMs: latest.timeMs } : {}),
        validShare: valid,
        nowMs,
      });
      if (status !== before) c.events.push('depth-status', { status });
      if (status !== 'ok') depthOkSinceMs = undefined;
      else depthOkSinceMs ??= nowMs;
      // Stale depth never hides anything (2.5): no occlusion beats wrong occlusion.
      pass?.setEnabled(
        occlusionOn &&
          c.placed() &&
          tier !== 'low' &&
          latest !== undefined &&
          isFresh(latest.timeMs, nowMs, DEPTH.occlusionFreshMs),
      );
    },
    dispose() {
      ctx?.setFarGuard(undefined);
      pass?.dispose();
      pass = undefined;
    },
    telemetry() {
      return {
        status,
        size: latest ? `${latest.width}x${latest.height}` : null,
        ageMs: latest ? Math.round(nowMs - latest.timeMs) : null,
        valid: Math.round(valid * 100) / 100,
        bandCm: Math.round(band * 1000) / 10,
        occlusion: pass?.mesh.visible ?? false,
        /** Depth's support height minus the content's base, centimetres (TR-19). */
        supportCm:
          lastSupport && lastSupport.measuredY !== null
            ? Math.round((lastSupport.measuredY - lastSupport.baseY) * 1000) / 10
            : null,
      };
    },
    status: () => status,
    occlusion: () => occlusionOn,
    setOcclusion(on) {
      occlusionOn = on;
    },
    distanceAt(u, v) {
      const f = queryFrame();
      return f ? depthAtView(f, u, v) : undefined;
    },
    pointAt(u, v) {
      const f = queryFrame();
      const p = f ? viewPoint(f, u, v) : undefined;
      return p && ctx ? transformPoint(ctx.camera.matrixWorld.elements, p) : undefined;
    },
    normalAt(u, v) {
      const f = queryFrame();
      if (!f || !ctx) return undefined;
      const n = ringNormal((uu, vv) => viewPoint(f, uu, vv), u, v);
      if (!n) return undefined;
      // A direction: rotate only (no translation).
      const m = ctx.camera.matrixWorld.elements;
      const w = transformPoint(m, n);
      const o = transformPoint(m, [0, 0, 0]);
      return [w[0] - o[0], w[1] - o[1], w[2] - o[2]];
    },
    band: () => band,
    farCheck: farGuard,
    inject(distanceM) {
      // Stopping an injection drops its frame at once (a real frame would age out in 250 ms).
      if (distanceM === undefined && injectedM !== undefined) latest = undefined;
      injectedM = distanceM;
    },
    injectFloor(y) {
      if (y === undefined && injectedFloorY !== undefined) latest = undefined;
      injectedFloorY = y;
    },
  };
  return module;
}
