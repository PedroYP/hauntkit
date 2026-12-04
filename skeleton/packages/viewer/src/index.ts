export { createARApp, VIEWER_STRINGS } from './app.ts';
export type {
  ViewerUI,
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
  acceptsSurface,
  distance,
  faceUserYaw,
  normalY,
  quatConjugate,
  quatMultiply,
  rotate,
  surfaceOrientation,
  yawQuat,
} from './geometry.ts';
export type { Quat, SurfaceOrientation, Vec3 } from './geometry.ts';
export {
  BUDGETS,
  checkStrings,
  createTranslator,
  DEFAULT_LANGUAGE,
  LANGUAGE_STORAGE_KEY,
  interpolate,
  mergeDictionaries,
  resolveLanguage,
} from './i18n/strings.ts';
export type { Dictionaries, Dictionary, StringProblem, Translator } from './i18n/strings.ts';
export { createDispatcher, HOOK_NAMES } from './lifecycle.ts';
export type { HookError } from './lifecycle.ts';
export { ModuleGraphError, orderModules } from './modules.ts';
export { canPlace, CONTROL_GUARD_MS, INITIAL_PLACEMENT, reducePlacement } from './placement.ts';
export type { PlacementEffect, PlacementInput, PlacementState } from './placement.ts';
export type {
  AdapterHost,
  Candidate,
  FrameInfo,
  PlacementEvent,
  PlatformAdapter,
  Pose,
  TrackingState,
} from './platform/adapter.ts';
export {
  buildPreviewEnvironment,
  PREVIEW_TABLE_HEIGHT_M,
  PreviewAdapter,
} from './platform/preview.ts';
export { choosePlatform, readUrlFlags } from './platform/select.ts';
export type { PlatformChoice, PlatformProbe, PreviewReason } from './platform/select.ts';
export { WebXRAdapter } from './platform/webxr.ts';
export type { WebXRAdapterOptions } from './platform/webxr.ts';
export { applyTheme, THEME_VARIABLES, themeToCssVariables } from './theme.ts';
export type {
  Bar,
  ConfirmOptions,
  Hand,
  HintHandle,
  Item,
  Level,
  RootButton,
  SettingItem,
  Text,
} from './ui/bar.ts';
export { edgePlacement, isOnScreen } from './ui/edge.ts';
export type { EdgeInput, EdgePlacement, Insets } from './ui/edge.ts';
export type { EdgeTarget } from './ui/edge-indicators.ts';
export { barLayout, rotateTo, screenShape } from './ui/orientation.ts';
export type { BarLayout, OrientationOption, ScreenShape } from './ui/orientation.ts';
export { backLevel, breadcrumbs, closeLevel, openLevel } from './ui/level-stack.ts';
export type { LevelEntry, LevelStack } from './ui/level-stack.ts';
export { isPhaseVisible } from './ui/phase.ts';
export type { Phase } from './ui/phase.ts';
export { createFrameStats, percentile } from './stats.ts';
export { createVec3Filter, OneEuroFilter, RETICLE_FILTER } from './filters/one-euro.ts';
export type { OneEuroOptions, Vec3Filter } from './filters/one-euro.ts';
export {
  CANDIDATE_GRACE_MS,
  graceCandidate,
  SNAP_MAX_M,
  snapCandidate,
} from './surfaces/candidate.ts';
export type { GraceState, Snapped, SnapTarget } from './surfaces/candidate.ts';
export {
  CHIP_MIN_AREA_M2,
  classifySurfaces,
  FLOOR_RULES,
  isFloorCandidate,
  REFLECTION,
  WALL_MIN_AREA_M2,
} from './surfaces/classify.ts';
export type {
  ClassifiedSurface,
  ClassifyContext,
  FloorRef,
  SurfaceKind,
} from './surfaces/classify.ts';
export { FLOOR_MEMORY, setUserFloor, shiftFloor, updateFloor } from './surfaces/floor.ts';
export type { FloorMemory } from './surfaces/floor.ts';
export { scanHint, SCAN_HINT_KEYS } from './surfaces/guidance.ts';
export type { ScanHint } from './surfaces/guidance.ts';
export { observePlane } from './surfaces/observation.ts';
export type { PlaneObservation, PlaneOrientation } from './surfaces/observation.ts';
export { coverage, pointInPolygon, polygonArea, polygonCentroid } from './surfaces/polygon.ts';
export {
  correctSurfaceKind,
  EMPTY_SURFACES,
  stepSurfaces,
  surfaceCounts,
} from './surfaces/system.ts';
export type { SurfaceEvent, SurfaceSystem } from './surfaces/system.ts';
export {
  FORGET_AFTER_MS,
  HYSTERESIS,
  STABLE_MIN_AGE_MS,
  STABLE_MIN_UPDATES,
  trackSurfaces,
} from './surfaces/tracker.ts';
export type { Correction, Surface, TrackerState } from './surfaces/tracker.ts';
export { SURFACE_COLOURS } from './ui/surface-overlay.ts';
export { PREVIEW_PLANES } from './platform/preview.ts';
export {
  contentTrusted,
  INITIAL_RECOVERY,
  isTrusted,
  RECOVERY,
  stepRecovery,
} from './tracking/recovery.ts';
export type { RecoveryEvent, RecoveryPhase, RecoveryState } from './tracking/recovery.ts';
export { CAUSE_RULES, inferCause, motionSpeed } from './tracking/cause.ts';
export type { LossCause } from './tracking/cause.ts';
export { MOVE_ANNOUNCE_M, watchMove } from './tracking/moves.ts';
export { createCare } from './tracking/care.ts';
export type { Care, CareFrame, CareOutput } from './tracking/care.ts';
export { LIGHT, lightLevel, lightScale, stepLight } from './light/estimate.ts';
export type { LightSample, LightState } from './light/estimate.ts';
export {
  initialQuality,
  QUALITY,
  qualityCap,
  stepQuality,
  SURFACE_FILLS_BY_TIER,
} from './quality/controller.ts';
export type { Pressure, QualityChange, QualityState } from './quality/controller.ts';
export { IDLE, stepIdle } from './session/idle.ts';
export type { IdleState } from './session/idle.ts';
export { createDepthModule, DEPTH_MODULE_ID } from './depth/module.ts';
export type { DepthModule, DepthModuleOptions } from './depth/module.ts';
export { constantDepthFrame, depthAtView, metresBuffer, toBufferUV } from './depth/frame.ts';
export type { DepthFrame } from './depth/frame.ts';
export { projectView, RING, ringNormal, unprojectView, windowDepth } from './depth/geometry.ts';
export {
  DEPTH,
  depthStatus,
  depthWanted,
  floorBandM,
  isFresh,
  occlusionBiasM,
} from './depth/rules.ts';
export type { DepthStatus } from './depth/rules.ts';
export type { AimOptions, CandidateInfo, FarGuard, FarVerdict, SurfaceWanted } from './app.ts';
export { farBlockedByDepth, farHit, FAR, farUncertaintyM, farWords } from './places/far.ts';
export type { FarHit } from './places/far.ts';
export {
  ALIGN,
  expectedErrorM,
  frameFromPoints,
  fromWorldFrame,
  pairMatches,
  returnErrorM,
  separationM,
  toWorldFrame,
  WORLD_FRAME,
} from './places/align.ts';
export type { Frame } from './places/align.ts';
export {
  addMark,
  clearMarks,
  EMPTY_MARKS,
  MARKS,
  removeMark,
  restoreMarks,
  undoMark,
} from './places/marks.ts';
export type { Mark, MarkList } from './places/marks.ts';
export { markSchema, parseSpace, spaceSchema, spaceStorageKey } from './places/space-schema.ts';
export type { SavedSpace } from './places/space-schema.ts';
export { createMarksModule, MARKS_MODULE_ID } from './places/marks-module.ts';
export type { MarkKind, MarksModule, MarksModuleOptions } from './places/marks-module.ts';
export { createSpacesModule, SPACES_MODULE_ID } from './places/spaces-module.ts';
export type { SpaceState, SpacesModule, SpacesModuleOptions } from './places/spaces-module.ts';
export { CROWD_BUDGET, crowdCounts } from './crowd/budget.ts';
export { buildCrowd, CrowdError } from './crowd/crowd.ts';
export type { Crowd } from './crowd/crowd.ts';
export {
  clusterRadius,
  formation,
  FORMATION,
  seededRandom,
  spreadOrder,
} from './crowd/formation.ts';
export type { Facing, FormationKind, FormationSpec, Placement } from './crowd/formation.ts';
export { crowdMaterial, SWAY, swayOffset } from './crowd/motion.ts';
export type { CrowdMotion, SwayMotion, VatMotion, VatPlayback } from './crowd/motion.ts';
export { createCrowdModule, CROWD_MODULE_ID } from './crowd/module.ts';
export type { CrowdHandle, CrowdModule, CrowdModuleOptions, CrowdSpec } from './crowd/module.ts';
