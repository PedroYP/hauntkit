import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  acceptsSurface,
  faceUserYaw,
  normalY,
  rotate,
  surfaceOrientation,
  yawQuat,
  type Quat,
  type Vec3,
} from './geometry.ts';
import {
  canPlace,
  CONTROL_GUARD_MS,
  INITIAL_PLACEMENT,
  reducePlacement,
  type PlacementInput,
  type PlacementState,
} from './placement.ts';

const coord = fc.double({ min: -20, max: 20, noNaN: true });
const vec3 = fc.tuple(coord, coord, coord);

describe('faceUserYaw (P4)', () => {
  it('turns +Z towards the viewer on the horizontal plane', () => {
    fc.assert(
      fc.property(vec3, vec3, (target: Vec3, viewer: Vec3) => {
        const dx = viewer[0] - target[0];
        const dz = viewer[2] - target[2];
        fc.pre(Math.hypot(dx, dz) > 1e-3);
        const z = rotate(yawQuat(faceUserYaw(target, viewer)), [0, 0, 1]);
        const len = Math.hypot(dx, dz);
        expect(z[0]).toBeCloseTo(dx / len, 6);
        expect(z[1]).toBeCloseTo(0, 9);
        expect(z[2]).toBeCloseTo(dz / len, 6);
      }),
    );
  });
});

describe('surfaceOrientation (P5)', () => {
  const unitQuat = fc
    .tuple(
      fc.double({ min: -1, max: 1, noNaN: true }),
      fc.double({ min: -1, max: 1, noNaN: true }),
      fc.double({ min: -1, max: 1, noNaN: true }),
      fc.double({ min: -1, max: 1, noNaN: true }),
    )
    .filter((q) => Math.hypot(...q) > 1e-3)
    .map((q) => {
      const n = Math.hypot(...q);
      return [q[0] / n, q[1] / n, q[2] / n, q[3] / n] as Quat;
    });

  it('agrees with the rotated normal and classes do not overlap', () => {
    fc.assert(
      fc.property(unitQuat, (q) => {
        const ny = rotate(q, [0, 1, 0])[1];
        expect(normalY(q)).toBeCloseTo(ny, 9);
        const c = surfaceOrientation(q);
        if (c === 'horizontal') expect(ny).toBeGreaterThanOrEqual(0.7 - 1e-9);
        if (c === 'vertical') expect(Math.abs(ny)).toBeLessThanOrEqual(0.35 + 1e-9);
        if (c === 'other') expect(ny < 0.7 && Math.abs(ny) > 0.35).toBe(true);
      }),
    );
  });

  it('accepts surfaces according to the manifest', () => {
    expect(acceptsSurface('horizontal', 'horizontal')).toBe(true);
    expect(acceptsSurface('horizontal', 'vertical')).toBe(false);
    expect(acceptsSurface('any', 'vertical')).toBe(true);
    expect(acceptsSurface('any', 'other')).toBe(false);
  });
});

const input: fc.Arbitrary<PlacementInput> = fc.oneof(
  fc.constant<PlacementInput>({ type: 'start', platform: 'webxr' }),
  fc.boolean().map<PlacementInput>((present) => ({ type: 'candidate', present })),
  fc.constant<PlacementInput>({ type: 'select', nowMs: 0 }),
  fc.constant<PlacementInput>({ type: 'controlTouch', nowMs: 0 }),
  fc
    .tuple(fc.constantFrom('menu', 'marking'), fc.boolean())
    .map<PlacementInput>(([owner, active]) => ({ type: 'capture', owner, active })),
  fc.constant<PlacementInput>({ type: 'placed' }),
  fc.constant<PlacementInput>({ type: 'placeFailed' }),
  fc.constant<PlacementInput>({ type: 'reset' }),
  fc.constant<PlacementInput>({ type: 'exit' }),
);

/** Runs inputs with a clock that advances between them, returning every step. */
function run(inputs: { input: PlacementInput; gapMs: number }[]): {
  before: PlacementState;
  input: PlacementInput;
  after: PlacementState;
  requested: boolean;
  now: number;
}[] {
  let state = INITIAL_PLACEMENT;
  let now = 1000;
  const steps = [];
  for (const { input: raw, gapMs } of inputs) {
    now += gapMs;
    const stamped =
      raw.type === 'select' || raw.type === 'controlTouch' ? { ...raw, nowMs: now } : raw;
    const result = reducePlacement(state, stamped);
    steps.push({
      before: state,
      input: stamped,
      after: result.state,
      requested: result.effects.includes('requestPlacement'),
      now,
    });
    state = result.state;
  }
  return steps;
}

const script = fc.array(fc.record({ input, gapMs: fc.integer({ min: 0, max: 1500 }) }), {
  maxLength: 60,
});

describe('placement reducer', () => {
  it('requests placement at most once until an outcome (P1)', () => {
    fc.assert(
      fc.property(script, (inputs) => {
        let outstanding = false;
        for (const step of run(inputs)) {
          if (step.requested) {
            expect(outstanding).toBe(false);
            outstanding = true;
          }
          if (['placed', 'placeFailed', 'reset', 'exit', 'start'].includes(step.input.type))
            outstanding = step.requested;
        }
      }),
    );
  });

  it('never requests while captured, guarded, without a candidate or outside scanning (P2)', () => {
    fc.assert(
      fc.property(script, (inputs) => {
        for (const step of run(inputs)) {
          if (step.requested && step.input.type === 'select') {
            expect(step.before.stage).toBe('scanning');
            expect(step.before.captures).toEqual([]);
            expect(step.before.candidate).toBe(true);
            expect(step.now).toBeGreaterThanOrEqual(step.before.guardUntilMs);
            expect(canPlace(step.before, step.now)).toBe(true);
          }
        }
      }),
    );
  });

  it('is in the experience stage exactly when placed (P3)', () => {
    fc.assert(
      fc.property(script, (inputs) => {
        for (const step of run(inputs)) {
          if (step.after.stage !== 'intro')
            expect(step.after.stage === 'experience').toBe(step.after.placed);
          else expect(step.after.placed).toBe(false);
        }
      }),
    );
  });

  it('ignores a select that arrives within the control guard', () => {
    let s = reducePlacement(INITIAL_PLACEMENT, { type: 'start', platform: 'webxr' }).state;
    s = reducePlacement(s, { type: 'candidate', present: true }).state;
    s = reducePlacement(s, { type: 'controlTouch', nowMs: 5000 }).state;
    expect(
      reducePlacement(s, { type: 'select', nowMs: 5000 + CONTROL_GUARD_MS - 1 }).effects,
    ).toEqual([]);
    expect(reducePlacement(s, { type: 'select', nowMs: 5000 + CONTROL_GUARD_MS }).effects).toEqual([
      'requestPlacement',
    ]);
  });

  it('places by itself in the preview', () => {
    expect(
      reducePlacement(INITIAL_PLACEMENT, { type: 'start', platform: 'preview' }).effects,
    ).toEqual(['requestPlacement']);
  });
});
