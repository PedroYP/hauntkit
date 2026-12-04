import { describe, expect, it } from 'vitest';
import { parseJobArgs, verifySteps } from './job.ts';

describe('job arguments', () => {
  it('parses verify with flags and a default name', () => {
    expect(parseJobArgs(['verify'])).toEqual({
      kind: 'verify',
      name: 'verify',
      fix: false,
      build: false,
      e2e: false,
    });
    expect(parseJobArgs(['verify', 't06', '--fix', '--all'])).toEqual({
      kind: 'verify',
      name: 't06',
      fix: true,
      build: true,
      e2e: true,
    });
  });

  it('parses run and rejects unsafe names or a missing separator', () => {
    expect(parseJobArgs(['run', 'phone', '--', 'skeleton/x.ts', 'a.json'])).toEqual({
      kind: 'run',
      name: 'phone',
      step: { name: 'phone', script: 'skeleton/x.ts', args: ['a.json'] },
    });
    expect(parseJobArgs(['run', '../etc', '--', 'x.js']).kind).toBe('help');
    expect(parseJobArgs(['run', 'phone', 'x.js']).kind).toBe('help');
    expect(parseJobArgs(['status', 'Bad Name']).kind).toBe('help');
  });

  it('runs the checks in the CI order, adding format, build and e2e only when asked', () => {
    expect(verifySteps({ fix: false, build: false, e2e: false }).map((s) => s.name)).toEqual([
      'lint',
      'typecheck',
      'test',
      'i18n',
      'assets',
      'refs',
      'logbook',
      'format-check',
    ]);
    const all = verifySteps({ fix: true, build: true, e2e: true }).map((s) => s.name);
    expect(all[0]).toBe('format');
    expect(all.slice(-2)).toEqual(['build', 'e2e']);
  });
});
