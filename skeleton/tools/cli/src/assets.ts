/**
 * `hk assets …` (requirements 1.3, 2.6, 2.7, 3.1; ADR-024): validate assets against
 * their GLB files, build levels of detail with the Meshopt simplifier and compression,
 * write the contract's JSON Schema, and write the sample ghost.
 */
import { existsSync, readdirSync, readFileSync, rmSync, statSync, mkdirSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { Document } from '@gltf-transform/core';
import { meshopt, simplify, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { writeJson } from './json.ts';
import {
  assetJsonSchema,
  checkAsset,
  parseAsset,
  type AssetManifest,
  type AssetProblem,
  type GlbSummary,
} from '@hauntkit/assets/contract';
import { boundsOf, ghostBody, ghostEye, type MeshData } from './ghost.ts';
import { gltfIO, inspectGlb, QUIET } from './inspect.ts';
import { bakeVat } from './vat.ts';

/** Folders never searched for assets. */
const SKIP = new Set([
  'node_modules',
  '.git',
  'dist',
  'coverage',
  'test-results',
  'playwright-report',
  'sessions',
  'local',
]);

export const SCHEMA_PATH = join('skeleton', 'packages', 'assets', 'asset.schema.json');

/** Every `asset.json` under `paths` (files are taken as they are). */
export function findAssets(paths: readonly string[]): string[] {
  const out: string[] = [];
  const walk = (p: string): void => {
    const st = statSync(p, { throwIfNoEntry: false });
    if (!st) return;
    if (st.isFile()) {
      if (p.endsWith('asset.json')) out.push(p);
      return;
    }
    for (const name of readdirSync(p)) if (!SKIP.has(name)) walk(join(p, name));
  };
  for (const p of paths) walk(p);
  return out.sort();
}

export { writeJson };

function readManifest(path: string): { asset?: AssetManifest; problems: AssetProblem[] } {
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    return {
      problems: [
        {
          code: 'schema',
          severity: 'error',
          file: 'asset.json',
          message: `Not valid JSON: ${e instanceof Error ? e.message : String(e)}`,
        },
      ],
    };
  }
  const r = parseAsset(json);
  if (r.ok) return { asset: r.asset, problems: [] };
  return {
    problems: r.issues.map((message) => ({
      code: 'schema' as const,
      severity: 'error' as const,
      file: 'asset.json',
      message,
    })),
  };
}

/** Checks one asset folder: the manifest, then every level's GLB (2.1 to 2.6). */
export async function validateAsset(
  path: string,
): Promise<{ asset?: AssetManifest; problems: AssetProblem[] }> {
  const { asset, problems } = readManifest(path);
  if (!asset) return { problems };
  const summaries = new Map<string, GlbSummary>();
  const unreadable = new Set<string>();
  for (const level of asset.levels) {
    const file = join(dirname(path), level.file);
    if (!existsSync(file)) continue;
    try {
      summaries.set(level.file, await inspectGlb(file));
    } catch (e) {
      unreadable.add(level.file);
      const text = e instanceof Error ? e.message : String(e);
      problems.push({
        code: 'file-unreadable',
        severity: 'error',
        file: level.file,
        message: /draco/i.test(text)
          ? 'Draco-compressed: re-export without Draco and run "npm run hk -- assets lod".'
          : `Cannot read it as glTF: ${text}`,
      });
    }
  }
  // Sizes of the animation files, for the layout check (ADR-027).
  const fileBytes = new Map<string, number>();
  for (const anim of asset.animations ?? []) {
    const st = statSync(join(dirname(path), anim.file), { throwIfNoEntry: false });
    if (st) fileBytes.set(anim.file, st.size);
  }
  const checked = checkAsset(asset, summaries, fileBytes).filter(
    (p) => !(p.code === 'file-missing' && unreadable.has(p.file)),
  );
  return { asset, problems: [...problems, ...checked] };
}

const rel = (p: string): string => relative(process.cwd(), p).split(sep).join('/');

/** `hk assets validate [paths]`: prints every problem; exit code 1 with an error (2.7). */
export async function validateCommand(paths: readonly string[]): Promise<number> {
  const files = findAssets(paths.length > 0 ? paths : ['.']);
  if (files.length === 0) {
    console.log('No asset.json found.');
    return 0;
  }
  let errors = 0;
  let warnings = 0;
  for (const file of files) {
    const { asset, problems } = await validateAsset(file);
    const e = problems.filter((p) => p.severity === 'error').length;
    errors += e;
    warnings += problems.length - e;
    const levels = asset
      ? ` (${asset.levels.length} level${asset.levels.length === 1 ? '' : 's'}, ${asset.levels
          .map((l) => l.triangles.toLocaleString('en'))
          .join(' → ')} triangles)`
      : '';
    console.log(`${e > 0 ? '✗' : '✓'} ${rel(file)}${levels}`);
    for (const p of problems)
      console.log(`   ${p.severity.padEnd(7)} ${p.code.padEnd(20)} ${p.file}: ${p.message}`);
  }
  console.log(
    `${files.length} asset${files.length === 1 ? '' : 's'}: ${errors} error${errors === 1 ? '' : 's'}, ${warnings} warning${warnings === 1 ? '' : 's'}.`,
  );
  return errors > 0 ? 1 : 0;
}

/** Screen shares when the manifest has none for this many levels (ours; ADR-024). */
export function defaultScreens(levels: number): number[] {
  const table = [[0], [0.15, 0], [0.25, 0.08, 0], [0.35, 0.15, 0.05, 0]];
  return table[Math.min(table.length, Math.max(1, levels)) - 1] ?? [0];
}

export interface LevelOptions {
  /** Share of level 0's triangles each lighter level keeps (default 0.25 and 0.06). */
  ratios?: readonly number[];
  /** Largest simplification error, as a share of the model's size (default 0.01). */
  error?: number;
}

/**
 * `hk assets lod <asset.json>` (3.1): level 0 becomes a Meshopt-compressed copy of the
 * current level 0; each ratio gives a simplified, compressed level. The triangle counts
 * are read back from the files and written into `asset.json`.
 */
export async function buildLevels(
  path: string,
  options: LevelOptions = {},
): Promise<{ asset: AssetManifest; dropped: number[] }> {
  const { asset } = readManifest(path);
  if (!asset) throw new Error(`${path}: not a valid asset.json (run "hk assets validate")`);
  if (asset.provenance.license.includes('-ND'))
    throw new Error(
      `${asset.provenance.license} forbids changed versions: no simplified levels for this model`,
    );
  const ratios = options.ratios ?? [0.25, 0.06];
  const error = options.error ?? 0.01;
  const dir = dirname(path);
  const source = asset.levels[0];
  if (!source) throw new Error(`${path}: no level 0`);
  // The source is read once, so level 0 may overwrite it.
  const bytes = readFileSync(join(dir, source.file));
  const io = await gltfIO();
  await MeshoptSimplifier.ready;
  await MeshoptEncoder.ready;
  const files = [0, ...ratios].map((_, i) => `${asset.id}-lod${i}.glb`);
  const counts: number[] = [];
  const dropped: number[] = [];
  for (let i = 0; i < files.length; i += 1) {
    const doc = (await io.readBinary(new Uint8Array(bytes))).setLogger(QUIET);
    const ratio = i === 0 ? undefined : ratios[i - 1];
    await doc.transform(
      ...(ratio === undefined
        ? []
        : [weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error })]),
      meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
    );
    const file = join(dir, files[i] ?? '');
    await io.write(file, doc);
    const triangles = (await inspectGlb(file)).triangles;
    // A level that could not get lighter within the error bound is not a level.
    if (i > 0 && triangles >= (counts[counts.length - 1] ?? Infinity)) {
      rmSync(file);
      dropped.push(i);
      continue;
    }
    counts.push(triangles);
  }
  const kept = files.filter((_, i) => !dropped.includes(i));
  const screens =
    asset.levels.length === kept.length
      ? asset.levels.map((l) => l.screen)
      : defaultScreens(kept.length);
  // Older generated levels that are no longer used.
  for (const name of readdirSync(dir))
    if (new RegExp(`^${asset.id}-lod\\d+\\.glb$`).test(name) && !kept.includes(name))
      rmSync(join(dir, name));
  const next: AssetManifest = {
    ...asset,
    levels: kept.map((file, i) => ({
      file,
      triangles: counts[i] ?? 1,
      screen: screens[i] ?? 0,
    })),
  };
  await writeJson(path, next);
  return { asset: next, dropped };
}

/** `hk assets schema` (1.3): the contract as a JSON Schema file. */
export async function writeSchema(root: string): Promise<string> {
  const file = join(root, SCHEMA_PATH);
  await writeJson(file, assetJsonSchema());
  return file;
}

function merge(meshes: readonly MeshData[]): MeshData {
  const total = (k: 'positions' | 'indices'): number => meshes.reduce((n, m) => n + m[k].length, 0);
  const positions = new Float32Array(total('positions'));
  const normals = new Float32Array(total('positions'));
  const indices = new Uint32Array(total('indices'));
  let v = 0;
  let t = 0;
  for (const m of meshes) {
    positions.set(m.positions, v);
    normals.set(m.normals, v);
    indices.set(
      m.indices.map((i) => i + v / 3),
      t,
    );
    v += m.positions.length;
    t += m.indices.length;
  }
  return { positions, normals, indices };
}

/**
 * `hk assets sample ghost <dir>`: the ghost written by code (`ghost.ts`), its
 * `asset.json` with the measured size, then its levels (3.1). CC0: nobody's rights.
 */
export async function sampleGhost(dirPath: string, repoRoot: string): Promise<AssetManifest> {
  const dir = resolve(dirPath);
  mkdirSync(dir, { recursive: true });
  const body = ghostBody();
  const eyes = merge([ghostEye(-1), ghostEye(1)]);
  const doc = new Document().setLogger(QUIET);
  const buffer = doc.createBuffer();
  const primitive = (m: MeshData) =>
    doc
      .createPrimitive()
      .setAttribute(
        'POSITION',
        doc.createAccessor().setType('VEC3').setArray(m.positions).setBuffer(buffer),
      )
      .setAttribute(
        'NORMAL',
        doc.createAccessor().setType('VEC3').setArray(m.normals).setBuffer(buffer),
      )
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(m.indices).setBuffer(buffer));
  const bodyMaterial = doc
    .createMaterial('ghost-body')
    .setBaseColorFactor([0.9, 0.94, 1, 1])
    .setEmissiveFactor([0.06, 0.08, 0.12])
    .setRoughnessFactor(0.55)
    .setMetallicFactor(0)
    .setDoubleSided(true);
  const eyeMaterial = doc
    .createMaterial('ghost-eyes')
    .setBaseColorFactor([0.03, 0.03, 0.05, 1])
    .setRoughnessFactor(0.25)
    .setMetallicFactor(0);
  const mesh = doc
    .createMesh('ghost')
    .addPrimitive(primitive(body).setMaterial(bodyMaterial))
    .addPrimitive(primitive(eyes).setMaterial(eyeMaterial));
  const scene = doc.createScene('ghost').addChild(doc.createNode('ghost').setMesh(mesh));
  doc.getRoot().setDefaultScene(scene);
  const file = 'ghost-lod0.glb';
  await (await gltfIO()).write(join(dir, file), doc);

  const { min, max } = boundsOf([body, eyes]);
  const mm = (x: number): number => Math.round(x * 10_000) / 10_000;
  const triangles = (body.indices.length + eyes.indices.length) / 3;
  const schema = relative(dir, join(repoRoot, SCHEMA_PATH)).split(sep).join('/');
  const manifest: AssetManifest = {
    $schema: schema,
    version: 1,
    id: 'ghost',
    title: 'Ghost',
    sizeM: { width: mm(max[0] - min[0]), height: mm(max[1] - min[1]), depth: mm(max[2] - min[2]) },
    axes: { units: 'm', up: '+Y', forward: '+Z', pivot: 'base-centre' },
    levels: [{ file, triangles, screen: 0 }],
    provenance: {
      origin: 'code',
      license: 'CC0-1.0',
      author: 'HauntKit contributors',
      notes: 'Written by "hk assets sample ghost" (skeleton/tools/cli/src/ghost.ts).',
    },
  };
  const path = join(dir, 'asset.json');
  await writeJson(path, manifest);
  await buildLevels(path);
  // A floating loop for crowds, on the least detailed level (ADR-027).
  await bakeVat(path, { motion: 'float' });
  const { asset } = readManifest(path);
  if (!asset) throw new Error(`${path}: the sample did not validate`);
  return asset;
}
