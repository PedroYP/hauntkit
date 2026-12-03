import { defineConfig } from '@playwright/test';

// End-to-end tests run against the installed Microsoft Edge (channel "msedge"),
// so no browser download is needed on Windows. CI can switch to "chromium".
export default defineConfig({
  testDir: '.',
  testMatch: ['skeleton/**/e2e/*.spec.ts', 'apps/**/e2e/*.spec.ts'],
  timeout: 60_000,
  retries: 0,
  // CI runners have 2 cores and render WebGL in software. With two workers, the emulated
  // AR test timed out on a click in the first T06 run (the page stopped answering input).
  // One worker there.
  ...(process.env.CI ? { workers: 1 } : {}),
  reporter: [['list']],
  use: {
    channel: process.env.PW_CHANNEL ?? 'msedge',
    viewport: { width: 393, height: 852 },
    deviceScaleFactor: 2,
    baseURL: 'http://127.0.0.1:5170',
  },
  webServer: {
    command: 'node ../../../node_modules/vite/bin/vite.js',
    cwd: 'skeleton/examples/hello-ar',
    url: 'http://127.0.0.1:5170',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
