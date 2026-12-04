/**
 * `hk drawing check [paths]` (T14, DW-07): checks every Studio file (interpretation.json,
 * review.json) against its contract, and each review against its folder's report. Run by
 * the save hook; exit code 1 on an error.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { interpretationSchema, reviewSchema, studioProblems } from '@hauntkit/drawing/core';

const SKIP = new Set([
  'node_modules',
  '.git',
  'dist',
  'coverage',
  'test-results',
  'sessions',
  'local',
]);

function findStudioFiles(paths: readonly string[]): string[] {
  const out: string[] = [];
  const walk = (p: string): void => {
    const st = statSync(p, { throwIfNoEntry: false });
    if (!st) return;
    if (st.isFile()) {
      if (/(^|[\\/])(interpretation|review)\.json$/.test(p)) out.push(p);
      return;
    }
    for (const name of readdirSync(p)) if (!SKIP.has(name)) walk(join(p, name));
  };
  for (const p of paths) walk(p);
  return out.sort();
}

export function checkStudioFiles(paths: readonly string[]): number {
  const files = findStudioFiles(paths.length > 0 ? paths : ['.']);
  let errors = 0;
  const rel = (p: string): string => relative(process.cwd(), p).split(sep).join('/');
  for (const file of files) {
    let json: unknown;
    try {
      json = JSON.parse(readFileSync(file, 'utf8'));
    } catch (e) {
      console.log(`✗ ${rel(file)}: not valid JSON (${e instanceof Error ? e.message : String(e)})`);
      errors += 1;
      continue;
    }
    const isReview = file.endsWith('review.json');
    const r = (isReview ? reviewSchema : interpretationSchema).safeParse(json);
    if (!r.success) {
      console.log(`✗ ${rel(file)}`);
      for (const i of r.error.issues)
        console.log(`   error   ${i.path.join('.') || '(root)'}: ${i.message}`);
      errors += 1;
      continue;
    }
    if (isReview && reviewSchema.safeParse(json).success) {
      const reportPath = join(dirname(file), 'report.json');
      const report = existsSync(reportPath)
        ? (JSON.parse(readFileSync(reportPath, 'utf8')) as { iou?: Record<string, number> })
        : { iou: {} };
      const review = reviewSchema.parse(json);
      const problems = studioProblems({ iou: report.iou ?? {} }, review);
      const bad = problems.filter((p) => p.severity === 'error');
      errors += bad.length;
      console.log(`${bad.length > 0 ? '✗' : '✓'} ${rel(file)}`);
      for (const p of problems) console.log(`   ${p.severity.padEnd(7)} ${p.message}`);
      continue;
    }
    console.log(`✓ ${rel(file)}`);
  }
  if (files.length === 0) console.log('No Studio files found.');
  return errors > 0 ? 1 : 0;
}
