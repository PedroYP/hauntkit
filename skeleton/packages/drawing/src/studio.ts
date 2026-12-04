/**
 * What Kiro writes in the Studio (T14, ADR-003, DW-07), as checked contracts:
 * - `interpretation.json`: Kiro's reading of the drawings (the subject's class, which file
 *   shows which view, a suggested real height, parts that are flat);
 * - `review.json`: Kiro's review of the built model against the drawings, and the human's
 *   approval, which only a person gives.
 * Deterministic gates decide too: each view's silhouette must match its drawing.
 */
import { z } from 'zod';
import { SUBJECTS, VIEW_KINDS } from './views.ts';

export const STUDIO = {
  /** A view whose outline matches its drawing less than this is an error. */
  minIoU: 0.85,
  /** Below this, a warning: the person should look at that view. */
  warnIoU: 0.92,
} as const;

const view = z.enum(VIEW_KINDS);
const file = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*\.(png|jpe?g)$/i, 'a PNG or JPEG in the folder');

export const interpretationSchema = z.strictObject({
  version: z.literal(1),
  subject: z.enum(SUBJECTS),
  /** A short title for the asset, in the person's words. */
  title: z.string().min(1).max(80),
  /** Which photo shows which view. The front is required. */
  views: z.strictObject({
    front: file,
    side: file.optional(),
    top: file.optional(),
    back: file.optional(),
  }),
  height: z.strictObject({
    /** Metres; the person confirms it (ADR-004: the height is always asked). */
    suggestedM: z.number().positive().max(10),
    reason: z.string().min(3).max(200),
  }),
  /** The side drawing faces right, as the Studio needs; false means it must be mirrored or redrawn. */
  sideFacesRight: z.boolean().optional(),
  /** Parts drawn flat that inflation will make round (ears, wings, a cape). */
  flatParts: z.array(z.string().min(1).max(40)).max(10).default([]),
  /** The next drawing worth asking for, from the view standard, and why. */
  askNext: z.strictObject({ view, reason: z.string().min(3).max(200) }).optional(),
  notes: z.string().max(500).optional(),
});

export const findingSchema = z.strictObject({
  severity: z.enum(['error', 'warning', 'note']),
  view: z.enum([...VIEW_KINDS, 'three-quarter']).optional(),
  text: z.string().min(3).max(300),
});

export const reviewSchema = z.strictObject({
  version: z.literal(1),
  /** Silhouette agreement per view, copied from `report.json` (0 to 1). */
  iou: z.partialRecord(view, z.number().min(0).max(1)),
  findings: z.array(findingSchema).max(20),
  /** Kiro's opinion. It is not an approval. */
  verdict: z.enum(['looks-right', 'needs-changes']),
  /** Only a person approves, after looking at the model in the Studio page. */
  approved: z.strictObject({ by: z.string().min(1).max(80), on: z.iso.date() }).optional(),
});

export type Interpretation = z.infer<typeof interpretationSchema>;
export type Review = z.infer<typeof reviewSchema>;

export interface StudioProblem {
  severity: 'error' | 'warning';
  file: string;
  message: string;
}

/** The gates on a Studio folder's report and review: silhouettes, and a consistent review. */
export function studioProblems(
  report: { iou: Partial<Record<string, number>> },
  review?: Review,
): StudioProblem[] {
  const out: StudioProblem[] = [];
  for (const [v, iou] of Object.entries(report.iou)) {
    // The back only adds colour (ADR-004): its score is shown, never gated.
    if (iou === undefined || v === 'back') continue;
    if (iou < STUDIO.minIoU)
      out.push({
        severity: 'error',
        file: 'report.json',
        message: `The ${v} outline matches its drawing at ${iou.toFixed(2)} (at least ${STUDIO.minIoU}): check that drawing or the views given.`,
      });
    else if (iou < STUDIO.warnIoU)
      out.push({
        severity: 'warning',
        file: 'report.json',
        message: `The ${v} outline matches its drawing at ${iou.toFixed(2)}: look at that view.`,
      });
  }
  if (review) {
    if (review.verdict === 'looks-right' && review.findings.some((f) => f.severity === 'error'))
      out.push({
        severity: 'error',
        file: 'review.json',
        message: 'The review says "looks-right" but lists an error finding.',
      });
    if (review.approved && out.some((p) => p.severity === 'error'))
      out.push({
        severity: 'error',
        file: 'review.json',
        message: 'Approved while a gate fails: fix the errors first.',
      });
  }
  return out;
}

export function interpretationJsonSchema(): Record<string, unknown> {
  return { ...z.toJSONSchema(interpretationSchema), title: 'HauntKit Studio interpretation.json' };
}

export function reviewJsonSchema(): Record<string, unknown> {
  return { ...z.toJSONSchema(reviewSchema), title: 'HauntKit Studio review.json' };
}
