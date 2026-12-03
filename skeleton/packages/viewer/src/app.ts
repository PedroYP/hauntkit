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
import { acceptsSurface, faceUserYaw, yawQuat } from './geometry.ts';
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
  Candidate,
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
import { createFrameStats } from './stats.ts';
import { applyTheme } from './theme.ts';
import { createBar, type Bar } from './ui/bar.ts';
import { createEdgeIndicators, type EdgeTarget } from './ui/edge-indicators.ts';
import { createReticle } from './ui/reticle.ts';
import { renderErrorScreen, renderStartScreen } from './ui/start-screen.ts';

export const VIEWER_STRINGS: Dictionaries = { en: enStrings, es: esStrings };

export type { Stage } from './placement.ts';

export interface ViewerModule extends ModuleDescriptor {
  setup?(ctx: ARAppContext): void | Promise<void>;
  onFrame?(ctx: ARAppContext, frame: FrameInfo): void;
  dispose?(): void;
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
  scene.add(new HemisphereLight(0xffffff, 0x404050, 1.4));
  const sun = new DirectionalLight(0xffffff, 1.6);
  sun.position.set(1.5, 3, 1);
  scene.add(sun);

  const anchorRoot = new Group();
  anchorRoot.name = 'hk-anchor-root';
  anchorRoot.visible = false;
  const content = new Group();
  content.name = 'hk-content';
  anchorRoot.add(content);
  scene.add(anchorRoot);

  const reticle = createReticle();
  reticle.setColors(theme.accent, '#82b1ff');
  scene.add(reticle.object);

  const overlay = document.createElement('div');
  overlay.className = 'hk-overlay';
  container.appendChild(overlay);

  let placement: PlacementState = INITIAL_PLACEMENT;
  let anchored = false;
  let switching = false;
  let lastCandidate: Candidate | undefined;
  let lastTracking: FrameInfo['tracking'] = 'initializing';
  const frameStats = createFrameStats();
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
  });
  const edges = createEdgeIndicators(overlay, i18n);
  new ResizeObserver(() =>
    edges.setBottomInset(bar.root.querySelector('.hk-dock')?.getBoundingClientRect().height ?? 120),
  ).observe(bar.root);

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

  function dispatchPlacement(input: PlacementInput): void {
    const before = placement.stage;
    const result = reducePlacement(placement, input);
    placement = result.state;
    for (const effect of result.effects) {
      if (effect === 'requestPlacement') {
        events.push('place-request');
        adapter.requestPlacement();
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
    acceptCandidate: (orientation) => acceptsSurface(manifest.placement.surface, orientation),
    onFrame: (frame) => {
      frameStats.push(frame.deltaMs, frame.loopCostMs);
      if (frame.tracking !== lastTracking) {
        events.push('tracking', { tracking: frame.tracking });
        document.body.dataset.tracking = frame.tracking;
      }
      lastTracking = frame.tracking;
      bar.setContext({ stage: placement.stage, tracking: frame.tracking });
      const present = frame.candidate !== undefined;
      if (present !== (lastCandidate !== undefined)) {
        events.push('candidate', { present, orientation: frame.candidate?.orientation ?? null });
        dispatchPlacement({ type: 'candidate', present });
      }
      lastCandidate = frame.candidate;
      const scanning = placement.stage === 'scanning';
      const posed = frame.tracking === 'tracking' || frame.tracking === 'limited';
      reticle.update(frame.candidate, scanning && posed);
      if (scanning) {
        if (frame.tracking === 'initializing') bar.status('viewer.scan.starting.hint');
        else if (frame.tracking === 'lost') bar.status('viewer.tracking.lost.hint');
        else if (present) bar.status('viewer.scan.tap.hint');
        else
          bar.status(
            manifest.placement.surface === 'vertical'
              ? 'viewer.scan.needVertical.hint'
              : 'viewer.scan.move.hint',
          );
      } else if (frame.tracking === 'lost') {
        bar.status('viewer.tracking.lost.hint');
      } else {
        bar.status(undefined);
      }
      edges.setEnabled(posed && placement.placed);
      if (posed && placement.placed) edges.update(camera);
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
      events.push('select', { stage: placement.stage, candidate: placement.candidate });
      dispatchPlacement({ type: 'select', nowMs });
    },
    onPlace: (event) => {
      setPose(event.pose);
      // Face the user: yaw only, expressed in the anchor's frame so it follows the anchor.
      const yaw = event.viewer ? faceUserYaw(event.pose.position, event.viewer.position) : 0;
      const [yx, yy, yz, yw] = yawQuat(yaw);
      content.quaternion.copy(
        anchorRoot.quaternion
          .clone()
          .invert()
          .multiply(new Quaternion(yx, yy, yz, yw)),
      );
      anchorRoot.visible = true;
      anchored = event.anchored;
      events.push('placed', {
        surface: event.surface,
        simulated: event.simulated,
        anchored: event.anchored,
      });
      dispatchPlacement({ type: 'placed' });
      dispatcher.call('onPlace', ctx, event);
    },
    onPlaceFailed: (reason) => {
      events.push('place-failed', { reason });
      dispatchPlacement({ type: 'placeFailed' });
    },
    onAnchorPose: (pose) => setPose(pose),
    onSessionEnd: (reason) => {
      events.push('session-end', { reason });
      if (switching) return;
      returnToIntro();
    },
  };

  function returnToIntro(): void {
    dispatchPlacement({ type: 'exit' });
    anchorRoot.visible = false;
    reticle.update(undefined, false);
    bar.menu.closeAll();
    bar.status(undefined);
    bar.hide();
    edges.setEnabled(false);
    renderer.setAnimationLoop(null);
    dispatcher.call('onExit', ctx);
    renderStartScreen(ctx, { onStart: () => void ctx.start() });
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
    await adapter.start(host);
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
      bar.show();
      dispatchPlacement({ type: 'start', platform: adapter.kind });
      dispatcher.call('onStart', ctx);
      dispatcher.call('onQualityChange', ctx, tier);
    },
    reset() {
      anchorRoot.visible = false;
      anchored = false;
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
    ui: {
      button: (b) => bar.button(b),
      menu: bar.menu,
      confirm: (o) => bar.confirm(o),
      notice: (text, params, durationMs) => bar.notice(text, params, durationMs),
      hint: (h) => bar.hint(h),
      edge: { track: (id, target) => edges.track(id, target) },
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
      }),
      /** Same as a tap in the scene (useful over CDP, where taps cannot be sent). */
      place: () => host.onSelect(performance.now()),
      reset: () => ctx.reset(),
      ctx,
    };
  }

  return ctx;
}
