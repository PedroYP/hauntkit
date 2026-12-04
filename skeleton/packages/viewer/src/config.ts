/**
 * Data contracts of an app: the experience manifest and the theme.
 * Validated with zod; errors name every invalid field by its path.
 */
import { z } from 'zod';

export const CAPABILITIES = [
  'hitTest',
  'anchors',
  'planes',
  'depth',
  'light',
  'domOverlay',
  'cameraAccess',
  'geolocation',
  'orientation',
] as const;

export const capabilitySchema = z.enum(CAPABILITIES);
export type Capability = z.infer<typeof capabilitySchema>;

const kebabId = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'must be kebab-case (lowercase letters, digits and dashes)');

export const manifestSchema = z
  .object({
    version: z.literal(1),
    id: kebabId,
    /** i18n key of the app title (for example `app.title`). */
    title: z.string().min(1),
    capabilities: z
      .object({
        required: z.array(capabilitySchema).default([]),
        optional: z.array(capabilitySchema).default([]),
      })
      .default({ required: [], optional: [] }),
    /** What to do when a required capability is missing. */
    fallback: z.enum(['preview', 'none']).default('preview'),
    placement: z
      .object({
        surface: z.enum(['horizontal', 'vertical', 'any']).default('horizontal'),
        /** Width and depth in metres of the area the content needs. */
        footprintM: z.tuple([z.number().positive(), z.number().positive()]).optional(),
        /**
         * Far placement (T09): beyond hit-test, the screen-centre ray against the known
         * floor, up to `farMaxM` metres.
         */
        far: z.boolean().default(false),
        farMaxM: z.number().min(5).max(200).default(60),
      })
      .default({ surface: 'horizontal', far: false, farMaxM: 60 }),
    /**
     * The camera dimmer (UI-11): one pinned control cycles the camera view through
     * full brightness and these dim levels (share of the camera hidden, at most 0.7, so
     * the room stays visible). `false` removes the control.
     */
    dimmer: z
      .union([
        z.literal(false),
        z.object({
          steps: z.array(z.number().gt(0).max(0.7)).min(1).max(3).default([0.35, 0.65]),
        }),
      ])
      .default({ steps: [0.35, 0.65] }),
    /**
     * How the phone is held (UI-13, ADR-026). Chrome keeps the orientation an AR session
     * starts in, so with `portrait` or `landscape` the start screen asks the person to turn
     * the phone first. `any` follows the phone. In landscape the bar is a side column.
     */
    orientation: z.enum(['portrait', 'landscape', 'any']).default('portrait'),
    /**
     * Pages of the app reachable from the start screen, before AR starts (for example the
     * drawing page): at most 3, relative to the app or https. A link during AR would end it.
     */
    links: z
      .array(
        z.strictObject({
          /** i18n key of the link's label. */
          label: z.string().min(1),
          href: z.string().regex(/^(\.{0,2}\/|https:\/\/)/, 'must be relative or https'),
          icon: z.string().max(4).optional(),
        }),
      )
      .max(3)
      .default([]),
  })
  .superRefine((m, ctx) => {
    const both = m.capabilities.required.filter((c) => m.capabilities.optional.includes(c));
    for (const c of both) {
      ctx.addIssue({
        code: 'custom',
        path: ['capabilities', 'optional'],
        message: `"${c}" is listed as both required and optional`,
      });
    }
  });

export type Manifest = z.output<typeof manifestSchema>;
export type ManifestInput = z.input<typeof manifestSchema>;

const cssColor = z.string().min(1);

export const themeSchema = z.object({
  accent: cssColor.default('#ff7a1a'),
  accent2: cssColor.default('#ffb366'),
  panel: cssColor.default('rgba(14, 14, 22, 0.82)'),
  panelLight: cssColor.default('rgba(40, 40, 56, 0.9)'),
  text: cssColor.default('#f4f1ea'),
  text2: cssColor.default('#b9b4a8'),
  border: cssColor.default('rgba(255, 255, 255, 0.14)'),
  danger: cssColor.default('#ff4d4f'),
  success: cssColor.default('#39d98a'),
  background: cssColor.default('#0b0b12'),
  font: z.string().default('system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'),
  radiusPx: z.number().min(0).max(32).default(12),
  /** Height of bar buttons. 44 px is the minimum touch target. */
  buttonHeightPx: z
    .number()
    .min(44, 'must be at least 44 (minimum touch target)')
    .max(80)
    .default(44),
});

export type Theme = z.output<typeof themeSchema>;
export type ThemeInput = z.input<typeof themeSchema>;

export class ConfigError extends Error {
  readonly issues: { path: string; message: string }[];
  constructor(what: string, issues: { path: string; message: string }[]) {
    super(`Invalid ${what}:\n${issues.map((i) => `- ${i.path}: ${i.message}`).join('\n')}`);
    this.name = 'ConfigError';
    this.issues = issues;
  }
}

function formatPath(path: PropertyKey[]): string {
  let out = '';
  for (const part of path) {
    if (typeof part === 'number') out += `[${part}]`;
    else out += out === '' ? String(part) : `.${String(part)}`;
  }
  return out === '' ? '(root)' : out;
}

function parseWith<T extends z.ZodType>(schema: T, input: unknown, what: string): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new ConfigError(
    what,
    result.error.issues.map((i) => ({ path: formatPath(i.path), message: i.message })),
  );
}

export function parseManifest(input: unknown): Manifest {
  return parseWith(manifestSchema, input, 'manifest');
}

export function parseTheme(input: unknown): Theme {
  return parseWith(themeSchema, input ?? {}, 'theme');
}
