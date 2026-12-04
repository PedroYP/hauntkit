/**
 * A free recording for a demo: no plan, no banner, no notices on the phone.
 *
 *   node skeleton/tools/device-mcp/src/free.ts "<title>" <url> [waitS]
 *
 * A dialog at the computer asks first; "yes" opens the page in Chrome on the phone and starts\n * recording its screen at once.
 * It stops when the person leaves the app: Chrome is no longer in front, or the AR session
 * ended (back at the start screen, or the page left for the menu). The phone records in
 * 180 s pieces back to back (screenrecord's limit), joined into one video afterwards.
 * Do not edit app or kit source while this runs: the dev server reloads the page (FN-014).
 */
import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildOpenUrl,
  DEVTOOLS_PORT,
  DEVTOOLS_SOCKET,
  isChromeForeground,
  localPort,
  parseFocus,
  withSerial,
} from './adb.ts';
import { connectToPage, type CdpSession } from './cdp.ts';
import { askAtComputer } from './consent.ts';
import { adb, defaultSerial, run, spawnTool, tool } from './run.ts';
import { ensureSessionDir } from './session.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const title = process.argv[2] ?? 'Demo';
const url = process.argv[3] ?? 'http://localhost:5180/index.html';
const waitS = Number(process.argv[4] ?? 600);
const BIT_RATE = 8_000_000;
const SIZE = '720x1600';
const PIECE_S = 180;
const DIR_ON_PHONE = '/sdcard/Movies';
const STOP_FLAG = `${DIR_ON_PHONE}/hk-free-stop`;

const t0 = Date.now();
const log = (line: string): void =>
  console.log(`[${((Date.now() - t0) / 1000).toFixed(1).padStart(6)} s] ${line}`);
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

const serial = await defaultSerial();
const answer = await askAtComputer(
  title,
  'Al pulsar Sí empieza a grabar la pantalla del teléfono, sin mensajes. Termina cuando salgas de la app (Salir de la AR, el menú o el botón de inicio).',
  waitS,
);
log(`answer: ${answer}`);
if (answer !== 'yes') process.exit(0);

// The page first, so the recording starts on it.
const port = localPort(url);
if (port !== undefined) await adb(serial, ['reverse', `tcp:${port}`, `tcp:${port}`]);
const opened = await adb(serial, ['shell', buildOpenUrl(url)], 30_000);
log(`opened ${url}: ${opened.code === 0 ? 'ok' : opened.stderr.trim()}`);
await sleep(1500);

const dir = ensureSessionDir(root, title);
const stamp = Date.now();
const piece = (i: number): string => `${DIR_ON_PHONE}/hk-free-${stamp}-${i}.mp4`;
// Pieces back to back on the phone until the stop flag appears.
const loop = [
  `rm -f ${STOP_FLAG}`,
  'i=0',
  `while [ ! -f ${STOP_FLAG} ]; do i=$((i+1)); screenrecord --time-limit ${PIECE_S} --bit-rate ${BIT_RATE} --size ${SIZE} ${DIR_ON_PHONE}/hk-free-${stamp}-$i.mp4; done`,
].join('; ');
const child = spawnTool(tool('adb'), withSerial(serial, ['shell', loop]));
log(`recording into ${dir}`);

// Watch for the person leaving the app.
let cdp: CdpSession | undefined;
try {
  await run(tool('adb'), withSerial(serial, ['forward', `tcp:${DEVTOOLS_PORT}`, DEVTOOLS_SOCKET]));
  cdp = (await connectToPage(DEVTOOLS_PORT, 'localhost')).session;
} catch {
  cdp = undefined;
}
let seenAr = false;
let away = 0;
for (;;) {
  await sleep(2000);
  const focus = parseFocus((await adb(serial, ['shell', 'dumpsys', 'window'])).stdout);
  away = isChromeForeground(focus) ? 0 : away + 1;
  // Three readings in a row (6 s): a passing notification shade does not end it.
  if (away >= 3) {
    log(`left Chrome: ${focus?.window ?? 'unknown'}`);
    break;
  }
  if (cdp) {
    try {
      const stage = String(
        await cdp.evaluate(`window.__hk ? window.__hk.state().stage : 'gone'`, { timeoutMs: 2000 }),
      );
      if (stage === 'scanning' || stage === 'experience') seenAr = true;
      if (seenAr && (stage === 'intro' || stage === 'gone')) {
        log(`left the AR (${stage})`);
        break;
      }
    } catch {
      // The page went away (the menu) or the link dropped for a moment.
      if (seenAr) {
        log('the AR page is gone');
        break;
      }
    }
  }
}
cdp?.close();

await adb(serial, ['shell', `touch ${STOP_FLAG}`]);
await adb(serial, ['shell', 'pkill', '-INT', 'screenrecord']);
await new Promise<void>((done) => {
  if (child.exitCode !== null) return done();
  const timer = setTimeout(done, 15_000);
  child.once('exit', () => {
    clearTimeout(timer);
    done();
  });
});
await sleep(1000);

const listed = (await adb(serial, ['shell', `ls ${DIR_ON_PHONE}/hk-free-${stamp}-*.mp4`])).stdout
  .split(/\s+/)
  .filter((f) => f.endsWith('.mp4'))
  .sort((a, b) => Number(/-(\d+)\.mp4$/.exec(a)?.[1]) - Number(/-(\d+)\.mp4$/.exec(b)?.[1]));
const parts: string[] = [];
for (const [i, f] of listed.entries()) {
  const local = join(dir, `part-${i + 1}.mp4`);
  const pulled = await run(tool('adb'), withSerial(serial, ['pull', f, local]), 180_000);
  if (pulled.code !== 0) {
    log(`could not pull ${f}: ${pulled.stderr.trim()} (it stays on the phone)`);
    continue;
  }
  // The phone's copy goes only once this computer has it (FN-023).
  await adb(serial, ['shell', 'rm', '-f', f]);
  parts.push(local);
}
await adb(serial, ['shell', `rm -f ${STOP_FLAG}`]);
log(`pieces: ${parts.length} (${piece(1)} …)`);

if (parts.length > 1) {
  const list = join(dir, 'parts.txt');
  writeFileSync(list, parts.map((p) => `file '${p.replaceAll('\\', '/')}'`).join('\n'));
  const joined = await run(
    tool('ffmpeg'),
    ['-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', join(dir, 'recording.mp4')],
    300_000,
  );
  log(
    joined.code === 0
      ? 'joined: recording.mp4'
      : `join failed, parts kept: ${joined.stderr.slice(-300)}`,
  );
} else if (parts.length === 1) {
  log('one piece: part-1.mp4');
}
log(`done: ${dir}`);
// Open handles (the adb shell, the DevTools socket) must not keep the process alive.
process.exit(0);
