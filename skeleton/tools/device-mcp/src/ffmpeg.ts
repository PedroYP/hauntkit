/**
 * Contact sheets: frames sampled evenly over a time range, stamped with their
 * time and tiled into one JPEG the agent can look at.
 */

export interface SheetRequest {
  durationS: number;
  cols: number;
  rows: number;
  startS?: number;
  endS?: number;
}

export interface SheetLayout {
  startS: number;
  lengthS: number;
  intervalS: number;
  count: number;
  /** Times (s, from the start of the video) of each tile. */
  times: number[];
}

/** Shortest gap between frames worth showing. */
export const MIN_INTERVAL_S = 0.25;
/** Maximum sheet width, so the image stays readable by vision models. */
export const MAX_SHEET_WIDTH_PX = 2000;

export function sheetLayout(req: SheetRequest): SheetLayout {
  const duration = Math.max(0, req.durationS);
  const start = Math.min(Math.max(0, req.startS ?? 0), duration);
  const end = Math.max(start, Math.min(req.endS ?? duration, duration));
  const length = end - start;
  const slots = Math.max(1, Math.floor(req.cols) * Math.floor(req.rows));
  const count = Math.max(1, Math.min(slots, Math.floor(length / MIN_INTERVAL_S) || 1));
  const intervalS = length > 0 ? length / count : MIN_INTERVAL_S;
  const times = Array.from({ length: count }, (_, i) => start + i * intervalS);
  return { startS: start, lengthS: length, intervalS, count, times };
}

export function tileWidth(cols: number, padding = 4): number {
  return Math.min(270, Math.floor((MAX_SHEET_WIDTH_PX - padding * (cols + 1)) / Math.max(1, cols)));
}

/** Escapes a path for use inside a quoted ffmpeg filter option. */
export function filterPath(path: string): string {
  return path.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
}

export interface SheetFilterInput {
  layout: SheetLayout;
  cols: number;
  rows: number;
  fontFile?: string;
}

/** The -vf filter graph: sample, scale, stamp the time, tile. */
export function contactSheetFilter({ layout, cols, rows, fontFile }: SheetFilterInput): string {
  const width = tileWidth(cols);
  const fontSize = Math.max(14, Math.round(width / 11));
  const font = fontFile ? `fontfile='${filterPath(fontFile)}':` : '';
  const offset = layout.startS.toFixed(3);
  const drawtext =
    `drawtext=${font}text='%{pts\\:hms\\:${offset}}':x=8:y=8:fontsize=${fontSize}:` +
    'fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=6';
  return [
    `fps=1/${layout.intervalS.toFixed(4)}`,
    `scale=${width}:-2`,
    drawtext,
    `tile=${cols}x${rows}:padding=4:margin=4:color=black`,
  ].join(',');
}

/** Full ffmpeg argument list (input seeking keeps long videos fast). */
export function contactSheetArgs(
  input: SheetFilterInput & { video: string; output: string },
): string[] {
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-ss',
    input.layout.startS.toFixed(3),
    '-t',
    input.layout.lengthS.toFixed(3),
    '-i',
    input.video,
    '-vf',
    contactSheetFilter(input),
    '-frames:v',
    '1',
    '-q:v',
    '3',
    input.output,
  ];
}

export function parseDuration(ffprobeOutput: string): number | undefined {
  const value = Number.parseFloat(ffprobeOutput.trim());
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

/** A font that drawtext can load without fontconfig. */
export function defaultFontFile(
  platform: NodeJS.Platform,
  env: Record<string, string | undefined>,
): string | undefined {
  if (platform === 'win32') return `${env.SystemRoot ?? 'C:\\Windows'}\\Fonts\\arial.ttf`;
  if (platform === 'darwin') return '/System/Library/Fonts/Supplemental/Arial.ttf';
  return '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf';
}
