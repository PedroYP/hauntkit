/**
 * One depth buffer as the platform reports it, copied out of the XR frame
 * (WebXR Depth Sensing: the buffer is only valid during the frame callback).
 * Pure: reading a value at view coordinates and converting to metres.
 */

export interface DepthFrame {
  readonly width: number;
  readonly height: number;
  /** Raw values, row-major from the top-left; 0 means invalid. */
  readonly data: Uint16Array | Float32Array;
  readonly rawValueToMeters: number;
  /** `normDepthBufferFromNormView`, column-major 4 × 4. */
  readonly uvTransform: ArrayLike<number>;
  readonly timeMs: number;
}

/** The identity transform: depth buffer and view are aligned. */
export const IDENTITY_UV: readonly number[] = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** View coordinates (origin top left, v down) to normalised depth-buffer coordinates. */
export function toBufferUV(m: ArrayLike<number>, u: number, v: number): [number, number] {
  const at = (i: number): number => m[i] ?? 0;
  const x = at(0) * u + at(4) * v + at(12);
  const y = at(1) * u + at(5) * v + at(13);
  const w = at(3) * u + at(7) * v + at(15);
  return w !== 0 && w !== 1 ? [x / w, y / w] : [x, y];
}

const inUnit = (x: number): boolean => x >= 0 && x <= 1;

/** Depth in metres at view coordinates, or undefined when outside or invalid. */
export function depthAtView(f: DepthFrame, u: number, v: number): number | undefined {
  if (!inUnit(u) || !inUnit(v)) return undefined;
  const [bx, by] = toBufferUV(f.uvTransform, u, v);
  if (!inUnit(bx) || !inUnit(by)) return undefined;
  const col = Math.min(f.width - 1, Math.floor(bx * f.width));
  const row = Math.min(f.height - 1, Math.floor(by * f.height));
  const raw = f.data[row * f.width + col];
  if (raw === undefined || !(raw > 0)) return undefined;
  const d = raw * f.rawValueToMeters;
  return Number.isFinite(d) && d > 0 ? d : undefined;
}

/** The whole buffer in metres (0 stays 0), reusing `out` when it has the right size. */
export function metresBuffer(f: DepthFrame, out?: Float32Array): Float32Array {
  const n = f.width * f.height;
  const buf = out && out.length === n ? out : new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const raw = f.data[i] ?? 0;
    const d = raw > 0 ? raw * f.rawValueToMeters : 0;
    buf[i] = Number.isFinite(d) ? d : 0;
  }
  return buf;
}

/** Share of valid (non-zero) values, in [0, 1]. */
export function validShare(f: DepthFrame): number {
  const n = f.width * f.height;
  if (n === 0) return 0;
  let valid = 0;
  for (let i = 0; i < n; i += 1) if ((f.data[i] ?? 0) > 0) valid += 1;
  return valid / n;
}

/** A depth frame with the same distance everywhere: a wall facing the camera (development helper). */
export function constantDepthFrame(distanceM: number, timeMs: number, size = 16): DepthFrame {
  const data = new Float32Array(size * size).fill(Math.max(0, distanceM));
  return { width: size, height: size, data, rawValueToMeters: 1, uvTransform: IDENTITY_UV, timeMs };
}
