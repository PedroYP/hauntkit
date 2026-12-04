/**
 * Our own line drawings for the guide cards (no third-party images, nothing to license).
 * One 160 × 120 drawing per example; colours come from classes in guide.css:
 * r red (danger), g green (safe), y gold (route and zone), f* filled, t thin,
 * fall / rise loop a small motion.
 */
const svg = (body: string): string =>
  `<svg class="zd-art" viewBox="0 0 160 120" aria-hidden="true" focusable="false">${body}</svg>`;

const person = (x: number): string =>
  `<circle cx="${x}" cy="56" r="6"/><path d="M${x - 7} 90V76q0-8 7-8t7 8v14"/>`;

const rise = (xs: readonly number[], y: number): string =>
  xs
    .map(
      (x, i) =>
        `<circle class="fy rise" style="animation-delay:${(i * 0.27).toFixed(2)}s" cx="${x}" cy="${y - (i % 3) * 7}" r="2.4"/>`,
    )
    .join('');

export const ART = {
  // Dangers
  window: svg(
    `<rect x="48" y="12" width="64" height="74" rx="3"/><path d="M80 12v74M48 49h64M38 90h84"/>` +
      `<path class="r" d="M58 22l9 11-6 6 10 8M100 58l-7 9 7 5-5 9"/>` +
      `<g class="fall"><path class="fr" d="M60 98l6 4-7 3zM84 104l5-5 3 7zM102 96l6 3-5 4z"/></g>`,
  ),
  balcony: svg(
    `<path d="M34 6v106M18 112h124"/><rect x="34" y="62" width="80" height="7" rx="1"/>` +
      `<path d="M38 34h76M46 34v28M58 34v28M70 34v28M82 34v28M94 34v28M106 34v28M114 34v28"/>` +
      `<path class="r" d="M90 69l3 6-4 5"/>` +
      `<g class="fall"><path class="r" d="M118 82h14l-2 11h-10z"/><path class="r t" d="M114 72l3 5M126 70v6"/></g>`,
  ),
  cornice: svg(
    `<path d="M30 114V40h100v74"/><rect x="22" y="30" width="116" height="10" rx="1"/><path d="M30 46h100"/>` +
      `<rect x="44" y="58" width="18" height="26" rx="2"/><rect x="98" y="58" width="18" height="26" rx="2"/>` +
      `<path class="r" d="M108 30l4 5-3 5"/>` +
      `<g class="fall"><path class="fr" d="M112 50l7 2-3 6-6-2zM126 70l6 1-2 6-6-1zM104 92l5 2-3 5-4-3z"/></g>`,
  ),
  cables: svg(
    `<path d="M24 114V16M136 114V16M12 26h24M124 26h24"/><path class="t" d="M12 26Q80 58 148 26"/>` +
      `<path class="r" d="M36 32Q58 48 70 52M124 34Q104 48 96 62L92 82"/>` +
      `<path class="r t" d="M92 86l-7 4M92 86l7 3M92 86v9M92 86l-5-6M92 86l6-5"/>`,
  ),
  pole: svg(
    `<path d="M24 108h112"/><g transform="rotate(11 80 108)"><path d="M80 108V24M62 32h36M66 42h28"/>` +
      `<path class="t" d="M66 32v-5M94 32v-5"/></g>` +
      `<path class="r" d="M108 34q10 10 8 24M118 26q14 14 11 34M70 108l-7-6-7 4"/>`,
  ),
  elevator: svg(
    `<rect x="44" y="12" width="72" height="100" rx="3"/><path d="M44 30h72M80 30v82"/>` +
      `<path class="t" d="M68 26l4-7 4 7M84 19l4 7 4-7"/>` +
      `<circle class="r" cx="80" cy="70" r="24"/><path class="r" d="M63 53l34 34"/>`,
  ),
  glass: svg(
    `<rect x="36" y="12" width="88" height="96" rx="3"/><path class="t" d="M46 34l16-16M46 52l34-34"/>` +
      `<path class="r" d="M96 70l-18-6-12 5M96 70l-4-20 6-12M96 70l22-8M96 70l14 18 3 14M96 70l-12 20-12 8"/>`,
  ),
  shelf: svg(
    `<path d="M20 112h124"/><g transform="rotate(-8 60 112)"><rect x="38" y="14" width="52" height="98" rx="2"/>` +
      `<path d="M38 38h52M38 62h52M38 86h52"/><path class="t" d="M46 38V24M53 38V26M60 38V24M48 62V50M57 62V48"/></g>` +
      `<g class="fall"><rect class="r" x="104" y="40" width="12" height="16" rx="2" transform="rotate(20 110 48)"/>` +
      `<path class="r" d="M116 74h14l-3 12h-8z"/></g>`,
  ),
  // Safe spots
  column: svg(
    `<path d="M16 18h128M16 28h128M16 112h128"/><rect x="64" y="28" width="24" height="84" rx="1"/>` +
      `<path class="t" d="M70 40v60M82 40v60"/><circle class="g" cx="116" cy="70" r="15"/><path class="g" d="M109 70l5 5 9-10"/>`,
  ),
  table: svg(
    `<rect x="24" y="54" width="112" height="8" rx="2"/><path d="M34 62v50M126 62v50M16 112h128"/>` +
      `<circle class="g" cx="62" cy="86" r="7"/><path class="g" d="M70 88q18-4 24 10v14M72 98l-4 14M88 92l32-12"/>`,
  ),
  sign: svg(
    `<rect class="fg" x="46" y="12" width="68" height="68" rx="8"/>` +
      `<text x="80" y="66" text-anchor="middle" font-size="54" font-weight="900" fill="#0d0e11" stroke="none">S</text>` +
      `<path d="M30 112h100"/><path class="t" d="M60 94h40"/>`,
  ),
  // Route
  corridor: svg(
    `<path d="M18 6l46 34v40L18 114M142 6L96 40v40l46 34M64 40h32M64 80h32"/>` +
      `<circle class="fy" cx="80" cy="86" r="2.5"/><circle class="fy" cx="80" cy="94" r="3.5"/>` +
      `<circle class="fy" cx="80" cy="104" r="4.5"/><circle class="fy" cx="80" cy="116" r="5.5"/>`,
  ),
  stairs: svg(
    `<path d="M16 112h26V92h26V72h26V52h26V32h24"/>` +
      `<circle class="fy" cx="30" cy="104" r="4"/><circle class="fy" cx="56" cy="84" r="4"/>` +
      `<circle class="fy" cx="82" cy="64" r="4"/><circle class="fy" cx="108" cy="44" r="4"/>` +
      `<circle class="fy" cx="132" cy="24" r="4"/>`,
  ),
  out: svg(
    `<rect x="94" y="18" width="46" height="94" rx="2"/><rect class="fy" x="99" y="23" width="36" height="89" opacity="0.22"/>` +
      `<circle class="fy" cx="22" cy="104" r="3"/><circle class="fy" cx="42" cy="100" r="3.5"/>` +
      `<circle class="fy" cx="62" cy="96" r="4"/><circle class="fy" cx="82" cy="92" r="4.5"/>` +
      `<path class="y" d="M100 70h22M114 62l8 8-8 8"/>`,
  ),
  // Evacuation zone
  family: svg(
    `<ellipse class="y" cx="80" cy="96" rx="58" ry="14"/>${person(60)}${person(80)}${person(100)}` +
      rise([30, 44, 118, 132, 38, 124], 92),
  ),
  open: svg(
    `<path d="M24 60a13 13 0 0 1 2-25 16 16 0 0 1 30 0 13 13 0 0 1 2 25z"/><path d="M41 60v40M41 76l8-7"/>` +
      `<ellipse class="y" cx="104" cy="96" rx="38" ry="10"/>${rise([74, 88, 104, 120, 134, 96], 90)}`,
  ),
  away: svg(
    `<path d="M34 104V20M22 28h24M22 28Q10 40 6 44"/><path class="r t" stroke-dasharray="4 5" d="M44 96h24"/>` +
      `<path class="r t" d="M62 90l6 6-6 6"/><ellipse class="y" cx="104" cy="96" rx="26" ry="8"/>` +
      rise([84, 96, 108, 120, 102], 90),
  ),
} as const;

export type ArtId = keyof typeof ART;
