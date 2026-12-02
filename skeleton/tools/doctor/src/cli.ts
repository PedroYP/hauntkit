#!/usr/bin/env node
/**
 * HauntKit doctor.
 *
 * Usage (from the repository root):
 *   npm run doctor               full report
 *   npm run doctor -- --brief    short summary (used by the SessionStart hook)
 *   npm run doctor -- --json     machine-readable report
 *   npm run doctor -- --strict   exit 1 when a required check fails
 *
 * Runs with plain Node (type stripping), with no dependencies, so it works
 * even before `npm install`.
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectProbe, realHost } from './probe.ts';
import { evaluate, exitCode, formatBrief, formatFull } from './report.ts';

const args = new Set(process.argv.slice(2));
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

const probe = await collectProbe(realHost(), { root, skipPhoneDetails: args.has('--brief') });
const report = evaluate(probe);

if (args.has('--json')) {
  process.stdout.write(`${JSON.stringify({ probe, ...report }, null, 2)}\n`);
} else if (args.has('--brief')) {
  process.stdout.write(`${formatBrief(report)}\n`);
} else {
  process.stdout.write(`${formatFull(report)}\n`);
}
process.exitCode = exitCode(report, args.has('--strict'));
