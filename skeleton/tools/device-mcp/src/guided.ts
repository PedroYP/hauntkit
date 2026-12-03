/**
 * A guided phone test through the device MCP server (the same tools Kiro uses):
 *
 *   node skeleton/tools/device-mcp/src/guided.ts <plan.json>
 *
 * 1. Heat reading. With the plan's heat policy `record` (the default, FN-017) it is
 *    logged and shown in the dialog; with `stop` a hot phone blocks the test (FN-013).
 * 2. A dialog at the computer shows the plan; nothing happens without "yes".
 * 3. The page opens on the phone with the plan as a banner. The person presses
 *    "Start AR" themselves: AR never starts behind their back.
 * 4. The recording runs for the planned time; each step appears on the phone.
 *    The heat is read every 30 s; only the `stop` policy ends the test early.
 * 5. AR ends, the banner is removed, and summary.json is written next to the
 *    recording, with the plan, the answers, the heat readings and the samples.
 *
 * Do not edit app or kit source while this runs: the dev server reloads the page (FN-014).
 */
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { dueSteps, parsePlan, stepDurationMs, words } from './plan.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const planPath = process.argv[2];
if (!planPath) {
  console.error('Usage: node skeleton/tools/device-mcp/src/guided.ts <plan.json>');
  process.exit(2);
}
const plan = parsePlan(JSON.parse(readFileSync(planPath, 'utf8')));
const w = words(plan);

const transport = new StdioClientTransport({
  command: process.execPath,
  args: ['--disable-warning=ExperimentalWarning', 'skeleton/tools/device-mcp/src/cli.ts'],
  cwd: root,
  stderr: 'inherit',
});
const client = new Client({ name: 'hauntkit-guided', version: '0.1.0' });
await client.connect(transport);

const t0 = Date.now();
const log = (line: string): void =>
  console.log(`[${((Date.now() - t0) / 1000).toFixed(1).padStart(6)} s] ${line}`);
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

type Part = { type: string; text?: string };
/**
 * Tools that wait for a person or convert files take longer than the MCP client's
 * default request timeout of 60 s (the first T07 run lost its dialog to it).
 */
const SLOW_TOOLS_MS: Readonly<Record<string, number>> = {
  confirm_test: 330_000,
  record_stop: 240_000,
};

async function call(name: string, args: Record<string, unknown> = {}): Promise<string> {
  const timeout = SLOW_TOOLS_MS[name] ?? 60_000;
  const r = (await client.callTool({ name, arguments: args }, undefined, { timeout })) as {
    content: Part[];
    isError?: boolean;
  };
  const out = r.content
    .filter((c) => c.type === 'text')
    .map((c) => c.text ?? '')
    .join('\n');
  if (r.isError) throw new Error(`${name}: ${out}`);
  return out;
}
const js = (expression: string): Promise<string> =>
  call('cdp_eval', { expression, userGesture: true });

async function skinC(): Promise<number | undefined> {
  try {
    const t = JSON.parse(await call('battery_thermal')) as {
      thermal: { temperatures?: { name: string; valueC: number }[] };
    };
    return t.thermal.temperatures?.find((x) => x.name === 'SKIN')?.valueC;
  } catch {
    return undefined;
  }
}

const summary: Record<string, unknown> = { plan, startedAt: new Date().toISOString() };
let sessionDir: string | undefined;
let arStarted = false;
/** A capture was started and not yet stopped. */
let recording = false;
let bannerShown = false;
const heat: { tS: number; skinC: number | undefined }[] = [];

/** Whether the page answers on this computer (the dev server runs). */
async function pageAnswers(url: string): Promise<boolean> {
  try {
    await fetch(url, { signal: AbortSignal.timeout(2000) });
    return true;
  } catch {
    return false;
  }
}

try {
  let before = await skinC();
  if (plan.heat === 'stop') {
    // Wait for a hot phone to cool (nothing happens on it meanwhile), up to coolWaitS.
    const coolUntil = Date.now() + plan.coolWaitS * 1000;
    while (before !== undefined && before > plan.maxSkinC && Date.now() < coolUntil) {
      log(`skin ${before} °C, above ${plan.maxSkinC} °C: waiting for the phone to cool`);
      await sleep(20_000);
      before = await skinC();
    }
  }
  heat.push({ tS: 0, skinC: before });
  log(`skin ${before ?? '?'} °C (mark ${plan.maxSkinC} °C, heat policy: ${plan.heat})`);
  if (plan.heat === 'stop' && (before === undefined || before > plan.maxSkinC)) {
    summary.outcome = 'too-hot-or-unknown';
    throw new Error(`Not started: skin ${before ?? 'unknown'} °C, limit ${plan.maxSkinC} °C.`);
  }
  if (before !== undefined && before > plan.maxSkinC)
    summary.startedHot = `skin ${before} °C above ${plan.maxSkinC} °C; continued (heat policy: record)`;

  // Agents never start dev servers: if the page does not answer, the dialog asks the person.
  const serverDown = !(await pageAnswers(plan.url));
  if (serverDown) log(`the page does not answer: ${plan.url}`);
  const consent = JSON.parse(
    await call('confirm_test', {
      plan,
      serverDown,
      ...(before !== undefined ? { skinC: before } : {}),
    }),
  ) as {
    answer: string;
  };
  summary.consent = consent.answer;
  log(`answer at the computer: ${consent.answer}`);
  if (consent.answer !== 'yes') {
    summary.outcome = 'declined';
    throw new Error(`Not started: the answer was "${consent.answer}".`);
  }
  if (serverDown) {
    const serverUntil = Date.now() + plan.startWithinS * 1000;
    while (!(await pageAnswers(plan.url))) {
      if (Date.now() > serverUntil) {
        summary.outcome = 'no-server';
        throw new Error(`The page did not answer within ${plan.startWithinS} s: ${plan.url}`);
      }
      await sleep(2000);
    }
    log('the page answers');
  }

  log(await call('open_url', { url: plan.url }));
  await call('phone_brief', {
    lang: plan.lang,
    lines: plan.steps.map((s, i) => `${i + 1}. ${s.say}`),
  });
  bannerShown = true;

  // The person starts AR (a user gesture on the phone); the agent only waits.
  const waitStart = Date.now();
  for (;;) {
    let now: { stage: string; platform?: string; failed?: string | null };
    try {
      now = JSON.parse(
        await js(
          `JSON.stringify(window.__hk ? { stage: window.__hk.state().stage, platform: window.__hk.state().platform, failed: (window.__hk.events().filter((e) => e.type === 'session-failed').at(-1) || { data: {} }).data.message || null } : { stage: 'none' })`,
        ),
      ) as typeof now;
    } catch (err) {
      // The USB link can drop for a moment while the person handles the phone (FN-021):
      // keep waiting instead of abandoning a test the person is doing.
      log(`phone not reachable, retrying: ${err instanceof Error ? err.message : String(err)}`);
      if (Date.now() - waitStart > plan.startWithinS * 1000) throw err;
      await sleep(2000);
      continue;
    }
    // A failed AR start falls back to the 3D view, which also reaches "experience" (FN-019).
    if (now.platform === 'preview' && now.stage !== 'intro') {
      summary.outcome = 'ar-failed';
      throw new Error(`AR did not start; the app fell back to the 3D view: ${now.failed ?? '?'}`);
    }
    const stage = now.stage;
    if (stage === 'scanning' || stage === 'experience') break;
    if (Date.now() - waitStart > plan.startWithinS * 1000) {
      summary.outcome = 'not-started-on-phone';
      throw new Error(`Nobody pressed "Start AR" within ${plan.startWithinS} s.`);
    }
    await sleep(2000);
  }
  arStarted = true;
  summary.arStartedAfterS = Math.round((Date.now() - waitStart) / 1000);
  log(`AR started on the phone after ${String(summary.arStartedAfterS)} s`);
  await call('phone_brief', { clear: true });
  bannerShown = false;

  const rec = await call('record_start', {
    label: plan.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 40),
    maxSeconds: Math.min(180, plan.recordSeconds + 15),
    telemetryIntervalMs: 1000,
    mode: plan.capture.mode,
    stillEveryS: plan.capture.everyS,
    bitRateMbps: plan.capture.bitRateMbps,
    ...(plan.capture.size ? { size: plan.capture.size } : {}),
  });
  sessionDir = /into (\S+)\./.exec(rec)?.[1];
  recording = true;
  log(rec);

  // Steps run on the capture's clock: record_start returns seconds after the capture
  // began (it connects to the page first), and stills are stamped from that start (FN-019).
  const clock = /Capture clock: (\d+) ms/.exec(rec)?.[1];
  const recStart = clock ? Number(clock) : Date.now();
  const announced = new Set<number>();
  let lastSample = -Infinity;
  let lastHeat = Date.now();
  let samples = 0;
  for (;;) {
    const elapsedS = (Date.now() - recStart) / 1000;
    if (elapsedS >= plan.recordSeconds) break;
    // A failed page call is logged and the test goes on: one lost sample must not lose the
    // whole capture (FN-019).
    for (const i of dueSteps(plan, elapsedS, announced)) {
      announced.add(i);
      const step = plan.steps[i];
      if (!step) continue;
      try {
        await js(
          `(window.__hk.ctx.ui.notice(() => ${JSON.stringify(step.say)}, {}, ${stepDurationMs(plan, i)}), 'shown')`,
        );
        log(`step ${i + 1}: ${step.say}`);
      } catch (err) {
        log(`step ${i + 1} not shown: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    if (plan.sample && elapsedS - lastSample >= plan.sample.everyS) {
      lastSample = elapsedS;
      try {
        const value = await js(plan.sample.expression);
        samples += 1;
        if (sessionDir)
          appendFileSync(
            join(root, sessionDir, 'samples.jsonl'),
            `${JSON.stringify({ tS: Math.round(elapsedS * 10) / 10, value })}\n`,
          );
        log(`sample: ${value.slice(0, 400)}`);
      } catch (err) {
        log(`sample failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    if (Date.now() - lastHeat >= 30_000) {
      lastHeat = Date.now();
      const c = await skinC();
      heat.push({ tS: Math.round(elapsedS), skinC: c });
      log(`skin ${c ?? '?'} °C`);
      if (c !== undefined && c >= plan.stopSkinC) {
        if (plan.heat === 'stop') {
          summary.stoppedEarly = `skin ${c} °C`;
          log(`stopping early: skin ${c} °C >= ${plan.stopSkinC} °C`);
          break;
        }
        if (summary.heatPassedStopMark === undefined) {
          summary.heatPassedStopMark = { tS: Math.round(elapsedS), skinC: c };
          log(`skin ${c} °C >= ${plan.stopSkinC} °C: recorded, continuing (heat policy: record)`);
        }
      }
    }
    await sleep(500);
  }
  summary.samples = samples;
  recording = false;
  log(await call('record_stop', { cols: 6, rows: 4 }));
  summary.outcome = summary.stoppedEarly ? 'stopped-early' : 'completed';
} catch (err) {
  summary.error = err instanceof Error ? err.message : String(err);
  log(`ERROR ${String(summary.error)}`);
} finally {
  // A capture that was started is always finished, so its frames are kept (FN-019).
  if (recording) {
    try {
      log(await call('record_stop', { cols: 6, rows: 4 }));
    } catch (err) {
      log(`record_stop: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  // Leave the phone as it was: end AR, remove our banner (FN-011, FN-013).
  try {
    if (arStarted) await js('window.__hk.ctx.exit().then(() => "exit")');
    if (bannerShown || arStarted) {
      await call('phone_brief', { lang: plan.lang, lines: [w.done] });
      await sleep(5000);
      await call('phone_brief', { clear: true });
    }
  } catch (err) {
    log(`cleanup: ${err instanceof Error ? err.message : String(err)}`);
  }
  heat.push({ tS: -1, skinC: await skinC() });
  summary.heat = heat;
  summary.endedAt = new Date().toISOString();
  if (sessionDir) {
    writeFileSync(join(root, sessionDir, 'summary.json'), JSON.stringify(summary, null, 1));
    log(`summary: ${sessionDir}/summary.json`);
  } else {
    log(`summary: ${JSON.stringify(summary)}`);
  }
  await client.close();
}
