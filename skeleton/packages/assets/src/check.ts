/**
 * Asset checks (requirements 2.1 to 2.6; properties AS3 to AS6; ADR-024, ADR-008).
 * An `asset.json` against what the inspector read from each GLB. Every problem has a
 * code, a severity, the file it concerns and a sentence with the fix. Pure: the Node
 * inspector (`@hauntkit/cli`) builds the summaries.
 */
import type { AssetLevel, AssetManifest } from './schema.ts';
import { vatBytes, vatLayout } from './vat.ts';

type Vec3 = readonly [number, number, number];

/** What the inspector reads from one GLB. */
export interface GlbSummary {
  readonly file: string;
  readonly bytes: number;
  /** World bounds of the default scene, metres. */
  readonly min: Vec3;
  readonly max: Vec3;
  /** Triangles of triangle primitives, counted once per node that uses the mesh. */
  readonly triangles: number;
  readonly materials: number;
  /** Largest texture side in pixels; 0 without textures. */
  readonly maxTexturePx: number;
  readonly extensions: readonly string[];
  /**
   * Vertices of triangle primitives in the order a vertex animation texture uses:
   * nodes in scene order, primitives in mesh order (ADR-027). Absent from old summaries.
   */
  readonly vertices?: number;
}

export type Severity = 'error' | 'warning';
export type ProblemCode =
  | 'schema'
  | 'file-missing'
  | 'file-unreadable'
  | 'license-unknown'
  | 'license-attribution'
  | 'license-nc'
  | 'license-nd'
  | 'license-nd-levels'
  | 'scale'
  | 'units'
  | 'z-up'
  | 'pivot-base'
  | 'pivot-centre'
  | 'triangles-declared'
  | 'triangles-max'
  | 'triangles-level0'
  | 'single-level'
  | 'bytes-max'
  | 'bytes-warn'
  | 'materials'
  | 'texture-size'
  | 'extension-unsupported'
  | 'extension-ktx2'
  | 'vat-size'
  | 'vat-vertices';

export interface AssetProblem {
  readonly code: ProblemCode;
  readonly severity: Severity;
  /** `asset.json` or the level's GLB. */
  readonly file: string;
  readonly message: string;
}

/**
 * Thresholds. Budgets follow Google's Scene Viewer model requirements (read 2026-12-03):
 * 100,000 triangles recommended at most (30,000 to 50,000 ideal), 10 materials, textures
 * up to 2048 px, 10 MB recommended and 15 MB at most. Level 0 warns above 50,000 because
 * an app places several models. The 3 % size tolerance is ADR-004's; the rest are ours.
 */
export const ASSET_RULES = {
  sizeTolerance: 0.03,
  sizeMinM: 0.005,
  pivotTolerance: 0.02,
  pivotMinM: 0.005,
  maxTriangles: 100_000,
  level0WarnTriangles: 50_000,
  singleLevelWarnTriangles: 10_000,
  maxBytes: 15_000_000,
  warnBytes: 10_000_000,
  maxMaterials: 10,
  maxTexturePx: 2048,
} as const;

/** Extensions the loader handles with no setup by the app (three.js r187 GLTFLoader). */
export const SUPPORTED_EXTENSIONS: readonly string[] = [
  'KHR_lights_punctual',
  'KHR_materials_anisotropy',
  'KHR_materials_clearcoat',
  'KHR_materials_diffuse_roughness',
  'KHR_materials_dispersion',
  'KHR_materials_emissive_strength',
  'KHR_materials_ior',
  'KHR_materials_iridescence',
  'KHR_materials_sheen',
  'KHR_materials_specular',
  'KHR_materials_transmission',
  'KHR_materials_unlit',
  'KHR_materials_volume',
  'KHR_mesh_quantization',
  'KHR_meshopt_compression',
  'KHR_texture_transform',
  'EXT_materials_bump',
  'EXT_mesh_gpu_instancing',
  'EXT_meshopt_compression',
  'EXT_texture_avif',
  'EXT_texture_webp',
];

/**
 * SPDX identifiers the validator knows (https://spdx.org/licenses/). `LicenseRef-*`
 * names custom terms, which need a `sourceUrl` to read them.
 */
export const KNOWN_LICENSES: readonly string[] = [
  'CC0-1.0',
  'MIT',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'CC-BY-3.0',
  'CC-BY-4.0',
  'CC-BY-SA-3.0',
  'CC-BY-SA-4.0',
  'CC-BY-NC-3.0',
  'CC-BY-NC-4.0',
  'CC-BY-NC-SA-3.0',
  'CC-BY-NC-SA-4.0',
  'CC-BY-ND-3.0',
  'CC-BY-ND-4.0',
  'CC-BY-NC-ND-3.0',
  'CC-BY-NC-ND-4.0',
];

const problem = (
  code: ProblemCode,
  severity: Severity,
  file: string,
  message: string,
): AssetProblem => ({ code, severity, file, message });

/** The license rules (2.1, AS5). */
export function checkLicense(asset: AssetManifest): AssetProblem[] {
  const out: AssetProblem[] = [];
  const p = asset.provenance;
  const id = p.license;
  const custom = id.startsWith('LicenseRef-');
  if (!custom && !KNOWN_LICENSES.includes(id)) {
    out.push(
      problem(
        'license-unknown',
        'error',
        'asset.json',
        `License "${id}" is not a known SPDX identifier: use one such as CC0-1.0 or CC-BY-4.0, or LicenseRef-<name> with a sourceUrl for custom terms.`,
      ),
    );
    return out;
  }
  if (custom && !p.sourceUrl)
    out.push(
      problem(
        'license-attribution',
        'error',
        'asset.json',
        `Custom license "${id}" needs provenance.sourceUrl pointing at its terms.`,
      ),
    );
  if (id.startsWith('CC-BY') && !p.sourceUrl && !p.attribution)
    out.push(
      problem(
        'license-attribution',
        'error',
        'asset.json',
        `${id} asks for attribution: add provenance.sourceUrl (where the model comes from) or provenance.attribution (the text to show).`,
      ),
    );
  if (id.includes('-NC'))
    out.push(
      problem(
        'license-nc',
        'warning',
        'asset.json',
        `${id} forbids commercial use: fine for this project, but an app built on it cannot be sold with this model.`,
      ),
    );
  if (id.includes('-ND')) {
    out.push(
      problem(
        'license-nd',
        'warning',
        'asset.json',
        `${id} forbids sharing changed versions: do not recolour, cut or simplify the model.`,
      ),
    );
    if (asset.levels.length > 1)
      out.push(
        problem(
          'license-nd-levels',
          'error',
          'asset.json',
          `${id} forbids sharing changed versions, and simplified levels are changed versions: keep one level, or use a model whose license allows changes.`,
        ),
      );
  }
  return out;
}

const AXES = ['width', 'height', 'depth'] as const;
const pct = (x: number): string => `${Math.round(x * 100)} %`;
const m = (x: number): string => `${x.toFixed(3)} m`;

function offBy(actual: number, declared: number, tol: number, minM: number): boolean {
  return Math.abs(actual - declared) > Math.max(minM, tol * declared);
}

/** Scale, units and up axis of one level (2.2, AS3). */
export function checkScale(asset: AssetManifest, s: GlbSummary): AssetProblem[] {
  const R = ASSET_RULES;
  const dims = [s.max[0] - s.min[0], s.max[1] - s.min[1], s.max[2] - s.min[2]] as const;
  const declared = [asset.sizeM.width, asset.sizeM.height, asset.sizeM.depth] as const;
  const off = dims.map((d, i) => offBy(d, declared[i] ?? 0, R.sizeTolerance, R.sizeMinM));
  if (!off.some(Boolean)) return [];
  // Height along z and depth along y: exported Z-up.
  if (
    off[1] &&
    off[2] &&
    !offBy(dims[2], declared[1], R.sizeTolerance, R.sizeMinM) &&
    !offBy(dims[1], declared[2], R.sizeTolerance, R.sizeMinM) &&
    !off[0]
  )
    return [
      problem(
        'z-up',
        'error',
        s.file,
        `The model looks Z-up: its ${m(dims[2])} height lies along z. Turn it −90° about X, or export with +Y up.`,
      ),
    ];
  // Every axis off by the same factor of 100 or 1000: centimetres or millimetres.
  const ratios = dims.map((d, i) => d / (declared[i] ?? 1));
  for (const [factor, unit] of [
    [100, 'centimetres'],
    [1000, 'millimetres'],
  ] as const)
    if (ratios.every((r) => Math.abs(r / factor - 1) <= R.sizeTolerance))
      return [
        problem(
          'units',
          'error',
          s.file,
          `The model is ${factor} times too large: it looks exported in ${unit}. Export in metres (scale ${1 / factor}).`,
        ),
      ];
  return AXES.flatMap((axis, i) => {
    if (!off[i]) return [];
    const d = dims[i] ?? 0;
    const want = declared[i] ?? 0;
    return [
      problem(
        'scale',
        'error',
        s.file,
        `The ${axis} is ${m(d)} in the file and ${m(want)} in sizeM (${pct(Math.abs(d - want) / want)} off): scale the model, or correct sizeM.${axis}.`,
      ),
    ];
  });
}

/** Pivot at the base's centre (2.3, AS4). */
export function checkPivot(asset: AssetManifest, s: GlbSummary): AssetProblem[] {
  const R = ASSET_RULES;
  const out: AssetProblem[] = [];
  const base = s.min[1];
  if (Math.abs(base) > Math.max(R.pivotMinM, R.pivotTolerance * asset.sizeM.height))
    out.push(
      problem(
        'pivot-base',
        'error',
        s.file,
        `The base is ${m(Math.abs(base))} ${base > 0 ? 'above' : 'below'} the origin: move the model so it rests on y = 0.`,
      ),
    );
  const cx = (s.min[0] + s.max[0]) / 2;
  const cz = (s.min[2] + s.max[2]) / 2;
  if (
    Math.abs(cx) > Math.max(R.pivotMinM, R.pivotTolerance * asset.sizeM.width) ||
    Math.abs(cz) > Math.max(R.pivotMinM, R.pivotTolerance * asset.sizeM.depth)
  )
    out.push(
      problem(
        'pivot-centre',
        'error',
        s.file,
        `The base's centre is at x = ${m(cx)}, z = ${m(cz)}: move the model so it is centred on the origin.`,
      ),
    );
  return out;
}

/** Counts, budgets and extensions of one level (2.4, 2.5, AS6). */
export function checkBudget(
  asset: AssetManifest,
  level: AssetLevel,
  index: number,
  s: GlbSummary,
): AssetProblem[] {
  const R = ASSET_RULES;
  const out: AssetProblem[] = [];
  if (level.triangles !== s.triangles)
    out.push(
      problem(
        'triangles-declared',
        'error',
        s.file,
        `asset.json says ${level.triangles} triangles and the file has ${s.triangles}: run "npm run hk -- assets lod" to rebuild the levels and their counts.`,
      ),
    );
  if (s.triangles > R.maxTriangles)
    out.push(
      problem(
        'triangles-max',
        'error',
        s.file,
        `${s.triangles} triangles, more than the ${R.maxTriangles} a phone AR viewer recommends: simplify the model.`,
      ),
    );
  else if (index === 0 && s.triangles > R.level0WarnTriangles)
    out.push(
      problem(
        'triangles-level0',
        'warning',
        s.file,
        `${s.triangles} triangles in the most detailed level; an app places several models, so ${R.level0WarnTriangles} or fewer keeps the phone smooth.`,
      ),
    );
  if (index === 0 && asset.levels.length === 1 && s.triangles > R.singleLevelWarnTriangles)
    out.push(
      problem(
        'single-level',
        'warning',
        'asset.json',
        `One level with ${s.triangles} triangles: add lighter levels for distance with "npm run hk -- assets lod".`,
      ),
    );
  if (s.bytes > R.maxBytes)
    out.push(
      problem(
        'bytes-max',
        'error',
        s.file,
        `${(s.bytes / 1e6).toFixed(1)} MB, more than ${R.maxBytes / 1e6} MB: compress the geometry (assets lod) and shrink the textures.`,
      ),
    );
  else if (s.bytes > R.warnBytes)
    out.push(
      problem(
        'bytes-warn',
        'warning',
        s.file,
        `${(s.bytes / 1e6).toFixed(1)} MB; above ${R.warnBytes / 1e6} MB loading on a phone network gets slow.`,
      ),
    );
  if (s.materials > R.maxMaterials)
    out.push(
      problem(
        'materials',
        'warning',
        s.file,
        `${s.materials} materials; ${R.maxMaterials} or fewer keeps drawing cheap: merge materials that look alike.`,
      ),
    );
  if (s.maxTexturePx > R.maxTexturePx)
    out.push(
      problem(
        'texture-size',
        'warning',
        s.file,
        `A texture is ${s.maxTexturePx} px wide; ${R.maxTexturePx} px or less is enough on a phone and saves memory.`,
      ),
    );
  for (const ext of s.extensions) {
    if (SUPPORTED_EXTENSIONS.includes(ext)) continue;
    if (ext === 'KHR_texture_basisu')
      out.push(
        problem(
          'extension-ktx2',
          'error',
          s.file,
          'KTX2 textures are not supported yet (planned with the Studio, T13): use WebP or PNG textures.',
        ),
      );
    else if (ext === 'KHR_draco_mesh_compression')
      out.push(
        problem(
          'extension-unsupported',
          'error',
          s.file,
          'Draco compression needs a decoder the kit does not ship: re-export without Draco and run "npm run hk -- assets lod" for Meshopt.',
        ),
      );
    else
      out.push(
        problem(
          'extension-unsupported',
          'error',
          s.file,
          `The loader does not handle ${ext}: re-export without it.`,
        ),
      );
  }
  return out;
}

/**
 * Vertex animation textures (ADR-027): the file is there, its size matches the layout,
 * and its level has the vertices it moves. `fileBytes` holds the sizes of the asset's
 * other files; without it, only the vertex count is checked.
 */
export function checkAnimations(
  asset: AssetManifest,
  summaries: ReadonlyMap<string, GlbSummary>,
  fileBytes?: ReadonlyMap<string, number>,
): AssetProblem[] {
  const out: AssetProblem[] = [];
  for (const anim of asset.animations ?? []) {
    const level = asset.levels[anim.level];
    const vertices = level ? summaries.get(level.file)?.vertices : undefined;
    if (vertices !== undefined && vertices !== anim.vertices)
      out.push(
        problem(
          'vat-vertices',
          'error',
          anim.file,
          `"${anim.name}" moves ${anim.vertices} vertices, but level ${anim.level} has ${vertices}: bake it again from ${level?.file ?? 'that level'}.`,
        ),
      );
    if (!fileBytes) continue;
    const bytes = fileBytes.get(anim.file);
    if (bytes === undefined) {
      out.push(
        problem(
          'file-missing',
          'error',
          anim.file,
          `Animation "${anim.name}" names ${anim.file}, which is not in the asset's folder.`,
        ),
      );
      continue;
    }
    const want = vatBytes(vatLayout(anim.vertices, anim.frames, anim.width));
    if (bytes !== want)
      out.push(
        problem(
          'vat-size',
          'error',
          anim.file,
          `${anim.file} has ${bytes} bytes; ${anim.vertices} vertices × ${anim.frames} frames need ${want}: bake it again.`,
        ),
      );
  }
  return out;
}

/** Every check for one asset; a level without a summary is a missing file (2.6). */
export function checkAsset(
  asset: AssetManifest,
  summaries: ReadonlyMap<string, GlbSummary>,
  fileBytes?: ReadonlyMap<string, number>,
): AssetProblem[] {
  const out = [...checkLicense(asset), ...checkAnimations(asset, summaries, fileBytes)];
  asset.levels.forEach((level, i) => {
    const s = summaries.get(level.file);
    if (!s) {
      out.push(
        problem(
          'file-missing',
          'error',
          level.file,
          `Level ${i} names ${level.file}, which is not in the asset's folder.`,
        ),
      );
      return;
    }
    out.push(...checkScale(asset, s), ...checkPivot(asset, s), ...checkBudget(asset, level, i, s));
  });
  return out;
}

export const hasErrors = (problems: readonly AssetProblem[]): boolean =>
  problems.some((p) => p.severity === 'error');
