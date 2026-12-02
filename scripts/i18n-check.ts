/**
 * npm run i18n:check
 * Checks every `locales/` folder under skeleton/ and apps/: same keys in all
 * languages, matching placeholders, typed keys and length budgets.
 * Also run by a hook when a locale file is saved.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkStrings, type Dictionaries } from '../skeleton/packages/viewer/src/i18n/strings.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['node_modules', 'dist', '.git', 'coverage']);

function findLocaleDirs(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const full = join(dir, name);
    if (!statSync(full).isDirectory()) continue;
    if (name === 'locales' && existsSync(join(full, 'en.json'))) out.push(full);
    else findLocaleDirs(full, out);
  }
  return out;
}

const dirs = ['skeleton', 'apps']
  .map((d) => join(root, d))
  .filter(existsSync)
  .flatMap((d) => findLocaleDirs(d));
let problems = 0;
for (const dir of dirs) {
  const dicts: Record<string, Record<string, string>> = {};
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    const lang = file.replace(/\.json$/, '');
    try {
      dicts[lang] = JSON.parse(readFileSync(join(dir, file), 'utf8')) as Record<string, string>;
    } catch (err) {
      console.log(
        `${relative(root, join(dir, file)).split(sep).join('/')}: invalid JSON (${(err as Error).message})`,
      );
      problems += 1;
    }
  }
  for (const p of checkStrings(dicts as Dictionaries)) {
    console.log(
      `${relative(root, dir).split(sep).join('/')}/${p.lang}.json  ${p.key}: ${p.kind} (${p.detail})`,
    );
    problems += 1;
  }
}

if (problems === 0) console.log(`i18n:check passed: ${dirs.length} locale folder(s).`);
else {
  console.log(`i18n:check failed: ${problems} problem(s).`);
  process.exitCode = 1;
}
