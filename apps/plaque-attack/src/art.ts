/**
 * Our own line drawings for the cards and the menu (160 × 120, no third-party images).
 * Classes from guide.css: a accent, p plaque, g gum, f* fills, t thin; spin, rub and
 * twinkle loop a small motion.
 */
const svg = (body: string): string =>
  `<svg class="pa-art" viewBox="0 0 160 120" aria-hidden="true" focusable="false">${body}</svg>`;

/** A brush seen from the side: handle to the right, bristles down, tips at (0, 0). */
const brush = (x: number, y: number, deg: number, cls = ''): string =>
  `<g class="${cls}" transform="translate(${x} ${y}) rotate(${deg})">` +
  `<rect class="fa" x="-6" y="-14" width="30" height="6" rx="3"/>` +
  `<path class="t" d="M-3 -8v8M1 -8v8M5 -8v8M9 -8v8M13 -8v8M17 -8v8M21 -8v8"/>` +
  `<path class="a" d="M24 -11h52" stroke-width="5"/></g>`;

const tooth = (d: string, colour: string): string =>
  `<path class="fw" d="${d}"/><path d="${d}" style="stroke:${colour}"/>`;

const INCISOR = 'M62 22h36q4 0 4 4l-4 32q-1 5-6 5h-24q-5 0-6-5l-4-32q0-4 4-4zM68 63q12 46 24 0';
const CANINE =
  'M80 12l20 16q4 4 2 10l-4 22q-1 4-6 4h-24q-5 0-6-4l-4-22q-2-6 2-10zM68 64q12 50 24 0';
const PREMOLAR =
  'M58 30q6-14 12-4q10 4 20 0q6-10 12 4q2 10-2 24q-2 6-8 6h-24q-6 0-8-6q-4-14-2-24zM68 60q12 46 24 0';
const MOLAR =
  'M48 30q5-12 11-4q6 4 11 0q5-6 10 0q6 4 11 0q6-8 11 4q3 12-2 26q-2 5-8 5h-36q-6 0-8-5q-5-14 0-26zM56 61q2 34 10 38q4-20 8-38M86 61q4 18 8 38q8-4 10-38';

const blob = (x: number, y: number): string =>
  `<path class="fp" d="M${x - 12} ${y}q-2-12 10-13q8-6 14 2q10 2 8 12q2 9-10 9h-14q-10 0-8-10z"/>` +
  `<circle class="fw" cx="${x - 3}" cy="${y - 3}" r="3"/><circle class="fw" cx="${x + 6}" cy="${y - 3}" r="3"/>` +
  `<circle class="fk" cx="${x - 2}" cy="${y - 2}" r="1.4"/><circle class="fk" cx="${x + 7}" cy="${y - 2}" r="1.4"/>`;

const star = (x: number, y: number, r: number, delay: number): string =>
  `<path class="fa twinkle" style="animation-delay:${delay}s" d="M${x} ${y - r}q1.5 ${r - 1.5} ${r} ${r}q-${r - 1.5} 1.5-${r} ${r}q-1.5-${r - 1.5}-${r}-${r}q${r - 1.5}-1.5 ${r}-${r}z"/>`;

export const ART = {
  bass: svg(
    `<rect class="fw" x="66" y="18" width="30" height="74" rx="12"/><rect x="66" y="18" width="30" height="74" rx="12"/>` +
      `<path class="fg" d="M24 114q22-44 44-44h26q22 0 44 44z"/>` +
      brush(64, 70, 225) +
      `<path class="a t" d="M36 70a28 28 0 0 1 8-20"/><text x="22" y="50" fill="#3fd8c2" stroke="none" font-size="15" font-weight="800">45°</text>`,
  ),
  scrub: svg(
    `<path class="fg" d="M14 104q66-26 132 0v10H14z"/>` +
      [24, 50, 76, 102, 128]
        .map((x) => `<rect class="fw" x="${x}" y="52" width="22" height="48" rx="8"/>`)
        .join('') +
      brush(52, 64, 0, 'rub') +
      `<path class="a" d="M44 30h46M44 30l7-6M44 30l7 6M90 30l-7-6M90 30l-7 6"/>`,
  ),
  fones: svg(
    [26, 50, 74, 98, 122]
      .map(
        (x) =>
          `<rect class="fw" x="${x}" y="34" width="20" height="26" rx="7"/><rect class="fw" x="${x}" y="62" width="20" height="26" rx="7"/>`,
      )
      .join('') +
      `<path class="fg" d="M18 34q62-22 124 0v-12H18zM18 88q62 22 124 0v12H18z"/>` +
      `<g class="spin"><path class="a" d="M110 61a30 30 0 1 1-8-21"/><path class="a" d="M102 40l1 10 9-5"/></g>`,
  ),
  clock: svg(
    `<circle cx="64" cy="62" r="36"/><path class="a" d="M64 62V38M64 62l16 10"/>` +
      `<path class="t" d="M64 30v4M96 62h-4M64 94v-4M32 62h4"/>` +
      `<text x="112" y="58" fill="#3fd8c2" stroke="none" font-size="26" font-weight="900">2'</text>` +
      `<text x="112" y="88" fill="#f1f6f5" stroke="none" font-size="22" font-weight="900">×2</text>`,
  ),
  plaque: svg(tooth(MOLAR, '#f1f6f5') + blob(62, 58) + blob(100, 56)),
  aim: svg(
    blob(80, 66) +
      `<circle cx="80" cy="62" r="22"/><circle class="fw" cx="80" cy="62" r="2.5"/>` +
      brush(96, 72, 0, 'rub'),
  ),
  sparkle: svg(
    tooth(MOLAR, '#3fd8c2') + star(40, 30, 9, 0) + star(124, 42, 7, 0.4) + star(110, 16, 5, 0.8),
  ),
  incisor: svg(tooth(INCISOR, '#5ab8ff')),
  canine: svg(tooth(CANINE, '#ffc65a')),
  premolar: svg(tooth(PREMOLAR, '#62e0a0')),
  molar: svg(tooth(MOLAR, '#c08bff')),
} as const;

export type ArtId = keyof typeof ART;
