/**
 * A phone test plan: what is tested, for how long, and what the person does,
 * step by step. The person sees it before anything happens on the phone
 * (a desktop dialog and a banner on the phone), and each step is announced on
 * the phone at its time. Pure: validation, the brief text and the step schedule.
 */
import { z } from 'zod';

export const MAX_RECORD_S = 170;

export const planSchema = z
  .object({
    /** Short name of the test, for example "Surfaces: table and mirror". */
    title: z.string().min(3).max(60),
    /** Why the test runs, in one or two sentences, in the person's language. */
    purpose: z.string().min(10).max(300),
    /** Page to open on the phone (localhost ports are reversed). */
    url: z.string().url(),
    /** Length of the screen recording, seconds. */
    recordSeconds: z.number().int().min(10).max(MAX_RECORD_S),
    /** Instructions shown on the phone at their time, from the start of the recording. */
    steps: z
      .array(z.object({ atS: z.number().min(0), say: z.string().min(3).max(80) }))
      .min(1)
      .max(12),
    /**
     * What heat does to a test. `record` (the team's policy since 2026-12-03, FN-017):
     * temperatures are logged and marked when they pass the limits, and the test goes on.
     * `stop`: the test does not start above `maxSkinC` and stops early at `stopSkinC`.
     */
    heat: z.enum(['record', 'stop']).default('record'),
    /** Skin temperature (°C) above which the test does not start (`stop`) or is marked (`record`). */
    maxSkinC: z.number().min(30).max(50).default(43),
    /** Skin temperature (°C) at which a running test stops early (`stop`) or is marked (`record`). */
    stopSkinC: z.number().min(30).max(55).default(49),
    /** Seconds the person has to press "Start AR" after accepting. */
    startWithinS: z.number().int().min(10).max(600).default(180),
    /**
     * Seconds to wait, before asking, for a phone above `maxSkinC` to cool down.
     * 0: do not wait, refuse at once.
     */
    coolWaitS: z.number().int().min(0).max(1800).default(0),
    /**
     * The command that starts the page's dev server. When the page does not answer,
     * the dialog asks the person to run it (agents never start servers), and the test
     * waits for it.
     */
    serverCommand: z.string().min(3).max(200).optional(),
    /**
     * How long each step stays on the phone, at most (seconds). Without it a step stays
     * until the next one; set it when the test watches the bar's line itself (for example
     * the recovery strip), so the instruction does not cover it.
     */
    stepShowS: z.number().min(2).max(60).optional(),
    /** Optional page expression sampled during the recording (development builds). */
    sample: z
      .object({ everyS: z.number().min(1).max(60), expression: z.string().min(1).max(4000) })
      .optional(),
    /** Language of the brief: "es" or "en". */
    lang: z.enum(['es', 'en']).default('es'),
    /**
     * How the screen is captured: a video of every frame the phone draws (the default;
     * the team asked for it so that subtle movement shows, FN-023), or a still every
     * `everyS` seconds, which spares the phone the video encoder (FN-016) but misses motion.
     */
    capture: z
      .object({
        mode: z.enum(['video', 'stills']).default('video'),
        everyS: z.number().min(1).max(30).default(3),
        /** Video bit rate: the camera image is noisy, and 4 Mbps blurred small moves. */
        bitRateMbps: z.number().min(2).max(20).default(10),
        /** Video size `WIDTHxHEIGHT`; smaller is less load on the phone's encoder (FN-023). */
        size: z
          .string()
          .regex(/^\d{3,4}x\d{3,4}$/)
          .optional(),
      })
      .default({ mode: 'video', everyS: 3, bitRateMbps: 10 }),
  })
  .superRefine((plan, ctx) => {
    plan.steps.forEach((s, i) => {
      if (s.atS >= plan.recordSeconds)
        ctx.addIssue({
          code: 'custom',
          path: ['steps', i, 'atS'],
          message: `step at ${s.atS} s is after the end of the recording (${plan.recordSeconds} s)`,
        });
      const prev = plan.steps[i - 1];
      if (prev && s.atS <= prev.atS)
        ctx.addIssue({
          code: 'custom',
          path: ['steps', i, 'atS'],
          message: 'steps must be in increasing time order',
        });
    });
    if (plan.stopSkinC <= plan.maxSkinC)
      ctx.addIssue({
        code: 'custom',
        path: ['stopSkinC'],
        message: 'stopSkinC must be above maxSkinC',
      });
  });

export type TestPlan = z.infer<typeof planSchema>;

export function parsePlan(input: unknown): TestPlan {
  const r = planSchema.safeParse(input);
  if (r.success) return r.data;
  const issues = r.error.issues.map((i) => `${i.path.join('.') || '(plan)'}: ${i.message}`);
  throw new Error(`Invalid test plan:\n- ${issues.join('\n- ')}`);
}

const WORDS = {
  es: {
    heading: 'Kiro quiere hacer una prueba en tu celular',
    what: 'Qué se prueba',
    length: 'Duración de la grabación',
    skin: (c: number) =>
      `Temperatura del celular ahora: ${c.toFixed(1)} °C (se registra; la prueba no se detiene por calor)`,
    video: 'video de la pantalla',
    stills: (s: number) => `una captura de pantalla cada ${s} s, en lugar de un video`,
    seconds: 's',
    you: 'Lo que harás (verás cada paso en la pantalla del celular)',
    start:
      'Si aceptas, se abre la página en el celular. Nada se graba hasta que tú pulses «Iniciar AR».',
    privacy: 'Activa No molestar y cierra las ventanas flotantes antes de empezar.',
    question: '¿Empezamos?',
    banner: 'Prueba de Kiro: pulsa «Iniciar AR» cuando estés listo',
    done: 'Prueba terminada. Gracias.',
    server: (cmd: string) =>
      `Antes de responder «Sí»: el servidor de la app no responde. Inícialo en una terminal del proyecto con\n    ${cmd}\nLa prueba espera a que responda.`,
  },
  en: {
    heading: 'Kiro wants to run a test on your phone',
    what: 'What is tested',
    length: 'Recording length',
    skin: (c: number) =>
      `Phone temperature now: ${c.toFixed(1)} °C (recorded; the test does not stop for heat)`,
    video: 'screen video',
    stills: (s: number) => `a screenshot every ${s} s, instead of a video`,
    seconds: 's',
    you: 'What you will do (each step appears on the phone screen)',
    start:
      'If you accept, the page opens on the phone. Nothing is recorded until you press "Start AR".',
    privacy: 'Turn on Do Not Disturb and close floating windows before starting.',
    question: 'Start?',
    banner: 'Kiro test: press "Start AR" when you are ready',
    done: 'Test finished. Thank you.',
    server: (cmd: string) =>
      `Before you answer "Yes": the app's dev server is not answering. Start it in a terminal in the project with\n    ${cmd}\nThe test waits until it answers.`,
  },
} as const;

export function words(plan: Pick<TestPlan, 'lang'>): (typeof WORDS)['es' | 'en'] {
  return WORDS[plan.lang];
}

/**
 * The text of the desktop confirmation: every step, the length and the consent rule;
 * with `serverDown`, first the command that starts the dev server.
 */
export function briefText(
  plan: TestPlan,
  extra: { serverDown?: boolean; skinC?: number } = {},
): string {
  const w = words(plan);
  const steps = plan.steps.map((s, i) => `${i + 1}. (${Math.round(s.atS)} ${w.seconds}) ${s.say}`);
  const server = extra.serverDown && plan.serverCommand ? [w.server(plan.serverCommand), ''] : [];
  const skin = plan.heat === 'record' && extra.skinC !== undefined ? [w.skin(extra.skinC)] : [];
  return [
    w.heading,
    '',
    ...server,
    `${w.what}: ${plan.purpose}`,
    `${w.length}: ${plan.recordSeconds} ${w.seconds}, ${
      plan.capture.mode === 'video' ? w.video : w.stills(plan.capture.everyS)
    }`,
    ...skin,
    '',
    `${w.you}:`,
    ...steps,
    '',
    w.start,
    w.privacy,
    '',
    w.question,
  ].join('\n');
}

/**
 * Steps due at `elapsedS` that were not announced yet, in order. With
 * `announced` updated by the caller, each step is announced exactly once.
 */
export function dueSteps(
  plan: Pick<TestPlan, 'steps'>,
  elapsedS: number,
  announced: ReadonlySet<number>,
): number[] {
  const due: number[] = [];
  plan.steps.forEach((s, i) => {
    if (s.atS <= elapsedS && !announced.has(i)) due.push(i);
  });
  return due;
}

/** How long a step stays on the phone: until the next step or the end, at most `stepShowS`. */
export function stepDurationMs(
  plan: Pick<TestPlan, 'steps' | 'recordSeconds'> & { stepShowS?: number | undefined },
  i: number,
): number {
  const s = plan.steps[i];
  if (!s) return 0;
  const next = plan.steps[i + 1];
  const untilNextMs = ((next ? next.atS : plan.recordSeconds) - s.atS) * 1000;
  const capMs = plan.stepShowS === undefined ? Infinity : plan.stepShowS * 1000;
  return Math.max(2000, Math.round(Math.min(untilNextMs, capMs)));
}
