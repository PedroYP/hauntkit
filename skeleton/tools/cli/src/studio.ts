/**
 * `hk drawing studio <folder> --out <asset dir>` (T14, ADR-003, DW-07): one Studio folder
 * from drawings to an approved asset. Kiro's `asset-artist` agent reads the drawings and
 * writes `interpretation.json`; this command builds the asset, renders five views, scores
 * each outline against its drawing, and writes `report.json` and `review.html`, the page
 * the person opens to look at the model. Kiro reviews the renders in `review.json`; only
 * the person approves. Every file is checked.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import {
  interpretationSchema,
  renderView,
  reviewSchema,
  silhouetteIoU,
  studioProblems,
  type Interpretation,
  type RenderView,
  type Review,
  type StudioProblem,
  type ViewKind,
} from '@hauntkit/drawing/core';
import { buildDrawingAsset, type DrawingBuildResult } from './drawing.ts';
import { encodePng } from './image-io.ts';
import { writeJson } from './json.ts';
import type { Motion } from './vat.ts';

export interface StudioRun {
  interpretation: Interpretation;
  build: DrawingBuildResult;
  iou: Partial<Record<ViewKind, number>>;
  problems: StudioProblem[];
  review?: Review;
}

const RENDERS: readonly RenderView[] = ['front', 'side', 'back', 'top', 'three-quarter'];

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function issues(e: { issues: { path: PropertyKey[]; message: string }[] }): string {
  return e.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ');
}

const escapeHtml = (s: string): string =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

export async function runStudio(
  folder: string,
  options: {
    out: string;
    author: string;
    license: string;
    sourceUrl?: string;
    attribution?: string;
    heightM?: number;
    motion?: Motion;
  },
): Promise<StudioRun> {
  const dir = resolve(folder);
  const ipath = join(dir, 'interpretation.json');
  if (!existsSync(ipath))
    throw new Error(
      `${ipath} is missing: the asset-artist agent writes it from the drawings first.`,
    );
  const parsed = interpretationSchema.safeParse(readJson(ipath));
  if (!parsed.success) throw new Error(`interpretation.json: ${issues(parsed.error)}`);
  const interpretation = parsed.data;
  const views: Partial<Record<ViewKind, string>> = {};
  for (const [view, file] of Object.entries(interpretation.views) as [
    ViewKind,
    string | undefined,
  ][])
    if (file) views[view] = join(dir, file);
  const id =
    interpretation.title
      .toLowerCase()
      .normalize('NFD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 64) || 'drawing';
  const build = await buildDrawingAsset(options.out, {
    views,
    heightM: options.heightM ?? interpretation.height.suggestedM,
    // With one view, a thickness from the subject class: half the height for round subjects.
    ...(views.side
      ? {}
      : {
          depthM:
            (options.heightM ?? interpretation.height.suggestedM) *
            (interpretation.subject === 'round' ? 1 : 0.25),
        }),
    id,
    title: interpretation.title,
    author: options.author,
    license: options.license,
    ...(options.sourceUrl ? { sourceUrl: options.sourceUrl } : {}),
    ...(options.attribution ? { attribution: options.attribution } : {}),
    ...(options.motion ? { motion: options.motion } : {}),
  });

  // Renders and outline scores, from the most detailed level.
  const level = build.model.levels[0];
  const iou: Partial<Record<ViewKind, number>> = {};
  const renders = join(dir, 'renders');
  mkdirSync(renders, { recursive: true });
  if (level) {
    for (const view of RENDERS) {
      const img = renderView(level, build.model.texture, view);
      writeFileSync(join(renders, `${view}.png`), encodePng(img));
    }
    type Seg = { mask: Uint8Array; width: number; height: number };
    // A multi-view model knows each drawing's outline; a one-view model only the front's.
    const segs: Partial<Record<ViewKind, Seg>> =
      'views' in build.model
        ? (build.model as { views: Partial<Record<ViewKind, Seg>> }).views
        : { front: build.model.segmentation };
    for (const view of ['front', 'side', 'top', 'back'] as const) {
      const seg = segs[view];
      if (seg && views[view]) iou[view] = Math.round(silhouetteIoU(level, view, seg) * 1000) / 1000;
    }
  }
  let review: Review | undefined;
  const rpath = join(dir, 'review.json');
  const reviewProblems: StudioProblem[] = [];
  if (existsSync(rpath)) {
    const r = reviewSchema.safeParse(readJson(rpath));
    if (r.success) review = r.data;
    else reviewProblems.push({ severity: 'error', file: 'review.json', message: issues(r.error) });
  }
  const problems = [...studioProblems({ iou }, review), ...reviewProblems];
  const rel = (p: string): string => relative(dir, p).split(sep).join('/');
  await writeJson(join(dir, 'report.json'), {
    version: 1,
    asset: rel(join(resolve(options.out), 'asset.json')),
    sizeM: build.asset.sizeM,
    triangles: build.asset.levels.map((l) => l.triangles),
    iou,
    drawingProblems: build.drawingProblems,
    assetProblems: build.problems,
    studioProblems: problems,
    renders: RENDERS.map((v) => `renders/${v}.png`),
    ms: build.ms,
  });
  writeFileSync(join(dir, 'review.html'), reviewPage(interpretation, build, iou, problems, review));
  return { interpretation, build, iou, problems, ...(review ? { review } : {}) };
}

/** The page the person opens: the drawings, the renders, the scores, Kiro's findings, the approval. */
function reviewPage(
  i: Interpretation,
  build: DrawingBuildResult,
  iou: Partial<Record<ViewKind, number>>,
  problems: StudioProblem[],
  review?: Review,
): string {
  const drawings = Object.entries(i.views)
    .filter(([, f]) => f)
    .map(
      ([v, f]) =>
        `<figure><img src="${escapeHtml(String(f))}" alt="${v} drawing"><figcaption>${v} (drawing)</figcaption></figure>`,
    )
    .join('');
  const renders = RENDERS.map(
    (v) =>
      `<figure><img src="renders/${v}.png" alt="${v} render"><figcaption>${v}${iou[v as ViewKind] !== undefined ? ` · IoU ${iou[v as ViewKind]?.toFixed(3)}` : ''}</figcaption></figure>`,
  ).join('');
  const list = (items: string[]): string =>
    items.length === 0 ? '<p>None.</p>' : `<ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul>`;
  const status = review?.approved
    ? `Approved by ${escapeHtml(review.approved.by)} on ${review.approved.on}.`
    : 'Not approved yet: only a person approves, after looking at this page.';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Studio review · ${escapeHtml(i.title)}</title>
<style>
body{margin:0;padding:24px;background:#0b0b12;color:#f4f1ea;font:16px/1.4 system-ui,sans-serif}
h1{margin:0 0 4px}h2{margin:28px 0 8px;font-size:18px}
.grid{display:flex;flex-wrap:wrap;gap:12px}figure{margin:0;background:#181822;border-radius:12px;padding:8px}
img{display:block;width:220px;height:220px;object-fit:contain}figcaption{font-size:14px;color:#b9b4a8;margin-top:4px}
.error{color:#ff4d4f}.warning{color:#ffb300}code{background:#181822;padding:2px 6px;border-radius:6px}
</style></head><body>
<h1>${escapeHtml(i.title)}</h1>
<p>${escapeHtml(i.subject)} · ${build.asset.sizeM.height} m tall, ${build.asset.sizeM.width} × ${build.asset.sizeM.depth} m · ${build.asset.levels.map((l) => l.triangles).join(' and ')} triangles · built in ${build.ms} ms</p>
<p><strong>${status}</strong></p>
<h2>Drawings</h2><div class="grid">${drawings}</div>
<h2>Model</h2><div class="grid">${renders}</div>
<h2>Checks</h2>${list([...problems, ...build.problems.map((p) => ({ severity: p.severity, file: p.file, message: p.message }))].map((p) => `<span class="${p.severity}">${p.severity}</span> <code>${escapeHtml(p.file)}</code> ${escapeHtml(p.message)}`))}
<h2>Kiro's review</h2>${review ? `<p>Verdict: <strong>${review.verdict}</strong></p>${list(review.findings.map((f) => `<span class="${f.severity === 'note' ? '' : f.severity}">${f.severity}</span>${f.view ? ` (${f.view})` : ''} ${escapeHtml(f.text)}`))}` : '<p>Not reviewed yet.</p>'}
${i.askNext ? `<h2>Next drawing</h2><p>${i.askNext.view}: ${escapeHtml(i.askNext.reason)}</p>` : ''}
</body></html>
`;
}
