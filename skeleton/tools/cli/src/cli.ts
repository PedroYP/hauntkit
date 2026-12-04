/**
 * The `hk` command (repository root: `npm run hk -- <group> <command>`).
 *
 *   hk assets validate [paths…]            check every asset.json and its GLB files
 *   hk assets lod <asset.json> [--ratios 0.25,0.06] [--error 0.01]
 *                                          build levels of detail with Meshopt
 *   hk assets schema                       write the contract's JSON Schema for editors
 *   hk assets sample ghost <dir>           write the sample ghost, its levels and its float loop
 *   hk assets vat <asset.json> --motion float|shamble [--level N] [--frames 24] [--fps 12] [--name x]
 *                                          bake a vertex animation texture for crowds
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { buildLevels, sampleGhost, validateCommand, writeSchema } from './assets.ts';
import { bakeVat, MOTIONS } from './vat.ts';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..', '..');

const HELP = `Usage:
  hk assets validate [paths...]
  hk assets lod <asset.json> [--ratios 0.25,0.06] [--error 0.01]
  hk assets schema
  hk assets sample ghost <dir>
  hk assets vat <asset.json> --motion float|shamble [--level N] [--frames 24] [--fps 12] [--name x]`;

async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      ratios: { type: 'string' },
      error: { type: 'string' },
      motion: { type: 'string' },
      level: { type: 'string' },
      frames: { type: 'string' },
      fps: { type: 'string' },
      name: { type: 'string' },
      help: { type: 'boolean' },
    },
  });
  const [group, command, ...rest] = positionals;
  if (values.help || group !== 'assets' || !command) {
    console.log(HELP);
    return group === undefined || values.help ? 0 : 2;
  }
  switch (command) {
    case 'validate':
      return validateCommand(rest);
    case 'lod': {
      const path = rest[0];
      if (!path) break;
      const ratios = values.ratios?.split(',').map(Number);
      const error = values.error === undefined ? undefined : Number(values.error);
      if (ratios?.some((r) => !(r > 0 && r < 1)) || (error !== undefined && !(error > 0))) {
        console.error('--ratios takes numbers between 0 and 1; --error a positive number.');
        return 2;
      }
      const { asset, dropped } = await buildLevels(path, {
        ...(ratios ? { ratios } : {}),
        ...(error !== undefined ? { error } : {}),
      });
      for (const i of dropped)
        console.log(`Level ${i} could not get lighter within the error bound: left out.`);
      console.log(
        `${asset.id}: ${asset.levels.map((l) => `${l.file} ${l.triangles.toLocaleString('en')}`).join(', ')}`,
      );
      return 0;
    }
    case 'schema':
      console.log(`Wrote ${await writeSchema(ROOT)}`);
      return 0;
    case 'vat': {
      const path = rest[0];
      const motion = MOTIONS.find((m) => m === values.motion);
      if (!path || !motion) {
        console.error(`--motion takes one of: ${MOTIONS.join(', ')}.`);
        return 2;
      }
      const num = (v: string | undefined): number | undefined =>
        v === undefined ? undefined : Number(v);
      const level = num(values.level);
      const frames = num(values.frames);
      const fps = num(values.fps);
      if ([level, frames, fps].some((n) => n !== undefined && !Number.isFinite(n))) {
        console.error('--level, --frames and --fps take numbers.');
        return 2;
      }
      const anim = await bakeVat(path, {
        motion,
        ...(level !== undefined ? { level } : {}),
        ...(frames !== undefined ? { frames } : {}),
        ...(fps !== undefined ? { fps } : {}),
        ...(values.name ? { name: values.name } : {}),
      });
      console.log(
        `${anim.file}: ${anim.vertices.toLocaleString('en')} vertices × ${anim.frames} frames at ${anim.fps} fps (level ${anim.level})`,
      );
      return 0;
    }
    case 'sample': {
      const [name, dir] = rest;
      if (name !== 'ghost' || !dir) break;
      const asset = await sampleGhost(dir, ROOT);
      console.log(
        `ghost: ${asset.levels.map((l) => `${l.file} ${l.triangles.toLocaleString('en')}`).join(', ')}`,
      );
      return 0;
    }
  }
  console.log(HELP);
  return 2;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (e: unknown) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exitCode = 1;
  },
);
