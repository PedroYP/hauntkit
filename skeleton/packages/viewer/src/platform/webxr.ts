/**
 * WebXR adapter: the only file in the kit that calls the WebXR Device API.
 *
 * - The session is requested first thing in `start()`, so the user gesture
 *   that pressed "Start AR" is still active.
 * - Every feature is optional; capabilities come from `enabledFeatures` (ADR-012).
 * - Anchors are created inside the XR frame, from that frame's hit result.
 * - A session that fails half-way is ended, so the camera never stays on.
 */
import {
  capabilitiesFromSession,
  xrFeaturesFor,
  type Capabilities,
  type CapabilityRequest,
} from '../capabilities.ts';
import { distance, rotate, surfaceOrientation, type Quat, type Vec3 } from '../geometry.ts';
import type { DepthFrame } from '../depth/frame.ts';
import type { LightSample } from '../light/estimate.ts';
import { observePlane, type PlaneObservation } from '../surfaces/observation.ts';
import type { AdapterHost, Candidate, PlatformAdapter, Pose, TrackingState } from './adapter.ts';
import { orientationKind } from './device.ts';

type DepthUsage = 'cpu-optimized' | 'gpu-optimized';
type SessionExtras = XRSession & { enabledFeatures?: readonly string[]; depthUsage?: DepthUsage };

/**
 * The parts of WebXR plane detection we use (https://immersive-web.github.io/plane-detection/,
 * read 2026-12-02): the plane space's origin tracks the plane's centre, its Y axis is the
 * normal, and the polygon lies on y = 0 of that space. semanticLabel (read 2026-12-03) is
 * null or empty when the system has no label; phones with ARCore give none today.
 */
interface PlaneLike {
  readonly planeSpace: XRSpace;
  readonly polygon: readonly DOMPointReadOnly[];
  readonly orientation?: string;
  readonly semanticLabel?: string | null;
}
/**
 * The parts of WebXR Lighting Estimation we use (https://immersive-web.github.io/lighting-estimation/,
 * read 2026-12-03): a zero intensity means "no estimate"; the direction points towards the
 * light, in the probe's space; the first three spherical harmonics values are the ambient term.
 */
interface LightProbeLike {
  readonly probeSpace: XRSpace;
}
interface LightEstimateLike {
  readonly primaryLightIntensity: DOMPointReadOnly;
  readonly primaryLightDirection: DOMPointReadOnly;
  readonly sphericalHarmonicsCoefficients: Float32Array;
}
type FrameExtras = XRFrame & {
  detectedPlanes?: Iterable<PlaneLike>;
  createAnchor?: (pose: XRRigidTransform, space: XRSpace) => Promise<XRAnchor>;
  getLightEstimate?: (probe: LightProbeLike) => LightEstimateLike | null;
};
type LightSession = XRSession & {
  requestLightProbe?: (init?: { reflectionFormat?: string }) => Promise<LightProbeLike>;
};
/**
 * The parts of WebXR Depth Sensing we use (https://immersive-web.github.io/depth-sensing/,
 * read 2026-12-03): the CPU path, values times `rawValueToMeters`, 0 for invalid, and
 * pausing depth sensing when nothing needs it.
 */
interface CpuDepthLike {
  readonly width: number;
  readonly height: number;
  readonly data: ArrayBuffer;
  readonly rawValueToMeters: number;
  readonly normDepthBufferFromNormView: { readonly matrix: Float32Array };
}
type DepthFrameExtras = XRFrame & {
  getDepthInformation?: (view: XRView) => CpuDepthLike | null | undefined;
};
type DepthSession = XRSession & {
  depthDataFormat?: string;
  pauseDepthSensing?: () => void;
  resumeDepthSensing?: () => void;
};

/** A live hit this close to the target anchors to the hit (it can follow the plane). */
const HIT_REUSE_M = 0.1;

/*
 * Anchors are never deleted during a session (FN-023). On the team's phone Chrome 151
 * aborted (`FATAL ... raw_hash_map<>::at`, then SIGTRAP on the ArCoreGL thread) seconds
 * after "Reubicar" deleted the cube's anchor following a tracking loss, and the person
 * was thrown to the home screen. In Chromium's source (read 2026-12-03,
 * https://chromium.googlesource.com/chromium/src/+/main/device/vr/android/arcore/):
 * `ArCoreGl::GetFrameData` runs `ArCoreImpl::Update` and posts `ProcessFrame` as a
 * separate task, which calls `ArCoreAnchorManager::GetAnchorsData`; that function looks
 * up every anchor updated this frame with an unchecked `at()`. `DetachAnchor` (our
 * `XRAnchor.delete()`) can run between the two tasks and removes the anchor from the
 * map but not from the updated set. That this race caused the crash is likely, **not
 * verified**. A replaced anchor is therefore only forgotten; ARCore releases it when the
 * session ends.
 */

function toPose(t: XRRigidTransform): Pose {
  return {
    position: [t.position.x, t.position.y, t.position.z],
    orientation: [t.orientation.x, t.orientation.y, t.orientation.z, t.orientation.w],
  };
}

export interface WebXRAdapterOptions {
  kind?: 'webxr' | 'emulated';
  /** Hit results farther than this are ignored (metres). */
  maxCandidateDistanceM?: number;
}

export class WebXRAdapter implements PlatformAdapter {
  readonly kind: 'webxr' | 'emulated';
  private readonly request: CapabilityRequest;
  private readonly maxDistanceM: number;
  private host: AdapterHost | undefined;
  private session: XRSession | undefined;
  private refSpace: XRReferenceSpace | undefined;
  private hitSource: XRHitTestSource | undefined;
  private caps: Capabilities | undefined;
  private placeRequested = false;
  private placeTarget: Candidate | undefined;
  private anchor: XRAnchor | undefined;
  /** Replaced anchors, kept unread until the session ends (see above). */
  private retired: XRAnchor[] = [];
  private readonly planeIds = new WeakMap<object, string>();
  private planeCounter = 0;
  private lastTimeMs = 0;
  private lastCostMs = 0;
  private lightProbe: LightProbeLike | undefined;
  /**
   * Depth is read only while someone asked for it. The session starts with depth
   * sensing running (spec default); it is paused on the first frame.
   */
  private depthActive = true;
  private depthWanted: boolean | undefined;
  private depthFormat: 'uint16' | 'float32' = 'uint16';
  private ending = false;
  private failed = false;
  /** A viewer pose has been seen in this session (distinguishes starting from lost). */
  private hadPose = false;

  constructor(request: CapabilityRequest, options: WebXRAdapterOptions = {}) {
    this.request = request;
    this.kind = options.kind ?? 'webxr';
    this.maxDistanceM = options.maxCandidateDistanceM ?? 8;
  }

  capabilities(): Capabilities {
    if (this.caps) return this.caps;
    // Before the session starts we only know AR is supported.
    return capabilitiesFromSession({
      platform: this.kind,
      enabledFeatures: [],
      geolocation: 'geolocation' in navigator,
      orientation: 'none',
    });
  }

  async start(host: AdapterHost): Promise<void> {
    const xr = (navigator as Navigator & { xr?: XRSystem }).xr;
    if (!xr) throw new Error('WebXR is not available');
    const optionalFeatures = xrFeaturesFor(this.request);
    const init: XRSessionInit & { depthSensing?: unknown } = {
      optionalFeatures,
      domOverlay: { root: host.overlay },
    };
    if (optionalFeatures.includes('depth-sensing')) {
      init.depthSensing = {
        usagePreference: ['cpu-optimized'],
        dataFormatPreference: ['luminance-alpha', 'float32'],
      };
    }
    this.ending = false;
    this.failed = false;
    this.hadPose = false;
    // No await before this call: it must run inside the user gesture.
    const session = await xr.requestSession('immersive-ar', init);
    this.session = session;
    this.host = host;
    try {
      await this.setUp(session as SessionExtras, host, optionalFeatures);
    } catch (err) {
      // The caller handles the failure (fallback); the end event must not report it again.
      this.ending = true;
      this.failed = true;
      this.cleanup();
      await session.end().catch(() => undefined);
      throw err;
    }
  }

  private async setUp(
    session: SessionExtras,
    host: AdapterHost,
    requested: string[],
  ): Promise<void> {
    const { renderer } = host;
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType('local');
    await renderer.xr.setSession(session);
    this.refSpace =
      renderer.xr.getReferenceSpace() ?? (await session.requestReferenceSpace('local'));

    let granted = session.enabledFeatures ? [...session.enabledFeatures] : [...requested];
    try {
      const viewerSpace = await session.requestReferenceSpace('viewer');
      this.hitSource = await session.requestHitTestSource?.({ space: viewerSpace });
    } catch {
      this.hitSource = undefined;
    }
    if (!this.hitSource) granted = granted.filter((f) => f !== 'hit-test');

    // Reading depthUsage throws when depth sensing was not granted (WebXR Depth Sensing spec).
    let depthUsage: DepthUsage | undefined;
    if (granted.includes('depth-sensing')) {
      try {
        depthUsage = session.depthUsage;
      } catch {
        granted = granted.filter((f) => f !== 'depth-sensing');
      }
    }

    if (granted.includes('depth-sensing')) {
      const ds = session as DepthSession;
      try {
        this.depthFormat = ds.depthDataFormat === 'float32' ? 'float32' : 'uint16';
      } catch {
        this.depthFormat = 'uint16';
      }
      // Paused on the first frame (pause is refused outside an animation frame, FN-019).
      this.depthActive = true;
      this.depthWanted = false;
    }

    // Light estimation needs a probe (Lighting Estimation, section 3.2).
    if (granted.includes('light-estimation')) {
      try {
        this.lightProbe = await (session as LightSession).requestLightProbe?.();
      } catch {
        this.lightProbe = undefined;
      }
      if (!this.lightProbe) granted = granted.filter((f) => f !== 'light-estimation');
    }

    this.caps = capabilitiesFromSession({
      platform: this.kind,
      enabledFeatures: granted,
      ...(depthUsage ? { depthUsage } : {}),
      geolocation: 'geolocation' in navigator,
      orientation: orientationKind(),
    });

    session.addEventListener('select', () => host.onSelect(performance.now()));
    session.addEventListener('end', () => {
      const reason = this.ending ? 'exit' : 'system';
      const failed = this.failed;
      this.cleanup();
      if (!failed) host.onSessionEnd(reason);
    });
    renderer.setAnimationLoop((time: number, frame?: XRFrame) => this.frame(time, frame));
  }

  requestPlacement(target?: Candidate): void {
    this.placeRequested = true;
    this.placeTarget = target;
  }

  clearPlacement(): void {
    this.placeRequested = false;
    this.placeTarget = undefined;
    this.retire();
  }

  setDepthActive(on: boolean): void {
    if (this.caps?.depth !== 'cpu') return;
    // Chrome accepts pause and resume only inside an XR animation frame (FN-019):
    // the change is applied at the start of the next frame.
    this.depthWanted = on;
  }

  /** Applies a pending pause or resume of depth sensing; called inside the frame callback. */
  private applyDepthActive(): void {
    const on = this.depthWanted;
    if (on === undefined || on === this.depthActive) return;
    this.depthWanted = undefined;
    const ds = this.session as DepthSession | undefined;
    try {
      if (on) ds?.resumeDepthSensing?.();
      else ds?.pauseDepthSensing?.();
      this.depthActive = on;
    } catch {
      // Without pause and resume, reading simply stops or starts.
      this.depthActive = on;
    }
  }

  /** This frame's CPU depth buffer, copied (the platform buffer is valid only now). */
  private readDepth(
    frame: DepthFrameExtras,
    view: XRView | undefined,
    timeMs: number,
  ): DepthFrame | undefined {
    if (!this.depthActive || !view || this.caps?.depth !== 'cpu' || !frame.getDepthInformation)
      return undefined;
    let info: CpuDepthLike | null | undefined;
    try {
      info = frame.getDepthInformation(view);
    } catch {
      return undefined;
    }
    if (!info) return undefined;
    const data =
      this.depthFormat === 'float32'
        ? new Float32Array(info.data.slice(0))
        : new Uint16Array(info.data.slice(0));
    return {
      width: info.width,
      height: info.height,
      data,
      rawValueToMeters: info.rawValueToMeters,
      uvTransform: Float32Array.from(info.normDepthBufferFromNormView.matrix),
      timeMs,
    };
  }

  /** Planes for the surface tracker; undefined when plane detection was not granted. */
  private readPlanes(frame: FrameExtras): PlaneObservation[] | undefined {
    if (!this.caps?.planes || !this.refSpace) return undefined;
    const planes = frame.detectedPlanes;
    if (!planes) return [];
    const out: PlaneObservation[] = [];
    for (const plane of planes) {
      const p = frame.getPose(plane.planeSpace, this.refSpace);
      if (!p) continue;
      let id = this.planeIds.get(plane);
      if (!id) {
        this.planeCounter += 1;
        id = `xr${this.planeCounter}`;
        this.planeIds.set(plane, id);
      }
      out.push(
        observePlane({
          id,
          ...(plane.orientation === 'horizontal' || plane.orientation === 'vertical'
            ? { orientation: plane.orientation }
            : {}),
          pose: toPose(p.transform),
          polygon: plane.polygon.map((pt) => [pt.x, pt.z] as const),
          ...(plane.semanticLabel ? { label: plane.semanticLabel } : {}),
        }),
      );
    }
    return out;
  }

  /** This frame's light estimate in the reference space, or undefined without one. */
  private readLight(frame: FrameExtras): LightSample | undefined {
    const probe = this.lightProbe;
    if (!probe || !this.refSpace || !frame.getLightEstimate) return undefined;
    let estimate: LightEstimateLike | null;
    try {
      estimate = frame.getLightEstimate(probe);
    } catch {
      return undefined;
    }
    if (!estimate) return undefined;
    const i = estimate.primaryLightIntensity;
    const d = estimate.primaryLightDirection;
    const sh = estimate.sphericalHarmonicsCoefficients;
    const probePose = frame.getPose(probe.probeSpace, this.refSpace);
    const local: Vec3 = [d.x, d.y, d.z];
    const direction = probePose
      ? rotate(toPose(probePose.transform).orientation as Quat, local)
      : local;
    return {
      primary: [i.x, i.y, i.z],
      direction,
      ambient: [sh[0] ?? 0, sh[1] ?? 0, sh[2] ?? 0],
    };
  }

  private bestHit(
    frame: XRFrame,
    viewer: Vec3 | undefined,
  ): { result: XRHitTestResult; candidate: Candidate } | undefined {
    const host = this.host;
    if (!this.hitSource || !this.refSpace || !host) return undefined;
    for (const result of frame.getHitTestResults(this.hitSource)) {
      const p = result.getPose(this.refSpace);
      if (!p) continue;
      const pose = toPose(p.transform);
      const orientation = surfaceOrientation(pose.orientation as Quat);
      if (!host.acceptCandidate(orientation)) continue;
      const d = viewer ? distance(pose.position, viewer) : 0;
      if (d > this.maxDistanceM) continue;
      return { result, candidate: { pose, orientation, distanceM: d } };
    }
    return undefined;
  }

  private frame(timeMs: number, frame: XRFrame | undefined): void {
    const host = this.host;
    if (!host || !frame || !this.refSpace) return;
    const started = performance.now();
    this.applyDepthActive();
    const deltaMs = this.lastTimeMs === 0 ? 16 : Math.min(100, timeMs - this.lastTimeMs);
    this.lastTimeMs = timeMs;

    const viewerPose = frame.getViewerPose(this.refSpace);
    if (viewerPose) this.hadPose = true;
    const tracking: TrackingState = !viewerPose
      ? this.hadPose
        ? 'lost'
        : 'initializing'
      : viewerPose.emulatedPosition
        ? 'limited'
        : 'tracking';
    const viewer = viewerPose ? toPose(viewerPose.transform) : undefined;
    const hit = viewerPose ? this.bestHit(frame, viewer?.position) : undefined;
    const planes = viewerPose ? this.readPlanes(frame) : undefined;

    if (this.placeRequested) {
      this.placeRequested = false;
      const target = this.placeTarget;
      this.placeTarget = undefined;
      const near =
        hit && target && distance(hit.candidate.pose.position, target.pose.position) <= HIT_REUSE_M;
      // Content is anchored in the session's world at the snapped pose, not to the plane
      // under it: a plane can sink towards its own mirror image and take the content with
      // it (FN-024). ARCore: an anchor on a trackable is "welded" to it; one on the session
      // stays at its pose in the world (https://developers.google.com/ar/develop/anchors,
      // read 2026-12-03). A hit anchor remains only where the frame cannot make anchors.
      const at = target ?? hit?.candidate;
      if (at && frame.createAnchor) this.placeFree(frame, at, viewer);
      else if (hit && (!target || near)) this.place(hit.result, hit.candidate, target, viewer);
      else if (target) this.placeFree(frame, target, viewer);
      else host.onPlaceFailed('no-candidate');
    }

    let anchorTracked: boolean | undefined;
    if (this.anchor && viewerPose) {
      anchorTracked = frame.trackedAnchors?.has(this.anchor) ?? true;
      const p = anchorTracked ? frame.getPose(this.anchor.anchorSpace, this.refSpace) : undefined;
      if (p) host.onAnchorPose(toPose(p.transform));
    }
    const light = this.readLight(frame);
    const visibility = this.session?.visibilityState;
    const depth = this.readDepth(frame, viewerPose?.views[0], timeMs);

    host.onFrame({
      timeMs,
      deltaMs,
      loopCostMs: this.lastCostMs,
      tracking,
      ...(viewer ? { viewer } : {}),
      ...(hit ? { candidate: hit.candidate } : {}),
      ...(planes ? { planes } : {}),
      ...(visibility ? { visibility } : {}),
      ...(light ? { light } : {}),
      ...(anchorTracked !== undefined ? { anchorTracked } : {}),
      ...(depth ? { depth } : {}),
    });
    // Never draw the scene without a pose: content would stick to the screen.
    if (viewerPose) host.renderer.render(host.scene, host.camera);
    this.lastCostMs = performance.now() - started;
  }

  /**
   * Called inside the frame callback, with that frame's hit result. The anchor
   * sits on the hit (so it can follow the plane); the content goes to `target`.
   */
  private place(
    result: XRHitTestResult,
    candidate: Candidate,
    target: Candidate | undefined,
    viewer: Pose | undefined,
  ): void {
    const host = this.host;
    if (!host) return;
    const surface = candidate.orientation === 'vertical' ? 'vertical' : 'horizontal';
    const placeAt = (anchored: boolean): void =>
      host.onPlace({
        pose: candidate.pose,
        ...(target ? { target: target.pose } : {}),
        ...(viewer ? { viewer } : {}),
        surface,
        simulated: this.kind === 'emulated',
        anchored,
      });
    const create = (result as XRHitTestResult & { createAnchor?: () => Promise<XRAnchor> })
      .createAnchor;
    if (this.caps?.anchors && create) {
      create.call(result).then(
        (anchor) => {
          this.retire();
          this.anchor = anchor;
          placeAt(true);
        },
        () => placeAt(false),
      );
    } else {
      placeAt(false);
    }
  }

  /**
   * Anchors in the session's world at the target pose (the snapped candidate), or keeps
   * the content session-relative when anchors are not available.
   */
  private placeFree(frame: FrameExtras, target: Candidate, viewer: Pose | undefined): void {
    const host = this.host;
    if (!host || !this.refSpace) return;
    const surface = target.orientation === 'vertical' ? 'vertical' : 'horizontal';
    const placeAt = (anchored: boolean): void =>
      host.onPlace({
        pose: target.pose,
        ...(viewer ? { viewer } : {}),
        surface,
        simulated: this.kind === 'emulated',
        anchored,
      });
    const create = frame.createAnchor;
    if (!this.caps?.anchors || !create) {
      placeAt(false);
      return;
    }
    const [x, y, z] = target.pose.position;
    const [qx, qy, qz, qw] = target.pose.orientation;
    create
      .call(frame, new XRRigidTransform({ x, y, z }, { x: qx, y: qy, z: qz, w: qw }), this.refSpace)
      .then(
        (anchor) => {
          this.retire();
          this.anchor = anchor;
          placeAt(true);
        },
        () => placeAt(false),
      );
  }

  /** Stops using the current anchor without deleting it (FN-023). */
  private retire(): void {
    if (this.anchor) this.retired.push(this.anchor);
    this.anchor = undefined;
  }

  private cleanup(): void {
    this.host?.renderer.setAnimationLoop(null);
    if (this.host) this.host.renderer.xr.enabled = false;
    this.hitSource?.cancel();
    this.hitSource = undefined;
    this.lightProbe = undefined;
    this.depthActive = true;
    this.depthWanted = undefined;
    this.anchor = undefined;
    // The session's end releases every anchor; only our references go.
    this.retired = [];
    this.session = undefined;
    this.refSpace = undefined;
    this.caps = undefined;
  }

  async stop(): Promise<void> {
    if (!this.session) return;
    this.ending = true;
    await this.session.end().catch(() => undefined);
  }
}
