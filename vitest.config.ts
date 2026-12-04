import { defineConfig } from 'vitest/config';

// One test run for the whole monorepo. Packages can add their own config later
// (for example a browser environment) and be listed under `projects`.
export default defineConfig({
  test: {
    include: [
      'scripts/**/*.test.ts',
      'skeleton/**/src/**/*.test.ts',
      'skeleton/**/test/**/*.test.ts',
      'apps/**/src/**/*.test.ts',
    ],
    exclude: ['**/node_modules/**', '**/dist/**'],
    environment: 'node',
    passWithNoTests: false,
    // Property tests are CPU-heavy and run in parallel with the Blender test (T15): under
    // that load some took more than the default 5 s (measured 2026-12-04).
    testTimeout: 30_000,
  },
});
