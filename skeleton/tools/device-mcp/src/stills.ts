/**
 * Still capture: an alternative to screen recording for guided tests that
 * spares the phone the video encoder (FN-016). The phone only copies its frame buffer (`screencap` without -p,
 * no PNG compression on the phone); the computer converts and tiles the frames.
 * Pure: the raw header, which stills to tile, and the ffmpeg arguments.
 */
import { filterPath, tileWidth } from './ffmpeg.ts';

/** Android `screencap` pixel formats (HAL pixel format codes) that ffmpeg reads directly. */
const FORMATS: Readonly<Record<number, { pix: string; bytes: number }>> = {
  1: { pix: 'rgba', bytes: 4 },
  2: { pix: 'rgb0', bytes: 4 },
  3: { pix: 'rgb24', bytes: 3 },
  4: { pix: 'rgb565le', bytes: 2 },
  5: { pix: 'bgra', bytes: 4 },
};

export interface RawFrame {
  width: number;
  height: number;
  /** ffmpeg pixel format name. */
  pix: string;
  /** Bytes before the pixels: 12, or 16 when a colour space follows the format (Android 9+). */
  headerBytes: number;
}

/** Reads the header of a raw `screencap` dump; undefined if it does not add up. */
export function parseRawScreencap(buf: Uint8Array): RawFrame | undefined {
  if (buf.length < 12) return undefined;
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const width = view.getUint32(0, true);
  const height = view.getUint32(4, true);
  const format = FORMATS[view.getUint32(8, true)];
  if (!format || width === 0 || height === 0 || width > 10_000 || height > 10_000) return undefined;
  const pixels = width * height * format.bytes;
  for (const headerBytes of [16, 12]) {
    if (buf.length === headerBytes + pixels) return { width, height, pix: format.pix, headerBytes };
  }
  return undefined;
}

/** Indices of `count` stills spread evenly over at most `slots` tiles, first and last included. */
export function pickStills(count: number, slots: number): number[] {
  const n = Math.max(0, Math.floor(count));
  const s = Math.max(1, Math.floor(slots));
  if (n <= s) return Array.from({ length: n }, (_, i) => i);
  if (s === 1) return [0];
  const picked = new Set<number>();
  for (let i = 0; i < s; i += 1) picked.add(Math.round((i * (n - 1)) / (s - 1)));
  return [...picked].sort((a, b) => a - b);
}

/** Width of a kept still, in pixels (readable, a fraction of the raw size). */
export const STILL_WIDTH_PX = 540;

/**
 * ffmpeg arguments that turn one raw still into a JPEG: a tile of a sheet with
 * `cols` columns and a time label, or a kept copy `STILL_WIDTH_PX` wide.
 */
export function stillTileArgs(input: {
  raw: string;
  frame: RawFrame;
  output: string;
  /** Tile of a sheet with this many columns; without it, a kept copy. */
  cols?: number;
  label?: string;
  fontFile?: string;
}): string[] {
  const width = input.cols === undefined ? STILL_WIDTH_PX : tileWidth(input.cols);
  const fontSize = Math.max(14, Math.round(width / 11));
  const font = input.fontFile ? `fontfile='${filterPath(input.fontFile)}':` : '';
  const label = input.label?.replace(/[':\\]/g, ' ');
  const filter =
    label === undefined
      ? `scale=${width}:-2`
      : `scale=${width}:-2,drawtext=${font}text='${label}':x=8:y=8:fontsize=${fontSize}:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=6`;
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-f',
    'rawvideo',
    '-pixel_format',
    input.frame.pix,
    '-video_size',
    `${input.frame.width}x${input.frame.height}`,
    '-skip_initial_bytes',
    String(input.frame.headerBytes),
    '-i',
    input.raw,
    '-vf',
    filter,
    '-frames:v',
    '1',
    '-q:v',
    '3',
    input.output,
  ];
}

/** ffmpeg arguments that tile numbered tiles (`tile-000.jpg`, …) into one sheet. */
export function stillSheetArgs(input: {
  pattern: string;
  cols: number;
  rows: number;
  output: string;
}): string[] {
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-i',
    input.pattern,
    '-vf',
    `tile=${input.cols}x${input.rows}:padding=4:margin=4:color=black`,
    '-frames:v',
    '1',
    '-q:v',
    '3',
    input.output,
  ];
}
