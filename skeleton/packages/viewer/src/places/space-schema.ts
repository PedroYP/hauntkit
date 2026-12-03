/**
 * The saved-space contract (requirement 3.2): what the spaces module writes to
 * local storage, and what an app may ship as a JSON file. Version 1.
 */
import { z } from 'zod';
import { MARKS } from './marks.ts';

// Zod 4 numbers reject Infinity and NaN.
const vec3 = z.tuple([z.number(), z.number(), z.number()]);
const pointSurface = z.enum(['floor', 'table', 'wall', 'side']);

export const markSchema = z.object({
  id: z.string().regex(/^m\d+$/),
  kind: z.string().min(1).max(40),
  p: vec3,
  orientation: z.enum(['horizontal', 'vertical']),
  far: z.boolean(),
  atMs: z.number(),
});

export const spaceSchema = z.object({
  version: z.literal(1),
  appId: z.string().min(1).max(80),
  id: z.string().min(1).max(80),
  /** Horizontal distance between the reference points A and B, metres. */
  separationM: z.number().min(0.5).max(100),
  /** Heights of A and B above the floor, when a floor was known. */
  heightsM: z.tuple([z.number(), z.number()]).optional(),
  /** What A and B lay on, when the viewer knew (said again when returning, FN-022). */
  pointSurfaces: z.tuple([pointSurface, pointSurface]).optional(),
  marks: z.array(markSchema).max(MARKS.max),
  savedAt: z.iso.datetime(),
});

export type SavedSpace = z.infer<typeof spaceSchema>;

export function parseSpace(input: unknown): SavedSpace | undefined {
  const r = spaceSchema.safeParse(input);
  return r.success ? r.data : undefined;
}

export const spaceStorageKey = (appId: string, spaceId: string): string =>
  `hk.space.${appId}.${spaceId}`;
