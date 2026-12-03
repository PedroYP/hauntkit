/**
 * Smoke test of the device MCP server against a real phone, through a real
 * MCP client over stdio (the same path Kiro uses).
 *
 *   node skeleton/tools/device-mcp/src/smoke.ts [url] [recordSeconds]
 *
 * Requires a connected phone and the app's dev server running on this machine.
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const url = process.argv[2] ?? 'http://localhost:5170/?lang=es';
const recordSeconds = Number(process.argv[3] ?? '30');

const transport = new StdioClientTransport({
  command: process.execPath,
  args: ['--disable-warning=ExperimentalWarning', 'skeleton/tools/device-mcp/src/cli.ts'],
  cwd: root,
  stderr: 'inherit',
});
const client = new Client({ name: 'hauntkit-smoke', version: '0.1.0' });
await client.connect(transport);

type Part = { type: string; text?: string; data?: string };
async function call(name: string, args: Record<string, unknown> = {}): Promise<Part[]> {
  const started = Date.now();
  const r = (await client.callTool({ name, arguments: args })) as {
    content: Part[];
    isError?: boolean;
  };
  const texts = r.content.filter((c) => c.type === 'text').map((c) => c.text ?? '');
  const images = r.content.filter((c) => c.type === 'image').length;
  console.log(
    `\n### ${name} (${Date.now() - started} ms)${r.isError ? ' ERROR' : ''}${images ? ` [${images} image]` : ''}`,
  );
  console.log(texts.join('\n').slice(0, 1500));
  return r.content;
}

const tools = await client.listTools();
console.log(`tools: ${tools.tools.map((t) => t.name).join(', ')}`);
await call('list_devices');
await call('battery_thermal');
await call('open_url', { url });
await call('viewer_state', { events: 5 });
await call('cdp_eval', {
  expression: "document.querySelector('.hk-button--primary').click(); 'pressed start'",
  userGesture: true,
});
await new Promise((r) => setTimeout(r, 6000));
await call('viewer_state', { events: 5 });
await call('screenshot', { mode: 'page', label: 'smoke' });
await call('record_start', {
  label: 'smoke',
  maxSeconds: recordSeconds + 10,
  telemetryIntervalMs: 1000,
});
console.log(`\n(recording ${recordSeconds} s: point the phone at a table and tap once)`);
await new Promise((r) => setTimeout(r, recordSeconds * 1000));
await call('record_stop', { cols: 6, rows: 3 });
await call('cdp_eval', {
  expression: 'window.__hk.ctx.exit().then(() => window.__hk.state().stage)',
});
await call('logcat', { lines: 15 });
await client.close();
