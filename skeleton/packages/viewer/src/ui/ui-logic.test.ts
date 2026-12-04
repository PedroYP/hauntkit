import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { dimAlpha, dimLevels, nextDimLevel } from './dimmer.ts';
import type { TrackingState } from '../platform/adapter.ts';
import type { Stage } from '../placement.ts';
import { edgePlacement, isOnScreen } from './edge.ts';
import {
  backLevel,
  breadcrumbs,
  closedIds,
  closeLevel,
  EMPTY_STACK,
  once,
  openLevel,
  type LevelEntry,
  type LevelStack,
} from './level-stack.ts';
import { isPhaseVisible, type Phase } from './phase.ts';
import { barLayout, rotateTo, screenShape, type OrientationOption } from './orientation.ts';

const level: fc.Arbitrary<LevelEntry> = fc.record(
  {
    id: fc.constantFrom('a', 'b', 'c', 'd', 'e'),
    title: fc.constantFrom('A', 'B', 'C', 'D', 'E'),
    root: fc.boolean(),
    noBack: fc.boolean(),
  },
  { requiredKeys: ['id', 'title'] },
);

type Op =
  | { kind: 'open'; level: LevelEntry }
  | { kind: 'back'; handled: boolean }
  | { kind: 'close'; id: string };
const op: fc.Arbitrary<Op> = fc.oneof(
  level.map((l) => ({ kind: 'open' as const, level: l })),
  fc.boolean().map((handled) => ({ kind: 'back' as const, handled })),
  fc.constantFrom('a', 'b', 'c', 'x').map((id) => ({ kind: 'close' as const, id })),
);

function apply(stack: LevelStack, o: Op): LevelStack {
  if (o.kind === 'open') return openLevel(stack, o.level);
  if (o.kind === 'back') return backLevel(stack, o.handled);
  return closeLevel(stack, o.id);
}

describe('level stack (P1)', () => {
  it('never holds an id twice, and back removes exactly the top unless handled or noBack', () => {
    fc.assert(
      fc.property(fc.array(op, { maxLength: 40 }), (ops) => {
        let stack = EMPTY_STACK;
        for (const o of ops) {
          const next = apply(stack, o);
          expect(new Set(next.map((l) => l.id)).size).toBe(next.length);
          if (o.kind === 'back') {
            const top = stack.at(-1);
            const expectedDepth = !top || o.handled || top.noBack ? stack.length : stack.length - 1;
            expect(next.length).toBe(expectedDepth);
            expect(next).toEqual(stack.slice(0, next.length));
          }
          if (o.kind === 'open') expect(next.at(-1)).toEqual(o.level);
          expect([...closedIds(stack, next)].every((id) => !next.some((l) => l.id === id))).toBe(
            true,
          );
          stack = next;
        }
      }),
    );
  });
});

describe('breadcrumbs (P3)', () => {
  it('are the titles from the last root level to the top', () => {
    fc.assert(
      fc.property(fc.array(level, { maxLength: 8 }), (levels) => {
        let stack = EMPTY_STACK;
        for (const l of levels) stack = openLevel(stack, l);
        const lastRoot = stack.map((l) => l.root === true).lastIndexOf(true);
        expect(breadcrumbs(stack)).toEqual(stack.slice(Math.max(0, lastRoot)).map((l) => l.title));
      }),
    );
  });
});

describe('once (P2)', () => {
  it('settles exactly once with the first value', () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { minLength: 1, maxLength: 10 }), (values) => {
        const seen: boolean[] = [];
        const o = once<boolean>((v) => seen.push(v));
        for (const v of values) o.settle(v);
        expect(seen).toEqual([values[0]]);
        expect(o.settled).toBe(true);
      }),
    );
  });
});

describe('phase visibility (P4)', () => {
  it('shows a button iff its phase matches the stage, always buttons stay, lost hides app buttons', () => {
    fc.assert(
      fc.property(
        fc.constantFrom<Phase>('experience', 'scanning', 'session', 'always'),
        fc.constantFrom<Stage>('intro', 'scanning', 'experience'),
        fc.constantFrom<TrackingState>('initializing', 'tracking', 'limited', 'lost'),
        (phase, stage, tracking) => {
          const visible = isPhaseVisible(phase, stage, tracking);
          if (stage === 'intro') expect(visible).toBe(false);
          else if (phase === 'always') expect(visible).toBe(true);
          else if (phase === 'session') expect(visible).toBe(tracking !== 'lost');
          else expect(visible).toBe(tracking !== 'lost' && phase === stage);
        },
      ),
    );
  });
});

describe('edge indicator (P5)', () => {
  const ndc = fc.double({ min: -6, max: 6, noNaN: true });
  const inset = fc.integer({ min: 0, max: 120 });
  it('lies on the inner rectangle and points towards the target', () => {
    fc.assert(
      fc.property(
        ndc,
        ndc,
        fc.boolean(),
        inset,
        inset,
        inset,
        inset,
        (x, y, behind, top, right, bottom, left) => {
          const width = 393;
          const height = 852;
          const p = edgePlacement({
            ndcX: x,
            ndcY: y,
            behind,
            width,
            height,
            insets: { top, right, bottom, left },
          });
          if (isOnScreen(x, y, behind)) {
            expect(p.visible).toBe(false);
            return;
          }
          expect(p.visible).toBe(true);
          if (!p.visible) return;
          const onVertical = Math.abs(p.x - left) < 1e-6 || Math.abs(p.x - (width - right)) < 1e-6;
          const onHorizontal =
            Math.abs(p.y - top) < 1e-6 || Math.abs(p.y - (height - bottom)) < 1e-6;
          expect(onVertical || onHorizontal).toBe(true);
          expect(p.x).toBeGreaterThanOrEqual(left - 1e-6);
          expect(p.x).toBeLessThanOrEqual(width - right + 1e-6);
          expect(p.y).toBeGreaterThanOrEqual(top - 1e-6);
          expect(p.y).toBeLessThanOrEqual(height - bottom + 1e-6);
          const sign = behind ? -1 : 1;
          const dx = sign * x * (width / 2);
          const dy = sign * -y * (height / 2);
          if (Math.hypot(dx, dy) > 1e-6) {
            expect(Math.cos(p.angle) * dx + Math.sin(p.angle) * dy).toBeGreaterThan(0);
            expect(Math.abs(Math.cos(p.angle) * dy - Math.sin(p.angle) * dx)).toBeLessThan(
              1e-6 * Math.hypot(dx, dy) + 1e-9,
            );
          }
        },
      ),
    );
  });

  it('points down for a target straight behind the viewer', () => {
    const p = edgePlacement({
      ndcX: 0,
      ndcY: 0,
      behind: true,
      width: 400,
      height: 800,
      insets: { top: 0, right: 0, bottom: 100, left: 0 },
    });
    expect(p).toEqual({ visible: true, x: 200, y: 700, angle: Math.PI / 2 });
  });
});

describe('the camera dimmer (P6, UI-11)', () => {
  const stages = ['intro', 'scanning', 'experience'] as const;
  const trackings = ['initializing', 'tracking', 'limited', 'lost'] as const;
  it('dims only in the experience, with a pose and a camera, never more than 70 %', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -1, max: 2, noNaN: true }),
        fc.constantFrom(...stages),
        fc.constantFrom(...trackings),
        fc.boolean(),
        (level, stage, tracking, camera) => {
          const a = dimAlpha({ level, stage, tracking, camera });
          expect(a).toBeGreaterThanOrEqual(0);
          expect(a).toBeLessThanOrEqual(0.7);
          const allowed =
            camera && stage === 'experience' && (tracking === 'tracking' || tracking === 'limited');
          if (!allowed) expect(a).toBe(0);
        },
      ),
    );
  });
  it('one tap is one step, and after the last step it is off again', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 0.01, max: 0.7, noNaN: true }), { minLength: 1, maxLength: 3 }),
        (steps) => {
          const levels = dimLevels(steps);
          expect(levels[0]).toBe(0);
          let i = 0;
          const seen = new Set<number>();
          for (let k = 0; k < levels.length; k += 1) {
            seen.add(i);
            i = nextDimLevel(i, levels.length);
          }
          expect(i).toBe(0);
          expect(seen.size).toBe(levels.length);
        },
      ),
    );
    expect(dimLevels([0.9, 0.3])).toEqual([0, 0.3]);
  });
});

describe('P7: orientation (UI-13)', () => {
  const option = fc.constantFrom<OrientationOption>('portrait', 'landscape', 'any');
  const size = fc.integer({ min: 200, max: 3000 });
  it('a turn is asked only of a handheld device held against the app, and turning ends it', () => {
    fc.assert(
      fc.property(option, size, size, fc.boolean(), (o, w, h, handheld) => {
        const shape = screenShape(w, h);
        const turn = rotateTo(o, shape, handheld);
        if (!handheld || o === 'any' || o === shape) expect(turn).toBeUndefined();
        else {
          expect(turn).toBe(o);
          expect(turn).not.toBe(shape);
          // Turned as asked: the screen's sides swap, nothing more is asked.
          if (w !== h) expect(rotateTo(o, screenShape(h, w), handheld)).toBeUndefined();
        }
      }),
    );
  });
  it('the side column appears only on a landscape screen of an app that allows it', () => {
    fc.assert(
      fc.property(option, size, size, (o, w, h) => {
        const shape = screenShape(w, h);
        const layout = barLayout(o, shape);
        expect(layout === 'side').toBe(o !== 'portrait' && w > h);
        // Never a side column on a screen taller than wide.
        if (h >= w) expect(layout).toBe('bottom');
      }),
    );
    expect(screenShape(400, 400)).toBe('portrait');
  });
});
