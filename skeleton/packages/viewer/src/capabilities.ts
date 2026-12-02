/**
 * The capability object: one description of what this device and platform
 * provide, resolved at start and consumed by every module (ADR-002).
 * Pure functions only.
 */
import type { Capability } from './config.ts';

export type Platform = 'webxr' | 'preview' | 'emulated';
export type DepthKind = 'none' | 'cpu' | 'gpu';
export type InputKind = 'touch' | 'mouse' | 'hand' | 'controller';
export type DeviceTier = 'high' | 'medium' | 'low';

export interface Capabilities {
  platform: Platform;
  immersiveAR: boolean;
  hitTest: boolean;
  anchors: boolean;
  planes: boolean;
  depth: DepthKind;
  light: boolean;
  domOverlay: boolean;
  cameraAccess: boolean;
  geolocation: boolean;
  orientation: 'none' | 'relative' | 'absolute';
  input: InputKind[];
  /** Capabilities satisfied by simulation (the preview), not by hardware. */
  simulated: Capability[];
}

/** WebXR feature descriptor for each capability that is a WebXR feature. */
export const XR_FEATURE: Partial<Record<Capability, string>> = {
  hitTest: 'hit-test',
  anchors: 'anchors',
  planes: 'plane-detection',
  depth: 'depth-sensing',
  light: 'light-estimation',
  domOverlay: 'dom-overlay',
  cameraAccess: 'camera-access',
};

export interface CapabilityRequest {
  required: readonly Capability[];
  optional: readonly Capability[];
}

/**
 * WebXR features to request. Everything is requested as optional so the
 * session still starts and we can explain what is missing; required ones are
 * checked afterwards with `evaluateRequirements`. DOM overlay is always asked
 * for because the viewer UI lives in the DOM.
 */
export function xrFeaturesFor(request: CapabilityRequest): string[] {
  const wanted = new Set<string>(['dom-overlay', 'hit-test']);
  for (const c of [...request.required, ...request.optional]) {
    const feature = XR_FEATURE[c];
    if (feature) wanted.add(feature);
  }
  return [...wanted];
}

export function hasCapability(caps: Capabilities, c: Capability): boolean {
  switch (c) {
    case 'depth':
      return caps.depth !== 'none';
    case 'orientation':
      return caps.orientation !== 'none';
    default:
      return caps[c];
  }
}

export interface RequirementResult {
  mode: 'ar' | 'preview' | 'unsupported';
  missing: Capability[];
}

/**
 * Decides how the app runs. In AR every required capability must be present.
 * Simulated capabilities count as present in the preview.
 */
export function evaluateRequirements(
  caps: Capabilities,
  request: CapabilityRequest,
  fallback: 'preview' | 'none',
): RequirementResult {
  const missing = request.required.filter((c) => !hasCapability(caps, c));
  if (caps.immersiveAR && missing.length === 0) return { mode: 'ar', missing: [] };
  if (fallback === 'preview') return { mode: 'preview', missing };
  return { mode: 'unsupported', missing };
}

/** Builds the capability object from what a WebXR session granted. */
export function capabilitiesFromSession(input: {
  platform: Platform;
  enabledFeatures: readonly string[];
  depthUsage?: 'cpu-optimized' | 'gpu-optimized';
  geolocation: boolean;
  orientation: 'none' | 'relative' | 'absolute';
}): Capabilities {
  const has = (f: string): boolean => input.enabledFeatures.includes(f);
  let depth: DepthKind = 'none';
  if (has('depth-sensing')) depth = input.depthUsage === 'gpu-optimized' ? 'gpu' : 'cpu';
  return {
    platform: input.platform,
    immersiveAR: true,
    hitTest: has('hit-test'),
    anchors: has('anchors'),
    planes: has('plane-detection'),
    depth,
    light: has('light-estimation'),
    domOverlay: has('dom-overlay'),
    cameraAccess: has('camera-access'),
    geolocation: input.geolocation,
    orientation: input.orientation,
    input: ['touch'],
    simulated: [],
  };
}

/** The preview simulates the scene understanding a phone would give. */
export function previewCapabilities(input: { geolocation: boolean; touch: boolean }): Capabilities {
  return {
    platform: 'preview',
    immersiveAR: false,
    hitTest: true,
    anchors: true,
    planes: true,
    depth: 'none',
    light: false,
    domOverlay: true,
    cameraAccess: false,
    geolocation: input.geolocation,
    orientation: 'none',
    input: input.touch ? ['touch', 'mouse'] : ['mouse'],
    simulated: ['hitTest', 'anchors', 'planes'],
  };
}

export interface TierInput {
  caps: Capabilities;
  /** `navigator.deviceMemory` in GB (Chrome only; capped at 8 by the browser). */
  memoryGB?: number;
  cores?: number;
  /** Measured 90th percentile of the frame loop cost, in milliseconds. */
  loopP90Ms?: number;
}

const TIERS: DeviceTier[] = ['low', 'medium', 'high'];

export const LOOP_BUDGET_MS = { lowerOne: 28, lowerTwo: 45 } as const;

export function baseTier(input: Omit<TierInput, 'loopP90Ms'>): DeviceTier {
  const { caps, memoryGB, cores } = input;
  if ((memoryGB !== undefined && memoryGB <= 3) || (cores !== undefined && cores <= 4))
    return 'low';
  if (caps.depth !== 'none' && (memoryGB ?? 0) >= 6 && (cores ?? 0) >= 8) return 'high';
  return 'medium';
}

/** Base tier, lowered by the measured loop cost. Never rises with a higher cost. */
export function deviceTier(input: TierInput): DeviceTier {
  const base = TIERS.indexOf(baseTier(input));
  let drop = 0;
  if (input.loopP90Ms !== undefined) {
    if (input.loopP90Ms > LOOP_BUDGET_MS.lowerTwo) drop = 2;
    else if (input.loopP90Ms > LOOP_BUDGET_MS.lowerOne) drop = 1;
  }
  return TIERS[Math.max(0, base - drop)] ?? 'low';
}
