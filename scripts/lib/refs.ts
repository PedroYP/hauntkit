/**
 * Forbidden-reference scan. Patterns come from an untracked local file so the
 * names being guarded never appear in the repository itself.
 *
 * Pattern file format (one per line):
 *   plain text        case-insensitive substring
 *   /regex/flags      JavaScript regular expression
 *   # comment         ignored
 */

export interface Pattern {
  source: string;
  test(text: string): boolean;
}

export interface Finding {
  file: string;
  line: number;
  pattern: string;
}

export function parsePatterns(text: string): Pattern[] {
  const patterns: Pattern[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    const regex = /^\/(.+)\/([a-z]*)$/.exec(line);
    if (regex) {
      const flags = (regex[2] ?? '').replace('g', '');
      const re = new RegExp(regex[1] ?? '', flags);
      patterns.push({ source: line, test: (t) => re.test(t) });
    } else {
      const needle = line.toLowerCase();
      patterns.push({ source: line, test: (t) => t.toLowerCase().includes(needle) });
    }
  }
  return patterns;
}

export function scanText(file: string, text: string, patterns: Pattern[]): Finding[] {
  const findings: Finding[] = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((content, index) => {
    for (const p of patterns) {
      if (p.test(content)) findings.push({ file, line: index + 1, pattern: p.source });
    }
  });
  return findings;
}

/** Directories never scanned (generated, third-party or machine-local). */
export const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'coverage',
  '.vite',
  'test-results',
  'playwright-report',
]);
/** Paths relative to the root that are never scanned. */
export const SKIP_PATHS = ['.kiro/local'];
/** Text-like extensions worth scanning. */
export const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.md',
  '.yaml',
  '.yml',
  '.html',
  '.css',
  '.txt',
  '.py',
  '.svg',
  '.toml',
]);
