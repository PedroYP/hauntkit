import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { briefText, dueSteps, parsePlan, stepDurationMs, type TestPlan } from './plan.ts';

const base = {
  title: 'Surfaces: table',
  purpose: 'Ver si el celular reconoce la mesa.',
  url: 'http://localhost:5170/?lang=es',
  recordSeconds: 90,
  steps: [
    { atS: 0, say: 'Apunta al suelo' },
    { atS: 20, say: 'Apunta a la mesa' },
  ],
};

describe('test plans', () => {
  it('fill defaults and reject steps out of order or after the end', () => {
    const p = parsePlan(base);
    expect(p).toMatchObject({
      heat: 'record',
      maxSkinC: 43,
      stopSkinC: 49,
      startWithinS: 180,
      lang: 'es',
    });
    // Heat is shown to the person, and never stops a test unless the plan asks for it.
    expect(briefText(p, { skinC: 48.7 })).toContain('48.7 °C (se registra');
    expect(briefText(parsePlan({ ...base, heat: 'stop' }), { skinC: 48.7 })).not.toContain('48.7');
    expect(() =>
      parsePlan({
        ...base,
        steps: [
          { atS: 30, say: 'b' + 'bb' },
          { atS: 10, say: 'aaa' },
        ],
      }),
    ).toThrow(/increasing time order/);
    expect(() => parsePlan({ ...base, steps: [{ atS: 90, say: 'late' }] })).toThrow(
      /after the end/,
    );
    expect(() => parsePlan({ ...base, recordSeconds: 600 })).toThrow(/recordSeconds/);
  });

  it('the brief asks for the dev server only when it does not answer', () => {
    const cmd = 'npm run dev -w @hauntkit/example-hello-ar';
    const plan = parsePlan({ ...base, serverCommand: cmd });
    expect(briefText(plan)).not.toContain(cmd);
    expect(briefText(plan, { serverDown: true })).toContain(cmd);
    expect(briefText(parsePlan(base), { serverDown: true })).not.toContain('servidor');
    expect(parsePlan(base).coolWaitS).toBe(0);
  });

  it('the brief names the length, the capture and every step', () => {
    const text = briefText(parsePlan(base));
    expect(text).toContain('90 s, video de la pantalla');
    for (const s of base.steps) expect(text).toContain(s.say);
    expect(text).toContain('Iniciar AR');
    const stills = parsePlan({ ...base, capture: { mode: 'stills', everyS: 4 } });
    expect(stills.capture).toEqual({ mode: 'stills', everyS: 4, bitRateMbps: 10 });
    // Video is the default, at 10 Mbps (FN-023).
    expect(parsePlan(base).capture).toMatchObject({ mode: 'video', bitRateMbps: 10 });
    expect(briefText(stills)).toContain('una captura de pantalla cada 4 s');
    expect(parsePlan(base).capture).toEqual({ mode: 'video', everyS: 3, bitRateMbps: 10 });
  });

  it('announces every step once, in order, never before its time', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.integer({ min: 0, max: 169 }), { minLength: 1, maxLength: 12 }),
        fc.array(fc.double({ min: 0.05, max: 9, noNaN: true }), { minLength: 1, maxLength: 80 }),
        (times, ticks) => {
          const steps = [...times].sort((a, b) => a - b).map((atS) => ({ atS, say: `s${atS}x` }));
          const plan = parsePlan({ ...base, recordSeconds: 170, steps }) as TestPlan;
          const announced = new Set<number>();
          const order: number[] = [];
          let t = 0;
          for (const dt of ticks) {
            t += dt;
            for (const i of dueSteps(plan, t, announced)) {
              expect(plan.steps[i]?.atS).toBeLessThanOrEqual(t);
              announced.add(i);
              order.push(i);
            }
          }
          expect(new Set(order).size).toBe(order.length);
          expect(order).toEqual([...order].sort((a, b) => a - b));
          for (let i = 0; i < steps.length; i += 1)
            if ((steps[i]?.atS ?? Infinity) <= t) expect(announced.has(i)).toBe(true);
          for (let i = 0; i < steps.length; i += 1) {
            expect(stepDurationMs(plan, i)).toBeGreaterThanOrEqual(2000);
            expect(stepDurationMs({ ...plan, stepShowS: 4 }, i)).toBeLessThanOrEqual(4000);
          }
        },
      ),
    );
  });
});
