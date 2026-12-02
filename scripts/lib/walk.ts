import { readdirSync, statSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import { SKIP_DIRS, SKIP_PATHS, TEXT_EXTENSIONS } from './refs.ts';

/** Lists the text files of the repository, as POSIX paths relative to `root`. */
export function listTextFiles(root: string): string[] {
  const out: string[] = [];
  const visit = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      const rel = relative(root, full).split(sep).join('/');
      if (SKIP_PATHS.some((p) => rel === p || rel.startsWith(`${p}/`))) continue;
      const stat = statSync(full);
      if (stat.isDirectory()) {
        if (!SKIP_DIRS.has(name)) visit(full);
      } else if (TEXT_EXTENSIONS.has(extname(name).toLowerCase()) || name.startsWith('.')) {
        if (name === 'package-lock.json') continue;
        out.push(rel);
      }
    }
  };
  visit(root);
  return out.sort();
}
