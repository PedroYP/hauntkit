/**
 * npm run check:refs
 * Fails when any tracked text file matches a pattern from .kiro/local/denylist.txt.
 * Without the local list (for example in a fresh clone) it reports that and passes.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePatterns, scanText } from './lib/refs.ts';
import { listTextFiles } from './lib/walk.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const listPath = join(root, '.kiro', 'local', 'denylist.txt');

if (!existsSync(listPath)) {
  console.log('check:refs skipped: no .kiro/local/denylist.txt on this machine.');
  process.exit(0);
}

const patterns = parsePatterns(readFileSync(listPath, 'utf8'));
const findings = listTextFiles(root).flatMap((file) =>
  scanText(file, readFileSync(join(root, file), 'utf8'), patterns),
);

if (findings.length === 0) {
  console.log(`check:refs passed: ${patterns.length} patterns, no matches.`);
} else {
  for (const f of findings) console.log(`${f.file}:${f.line} matches a forbidden pattern`);
  console.log(`check:refs failed: ${findings.length} match(es).`);
  process.exitCode = 1;
}
