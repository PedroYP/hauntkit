/**
 * Phone-test milestones.
 *   node scripts/milestone.ts mark "<title>" "<step 1>" "<step 2>" ... [--url <url>]
 *   node scripts/milestone.ts confirm   (Stop hook confirmCommand: prints the prompt JSON)
 *   node scripts/milestone.ts consume   (Stop hook command: prints the route and clears the flag)
 *   node scripts/milestone.ts status
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  confirmDecision,
  consumeMessage,
  parseMilestone,
  type Milestone,
} from './lib/milestone.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const flag = join(root, '.kiro', 'local', 'milestone.json');
const read = (): Milestone | undefined =>
  parseMilestone(existsSync(flag) ? readFileSync(flag, 'utf8') : undefined);
const write = (m: Milestone): void => {
  mkdirSync(dirname(flag), { recursive: true });
  writeFileSync(flag, `${JSON.stringify(m, null, 2)}\n`);
};

const [command, ...rest] = process.argv.slice(2);
switch (command) {
  case 'mark': {
    const urlIndex = rest.indexOf('--url');
    const url = urlIndex >= 0 ? rest[urlIndex + 1] : undefined;
    const args = urlIndex >= 0 ? rest.filter((_, i) => i !== urlIndex && i !== urlIndex + 1) : rest;
    const [title, ...route] = args;
    if (!title || route.length === 0) {
      console.error('Usage: milestone.ts mark "<title>" "<step>" ... [--url <url>]');
      process.exit(2);
    }
    write({ title, route, ...(url ? { url } : {}), createdAt: new Date().toISOString() });
    console.log(
      `Milestone marked: ${title} (${route.length} steps). The Stop hook will ask about it once.`,
    );
    break;
  }
  case 'confirm': {
    const decision = confirmDecision(read(), new Date().toISOString());
    if (decision.next) write(decision.next);
    process.stdout.write(decision.output);
    break;
  }
  case 'consume': {
    console.log(consumeMessage(read()));
    rmSync(flag, { force: true });
    break;
  }
  case 'status':
    console.log(JSON.stringify(read() ?? null, null, 2));
    break;
  default:
    console.error('Commands: mark, confirm, consume, status');
    process.exit(2);
}
