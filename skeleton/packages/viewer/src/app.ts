/**
 * createARApp: the single entry point of an AR app built on HauntKit.
 *
 * It validates the manifest, resolves language, theme and capabilities,
 * picks a platform adapter, sets up modules in dependency order, runs the
 * stage and placement rules, and calls the app's lifecycle hooks. Platform
 * APIs are only touched by adapters.
 */
import {
  DirectionalLight,
  Group,
  HemisphereLight,
  PerspectiveCamera,
  Quaternion,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import {
  deviceTier,
  evaluateRequirements,
  type Capabilities,
  type DeviceTier,
  type RequirementResult,
} from './capabilities.ts';
import {
  ConfigError,
  parseManifest,
  parseTheme,
  type Manifest,
  type ManifestInput,
  type Theme,
  type ThemeInput,
} from './config.ts';
import { createEventLog, type EventLog } from './events.ts';
import { createVec3Filter, RETICLE_FILTER } from './filters/one-euro.ts';
import {
  acceptsSurface,
  distance,
  faceUserYaw,
  quatConjugate,
  rotate,
  yawQuat,
  type Quat,
  type Vec3,
} from './geometry.ts';
import enStrings from './i18n/locales/en.json';
import esStrings from './i18n/locales/es.json';
import {
  createTranslator,
  LANGUAGE_STORAGE_KEY,
  mergeDictionaries,
  resolveLanguage,
  type Dictionaries,
  type Translator,
} from './i18n/strings.ts';
import { createDispatcher, type HookError } from './lifecycle.ts';
import { orderModules, type ModuleDescriptor } from './modules.ts';
import {
  INITIAL_PLACEMENT,
  reducePlacement,
  type PlacementInput,
  type PlacementState,
  type Stage,
} from './placement.ts';
import type {
  AdapterHost,
  FrameInfo,
  PlacementEvent,
  PlatformAdapter,
  Pose,
} from './platform/adapter.ts';
import { PreviewAdapter } from './platform/preview.ts';
import {
  choosePlatform,
  readUrlFlags,
  type PlatformChoice,
  type PreviewReason,
} from './platform/select.ts';
import { WebXRAdapter } from './platform/webxr.ts';
import { farHit, farWords, type FarHit } from './places/far.ts';
export { farWords } from './places/far.ts';
import {
  createDeviceSignals,
  createMotionProbe,
  isHandheld,
  sensorSupport,
} from './platform/device.ts';
import { SUPPORT_CHECK } from './depth/rules.ts';
import {
  initialQuality,
  PREVIEW_PIXEL_RATIO_BY_TIER,
  stepQuality,
  SURFACE_FILLS_BY_TIER,
  type QualityState,
} from './quality/controller.ts';
import { createFrameStats } from './stats.ts';
import { IDLE } from './session/idle.ts';
import { createCare, type LineText } from './tracking/care.ts';
import { EMPTY_GRACE, graceCandidate, snapCandidate, type Snapped } from './surfaces/candidate.ts';
import {
  FLOOR_RULES,
  REFLECTION,
  seenThroughWall,
  type ClassifiedSurface,
} from './surfaces/classify.ts';
import { scanHint, SCAN_HINT_KEYS } from './surfaces/guidance.ts';
import { toWorld, type PlaneObservation } from './surfaces/observation.ts';
import { pointsNotUnder, polygonCentroid } from './surfaces/polygon.ts';
import { correctionDoubt, correctionsFor } from './surfaces/plausible.ts';
import {
  classifiedByKey,
  confirmFloorByDepth,
  correctSurfaceKind,
  EMPTY_SURFACES,
  floorNear,
  forgetSurfaces,
  redetectFloor,
  reevaluateSurfaces,
  shiftSurfaceFloor,
  snapTargets,
  stepSurfaces,
  surfaceByKey,
  surfaceCounts,
  type SurfaceSystem,
} from './surfaces/system.ts';
import type { Correction } from './surfaces/tracker.ts';
import { applyTheme } from './theme.ts';
import {
  createBar,
  type Bar,
  type Hand,
  type Item,
  type Level,
  type SettingItem,
} from './ui/bar.ts';
import type { Insets } from './ui/edge.ts';
import { createEdgeIndicators, type EdgeTarget } from './ui/edge-indicators.ts';
import { barLayout, rotateTo, screenShape, type ScreenShape } from './ui/orientation.ts';
import { createReticle } from './ui/reticle.ts';
import { createDimmer, dimAlpha, dimLevels, nextDimLevel } from './ui/dimmer.ts';
import { createSurfaceChips, type ChipItem } from './ui/surface-chips.ts';
import { createSurfaceOverlay, type OverlayItem, type VisibleKind } from './ui/surface-overlay.ts';
import { renderErrorScreen, renderStartScreen } from './ui/start-screen.ts';

export const VIEWER_STRINGS: Dictionaries = { en: enStrings, es: esStrings };

/** Translucent surface fills drawn at once while scanning (nearest first). */
export const MAX_SURFACE_FILLS = 8;

export type { Stage } from './placement.ts';

export type SurfaceWanted = 'horizontal' | 'vertical' | 'any';

/** What an aiming tool adds (FN-036): its scene-tap action and the reticle's colour. */
export interface AimOptions {
  onTap?: () => void;
  /** CSS colour of the reticle's ring while this tool aims. */
  colour?: string;
}

/** The reticle's target, for tools (T09). */
export interface CandidateInfo {
  position: Vec3;
  orientation: 'horizontal' | 'vertical';
  /** From far placement: the ray against the floor. */
  far: boolean;
  distanceM: number;
  /** Far only: distance error from a 0.5° pitch error, metres. */
  uncertaintyM?: number;
  /** The kind of surface under the reticle, when known. */
  surface?: 'floor' | 'table' | 'wall' | 'side';
}

/** `waiting`: the guard can measure, but has no measurement yet; no far target meanwhile. */
export type FarVerdict = 'clear' | 'blocked' | 'waiting';
export type FarGuard = (point: Vec3) => FarVerdict;

export interface ViewerModule extends ModuleDescriptor {
  setup?(ctx: ARAppContext): void | Promise<void>;
  onFrame?(ctx: ARAppContext, frame: FrameInfo): void;
  /** A session started (its world coordinates are new). */
  onSessionStart?(ctx: ARAppContext): void;
  /** The session ended; world coordinates of this session are no longer valid. */
  onSessionEnd?(ctx: ARAppContext): void;
  dispose?(): void;
  /** A compact state added to the viewer's telemetry under `modules.<id>`. */
  telemetry?(): Record<string, unknown>;
}

export interface ARAppHooks {
  build?(ctx: ARAppContext): void | Promise<void>;
  onStart?(ctx: ARAppContext): void;
  onPlace?(ctx: ARAppContext, placement: PlacementEvent): void;
  onFrame?(ctx: ARAppContext, frame: FrameInfo): void;
  onQualityChange?(ctx: ARAppContext, tier: DeviceTier): void;
  onReset?(ctx: ARAppContext): void;
  onExit?(ctx: ARAppContext): void;
}

/** Factories for adapters that are not always loaded. */
export interface AdapterFactories {
  webxr?: (request: Manifest['capabilities']) => PlatformAdapter;
  emulated?: (request: Manifest['capabilities']) => Promise<PlatformAdapter>;
}

export interface ARAppConfig extends ARAppHooks {
  manifest: ManifestInput;
  /** App strings per language; they override viewer strings with the same key. */
  strings?: Dictionaries;
  theme?: ThemeInput;
  modules?: ViewerModule[];
  /** Where to mount the viewer. Defaults to document.body. */
  container?: HTMLElement;
  adapters?: AdapterFactories;
}

export interface ARAppContext {
  readonly manifest: Manifest;
  readonly theme: Theme;
  readonly i18n: Translator;
  readonly events: EventLog;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly renderer: WebGLRenderer;
  /** Follows the placement anchor. */
  readonly anchorRoot: Group;
  /** Where apps add their content (child of anchorRoot). Metres, +Y up, +Z faces the user. */
  readonly content: Group;
  readonly overlay: HTMLElement;
  choice(): PlatformChoice;
  capabilities(): Capabilities;
  requirements(): RequirementResult;
  tier(): DeviceTier;
  stage(): Stage;
  placed(): boolean;
  /** Whether the current placement is kept by a platform anchor. */
  anchored(): boolean;
  lastError(): HookError | undefined;
  /** Starts the chosen platform (called by the start button, inside the user gesture). */
  start(): Promise<void>;
  /** Removes the placement, returns to scanning and calls onReset. */
  reset(): void;
  /** Stops the platform, returns to the intro and calls onExit. */
  exit(): Promise<void>;
  /** A UI mode that owns touches (menus, tools) must capture placement while open. */
  setCapture(owner: string, active: boolean): void;
  /** World height of the remembered floor, when one is known. */
  floorY(): number | undefined;
  /** What the reticle points at now (near hit, or far placement), if anything. */
  candidate(): CandidateInfo | undefined;
  /**
   * A tool aims with the reticle (marks, spaces): the reticle shows outside scanning
   * too, and candidates of `surface` orientation are accepted while any tool aims.
   * Options: with `onTap`, a tap in the scene calls it (the latest aiming tool's); without,
   * the tap gets a notice to use the bar. `colour` tints the reticle's ring.
   */
  setAiming(owner: string, on: boolean, surface?: SurfaceWanted, options?: AimOptions): void;
  /** Run or pause the platform's depth sensing (it costs power; modules ask for it). */
  setDepthActive(on: boolean): void;
  /**
   * A module that measures real distances checks far targets (PL-01): for a far point
   * (world), is something real in front of it, or must the target wait for a first
   * measurement? One guard at a time; undefined removes it.
   */
  setFarGuard(guard: FarGuard | undefined): void;
  /**
   * Depth measured the real surface under the placed content at world height `y` (TR-19):
   * the content moves onto it when it is 3 cm or more away (announced), and when it rests
   * on the floor the floor memory takes the measured height.
   */
  confirmSupport(y: number): void;
  /** The AR interface: bottom bar, levels, confirmations, notices, hints, edge indicators. */
  readonly ui: ViewerUI;
}

export interface ViewerUI {
  /** Adds a root bar button; returns a function that removes it. */
  button: Bar['button'];
  menu: Bar['menu'];
  confirm: Bar['confirm'];
  notice: Bar['notice'];
  hint: Bar['hint'];
  edge: { track(id: string, target: EdgeTarget): () => void };
  /**
   * The Surfaces section (requirement 9 of viewer-surfaces): what the viewer understood,
   * with corrections, looking for the floor again and forgetting all. Put item() in
   * the app's settings level; open() opens it directly. Content stays placed.
   */
  surfaces: {
    item(): Item;
    open(): void;
    reviewing(): boolean;
  };
  /**
   * The settings gear (UI-12): the app adds its settings to the column the ⚙ unfolds,
   * next to the viewer's own (the camera dimmer, Surfaces, the hand). Returns a remover.
   */
  settings: { add(item: SettingItem): () => void };
  /**
   * Space the bar takes at each screen edge, in CSS px: at the bottom, or on a side in
   * landscape (UI-13). Labels and HUD elements an app draws over the scene keep out of it.
   */
  insets(): Insets;
}

/** Which corner holds the settings gear, kept on this device. */
const HAND_STORAGE_KEY = 'hk.viewer.hand';
function storedHand(): Hand {
  try {
    return window.localStorage.getItem(HAND_STORAGE_KEY) === 'left' ? 'left' : 'right';
  } catch {
    return 'right';
  }
}

function storedLanguage(): string | null {
  try {
    return window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
  } catch {
    return null;
  }
}

function storeLanguage(lang: string): void {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // storage can be unavailable (private mode); the choice then lasts the session
  }
}

async function probeWebXR(): Promise<{ hasWebXR: boolean; arSupported: boolean }> {
  const xr = (navigator as Navigator & { xr?: XRSystem }).xr;
  if (!xr) return { hasWebXR: false, arSupported: false };
  try {
    return { hasWebXR: true, arSupported: await xr.isSessionSupported('immersive-ar') };
  } catch {
    return { hasWebXR: true, arSupported: false };
  }
}

function hardware(): { memoryGB?: number; cores?: number } {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return {
    ...(typeof nav.deviceMemory === 'number' ? { memoryGB: nav.deviceMemory } : {}),
    ...(typeof nav.hardwareConcurrency === 'number' ? { cores: nav.hardwareConcurrency } : {}),
  };
}

function failureReason(err: unknown): PreviewReason {
  return err instanceof DOMException && err.name === 'NotAllowedError' ? 'denied' : 'failed';
}

export async function createARApp(config: ARAppConfig): Promise<ARAppContext> {
  const container = config.container ?? document.body;

  let manifest: Manifest;
  let theme: Theme;
  try {
    manifest = parseManifest(config.manifest);
    theme = parseTheme(config.theme);
  } catch (err) {
    if (err instanceof ConfigError) renderErrorScreen(container, err.message);
    throw err;
  }

  const flags = readUrlFlags(window.location.search);
  const dictionaries = mergeDictionaries(VIEWER_STRINGS, config.strings ?? {});
  const i18n = createTranslator(
    dictionaries,
    resolveLanguage({
      available: Object.keys(dictionaries),
      query: flags.lang,
      stored: storedLanguage(),
      browser: navigator.languages,
    }),
  );
  i18n.onChange((next) => {
    storeLanguage(next);
    document.documentElement.lang = next;
  });
  document.documentElement.lang = i18n.lang;
  applyTheme(theme, document.documentElement);

  const events = createEventLog();
  const dispatcher = createDispatcher<ARAppHooks>(config, (e) =>
    events.push('hook-error', { hook: e.hook, message: e.message }),
  );

  const factories: Required<AdapterFactories> = {
    webxr: config.adapters?.webxr ?? ((request) => new WebXRAdapter(request)),
    emulated:
      config.adapters?.emulated ??
      (async (request) => (await import('./platform/emulated.ts')).createEmulatedAdapter(request)),
  };

  // The emulator must install its WebXR runtime before anything probes navigator.xr.
  const emulatedAdapter =
    flags.emulate && !flags.forcePreview
      ? await factories.emulated(manifest.capabilities)
      : undefined;
  const webxr = await probeWebXR();
  let choice: PlatformChoice = choosePlatform({
    ...webxr,
    emulate: emulatedAdapter !== undefined,
    forcePreview: flags.forcePreview,
    webxrAdapter: true,
  });

  let adapter: PlatformAdapter;
  if (choice.platform === 'emulated' && emulatedAdapter) adapter = emulatedAdapter;
  else if (choice.platform === 'webxr') adapter = factories.webxr(manifest.capabilities);
  else adapter = new PreviewAdapter();
  events.setMode(choice.platform);
  events.push('platform', { platform: choice.platform, reason: choice.reason ?? null });

  let capabilities = adapter.capabilities();
  let requirements = evaluateRequirements(capabilities, manifest.capabilities, manifest.fallback);
  // AR support was probed but the session has not started: treat AR as possible until it does.
  if (choice.platform !== 'preview') requirements = { mode: 'ar', missing: [] };
  let tier = deviceTier({ caps: capabilities, ...hardware() });

  const renderer = new WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.domElement.classList.add('hk-canvas');
  container.appendChild(renderer.domElement);

  const scene = new Scene();
  const camera = new PerspectiveCamera(
    60,
    window.innerWidth / Math.max(1, window.innerHeight),
    0.01,
    200,
  );
  // Default lights; in AR they follow the room's light estimate (requirements 4.1 to 4.3).
  const LIGHT_DEFAULTS = { ambient: 1.4, sun: 1.6, sunDistanceM: 3.5 } as const;
  const hemisphere = new HemisphereLight(0xffffff, 0x404050, LIGHT_DEFAULTS.ambient);
  scene.add(hemisphere);
  const sun = new DirectionalLight(0xffffff, LIGHT_DEFAULTS.sun);
  sun.position.set(1.5, 3, 1);
  scene.add(sun);
  const applyLight = (light: { scale: number; tint: Vec3; direction?: Vec3 }): void => {
    hemisphere.intensity = LIGHT_DEFAULTS.ambient * light.scale;
    sun.intensity = LIGHT_DEFAULTS.sun * light.scale;
    sun.color.setRGB(light.tint[0], light.tint[1], light.tint[2]);
    const d = light.direction;
    // A light from below the horizon would leave the top of every object dark: keep it above.
    if (d && d[1] > 0.05)
      sun.position.set(
        d[0] * LIGHT_DEFAULTS.sunDistanceM,
        d[1] * LIGHT_DEFAULTS.sunDistanceM,
        d[2] * LIGHT_DEFAULTS.sunDistanceM,
      );
  };
  const resetLight = (): void => {
    hemisphere.intensity = LIGHT_DEFAULTS.ambient;
    sun.intensity = LIGHT_DEFAULTS.sun;
    sun.color.setRGB(1, 1, 1);
    sun.position.set(1.5, 3, 1);
  };

  const anchorRoot = new Group();
  anchorRoot.name = 'hk-anchor-root';
  anchorRoot.visible = false;
  const content = new Group();
  content.name = 'hk-content';
  anchorRoot.add(content);
  scene.add(anchorRoot);

  // The camera dimmer (UI-11): drawn first, under every piece of content.
  const dimmer = createDimmer();
  scene.add(dimmer.mesh);
  const dimSteps = manifest.dimmer === false ? [] : dimLevels(manifest.dimmer.steps);
  let dimIndex = 0;

  const reticle = createReticle();
  reticle.setColors(theme.accent, '#82b1ff');
  reticle.setKindColours({ floor: theme.accent });
  scene.add(reticle.object);
  const surfaceOverlay = createSurfaceOverlay();
  surfaceOverlay.setColours({ floor: theme.accent });
  scene.add(surfaceOverlay.object, surfaceOverlay.occluders);

  const overlay = document.createElement('div');
  overlay.className = 'hk-overlay';
  container.appendChild(overlay);

  let placement: PlacementState = INITIAL_PLACEMENT;
  let anchored = false;
  let switching = false;
  let lastPresent = false;
  let lastTracking: FrameInfo['tracking'] = 'initializing';
  // Surfaces (T06): tracked planes, the effective candidate and what it lies on.
  let surfaces: SurfaceSystem = EMPTY_SURFACES;
  let surfaceClockMs = 0;
  // Far placement and aiming tools (T09).
  let farHitNow: FarHit | undefined;
  let farGuard: FarGuard | undefined;
  let lastFarVerdict: FarVerdict = 'clear';
  let requestedFar = false;
  /** Modules that aim with the reticle outside scanning (marks), and what they accept. */
  const aimers = new Map<string, SurfaceWanted>();
  /** Aiming tools' options: the latest tool's tap handler and colour win (FN-036). */
  const aimTools = new Map<string, AimOptions>();
  const latestAim = <K extends keyof AimOptions>(key: K): AimOptions[K] | undefined =>
    [...aimTools.values()].map((o) => o[key]).findLast((v) => v !== undefined);
  let lastAimTapNoticeMs = -Infinity;
  const aimingSurface = (): SurfaceWanted | undefined => {
    const wanted = new Set(aimers.values());
    if (wanted.size === 0) return undefined;
    if (wanted.has('any') || wanted.size > 1) return 'any';
    return [...wanted][0];
  };
  let grace = EMPTY_GRACE;
  const reticleFilter = createVec3Filter(RETICLE_FILTER);
  let effective: Snapped | undefined;
  /** Surface the requested placement lies on, and the one the content rests on. */
  let requestedSurfaceKey: string | undefined;
  let placedSurfaceKey: string | undefined;
  /** The kind of surface the content was placed on (the support check uses it, TR-19). */
  let placedOn: PlacementEvent['surface'] | undefined;
  /** Surface under the reticle, named on the bar's surface button. */
  let reticleSurface: { key: string; text: string } | undefined;
  let floorShiftM = 0;
  // Field diagnostics (read through window.__hk in development builds):
  // raw hit-test changes against candidate changes after the grace period (FN-006),
  // and the hit-to-surface offsets that snapping corrected (TR-07).
  const diag = { hitChanges: 0, candidateChanges: 0, lastRaw: false, offsets: [] as number[] };
  let lastOffsetSampleMs = 0;
  const frameStats = createFrameStats();
  // Tracking care (T07): recovery, announced moves, light, idle time, adaptive quality.
  const care = createCare();
  const signals = createDeviceSignals();
  let quality: QualityState = initialQuality(tier);
  let lastQualityMs = 0;
  let touched = false;
  let offerReplace = false;
  let inSession = false;
  /** Why the viewer ended the last session, shown on the start screen. */
  let endNote: LineText | undefined;
  let lastLight: { scale: number; raw?: number } = { scale: 1 };
  // Development helpers (window.__hk.simulate): a forced loss and an anchor offset.
  let simLoss: { untilMs: number; tracking: FrameInfo['tracking'] } | undefined;
  let simAnchorOffset: Vec3 = [0, 0, 0];
  let lastRawAnchor: Pose | undefined;
  container.addEventListener('pointerdown', () => (touched = true), { capture: true });
  document.body.dataset.stage = placement.stage;
  document.body.dataset.platform = choice.platform;

  const modules = orderModules(config.modules ?? []);

  // `ctx` is declared further down; the closures below only run after that.

  const bar = createBar(overlay, {
    i18n,
    onControlTouch: (nowMs) => dispatchPlacement({ type: 'controlTouch', nowMs }),
    // An open level owns the touches: no placement while it is open (UI-10).
    onDepthChange: (depth) =>
      dispatchPlacement({ type: 'capture', owner: 'ui-level', active: depth > 0 }),
    // UI actions go to the event log, so a phone session can tell who did what.
    onEvent: (type, data) => events.push(type, data),
    // The dock grows when a level opens, and in landscape the bar is a side column:
    // arrows and chips keep out of it (FN-017, UI-13).
    onInsets: (insets) => {
      edges.setInsets(insets);
      chips.setInsets(insets);
    },
  });
  const edges = createEdgeIndicators(overlay, i18n);
  const chips = createSurfaceChips(overlay);

  // Orientation (UI-13): the bar's layout follows the screen's shape, and a handheld
  // device held the other way is asked to turn. Chrome keeps the orientation an AR
  // session starts in, so in AR this only changes on the start screen.
  let rotateNow: ScreenShape | undefined;
  const applyOrientation = (): void => {
    const shape = screenShape(window.innerWidth, window.innerHeight);
    bar.setLayout(barLayout(manifest.orientation, shape));
    document.body.dataset.layout = bar.layout();
    const turn = rotateTo(manifest.orientation, shape, isHandheld());
    if (turn !== rotateNow && inSession) events.push('rotate-request', { to: turn ?? null });
    rotateNow = turn;
  };
  applyOrientation();
  window.addEventListener('resize', applyOrientation);

  /** "Floor", "Table?", "Table · 74 cm", "Wall", "Side". */
  const surfaceName = (c: ClassifiedSurface): string => {
    const key =
      c.doubt && (c.kind === 'table' || c.kind === 'floor')
        ? `viewer.surface.${c.kind}Doubt.label`
        : `viewer.surface.${c.kind}.label`;
    const name = i18n.t(key);
    if (c.kind !== 'table' || c.heightAboveFloorM === undefined) return name;
    return i18n.t('viewer.surface.height.label', {
      name,
      height: Math.round(c.heightAboveFloorM * 100),
    });
  };
  const visibleKind = (c: ClassifiedSurface | undefined): VisibleKind | undefined =>
    c && c.kind !== 'ignored' ? c.kind : undefined;
  /** Surfaces the person marked "No es superficie": outlined, and reachable to take it back. */
  const struckTargets = () =>
    surfaces.tracker.surfaces
      .filter((s) => s.stable && s.correction === 'ignored')
      .map((s) => ({ key: s.key, plane: s.published }));

  /** Applies a correction (or `undefined`: back to detection) and says what changed. */
  const applyCorrection = (key: string, kind: Correction | undefined): void => {
    surfaces = correctSurfaceKind(surfaces, key, kind);
    events.push('surface-corrected', { key, kind: kind ?? 'auto' });
    if (kind === 'floor') bar.notice('viewer.surface.floorSet.toast');
    else if (kind === undefined) bar.notice('viewer.surface.auto.toast');
    else
      bar.notice('viewer.surface.marked.toast', { name: i18n.t(`viewer.surface.${kind}.label`) });
  };

  /**
   * The person tells the viewer what a surface is (requirements 2.7, 5.2, 8.3, 9.3).
   * Choices fit the surface's orientation; "Automatic" gives it back to detection.
   * An answer that contradicts the measured heights is asked once more (FN-022).
   */
  const openSurfaceLevel = (key: string): void => {
    const LEVEL_ID = 'hk-surface-fix';
    const AUTO = 'auto';
    const surface = surfaceByKey(surfaces, key);
    if (!surface) return;
    const options = correctionsFor(surface.published.orientation);
    bar.menu.open({
      id: LEVEL_ID,
      title: 'viewer.surface.title',
      legend: 'viewer.surface.legend',
      items: () => [
        {
          type: 'options',
          label: 'viewer.surface.title',
          value: () => surfaceByKey(surfaces, key)?.correction ?? AUTO,
          // After "No es superficie", taking it back comes first (FN-032).
          choices: (() => {
            const kinds = options.map((k) => ({
              value: k as string,
              label: `viewer.surface.${k}.label`,
            }));
            const auto = { value: AUTO, label: 'viewer.surface.auto.label' };
            return surface.correction === 'ignored' ? [auto, ...kinds] : [...kinds, auto];
          })(),
          onChoose: (value) => {
            bar.menu.close(LEVEL_ID);
            if (value === AUTO) {
              applyCorrection(key, undefined);
              return;
            }
            const kind = options.find((k) => k === value);
            if (!kind) return;
            const doubt = correctionDoubt(surfaces, key, kind);
            if (!doubt) {
              applyCorrection(key, kind);
              return;
            }
            events.push('surface-correction-doubt', { key, kind, ...doubt });
            void bar
              .confirm({
                title:
                  kind === 'floor'
                    ? 'viewer.surface.isFloor.title'
                    : 'viewer.surface.isTable.title',
                text: () => i18n.t(`viewer.surface.doubt.${doubt.reason}.legend`, { cm: doubt.cm }),
                action: 'viewer.surface.markAnyway.label',
                icon: '◇',
              })
              .then((yes) => {
                if (yes) applyCorrection(key, kind);
              });
          },
        },
      ],
    });
  };

  // The Surfaces section (requirement 9): look at what was understood, at any stage,
  // without losing the placed content; correct, look for the floor again, or forget all.
  const REVIEW_ID = 'hk-surfaces';
  let reviewing = false;
  let lastSummary = '';
  const surfacesSummary = (): string => {
    const c = surfaceCounts(surfaces);
    const parts: string[] = [];
    if (c.floor > 0) parts.push(i18n.t('viewer.surface.floor.label'));
    if (c.table > 0) parts.push(i18n.t('viewer.surfaces.tables.label', { n: c.table }));
    if (c.unknown > 0) parts.push(i18n.t('viewer.surfaces.unsure.label', { n: c.unknown }));
    if (c.wall > 0) parts.push(i18n.t('viewer.surfaces.walls.label', { n: c.wall }));
    // The level's title says what the list is; the list alone fits a 360 px line.
    return parts.length === 0 ? i18n.t('viewer.surfaces.none.legend') : parts.join(' · ');
  };
  /** The level; building it starts the review (the bar builds it as it opens). */
  const surfacesLevel = (): Level => {
    reviewing = true;
    aimers.set(REVIEW_ID, 'any');
    events.push('surfaces-review', { stage: placement.stage });
    return {
      id: REVIEW_ID,
      title: 'viewer.surfaces.title',
      legend: () => (reticleSurface ? i18n.t('viewer.surfaces.aim.legend') : surfacesSummary()),
      items: () => [
        {
          type: 'button',
          icon: '◇',
          label: () => reticleSurface?.text ?? '',
          help: 'viewer.surface.fix.hint',
          hidden: () => reticleSurface === undefined,
          onPress: () => {
            if (reticleSurface) openSurfaceLevel(reticleSurface.key);
          },
        },
        {
          type: 'button',
          icon: '⌖',
          label: 'viewer.surfaces.floorAgain.label',
          help: 'viewer.surfaces.floorAgain.hint',
          // Always enabled: a state painted once would go stale as the floor comes and goes.
          onPress: () => {
            surfaces = redetectFloor(surfaces);
            events.push('surfaces-floor-again');
            bar.notice('viewer.surfaces.floorAgain.toast');
          },
        },
        {
          type: 'button',
          icon: '↺',
          label: 'viewer.surfaces.reevaluate.label',
          help: 'viewer.surfaces.reevaluate.hint',
          // Drops every answer: asked first (UI-06), surfaces themselves stay (FN-032).
          onPress: () => {
            void bar
              .confirm({
                title: 'viewer.confirm.reevaluate.title',
                text: 'viewer.confirm.reevaluate.legend',
                action: 'viewer.surfaces.reevaluate.label',
                icon: '↺',
              })
              .then((yes) => {
                if (!yes) return;
                surfaces = reevaluateSurfaces(surfaces);
                events.push('surfaces-reevaluated');
                bar.notice('viewer.surfaces.reevaluated.toast');
              });
          },
        },
        {
          type: 'button',
          icon: '♻',
          label: 'viewer.surfaces.forget.label',
          danger: true,
          onPress: () => {
            void bar
              .confirm({
                title: 'viewer.confirm.forgetSurfaces.title',
                text: 'viewer.confirm.forgetSurfaces.legend',
                action: 'viewer.surfaces.forget.label',
                icon: '♻',
              })
              .then((yes) => {
                if (!yes) return;
                surfaces = forgetSurfaces(surfaces);
                alternateCache.clear();
                placedSurfaceKey = undefined;
                events.push('surfaces-forgotten');
                bar.notice('viewer.surfaces.forgotten.toast');
              });
          },
        },
      ],
      onClose: () => {
        reviewing = false;
        aimers.delete(REVIEW_ID);
      },
    };
  };
  const surfacesUI: ViewerUI['surfaces'] = {
    item: () => ({
      type: 'submenu',
      icon: '◇',
      label: 'viewer.surfaces.label',
      help: 'viewer.surfaces.hint',
      level: surfacesLevel,
    }),
    open: () => bar.menu.open(surfacesLevel()),
    reviewing: () => reviewing,
  };

  // Exit is always available; it asks first only when something would be lost (UI-06).
  bar.button({
    id: 'hk-exit',
    icon: '✕',
    label: 'viewer.exit.label',
    phase: 'always',
    onPress: () => {
      if (!placement.placed) {
        void ctx.exit();
        return;
      }
      void bar
        .confirm({
          title: 'viewer.confirm.exit.title',
          text: 'viewer.confirm.exit.legend',
          action: 'viewer.exit.label',
          icon: '✕',
        })
        .then((yes) => {
          if (yes) void ctx.exit();
        });
    },
  });
  bar.button({
    id: 'hk-reset',
    icon: '↺',
    label: 'viewer.reset.label',
    phase: 'experience',
    onPress: () => {
      void bar
        .confirm({
          title: 'viewer.confirm.reset.title',
          text: 'viewer.confirm.reset.legend',
          action: 'viewer.reset.label',
          icon: '↺',
        })
        .then((yes) => {
          if (yes) ctx.reset();
        });
    },
  });
  // While scanning, the surface under the reticle can be corrected (5.2).
  bar.button({
    id: 'hk-surface',
    icon: '◇',
    label: () => reticleSurface?.text ?? '',
    help: 'viewer.surface.fix.hint',
    phase: 'scanning',
    hidden: () => reticleSurface === undefined,
    onPress: () => {
      if (reticleSurface) openSurfaceLevel(reticleSurface.key);
    },
  });
  // The viewer's settings, in the column the gear unfolds (UI-12). The camera dimmer
  // sits closest to the gear (UI-11): one tap, one step, the value in its label.
  bar.settings.add({
    id: 'hk-dim',
    type: 'button',
    icon: '◐',
    label: () =>
      i18n.t('viewer.dim.setting.label', {
        pct: Math.round((1 - (dimSteps[dimIndex] ?? 0)) * 100),
      }),
    help: 'viewer.dim.hint',
    phase: 'experience',
    order: 0,
    hidden: () => dimSteps.length < 2 || adapter.kind === 'preview',
    onPress: () => {
      dimIndex = nextDimLevel(dimIndex, dimSteps.length);
      events.push('dim', { level: dimSteps[dimIndex] ?? 0 });
      bar.menu.refresh();
    },
  });
  // The kit's Surfaces section, the same in every app (TR-18).
  const surfacesSetting = surfacesUI.item();
  if (surfacesSetting.type !== 'node')
    bar.settings.add({ ...surfacesSetting, id: 'hk-surfaces', order: 90 });
  // The other hand: the gear and its column move to the left corner (UI-12).
  bar.settings.setHand(storedHand());
  bar.settings.add({
    id: 'hk-hand',
    type: 'toggle',
    icon: '✋',
    label: 'viewer.hand.label',
    help: 'viewer.hand.hint',
    order: 100,
    checked: () => bar.settings.hand() === 'left',
    onToggle: (left) => {
      const hand: Hand = left ? 'left' : 'right';
      bar.settings.setHand(hand);
      try {
        window.localStorage.setItem(HAND_STORAGE_KEY, hand);
      } catch {
        // storage blocked: the choice lasts until the page closes
      }
      events.push('hand', { hand });
    },
  });
  // After 5 s without tracking, placing again is offered next to Exit (requirement 1.3).
  bar.button({
    id: 'hk-recover-reset',
    icon: '↺',
    label: 'viewer.reset.label',
    phase: 'always',
    hidden: () => !offerReplace,
    onPress: () => {
      void bar
        .confirm({
          title: 'viewer.confirm.reset.title',
          text: 'viewer.confirm.reset.legend',
          action: 'viewer.reset.label',
          icon: '↺',
        })
        .then((yes) => {
          if (yes) ctx.reset();
        });
    },
  });

  /** After a long loss, the person says whether the content is still in place (1.5). */
  const askStale = (lostS: number): void => {
    const LEVEL_ID = 'hk-recover-check';
    bar.menu.open({
      id: LEVEL_ID,
      title: 'viewer.recovery.check.title',
      legend: () => i18n.t('viewer.recovery.check.legend', { s: lostS }),
      viewer: true,
      items: [
        {
          type: 'button',
          label: 'viewer.recovery.keep.label',
          icon: '✓',
          onPress: () => {
            events.push('recovery-check', { answer: 'keep' });
            bar.menu.close(LEVEL_ID);
          },
        },
        {
          type: 'button',
          label: 'viewer.reset.label',
          icon: '↺',
          onPress: () => {
            events.push('recovery-check', { answer: 'reset' });
            bar.menu.close(LEVEL_ID);
            ctx.reset();
          },
        },
      ],
    });
  };

  /**
   * Points inside a surface where its chip may go when the centre is out of view
   * (FN-014): between the centroid and each vertex. Cached per published version.
   */
  const alternateCache = new Map<string, { version: number; points: Vec3[] }>();
  function chipAlternates(key: string, version: number, plane: PlaneObservation): Vec3[] {
    const cached = alternateCache.get(key);
    if (cached?.version === version) return cached.points;
    const poly = plane.polygon;
    const [cx, cz] = polygonCentroid(poly);
    const stride = Math.max(1, Math.ceil(poly.length / 16));
    const points: Vec3[] = [];
    for (let i = 0; i < poly.length; i += stride) {
      const p = poly[i];
      if (!p) continue;
      for (const f of [0.45, 0.8])
        points.push(toWorld(plane.pose, [cx + f * (p[0] - cx), 0, cz + f * (p[1] - cz)]));
    }
    alternateCache.set(key, { version, points });
    return points;
  }

  /** A new session starts with no surfaces and no candidate. */
  function resetSurfaces(): void {
    alternateCache.clear();
    surfaces = EMPTY_SURFACES;
    surfaceClockMs = 0;
    grace = EMPTY_GRACE;
    effective = undefined;
    reticleFilter.reset();
    reticleSurface = undefined;
    requestedSurfaceKey = undefined;
    placedSurfaceKey = undefined;
    placedOn = undefined;
    lastPresent = false;
    floorShiftM = 0;
    diag.hitChanges = 0;
    diag.candidateChanges = 0;
    diag.lastRaw = false;
    diag.offsets = [];
    lastOffsetSampleMs = 0;
  }

  function dispatchPlacement(input: PlacementInput): void {
    const before = placement.stage;
    const result = reducePlacement(placement, input);
    placement = result.state;
    for (const effect of result.effects) {
      if (effect === 'requestPlacement') {
        events.push('place-request');
        // Place what the person saw under the reticle (grace + snap), not a newer hit.
        requestedSurfaceKey = effective?.surfaceKey;
        requestedFar = farHitNow !== undefined;
        adapter.requestPlacement(effective?.candidate);
      } else {
        adapter.clearPlacement();
      }
    }
    if (placement.stage !== before) {
      document.body.dataset.stage = placement.stage;
      events.push('stage', { stage: placement.stage });
      bar.setContext({ stage: placement.stage, tracking: lastTracking });
    }
  }

  const setPose = (pose: Pose): void => {
    const [x, y, z] = pose.position;
    const [qx, qy, qz, qw] = pose.orientation;
    anchorRoot.position.set(x, y, z);
    anchorRoot.quaternion.set(qx, qy, qz, qw);
  };

  const host: AdapterHost = {
    renderer,
    scene,
    camera,
    overlay,
    acceptCandidate: (orientation) =>
      acceptsSurface(aimingSurface() ?? manifest.placement.surface, orientation),
    onFrame: (rawFrame) => {
      // A forced loss (development helper) looks exactly like a platform loss.
      if (simLoss && performance.now() >= simLoss.untilMs) simLoss = undefined;
      const frame: FrameInfo = simLoss
        ? (() => {
            const { viewer, candidate: _c, planes: _p, ...rest } = rawFrame;
            return {
              ...rest,
              tracking: simLoss.tracking,
              ...(simLoss.tracking === 'limited' && viewer ? { viewer } : {}),
            };
          })()
        : rawFrame;
      frameStats.push(frame.deltaMs, frame.loopCostMs);
      if (frame.tracking !== lastTracking) {
        events.push('tracking', { tracking: frame.tracking });
        document.body.dataset.tracking = frame.tracking;
      }
      lastTracking = frame.tracking;

      // Recovery, moves, light and idle time (T07). Short losses pass without noise.
      const cared = care.frame({
        nowMs: frame.timeMs,
        deltaMs: frame.deltaMs,
        tracking: frame.tracking,
        ...(frame.viewer ? { viewer: frame.viewer } : {}),
        visible: (frame.visibility ?? 'visible') === 'visible' && signals.pageVisible(),
        ...(frame.light ? { light: frame.light } : {}),
        placed: placement.placed,
        anchor: [anchorRoot.position.x, anchorRoot.position.y, anchorRoot.position.z],
        ar: adapter.kind !== 'preview',
        touched,
      });
      touched = false;
      for (const e of cared.events) events.push(e.type, e.data);
      for (const n of cared.notices) bar.notice(n.key, n.params);
      if (cared.offerReplace !== offerReplace) {
        offerReplace = cared.offerReplace;
        bar.menu.refresh();
      }
      if (cared.askStale) askStale(cared.askStale.lostS);
      anchorRoot.visible = placement.placed && cared.contentVisible;
      if (frame.light) applyLight(cared.light);
      lastLight = cared.light;
      signals.holdScreen(inSession && cared.screen);
      document.body.dataset.recovery = care.snapshot().phase;
      bar.setContext({ stage: placement.stage, tracking: cared.uiTracking });
      dimmer.set(
        dimAlpha({
          level: dimSteps[dimIndex] ?? 0,
          stage: placement.stage,
          tracking: frame.tracking,
          camera: adapter.kind !== 'preview',
        }),
      );

      // Quality once a second, from the frame statistics, the battery and the pressure (5.1 to 5.4).
      if (frame.timeMs - lastQualityMs >= 1000) {
        lastQualityMs = frame.timeMs;
        const stats = frameStats.snapshot();
        const battery = signals.battery();
        const pressure = signals.pressure();
        const q = stepQuality(quality, {
          nowMs: frame.timeMs,
          loopP90Ms: stats.loopP90Ms,
          frameP90Ms: stats.frameP90Ms,
          samples: stats.samples,
          ...(battery ? { battery } : {}),
          ...(pressure ? { pressure } : {}),
        });
        quality = q.state;
        if (q.change) {
          tier = q.change.to;
          frameStats.reset();
          events.push('quality', { ...q.change });
          if (adapter.kind === 'preview')
            renderer.setPixelRatio(
              Math.min(window.devicePixelRatio, PREVIEW_PIXEL_RATIO_BY_TIER[tier]),
            );
          dispatcher.call('onQualityChange', ctx, tier);
        }
      }
      if (cared.end === 'idle' && inSession) {
        inSession = false;
        endNote = {
          key: 'viewer.idle.ended.legend',
          params: { s: Math.round(IDLE.endAfterMs / 1000) },
        };
        void ctx.exit();
      }

      // Surfaces: track, classify, remember the floor (requirements 1 to 3).
      // The surface clock runs only while the platform tracks and reports planes: during
      // a loss surfaces are not "unseen" (FN-017). An empty report while surfaces are
      // known is the platform pausing its planes after a loss, not every plane going
      // away at once, so it does not count either (FN-022).
      const reporting =
        frame.planes !== undefined &&
        frame.tracking === 'tracking' &&
        (frame.planes.length > 0 || !surfaces.tracker.surfaces.some((s) => s.stable));
      if (reporting) surfaceClockMs += frame.deltaMs;
      const step = stepSurfaces(surfaces, {
        ...(frame.planes ? { observations: frame.planes } : {}),
        ...(frame.viewer
          ? { cameraY: frame.viewer.position[1], camera: frame.viewer.position }
          : {}),
        nowMs: surfaceClockMs,
        inUse: placedSurfaceKey ? new Set([placedSurfaceKey]) : new Set(),
      });
      surfaces = step.state;
      for (const e of step.events) {
        const { type, ...data } = e;
        events.push(type, data);
        // When the floor is found, moves or is dropped, every height is measured again
        // (the labels change at once): say so while surfaces are on screen (FN-022).
        if (!(placement.stage === 'scanning' || reviewing)) continue;
        if (e.type === 'floor' && e.fromY === null) bar.notice('viewer.surface.floorFound.toast');
        else if (e.type === 'floor' && e.fromY !== null && Math.abs(e.y - e.fromY) >= 0.1)
          bar.notice('viewer.surface.floorMoved.toast', {
            cm: Math.round(Math.abs(e.y - e.fromY) * 100),
          });
        else if (e.type === 'floor-cleared') bar.notice('viewer.surface.floorCleared.toast');
        // An answer about a surface that grew well beyond what was seen (FN-032).
        else if (e.type === 'surface-renewed') bar.notice('viewer.surface.renewed.toast');
      }

      // The effective candidate: grace period, then snapped onto its surface (4.1, 4.3).
      const g = graceCandidate(grace, frame.candidate, frame.timeMs);
      grace = g.state;
      effective = g.candidate ? snapCandidate(g.candidate, snapTargets(surfaces)) : undefined;
      // Far placement (T09): no hit, a known floor, the centre ray well below the horizon.
      farHitNow = undefined;
      // The floor under the person, not one remembered across a large space (FN-032).
      const farFloorY = frame.viewer
        ? floorNear(surfaces, frame.viewer.position[0], frame.viewer.position[2])
        : undefined;
      if (
        !effective &&
        manifest.placement.far &&
        !reviewing &&
        frame.viewer &&
        farFloorY !== undefined &&
        frame.tracking === 'tracking' &&
        acceptsSurface(aimingSurface() ?? manifest.placement.surface, 'horizontal')
      ) {
        const forward = rotate(frame.viewer.orientation as Quat, [0, 0, -1]);
        const hit = farHit(frame.viewer.position, forward, farFloorY, manifest.placement.farMaxM);
        // Indoors the ray may meet a wall before the floor: never place behind a wall.
        const eye = frame.viewer.position;
        const behindWall =
          hit !== undefined &&
          surfaces.tracker.surfaces.some(
            (s) =>
              s.stable &&
              s.published.orientation === 'vertical' &&
              s.published.areaM2 >= REFLECTION.wallMinAreaM2 &&
              s.correction !== 'ignored' &&
              seenThroughWall(eye, hit.point, s.published),
          );
        // A wall the platform has not found as a plane: depth, where a module measures
        // it, says whether something real stands in front of the point (FN-030).
        const verdict = hit && !behindWall && farGuard ? farGuard(hit.point) : 'clear';
        if (hit && !behindWall && verdict !== lastFarVerdict) {
          lastFarVerdict = verdict;
          events.push('far-guard', { verdict, distanceM: Math.round(hit.distanceM * 10) / 10 });
        }
        if (hit && !behindWall && verdict === 'clear') {
          farHitNow = hit;
          effective = {
            candidate: {
              pose: { position: hit.point, orientation: [0, 0, 0, 1] },
              orientation: 'horizontal',
              distanceM: hit.distanceM,
            },
            offsetM: 0,
          };
        }
      }
      const present = effective !== undefined;
      const raw = frame.candidate !== undefined;
      if (placement.stage === 'scanning') {
        if (raw !== diag.lastRaw) diag.hitChanges += 1;
        if (present !== lastPresent) diag.candidateChanges += 1;
        if (
          frame.candidate &&
          effective?.surfaceKey &&
          frame.timeMs - lastOffsetSampleMs >= 200 &&
          diag.offsets.length < 2000
        ) {
          diag.offsets.push(effective.offsetM);
          lastOffsetSampleMs = frame.timeMs;
        }
      }
      diag.lastRaw = raw;
      if (present !== lastPresent) {
        events.push('candidate', {
          present,
          orientation: effective?.candidate.orientation ?? null,
        });
        dispatchPlacement({ type: 'candidate', present });
      }
      lastPresent = present;

      const scanning = placement.stage === 'scanning';
      const posed = frame.tracking === 'tracking' || frame.tracking === 'limited';
      const under = effective?.surfaceKey
        ? classifiedByKey(surfaces, effective.surfaceKey)
        : undefined;
      const smoothed = effective
        ? reticleFilter.filter(effective.candidate.pose.position, frame.timeMs)
        : (reticleFilter.reset(), undefined);
      reticle.update(
        effective?.candidate,
        (scanning || aimers.size > 0) && posed,
        farHitNow ? 'floor' : visibleKind(under),
        farHitNow ? effective?.candidate.pose.position : smoothed,
        farHitNow ? { distanceM: farHitNow.distanceM } : undefined,
      );

      // The section's line lists what was found: repaint it when the list changes.
      if (reviewing && !reticleSurface) {
        const summary = surfacesSummary();
        if (summary !== lastSummary) {
          lastSummary = summary;
          bar.menu.refreshLine();
        }
      }
      // An area the person marked "No es superficie" stays reachable under the reticle,
      // so the answer can be taken back with "Volver a evaluar" (FN-032).
      const struckKey =
        (scanning || reviewing) && posed && !under && g.candidate
          ? snapCandidate(g.candidate, struckTargets()).surfaceKey
          : undefined;
      const nextReticleSurface =
        (scanning || reviewing) && posed && under && under.kind !== 'ignored'
          ? { key: under.key, text: surfaceName(under) }
          : struckKey
            ? { key: struckKey, text: i18n.t('viewer.surface.ignored.label') }
            : undefined;
      if (
        nextReticleSurface?.key !== reticleSurface?.key ||
        nextReticleSurface?.text !== reticleSurface?.text
      ) {
        reticleSurface = nextReticleSurface;
        bar.menu.refresh();
      }

      // What was understood, drawn faintly with one-line chips (5.1). Fills only for
      // surfaces the placement can use, nearest first: walls do not help to place a cube
      // on a table, and every translucent fill costs fill rate and hides the room.
      const showSurfaces = (scanning || reviewing) && posed;
      if (showSurfaces) {
        const byKey = new Map(surfaces.tracker.surfaces.map((s) => [s.key, s]));
        const items: (OverlayItem & { d: number })[] = [];
        const chipItems: ChipItem[] = [];
        const eye = frame.viewer?.position;
        const want = reviewing ? 'any' : manifest.placement.surface;
        // Tables hide what lies under them: labels never sit under a table top (FN-017).
        const covers = surfaces.classified
          .filter((c) => c.kind === 'table' && c.orientation === 'horizontal')
          .flatMap((c) => {
            const s = byKey.get(c.key);
            return s ? [{ outlineXZ: s.published.outlineXZ, y: s.published.centre[1] }] : [];
          });
        for (const c of surfaces.classified) {
          const s = byKey.get(c.key);
          // "No es superficie" from the person: an outline only, so the area is not
          // mistaken for one the camera has not seen (FN-032).
          const struck = c.kind === 'ignored' && c.reason === 'user';
          const kind = struck ? 'unknown' : visibleKind(c);
          if (!s || !kind) continue;
          if (want === 'any' || want === c.orientation)
            items.push({
              key: c.key,
              kind,
              doubt: c.doubt,
              plane: s.published,
              version: s.version,
              ...(struck ? { struck: true } : {}),
              d: eye ? distance(eye, s.published.centre) : 0,
            });
          if (c.chip) {
            const candidates = [
              s.published.centre,
              ...chipAlternates(s.key, s.version, s.published),
            ];
            const points =
              c.orientation === 'horizontal'
                ? pointsNotUnder(candidates, covers, FLOOR_RULES.sameLevelM)
                : candidates;
            const [world, ...alternates] = points;
            if (world)
              chipItems.push({
                key: c.key,
                kind,
                doubt: c.doubt,
                text: surfaceName(c),
                world,
                alternates,
              });
          }
        }
        items.sort((a, b) => a.d - b.d);
        surfaceOverlay.update(
          items.slice(0, Math.min(MAX_SURFACE_FILLS, SURFACE_FILLS_BY_TIER[tier])),
          true,
        );
        chips.update(camera, chipItems, true);
      } else if (posed && surfaces.classified.length > 0) {
        // After placement only the table tops stay, depth-only: seen from below the
        // table, the top hides content resting on it (FN-019).
        const byKey = new Map(surfaces.tracker.surfaces.map((s) => [s.key, s]));
        const tables: OverlayItem[] = surfaces.classified.flatMap((c) => {
          const s = byKey.get(c.key);
          return s && c.kind === 'table' && c.orientation === 'horizontal'
            ? [
                {
                  key: c.key,
                  kind: 'table' as const,
                  doubt: c.doubt,
                  plane: s.published,
                  version: s.version,
                },
              ]
            : [];
        });
        surfaceOverlay.update(tables, false);
        chips.update(camera, [], false);
      } else {
        surfaceOverlay.update([], false);
        chips.update(camera, [], false);
      }

      // One line: the recovery strip or the idle warning first, then scanning coaching (UI-05).
      if (cared.line) {
        bar.status(cared.line.key, cared.line.params, 'warning');
      } else if (rotateNow) {
        // The 3D view on a phone turned the other way (AR keeps its start orientation).
        bar.status(`viewer.rotate.${rotateNow}.hint`, {}, 'warning');
      } else if (scanning && farHitNow) {
        // Far placement says how far, and how sure (requirement 1.2 of T09).
        bar.status('viewer.scan.far.hint', farWords(farHitNow));
      } else if (scanning) {
        const hint = scanHint({
          tracking: cared.uiTracking,
          candidate: present,
          need: manifest.placement.surface,
          surfaces: surfaces.classified,
        });
        bar.status(SCAN_HINT_KEYS[hint]);
      } else {
        bar.status(undefined);
      }
      const edgesOn = posed && placement.placed && cared.contentVisible;
      edges.setEnabled(edgesOn);
      if (edgesOn) edges.update(camera);
      for (const m of modules) {
        if (!m.onFrame) continue;
        try {
          m.onFrame(ctx, frame);
        } catch (err) {
          events.push('module-error', {
            module: m.id,
            message: err instanceof Error ? err.message : String(err),
          });
        }
      }
      if (placement.placed) dispatcher.call('onFrame', ctx, frame);
    },
    onSelect: (nowMs) => {
      touched = true;
      events.push('select', { stage: placement.stage, candidate: placement.candidate });
      // A tool is aiming (marks, spaces): its actions are buttons, so a tap on the scene
      // gets an answer instead of silence (FN-021).
      if (aimers.size > 0) {
        // A tool that takes taps acts on them (people tap to mark, FN-036).
        const tap = latestAim('onTap');
        if (tap) {
          if (nowMs >= placement.guardUntilMs) tap();
          return;
        }
        if (nowMs >= placement.guardUntilMs && nowMs - lastAimTapNoticeMs > 2000) {
          lastAimTapNoticeMs = nowMs;
          bar.notice('viewer.aim.useBar.toast');
        }
        return;
      }
      dispatchPlacement({ type: 'select', nowMs });
    },
    onPlace: (event) => {
      simAnchorOffset = [0, 0, 0];
      lastRawAnchor = event.pose;
      setPose(event.pose);
      // Moves are measured from here (3.2).
      care.placedAt(event.pose.position);
      // The content goes to the target (snapped to the surface), inside the anchor (4.3).
      const target: Vec3 = event.target?.position ?? event.pose.position;
      const offset = localOffset(event.pose, target);
      content.position.set(offset[0], offset[1], offset[2]);
      // Face the user: yaw only, expressed in the anchor's frame so it follows the anchor.
      const yaw = event.viewer ? faceUserYaw(target, event.viewer.position) : 0;
      const [yx, yy, yz, yw] = yawQuat(yaw);
      content.quaternion.copy(
        anchorRoot.quaternion
          .clone()
          .invert()
          .multiply(new Quaternion(yx, yy, yz, yw)),
      );
      anchorRoot.visible = true;
      anchored = event.anchored;
      // Name the surface from the classifier when the placement lies on a known one.
      const on = requestedSurfaceKey ? classifiedByKey(surfaces, requestedSurfaceKey) : undefined;
      const surface: PlacementEvent['surface'] = requestedFar
        ? 'floor'
        : on && (on.kind === 'floor' || on.kind === 'table' || on.kind === 'wall')
          ? on.kind
          : event.surface;
      placedSurfaceKey = on ? requestedSurfaceKey : undefined;
      placedOn = surface;
      floorShiftM = 0;
      events.push('placed', {
        surface,
        simulated: event.simulated,
        anchored: event.anchored,
        snapM: Math.round(offset[1] * 1000) / 1000,
        ...(placedSurfaceKey ? { surfaceKey: placedSurfaceKey } : {}),
        ...(requestedFar ? { far: true } : {}),
      });
      dispatchPlacement({ type: 'placed' });
      dispatcher.call('onPlace', ctx, {
        ...event,
        surface,
        ...(requestedFar ? { far: true } : {}),
      });
    },
    onPlaceFailed: (reason) => {
      events.push('place-failed', { reason });
      dispatchPlacement({ type: 'placeFailed' });
    },
    onAnchorPose: (raw) => {
      lastRawAnchor = raw;
      const pose: Pose = {
        position: [
          raw.position[0] + simAnchorOffset[0],
          raw.position[1] + simAnchorOffset[1],
          raw.position[2] + simAnchorOffset[2],
        ],
        orientation: raw.orientation,
      };
      // The floor is kept relative to the content (3.1); small moves are batched.
      floorShiftM += pose.position[1] - anchorRoot.position.y;
      setPose(pose);
      if (Math.abs(floorShiftM) >= 0.005) {
        surfaces = shiftSurfaceFloor(surfaces, floorShiftM);
        floorShiftM = 0;
      }
    },
    onSessionEnd: (reason) => {
      events.push('session-end', { reason });
      if (switching) return;
      returnToIntro();
    },
  };

  function returnToIntro(): void {
    inSession = false;
    sessionHook('onSessionEnd');
    aimers.clear();
    aimTools.clear();
    reticle.setTint(undefined);
    farHitNow = undefined;
    signals.holdScreen(false);
    care.reset();
    resetLight();
    offerReplace = false;
    simLoss = undefined;
    dispatchPlacement({ type: 'exit' });
    anchorRoot.visible = false;
    reticle.update(undefined, false);
    dimmer.set(0);
    surfaceOverlay.update([], false);
    chips.update(camera, [], false);
    resetSurfaces();
    bar.menu.closeAll();
    bar.status(undefined);
    bar.hide();
    edges.setEnabled(false);
    renderer.setAnimationLoop(null);
    dispatcher.call('onExit', ctx);
    const note = endNote;
    endNote = undefined;
    renderStartScreen(ctx, { onStart: () => void ctx.start(), ...(note ? { note } : {}) });
  }

  /** Session hooks of modules; a throwing module is logged and the others still run. */
  function sessionHook(name: 'onSessionStart' | 'onSessionEnd'): void {
    for (const m of modules) {
      try {
        m[name]?.(ctx);
      } catch (err) {
        events.push('module-error', {
          module: m.id,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  /** A session runs: fresh recovery and quality state, and the screen stays on (6.1). */
  function beginSession(): void {
    inSession = true;
    care.reset();
    resetLight();
    quality = initialQuality(tier);
    lastQualityMs = 0;
    frameStats.reset();
    touched = true;
    if (adapter.kind === 'preview')
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, PREVIEW_PIXEL_RATIO_BY_TIER[tier]));
    // What the session starts with: Chrome keeps this orientation until it ends (UI-13).
    events.push('orientation', {
      option: manifest.orientation,
      shape: screenShape(window.innerWidth, window.innerHeight),
      layout: bar.layout(),
      handheld: isHandheld(),
      screen: typeof screen === 'object' ? (screen.orientation?.type ?? null) : null,
    });
    signals.holdScreen(true);
    sessionHook('onSessionStart');
  }

  async function startPreview(
    reason: PreviewReason,
    missing: readonly string[] = [],
  ): Promise<void> {
    adapter = new PreviewAdapter();
    choice = { platform: 'preview', reason };
    events.setMode('preview');
    document.body.dataset.platform = 'preview';
    capabilities = adapter.capabilities();
    requirements = evaluateRequirements(capabilities, manifest.capabilities, manifest.fallback);
    resetSurfaces();
    await adapter.start(host);
    beginSession();
    bar.show();
    if (reason === 'missing') {
      bar.notice(
        'viewer.preview.reason.missing.legend',
        {
          features: missing.map((c) => i18n.t(`viewer.capability.${c}.label`)).join(', '),
        },
        6000,
      );
    } else {
      bar.notice(
        reason === 'denied' ? 'viewer.ar.denied.legend' : 'viewer.ar.failed.legend',
        {},
        6000,
      );
    }
    dispatchPlacement({ type: 'start', platform: 'preview' });
    dispatcher.call('onStart', ctx);
  }

  const ctx: ARAppContext = {
    manifest,
    theme,
    i18n,
    events,
    scene,
    camera,
    renderer,
    anchorRoot,
    content,
    overlay,
    choice: () => choice,
    capabilities: () => capabilities,
    requirements: () => requirements,
    tier: () => tier,
    stage: () => placement.stage,
    placed: () => placement.placed,
    anchored: () => anchored,
    lastError: () => dispatcher.lastError(),
    async start() {
      if (requirements.mode === 'unsupported') return;
      const ar = adapter.kind !== 'preview';
      resetSurfaces();
      try {
        // No await before adapter.start(): WebXR needs the user gesture.
        await adapter.start(host);
      } catch (err) {
        events.push('session-failed', {
          message: err instanceof Error ? err.message : String(err),
        });
        if (ar && manifest.fallback === 'preview') await startPreview(failureReason(err));
        else renderStartScreen(ctx, { onStart: () => void ctx.start() });
        return;
      }
      capabilities = adapter.capabilities();
      requirements = evaluateRequirements(capabilities, manifest.capabilities, manifest.fallback);
      if (ar) {
        events.push('session-start', { capabilities: { ...capabilities } });
        if (requirements.mode !== 'ar') {
          switching = true;
          await adapter.stop();
          switching = false;
          if (requirements.mode === 'preview') await startPreview('missing', requirements.missing);
          else renderStartScreen(ctx, { onStart: () => void ctx.start() });
          return;
        }
      }
      tier = deviceTier({ caps: capabilities, ...hardware() });
      beginSession();
      bar.show();
      dispatchPlacement({ type: 'start', platform: adapter.kind });
      dispatcher.call('onStart', ctx);
      dispatcher.call('onQualityChange', ctx, tier);
    },
    reset() {
      anchorRoot.visible = false;
      anchored = false;
      content.position.set(0, 0, 0);
      placedSurfaceKey = undefined;
      placedOn = undefined;
      requestedSurfaceKey = undefined;
      simAnchorOffset = [0, 0, 0];
      lastRawAnchor = undefined;
      bar.menu.close('hk-recover-check');
      events.push('reset');
      dispatchPlacement({ type: 'reset' });
      if (adapter.kind === 'preview') adapter.requestPlacement();
      dispatcher.call('onReset', ctx);
    },
    async exit() {
      if (adapter.kind === 'preview') {
        await adapter.stop();
        returnToIntro();
        return;
      }
      // Ending the session fires onSessionEnd, which returns to the intro.
      await adapter.stop();
    },
    setCapture(owner, active) {
      dispatchPlacement({ type: 'capture', owner, active });
    },
    floorY: () => surfaces.floor.y,
    candidate() {
      if (!effective) return undefined;
      const c = effective.candidate;
      const under = effective.surfaceKey
        ? classifiedByKey(surfaces, effective.surfaceKey)
        : undefined;
      const seen = farHitNow ? 'floor' : visibleKind(under);
      // Tools get only kinds they can rely on; "floor or table" is not one.
      const kind = seen === 'unknown' ? undefined : seen;
      return {
        position: c.pose.position,
        orientation: c.orientation === 'vertical' ? 'vertical' : 'horizontal',
        far: farHitNow !== undefined,
        distanceM: c.distanceM,
        ...(farHitNow ? { uncertaintyM: farHitNow.uncertaintyM } : {}),
        ...(kind ? { surface: kind } : {}),
      };
    },
    setAiming(owner, on, surface = 'any', options) {
      aimTools.delete(owner);
      if (on) {
        aimers.set(owner, surface);
        if (options) aimTools.set(owner, options);
      } else aimers.delete(owner);
      reticle.setTint(latestAim('colour'));
    },
    setDepthActive(on) {
      adapter.setDepthActive?.(on);
    },
    setFarGuard(guard) {
      farGuard = guard;
      lastFarVerdict = 'clear';
    },
    confirmSupport(y) {
      if (!placement.placed || !Number.isFinite(y)) return;
      content.updateWorldMatrix(true, false);
      const baseY = content.getWorldPosition(new Vector3()).y;
      const dy = y - baseY;
      const moved = Math.abs(dy) >= SUPPORT_CHECK.minOffsetM;
      if (moved) {
        // A world-vertical move, expressed in the anchor's frame (the content lives in it).
        content.position.add(
          new Vector3(0, dy, 0).applyQuaternion(anchorRoot.quaternion.clone().invert()),
        );
        bar.notice('viewer.content.moved.toast', { cm: Math.round(Math.abs(dy) * 100) });
      }
      const fromY = surfaces.floor.y;
      const onFloor = placedOn === 'floor';
      if (
        onFloor &&
        (surfaces.floor.source === 'detected' || fromY === undefined || Math.abs(fromY - y) >= 0.01)
      ) {
        // Measured under the content: mirror images are judged near it (FN-032).
        const at = content.getWorldPosition(new Vector3());
        const next = confirmFloorByDepth(surfaces, y, [at.x, at.z]);
        if (next !== surfaces) {
          surfaces = next;
          events.push('floor', {
            y: Math.round(y * 1000) / 1000,
            source: surfaces.floor.source ?? 'depth',
            fromY: fromY === undefined ? null : Math.round(fromY * 1000) / 1000,
          });
        }
      }
      events.push('support-confirmed', {
        y: Math.round(y * 1000) / 1000,
        dyM: Math.round(dy * 1000) / 1000,
        moved,
        on: placedOn ?? null,
      });
    },
    ui: {
      button: (b) => bar.button(b),
      menu: bar.menu,
      confirm: (o) => bar.confirm(o),
      notice: (text, params, durationMs) => bar.notice(text, params, durationMs),
      hint: (h) => bar.hint(h),
      edge: { track: (id, target) => edges.track(id, target) },
      surfaces: surfacesUI,
      settings: { add: (item) => bar.settings.add(item) },
      insets: () => bar.insets(),
    },
  };

  for (const m of modules) {
    try {
      await m.setup?.(ctx);
    } catch (err) {
      events.push('module-error', {
        module: m.id,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }
  await dispatcher.callAsync('build', ctx);

  renderStartScreen(ctx, { onStart: () => void ctx.start() });

  // In the emulator there is no touch screen: a click on the scene is the tap.
  if (choice.platform === 'emulated') {
    renderer.domElement.addEventListener('click', () => host.onSelect(performance.now()));
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) host.onSelect(performance.now());
    });
  }

  if (import.meta.env?.DEV) {
    // Sensor measurement for phone sessions: which APIs exist, and whether motion events
    // keep arriving during AR (skeleton/docs/sensors.md). Development builds only.
    const motion = createMotionProbe();
    const sensorApis = sensorSupport();
    (window as Window & { __hk?: unknown }).__hk = {
      state: () => ({
        stage: placement.stage,
        placed: placement.placed,
        pending: placement.pending,
        candidate: placement.candidate,
        anchored,
        platform: choice.platform,
        reason: choice.reason ?? null,
        tier,
        capabilities,
        requirements,
        lang: i18n.lang,
        lastError: dispatcher.lastError() ?? null,
      }),
      events: () => events.all(),
      /** Compact snapshot sampled by the device MCP while it records the screen. */
      telemetry: () => ({
        t: Math.round(performance.now()),
        stage: placement.stage,
        platform: choice.platform,
        tracking: lastTracking,
        ...frameStats.snapshot(),
        candidate: placement.candidate,
        placed: placement.placed,
        anchored,
        tier,
        lang: i18n.lang,
        events: events.count(),
        lastError: dispatcher.lastError()?.message ?? null,
        surfaces: surfaceCounts(surfaces),
        floorY: surfaces.floor.y === undefined ? null : Math.round(surfaces.floor.y * 1000) / 1000,
        floorSource: surfaces.floor.source ?? null,
        dim: Math.round(dimmer.alpha() * 100) / 100,
        reviewing,
        reticleOn: reticleSurface?.text ?? null,
        recovery: care.snapshot().phase,
        cause: care.snapshot().cause,
        lightScale: Math.round(lastLight.scale * 100) / 100,
        lightRaw: lastLight.raw === undefined ? null : Math.round(lastLight.raw * 1000) / 1000,
        idleS: care.snapshot().idleS,
        battery: signals.battery() ?? null,
        pressure: signals.pressure() ?? null,
        screenHeld: signals.screenHeld(),
        modules: Object.fromEntries(
          modules.filter((m) => m.telemetry).map((m) => [m.id, m.telemetry?.() ?? {}]),
        ),
        sensors: {
          motionHz: motion.hz(),
          orientation: capabilities.orientation,
          generic: sensorApis.genericSensors.length,
        },
      }),
      /** The sensor and device APIs this browser exposes (feature detection only). */
      sensorApis: () => sensorApis,
      /** Forced conditions for desktop tests of the recovery, move and idle flows (7.2). */
      simulate: {
        loss: (ms: number, tracking: 'lost' | 'limited' = 'lost') => {
          simLoss = { untilMs: performance.now() + ms, tracking };
        },
        anchorMove: (d: Vec3) => {
          simAnchorOffset = [
            simAnchorOffset[0] + d[0],
            simAnchorOffset[1] + d[1],
            simAnchorOffset[2] + d[2],
          ];
          if (lastRawAnchor) host.onAnchorPose(lastRawAnchor);
        },
        idleFor: (ms: number) => care.idleFor(ms),
        /** Forces a quality tier (CI runners with 2 cores start at `low`). */
        tier: (t: DeviceTier) => {
          tier = t;
          quality = initialQuality(t);
          dispatcher.call('onQualityChange', ctx, tier);
        },
      },
      /** A registered module by id (for example `depth`), for tests and phone sessions. */
      module: (id: string) => modules.find((m) => m.id === id),
      /** Field counters while scanning: hit and candidate changes, snap offsets in metres. */
      diagnostics: () => ({
        hitChanges: diag.hitChanges,
        candidateChanges: diag.candidateChanges,
        offsets: [...diag.offsets],
      }),
      /** Classified surfaces with their names, for tests and phone sessions. */
      surfaces: () => ({
        floor: surfaces.floor,
        cameraMaxY: surfaces.cameraMaxY ?? null,
        list: surfaces.classified.map((c) => ({ ...c, name: surfaceName(c) })),
        /** Raw hit (before snapping) and the effective candidate: the hit-to-plane offset. */
        hit: grace.last ? grace.last.pose.position : null,
        candidate: effective
          ? {
              position: effective.candidate.pose.position,
              orientation: effective.candidate.orientation,
              surfaceKey: effective.surfaceKey ?? null,
              offsetM: effective.offsetM,
            }
          : null,
        planes: surfaces.tracker.surfaces.map((s) => ({
          key: s.key,
          platformId: s.platformId,
          stable: s.stable,
          orientation: s.published.orientation,
          centre: s.published.centre,
          normal: s.published.normal,
          areaM2: s.published.areaM2,
          extentM: s.published.extentM,
          correction: s.correction ?? null,
          label: s.published.label ?? null,
        })),
      }),
      /** Same as a tap in the scene (useful over CDP, where taps cannot be sent). */
      place: () => host.onSelect(performance.now()),
      reset: () => ctx.reset(),
      ctx,
    };
  }

  return ctx;
}

/** A world point in the anchor's local frame (content offsets inside the anchor). */
function localOffset(anchor: Pose, world: Vec3): Vec3 {
  const d: Vec3 = [
    world[0] - anchor.position[0],
    world[1] - anchor.position[1],
    world[2] - anchor.position[2],
  ];
  return rotate(quatConjugate(anchor.orientation as Quat), d);
}
