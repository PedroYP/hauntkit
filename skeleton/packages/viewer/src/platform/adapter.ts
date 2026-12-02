/**
 * The only boundary between the viewer and a platform (WebXR, the 3D
 * preview, the emulator). Modules and apps never call platform APIs directly.
 */
import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import type { Capabilities, Platform } from '../capabilities.ts';

export interface Pose {
  /** Position in metres, world space. */
  position: readonly [number, number, number];
  /** Orientation as a quaternion [x, y, z, w]. */
  orientation: readonly [number, number, number, number];
}

export interface FrameInfo {
  /** Timestamp of this frame in milliseconds. */
  timeMs: number;
  /** Time since the previous frame, in milliseconds (clamped to 100). */
  deltaMs: number;
  /** Cost of the previous loop iteration, in milliseconds. */
  loopCostMs: number;
}

export interface PlacementEvent {
  /** Pose of the anchor the content root is attached to. */
  pose: Pose;
  /** Kind of surface the content was placed on. */
  surface: 'floor' | 'table' | 'wall' | 'unknown';
  /** True when the placement came from simulation (preview). */
  simulated: boolean;
}

export interface AdapterHost {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  /** DOM layer for the viewer UI (DOM overlay root in AR). */
  overlay: HTMLElement;
  onFrame(frame: FrameInfo): void;
  onPlace(event: PlacementEvent): void;
}

export interface PlatformAdapter {
  readonly kind: Platform;
  capabilities(): Capabilities;
  start(host: AdapterHost): Promise<void>;
  stop(): Promise<void>;
}
