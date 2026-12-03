/**
 * The depth module (Task 8): an optional viewer module that apps add with
 * `modules: [createDepthModule()]` and the `depth` capability in the manifest.
 * It hides virtual content behind real things, keeps the floor from cutting
 * the content's base, answers depth queries, and runs depth sensing only
 * while something uses it.
 */
import { Vector3 } from 'three';
import type { ARAppContext, ViewerModule } from '../app.ts';
import type { Vec3 } from '../geometry.ts';
import type { FrameInfo } from '../platform/adapter.ts';
import {
  constantDepthFrame,
  depthAtView,
  metresBuffer,
  validShare,
  type DepthFrame,
} from './frame.ts';
import { ringNormal, transformPoint, unprojectView } from './geometry.ts';
import { createOcclusionPass, type OcclusionPass } from './occlusion-pass.ts';
import { DEPTH, depthStatus, depthWanted, floorBandM, isFresh, type DepthStatus } from './rules.ts';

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
  /** Development helper: a wall at this distance replaces the platform's depth (undefined: stop). */
  inject(distanceM: number | undefined): void;
}

export const DEPTH_MODULE_ID = 'depth';

const BAND_GRID = 8;
/** The support band applies while the camera is at least this far above the surface. */
const SUPPORT_ABOVE_M = 0.05;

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
  let status: DepthStatus = 'off';
  const lowTier = options.lowTier ?? 'pause';
  let wasPausedForTier = false;

  const available = (): boolean =>
    injectedM !== undefined || (ctx?.capabilities().depth ?? 'none') === 'cpu';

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

  const module: DepthModule = {
    id: DEPTH_MODULE_ID,
    setup(c) {
      ctx = c;
      pass = createOcclusionPass();
      c.scene.add(pass.mesh);
    },
    onFrame(c, frame: FrameInfo) {
      nowMs = frame.timeMs;
      const incoming: DepthFrame | undefined =
        injectedM !== undefined ? constantDepthFrame(injectedM, frame.timeMs) : frame.depth;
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
    inject(distanceM) {
      // Stopping an injection drops its frame at once (a real frame would age out in 250 ms).
      if (distanceM === undefined && injectedM !== undefined) latest = undefined;
      injectedM = distanceM;
    },
  };
  return module;
}
