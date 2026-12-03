/**
 * The camera dimmer (rule UI-11): darkens the camera image behind virtual content
 * so the content stands out, without touching the content itself.
 *
 * On phones the browser composites the camera under the WebGL layer, which it
 * blends with premultiplied alpha. A full-screen quad drawn first, black with
 * alpha a, leaves the camera at (1 − a) of its brightness; content drawn after it
 * covers the quad. One draw call, no texture, nothing drawn at level 0. A DOM
 * overlay would dim the content too, so the quad lives in the scene.
 *
 * Pure rules (`nextDimLevel`, `dimAlpha`) are separate from the mesh.
 */
import {
  AddEquation,
  CustomBlending,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  ShaderMaterial,
  SrcAlphaFactor,
} from 'three';
import type { TrackingState } from '../platform/adapter.ts';
import type { Stage } from '../placement.ts';

/** Levels in the order the control cycles through them: 0 (off), then the app's steps. */
export function dimLevels(steps: readonly number[]): number[] {
  return [0, ...steps.filter((s) => s > 0 && s <= 0.7)];
}

/** The next level index: one tap, one step, back to off after the last one. */
export function nextDimLevel(index: number, count: number): number {
  return count <= 1 ? 0 : (index + 1) % count;
}

/**
 * The alpha actually drawn. The room is never dimmed while the person needs it:
 * not while scanning (they look for surfaces and walk), not while tracking is lost
 * (they must see where to point), not in the 3D view (there is no camera).
 */
export function dimAlpha(input: {
  level: number;
  stage: Stage;
  tracking: TrackingState;
  camera: boolean;
}): number {
  if (!input.camera || input.stage !== 'experience') return 0;
  if (input.tracking !== 'tracking' && input.tracking !== 'limited') return 0;
  return Math.min(0.7, Math.max(0, input.level));
}

export interface Dimmer {
  readonly mesh: Mesh;
  set(alpha: number): void;
  alpha(): number;
  dispose(): void;
}

export function createDimmer(): Dimmer {
  const material = new ShaderMaterial({
    uniforms: { uAlpha: { value: 0 } },
    // Clip-space quad: it covers the view whatever the camera.
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader:
      'uniform float uAlpha; void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, uAlpha); }',
    depthTest: false,
    depthWrite: false,
    // Opaque pass (drawn before content), with explicit blending so the alpha written
    // is exactly uAlpha: three.js turns normal blending off for opaque materials.
    transparent: false,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: SrcAlphaFactor,
    blendDst: OneMinusSrcAlphaFactor,
    blendSrcAlpha: OneFactor,
    blendDstAlpha: OneMinusSrcAlphaFactor,
  });
  const mesh = new Mesh(new PlaneGeometry(2, 2), material);
  mesh.name = 'hk-dimmer';
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.visible = false;
  let current = 0;
  return {
    mesh,
    set(alpha) {
      if (alpha === current) return;
      current = alpha;
      const uniform = material.uniforms.uAlpha;
      if (uniform) uniform.value = alpha;
      mesh.visible = alpha > 0;
    },
    alpha: () => current,
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
      mesh.removeFromParent();
    },
  };
}
