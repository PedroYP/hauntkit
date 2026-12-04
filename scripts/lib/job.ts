/**
 * Jobs for agents whose terminal cannot tell when a command ends (FN-015):
 * every job writes a UTF-8 log and a status file that says running, passed or
 * failed, with the exit code of each step. Pure parts: argument parsing and
 * the steps of the standard verification.
 */

export interface Step {
  readonly name: string;
  /** Script path relative to the repository root, run with this Node. */
  readonly script: string;
  readonly args: readonly string[];
}

export type JobRequest =
  | { kind: 'verify'; name: string; fix: boolean; build: boolean; e2e: boolean }
  | { kind: 'run'; name: string; step: Step }
  | { kind: 'status'; name: string }
  | { kind: 'help' };

export const NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,40}$/;

const NPM = '<npm>';

/** The repository's checks in the order CI runs them, plus the optional build and e2e. */
export function verifySteps(opts: { fix: boolean; build: boolean; e2e: boolean }): Step[] {
  const npm = (name: string, ...args: string[]): Step => ({ name, script: NPM, args });
  const prettier = 'node_modules/prettier/bin/prettier.cjs';
  return [
    ...(opts.fix ? [{ name: 'format', script: prettier, args: ['--write', '.'] }] : []),
    npm('lint', 'run', 'lint'),
    npm('typecheck', 'run', 'typecheck'),
    { name: 'test', script: 'node_modules/vitest/vitest.mjs', args: ['run', '--reporter=dot'] },
    npm('i18n', 'run', 'i18n:check'),
    npm('assets', 'run', 'assets:check'),
    npm('refs', 'run', 'check:refs'),
    npm('logbook', 'run', 'logbook:check'),
    { name: 'format-check', script: prettier, args: ['--check', '.'] },
    ...(opts.build ? [npm('build', 'run', 'build', '-w', '@hauntkit/example-hello-ar')] : []),
    ...(opts.e2e
      ? [{ name: 'e2e', script: 'node_modules/@playwright/test/cli.js', args: ['test'] }]
      : []),
  ];
}

/** The npm placeholder resolves to npm's own CLI next to the running Node (no .cmd shim). */
export function isNpmStep(step: Step): boolean {
  return step.script === NPM;
}

export function parseJobArgs(argv: readonly string[]): JobRequest {
  const [command, ...rest] = argv;
  if (command === 'verify') {
    const flags = new Set(rest.filter((a) => a.startsWith('--')));
    const name = rest.find((a) => !a.startsWith('--')) ?? 'verify';
    if (!NAME_PATTERN.test(name)) return { kind: 'help' };
    return {
      kind: 'verify',
      name,
      fix: flags.has('--fix'),
      build: flags.has('--build') || flags.has('--all'),
      e2e: flags.has('--e2e') || flags.has('--all'),
    };
  }
  if (command === 'run') {
    const sep = rest.indexOf('--');
    const name = rest[0];
    const script = sep >= 0 ? rest[sep + 1] : undefined;
    if (!name || !NAME_PATTERN.test(name) || sep !== 1 || !script) return { kind: 'help' };
    return { kind: 'run', name, step: { name, script, args: rest.slice(sep + 2) } };
  }
  if (command === 'status' && rest[0] && NAME_PATTERN.test(rest[0]))
    return { kind: 'status', name: rest[0] };
  return { kind: 'help' };
}
