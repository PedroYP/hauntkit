export { createARApp, VIEWER_STRINGS } from './app.ts';
export type {
  ARAppConfig,
  ARAppContext,
  ARAppHooks,
  AdapterFactories,
  Stage,
  ViewerModule,
} from './app.ts';
export {
  baseTier,
  capabilitiesFromSession,
  deviceTier,
  evaluateRequirements,
  hasCapability,
  LOOP_BUDGET_MS,
  previewCapabilities,
  XR_FEATURE,
  xrFeaturesFor,
} from './capabilities.ts';
export type {
  Capabilities,
  CapabilityRequest,
  DepthKind,
  DeviceTier,
  Platform,
  RequirementResult,
} from './capabilities.ts';
export {
  CAPABILITIES,
  ConfigError,
  manifestSchema,
  parseManifest,
  parseTheme,
  themeSchema,
} from './config.ts';
export type { Capability, Manifest, ManifestInput, Theme, ThemeInput } from './config.ts';
export { createEventLog, DEFAULT_EVENT_CAPACITY } from './events.ts';
export type { EventLog, ViewerEvent } from './events.ts';
export {
  BUDGETS,
  checkStrings,
  createTranslator,
  DEFAULT_LANGUAGE,
  interpolate,
  mergeDictionaries,
  resolveLanguage,
} from './i18n/strings.ts';
export type { Dictionaries, Dictionary, StringProblem, Translator } from './i18n/strings.ts';
export { createDispatcher, HOOK_NAMES } from './lifecycle.ts';
export type { HookError } from './lifecycle.ts';
export { ModuleGraphError, orderModules } from './modules.ts';
export type {
  AdapterHost,
  FrameInfo,
  PlacementEvent,
  PlatformAdapter,
  Pose,
} from './platform/adapter.ts';
export { PREVIEW_TABLE_HEIGHT_M, PreviewAdapter } from './platform/preview.ts';
export { choosePlatform, readUrlFlags } from './platform/select.ts';
export type { PlatformChoice, PlatformProbe, PreviewReason } from './platform/select.ts';
export { applyTheme, THEME_VARIABLES, themeToCssVariables } from './theme.ts';
