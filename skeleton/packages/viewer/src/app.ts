/**
 * createARApp: the single entry point of an AR app built on HauntKit.
 *
 * It validates the manifest, resolves language, theme and capabilities,
 * picks a platform adapter, sets up modules in dependency order, and calls
 * the app's lifecycle hooks. Platform APIs are only touched by adapters.
 */
import {
  DirectionalLight,
  Group,
  HemisphereLight,
  PerspectiveCamera,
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
import type { FrameInfo, PlacementEvent, PlatformAdapter } from './platform/adapter.ts';
import { PreviewAdapter } from './platform/preview.ts';
import { choosePlatform, readUrlFlags, type PlatformChoice } from './platform/select.ts';
import { applyTheme } from './theme.ts';
import { renderErrorScreen, renderStartScreen } from './ui/start-screen.ts';

export const VIEWER_STRINGS: Dictionaries = { en: enStrings, es: esStrings };

export type Stage = 'intro' | 'scanning' | 'experience';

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

/** Factory for platform adapters that are not built in (WebXR, emulator). */
export interface AdapterFactories {
  webxr?: () => PlatformAdapter;
  emulated?: () => PlatformAdapter;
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
  /** Where apps add their content (child of anchorRoot). */
  readonly content: Group;
  readonly overlay: HTMLElement;
  readonly choice: PlatformChoice;
  capabilities(): Capabilities;
  requirements(): RequirementResult;
  tier(): DeviceTier;
  stage(): Stage;
  placed(): boolean;
  lastError(): HookError | undefined;
  /** Starts the chosen platform (called by the start button). */
  start(): Promise<void>;
  /** Removes the placement and calls onReset. */
  reset(): void;
  /** Stops the platform and calls onExit. */
  exit(): Promise<void>;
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
  const lang = resolveLanguage({
    available: Object.keys(dictionaries),
    query: flags.lang,
    stored: storedLanguage(),
    browser: navigator.languages,
  });
  const i18n = createTranslator(dictionaries, lang);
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

  const webxr = await probeWebXR();
  const choice = choosePlatform({
    ...webxr,
    emulate: flags.emulate && config.adapters?.emulated !== undefined,
    forcePreview: flags.forcePreview,
    webxrAdapter: config.adapters?.webxr !== undefined,
  });
  let adapter: PlatformAdapter;
  if (choice.platform === 'webxr' && config.adapters?.webxr) adapter = config.adapters.webxr();
  else if (choice.platform === 'emulated' && config.adapters?.emulated)
    adapter = config.adapters.emulated();
  else adapter = new PreviewAdapter();
  events.setMode(choice.platform);
  events.push('platform', { platform: choice.platform, reason: choice.reason ?? null });

  let capabilities = adapter.capabilities();
  let requirements = evaluateRequirements(capabilities, manifest.capabilities, manifest.fallback);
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

  const overlay = document.createElement('div');
  overlay.className = 'hk-overlay';
  container.appendChild(overlay);

  let stage: Stage = 'intro';
  let placed = false;
  const setStage = (next: Stage): void => {
    stage = next;
    document.body.dataset.stage = next;
    events.push('stage', { stage: next });
  };
  document.body.dataset.stage = stage;
  document.body.dataset.platform = choice.platform;

  const modules = orderModules(config.modules ?? []);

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
    choice,
    capabilities: () => capabilities,
    requirements: () => requirements,
    tier: () => tier,
    stage: () => stage,
    placed: () => placed,
    lastError: () => dispatcher.lastError(),
    async start() {
      if (requirements.mode === 'unsupported') return;
      setStage(choice.platform === 'preview' ? 'experience' : 'scanning');
      await adapter.start({
        renderer,
        scene,
        camera,
        overlay,
        onFrame: (frame) => {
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
          dispatcher.call('onFrame', ctx, frame);
        },
        onPlace: (placement) => {
          const [x, y, z] = placement.pose.position;
          const [qx, qy, qz, qw] = placement.pose.orientation;
          anchorRoot.position.set(x, y, z);
          anchorRoot.quaternion.set(qx, qy, qz, qw);
          anchorRoot.visible = true;
          placed = true;
          setStage('experience');
          events.push('placed', { surface: placement.surface, simulated: placement.simulated });
          dispatcher.call('onPlace', ctx, placement);
        },
      });
      capabilities = adapter.capabilities();
      requirements = evaluateRequirements(capabilities, manifest.capabilities, manifest.fallback);
      const nextTier = deviceTier({ caps: capabilities, ...hardware() });
      if (nextTier !== tier) tier = nextTier;
      dispatcher.call('onStart', ctx);
      dispatcher.call('onQualityChange', ctx, tier);
    },
    reset() {
      placed = false;
      anchorRoot.visible = false;
      events.push('reset');
      dispatcher.call('onReset', ctx);
    },
    async exit() {
      await adapter.stop();
      for (const m of [...modules].reverse()) m.dispose?.();
      setStage('intro');
      events.push('exit');
      dispatcher.call('onExit', ctx);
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

  if (import.meta.env?.DEV) {
    (window as Window & { __hk?: unknown }).__hk = {
      state: () => ({
        stage,
        placed,
        platform: choice.platform,
        reason: choice.reason ?? null,
        tier,
        capabilities,
        requirements,
        lang: i18n.lang,
        lastError: dispatcher.lastError() ?? null,
      }),
      events: () => events.all(),
      ctx,
    };
  }

  return ctx;
}
