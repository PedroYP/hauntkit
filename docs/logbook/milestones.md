# Milestones and innovations

Each item links to its evidence. Status labels: measured, verified, not verified.

## M-001 · An environment doctor that knows what your machine can do

The kit starts every Kiro session with a report of the phone over USB (model, Android, ARCore and Chrome versions), ffmpeg, Blender and an NVIDIA GPU, and turns it into capability tiers: whether phone testing is ready, and which drawing-to-3D tiers (browser, Blender, GPU) this machine can run. It runs with plain Node before `npm install`, so a new clone gets useful advice immediately.

- **Evidence:** verified on 2026-12-02 ([FN-001](field-notes.md#fn-001--device-and-workstation-inventory)); 26 unit and property tests in `skeleton/tools/doctor/src/*.test.ts`.

## M-002 · Citations checked against the papers, not against memory

All 14 DOIs in [sources.md](sources.md) were resolved through Crossref, and the numbers quoted from the nine core papers were checked against their full text with page numbers before being written down. Where that was not possible, the entry says **not verified**.

- **Evidence:** verified on 2026-12-02 (journal entry T01).

## M-003 · A provenance guard that does not leak what it guards

`npm run check:refs` and `npm run logbook:check` fail if any tracked file matches a forbidden pattern. The patterns live in an untracked local file, so the repository never contains the names it protects.

- **Evidence:** verified (17 patterns, 0 matches, 2026-12-02); tests in `scripts/lib/logbook.test.ts`.

## M-004 · One app, honest about where it runs

`createARApp` picks the platform, explains in one line why the 3D view is shown when AR is not possible, and places content through the same `onPlace` call in both modes. Simulated capabilities are labelled as simulated, so the interface never pretends the preview detected a real table.

- **Evidence:** verified on the phone on 2026-12-02 ([FN-004](field-notes.md#fn-004--viewer-preview-on-the-phone)); 31 tests in `skeleton/packages/viewer/src/`.

## M-005 · The agent can press buttons and read state on the phone

Through `adb forward` and the Chrome DevTools Protocol, Kiro pressed the start button on the phone, read the viewer's internal state (stage, platform, tier, capabilities, last error) and captured the screen, without anyone touching the phone. This is the base of the device MCP server (T04).

- **Evidence:** verified on 2026-12-02 ([FN-003](field-notes.md#fn-003--driving-the-phone-from-the-workstation)).

## M-006 · AR on the phone worked on the first attempt

The same WebXR adapter runs against an emulated room on the desktop (IWER) and against ARCore on the phone. The emulator exposed three bugs, so the first real session granted hit-test, anchors, planes and light, and placed an anchored cube 29 ms after a tap.

- **Evidence:** measured on 2026-12-02 ([FN-006](field-notes.md#fn-006--first-ar-session-on-the-phone-hello-ar-webxr-adapter), [FN-007](field-notes.md#fn-007--bugs-the-emulator-found-before-the-phone-did)); `skeleton/examples/hello-ar/e2e/stages.spec.ts`.

## M-007 · "One touch, one owner" holds on a real device

Taps after placement were ignored, a tap on a control never places content (`beforexrselect` plus a 700 ms guard), and the rules are checked by properties over random sequences of taps, captures and results.

- **Evidence:** measured (FN-006: 5 later selects ignored) and verified (`placement.test.ts`, properties P1 to P3).

## M-008 · The agent watches the AR session on the phone

Through its own MCP server, Kiro opens the app on the phone, presses Start AR, reads the viewer's live state, records the screen with telemetry every second, and gets back a contact sheet: 18 time-stamped frames of a 33.8 s session next to fps, tracking and placement. Its first analysis found a real bug: a false "lost tracking" message while the camera started. The bug was fixed the same hour.

- **Evidence:** measured on 2026-12-02 ([FN-008](field-notes.md#fn-008--first-recorded-session-through-the-device-mcp-server)); `skeleton/tools/device-mcp/src/smoke.ts`.

## M-009 · An AR interface whose rules carry their own proof

Every app built on HauntKit gets one bottom bar instead of panels over the scene: levels that replace each other with breadcrumbs and a back control that never moves, confirmations only for what cannot be undone, one line for notices, and arrows on the screen edge for content out of view. Each of the ten rules in `skeleton/docs/design-rules.md` names its source (paper with page, W3C standard or our own field note), the code that enforces it and the test that checks it. On the phone the dock took 6.4 % of the screen at rest and at most 17 % with a level open, and the phone session found two layout bugs that the desktop tests had missed, both fixed and re-measured.

- **Evidence:** measured on 2026-12-02 ([FN-010](field-notes.md#fn-010--the-ar-interface-on-the-phone-what-the-desktop-tests-missed)); verified by `skeleton/examples/hello-ar/e2e/layout.spec.ts` (10 layout and behaviour tests at three widths in English and Spanish) and `skeleton/packages/viewer/src/ui/ui-logic.test.ts` (properties P1 to P5).

## M-010 · The viewer shows what it understood, with its doubt, and the person can correct it

Phone WebXR gives planes without labels. HauntKit turns them into surfaces: floor, table, wall or side, with a question mark when it is guessing, and heights measured from a floor it remembers carefully. While scanning, the surfaces are drawn faintly with one-line labels. The bar names the surface under the reticle, and one tap lets the person say what it really is; that answer outranks every rule. The desktop emulator caught a floor-memory flaw before the phone did (FN-012). The phone then showed what the labels got wrong (FN-014), and those fixes went in the same day.

- **Evidence:** verified by properties S1 to S10 in `skeleton/packages/viewer/src/surfaces/surfaces.test.ts` and by `skeleton/examples/hello-ar/e2e/surfaces.spec.ts` in the emulated room; measured on the phone on 2026-12-02 ([FN-014](field-notes.md#fn-014--surfaces-on-the-phone-floor-yes-table-no-and-what-the-labels-got-wrong)): floor found within 9 s and stable within 1 cm, hit-to-plane offset 0.0 to 0.1 cm.

## M-011 · Losing tracking is explained, and nothing comes back in the wrong place

When a phone loses tracking, every HauntKit app now behaves the same way. Short losses pass without noise. After 0.9 s the bar's line says what probably happened and what to do, using the light estimate, the motion before the loss and the session's visibility, which WebXR does not explain by itself. The content stays hidden until tracking is steady again, and a long loss ends with the question "Is it where it was?". A move above 5 cm is announced with its size. On the phone, covering the camera gave the strip in 924 ms with the right cause, and the content returned 515 ms after tracking did.

- **Evidence:** measured on 2026-12-03 ([FN-017](field-notes.md#fn-017--tracking-recovery-on-the-phone-a-false-floor-and-heat-recorded-instead-of-stopping), [FN-018](field-notes.md#fn-018--re-check-of-the-t07-fixes-the-table-at-83-cm-light-at-100--arrows-above-the-bar)); verified by properties R1 to R9 in `skeleton/packages/viewer/src/tracking/tracking.test.ts` and by `skeleton/examples/hello-ar/e2e/recovery.spec.ts`; ADR-017.

## M-012 · Real furniture hides virtual content, and the kit says where depth stops

An app adds one module and lists `depth` as optional. Where the phone gives depth, still real things in front hide the content: on the team's phone the table's edge cut the cube seen from below. The floor and the surface the content rests on never bite into its base, depth older than 250 ms hides nothing, and depth sensing runs only while something uses it. The phone sessions also measured the limit: a hand held still in front was never in the depth map, so the kit documents occlusion as being for still things on phones without a time-of-flight sensor.

- **Evidence:** measured on 2026-12-03 ([FN-019](field-notes.md#fn-019--first-depth-sessions-ar-failed-on-a-pause-depth-idle-at-the-low-tier-then-occlusion-with-gaps), [FN-020](field-notes.md#fn-020--depth-re-checks-the-base-stays-whole-a-still-hand-is-not-in-the-depth-map)); verified by properties D1 to D6 in `skeleton/packages/viewer/src/depth/depth.test.ts` and by `skeleton/examples/hello-ar/e2e/depth.spec.ts`; design rules TR-14 to TR-17.

## M-013 · Marks come back in another AR session from two points the person can find again

Phone WebXR keeps nothing between sessions. HauntKit saves marks in a frame defined by two points the person taps, and in a later session the same two points put every mark back. The viewer checks the distance between the points, guides the second point with a ring, and states the expected error at the farthest mark. A pair that does not match is refused instead of moving the marks to the wrong place. On the team's phone, a place saved from two door-frame corners on the floor came back in a new session with a 0 cm difference, and every mark the person looked for, up to about 3.8 m from the first point, was where it had been left.

- **Evidence:** measured on 2026-12-03 ([FN-029](field-notes.md#fn-029--a-saved-place-came-back-on-the-phone-from-two-door-frame-corners-a-pair-21-m-off-had-been-accepted)); the accuracy at the marks is verified by the person's eye, not measured. Verified by properties A1 to A6 in `skeleton/packages/viewer/src/places/places.test.ts` and by `skeleton/examples/hello-ar/e2e/marks.spec.ts`; design rule PL-03.
