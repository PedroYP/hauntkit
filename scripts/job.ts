/**
 * Long commands with a reliable end (FN-015).
 *
 *   node scripts/job.ts verify [name] [--fix] [--build] [--e2e | --all]
 *   node scripts/job.ts run <name> -- <script.js|ts> [args...]
 *   node scripts/job.ts status <name>
 *
 * Each job writes .kiro/local/jobs/<name>.log (UTF-8, no colour codes) and
 * .kiro/local/jobs/<name>.json: { status: "running" | "passed" | "failed", steps }.
 * Start it in the background, then read the JSON: no waiting in the terminal.
 * Commands run with this Node and no shell, so PowerShell's encoding and the
 * npm.ps1 execution policy do not get in the way.
 */
import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isNpmStep, parseJobArgs, verifySteps, type Step } from './lib/job.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const jobs = join(root, '.kiro', 'local', 'jobs');
const request = parseJobArgs(process.argv.slice(2));

if (request.kind === 'help') {
  console.error(
    'Usage:\n  node scripts/job.ts verify [name] [--fix] [--build] [--e2e | --all]\n  node scripts/job.ts run <name> -- <script> [args...]\n  node scripts/job.ts status <name>',
  );
  process.exit(2);
}

if (request.kind === 'status') {
  const file = join(jobs, `${request.name}.json`);
  console.log(existsSync(file) ? readFileSync(file, 'utf8') : `{"status":"unknown"}`);
  process.exit(0);
}

const steps: Step[] = request.kind === 'verify' ? verifySteps(request) : [request.step];
mkdirSync(jobs, { recursive: true });
const statusFile = join(jobs, `${request.name}.json`);
const logFile = join(jobs, `${request.name}.log`);
const logStream = createWriteStream(logFile, { encoding: 'utf8' });
const npmCli = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');

interface StepResult {
  name: string;
  exitCode: number | null;
  ms: number;
}
const results: StepResult[] = [];
const startedAt = new Date().toISOString();
const writeStatus = (status: 'running' | 'passed' | 'failed', current?: string): void =>
  writeFileSync(
    statusFile,
    `${JSON.stringify(
      {
        name: request.name,
        status,
        ...(current ? { current } : {}),
        startedAt,
        ...(status === 'running' ? {} : { endedAt: new Date().toISOString() }),
        steps: results,
        log: logFile,
      },
      null,
      1,
    )}\n`,
  );

function runStep(step: Step): Promise<number | null> {
  const script = isNpmStep(step) ? npmCli : join(root, step.script);
  const args = [
    ...(script.endsWith('.ts') ? ['--disable-warning=ExperimentalWarning'] : []),
    script,
    ...step.args,
  ];
  logStream.write(`\n=== ${step.name}: node ${[step.script, ...step.args].join(' ')}\n`);
  return new Promise((done) => {
    const child = spawn(process.execPath, args, {
      cwd: root,
      env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    child.stdout.on('data', (d: Buffer) => logStream.write(d));
    child.stderr.on('data', (d: Buffer) => logStream.write(d));
    child.on('error', (err) => {
      logStream.write(`spawn error: ${err.message}\n`);
      done(null);
    });
    child.on('close', (code) => done(code));
  });
}

writeStatus('running');
let failed = false;
for (const step of steps) {
  writeStatus('running', step.name);
  const t = Date.now();
  const code = await runStep(step);
  results.push({ name: step.name, exitCode: code, ms: Date.now() - t });
  logStream.write(`=== ${step.name}: exit ${String(code)} in ${Date.now() - t} ms\n`);
  if (code !== 0) failed = true;
}
writeStatus(failed ? 'failed' : 'passed');
logStream.end();
console.log(`${request.name}: ${failed ? 'failed' : 'passed'} (${logFile})`);
process.exitCode = failed ? 1 : 0;
