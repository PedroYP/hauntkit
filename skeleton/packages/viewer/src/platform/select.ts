/**
 * Chooses the platform before anything starts. Pure: inputs are probed by
 * the caller (navigator.xr, URL flags, registered adapters).
 */
import type { Platform } from '../capabilities.ts';

/**
 * Why the 3D preview is used instead of AR.
 * noXr: no WebXR in this browser · noAr: WebXR without immersive-ar ·
 * requested: ?preview in the URL · missing: a required capability was not granted ·
 * denied: camera permission refused · failed: the AR session could not start.
 */
export type PreviewReason = 'noXr' | 'noAr' | 'requested' | 'missing' | 'denied' | 'failed';

export interface PlatformChoice {
  platform: Platform;
  /** Why the 3D preview is used instead of AR (undefined in AR). */
  reason?: PreviewReason;
}

export interface PlatformProbe {
  /** `navigator.xr` exists. */
  hasWebXR: boolean;
  /** `navigator.xr.isSessionSupported('immersive-ar')` resolved true. */
  arSupported: boolean;
  /** `?emulate` is present and an emulator adapter is available. */
  emulate: boolean;
  /** `?preview` forces the 3D preview (useful on a phone to compare). */
  forcePreview: boolean;
  /** A WebXR adapter is available. */
  webxrAdapter: boolean;
}

export function choosePlatform(p: PlatformProbe): PlatformChoice {
  if (p.forcePreview) return { platform: 'preview', reason: 'requested' };
  if (p.emulate) return { platform: 'emulated' };
  if (!p.hasWebXR) return { platform: 'preview', reason: 'noXr' };
  if (!p.arSupported || !p.webxrAdapter) return { platform: 'preview', reason: 'noAr' };
  return { platform: 'webxr' };
}

export function readUrlFlags(search: string): {
  emulate: boolean;
  forcePreview: boolean;
  lang: string | null;
} {
  const params = new URLSearchParams(search);
  return {
    emulate: params.has('emulate'),
    forcePreview: params.has('preview'),
    lang: params.get('lang'),
  };
}
