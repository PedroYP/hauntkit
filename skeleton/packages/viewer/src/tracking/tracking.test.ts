import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../geometry.ts';
import { distance } from '../geometry.ts';
import {
  emaStep,
  LIGHT,
  lightScale,
  stepLight,
  tintOf,
  type LightSample,
} from '../light/estimate.ts';
import type { Pose, TrackingState } from '../platform/adapter.ts';
import {
  initialQuality,
  QUALITY,
  qualityCap,
  stepQuality,
  type Pressure,
  type QualityState,
} from '../quality/controller.ts';
import { IDLE, INITIAL_IDLE, stepIdle, type IdleState } from '../session/idle.ts';
import { createCare } from './care.ts';
import { CAUSE_RULES, inferCause, motionSpeed, type LossCause } from './cause.ts';
import { MOVE_ANNOUNCE_M, watchFrom, watchMove } from './moves.ts';
import {
  contentTrusted,
  INITIAL_RECOVERY,
  RECOVERY,
  stepRecovery,
  type RecoveryEvent,
  type RecoveryState,
} from './recovery.ts';

// ---------- recovery ----------

interface Tick {
  nowMs: number;
  trusted: boolean;
  state: RecoveryState;
  events: RecoveryEvent[];
}

const frameArb = fc.record({
  dtMs: fc.integer({ min: 5, max: 120 }),
  trusted: fc.boolean(),
});
/** Runs of the same tracking state, so losses of every length appear. */
const scheduleArb = fc
  .array(
    fc.record({
      trusted: fc.boolean(),
      frames: fc.integer({ min: 1, max: 160 }),
      dtMs: fc.integer({ min: 8, max: 100 }),
    }),
    { minLength: 1, maxLength: 12 },
  )
  .map((runs) =>
    runs.flatMap((r) =>
      Array.from({ length: r.frames }, () => ({ dtMs: r.dtMs, trusted: r.trusted })),
    ),
  );

function run(frames: readonly { dtMs: number; trusted: boolean }[]): Tick[] {
  let s = INITIAL_RECOVERY;
  let now = 0;
  const ticks: Tick[] = [];
  for (const f of frames) {
    now += f.dtMs;
    const tracking: TrackingState = f.trusted ? 'tracking' : 'lost';
    const r = stepRecovery(s, { nowMs: now, tracking, cause: () => 'unknown' });
    s = r.state;
    ticks.push({ nowMs: now, trusted: f.trusted, state: s, events: r.events });
  }
  return ticks;
}

describe('recovery (R1 to R4)', () => {
  it('R1: the strip never shows before 0.9 s of continuous loss, and short losses end at once', () => {
    fc.assert(
      fc.property(scheduleArb, (frames) => {
        const ticks = run(frames);
        let lossStart: number | undefined;
        let stripped = false;
        for (const t of ticks) {
          for (const e of t.events) {
            if (e.type === 'tracking-loss') {
              lossStart = t.nowMs;
              stripped = false;
            }
            if (e.type === 'recovery-strip') {
              expect(lossStart).toBeDefined();
              expect(t.nowMs - (lossStart ?? 0)).toBeGreaterThanOrEqual(RECOVERY.stripAfterMs);
              stripped = true;
            }
            if (e.type === 'recovered' && !stripped) {
              // A loss without the strip ends on the first trusted frame.
              expect(t.trusted).toBe(true);
              expect(t.state.phase).toBe('ok');
            }
          }
        }
      }),
    );
  });

  it('R1: a loss shorter than 0.9 s never shows the strip', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 40 }),
        fc.integer({ min: 8, max: 60 }),
        (frames, dtMs) => {
          fc.pre(frames * dtMs < RECOVERY.stripAfterMs);
          const lossFrames = Array.from({ length: frames }, () => ({ dtMs, trusted: false }));
          const ticks = run([{ dtMs: 16, trusted: true }, ...lossFrames, { dtMs, trusted: true }]);
          const all = ticks.flatMap((t) => t.events);
          expect(all.some((e) => e.type === 'recovery-strip')).toBe(false);
          expect(ticks.at(-1)?.state.phase).toBe('ok');
        },
      ),
    );
  });

  it('R2: after the strip, ok needs 5 trusted frames in a row and 0.5 s', () => {
    fc.assert(
      fc.property(scheduleArb, (frames) => {
        const ticks = run(frames);
        let trustedRun: number[] = [];
        let stripped = false;
        for (const t of ticks) {
          trustedRun = t.trusted ? [...trustedRun, t.nowMs] : [];
          for (const e of t.events) {
            if (e.type === 'recovery-strip') stripped = true;
            if (e.type === 'recovered' && e.strip) {
              expect(stripped).toBe(true);
              expect(trustedRun.length).toBeGreaterThanOrEqual(RECOVERY.resumeFrames);
              const first = trustedRun[0] ?? t.nowMs;
              expect(t.nowMs - first).toBeGreaterThanOrEqual(RECOVERY.resumeMinMs);
              stripped = false;
            }
          }
        }
      }),
    );
  });

  it('R3: options at 5 s, stale at 9 s, flags never turn off within a loss, one recovered per loss', () => {
    fc.assert(
      fc.property(scheduleArb, (frames) => {
        const ticks = run(frames);
        let lossStart: number | undefined;
        let open = false;
        let prev: RecoveryState = INITIAL_RECOVERY;
        for (const t of ticks) {
          for (const e of t.events) {
            if (e.type === 'tracking-loss') {
              expect(open).toBe(false);
              open = true;
              lossStart = t.nowMs;
            }
            if (e.type === 'recovered') {
              expect(open).toBe(true);
              open = false;
            }
            if (e.type === 'recovery-options')
              expect(t.nowMs - (lossStart ?? 0)).toBeGreaterThanOrEqual(RECOVERY.optionsAfterMs);
            if (e.type === 'recovery-stale')
              expect(t.nowMs - (lossStart ?? 0)).toBeGreaterThanOrEqual(RECOVERY.staleAfterMs);
          }
          if (t.state.phase !== 'ok' && prev.phase !== 'ok') {
            if (prev.options) expect(t.state.options).toBe(true);
            if (prev.stale) expect(t.state.stale).toBe(true);
            if (prev.strip) expect(t.state.strip).toBe(true);
          }
          // Options are set as soon as the loss is long enough (not later).
          if (t.state.phase !== 'ok' && !t.trusted && lossStart !== undefined)
            expect(t.state.options).toBe(
              t.nowMs - lossStart >= RECOVERY.optionsAfterMs || prev.options,
            );
          prev = t.state;
        }
      }),
    );
  });

  it('R4: content is trusted exactly in the ok phase', () => {
    fc.assert(
      fc.property(fc.array(frameArb, { maxLength: 300 }), (frames) => {
        for (const t of run(frames)) expect(contentTrusted(t.state)).toBe(t.state.phase === 'ok');
      }),
    );
  });

  it('starting the camera is not a loss; an estimated pose is not trusted', () => {
    const a = stepRecovery(INITIAL_RECOVERY, {
      nowMs: 10,
      tracking: 'initializing',
      cause: () => 'unknown',
    });
    expect(a.events).toHaveLength(0);
    expect(a.state.phase).toBe('ok');
    const b = stepRecovery(INITIAL_RECOVERY, {
      nowMs: 10,
      tracking: 'limited',
      cause: () => 'fast',
    });
    expect(b.state.phase).toBe('wobble');
    expect(b.events[0]).toEqual({ type: 'tracking-loss', cause: 'fast' });
  });
});

// ---------- causes ----------

const vec = (min: number, max: number) =>
  fc.tuple(
    fc.double({ min, max, noNaN: true }),
    fc.double({ min, max, noNaN: true }),
    fc.double({ min, max, noNaN: true }),
  );

describe('causes (R5)', () => {
  const inputArb = fc.record({
    visible: fc.boolean(),
    light: fc.option(
      fc.record({
        level: fc.double({ min: 0, max: 5, noNaN: true }),
        reference: fc.option(fc.double({ min: 0, max: 5, noNaN: true }), { nil: undefined }),
      }),
      { nil: undefined },
    ),
    motion: fc.option(
      fc.record({
        degPerS: fc.double({ min: 0, max: 600, noNaN: true }),
        mPerS: fc.double({ min: 0, max: 4, noNaN: true }),
      }),
      { nil: undefined },
    ),
  });
  type In = Parameters<typeof inferCause>[0];
  const clean = (i: {
    visible: boolean;
    light: { level: number; reference: number | undefined } | undefined;
    motion: { degPerS: number; mPerS: number } | undefined;
  }): In => ({
    visible: i.visible,
    ...(i.light
      ? {
          light: {
            level: i.light.level,
            ...(i.light.reference !== undefined ? { reference: i.light.reference } : {}),
          },
        }
      : {}),
    ...(i.motion ? { motion: i.motion } : {}),
  });

  it('hidden wins, dark beats fast, fast needs speed, no evidence is unknown', () => {
    fc.assert(
      fc.property(inputArb, (raw) => {
        const input = clean(raw);
        const cause: LossCause = inferCause(input);
        if (!input.visible) {
          expect(cause).toBe('hidden');
          return;
        }
        const level = input.light?.level;
        const ref = input.light?.reference;
        const dark =
          level !== undefined &&
          (level < CAUSE_RULES.darkAbsolute ||
            (ref !== undefined && ref > 0 && level < CAUSE_RULES.darkRelative * ref));
        const fast =
          input.motion !== undefined &&
          (input.motion.degPerS > CAUSE_RULES.fastDegPerS ||
            input.motion.mPerS > CAUSE_RULES.fastMPerS);
        expect(cause).toBe(dark ? 'dark' : fast ? 'fast' : 'unknown');
      }),
    );
  });

  it('measures turning speed from consecutive poses', () => {
    const yaw = (deg: number): Pose => {
      const a = (deg * Math.PI) / 180;
      return { position: [0, 1.4, 0], orientation: [0, Math.sin(a / 2), 0, Math.cos(a / 2)] };
    };
    // 10° in 50 ms is 200°/s.
    const speed = motionSpeed([
      { tMs: 0, pose: yaw(0) },
      { tMs: 50, pose: yaw(10) },
    ]);
    expect(speed.degPerS).toBeCloseTo(200, 3);
    expect(speed.mPerS).toBe(0);
  });
});

// ---------- moves ----------

describe('moves (R6)', () => {
  it('announces exactly when the distance from the reference exceeds 5 cm', () => {
    fc.assert(
      fc.property(vec(-1, 1), fc.array(vec(-0.2, 0.2), { maxLength: 60 }), (start, steps) => {
        let watch = watchFrom(start);
        let ref: Vec3 = start;
        let pos: Vec3 = start;
        for (const d of steps) {
          pos = [pos[0] + d[0] * 0.2, pos[1] + d[1] * 0.2, pos[2] + d[2] * 0.2];
          const r = watchMove(watch, pos);
          const far = distance(ref, pos) > MOVE_ANNOUNCE_M;
          expect(r.movedM !== undefined).toBe(far);
          if (far) {
            expect(r.movedM).toBeCloseTo(distance(ref, pos), 9);
            ref = pos;
          }
          watch = r.state;
          expect(watch.ref).toEqual(ref);
        }
      }),
    );
  });
});

// ---------- light ----------

const sampleArb: fc.Arbitrary<LightSample> = fc.record({
  primary: vec(0, 4),
  direction: vec(-1, 1),
  ambient: vec(0, 2),
});

describe('light (R7)', () => {
  it('smoothing never overshoots and reproduces a constant input', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -10, max: 10, noNaN: true }),
        fc.double({ min: -10, max: 10, noNaN: true }),
        fc.double({ min: 0, max: 5000, noNaN: true }),
        (prev, next, dt) => {
          const v = emaStep(prev, next, dt, LIGHT.tauMs);
          expect(v).toBeGreaterThanOrEqual(Math.min(prev, next) - 1e-9);
          expect(v).toBeLessThanOrEqual(Math.max(prev, next) + 1e-9);
          expect(emaStep(next, next, dt, LIGHT.tauMs)).toBe(next);
        },
      ),
    );
  });

  it('the intensity scale stays within 40 % and 150 %; the tint stays in [0.5, 1]', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(sampleArb, fc.integer({ min: 1, max: 200 }), fc.boolean()), {
          minLength: 1,
          maxLength: 80,
        }),
        (steps) => {
          let s = stepLight({ tint: [1, 1, 1] }, steps[0]?.[0], 16, true);
          for (const [sample, dt, trusted] of steps) {
            s = stepLight(s, sample, dt, trusted);
            const k = lightScale(s);
            expect(k).toBeGreaterThanOrEqual(LIGHT.minScale);
            expect(k).toBeLessThanOrEqual(LIGHT.maxScale);
            for (const c of s.tint) {
              expect(c).toBeGreaterThanOrEqual(LIGHT.whiteMix - 1e-9);
              expect(c).toBeLessThanOrEqual(1 + 1e-9);
            }
            if (s.direction) expect(Math.hypot(...s.direction)).toBeCloseTo(1, 6);
          }
        },
      ),
    );
  });

  it('without an estimate the scale is 1 and the tint white', () => {
    expect(lightScale({ tint: [1, 1, 1] })).toBe(1);
    expect(tintOf([0, 0, 0])).toEqual([1, 1, 1]);
    const s = stepLight({ tint: [1, 1, 1] }, undefined, 16, true);
    expect(s).toEqual({ tint: [1, 1, 1] });
  });

  it('the reference settles within the first seconds, so a dim first sample does not overbrighten (FN-017)', () => {
    const at = (level: number): LightSample => ({
      primary: [level, level, level],
      direction: [0, 1, 0],
      ambient: [0, 0, 0],
    });
    let s = stepLight({ tint: [1, 1, 1] }, at(1.5), 33, true);
    for (let t = 0; t < 5000; t += 33) s = stepLight(s, at(4), 33, true);
    expect(lightScale(s)).toBeGreaterThan(0.95);
    expect(lightScale(s)).toBeLessThan(1.05);
  });

  it('the reference does not follow the light while tracking is not trusted', () => {
    const bright: LightSample = {
      primary: [1, 1, 1],
      direction: [0, 1, 0],
      ambient: [0.5, 0.5, 0.5],
    };
    const dark: LightSample = { primary: [0, 0, 0], direction: [0, 1, 0], ambient: [0, 0, 0] };
    let s = stepLight({ tint: [1, 1, 1] }, bright, 16, true);
    const ref = s.reference;
    for (let i = 0; i < 100; i += 1) s = stepLight(s, dark, 50, false);
    expect(s.reference).toBe(ref);
    expect(lightScale(s)).toBe(LIGHT.minScale);
  });
});

// ---------- quality ----------

const tierArb = fc.constantFrom('low' as const, 'medium' as const, 'high' as const);
const rank = { low: 0, medium: 1, high: 2 } as const;

describe('quality (R8)', () => {
  const inputArb = fc.record({
    loopP90Ms: fc.constantFrom(5, 10, 20, 30, 50),
    frameP90Ms: fc.constantFrom(33, 38, 45, 60),
    battery: fc.option(
      fc.record({ level: fc.constantFrom(0.1, 0.15, 0.5, 0.9), charging: fc.boolean() }),
      { nil: undefined },
    ),
    pressure: fc.option(fc.constantFrom<Pressure>('nominal', 'fair', 'serious', 'critical'), {
      nil: undefined,
    }),
  });

  it('never above the cap; down after 3 s slow, up after 15 s fast, one level at a time', () => {
    fc.assert(
      fc.property(tierArb, fc.array(inputArb, { minLength: 1, maxLength: 120 }), (base, inputs) => {
        let s: QualityState = initialQuality(base);
        let now = 0;
        const history: { nowMs: number; slow: boolean; fast: boolean }[] = [];
        for (const raw of inputs) {
          now += 1000;
          const input = {
            nowMs: now,
            samples: 120,
            loopP90Ms: raw.loopP90Ms,
            frameP90Ms: raw.frameP90Ms,
            ...(raw.battery ? { battery: raw.battery } : {}),
            ...(raw.pressure ? { pressure: raw.pressure } : {}),
          };
          const slow =
            raw.loopP90Ms > QUALITY.slowLoopP90Ms || raw.frameP90Ms > QUALITY.slowFrameP90Ms;
          const fast =
            raw.loopP90Ms < QUALITY.fastLoopP90Ms && raw.frameP90Ms < QUALITY.fastFrameP90Ms;
          history.push({ nowMs: now, slow, fast });
          const r = stepQuality(s, input);
          const { cap } = qualityCap(base, input.battery, input.pressure);
          expect(rank[r.state.tier]).toBeLessThanOrEqual(rank[cap]);
          if (r.change) {
            expect(Math.abs(rank[r.change.to] - rank[r.change.from])).toBeGreaterThanOrEqual(1);
            const need =
              r.change.reason === 'slow'
                ? QUALITY.downAfterMs
                : r.change.reason === 'fast'
                  ? QUALITY.upAfterMs
                  : 0;
            if (need > 0) {
              expect(Math.abs(rank[r.change.to] - rank[r.change.from])).toBe(1);
              const key = r.change.reason === 'slow' ? 'slow' : 'fast';
              const window = history.filter((h) => h.nowMs >= now - need);
              expect(window.every((h) => h[key])).toBe(true);
              // The condition must have held for the whole period (a sample at its start).
              expect(window.length).toBeGreaterThanOrEqual(need / 1000 + 1);
            }
            if (r.change.reason === 'fast')
              expect(rank[r.change.to]).toBeGreaterThan(rank[r.change.from]);
            else expect(rank[r.change.to]).toBeLessThan(rank[r.change.from]);
            history.length = 0;
          }
          s = r.state;
        }
      }),
    );
  });

  it('a low battery that is not charging means low; charging lifts the cap', () => {
    expect(qualityCap('high', { level: 0.15, charging: false }).cap).toBe('low');
    expect(qualityCap('high', { level: 0.15, charging: true }).cap).toBe('high');
    expect(qualityCap('high', undefined, 'serious').cap).toBe('medium');
    expect(qualityCap('medium', undefined, 'critical')).toEqual({ cap: 'low', reason: 'pressure' });
  });
});

// ---------- idle ----------

describe('idle (R9)', () => {
  const still: Pose = { position: [0, 1.4, 0], orientation: [0, 0, 0, 1] };
  it('warns only after 60 s and ends only after 90 s without touch or movement', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            dtMs: fc.integer({ min: 100, max: 8000 }),
            touched: fc.boolean(),
            moveM: fc.constantFrom(0, 0.005, 0.03),
            pose: fc.boolean(),
          }),
          { maxLength: 80 },
        ),
        (steps) => {
          let s: IdleState = INITIAL_IDLE;
          let now = 0;
          let lastActivity = 0;
          let x = 0;
          let ref: number | undefined;
          for (const st of steps) {
            now += st.dtMs;
            x += st.moveM;
            const viewer: Pose | undefined = st.pose
              ? { position: [x, 1.4, 0], orientation: still.orientation }
              : undefined;
            const r = stepIdle(s, {
              nowMs: now,
              touched: st.touched,
              ...(viewer ? { viewer } : {}),
            });
            const first = s.sinceMs === undefined;
            const movedFar =
              viewer !== undefined && ref !== undefined && Math.abs(x - ref) > IDLE.stillM;
            if (st.touched || first || movedFar) {
              lastActivity = now;
              ref = viewer ? x : undefined;
            } else if (viewer && ref === undefined) {
              ref = x;
            }
            expect(r.warn).toBe(now - lastActivity >= IDLE.warnAfterMs);
            expect(r.end).toBe(now - lastActivity >= IDLE.endAfterMs);
            s = r.state;
          }
        },
      ),
    );
  });
});

// ---------- care: the whole flow ----------

describe('care', () => {
  const pose: Pose = { position: [0, 1.4, 0], orientation: [0, 0, 0, 1] };
  const frame = (
    nowMs: number,
    tracking: TrackingState,
    extra: { anchor?: Vec3; touched?: boolean } = {},
  ) => ({
    nowMs,
    deltaMs: 33,
    tracking,
    ...(tracking === 'tracking' ? { viewer: pose } : {}),
    visible: true,
    placed: true,
    anchor: extra.anchor ?? [0, 0.84, -0.5],
    ar: true,
    touched: extra.touched ?? true,
  });

  it('long loss: strip, options, hidden content, resume, moved announcement, stale question', () => {
    const care = createCare();
    let t = 0;
    care.placedAt([0, 0.84, -0.5]);
    for (; t < 1000; t += 33) expect(care.frame(frame(t, 'tracking')).contentVisible).toBe(true);
    let out = care.frame(frame(t, 'lost'));
    expect(out.contentVisible).toBe(false);
    expect(out.uiTracking).not.toBe('lost');
    expect(out.line).toBeUndefined();
    const lossStart = t;
    for (; t < lossStart + 9500; t += 33) out = care.frame(frame(t, 'lost'));
    expect(out.line?.key).toBe('viewer.recovery.unknown.hint');
    expect(out.uiTracking).toBe('lost');
    expect(out.offerReplace).toBe(true);
    // Tracking returns with the anchor 12 cm away; the content stays hidden for 5 frames and 0.5 s.
    const moved: Vec3 = [0.12, 0.84, -0.5];
    let notices: string[] = [];
    let asked = false;
    const back = t;
    for (; t < back + 700; t += 33) {
      out = care.frame(frame(t, 'tracking', { anchor: moved }));
      notices = notices.concat(out.notices.map((n) => `${n.key}:${String(n.params.cm ?? '')}`));
      if (out.askStale) asked = true;
      if (t - back < RECOVERY.resumeMinMs) expect(out.contentVisible).toBe(false);
    }
    expect(out.contentVisible).toBe(true);
    expect(notices).toEqual(['viewer.recovery.moved.toast:12']);
    expect(asked).toBe(true);
  });

  it('short loss: no strip, no notice, content back at once', () => {
    const care = createCare();
    care.placedAt([0, 0.84, -0.5]);
    let t = 0;
    for (; t < 500; t += 33) care.frame(frame(t, 'tracking'));
    for (const end = t + 400; t < end; t += 33)
      expect(care.frame(frame(t, 'lost')).line).toBeUndefined();
    const out = care.frame(frame(t, 'tracking'));
    expect(out.contentVisible).toBe(true);
    expect(out.notices).toHaveLength(0);
    expect(out.events.map((e) => e.type)).toEqual(['recovered']);
  });

  it('an idle AR session warns, then ends', () => {
    const care = createCare();
    let t = 0;
    let warned = false;
    let ended = false;
    for (; t < 95_000 && !ended; t += 500) {
      const out = care.frame(frame(t, 'tracking', { touched: t === 0 }));
      if (out.line?.key === 'viewer.idle.warn.hint') warned = true;
      if (out.end === 'idle') ended = true;
    }
    expect(warned).toBe(true);
    expect(ended).toBe(true);
    expect(t).toBeGreaterThanOrEqual(IDLE.endAfterMs);
  });
});
