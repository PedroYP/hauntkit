#!/usr/bin/env node
/**
 * Starts the HauntKit device MCP server over stdio. Kiro launches it from
 * .kiro/settings/mcp.json; nothing may be printed to stdout except protocol
 * messages, so diagnostics go to stderr.
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './server.ts';

const root =
  process.env.HAUNTKIT_ROOT ??
  resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const server = createServer({ root });
await server.connect(new StdioServerTransport());
process.stderr.write(`hauntkit-device MCP server ready (root: ${root})\n`);
