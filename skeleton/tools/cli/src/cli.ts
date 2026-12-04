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
 *   hk drawing build <dir> --front f.jpg [--side s.jpg] [--top t.jpg] [--back b.jpg]
 *        --height 1.7 [--depth 0.3] --id zombie --title Zombie --author name --license CC0-1.0
 *        [--source url] [--motion shamble]  drawings to a validated asset folder (T13)
 *   hk drawing studio <folder> --out <asset dir> --author name --license CC0-1.0
 *                                          interpretation.json to an asset, renders, scores and review.html (T14)
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { buildLevels, sampleGhost, validateCommand, writeSchema } from './assets.ts';
import { bakeVat, MOTIONS } from './vat.ts';
import { buildDrawingAsset } from './drawing.ts';
import { runStudio } from './studio.ts';
import { checkStudioFiles } from './studio-check.ts';
import { animateDrawing, CLIPS } from './animate.ts';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..', '..');

const HELP = `Usage:
  hk assets validate [paths...]
  hk assets lod <asset.json> [--ratios 0.25,0.06] [--error 0.01]
  hk assets schema
  hk assets sample ghost <dir>
  hk assets vat <asset.json> --motion float|shamble [--level N] [--frames 24] [--fps 12] [--name x]
  hk drawing build <dir> --front f.jpg [--side s.jpg] [--top t.jpg] [--back b.jpg]
       --height 1.7 [--depth 0.3] --id zombie --title Zombie --author name --license CC0-1.0
       [--source url] [--motion shamble]
  hk drawing studio <folder> --out <asset dir> --author name --license CC0-1.0 [--height 1.7] [--motion shamble]
  hk drawing check [paths...]
  hk drawing animate <asset.json> --clip walk|zombie [--blend]`;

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
      front: { type: 'string' },
      side: { type: 'string' },
      top: { type: 'string' },
      back: { type: 'string' },
      height: { type: 'string' },
      depth: { type: 'string' },
      id: { type: 'string' },
      title: { type: 'string' },
      author: { type: 'string' },
      license: { type: 'string' },
      source: { type: 'string' },
      attribution: { type: 'string' },
      clip: { type: 'string' },
      blend: { type: 'boolean' },
      out: { type: 'string' },
      help: { type: 'boolean' },
    },
  });
  const [group, command, ...rest] = positionals;
  if (group === 'drawing' && command === 'check') return checkStudioFiles(rest);
  if (group === 'drawing' && command === 'animate') {
    const path = rest[0];
    const clip = CLIPS.find((c) => c === values.clip);
    if (!path || !clip) {
      console.log(HELP);
      return 2;
    }
    const r = await animateDrawing(path, { clip, keepBlend: values.blend === true });
    console.log(
      `${r.animation.file}: ${r.animation.vertices.toLocaleString('en')} vertices × ${r.animation.frames} frames; bones ${r.bones.join(', ')}; ${r.weights} weights; ${r.ms} ms`,
    );
    return 0;
  }
  if (group === 'drawing' && command === 'studio') {
    const folder = rest[0];
    const out = values.out;
    const motion =
      values.motion === undefined ? undefined : MOTIONS.find((m) => m === values.motion);
    if (
      !folder ||
      !out ||
      !values.author ||
      !values.license ||
      (values.motion !== undefined && !motion)
    ) {
      console.log(HELP);
      return 2;
    }
    const r = await runStudio(folder, {
      out,
      author: values.author,
      license: values.license,
      ...(values.source ? { sourceUrl: values.source } : {}),
      ...(values.attribution ? { attribution: values.attribution } : {}),
      ...(values.height ? { heightM: Number(values.height) } : {}),
      ...(motion ? { motion } : {}),
    });
    console.log(`iou: ${JSON.stringify(r.iou)}`);
    for (const p of [...r.problems, ...r.build.problems])
      console.log(`   ${p.severity.padEnd(7)} ${p.file}: ${p.message}`);
    console.log(`review page: ${folder}/review.html`);
    return [...r.problems, ...r.build.problems].some((p) => p.severity === 'error') ? 1 : 0;
  }
  if (group === 'drawing' && command === 'build') {
    const dir = rest[0];
    const heightM = Number(values.height);
    const depthM = values.depth === undefined ? undefined : Number(values.depth);
    const motion =
      values.motion === undefined ? undefined : MOTIONS.find((m) => m === values.motion);
    if (
      !dir ||
      !values.front ||
      !(heightM > 0) ||
      !values.id ||
      !values.title ||
      !values.author ||
      !values.license ||
      (depthM !== undefined && !(depthM > 0)) ||
      (values.motion !== undefined && !motion)
    ) {
      console.log(HELP);
      return 2;
    }
    const views = {
      front: values.front,
      ...(values.side ? { side: values.side } : {}),
      ...(values.top ? { top: values.top } : {}),
      ...(values.back ? { back: values.back } : {}),
    };
    const r = await buildDrawingAsset(dir, {
      views,
      heightM,
      ...(depthM !== undefined ? { depthM } : {}),
      id: values.id,
      title: values.title,
      author: values.author,
      license: values.license,
      ...(values.source ? { sourceUrl: values.source } : {}),
      ...(values.attribution ? { attribution: values.attribution } : {}),
      ...(motion ? { motion } : {}),
    });
    for (const p of r.drawingProblems) console.log(`drawing: ${p}`);
    for (const p of r.problems)
      console.log(`   ${p.severity.padEnd(7)} ${p.code.padEnd(20)} ${p.file}: ${p.message}`);
    console.log(
      `${r.asset.id}: ${r.asset.levels.map((l) => `${l.file} ${l.triangles.toLocaleString('en')}`).join(', ')} in ${r.ms} ms`,
    );
    return r.problems.some((p) => p.severity === 'error') ? 1 : 0;
  }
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
