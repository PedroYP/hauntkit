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
import { distance, surfaceOrientation, type Quat, type Vec3 } from '../geometry.ts';
import type { AdapterHost, Candidate, PlatformAdapter, Pose, TrackingState } from './adapter.ts';

type DepthUsage = 'cpu-optimized' | 'gpu-optimized';
type SessionExtras = XRSession & { enabledFeatures?: readonly string[]; depthUsage?: DepthUsage };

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
  private anchor: XRAnchor | undefined;
  private lastTimeMs = 0;
  private lastCostMs = 0;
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

    this.caps = capabilitiesFromSession({
      platform: this.kind,
      enabledFeatures: granted,
      ...(depthUsage ? { depthUsage } : {}),
      geolocation: 'geolocation' in navigator,
      orientation: 'DeviceOrientationEvent' in window ? 'relative' : 'none',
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

  requestPlacement(): void {
    this.placeRequested = true;
  }

  clearPlacement(): void {
    this.placeRequested = false;
    this.anchor?.delete();
    this.anchor = undefined;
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

    if (this.placeRequested) {
      this.placeRequested = false;
      if (!hit) host.onPlaceFailed('no-candidate');
      else this.place(hit.result, hit.candidate, viewer);
    }

    if (this.anchor && viewerPose) {
      const tracked = frame.trackedAnchors?.has(this.anchor) ?? true;
      const p = tracked ? frame.getPose(this.anchor.anchorSpace, this.refSpace) : undefined;
      if (p) host.onAnchorPose(toPose(p.transform));
    }

    host.onFrame({
      timeMs,
      deltaMs,
      loopCostMs: this.lastCostMs,
      tracking,
      ...(viewer ? { viewer } : {}),
      ...(hit ? { candidate: hit.candidate } : {}),
    });
    // Never draw the scene without a pose: content would stick to the screen.
    if (viewerPose) host.renderer.render(host.scene, host.camera);
    this.lastCostMs = performance.now() - started;
  }

  /** Called inside the frame callback, with that frame's hit result. */
  private place(result: XRHitTestResult, candidate: Candidate, viewer: Pose | undefined): void {
    const host = this.host;
    if (!host) return;
    const surface = candidate.orientation === 'vertical' ? 'vertical' : 'horizontal';
    const placeAt = (anchored: boolean): void =>
      host.onPlace({
        pose: candidate.pose,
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
          this.anchor?.delete();
          this.anchor = anchor;
          placeAt(true);
        },
        () => placeAt(false),
      );
    } else {
      placeAt(false);
    }
  }

  private cleanup(): void {
    this.host?.renderer.setAnimationLoop(null);
    if (this.host) this.host.renderer.xr.enabled = false;
    this.hitSource?.cancel();
    this.hitSource = undefined;
    this.anchor = undefined;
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
