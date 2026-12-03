/**
 * HauntKit device MCP server: what the agent needs to see the phone.
 * Tools are thin: argument building, parsing and layout rules live in pure,
 * tested modules (adb.ts, ffmpeg.ts, cdp.ts, session.ts).
 */
import type { ChildProcess } from 'node:child_process';
import { appendFileSync, readFileSync, rmSync, statfsSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  buildOpenUrl,
  DEVTOOLS_PORT,
  DEVTOOLS_SOCKET,
  filterLog,
  isChromeForeground,
  localPort,
  parseBattery,
  parseFocus,
  parseThermal,
  THERMAL_STATUS_NAMES,
  withSerial,
  type Focus,
} from './adb.ts';
import { connectToPage, type CdpSession } from './cdp.ts';
import { askAtComputer } from './consent.ts';
import { briefText, parsePlan, planSchema, words } from './plan.ts';
import { contactSheetArgs, defaultFontFile, parseDuration, sheetLayout } from './ffmpeg.ts';
import {
  adb,
  defaultSerial,
  devices,
  ffprobePath,
  run,
  runBinary,
  spawnTool,
  tool,
} from './run.ts';
import { ensureSessionDir } from './session.ts';
import { parseRawScreencap, pickStills, stillSheetArgs, stillTileArgs } from './stills.ts';

type Content = { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string };
const text = (t: string): Content => ({ type: 'text', text: t });
const image = (data: Buffer, mimeType: string): Content => ({
  type: 'image',
  data: data.toString('base64'),
  mimeType,
});
const ok = (...content: Content[]) => ({ content });
const fail = (message: string) => ({ content: [text(message)], isError: true });

const DEFAULT_FILTER = 'localhost';
const MAX_RECORD_S = 180;

/** Free bytes on the drive that holds `dir`, or undefined when the platform cannot say. */
function freeSpace(dir: string): number | undefined {
  try {
    const s = statfsSync(dir);
    return Number(s.bavail) * Number(s.bsize);
  } catch {
    return undefined;
  }
}
export interface ServerOptions {
  /** Repository root: session folders go to <root>/sessions/. */
  root: string;
}

interface Recording {
  serial: string;
  /** `video`: screenrecord; `stills`: a raw screencap every few seconds (no video encoder, FN-016). */
  mode: 'video' | 'stills';
  child: ChildProcess | undefined;
  stillTimer: ReturnType<typeof setInterval> | undefined;
  stills: { file: string; tS: number }[];
  devicePath: string;
  dir: string;
  label: string;
  startedAtMs: number;
  telemetryTimer: ReturnType<typeof setInterval>;
  telemetrySamples: number;
  focusChanges: string[];
  cdp: CdpSession | undefined;
}

async function focusOf(serial: string): Promise<Focus | undefined> {
  return parseFocus((await adb(serial, ['shell', 'dumpsys', 'window'], 10_000)).stdout);
}

async function forwardDevtools(serial: string): Promise<void> {
  await adb(serial, ['forward', `tcp:${DEVTOOLS_PORT}`, DEVTOOLS_SOCKET]);
}

/**
 * Open DevTools sessions, reused between calls. Setting one up (adb forward, tab
 * list, WebSocket) took about 4 s per call (FN-008), which delayed every step of a
 * guided test by as much (FN-017). A session idle for 30 s is closed.
 */
const pages = new Map<string, { session: CdpSession; lastUsedMs: number }>();
const PAGE_IDLE_MS = 30_000;
setInterval(() => {
  const now = Date.now();
  for (const [key, p] of pages) {
    if (now - p.lastUsedMs < PAGE_IDLE_MS) continue;
    p.session.close();
    pages.delete(key);
  }
}, 10_000).unref();

async function withPage<T>(
  serial: string,
  filter: string,
  fn: (s: CdpSession) => Promise<T>,
): Promise<T> {
  const key = `${serial}|${filter}`;
  let page = pages.get(key);
  if (page && !page.session.isOpen()) {
    pages.delete(key);
    page = undefined;
  }
  if (!page) {
    await forwardDevtools(serial);
    const { session } = await connectToPage(DEVTOOLS_PORT, filter);
    page = { session, lastUsedMs: Date.now() };
    pages.set(key, page);
  }
  try {
    const value = await fn(page.session);
    page.lastUsedMs = Date.now();
    return value;
  } catch (err) {
    // A failed call may mean a closed or replaced tab: connect again next time.
    page.session.close();
    pages.delete(key);
    throw err;
  }
}

const VIEWER_SNAPSHOT = (events: number): string => `(() => {
  const hk = window.__hk;
  if (!hk) return JSON.stringify({ error: 'window.__hk is missing: is this a development build of a HauntKit app?' });
  return JSON.stringify({
    state: hk.state(),
    telemetry: hk.telemetry ? hk.telemetry() : null,
    events: hk.events().slice(-${events}).map((e) => [e.t, e.type, e.data]),
  });
})()`;

const TELEMETRY_SAMPLE = `JSON.stringify(window.__hk && window.__hk.telemetry ? window.__hk.telemetry() : (window.__hk ? window.__hk.state() : null))`;

/** Shows (or removes, with null) a banner at the top of the page; not visible inside AR. */
export const BRIEF_BANNER = (lines: readonly string[] | null): string => `(() => {
  const id = 'hk-test-brief';
  const old = document.getElementById(id);
  if (old) old.remove();
  const lines = ${JSON.stringify(lines)};
  if (!lines) return 'cleared';
  const el = document.createElement('div');
  el.id = id;
  el.setAttribute('role', 'status');
  el.style.cssText = 'position:fixed;left:8px;right:8px;top:8px;z-index:2147483646;padding:12px 14px;border-radius:12px;background:rgba(14,14,22,0.94);color:#f4f1ea;font:15px/1.4 system-ui,sans-serif;box-shadow:0 0 0 2px #ff7a1a;pointer-events:none;white-space:pre-line';
  el.textContent = lines.join('\\n');
  document.body.appendChild(el);
  return 'shown';
})()`;

export async function makeContactSheet(
  video: string,
  output: string,
  opts: { cols: number; rows: number; startS?: number; endS?: number },
): Promise<{ output: string; times: number[]; durationS: number }> {
  const probe = await run(ffprobePath(), [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'default=nw=1:nk=1',
    video,
  ]);
  const durationS = parseDuration(probe.stdout);
  if (durationS === undefined)
    throw new Error(`Could not read the video duration: ${probe.stderr.trim()}`);
  const layout = sheetLayout({ durationS, ...opts });
  const fontFile = defaultFontFile(process.platform, process.env);
  const r = await run(
    tool('ffmpeg'),
    contactSheetArgs({
      layout,
      cols: opts.cols,
      rows: opts.rows,
      video,
      output,
      ...(fontFile ? { fontFile } : {}),
    }),
    120_000,
  );
  if (r.code !== 0) throw new Error(`ffmpeg failed: ${r.stderr.trim().slice(0, 800)}`);
  return { output, times: layout.times, durationS };
}

/**
 * Converts the raw stills of a recording into 540 px JPEGs, tiles an even
 * selection of them with their times, and deletes the raw dumps.
 */
async function makeStillSheet(
  rec: Recording,
  cols: number,
  rows: number,
): Promise<{ output: string; times: number[] }> {
  const ffmpeg = tool('ffmpeg');
  const fontFile = defaultFontFile(process.platform, process.env);
  const picked = new Set(pickStills(rec.stills.length, cols * rows));
  const times: number[] = [];
  const tiles: string[] = [];
  for (const [i, still] of rec.stills.entries()) {
    const frame = parseRawScreencap(readFileSync(still.file));
    if (frame) {
      await run(
        ffmpeg,
        stillTileArgs({ raw: still.file, frame, output: still.file.replace(/\.raw$/, '.jpg') }),
        60_000,
      );
      if (picked.has(i)) {
        const tile = join(rec.dir, `tile-${String(tiles.length).padStart(3, '0')}.jpg`);
        const r = await run(
          ffmpeg,
          stillTileArgs({
            raw: still.file,
            frame,
            output: tile,
            cols,
            label: `${still.tS.toFixed(1)} s`,
            ...(fontFile ? { fontFile } : {}),
          }),
          60_000,
        );
        if (r.code === 0) {
          tiles.push(tile);
          times.push(still.tS);
        }
      }
    }
    rmSync(still.file, { force: true });
  }
  if (tiles.length === 0) throw new Error('No still could be read from the phone.');
  const output = join(rec.dir, 'contact-sheet.jpg');
  // No empty rows: a short test gives a short sheet.
  const usedRows = Math.min(rows, Math.ceil(tiles.length / cols));
  const r = await run(
    ffmpeg,
    stillSheetArgs({ pattern: join(rec.dir, 'tile-%03d.jpg'), cols, rows: usedRows, output }),
    60_000,
  );
  for (const t of tiles) rmSync(t, { force: true });
  if (r.code !== 0) throw new Error(`ffmpeg failed: ${r.stderr.trim().slice(0, 800)}`);
  return { output, times };
}

export function createServer(options: ServerOptions): McpServer {
  const server = new McpServer({ name: 'hauntkit-device', version: '0.1.0' });
  let recording: Recording | undefined;
  const rel = (p: string): string => relative(options.root, p).split('\\').join('/');

  server.registerTool(
    'list_devices',
    {
      description: 'List Android devices connected over USB with their state and model.',
      inputSchema: {},
    },
    async () => ok(text(JSON.stringify(await devices(), null, 1))),
  );

  server.registerTool(
    'confirm_test',
    {
      description:
        'Ask the person at the computer, with a dialog on top of every window, before a phone test. Call it before open_url or record_start. The plan says what is tested, how long the recording is and what the person does at each step; nothing should happen on the phone if the answer is not "yes".',
      inputSchema: {
        plan: planSchema,
        serverDown: z.boolean().optional(),
        skinC: z.number().optional(),
      },
    },
    async ({ plan, serverDown, skinC }) => {
      const checked = parsePlan(plan);
      const brief = briefText(checked, {
        ...(serverDown ? { serverDown } : {}),
        ...(skinC !== undefined ? { skinC } : {}),
      });
      const answer = await askAtComputer(`HauntKit · ${checked.title}`, brief, 300);
      return ok(text(JSON.stringify({ answer, brief }, null, 1)));
    },
  );

  server.registerTool(
    'phone_brief',
    {
      description:
        'Show the test plan as a banner at the top of the app page on the phone (outside AR), or remove it with clear. Remove it when the test ends.',
      inputSchema: {
        lines: z.array(z.string().max(120)).max(14).optional(),
        clear: z.boolean().optional(),
        lang: z.enum(['es', 'en']).optional(),
        urlFilter: z.string().optional(),
        serial: z.string().optional(),
      },
    },
    async ({ lines, clear, lang, urlFilter, serial }) => {
      const s = serial ?? (await defaultSerial());
      const content = clear ? null : [words({ lang: lang ?? 'es' }).banner, ...(lines ?? [])];
      const value = await withPage(s, urlFilter ?? DEFAULT_FILTER, (page) =>
        page.evaluate(BRIEF_BANNER(content)),
      );
      return ok(text(String(value)));
    },
  );

  server.registerTool(
    'reverse_ports',
    {
      description:
        'Make dev servers on this computer reachable from the phone as http://localhost:<port> (adb reverse).',
      inputSchema: {
        ports: z.array(z.number().int().min(1).max(65535)).min(1),
        serial: z.string().optional(),
      },
    },
    async ({ ports, serial }) => {
      const s = serial ?? (await defaultSerial());
      for (const p of ports) await adb(s, ['reverse', `tcp:${p}`, `tcp:${p}`]);
      return ok(
        text(
          `Reversed ${ports.join(', ')} on ${s}.\n${(await adb(s, ['reverse', '--list'])).stdout.trim()}`,
        ),
      );
    },
  );

  server.registerTool(
    'open_url',
    {
      description:
        'Open a URL in Chrome on the phone (localhost ports are reversed automatically). Checks that the page loaded and reloads once if it did not.',
      inputSchema: {
        url: z.string(),
        serial: z.string().optional(),
        waitMs: z.number().int().min(0).max(30_000).optional(),
      },
    },
    async ({ url, serial, waitMs }) => {
      const s = serial ?? (await defaultSerial());
      const command = buildOpenUrl(url);
      const port = localPort(url);
      if (port) await adb(s, ['reverse', `tcp:${port}`, `tcp:${port}`]);
      await adb(s, ['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP']);
      const started = await adb(s, ['shell', command], 20_000);
      await new Promise((r) => setTimeout(r, waitMs ?? 4000));
      let status: string;
      try {
        const host = new URL(url).host;
        status = await withPage(s, host, async (page) => {
          const ready = String(
            await page.evaluate(`document.readyState + '|' + (typeof window.__hk)`, {
              timeoutMs: 4000,
            }),
          );
          if (ready.startsWith('complete') && !ready.endsWith('undefined'))
            return `loaded (${ready})`;
          await page.send('Page.reload', { ignoreCache: true });
          await new Promise((r) => setTimeout(r, 3000));
          return `reloaded once (was ${ready})`;
        });
      } catch (err) {
        status = `not checked: ${(err as Error).message}`;
      }
      const focus = await focusOf(s);
      return ok(
        text(`${started.stdout.trim()}\nPage: ${status}\nFocus: ${focus?.window ?? 'unknown'}`),
      );
    },
  );

  server.registerTool(
    'viewer_state',
    {
      description:
        'Read the HauntKit viewer on the phone: state, telemetry (fps, loop cost, tracking) and the last events.',
      inputSchema: {
        urlFilter: z.string().optional(),
        events: z.number().int().min(0).max(400).optional(),
        serial: z.string().optional(),
      },
    },
    async ({ urlFilter, events, serial }) => {
      const s = serial ?? (await defaultSerial());
      const value = await withPage(s, urlFilter ?? DEFAULT_FILTER, (page) =>
        page.evaluate(VIEWER_SNAPSHOT(events ?? 30)),
      );
      return ok(text(String(value)));
    },
  );

  server.registerTool(
    'cdp_eval',
    {
      description:
        'Evaluate JavaScript in the app page on the phone and return the JSON value. Set userGesture to press buttons that need a user gesture (Start AR). Taps in the AR scene cannot be simulated: use window.__hk.place() or ask the person.',
      inputSchema: {
        expression: z.string(),
        userGesture: z.boolean().optional(),
        urlFilter: z.string().optional(),
        timeoutMs: z.number().int().min(100).max(60_000).optional(),
        serial: z.string().optional(),
      },
    },
    async ({ expression, userGesture, urlFilter, timeoutMs, serial }) => {
      const s = serial ?? (await defaultSerial());
      const value = await withPage(s, urlFilter ?? DEFAULT_FILTER, (page) =>
        page.evaluate(expression, {
          ...(userGesture !== undefined ? { userGesture } : {}),
          ...(timeoutMs ? { timeoutMs } : {}),
        }),
      );
      const out = typeof value === 'string' ? value : JSON.stringify(value, null, 1);
      return ok(text((out ?? 'undefined').slice(0, 20_000)));
    },
  );

  server.registerTool(
    'screenshot',
    {
      description:
        'Capture the phone. mode "page" captures only the web page over CDP (cannot include other apps). mode "screen" captures the whole screen and refuses unless Chrome is in front (or force is true). The image is saved in the session folder and returned.',
      inputSchema: {
        mode: z.enum(['page', 'screen']).optional(),
        label: z.string().optional(),
        force: z.boolean().optional(),
        urlFilter: z.string().optional(),
        serial: z.string().optional(),
      },
    },
    async ({ mode, label, force, urlFilter, serial }) => {
      const s = serial ?? (await defaultSerial());
      const dir = ensureSessionDir(options.root, label ?? 'screenshot');
      if ((mode ?? 'screen') === 'page') {
        const data = await withPage(s, urlFilter ?? DEFAULT_FILTER, async (page) => {
          const r = (await page.send('Page.captureScreenshot', {
            format: 'jpeg',
            quality: 80,
          })) as { data?: string };
          return Buffer.from(r.data ?? '', 'base64');
        });
        const file = join(dir, 'page.jpg');
        writeFileSync(file, data);
        return ok(text(`Saved ${rel(file)}`), image(data, 'image/jpeg'));
      }
      const focus = await focusOf(s);
      if (!isChromeForeground(focus) && !force) {
        return fail(
          `Not captured: "${focus?.window ?? 'unknown'}" is in front, not Chrome. Ask the person, or pass force: true.`,
        );
      }
      const data = await runBinary(
        tool('adb'),
        withSerial(s, ['exec-out', 'screencap', '-p']),
        20_000,
      );
      const file = join(dir, 'screen.png');
      writeFileSync(file, data);
      return ok(
        text(`Saved ${rel(file)} (focus: ${focus?.window ?? 'unknown'})`),
        image(data, 'image/png'),
      );
    },
  );

  server.registerTool(
    'record_start',
    {
      description:
        'Start recording the phone screen (max 180 s) while sampling viewer telemetry over CDP. Start it after the AR session has begun. Stop with record_stop. The default video keeps every frame the phone draws, so subtle movement shows; mode "stills" takes a raw screenshot every stillEveryS seconds instead (no video encoder, but motion is lost).',
      inputSchema: {
        label: z.string(),
        maxSeconds: z.number().int().min(5).max(MAX_RECORD_S).optional(),
        telemetryIntervalMs: z.number().int().min(250).max(10_000).optional(),
        mode: z.enum(['video', 'stills']).optional(),
        stillEveryS: z.number().min(1).max(30).optional(),
        /** Video only. Default 10 Mbps: at 4 Mbps small moves of the content blurred. */
        bitRateMbps: z.number().min(2).max(20).optional(),
        /** Video only, `WIDTHxHEIGHT` (for example `720x1600`): less load on the phone's encoder. */
        size: z
          .string()
          .regex(/^\d{3,4}x\d{3,4}$/)
          .optional(),
        urlFilter: z.string().optional(),
        force: z.boolean().optional(),
        serial: z.string().optional(),
      },
    },
    async ({
      label,
      maxSeconds,
      telemetryIntervalMs,
      mode,
      stillEveryS,
      bitRateMbps,
      size,
      urlFilter,
      force,
      serial,
    }) => {
      if (recording)
        return fail(`A recording is already running (${recording.label}). Call record_stop first.`);
      const s = serial ?? (await defaultSerial());
      const focus = await focusOf(s);
      if (!isChromeForeground(focus) && !force) {
        return fail(
          `Not started: "${focus?.window ?? 'unknown'}" is in front, not Chrome. Ask the person, or pass force: true.`,
        );
      }
      const dir = ensureSessionDir(options.root, label);
      const devicePath = `/sdcard/Movies/hk-${Date.now()}.mp4`;
      const seconds = maxSeconds ?? 150;
      const captureMode = mode ?? 'video';
      // A video needs room on this computer: on 2026-12-03 the disk filled during the pull
      // and the video's end was lost (FN-023). Ask for three times its expected size.
      if (captureMode === 'video') {
        const needBytes = 3 * (((bitRateMbps ?? 10) * 1e6) / 8) * seconds;
        const freeBytes = freeSpace(dir);
        if (freeBytes !== undefined && freeBytes < needBytes)
          return fail(
            `Not started: ${(freeBytes / 1e9).toFixed(2)} GB free on this computer, ${(needBytes / 1e9).toFixed(2)} GB wanted for a ${seconds} s video. Free space, lower bitRateMbps or size, or use mode "stills".`,
          );
      }
      // Connect to the page before the capture starts: connecting takes seconds, and the
      // capture's clock (the stills' times) must start when the call returns (FN-019).
      let cdp: CdpSession | undefined;
      try {
        await forwardDevtools(s);
        cdp = (await connectToPage(DEVTOOLS_PORT, urlFilter ?? DEFAULT_FILTER)).session;
      } catch {
        cdp = undefined;
      }
      const child =
        captureMode === 'video'
          ? spawnTool(
              tool('adb'),
              withSerial(s, [
                'shell',
                'screenrecord',
                '--time-limit',
                String(seconds),
                '--bit-rate',
                String(Math.round((bitRateMbps ?? 10) * 1_000_000)),
                ...(size ? ['--size', size] : []),
                devicePath,
              ]),
            )
          : undefined;
      const startedAtMs = Date.now();
      const telemetryFile = join(dir, 'telemetry.jsonl');
      const stills: Recording['stills'] = [];
      let stillTimer: ReturnType<typeof setInterval> | undefined;
      if (captureMode === 'stills') {
        let busy = false;
        const everyMs = Math.round((stillEveryS ?? 3) * 1000);
        const capture = (): void => {
          const tS = (Date.now() - startedAtMs) / 1000;
          if (busy || tS > seconds) return;
          busy = true;
          const file = join(dir, `still-${String(stills.length).padStart(3, '0')}.raw`);
          // Without -p the phone does not compress a PNG: it only copies the frame buffer.
          runBinary(tool('adb'), withSerial(s, ['exec-out', 'screencap']), 15_000)
            .then((data) => {
              writeFileSync(file, data);
              stills.push({ file, tS: Math.round(tS * 10) / 10 });
            })
            .catch(() => undefined)
            .finally(() => {
              busy = false;
            });
        };
        capture();
        stillTimer = setInterval(capture, everyMs);
      }
      const rec: Recording = {
        serial: s,
        mode: captureMode,
        child,
        stillTimer,
        stills,
        devicePath,
        dir,
        label,
        startedAtMs,
        telemetrySamples: 0,
        focusChanges: [],
        cdp,
        telemetryTimer: setInterval(() => undefined, 1 << 30),
      };
      clearInterval(rec.telemetryTimer);
      let lastFocus = focus?.window ?? 'unknown';
      let tick = 0;
      rec.telemetryTimer = setInterval(() => {
        tick += 1;
        const tS = (Date.now() - startedAtMs) / 1000;
        void (async () => {
          const sample: Record<string, unknown> = { tS: Math.round(tS * 10) / 10 };
          if (rec.cdp) {
            try {
              sample.viewer = JSON.parse(
                String(await rec.cdp.evaluate(TELEMETRY_SAMPLE, { timeoutMs: 2000 })),
              );
            } catch (err) {
              sample.viewerError = (err as Error).message;
            }
          }
          if (tick % 3 === 0) {
            const f = (await focusOf(s))?.window ?? 'unknown';
            sample.focus = f;
            if (f !== lastFocus) rec.focusChanges.push(`${sample.tS}s: ${f}`);
            lastFocus = f;
          }
          appendFileSync(telemetryFile, `${JSON.stringify(sample)}\n`);
          rec.telemetrySamples += 1;
        })();
      }, telemetryIntervalMs ?? 1000);
      recording = rec;
      return ok(
        text(
          `Recording "${label}" (${captureMode === 'video' ? 'video' : `a still every ${stillEveryS ?? 3} s`}) for up to ${seconds} s into ${rel(dir)}. Telemetry: ${rec.cdp ? 'on' : 'off (no matching tab)'}. Capture clock: ${startedAtMs} ms.`,
        ),
      );
    },
  );

  server.registerTool(
    'record_stop',
    {
      description:
        'Stop the recording, pull the video, write telemetry and return a contact sheet of the whole recording.',
      inputSchema: {
        cols: z.number().int().min(1).max(8).optional(),
        rows: z.number().int().min(1).max(6).optional(),
      },
    },
    async ({ cols, rows }) => {
      const rec = recording;
      if (!rec) return fail('No recording is running.');
      recording = undefined;
      clearInterval(rec.telemetryTimer);
      if (rec.mode === 'stills') {
        if (rec.stillTimer) clearInterval(rec.stillTimer);
        rec.cdp?.close();
        // A capture may still be on its way.
        await new Promise((r) => setTimeout(r, 1500));
        const sheet = await makeStillSheet(rec, cols ?? 6, rows ?? 4);
        return ok(
          text(
            [
              `Stills: ${rec.stills.length} in ${rel(rec.dir)} (JPEG, 540 px wide)`,
              `Telemetry: ${rec.telemetrySamples} samples in ${rel(join(rec.dir, 'telemetry.jsonl'))}`,
              `Contact sheet: ${rel(sheet.output)}, tiles at ${sheet.times.map((t) => `${t.toFixed(1)}s`).join(', ')}`,
              rec.focusChanges.length > 0
                ? `Focus changed: ${rec.focusChanges.join('; ')}`
                : 'Chrome stayed in front.',
            ].join('\n'),
          ),
          image(readFileSync(sheet.output), 'image/jpeg'),
        );
      }
      await adb(rec.serial, ['shell', 'pkill', '-INT', 'screenrecord']);
      await new Promise<void>((resolve) => {
        const child = rec.child;
        if (!child || child.exitCode !== null) return resolve();
        const timer = setTimeout(resolve, 10_000);
        child.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
      rec.cdp?.close();
      await new Promise((r) => setTimeout(r, 800));
      const video = join(rec.dir, 'recording.mp4');
      const pulled = await run(
        tool('adb'),
        withSerial(rec.serial, ['pull', rec.devicePath, video]),
        120_000,
      );
      // The phone's copy goes only once this computer has the whole file (FN-023).
      if (pulled.code !== 0)
        return fail(
          `Could not pull the video: ${pulled.stderr.trim()}. It stays on the phone at ${rec.devicePath}; pull it with adb when there is room.`,
        );
      await adb(rec.serial, ['shell', 'rm', '-f', rec.devicePath]);
      const sheet = await makeContactSheet(video, join(rec.dir, 'contact-sheet.jpg'), {
        cols: cols ?? 6,
        rows: rows ?? 3,
      });
      const summary = [
        `Video: ${rel(video)} (${sheet.durationS.toFixed(1)} s)`,
        `Telemetry: ${rec.telemetrySamples} samples in ${rel(join(rec.dir, 'telemetry.jsonl'))}`,
        `Contact sheet: ${rel(sheet.output)}, tiles at ${sheet.times.map((t) => `${t.toFixed(1)}s`).join(', ')}`,
        rec.focusChanges.length > 0
          ? `Focus changed: ${rec.focusChanges.join('; ')}`
          : 'Chrome stayed in front.',
        'Use contact_sheet with startS/endS to zoom into a moment.',
      ].join('\n');
      return ok(text(summary), image(readFileSync(sheet.output), 'image/jpeg'));
    },
  );

  server.registerTool(
    'contact_sheet',
    {
      description:
        'Build a contact sheet (time-stamped grid of frames) from a video, optionally for a time range.',
      inputSchema: {
        video: z.string(),
        cols: z.number().int().min(1).max(8).optional(),
        rows: z.number().int().min(1).max(6).optional(),
        startS: z.number().min(0).optional(),
        endS: z.number().min(0).optional(),
      },
    },
    async ({ video, cols, rows, startS, endS }) => {
      const path = join(options.root, video);
      const suffix =
        startS !== undefined || endS !== undefined ? `-${startS ?? 0}-${endS ?? 'end'}` : '';
      const output = path.replace(/\.[a-z0-9]+$/i, `${suffix}-sheet.jpg`);
      const sheet = await makeContactSheet(path, output, {
        cols: cols ?? 6,
        rows: rows ?? 3,
        ...(startS !== undefined ? { startS } : {}),
        ...(endS !== undefined ? { endS } : {}),
      });
      return ok(
        text(
          `Contact sheet ${rel(output)}; tiles at ${sheet.times.map((t) => `${t.toFixed(1)}s`).join(', ')}`,
        ),
        image(readFileSync(output), 'image/jpeg'),
      );
    },
  );

  server.registerTool(
    'logcat',
    {
      description: 'Recent Android log lines, filtered (default: Chrome, ARCore and crashes).',
      inputSchema: {
        lines: z.number().int().min(10).max(2000).optional(),
        filter: z.string().optional(),
        serial: z.string().optional(),
      },
    },
    async ({ lines, filter, serial }) => {
      const s = serial ?? (await defaultSerial());
      const r = await adb(s, ['logcat', '-d', '-t', '5000'], 30_000);
      const re = new RegExp(filter ?? 'chromium|ARCore|arcore|WebXR|AndroidRuntime|FATAL', 'i');
      return ok(text(filterLog(r.stdout, re, lines ?? 200).join('\n') || '(no matching lines)'));
    },
  );

  server.registerTool(
    'battery_thermal',
    {
      description:
        'Battery level, charging, battery temperature and Android thermal status (sessions above ~50 °C skin get slow).',
      inputSchema: { serial: z.string().optional() },
    },
    async ({ serial }) => {
      const s = serial ?? (await defaultSerial());
      const battery = parseBattery((await adb(s, ['shell', 'dumpsys', 'battery'])).stdout);
      const thermal = parseThermal((await adb(s, ['shell', 'dumpsys', 'thermalservice'])).stdout);
      const statusName =
        thermal.status !== undefined ? THERMAL_STATUS_NAMES[thermal.status] : undefined;
      return ok(text(JSON.stringify({ battery, thermal: { ...thermal, statusName } }, null, 1)));
    },
  );

  return server;
}
