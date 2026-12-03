import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { confirmDecision, consumeMessage, parseMilestone, type Milestone } from './milestone.ts';

const milestone: Milestone = {
  title: 'Placement',
  route: ['Open the app', 'Tap Start AR'],
  createdAt: '2026-12-02T00:00:00Z',
};

describe('milestone flow (P5)', () => {
  it('asks at most once per flag, across any number of Stop events', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 20 }), (stops) => {
        let flag: Milestone | undefined = milestone;
        let asked = 0;
        for (let i = 0; i < stops; i += 1) {
          const d = confirmDecision(flag, `2026-12-02T00:00:${String(i).padStart(2, '0')}Z`);
          if (!JSON.parse(d.output).skip) asked += 1;
          if (d.next) flag = d.next;
        }
        expect(asked).toBe(1);
      }),
    );
  });

  it('skips without a flag and offers a run/no-run choice with one', () => {
    expect(JSON.parse(confirmDecision(undefined, 'now').output)).toEqual({ skip: true });
    const prompt = JSON.parse(confirmDecision(milestone, 'now').output);
    expect(prompt.question).toMatch(/Placement/);
    expect(prompt.options.map((o: { run: boolean }) => o.run)).toEqual([true, false]);
  });

  it('numbers the route for the agent and rejects malformed flags', () => {
    expect(consumeMessage(milestone)).toMatch(/1\. Open the app\n2\. Tap Start AR/);
    expect(consumeMessage(undefined)).toMatch(/No phone test/);
    expect(parseMilestone('{"title": 1}')).toBeUndefined();
    expect(parseMilestone('not json')).toBeUndefined();
    expect(parseMilestone(JSON.stringify(milestone))).toEqual(milestone);
  });
});
