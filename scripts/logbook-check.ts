/**
 * npm run logbook:check
 * Verifies that docs/logbook/ is complete: required files, journal entries for
 * every finished roadmap task, evidence lines, well-formed ADRs, and no
 * forbidden references anywhere in the repository.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkAdrs,
  checkJournal,
  parseJournal,
  parseRoadmap,
  REQUIRED_FILES,
} from './lib/logbook.ts';
import { parsePatterns, scanText } from './lib/refs.ts';
import { listTextFiles } from './lib/walk.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const logbook = join(root, 'docs', 'logbook');
const problems: string[] = [];

for (const file of REQUIRED_FILES) {
  if (!existsSync(join(logbook, file))) problems.push(`docs/logbook/${file} is missing`);
}

const roadmapPath = join(root, '.kiro', 'specs', 'roadmap', 'tasks.md');
const roadmap = existsSync(roadmapPath) ? parseRoadmap(readFileSync(roadmapPath, 'utf8')) : [];
if (roadmap.length === 0) problems.push('.kiro/specs/roadmap/tasks.md is missing or has no tasks');

const journalPath = join(logbook, 'journal.md');
if (existsSync(journalPath)) {
  problems.push(...checkJournal(parseJournal(readFileSync(journalPath, 'utf8')), roadmap));
}

const decisions = join(logbook, 'decisions');
const adrs = existsSync(decisions)
  ? readdirSync(decisions)
      .filter((n) => n.endsWith('.md') && n !== 'README.md' && n !== 'TEMPLATE.md')
      .map((name) => ({ name, text: readFileSync(join(decisions, name), 'utf8') }))
  : [];
if (adrs.length === 0) problems.push('docs/logbook/decisions/ has no ADR');
problems.push(...checkAdrs(adrs));

const denylist = join(root, '.kiro', 'local', 'denylist.txt');
if (existsSync(denylist)) {
  const patterns = parsePatterns(readFileSync(denylist, 'utf8'));
  for (const file of listTextFiles(root)) {
    for (const f of scanText(file, readFileSync(join(root, file), 'utf8'), patterns)) {
      problems.push(`${f.file}:${f.line}: forbidden reference`);
    }
  }
}

const done = roadmap.filter((t) => t.done).length;
if (problems.length === 0) {
  console.log(`logbook:check passed: ${done}/${roadmap.length} tasks done, ${adrs.length} ADRs.`);
} else {
  for (const p of problems) console.log(`- ${p}`);
  console.log(`logbook:check failed: ${problems.length} problem(s).`);
  process.exitCode = 1;
}
