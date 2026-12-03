/**
 * Occlusion by real depth (requirements 2.1 to 2.5): a full-screen quad drawn
 * before everything else that writes only depth. Where the real scene (pushed
 * back by the bias) is closer than virtual content, the content fails the
 * depth test. Invalid depth, depth beyond the usable range and depth points in
 * the floor band write nothing. See the spec's design for the steps.
 */
import {
  AlwaysDepth,
  DataTexture,
  FloatType,
  Matrix4,
  Mesh,
  NearestFilter,
  PlaneGeometry,
  RedFormat,
  ShaderMaterial,
  type Camera,
} from 'three';
import { DEPTH } from './rules.ts';

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uDepth;
uniform mat4 uUvTransform;
uniform mat4 uProjection;
uniform mat4 uCameraWorld;
uniform float uHasFloor;
uniform float uFloorY;
uniform float uHasSupport;
uniform float uSupportY;
uniform float uBand;
uniform float uMaxM;
uniform float uBiasBase;
uniform float uBiasPer;
uniform float uBiasMax;
varying vec2 vUv;
void main() {
  // View coordinates: origin top left, v down (WebXR Depth Sensing).
  vec4 b = uUvTransform * vec4(vUv.x, 1.0 - vUv.y, 0.0, 1.0);
  vec2 buv = b.xy / b.w;
  if (buv.x < 0.0 || buv.x > 1.0 || buv.y < 0.0 || buv.y > 1.0) discard;
  float d = texture2D(uDepth, buv).r;
  if (d <= 0.0 || d > uMaxM) discard;
  if (uHasFloor > 0.5 || uHasSupport > 0.5) {
    vec2 ndc = vUv * 2.0 - 1.0;
    float x = (ndc.x + uProjection[2][0]) * d / uProjection[0][0];
    float y = (ndc.y + uProjection[2][1]) * d / uProjection[1][1];
    vec4 world = uCameraWorld * vec4(x, y, -d, 1.0);
    // Near the floor or the surface the content rests on, the plane wins over depth.
    if (uHasFloor > 0.5 && abs(world.y - uFloorY) < uBand) discard;
    if (uHasSupport > 0.5 && abs(world.y - uSupportY) < uBand) discard;
  }
  float db = d + min(uBiasMax, uBiasBase + uBiasPer * d);
  float ndcZ = (uProjection[2][2] * -db + uProjection[3][2]) / db;
  gl_FragDepth = clamp(ndcZ * 0.5 + 0.5, 0.0, 1.0);
  gl_FragColor = vec4(0.0);
}`;

export interface OcclusionPass {
  readonly mesh: Mesh;
  /** New depth in metres (row-major from the top left) and its view-to-buffer transform. */
  setDepth(
    metres: Float32Array,
    width: number,
    height: number,
    uvTransform: ArrayLike<number>,
  ): void;
  /** The known floor and its band; undefined floor turns the band off. */
  setFloor(floorY: number | undefined, bandM: number): void;
  /** Height of the surface the content rests on (same band); undefined: none. */
  setSupport(y: number | undefined): void;
  setEnabled(on: boolean): void;
  dispose(): void;
}

export function createOcclusionPass(): OcclusionPass {
  let texture = new DataTexture(new Float32Array(1), 1, 1, RedFormat, FloatType);
  const setup = (t: DataTexture): DataTexture => {
    t.minFilter = NearestFilter;
    t.magFilter = NearestFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  };
  setup(texture);
  const uvMatrix = new Matrix4();
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uDepth: { value: texture },
      uUvTransform: { value: uvMatrix },
      uProjection: { value: new Matrix4() },
      uCameraWorld: { value: new Matrix4() },
      uHasFloor: { value: 0 },
      uFloorY: { value: 0 },
      uHasSupport: { value: 0 },
      uSupportY: { value: 0 },
      uBand: { value: DEPTH.bandDefaultM },
      uMaxM: { value: DEPTH.maxOccluderM },
      uBiasBase: { value: DEPTH.biasBaseM },
      uBiasPer: { value: DEPTH.biasPerM },
      uBiasMax: { value: DEPTH.biasMaxM },
    },
    colorWrite: false,
    depthWrite: true,
    depthTest: true,
    depthFunc: AlwaysDepth,
  });
  const mesh = new Mesh(new PlaneGeometry(2, 2), material);
  mesh.name = 'hk-depth-occlusion';
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.visible = false;
  // Each view (one on a phone) renders with its own camera: read its matrices here.
  mesh.onBeforeRender = (_renderer, _scene, camera: Camera) => {
    (material.uniforms.uProjection?.value as Matrix4).copy(camera.projectionMatrix);
    (material.uniforms.uCameraWorld?.value as Matrix4).copy(camera.matrixWorld);
  };

  return {
    mesh,
    setDepth(metres, width, height, uvTransform) {
      const img = texture.image as { width: number; height: number; data: Float32Array };
      if (img.width !== width || img.height !== height) {
        texture.dispose();
        texture = setup(new DataTexture(metres, width, height, RedFormat, FloatType));
        if (material.uniforms.uDepth) material.uniforms.uDepth.value = texture;
      } else {
        img.data = metres;
        texture.needsUpdate = true;
      }
      uvMatrix.fromArray(Array.from(uvTransform));
    },
    setFloor(floorY, bandM) {
      const u = material.uniforms;
      if (u.uHasFloor) u.uHasFloor.value = floorY === undefined ? 0 : 1;
      if (u.uFloorY) u.uFloorY.value = floorY ?? 0;
      if (u.uBand) u.uBand.value = bandM;
    },
    setSupport(y) {
      const u = material.uniforms;
      if (u.uHasSupport) u.uHasSupport.value = y === undefined ? 0 : 1;
      if (u.uSupportY) u.uSupportY.value = y ?? 0;
    },
    setEnabled(on) {
      mesh.visible = on;
    },
    dispose() {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
