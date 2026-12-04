/**
 * The `asset.json` contract, version 1 (requirements 1.1 to 1.3; property AS1; ADR-024).
 * One model: its real size, its levels of detail from most to least detailed, and
 * where it comes from with its license. The axes and the pivot are fixed: those of
 * glTF 2.0 (metres, +Y up, the front facing +Z), with the pivot at the base's centre.
 */
import { z } from 'zod';
import { VAT_RULES, vatLayout } from './vat.ts';

export const ASSET_VERSION = 1;
/** At most this many levels of detail. */
export const MAX_LEVELS = 4;

const kebab = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** A GLB in the asset's own folder: no paths, so an asset folder can be moved whole. */
const glbFile = /^[A-Za-z0-9][A-Za-z0-9._-]*\.glb$/;
const metres = z.number().positive().max(1000);

export const levelSchema = z.strictObject({
  file: z.string().regex(glbFile),
  /** Triangles in the file, counted per node instance (written by `hk assets lod`). */
  triangles: z.number().int().positive(),
  /** From what share of the view's height this level shows; the last level shows from 0. */
  screen: z.number().min(0).max(1),
});

/** A vertex animation texture next to the GLBs (vat.ts has the file's layout). */
const vatFile = /^[A-Za-z0-9][A-Za-z0-9._-]*\.vat\.bin$/;
/** Most animations one asset carries. */
export const MAX_ANIMATIONS = 8;
/**
 * An animation baked for one level as a vertex animation texture (ADR-027): crowds play
 * it in the vertex shader. `width` repeats the layout rule of `vatLayout`, so a reader
 * needs no arithmetic and the validator can check the file's size.
 */
export const animationSchema = z.strictObject({
  name: z.string().max(40).regex(kebab),
  kind: z.literal('vat'),
  /** The level whose vertices the texture moves (its vertex order). */
  level: z.number().int().min(0),
  file: z.string().regex(vatFile),
  vertices: z.number().int().positive(),
  frames: z.number().int().min(2).max(VAT_RULES.maxFrames),
  fps: z.number().positive().max(VAT_RULES.maxFps),
  loop: z.boolean().default(true),
  encoding: z.literal('float16'),
  width: z.number().int().positive().max(VAT_RULES.maxTexturePx),
});
export const ORIGINS = ['drawing', 'generated', 'imported', 'authored', 'code'] as const;

export const provenanceSchema = z.strictObject({
  /**
   * `drawing`: our drawing-to-3D pipeline; `generated`: a local shape model; `imported`:
   * someone else's model; `authored`: made by hand in a 3D tool; `code`: written by code.
   */
  origin: z.enum(ORIGINS),
  /** SPDX identifier (https://spdx.org/licenses/), checked by the validator. */
  license: z.string().min(1).max(64),
  author: z.string().min(1).max(120),
  sourceUrl: z.url().optional(),
  /** The attribution text the license asks for, when it is not "title by author". */
  attribution: z.string().min(1).max(300).optional(),
  notes: z.string().max(500).optional(),
});

export const assetSchema = z
  .strictObject({
    $schema: z.string().optional(),
    version: z.literal(ASSET_VERSION),
    id: z.string().max(64).regex(kebab),
    title: z.string().min(1).max(80),
    /** The real size: width (x), height (y) and depth (z), metres. */
    sizeM: z.strictObject({ width: metres, height: metres, depth: metres }),
    axes: z.strictObject({
      units: z.literal('m'),
      up: z.literal('+Y'),
      forward: z.literal('+Z'),
      pivot: z.literal('base-centre'),
    }),
    levels: z.array(levelSchema).min(1).max(MAX_LEVELS),
    animations: z.array(animationSchema).max(MAX_ANIMATIONS).optional(),
    provenance: provenanceSchema,
  })
  .superRefine((a, ctx) => {
    // From most to least detailed (1.2).
    a.levels.forEach((level, i) => {
      const prev = a.levels[i - 1];
      if (prev && level.triangles >= prev.triangles)
        ctx.addIssue({
          code: 'custom',
          path: ['levels', i, 'triangles'],
          message: 'each level needs fewer triangles than the one before',
        });
      if (prev && level.screen >= prev.screen)
        ctx.addIssue({
          code: 'custom',
          path: ['levels', i, 'screen'],
          message: 'each level shows from a smaller screen share than the one before',
        });
    });
    const last = a.levels[a.levels.length - 1];
    if (last && last.screen !== 0)
      ctx.addIssue({
        code: 'custom',
        path: ['levels', a.levels.length - 1, 'screen'],
        message: 'the last level shows from screen share 0',
      });
    const files = a.levels.map((l) => l.file);
    if (new Set(files).size !== files.length)
      ctx.addIssue({ code: 'custom', path: ['levels'], message: 'each level needs its own file' });
    const names = new Set<string>();
    (a.animations ?? []).forEach((anim, i) => {
      if (anim.level >= a.levels.length)
        ctx.addIssue({
          code: 'custom',
          path: ['animations', i, 'level'],
          message: `there is no level ${anim.level}`,
        });
      if (names.has(anim.name))
        ctx.addIssue({
          code: 'custom',
          path: ['animations', i, 'name'],
          message: 'each animation needs its own name',
        });
      names.add(anim.name);
      const layout = vatLayout(anim.vertices, anim.frames);
      if (anim.width !== layout.width)
        ctx.addIssue({
          code: 'custom',
          path: ['animations', i, 'width'],
          message: `width must be ${layout.width} for ${anim.vertices} vertices`,
        });
      if (layout.height > VAT_RULES.maxTexturePx)
        ctx.addIssue({
          code: 'custom',
          path: ['animations', i, 'frames'],
          message: `the texture would be ${layout.height} px tall; at most ${VAT_RULES.maxTexturePx}: fewer frames`,
        });
    });
  });

export type AssetManifest = z.infer<typeof assetSchema>;
export type AssetLevel = z.infer<typeof levelSchema>;
export type AssetAnimation = z.infer<typeof animationSchema>;

/** Parses an `asset.json` value; problems come as "path: message" lines. */
export function parseAsset(
  input: unknown,
): { ok: true; asset: AssetManifest } | { ok: false; issues: string[] } {
  const r = assetSchema.safeParse(input);
  if (r.success) return { ok: true, asset: r.data };
  return {
    ok: false,
    issues: r.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
  };
}

/** The contract as a JSON Schema (draft 2020-12), for editors (1.3). */
export function assetJsonSchema(): Record<string, unknown> {
  return {
    ...z.toJSONSchema(assetSchema),
    title: 'HauntKit asset.json',
    description:
      'One 3D model: real size, levels of detail and license. Metres, +Y up, front facing +Z, pivot at the base centre (ADR-024).',
  };
}
