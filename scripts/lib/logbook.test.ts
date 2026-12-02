import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { checkAdrs, checkJournal, parseJournal, parseRoadmap } from './logbook.ts';
import { parsePatterns, scanText } from './refs.ts';

const ADR_OK = [
  '# ADR-001: Use WebXR',
  '## Status',
  'Accepted',
  '## Context',
  '## Options',
  '## Decision',
  '## Consequences',
  '## Sources',
].join('\n');

describe('parseRoadmap', () => {
  it('reads top-level tasks and their state, ignoring sub-tasks', () => {
    const md = [
      '# Tasks',
      '- [x] 1. Foundation',
      '  - [x] 1.1 Sub-task',
      '- [ ] 2. Viewer bootstrap',
      '- [-] 3. AR stage',
    ].join('\n');
    expect(parseRoadmap(md)).toEqual([
      { id: 1, title: 'Foundation', done: true },
      { id: 2, title: 'Viewer bootstrap', done: false },
      { id: 3, title: 'AR stage', done: false },
    ]);
  });
});

describe('parseJournal and checkJournal', () => {
  const journal = [
    '# Journal',
    '## 2026-12-02 · Planning · Architecture agreed',
    '**Evidence:** verified, plan approved',
    '## 2026-12-02 · T01 · Foundation',
    'Text',
    '## 2026-12-03 · T02+T03 · Viewer',
    '**Evidence:** measured, 26 tests',
  ].join('\n');

  it('parses tags into task ids', () => {
    expect(parseJournal(journal).map((e) => e.tasks)).toEqual([[], [1], [2, 3]]);
  });

  it('reports entries without evidence and done tasks without entries', () => {
    const roadmap = [
      { id: 1, title: 'Foundation', done: true },
      { id: 2, title: 'Viewer', done: true },
      { id: 4, title: 'Device MCP', done: true },
      { id: 5, title: 'UI', done: false },
    ];
    const problems = checkJournal(parseJournal(journal), roadmap);
    expect(problems).toHaveLength(2);
    expect(problems[0]).toMatch(/entry "Foundation" has no/);
    expect(problems[1]).toMatch(/task 4/);
  });

  it('a done task is covered iff some entry carries its tag (property)', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.integer({ min: 1, max: 32 }), { maxLength: 10 }),
        fc.integer({ min: 1, max: 32 }),
        (tagged, id) => {
          const text = tagged
            .map(
              (t) => `## 2026-12-02 · T${String(t).padStart(2, '0')} · x\n**Evidence:** verified`,
            )
            .join('\n');
          const problems = checkJournal(parseJournal(text), [{ id, title: 't', done: true }]);
          expect(problems.length === 0).toBe(tagged.includes(id));
        },
      ),
    );
  });
});

describe('checkAdrs', () => {
  it('accepts a well-formed, contiguous set', () => {
    expect(checkAdrs([{ name: 'ADR-001-use-webxr.md', text: ADR_OK }])).toEqual([]);
  });

  it('rejects bad names, missing sections and gaps', () => {
    const problems = checkAdrs([
      { name: 'ADR-001-use-webxr.md', text: ADR_OK },
      { name: 'ADR-003-gap.md', text: '# ADR-003: Gap\n## Status' },
      { name: 'notes.md', text: '' },
    ]);
    expect(problems.some((p) => p.includes('notes.md'))).toBe(true);
    expect(problems.some((p) => p.includes('missing "## Decision"'))).toBe(true);
    expect(problems.some((p) => p.includes('without gaps'))).toBe(true);
  });
});

describe('forbidden references', () => {
  it('matches substrings case-insensitively and regexes, skipping comments', () => {
    const patterns = parsePatterns('# comment\nSecretName\n/foo-\\d+/i\n');
    expect(patterns).toHaveLength(2);
    const findings = scanText('a.md', 'ok line\nsee SECRETNAME here\nFOO-42\n', patterns);
    expect(findings.map((f) => f.line)).toEqual([2, 3]);
  });

  it('never reports a pattern absent from the text (property)', () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^[a-z]{6,12}$/),
        fc.array(fc.stringMatching(/^[0-9 ]{0,20}$/)),
        (needle, lines) => {
          expect(scanText('f', lines.join('\n'), parsePatterns(needle))).toEqual([]);
        },
      ),
    );
  });
});
