/**
 * The only boundary between the viewer and a platform (WebXR, the 3D
 * preview, the desktop scanning simulator). Modules and apps never call
 * platform APIs directly.
 */
import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import type { Capabilities, Platform } from '../capabilities.ts';
import type { SurfaceOrientation } from '../geometry.ts';
import type { DepthFrame } from '../depth/frame.ts';
import type { LightSample } from '../light/estimate.ts';
import type { PlaneObservation } from '../surfaces/observation.ts';

export interface Pose {
  /** Position in metres, world space. */
  position: readonly [number, number, number];
  /** Orientation as a quaternion [x, y, z, w]. */
  orientation: readonly [number, number, number, number];
}

/**
 * Tracking state of the viewer pose as the platform reports it; the recovery
 * model (`tracking/recovery.ts`) decides what people see.
 * `initializing`: no pose yet in this session (the camera is starting), which
 * must not be reported to people as a loss (FN-008).
 * `limited`: the pose is estimated (`emulatedPosition`), so it is not trusted.
 */
export type TrackingState = 'initializing' | 'tracking' | 'limited' | 'lost';

export interface Candidate {
  /** Hit pose: local +Y is the surface normal. */
  pose: Pose;
  orientation: SurfaceOrientation;
  /** Distance from the viewer, metres. */
  distanceM: number;
}

export interface FrameInfo {
  /** Timestamp of this frame in milliseconds. */
  timeMs: number;
  /** Time since the previous frame, in milliseconds (clamped to 100). */
  deltaMs: number;
  /** Cost of the previous loop iteration, in milliseconds. */
  loopCostMs: number;
  tracking: TrackingState;
  /** Viewer (camera) pose when known. */
  viewer?: Pose;
  /** Accepted hit under the screen centre, if any. */
  candidate?: Candidate;
  /**
   * Planes the platform reports this frame. Undefined when the platform has no
   * plane detection (then surfaces are not tracked at all, not "all gone").
   */
  planes?: readonly PlaneObservation[];
  /** Session visibility (WebXR `visibilityState`); undefined when the platform has none. */
  visibility?: 'visible' | 'visible-blurred' | 'hidden';
  /** Light estimate this frame, when light estimation was granted and has a value. */
  light?: LightSample;
  /** Whether the platform still tracks the placement's anchor (undefined without one). */
  anchorTracked?: boolean;
  /** This frame's depth buffer (CPU path), when depth sensing runs and has one. */
  depth?: DepthFrame;
}

export interface PlacementEvent {
  /** Pose of the anchor the content root is attached to. */
  pose: Pose;
  /**
   * Where the content should sit, when it differs from the anchor (for example
   * snapped to the surface's height while the anchor stays on the hit, so it
   * can follow the plane). The viewer offsets the content inside the anchor.
   */
  target?: Pose;
  /** Viewer pose at placement time, used to face the content to the user. */
  viewer?: Pose;
  /** Kind of surface the content was placed on. */
  surface: 'floor' | 'table' | 'wall' | 'horizontal' | 'vertical' | 'unknown';
  /** True when the placement came from simulation (preview, simulator). */
  simulated: boolean;
  /** True when a platform anchor keeps the pose; false means session-relative. */
  anchored: boolean;
  /** Placed by far placement: the ray against the floor, beyond hit-test (T09). */
  far?: boolean;
}

export interface AdapterHost {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  /** DOM layer for the viewer UI (DOM overlay root in AR). */
  overlay: HTMLElement;
  /** Surface filter from the manifest. */
  acceptCandidate(orientation: SurfaceOrientation): boolean;
  onFrame(frame: FrameInfo): void;
  /** A tap in the scene (WebXR select, or a click on the simulator canvas). */
  onSelect(nowMs: number): void;
  onPlace(event: PlacementEvent): void;
  onPlaceFailed(reason: string): void;
  /** The anchor moved (platform correction); the content root follows it. */
  onAnchorPose(pose: Pose): void;
  /** The platform ended the session (system back button, error). */
  onSessionEnd(reason: string): void;
}

export interface PlatformAdapter {
  readonly kind: Platform;
  capabilities(): Capabilities;
  start(host: AdapterHost): Promise<void>;
  stop(): Promise<void>;
  /**
   * Place on the next frame. `target` is the candidate the person saw (after
   * the grace period and snapping); without it, the adapter uses its own hit.
   */
  requestPlacement(target?: Candidate): void;
  /** Forget the current anchor. */
  clearPlacement(): void;
  /** Run or pause depth sensing, when the platform has it. */
  setDepthActive?(on: boolean): void;
}
