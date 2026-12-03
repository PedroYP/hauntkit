/**
 * 3D preview adapter: the same scene without AR, for iPhone, desktop and any
 * device without WebXR `immersive-ar`. It simulates a floor and a table and
 * places the content on the table when asked, so apps receive the same
 * `onPlace` call as in AR.
 */
import {
  BoxGeometry,
  Color,
  GridHelper,
  Group,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { previewCapabilities, type Capabilities } from '../capabilities.ts';
import { observePlane, type PlaneObservation } from '../surfaces/observation.ts';
import type { AdapterHost, PlatformAdapter, Pose } from './adapter.ts';

/** Table top height in metres (a common desk height). */
export const PREVIEW_TABLE_HEIGHT_M = 0.75;
const TABLE_SIZE_M: readonly [number, number] = [1.2, 0.7];
const FLOOR_SIZE_M = 8;

function rectangle(w: number, d: number): [number, number][] {
  return [
    [-w / 2, -d / 2],
    [w / 2, -d / 2],
    [w / 2, d / 2],
    [-w / 2, d / 2],
  ];
}

/** The simulated surfaces, reported like detected planes so the same rules apply. */
export const PREVIEW_PLANES: readonly PlaneObservation[] = [
  observePlane({
    id: 'preview-floor',
    orientation: 'horizontal',
    pose: { position: [0, 0, 0], orientation: [0, 0, 0, 1] },
    polygon: rectangle(FLOOR_SIZE_M, FLOOR_SIZE_M),
  }),
  observePlane({
    id: 'preview-table',
    orientation: 'horizontal',
    pose: { position: [0, PREVIEW_TABLE_HEIGHT_M, 0], orientation: [0, 0, 0, 1] },
    polygon: rectangle(TABLE_SIZE_M[0], TABLE_SIZE_M[1]),
  }),
];

export function buildPreviewEnvironment(): Group {
  const env = new Group();
  env.name = 'hk-preview-environment';

  const grid = new GridHelper(FLOOR_SIZE_M, 80, 0x5a5a72, 0x2a2a3a);
  grid.name = 'hk-preview-floor-grid';
  env.add(grid);

  const wood = new MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.8 });
  const top = new Mesh(new BoxGeometry(TABLE_SIZE_M[0], 0.04, TABLE_SIZE_M[1]), wood);
  top.position.set(0, PREVIEW_TABLE_HEIGHT_M - 0.02, 0);
  top.name = 'hk-preview-table-top';
  env.add(top);

  const legGeometry = new BoxGeometry(0.05, PREVIEW_TABLE_HEIGHT_M - 0.04, 0.05);
  for (const [x, z] of [
    [-0.55, -0.3],
    [0.55, -0.3],
    [-0.55, 0.3],
    [0.55, 0.3],
  ] as const) {
    const leg = new Mesh(legGeometry, wood);
    leg.position.set(x, (PREVIEW_TABLE_HEIGHT_M - 0.04) / 2, z);
    env.add(leg);
  }
  return env;
}

export class PreviewAdapter implements PlatformAdapter {
  readonly kind = 'preview' as const;
  private controls: OrbitControls | undefined;
  private environment: Object3D | undefined;
  private host: AdapterHost | undefined;
  private readonly onResize = (): void => this.resize();
  private lastTimeMs = 0;
  private lastCostMs = 0;
  private placeRequested = false;

  capabilities(): Capabilities {
    return previewCapabilities({
      geolocation: typeof navigator !== 'undefined' && 'geolocation' in navigator,
      touch: typeof window !== 'undefined' && 'ontouchstart' in window,
    });
  }

  async start(host: AdapterHost): Promise<void> {
    this.host = host;
    const { renderer, scene, camera } = host;
    const bg = getComputedStyle(document.documentElement)
      .getPropertyValue('--hk-background')
      .trim();
    scene.background = new Color(bg === '' ? '#0b0b12' : bg);

    this.environment = buildPreviewEnvironment();
    scene.add(this.environment);

    camera.position.set(0.9, 1.35, 1.25);
    this.controls = new OrbitControls(camera, renderer.domElement);
    this.controls.target.set(0, PREVIEW_TABLE_HEIGHT_M + 0.08, 0);
    this.controls.enableDamping = true;
    this.controls.minDistance = 0.3;
    this.controls.maxDistance = 6;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.update();

    window.addEventListener('resize', this.onResize);
    this.resize();
    renderer.setAnimationLoop((time: number) => this.frame(time));
  }

  requestPlacement(): void {
    this.placeRequested = true;
  }

  clearPlacement(): void {
    this.placeRequested = false;
  }

  private viewerPose(): Pose {
    const c = this.host?.camera;
    if (!c) return { position: [0, 1.4, 1], orientation: [0, 0, 0, 1] };
    return {
      position: [c.position.x, c.position.y, c.position.z],
      orientation: [c.quaternion.x, c.quaternion.y, c.quaternion.z, c.quaternion.w],
    };
  }

  private frame(timeMs: number): void {
    const host = this.host;
    if (!host) return;
    const started = performance.now();
    const deltaMs = this.lastTimeMs === 0 ? 16 : Math.min(100, timeMs - this.lastTimeMs);
    this.lastTimeMs = timeMs;
    this.controls?.update();
    const viewer = this.viewerPose();
    if (this.placeRequested) {
      this.placeRequested = false;
      host.onPlace({
        pose: { position: [0, PREVIEW_TABLE_HEIGHT_M, 0], orientation: [0, 0, 0, 1] },
        viewer,
        surface: 'table',
        simulated: true,
        anchored: true,
      });
    }
    host.onFrame({
      timeMs,
      deltaMs,
      loopCostMs: this.lastCostMs,
      tracking: 'tracking',
      viewer,
      planes: PREVIEW_PLANES,
    });
    host.renderer.render(host.scene, host.camera);
    this.lastCostMs = performance.now() - started;
  }

  /**
   * Viewport size is read here only, never per frame. The drawing buffer
   * follows the canvas element's CSS size (set by the stylesheet).
   */
  private resize(): void {
    const host = this.host;
    if (!host) return;
    const canvas = host.renderer.domElement;
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    host.renderer.setSize(width, height, false);
    host.camera.aspect = width / Math.max(1, height);
    host.camera.updateProjectionMatrix();
  }

  async stop(): Promise<void> {
    const host = this.host;
    if (!host) return;
    host.renderer.setAnimationLoop(null);
    window.removeEventListener('resize', this.onResize);
    this.controls?.dispose();
    this.controls = undefined;
    if (this.environment) host.scene.remove(this.environment);
    this.environment = undefined;
    this.host = undefined;
  }
}
