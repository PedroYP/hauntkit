/**
 * Crowd motion in the vertex shader (CR-03, ADR-027): no skeletons, no per-member work
 * on the CPU. `sway` bends each member about its base; `vat` plays a vertex animation
 * texture baked for the model (`@hauntkit/assets`, vat.ts). Each member has its own phase,
 * so a crowd never moves in step. `swayOffset` is the shader's formula in TypeScript, for
 * property C6; the VAT addressing mirrors `vatTexel` and `vatFrame` of the asset contract.
 */
import type { Material, Texture, WebGLProgramParametersWithUniforms } from 'three';

export const SWAY = {
  /** Sideways reach of the top, as a share of the model's height. */
  amplitude: 0.04,
  /** Cycles per second. */
  hz: 0.5,
  /** How the bend grows with height: 2 keeps the lower body almost still. */
  bend: 2,
} as const;

export interface SwayMotion {
  kind: 'sway';
  amplitude?: number;
  hz?: number;
  bend?: number;
}

/** A vertex animation texture ready to play (what `loadVat` returns fits). */
export interface VatPlayback {
  readonly texture: Texture;
  readonly vertices: number;
  readonly frames: number;
  readonly fps: number;
  readonly loop: boolean;
  readonly width: number;
  readonly rowsPerFrame: number;
}

export interface VatMotion {
  kind: 'vat';
  clip: VatPlayback;
  /** Playback speed (1: the clip's own frame rate). */
  speed?: number;
}

export type CrowdMotion = { kind: 'none' } | SwayMotion | VatMotion;

/**
 * Sideways offset [x, z] of a point `y` metres above the base of a model `heightM`
 * tall, at time `timeS`, for a member with phase `phase` (0 to 1). The base never moves.
 */
export function swayOffset(
  y: number,
  heightM: number,
  timeS: number,
  phase: number,
  motion: Partial<Omit<SwayMotion, 'kind'>> = {},
): [number, number] {
  const amplitude = motion.amplitude ?? SWAY.amplitude;
  const hz = motion.hz ?? SWAY.hz;
  const bend = motion.bend ?? SWAY.bend;
  const k = Math.min(1, Math.max(0, heightM > 0 ? y / heightM : 0)) ** bend;
  const a = 2 * Math.PI * (hz * timeS + phase);
  const reach = amplitude * heightM * k;
  return [reach * Math.sin(a), 0.5 * reach * Math.cos(a)];
}

/** Uniforms one crowd shares across its meshes. */
export interface CrowdUniforms {
  hkTime: { value: number };
  hkSway: { value: [number, number, number, number] };
  hkVat: { value: Texture | null };
  hkVatInfo: { value: [number, number, number, number] };
  hkVatLoop: { value: number };
  hkVatSpeed: { value: number };
}

export function crowdUniforms(motion: CrowdMotion, heightM: number): CrowdUniforms {
  const sway = motion.kind === 'sway' ? motion : undefined;
  const vat = motion.kind === 'vat' ? motion : undefined;
  return {
    hkTime: { value: 0 },
    hkSway: {
      value: [
        sway?.amplitude ?? SWAY.amplitude,
        sway?.hz ?? SWAY.hz,
        sway?.bend ?? SWAY.bend,
        Math.max(1e-6, heightM),
      ],
    },
    hkVat: { value: vat?.clip.texture ?? null },
    hkVatInfo: {
      value: [
        vat?.clip.width ?? 1,
        vat?.clip.rowsPerFrame ?? 1,
        vat?.clip.frames ?? 1,
        vat?.clip.fps ?? 1,
      ],
    },
    hkVatLoop: { value: (vat?.clip.loop ?? true) ? 1 : 0 },
    hkVatSpeed: { value: vat?.speed ?? 1 },
  };
}

const DECLARE = /* glsl */ `
attribute float hkPhase;
uniform float hkTime;
uniform vec4 hkSway;
`;

const DECLARE_VAT = /* glsl */ `
attribute float hkVertex;
uniform sampler2D hkVat;
uniform vec4 hkVatInfo;
uniform float hkVatLoop;
uniform float hkVatSpeed;
`;

/** swayOffset, on `transformed` (the vertex in its mesh's coordinates). */
const SWAY_CHUNK = /* glsl */ `
{
  float hkK = pow(clamp(transformed.y / hkSway.w, 0.0, 1.0), hkSway.z);
  float hkA = 6.28318530718 * (hkSway.y * hkTime + hkPhase);
  float hkReach = hkSway.x * hkSway.w * hkK;
  transformed.x += hkReach * sin(hkA);
  transformed.z += 0.5 * hkReach * cos(hkA);
}
`;

/** vatFrame and vatTexel of the asset contract, then a blend of the two frames. */
const VAT_CHUNK = /* glsl */ `
{
  float hkFrames = hkVatInfo.z;
  float hkRaw = hkTime * hkVatSpeed * hkVatInfo.w / hkFrames + hkPhase;
  bool hkLoop = hkVatLoop > 0.5;
  float hkU = hkLoop ? fract(hkRaw) : clamp(hkRaw, 0.0, 1.0);
  float hkAlong = hkU * hkFrames;
  float hkF0 = min(floor(hkAlong), hkFrames - 1.0);
  float hkT = (hkLoop || hkRaw < 1.0) ? hkAlong - hkF0 : 0.0;
  float hkF1 = hkLoop ? mod(hkF0 + 1.0, hkFrames) : min(hkF0 + 1.0, hkFrames - 1.0);
  int hkV = int(hkVertex + 0.5);
  int hkW = int(hkVatInfo.x + 0.5);
  int hkR = int(hkVatInfo.y + 0.5);
  ivec2 hkA0 = ivec2(hkV % hkW, int(hkF0) * hkR + hkV / hkW);
  ivec2 hkA1 = ivec2(hkV % hkW, int(hkF1) * hkR + hkV / hkW);
  transformed = mix(texelFetch(hkVat, hkA0, 0).xyz, texelFetch(hkVat, hkA1, 0).xyz, hkT);
}
`;

/**
 * A copy of `material` whose vertex shader moves each member. Lighting, colour and the
 * rest of the material are untouched; normals stay those of the rest pose.
 */
export function crowdMaterial<M extends Material>(
  material: M,
  motion: CrowdMotion,
  uniforms: CrowdUniforms,
): M {
  const copy = material.clone() as M;
  if (motion.kind === 'none') return copy;
  const key = `hk-crowd-${motion.kind}`;
  copy.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\n${DECLARE}${motion.kind === 'vat' ? DECLARE_VAT : ''}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\n${motion.kind === 'vat' ? VAT_CHUNK : SWAY_CHUNK}`,
      );
  };
  copy.customProgramCacheKey = () => key;
  return copy;
}
