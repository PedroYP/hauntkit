# ADR-013: Test the real WebXR code on desktop with IWER and a synthetic room, driven by Playwright on the installed Edge

## Status

Accepted. 2026-12-02. Task: T03.

## Context

The WebXR adapter is the riskiest code in the kit, and phones are slow to test with: someone must hold the phone, and every round trip costs minutes. The agent should be able to run the whole AR flow (session, hit-test, anchor, select, exit) on the workstation and in CI. Playwright normally downloads its own browsers, which is a large install on each machine.

## Options

1. A home-made simulator adapter that fakes hits and anchors. Fast, but it tests the simulator, not the WebXR adapter.
2. The IWER browser extension. It needs manual setup and does not run in CI.
3. **IWER 2.9 (the WebXR runtime written in TypeScript) with its synthetic environment module (`@iwer/sem`), installed by the viewer itself when the URL has `?emulate`.** The real `WebXRAdapter` runs against it. Playwright drives it through the installed Microsoft Edge (`channel: 'msedge'`), with no browser download on Windows; CI uses Playwright's Chromium.

## Decision

Option 3. It exercises the same adapter code that runs on the phone, works offline, and gives judges a way to try the AR flow on a laptop. The emulator and its rooms load only with `?emulate`, as separate chunks.

## Consequences

- **Measured:** the emulator found three bugs before the first phone test:
  - an unconditional `depthUsage` read;
  - a half-started session left running;
  - the overlay hidden under the emulator's canvas.

  The phone test then worked on the first try (FN-006, FN-007).

- The synthetic environment module brings its own copy of three.js (0.184) into the emulator chunk. It never loads in normal use.
- `@drawcall/glts`, a dependency of the environment module, asks for Node 22.18 or newer. On 22.16 npm only warns. Upgrading Node on the workstations is recommended.
- The emulator is a Quest-like device, not a phone: it does not grant DOM overlay, and taps are mouse clicks on the scene. Phone-only behaviour (DOM overlay, tracking loss, light, depth) still needs the phone.

## Sources

- IWER getting started, read 2026-12-02: https://meta-quest.github.io/immersive-web-emulation-runtime/getting-started.html
- `@iwer/sem` README (synthetic rooms, hit-test), read 2026-12-02: https://www.npmjs.com/package/@iwer/sem
- Playwright browser channels: https://playwright.dev/docs/browsers
