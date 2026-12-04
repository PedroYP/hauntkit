# Journal

Newest entries at the bottom. Heading format: `## YYYY-MM-DD · T<NN> · Title` (or `Planning`). Every entry has an **Evidence:** line.

## 2026-12-02 · Planning · From an idea to an approved architecture

**What happened.** Over several planning turns with Kiro, the team's idea became an approved plan: an AR viewer that is universal but light, a Kiro layer that guides both developers and non-technical creators, and two proof apps that stress different parts of the kit.

**Decisions** (each has an ADR):

- Build on WebXR + three.js + TypeScript and treat iPhone and desktop as a first-class 3D preview (ADR-001).
- One capability object with platform adapters, so every degradation is declared and testable (ADR-002).
- Drawing to 3D in three local, free tiers, with Kiro's vision models interpreting drawings and reviewing results (ADR-003), and a view standard that asks only for the views that add geometry (ADR-004).
- Hazards suggested from map data and confirmed by people; the home is marked by hand, which is also the lesson (ADR-005).
- Street mode by stops (ADR-006) and a shoreline drawn with two taps so arrows on the beach do not depend on the compass (ADR-007).
- MIT for code (ADR-008) and a v1 scope that leaves photo-to-person 3D, environments from photos and VR as documented recipes (ADR-009).

**Findings that changed the plan.**

- WebXR on phones has no semantic labels, no persistent anchors and no geospatial anchoring, so detection is replaced with correction, realignment and stops.
- Phone GPS and compass are too coarse for continuous street AR.
- The tsunami scenario is valuable because it flips the safe-zone rule: in an earthquake open space is safe, but on a beach it is not. It became a second scenario file and a beach AR mode.
- The second app changed from a Halloween theme to something useful for the dentistry student (patient education on brushing technique, with a morphology section).

**Evidence:** verified. The plan was approved by the team on 2026-12-02, and the ADRs record each decision with its sources.

## 2026-12-02 · T01 · Repository base, Kiro foundation and logbook

**What was done.**

- npm workspaces with TypeScript 6.0.3 (strict, `erasableSyntaxOnly`), ESLint with typescript-eslint, Prettier, Vitest 5 and fast-check 4. MIT license. A `.gitignore` that keeps `.kiro/` tracked except `.kiro/local/`.
- Steering: `product`, `tech`, `structure` and `language-policy` (always on), plus `logbook` (fileMatch).
- Specs: `roadmap` (requirements R1 to R12, design map, 32 tasks) and `foundation`.
- **Environment doctor** (`skeleton/tools/doctor`): pure parsers and report, a locator that searches PATH and the usual install folders, and a probe with per-command timeouts and no shell. It runs with plain Node before `npm install`. Modes: full, `--brief` (used by the SessionStart hook), `--json` and `--strict`.
- Hooks: `session-doctor` (SessionStart), `post-task-tests` and `post-task-logbook` (PostTaskExec).
- Logbook: README, sources (verified), UX synthesis draft, field notes, milestones, Kiro usage, pitch material, ten ADRs and a template.
- `check:refs` and `logbook:check`, with their pure logic under test.

**Decisions.** ADR-010: tools run on Node type stripping; TypeScript is pinned to 6.0.3 because typescript-eslint supports `<6.1` while npm's latest TypeScript is 7.0.2.

**Findings.**

- PowerShell blocks `npm.ps1` on this machine, and adb and ffmpeg are installed but not on PATH. The doctor finds both, and hooks call `node` directly (FN-002).
- The phone is ready for WebXR work: Android 12, Google Play Services for AR 1.57, Chrome 151 (FN-001).
- All 14 DOIs in `sources.md` resolve in Crossref. Quoted numbers were checked against the papers' full text, which corrected two details inherited from earlier notes:
  - DepthLab's normal estimation averages over a ring neighbourhood whose radius is a parameter (Algorithm 1, p. 6), not a fixed 5 × 5 window. The depth module will expose the radius.
  - The Here To Stay drift figures belong to different actions and phones: 12.6 cm for the longest move on the Nokia 7.1; 16.2 cm after a pause and 31.1 cm after placing the phone down (p. 4); ARCore relocalisation after a pause took 1.0 to 1.4 s (p. 5).
- The agent cannot create `.kiroignore` (a workspace permission rule blocks it). Suggested content: secrets (`.env`, `.env.*`, `!.env.example`, `*.pem`, `*.key`), `node_modules/`, `dist/`, `coverage/`, `recordings/`, `*.mp4`, `*.webm`.

**Numbers.** 34 tests (26 for the doctor, 8 for the logbook and reference checks), all passing. 17 local forbidden-reference patterns, 0 matches.

**Evidence:** measured (test counts, versions from the doctor) and verified (lint, typecheck, `check:refs`, `logbook:check`, doctor run on this laptop with the phone connected).

**Next.** T02: `@hauntkit/viewer` bootstrap with the capability object, preview adapter, i18n and themes.

## 2026-12-02 · T02 · Viewer bootstrap: createARApp, capabilities, preview, i18n, themes

**What was done.**

- `@hauntkit/viewer` (three 0.187.0, zod 4.6.7) with `createARApp(config)`, pure modules and a thin DOM/three.js shell:
  - `config` (manifest and theme schemas whose errors name each field by its path);
  - `capabilities` (WebXR feature mapping, requirement evaluation, device tier);
  - `lifecycle` (hooks that never crash the viewer);
  - `modules` (dependency order);
  - `events` (bounded log with protected fields);
  - `i18n` (language resolution, interpolation, string checker);
  - `theme` (tokens to CSS variables).
- `PreviewAdapter`: orbit camera, floor grid and a simulated 0.75 m table. The content is placed through the same `onPlace` call that AR will use. The adapter reports hit-test, anchors and planes as **simulated**, not as hardware capabilities.
- Intro stage: title, the reason AR is not used (one line), the camera privacy note before AR, the start button and the language switch.
- `skeleton/examples/hello-ar`: a 10 cm cube with labelled faces, to check scale and orientation by eye.
- `scripts/i18n-check.ts` and the `i18n-check-on-save` hook (PostFileSave on `locales/*.json`).

**Decisions.**

- ADR-011: visible strings are typed by key suffix, with a length budget per type.
- ADR-012: all WebXR features are requested as optional, and the decision is taken after the session starts.

**Findings.**

- Property testing caught a wrong assumption in the tests themselves: a generated label made only of spaces is correctly reported as empty, so the generator had to require a letter.
- On the phone (FN-004): intro in Spanish, preview stage reached with no hook errors, tier `medium`, cube oriented as specified.
- Driving the phone needs care (FN-003): name the Chrome component explicitly, quote URLs for the device shell, and run Vite without a `cmd` wrapper so stopping it frees the port. One cold-load `ERR_EMPTY_RESPONSE` stayed unexplained. My first guess, IPv6 binding, was ruled out by measurement and is not recorded as a cause.
- Bundle: 663.6 kB minified (169.1 kB gzip), mostly three.js. Code splitting is a later optimisation.

**Numbers.** 65 tests (31 new for the viewer), all passing; 24 viewer strings in each of en/es within budget.

**Evidence:** measured (tests, bundle size, canvas size and state read over CDP on the phone) and verified (screenshots of the intro and preview on the Redmi; lint, typecheck, i18n, refs and format checks).

**Next.** T03: WebXR adapter, stage machine, placement with anchors, IWER emulation, GitHub Pages workflow.

## 2026-12-02 · T03 · Real AR on the phone: WebXR adapter, stages, placement, emulation

**What was done.**

- `platform/webxr.ts`, the only file that calls WebXR:
  - the session is requested inside the user gesture, with every feature optional (ADR-012);
  - capabilities come from `enabledFeatures`, and depth is read only when granted;
  - a hit-test source from the viewer space, filtered by the manifest's surface type;
  - anchors are created inside the XR frame from that frame's hit;
  - the scene is never drawn without a viewer pose;
  - a session that fails is always ended.
- `placement.ts`: a pure reducer for stages and placement. It covers "one touch, one owner": captures, a 700 ms guard after a control touch, at most one pending request, and no placement outside scanning. Taps on viewer controls cancel the WebXR select they would produce (`beforexrselect`).
- `geometry.ts`: facing the user (yaw only, kept in the anchor's frame) and surface orientation from the hit pose.
- A reticle coloured by orientation, a one-line hint during scanning, and an exit control.
- Fallbacks to the 3D preview with the reason when the camera is denied, the session fails, or a required capability is missing.
- `platform/emulated.ts` (IWER + synthetic room, lazy) and three Playwright tests on the installed Edge.
- CI workflow (lint, typecheck, unit and property tests, i18n, logbook, format, e2e) and a GitHub Pages workflow. **Not pushed**: publishing waits for the team's go-ahead.

**Decisions.** ADR-013: desktop AR emulation with IWER and Playwright on the installed Edge.

**Findings.**

- The emulator caught three bugs before the phone did (FN-007). The phone session then worked on the first attempt (FN-006):
  - hit-test, anchors, planes, light and DOM overlay granted;
  - a real tap placed the cube, anchored, 29 ms after the select;
  - later taps were correctly ignored.
- Hit-test candidates flicker: 14 changes in about 130 s. T06 will add a short grace period.
- A screen capture taken during automation recorded personal notifications. It was deleted, and the tools now capture only when Chrome is in focus, preferring page-only captures (FN-005). This became a rule for the device MCP (T04).

**Numbers.** 73 unit and property tests and 3 end-to-end tests, all passing. 8 new placement and geometry properties (P1 to P5 of the viewer-ar spec).

**Evidence:** measured (event log read over CDP from the phone; test counts) and verified (emulated AR flow end to end in Edge; lint, typecheck and format). The visual check of the cube on the phone is **not verified** by the agent and is left to the person holding the phone.

**Next.** T04: diagnostics, the device MCP server (with the capture rules from FN-005) and the phone test session skill.

## 2026-12-02 · T04 · Device tools: the agent can see the phone

**What was done.**

- `skeleton/tools/device-mcp`, an MCP server over stdio with eleven tools:
  - `list_devices`, `reverse_ports` and `open_url`, which reloads once if the first load came back empty;
  - `viewer_state` and `cdp_eval`, with an optional user gesture;
  - `screenshot`, either the page only or the whole screen, the latter refused unless Chrome is in front;
  - `record_start` and `record_stop`: screen recording plus telemetry every second, returning a contact sheet;
  - `contact_sheet` for any time range, `logcat` and `battery_thermal`.
- Pure helpers with property tests:
  - shell quoting, which round-trips through an exact POSIX parser;
  - URL checks, which reject everything but http(s);
  - contact-sheet layout, evenly covering the requested range;
  - tab choice, preferring the visible tab;
  - parsers for focus, battery and thermal status.
- Viewer telemetry: rolling fps and loop-cost percentiles (`stats.ts`), `window.__hk.telemetry()` and tracking events.
- Skill `device-test-session`:
  - USB debugging per brand, including MIUI's "USB debugging (Security settings)";
  - the test-route format;
  - recording and analysis steps;
  - privacy rules and how findings reach the logbook.
- Milestone flow: `scripts/milestone.ts mark` writes a flag. The Stop hook `phone-test-milestone` asks once per flag (through `confirmCommand`) and, on "Test now", hands the numbered route to the agent.
- Node upgraded to 26.14.0 LTS on this workstation. TypeScript type stripping no longer needs a flag, so hooks and scripts call `node file.ts` directly.

**Decisions.** ADR-014: an own MCP server for the device, with the privacy guards in one place.

**Findings.**

- The first recorded session through the server (FN-008) showed a false "lost tracking" message for the first 5.6 s while the camera started. Fixed with an `initializing` tracking state and a "Starting the camera…" hint.
- fps fell to 13 to 15 while recording, with the viewer's loop p90 at 7.8 ms or less: the limit is outside our code. To be measured without the recorder.
- Picture-in-picture windows show up in recordings even with Chrome in focus (FN-009). The skill now asks to close them.
- The agent may not write `.kiro/settings/mcp.json` or `.kiroignore` (workspace permission rules). The repository ships `skeleton/tools/device-mcp/mcp.example.json` and `docs/kiroignore.example` for a person to copy.

**Numbers.** 92 unit and property tests (19 new for device tools, statistics and milestones) and 3 e2e tests, all passing. A 33.8 s recording with 29 telemetry samples and an 18-tile contact sheet.

**Evidence:** measured (FN-008 timings and telemetry, test counts) and verified (MCP client to server to phone end to end; e2e in Edge).

**Next.** T05: the AR interface system (level bar, confirmations, hints, edge indicators) and `skeleton/docs/design-rules.md`.

## 2026-12-02 · T05 · The AR interface system and the first design rules

**What was done.**

- Spec `viewer-ui/`: requirements for levels, confirmations, notices and hints, phases, edge indicators, accessibility and measured layout, with correctness properties P1 to P5.
- Pure modules with property tests (`skeleton/packages/viewer/src/ui/`):
  - `level-stack.ts`: open, back, close, breadcrumbs, and `once` for confirmations;
  - `phase.ts`: which root buttons show for each stage and tracking state;
  - `edge.ts`: where an arrow sits on the screen edge for an off-screen target, and where it points.
- `ui/bar.ts`, the contextual bar behind `ctx.ui`:
  - a root row, and levels that replace it, with breadcrumbs, a back control that never moves and one legend line;
  - item types: button, toggle, options, slider, submenu (shows its value), text and node;
  - confirmations as levels, notices and a status line in one line above the row, and gesture hints;
  - UI actions written to the event log (`ui-press`, `ui-open`, `ui-close`, `ui-confirm`, `ui-notice`).
- `ui/edge-indicators.ts`: arrows with a label for registered targets out of view, inside the safe area and above the bar.
- `createARApp` builds `ctx.ui` and the T03 HUD is gone. Exit is always visible and asks only when content is placed. "Place again" always asks. An open level captures taps, so no placement happens underneath.
- hello-ar gained a settings level that uses every item type, and an edge arrow for its cube.
- `skeleton/docs/design-rules.md` with rules UI-01 to UI-10. Each rule has its source, the code that enforces it, its test and its Derby Dozen heuristic. `sources.md` now links each source to the rules that apply it.
- End-to-end tests in Edge (`e2e/layout.spec.ts`):
  - the layout at 360, 393 and 412 px in English and Spanish (one-row bar, dock within 20 % of the height, no overflow, 44 px targets);
  - both confirmations;
  - a notice that replaces a level's legend and survives repaints;
  - edge arrows on both sides of the screen.

**Decisions.** ADR-015: one bottom bar whose levels replace each other, with confirmations as levels.

**Findings** (FN-010).

- On the phone the dock took 6.4 % of the screen at rest and at most 17 % with a level open.
- The phone's wider system font pushed "Ajustes" off the root row (385 px in 377 px). Smaller gaps and padding, no scroll snapping and the Spanish label "Reubicar" fixed it. Re-measured on the phone, the row fits in both languages.
- On the right edge, the arrow pointing at the cube was itself off screen. The arrow's centre is now the anchor and the label sits beside it. Re-measured on the phone on both sides, and covered by a new e2e test.
- A person and the script both used the bar during the recording, and the event log could not tell them apart. UI actions are now logged.
- A "ghost" arrow that the person reported afterwards was a test target the agent's re-check had left on the live page (FN-011). The viewer had no bug. The `device-test-session` skill now requires every scripted check to undo its page changes before the phone goes back to the person.

**Numbers.** 98 unit and property tests (6 new for the interface logic) and 13 e2e tests (10 new), all passing. A 170 s recording with 204 telemetry samples and a 24-tile contact sheet. fps while recording, in the experience stage: median 22.3, p10 16.9. The viewer's loop p90 was 5.5 ms or less.

**Evidence:** measured (FN-010: layout in the phone's DOM before and after the fixes, telemetry, test counts; FN-011: arrows sampled over CDP and in a 70 s recording) and verified (e2e in Edge at three widths and two languages; emulated AR flow; lint, typecheck and format).

**Next.** T06: surfaces and scanning (stabilisation, classification with doubt, reflections, corrections), starting with the hit-test candidate grace period from FN-006.

## 2026-12-02 · T06 · Surfaces people can see and correct

**What was done.**

- Spec `viewer-surfaces/`: requirements for stabilisation, classification with doubt, floor memory, the candidate and reticle, visible surfaces with corrections, and guidance; properties S1 to S10.
- Pure modules in `skeleton/packages/viewer/src/surfaces/`, each with property tests:
  - `tracker.ts`: a surface is used after 5 updates and 1 s, forgotten after 2 s unseen unless in use, changes only beyond 1 cm, 1.5° or 2 cm, and keeps its key and correction when the platform renames the plane;
  - `classify.ts`: floor, table, wall, side or ignored, with doubt ("Table?" while no floor is known), heights above the floor, ceilings, reflections (coverage on a grid, `polygon.ts`) and impossible floors;
  - `floor.ts`: the floor memory, which never overrides the person;
  - `candidate.ts`: a 300 ms grace period for hit-test dropouts and snapping onto the surface's height;
  - `system.ts` (one step per frame) and `guidance.ts` (what the scanning line says);
  - `filters/one-euro.ts`: the 1€ filter for the reticle.
- The WebXR adapter reads `frame.detectedPlanes` and places at the candidate the person saw: on the hit when a live one is near (the anchor can follow the plane), otherwise with a free anchor. The preview reports its simulated floor and table as planes.
- While scanning, surfaces are drawn faintly in their type's colour with one-line chips ("Suelo", "Mesa · 45 cm"); the bar names the surface under the reticle and opens a level to correct it, announced with a notice.
- Design rules TR-01 to TR-07 in `skeleton/docs/design-rules.md`.

**Findings.**

- The emulated room found a floor-memory flaw: a 1.25 m² low table 1.0 m below the camera passes the floor height rule, and after 10 s the floor would have moved onto it. The floor now rises only when nothing holds the current floor (FN-012).
- Chips of planes 2 cm apart (a picture on a wall) stacked on top of each other; a chip that would overlap a nearer one is now skipped.
- The phone session was postponed: the phone read 54.8 °C on the skin, with Android still reporting thermal status "none". The agent stopped its script before recording and ended the AR session (FN-013).
- The first CI run of this work failed. On the 2-core runner, which renders WebGL in software, the emulated AR test ran next to other browser tests, and a click on the exit confirmation waited 60 s without the page answering. Locally, with two workers, all 14 passed. The exact cause on the runner is **not verified**. Two changes followed. CI now runs e2e with one worker. While scanning, only the surfaces the content can be placed on are filled, at most 8 and nearest first: the emulated room has 15 planes, mostly walls, and each fill is a translucent layer the GPU must draw.

**Phone session** (FN-014, once the phone had cooled to 41.3 °C):

- The floor was found within 9 s and stayed within 1 cm while it grew to 6 m². It was drawn and labelled, and the bar named it under the reticle. The cube was placed on it.
- Snapping moved the candidate only 0.0 to 0.1 cm: on this phone hit-test results lie on the plane.
- The wooden table was hit by hit-test but never reported as a plane in about 25 s of pointing. Two floor-like planes 12 cm up were labelled "Mesa · 12 cm".
- Fixes after the session:
  - labels follow a visible point of their surface and stay on screen;
  - surfaces 8 to 25 cm above the floor are "¿Suelo?";
  - classification and re-triangulation are throttled while planes grow (the loop p90 was 7 to 14.5 ms while scanning).
- The agent's own mistake: saving viewer code during the session reloaded the page and ended the AR session. The skill now forbids it.

**Numbers.** 119 unit and property tests (21 new for surfaces) and 14 e2e tests (1 new in the emulated room), all passing. One 92.5 s phone recording with 84 telemetry samples; fps median 22 while recording.

**Evidence:** verified (property tests; e2e in the emulated room: floor found, chips shown, correction through the bar, placement reported on the floor with a snap of at most 5 cm); measured (FN-013 and FN-014 on the phone). The post-session fixes are verified on the desktop only; on the phone they are **not verified** yet.

**Next.** T07: tracking, recovery, light and adaptive quality. Its first phone session re-checks the T06 fixes and gives a table 30 to 60 s of slow scanning.

## 2026-12-03 · Planning · Phone tests that ask first, and commands with a reliable end

**What happened.** The person reported two problems.

- Phone tests started without warning: the page opened and AR began while nobody was looking at the phone, and the chat had scrolled past the explanation.
- The agent's terminal often returned before commands finished. The agent kept reading files that did not exist yet, or came out garbled.

**What was done.**

- **Guided phone tests.** The device MCP server gained `confirm_test` and `phone_brief`, with a test plan schema (`plan.ts`, property-tested). `guided.ts` runs a whole test in this order:
  1. a heat check;
  2. a dialog on top of every window at the computer, with what is tested, how long it lasts and each step;
  3. the page on the phone with the steps as a banner;
  4. the person presses "Iniciar AR";
  5. the recording, with each step shown on the phone at its time, stopping early when the phone gets too hot;
  6. AR ends, the banner is removed and `summary.json` is written.
- **Reliable commands.** `scripts/job.ts` runs the CI checks, or any Node script, without a shell. Each job writes a UTF-8 log and a status file with every step's exit code (FN-015). The `tech.md` steering now tells agents to use it.
- **Skill.** `device-test-session` now requires the guided flow, and forbids pressing "Iniciar AR" for the person unless they ask.
- **Mirror.** The person confirmed a mirror stands where the false "Mesa · 12 cm" surfaces of FN-014 were.

**Decisions.** ADR-016: phone tests ask first (a plan, a dialog at the computer, a banner on the phone), and the person starts AR.

**Findings.**

- The first guided test (FN-016) worked as designed. The person answered after 13 s and started AR 29 s later.
- The table was found as an 84 cm surface, and labels stayed on screen.
- The phone went from 42 °C to 52 °C in about a minute, so the test stopped at 31 s.
- The job runner's first run found an intermittent property test failure in `compareVersions` (0 against −0); it is fixed.

**Evidence:** verified (dialog, banner and steps on the phone in FN-016; job status files; 125 unit and property tests and 14 e2e tests passing, job `verify-guided2`); measured (FN-016 heat, table and label positions).

**Next.** T07. Phone tests start below about 38 °C and last at most 60 s.

## 2026-12-03 · T07 · Tracking losses explained, light that follows the room, quality that adapts

**What was done.**

- **The person's answers to FN-016:** the table is about 84 cm high, and nothing stands where the 34 cm surface appeared, so it was a false plane (FN-016). The terminal now runs PowerShell 7 with shell integration, and the agent verified real exit codes, waits and UTF-8 output (FN-015).
- **Spec `viewer-tracking/`:** requirements for recovery, causes, announced moves, light, adaptive quality, the screen and idle sessions; properties R1 to R9.
- **Pure modules**, each property-tested in `tracking/tracking.test.ts`:
  - `tracking/recovery.ts`: nothing for a loss under 0.9 s; then the strip; "Place again" at 5 s; after 9 s the question "Is it where it was?". Content returns only after 5 trusted frames over 0.5 s. An estimated pose (`emulatedPosition`) is not trusted.
  - `tracking/cause.ts`: the probable cause, in a fixed order: the session is not visible, the light dropped below a quarter of the session's reference, the phone turned faster than 150°/s or moved faster than 1.2 m/s, otherwise "aim at a lit area with some detail". The causes and advice follow ARCore's `TrackingFailureReason`, which WebXR does not pass on.
  - `tracking/moves.ts`: an anchor that ends up more than 5 cm from where the person last saw it is announced with its size.
  - `light/estimate.ts`: the light estimate smoothed over 0.6 s and used relatively, between 40 % and 150 % of the default light, because its scale differs between phones.
  - `quality/controller.ts`: one tier down after 3 s of slow frames, one up after 15 s of fast frames; a battery at 15 % or less, not charging, means low; compute pressure caps the tier.
  - `session/idle.ts`: an AR session nobody touches and the phone does not move warns at 60 s and ends at 90 s (FN-013).
  - `tracking/care.ts` combines them in one step per frame and returns what the app must show.
- **Adapters:** the WebXR adapter reads the light estimate through a light probe, the session's visibility and whether the anchor is still tracked. `platform/device.ts` holds a screen wake lock during sessions and reads the battery and compute pressure when the browser has them.
- **Interface:** the recovery strip is the bar's line with a ⚠ mark and an amber edge. App controls step aside only while the strip shows, so a one-frame dropout no longer makes them flicker. The start screen says why the viewer ended an idle session.
- **Design rules TR-08 to TR-13**, and **ADR-017** (recovery hides the content, explains a probable cause, then offers options).
- **Desktop tests:** `window.__hk.simulate` forces a loss, an anchor move or idle time; `recovery.spec.ts` runs the whole flow in the emulated room.
- **Device tools:** guided tests can capture a raw screenshot every few seconds instead of a video (`capture.mode: "stills"`). The computer converts and tiles them; the raw dumps are deleted. Checked with synthetic frames through the real ffmpeg arguments.

**Decisions.** ADR-017. The thresholds (0.9 s, 5 s, 9 s, 5 cm, 150°/s, 1.2 m/s, 25 %, 40 % to 150 %, 3 s and 15 s, 60 s and 90 s) are ours and recorded in the spec's design with their reasons.

**Findings.**

- fast-check found the same −0 trap as in T06: smoothing a constant −0 gave +0. The smoothing step now returns the input when it equals the previous value.
- Two Kiro setup details: the `.kiroignore` copy sits in `.kiro/`, where it covers only that folder (it belongs at the workspace root, and the IDE setting "Agent Ignore Files" must list it), and the Context7 tool is now called `query-docs`, so the old `get-library-docs` approval entry no longer matches. Both files are the person's to edit; the examples in the repository are fixed.

**Numbers.** 148 unit and property tests (23 new) and 15 e2e tests (1 new), all passing locally.

**Evidence:** verified (properties R1 to R9; `recovery.spec.ts`: a 0.4 s loss shows nothing, a 9.5 s loss shows the strip, removes the app's button, offers "Place again" and asks "Is it where it was?", a forced 12 cm move is announced as 12 cm, forced idle time warns and then ends the session with a note). On the phone, the causes, the light, the wake lock and the still capture are **not verified** yet.

**Next.** The T07 phone session (task 12 of the spec): covered camera, a fast turn, the cube on the table, the mirror and the labels at the top edge, with stills instead of video, 60 s at most.

## 2026-12-03 · T07 · The phone session: recovery works, a false floor, and heat stops nothing

**What happened.**

- The first guided attempt lost its dialog to the MCP client's 60 s request timeout while the person started the dev server. The dialog now says which command starts the server when the page does not answer, and the runner waits for it; request timeouts are longer.
- The second attempt was stopped by the heat rule at 48.7 °C, about 30 s into the recording. The person then set a new policy: **tests are never cancelled or postponed because the phone is hot; the heat is recorded** (ADR-018). Plans default to `"heat": "record"`, and the dialog shows the temperature.
- The third attempt ran to the end, from 50.3 °C to 53.6 °C (FN-017).

**Findings** (FN-017).

- Recovery on a real loss: with the camera covered, the strip appeared at 924 ms with the cause "dark". "Reubicar" came at 5 s. After 15.2 s the content returned 515 ms after tracking did, with "Seguimiento recuperado" and "¿Está donde estaba?". A later 6 cm anchor correction was announced. The person's own session after the test showed a 49.5 s loss ending the same way, and a quality drop from medium to low.
- The light estimate fell to a tenth of the room's level while the camera was covered, before the pose was lost. That is why the cause was right.
- A large plane 9 cm below the table top became the floor, through the rule that let any 1.2 m² surface 0.3 m below the camera be a floor. Its label sat by the leaning mirror, so it was probably the table's reflection. The rule is gone, and a surface first seen through a wall is now a reflection.
- Three smaller faults: surfaces were forgotten during the loss; the light started at its 150 % ceiling; the edge arrow sat on top of an open level. Each is fixed, and the arrow has an e2e test that fails before the fix.
- Steps reached the phone 4 to 6 s late, because each page call opened a new DevTools connection; connections are now reused.
- With a screenshot every 3 s instead of a video, the phone drew 26.6 to 30 fps, against 22 with video in FN-014. The conditions differ, so this is an indication only.

**Decisions.** ADR-018 (heat is recorded, never a reason to stop a test).

**Numbers.** 152 unit and property tests (2 new for surfaces, 1 for light, 1 for plans) and 16 e2e tests (1 new), all passing locally (job `t07-c`). One 72 s guided session with 24 stills, 31 telemetry samples and 8 page samples.

**Evidence:** measured (FN-017: strip delay, cause, resume time, light levels, frame rate, skin temperatures); verified (the new e2e test fails with the old dock inset and passes with the fix; property tests for the floor and through-a-wall rules). The fixes are **not verified** on the phone yet.

**Next.** A short phone re-check of the fixes (spec task 13), then T08.

## 2026-12-03 · T07 · Re-check on the phone, and task 7 done

**What was done.** A 45 s guided re-check of the fixes from FN-017, with stills every 3 s and page samples (FN-018), then one more fix.

**Findings.**

- The table read 82 to 84 cm over a real floor, against about 84 cm by the person's estimate. No surface took the floor's place, and the mirror produced no surface this time.
- The light started at 1.03 instead of 1.5.
- The edge arrow stayed above the dock in every sample, with and without a level open.
- Steps reached the phone within 0.6 s of their time, against 4 to 6 s late before connections were reused.
- New: the floor's fill and its label were drawn over the table top, because the floor plane extends under the table and nothing hid it. Tables now write a depth-only copy of their outline, which hides fills under them, and labels skip points under a table top. A property test covers the label rule; on the phone it is **not verified** yet.
- CI: the recovery e2e test failed on the runner four times in a row while passing locally. Every recovery timer counts frames, and the runner renders WebGL in software, so frames are far apart. First the 3 s wait for the strip was too short. Then the first and last lost frames of a 9.5 s forced loss were less than 9 s apart, so the "Is it where it was?" question never came. The test now waits longer and forces a 12 s loss; CI passed on `7e24076`.

**Decisions.** None new. The heat was recorded (42.7 to 49.5 °C) and the test went on (ADR-018).

**Numbers.** 153 unit and property tests and 16 e2e tests passing locally. 17 stills, 16 page samples.

**Evidence:** measured (FN-018: heights, light scale, arrow and dock positions, step times); verified (property tests; e2e in the emulated room). Milestone M-011.

**Next.** T08: depth and occlusion (optional module). Its first phone session also checks that tables hide the floor's fill and label.

## 2026-12-03 · T08 · Depth and occlusion: the module, three phone attempts and their fixes

**What was done.**

- Spec `viewer-depth/` with properties D1 to D6, and an optional module, `createDepthModule()`:
  - `depth/frame.ts`, `geometry.ts` and `rules.ts`, all pure: reading the CPU depth buffer at view coordinates, the view geometry, normals on a ring of neighbours (DepthLab, Algorithm 1), the bias towards the camera, the floor band, freshness and when depth should run.
  - `depth/occlusion-pass.ts`: a full-screen pass, drawn first, that writes only depth. Real things closer than the content hide it.
  - The WebXR adapter copies each CPU depth frame and pauses depth sensing whenever nothing uses it.
- hello-ar lists depth as optional and has a "Detrás de lo real" toggle in its settings.
- A desktop test injects a wall: at 0.5 m it hides the cube, at 3 m it does not.
- Design rules TR-14 to TR-17.

**Findings** (FN-019).

- The first phone attempt failed: Chrome accepts `pauseDepthSensing()` only inside an XR frame, so the session ended and the app fell back to the 3D view. The guided runner took that for AR.
- In the second attempt depth never ran: the quality tier was `low` from the start (49.7 °C), and the low tier paused depth without telling anyone.
- In the third, depth ran (160 × 90, all points valid):
  - Seen from below, the table edge cut the cube's base in buffer-sized steps, so occlusion lines up with the room.
  - A hand in front did not hide the cube. Depth from motion is weak on moving objects without a time-of-flight sensor; that this is the cause is **not verified**.
  - The table top's noise cut the cube's base.
  - From below, the cube showed through the table top.
  - The floor band grew to 20 cm.
  - Depth cost about 6 fps for the first 10 s.
- Fixes:
  - pause and resume inside the XR frame;
  - a notice when occlusion pauses for the tier, and `lowTier: 'keep'` (used by hello-ar);
  - the band also covers the surface the content rests on, counts only points within 10 cm, and is at most 12 cm;
  - table tops stay as depth-only surfaces after placement, with a desktop test that fails without them;
  - steps run on the capture's clock;
  - the runner survives failed page calls.
- A property test found that one bad neighbour on a steep plane bent the ring normal by 5.5°; normals now drop outliers in two passes, and the counterexample stays as a fixed example.

**The IDE closed by accident** during the e2e run of the uncommitted fixes. Afterwards the agent checked:

- every job status file had finished;
- no raw stills were left on disk;
- the last phone session's folder was complete (27 stills, contact sheet, samples, summary);
- the phone was back at the app's intro, with no AR session and no screen lock held;
- the only processes left were other programs and the new IDE's own device server.

The dev server had closed with the IDE; the next guided test asks for it. The interrupted checks were run again from the start.

**Numbers.** 163 unit and property tests and 18 e2e tests (2 new for depth) on the desktop. On the phone: a 160 × 90 depth buffer, 100 % valid, at most 219 ms old.

**Evidence:** measured (FN-019); verified (D1 to D6; `depth.spec.ts`: the injected wall, and the table top seen from below, which fails without the fix). On the phone, the fixes are **not verified** yet.

**Next.** A phone re-check: the cube's base on the table, the view from below the table, and the depth under the screen centre while a hand is held still in front.

## 2026-12-03 · T08 · Re-checks on the phone, the limit of depth, and task 8 done

**What was done.** Two guided re-checks (FN-020), a fix for the view from below, and a more honest hint in hello-ar.

**Findings.**

- The cube's base stayed whole on the table in every still, so the support band works.
- From below the table, the cube was hidden at first, then its lower part showed under the table's edge: the support band, 11 cm at that moment, had removed the real edge. The band now applies only while the camera looks down on the surface; on the phone this is **not verified** yet.
- A hand held still between the phone and the cube never entered the depth map: in 33 samples, the depth at the cube's screen point was the table behind it. On this phone, occlusion is for still things. TR-14 says so, and hello-ar's toggle now reads "Objetos quietos delante tapan el cubo".
- Steps on the capture's clock exposed one more delay: the capture started 8 s before `record_start` returned. The page connection now comes first.

**Decisions.** None new. The heat was recorded each time (up to 49.9 °C) and no test stopped (ADR-018).

**Numbers.** One 60 s and one 36 s session; 45 stills; 58 page samples; 25 to 28 fps with depth on.

**Evidence:** measured (FN-020: base, view from below, the hand, frame rate); verified (desktop tests of T08). Milestone M-012.

**Next.** T09: marks, spaces with two-point realignment, far placement. Its first phone session also re-checks the view from below the table.

## 2026-12-03 · T09 · Marks, spaces with two-point realignment, far placement (desktop part)

**What was done.**

- Spec `viewer-places/` with properties F1 to F3, M1 and A1 to A5.
- Pure modules in `skeleton/packages/viewer/src/places/`:
  - `far.ts`: the screen-centre ray against the known floor, refused less than 3° below the horizon or beyond 60 m, with the distance error a 0.5° pitch error makes;
  - `align.ts`: a frame from two reference points (origin at the first, x towards the second), realignment from the same two points in another session, the mismatch check (max(5 cm, 5 %)) and the expected error at a distance;
  - `marks.ts`: add, undo, remove and clear with unique ids and a limit;
  - `space-schema.ts`: the zod contract of a saved space.
- `createMarksModule()`: app-defined kinds (hello-ar: Peligro, Salida, Nota). The bar's Marks level tags what the reticle points at, near or far. Marks are pins with one-line labels, and Undo and Delete all (which asks first) are in the same level.
- `createSpacesModule()`: "Guardar lugar" asks for two named points with "Aquí"; "Volver al lugar" asks for them again, says when they do not match, and states the expected error at the farthest mark. Spaces are kept in local storage.
- The viewer gained:
  - a far candidate (`placement.far` in the manifest), never behind a wall;
  - `ctx.candidate()` and `ctx.setAiming()`, so tools can aim with the reticle after placement;
  - a `session` phase for tools;
  - session hooks for modules.
- Design rules PL-01 to PL-03.

**Findings.**

- In the emulator, a second AR session in the same page had its world tilted by the phone's last pitch (plane normals at 55°), so no horizontal hit was found. The desktop test now reloads the page between sessions, which is also the realistic case for a saved space. Phones level the local space by gravity; this is an emulator quirk, recorded here so the next test does not trip on it.
- Indoors, the floor ray meets a wall before the floor, so far placement would have put targets behind walls. Far targets seen through a stable wall are now refused, with an e2e test in four directions.

**Numbers.** 174 unit and property tests (11 new) and 20 e2e tests (2 new) on the desktop.

**Evidence:** verified (properties; `marks.spec.ts`: two marks added and one undone from the bar; a space saved from two aimed points, the page reloaded, the same points aimed again, and the mark back within 3 cm; no far target behind the room's walls). On the phone: **not verified** yet. The first guided test got no answer at the computer within 5 minutes, and nothing happened on the phone, as designed (ADR-016).

**Next.** The two T09 phone tests: save, then return after a reload.

## 2026-12-03 · T09 · First phone tests of marks and spaces

**What happened.** Three guided tests and one that got no answer (FN-021).

- **What people pressed.** At 8 s per step, the person reached for the surface button instead of Marks. The two tools shared the verb "marcar", and the floor read "¿Mesa?" from about 1 m. A tap on the scene with the Marks level open gave no answer.
- **The flow works.** With slower steps, the person made 4 marks and saved a place, even after the USB link dropped mid-test.
- **The check works.** Returning in a new page, two attempts with points 0.85 m and 1.42 m apart were refused against the saved 1.71 m.
- **The weak point is the people, not the math.** The saved points were plain floor, so they could not be found again.

**Decisions.** None new.

**Fixes.**

- a large surface well below the camera reads "¿Suelo?" without becoming floor evidence;
- the correction now says "corregida";
- a tap while a tool aims answers "Usa los botones de abajo";
- returning, the second point shows the live distance from the first next to the saved one;
- the guided runner waits out a dropped USB link.

**Numbers.** 174 unit and property tests and 20 e2e tests passing. On the phone: 4 marks, a 1.71 m place, and mismatches of −86 and −29 cm refused.

**Evidence:** measured (FN-021); verified (desktop tests for every fix). The return with recognisable points (the table's corners) is **not verified** yet: the combined test's window got no answer within 5 minutes, and nothing happened on the phone.

**Next.** The combined test "Lugar: guardar y volver con la mesa", then T09's close and T10.

## 2026-12-03 · T09 · Floor and table consistency, surfaces kept, the Surfaces section, sensors

**What happened.** The person reported four problems after the T09 sessions (FN-022):

- the floor read as a table;
- "Guardar lugar" asked for table corners on a floor;
- surfaces seemed lost after "Reubicar";
- no way to reopen the surface analysis.

The person also asked for a review of every phone sensor the kit could use.

**What was done.**

- **Labels:**
  - Without a floor, another real level at least 30 cm away tells which surface is higher.
  - A small surface 0.6 to 1.0 m under the camera reads "¿Suelo o mesa?" in a neutral colour, instead of "¿Mesa?".
  - A semantic label from the platform decides when there is one.
  - When the floor is found, moves or is dropped, every height is measured again and the line says so.
- **Reflections:** a surface whose sample points were seen through a wall or another surface is a reflection. A detected floor held by a reflection is chosen again at once (TR-05).
- **Corrections:**
  - The choices fit the orientation and include "Automático".
  - An answer against the heights asks once more: a floor with a real surface 30 cm or more below it, or a table at floor level (TR-04).
- **Surfaces kept:**
  - Stable surfaces wait 60 s for their plane, and an empty report does not count as unseen (TR-01).
  - A desktop test places, presses "Place again" and finds every key and the correction still there.
  - A bug found on the way: a correction dropped the camera positions the reflection rules use.
- **Surfaces section** (`ctx.ui.surfaces.item()`, TR-18): the review over the placed content, with three actions: correct, find the floor again, forget all. hello-ar has it in Settings.
- **Places:**
  - The default points are two fixed corners on any surface.
  - The line names the surface under the ring.
  - The saved space records what each point lay on, and says it when returning.
  - A ring at the saved distance shows where point 2 must be.
- **Sensors:**
  - [`skeleton/docs/sensors.md`](../../skeleton/docs/sensors.md) lists every source with the need it serves and its evidence.
  - ADR-019 keeps WebXR first.
  - Code changes: semantic labels are passed through; the orientation capability reports `absolute` when a compass source exists; development builds count motion events during AR.

**Decisions.** ADR-019. The second question on contradicting answers is a stated exception to UI-06.

**Findings.**

- The floor's height was always measured; only its label was a guess, made below the 1.0 m rule.
- Compute Pressure gave no reading on the team's phone.

**Numbers.**

- Phone telemetry: 32 of 117 samples in the two T09 sessions had a table and no floor.
- Battery read in all 506 samples that carry it; wake lock held in 490.
- Tests: 191 unit and property tests in 21 files; 21 e2e tests passing.
- Line width: `layout.spec.ts` caught two Spanish lines too wide for a 360 px screen. A 49-character line overflowed locally. A 40-character line fit locally but overflowed on CI, whose fonts are wider. New Spanish lines are now at most 38 characters.
- The first CI run also showed a stale state: "Buscar el suelo otra vez" was painted as disabled while no floor was known, and stayed so after the floor came back. That action is now always enabled, and the section's line repaints when the list of surfaces changes.

**Evidence:** verified on desktop (properties S11 to S14; `surfaces.spec.ts`, `marks.spec.ts`, `layout.spec.ts`); measured (FN-022 counts). Every change is **not verified** on the phone yet.

**Next.** A phone session for FN-022's open points and the combined place test, then T09's close and T10.

## 2026-12-03 · T09 · Phone session for FN-022: video capture, Chrome closing after "Reubicar"

**What happened.** The person asked for recordings with more frames than one still every 2 s, so that subtle movement shows. Guided tests now use video by default, at 10 Mbps (FN-023). The FN-022 test ran with it.

**Findings (FN-023).**

- **Verified on the phone:**
  - Settings › Superficies works over the placed cube.
  - "Buscar el suelo otra vez" re-measures every height and says so.
  - Surfaces survive a 12 s loss and "Reubicar".
- **Chrome's main process aborted** about 7 s after "Reubicar". The person landed on the home screen.
  - Chromium's source shows a race between deleting an anchor and the frame's anchor data.
  - The viewer no longer deletes anchors during a session.
- **The video's end was lost:** the computer's disk was full, and the tool deleted the phone's copy without checking the pull. Both are fixed, and `recover.ts` rebuilt 2908 frames.
- **Not tested:**
  - the floor seen from a chair before any floor is known (AR started standing);
  - the second question for an answer against the heights (the person did not press ◇).
- **Open:** the floor memory keeps the lower of two floor planes 5 to 8 cm apart, while finding the floor again takes the larger one. The table's height moved by 8 cm.

**Agent's mistake.** A 2 s reference recording, made without asking, captured another app on the phone. It was deleted at once, and the skill now forbids recordings outside an accepted test.

**Numbers.**

- Video: about 26 frames a second, against 0.5 with stills.
- Viewer: 12 to 24 frames a second at 56 to 58 °C skin.
- `devicemotion` during AR: 29 to 60 events a second.
- Tests: 191 unit and property tests; the surfaces e2e test now also checks that no anchor is deleted.

**Evidence:** measured (FN-023); verified (desktop tests for the anchor and capture fixes). That the anchor race caused the crash is **not verified**.

**Next.** Another phone session: start AR seated, press ◇ on the table, and "Reubicar" after a loss again, with a 720 × 1600 video.

## 2026-12-03 · T09 · Seated start verified; a floor that sank toward its mirror image

**What happened.** The person freed disk space, and the seated test ran with a 720 × 1600 video at about 32 frames a second (FN-024).

**Findings.**

- **Verified on the phone:**
  - Seated, the floor read "¿Suelo?", never "¿Mesa?". It became "Suelo" with the line "Suelo hallado" once the camera rose.
  - Marking the table as floor asked "¿Es el suelo? Hay otra superficie 81 cm más abajo".
  - "Reubicar" after an 11 s loss kept every surface, and Chrome stayed open.
- **New problem:**
  - On the sunlit glossy floor, a mirror image of the floor appeared 24 cm below it, and the viewer ignored it as a reflection.
  - The platform's floor plane then sank 22 cm in 40 s. The cube's plane-attached anchor followed it, and the cube sank into the real floor.
  - The table read 103 cm instead of 80.

**Decisions.** ADR-020:

- content is anchored in the session's world at the snapped pose;
- a stable horizontal surface does not sink more than 4 cm (TR-02, TR-07);
- world corrections move the kept heights, and "Buscar el suelo otra vez" releases them.

**Numbers.**

- Floor plane −0.81 → −1.03 m; table plane −0.01 to 0.00 m.
- Anchor moves of 9, 5, 8 and 5 cm.
- Frame rate while tracking: 12.5 to 28.2 per second at 52.8 to 54.7 °C skin.
- Unit and property tests: 4 new properties (S15) in `levels.test.ts`.

**Evidence:** measured (FN-024); verified on desktop (S15, e2e). The fixes are **not verified** on the phone yet.

**Open.** Seated, floor chips showed over parts of the real table, because the table's detected plane was only 0.11 m².

**Next.** The same floor in daylight with the cube placed for 60 s (does it stay on the floor?), then the combined place test, T09's close and T10.

## 2026-12-03 · T09 · Depth checks the height under placed content; the no-sinking rule is withdrawn

**What happened.** The test on the sunlit glossy floor with the FN-024 fixes did not hold (FN-025).

- In the first session the floor plane rose 10 cm after placement, and the cube, held at the first height, stood inside the floor.
- In the second session the platform reported floor planes over 61 cm of height. The no-sinking rule held some at wrong high reports, so they read "Mesa".
- The return to the saved place was refused, 7 cm off.

**What was done.**

- **The no-sinking rule was removed.** TR-02 is back to the platform's heights; ADR-020 is marked as accepted in part.
- **Support check (TR-19, ADR-021):** while content is placed and depth is fresh, the depth module measures the median height of depth points around the content's base. Three agreeing measurements confirm it.
  - The content moves onto that height when it is 3 cm or more away, and the move is announced.
  - On the floor, the floor memory becomes a floor measured by depth. Planes do not move it.
- **Development helper:** `injectFloor(y)` simulates depth of a horizontal floor, used by a new desktop test.

**Decisions.** ADR-021.

**Numbers.**

- First session: floor plane −0.99 → −0.89 m; the cube was hidden from 13 to 22 s.
- Second session: planes from −0.87 to −1.48 m; held up to 33 cm above their reports.
- Place: saved 1.24 m, returned 1.17 m.
- Tests: 2 depth properties (D7, D8), 1 floor-memory property (S16), 1 e2e test.

**Evidence:** measured (FN-025); verified on desktop (D7, D8, S16, `depth.spec.ts`). The support check is **not verified** on the phone.

**Next.** A phone test of the support check on this floor, then the place test again, T09's close and T10.

## 2026-12-03 · T09 · The support check holds the cube on the floor; a noise gate for it

**What happened.** The phone test of TR-19 ran on the sunlit glossy floor (FN-026).

- The cube stayed whole on the floor for the whole session.
- The floor measured by depth gave the table 82 cm, against about 84 cm by the person's estimate.
- One noisy episode moved the cube 12 cm down for 7 s.
- The return to the place was not reached: the test's fixed step times left no time for the table to appear in the second session.

**What was done.** The support check skips measurements whose heights spread more than 4 cm, and waits 3 s after each move. A property test covers the gate.

**Numbers.**

- Six moves: +5, −12, +3, +4, +5 and +4 cm.
- From 23 to 97 s the cube stayed put; depth was within ±1.5 cm of its base in 19 of 24 sampled measurements.
- Floor: −1.21 m by depth, against −1.29 m from the plane.

**Evidence:** measured (FN-026); verified on desktop (D7 with the gate, `depth.spec.ts`). The gate is **not verified** on the phone.

**Next.** The place test again, with time for the table to appear in both sessions.

## 2026-12-03 · T09 · A pinned camera dimmer; clearer places

**What happened.** Two requests from the person.

- **A camera dimmer:** an ultra-simple control to darken the camera so models stand out, placed where it fits best, possibly in a bubble with viewer settings.
- **"Guardar lugar":** the person was confused by it: what it keeps, which points to use, why saving was refused, and why returning always failed (FN-027).

**Decisions.** ADR-022 and rule UI-11.

- Viewer settings that act with one tap are **pinned** at the right end of the bar, outside the scroll.
- A top-corner button and a floating bubble were rejected. They break UI-01, they sit in the hardest place to reach with one hand (Hoober 2013), and the bubble would stack a panel over the scene (UI-02).
- The dimmer is a full-screen quad drawn before the content, so only the camera darkens. It steps through 100, 65 and 35 % of the camera visible, and the label shows the value.
- It never dims while scanning, during a loss or in the 3D view.

**What was done.**

- **Dimmer:** `ui/dimmer.ts` and `bar.pin`, with the manifest's `dimmer` (steps, or `false`). Property P6 and a new e2e test cover it.
- **Places:**
  - the line says what a place keeps;
  - saving is always offered, with a replace question;
  - return guidance by surface;
  - the tolerance is max(8 cm, 6 %), and near misses up to 20 cm offer "Usar igual" first.

**Numbers.** 17 e2e tests in the stages, marks and layout suites pass, plus the new properties (P6, near miss).

**Evidence:** verified on desktop. The dimmer's look and cost on the phone, and the new place flow, are **not verified**.

**Next.** A phone test of both, then T09's close and T10.

## 2026-12-03 · T09 · The dimmer works on the phone; steadier support and point presses

**What happened.** FN-028:

- The dimmer darkened the room and left the cube bright, at an unchanged frame rate.
- The replace question appeared as designed.
- The first support move was 8 cm off, made before depth from motion had settled.
- Repeated presses of "Aquí" made "Muy cerca" appear.

**What was done.**

- The support check waits 2 s after depth becomes fresh and needs four agreeing measurements.
- A second press of "Aquí" within 700 ms is ignored, and a second point within 10 cm of the first asks to move the ring.

**Evidence:** measured (FN-028); verified on desktop (unit tests, `depth.spec.ts`, `marks.spec.ts`).

**Next.** Two phone runs, one to save the place and one to return to it.

## 2026-12-03 · Planning · How to bring a saved place back: place cards and aligners

**What happened.** The person asked whether "Guardar lugar" means that Z-Day Drill would need taps at every spot of a route. It does not. Only the home mode realigns, once per session; street mode works by stops, and the beach uses two taps on the waterline (ADR-005 to ADR-007).

The person then proposed a printed QR at the household's safe spot, generated by the app, as a general viewer feature. They asked whether a light scanner outside AR would avoid the cost of the camera in AR, and whether a ghost image of the saved view would help.

**Findings.**

- A scan outside AR can identify the place, but it cannot give the card's pose in the AR session: the session's coordinates start with it, and ARCore holds the camera during AR.
- The camera image inside AR needs WebXR Raw Camera Access. A known Chrome 147+ crash with three.js projection layers needs a workaround, and its cost on our phone is not measured.
- A semi-transparent preview image helped people find points outdoors, while an arrow did not (Rovira et al. 2020). Matching a viewpoint precisely by eye is the problem rephotography tools solve with computed guidance (Bae et al. 2010).

**Decisions.** ADR-023, proposed:

- **The card:** a printed place card with a QR link.
- **Opening it:** it opens the app with the place loaded, at no AR cost.
- **Aligning, one of three ways behind one interface:**
  - one tap on the card's crosshair, with the yaw from the wall;
  - card detection with the camera, only while aligning;
  - two points.
- **Large spaces:** one reference per room or every 4 to 5 m of a corridor.
- **Help to find the spot:** a small reference photo where the camera is granted.

**Evidence:** documentation and two papers (sources.md); nothing on the phone yet.

**Next.** The two-part place test with two points; then a short phone test of camera access and of a known start pose; then the team's decision on ADR-023.

## 2026-12-03 · T09 · A saved place comes back on the phone

**What happened.** FN-029 records the two-part place test and the person's own run.

- **Part 1** saved a place on the table. The floor memory took a surface about 35 cm above the real floor, so the table read 47 cm.
- **Part 2** went wrong twice:
  - The person corrected what looked like the table, but the correction went to the floor plane under it. The hit had most likely passed through an undetected part of the table.
  - After a restart, ARCore reported planes at impossible heights. The person then accepted a pair 2.1 m off with "Usar igual", and the line claimed ±7 cm.
- **The person's own run** used two door-frame corners on the floor as the points, aimed from spots they could stand on again. The place came back in a new AR session at the first try, and every mark they looked for was in its place.

**Decisions.**

- A pair more than 20 cm off the saved distance is a different pair. Only "Marcar de nuevo" is offered, because using it would put every mark in the wrong place.
- An accepted near miss counts in the error line: each tap is assumed off by half the difference, never less than 2 cm.

**What was done.**

- `returnErrorM` in `places/align.ts` with property A6; the mismatch level in `places/spaces-module.ts`; a mismatched pair in `marks.spec.ts`; PL-03 updated.
- CI's e2e job had failed since commit 28b5c17 without being noticed. Two tests were at fault, and both passed on the team's machine:
  - **The dimmer test** ran out of its 60 s. With software WebGL the page runs at about 10 frames per second, which the agent reproduced locally with SwiftShader. Its limit is now 150 s. The marks test, longer with the refused pair, got 300 s for the same reason.
  - **The surfaces test** expected the floor's source to be `detected` after "Automatic" and "Find the floor again". With the cube on the floor, depth confirmed the floor first (TR-19), so the source read `depth`. The test now accepts either source, and checks that a floor was found from nothing after "Find the floor again".

**Numbers.**

- Return: 0 cm difference on a 0.69 m pair, 6 marks restored, ±24 cm estimated at a mark about 3.8 m away.
- Failed pair: 2.66 m against 0.56 m saved.

**Evidence:** measured (FN-029); the return's accuracy is **verified** by the person's eye and **not measured**. The fixes are verified on desktop (A6, `marks.spec.ts`).

**Next.** A far mark and a mark on a wall on the phone (viewer-places 8b). Open from FN-029: hits through an undetected table, and a raised surface taken as the floor.

## 2026-12-03 · T09 · A mark on a wall; far targets now need depth to agree

**What happened.** FN-030 records two phone tests.

- A mark on a plain wall worked.
- Facing that wall before it was found as a plane, the viewer offered a far target 6 to 7.6 m behind it. Rule PL-01 refused points behind walls only when the walls were planes.

**Decisions.**

- Where depth is available, it vetoes far targets. A median depth closer than the far point by more than max(0.5 m, 25 %) means something real stands in front.
- Without depth, or with too few readings (an open floor beyond depth's 8 m), nothing is vetoed.
- Asking keeps depth running, and the target waits at most 1.5 s for a first depth frame.
- The veto is a guard that a module registers (`ctx.setFarGuard`). The viewer core stays free of depth code, and an app without the depth module keeps the old behaviour.

**What was done.** `farBlockedByDepth` in `places/far.ts` with property F4; `farCheck` in `depth/module.ts`; the far candidate in `app.ts` asks the guard and logs `far-guard` events; a new test in `depth.spec.ts`; PL-01 updated.

**Numbers.**

- Before the fix: far targets 4.8 to 7.6 m behind a wall 1.5 to 2 m away.
- After the fix: refused at 7.4, 14.6 and 5.5 m with a wall in view, and allowed at 2.1 m on the real floor.

**Evidence:** measured (FN-030); verified on the phone (the plain wall refused) and on desktop (F4, `depth.spec.ts`). A far mark beyond hit-test is **not verified** on the phone. Hit-test reached 6.8 m indoors, so it moves to roadmap task 26 (beach AR).

**Next.** T09 can close once the team agrees that the outdoor far mark belongs to task 26. Then T10.

## 2026-12-03 · T09 · Closed, with what stays open

**What happened.** The person agreed to close T09 and to move the outdoor far mark to roadmap task 26.

**What T09 delivered**, each verified on the phone:

- marks on the floor and on a wall (FN-021, FN-030);
- a place saved and recovered in a new AR session (FN-029, M-013);
- a refused pair that no longer moves marks (FN-029);
- far targets refused in front of a wall that is not yet a plane (FN-030).

**Phone checks closed** by earlier field notes: viewer-surfaces 18 (FN-023, FN-024), viewer-depth 11 (FN-026, FN-028) and viewer-ui 11 (FN-028).

**What stays open** is listed where the work belongs, as unchecked items:

- **viewer-surfaces O1 to O6:**
  - hits through a table that is not yet a plane;
  - a raised surface taken as the floor;
  - floor planes at many heights on the glossy floor;
  - the floor memory against "Find the floor again";
  - a session with impossible heights;
  - a wall mark without a surface name.
- **viewer-places:**
  - 8c: the outdoor far mark;
  - O1 to O5: the error at returned marks is not measured; several named places; content saved with a place; place cards (ADR-023); a better default wording for the points.
- **device-tools 7:** a step's text hides the line it asks the person to watch.
- **Roadmap task 22:** the team's decision on how the home mode realigns, with two points or with place cards.

**Evidence:** the field notes cited above; `npm run logbook:check`.

**Next.** T10: the asset contract, loader, LOD and validation CLI.

## 2026-12-03 · T10 · One asset contract, the hk command and a loader with levels of detail

**What happened.** T10 started from its own spec (`.kiro/specs/assets/`), after T09 closed.

**Decisions.** ADR-024: every model ships with an `asset.json` file, checked before the app runs, never corrected at run time.

- **Axes and size:** glTF 2.0's axes (metres, +Y up, front facing +Z), the pivot at the centre of the base, and a declared real size checked within 3 %.
- **Budgets:** Scene Viewer's: 100,000 triangles at most, a warning above 50,000 in the most detailed level, 10 materials, 2048 px textures, 10 MB recommended and 15 MB at most.
- **Levels of detail:** 1 to 4 levels, each with the share of the view's height from which it shows. The loader turns the shares into distances for the camera's own field of view, with 15 % hysteresis, and loads the least detailed level first.
- **Formats:** Meshopt geometry and WebP textures; KTX2 waits for the Studio (T13).
- **License:** an SPDX identifier and an author are required. CC BY also needs a source or attribution text, and no-derivatives licenses get no simplified levels.

**What was done.**

- **`@hauntkit/assets`:**
  - `schema.ts` (zod, exported to `asset.schema.json`, with a drift test);
  - `check.ts` (every problem with a code, a severity, its file and the fix);
  - `lod.ts`, `credits.ts`;
  - `loader.ts` (`loadAsset` with three.js `LOD` and the Meshopt decoder).
- **`@hauntkit/cli` (`npm run hk -- assets …`):**
  - `validate`, `lod`, `schema` and `sample ghost`, with glTF Transform 4.5.1 and meshoptimizer 1.3.0 (pinned; versions from the npm registry);
  - `npm run assets:check` added to `verify`, the job runner and CI.
- **Hook:** `validate-asset-on-save`.
- **hello-ar:**
  - a ghost written by code (CC0), with three Meshopt-compressed levels of 22,816, 5,880 and 1,654 triangles (112, 39 and 15 KB);
  - Settings › Model with the model's credit line, and `?model=ghost`.
- **Docs:** design rules AS-01 to AS-03; sources section 8.

**Numbers.** 10 property and unit tests for the contract (AS1 to AS7), 4 for the CLI and 2 e2e tests, all passing on the first run. Validation of the ghost: 0 errors, 0 warnings.

**Evidence:** verified on desktop (`assets.test.ts`, `cli.test.ts`, `assets.spec.ts`). On the phone, load time, frame rate and the level switches are **not verified** yet.

**Phone (FN-031).**

- The ghost showed 88 ms after loading started; all three levels were in at 131 ms.
- It stood at its real size, facing the person.
- The switching distances came from the phone's own field of view: 0.86 and 2.69 m, about 70°.
- The person stayed 1.3 to 2.1 m away, held by the USB cable, so level 1 showed throughout. Switching on the phone is **not verified** yet (assets task 10).

**Next.** A level-switch test with room to walk, then T11, crowds.

## 2026-12-03 · Planning · A large space: what broke, and the changes proposed for approval

**What happened.** The person tested in a university courtyard and asked for three changes:

- a way to evaluate a corrected surface again, instead of striking it out for good;
- the settings button as a gear in the bottom-right corner that unfolds its items vertically;
- an explanation of why the viewer has no landscape mode.

FN-032 records the tests.

**Findings.**

- Floor planes lay at heights from −1.0 to −1.6 m across one courtyard.
- One floor answer hid five floors of up to 77 m² as "reflections", because the mirror rule of TR-05 and the person's floor height apply to the whole space.
- An area marked "No es superficie" cannot be taken back without forgetting every surface.
- The app's settings button is out of view at the end of the row.
- The viewer has no orientation handling: portrait was assumed, never decided.

**Proposed (awaiting the person's approval):**

- **Surfaces:**
  - floors measured locally, near each surface;
  - the mirror rule only under the marked floor's outline;
  - no tables above 4 m²;
  - "Volver a evaluar" for every answer, ignored surfaces kept visible and selectable;
  - an answer dropped when the platform merges its surface into one more than twice as large.
- **Settings:** a viewer-owned gear pinned at the bottom-right of the bar, unfolding a vertical column of the viewer's and the app's settings (a new ADR, revising ADR-022).
- **Orientation:** a manifest option `portrait`, `landscape` or `any`, with a landscape layout and a phone test of rotation during AR.

**Evidence:** measured (FN-032); the causes are verified by reading the code. Nothing is changed yet.

**Next.** The return to the saved place (test 3), then the approved changes, then T11.

## 2026-12-03 · T06 · Floors are local in a large space, and answers can be taken back

**What happened.** The person approved the changes proposed after FN-032. This entry covers the surfaces.

**Decisions.** Rule TR-20; TR-04, TR-05 and TR-18 revised.

- **Local floors:** a surface's height counts from the nearest floor within 5 m, not from one floor for the whole space.
- **What stands as a floor on its own:** a surface the person or the platform marked, one 1.0 to 2.2 m below the highest camera point, or one of 4 m² or more at least 0.6 m below it. A candidate with a real level 30 cm or more below it nearby stays furniture.
- **No large tables:** nothing of 4 m² or more is a table.
- **Mirror images:** a lower plane counts as a mirror image only under the floor the person marked, or within 2 m of where depth measured the floor.
- **The floor memory** takes evidence only within 5 m of the camera, and far placement aims at the floor under the person.
- **Answers that expire:** an answer is dropped when its surface grows beyond twice the area the person saw, and the line says so.
- **Taking an answer back:**
  - "Automático" became "Volver a evaluar", first after "No es superficie".
  - Such an area stays outlined in grey and reachable under the reticle.
  - Settings › Superficies gains "Volver a evaluar todas", asked first.

**What was done.**

- `LOCAL_FLOOR` and the floor anchors in `surfaces/classify.ts`.
- `RENEW_GROWTH`, `floorNear`, `reevaluateSurfaces` and local floor evidence in `surfaces/system.ts`.
- `correctedAreaM2` in `surfaces/tracker.ts`.
- `distanceToPolygon` in `surfaces/polygon.ts`.
- The depth floor records where it was measured.
- The struck outline in `ui/surface-overlay.ts`.
- Properties S17 to S20 in `surfaces/local.test.ts`, and a new `surfaces.spec.ts` test.

**Numbers.** 223 unit and property tests pass, plus the surfaces, depth, marks and stages e2e suites (13 tests).

**Evidence:** verified on desktop. In a large space on the phone, **not verified** yet (viewer-surfaces task 24).

**Next.** The settings gear with its vertical column, then the orientation option.

## 2026-12-03 · T05 · Settings behind one gear in the bottom corner

**What happened.** The person asked for:

- the settings as a gear in the bottom-right corner, only the icon, unfolding its options vertically;
- the camera dimmer inside that list;
- an option for the left hand.

**Decisions.** ADR-025 (it supersedes ADR-022's placement); rule UI-12 added, UI-11 revised.

- **The gear belongs to the viewer:** every app gets the same control in the same place, and adds its settings to it.
- **The column:**
  - it grows upwards from the gear, the dimmer closest, with a short staggered rise;
  - toggles, choices and sliders act in place;
  - entries with a level open it in the bar, and the column steps aside;
  - a touch outside closes it and places nothing.
- **"Mano izquierda"** moves the gear and the column to the left corner, and the choice is kept on the device.
- **What it costs:** the column covers the scene's lower corner while open. ADR-022 had rejected that; ADR-025 accepts it because the person opens the column on purpose.

**What was done.**

- `bar.settings` and `paintSettings` in `ui/bar.ts`: opening or closing the column never rebuilds the row, so a closing touch on a root button still reaches it. This bug was found by `stages.spec.ts`.
- `ctx.ui.settings.add`, and the viewer's entries `hk-dim`, `hk-surfaces` and `hk-hand`.
- hello-ar's settings moved into the column.
- `layout.spec.ts` measures the column at three widths in both languages; a new test covers the touch outside and the left hand.

**Numbers.** The e2e suites pass one spec at a time (39 tests). The disk had 0.1 GB free during the first full run, and Node ran out of memory.

**Evidence:** verified on desktop. On the phone, **not verified** yet (viewer-ui task 13).

**Next.** The orientation option.

## 2026-12-04 · T05 · The app chooses its orientation; landscape gets a side column

**What happened.** After the university tests the person asked why the viewer could not be used sideways, and approved an orientation option with portrait as the default. The viewer had been built for portrait only without any decision saying so: an omission.

**Findings.**

- **Chrome keeps the start orientation.** We read Chromium's `XrImmersiveOverlay.java` and `ArOverlayDelegate.java`. When the AR surface is ready, Chrome locks the screen to its current orientation, and it refuses `screen.orientation.lock()` during the session. Read from the source, **not verified** on the phone yet.
- **The lock API does not help before AR either.** It needs fullscreen, and `requestFullscreen()` consumes the tap that `requestSession()` needs.
- **The ARCore guidelines** ask for both modes where possible, or the one best for the experience, and say to rotate the UI rather than cut the camera feed.
- **The first university session does not settle it.** Its plan asked for the phone sideways for 10 s at 108 s. The screen read `portrait-primary 392×872` in all 143 samples. The video from 104 to 126 s does not show the phone turned, because the person was placing marks at that moment. Two phone plans are ready for the check: `orient-1-portrait-lock` and `orient-2-landscape`.

**Decisions.** ADR-026; rule UI-13 added, UI-01 points to it.

- **Manifest:** `orientation` is `portrait` (default), `landscape` or `any`.
- **Before starting:** on a phone held the other way, the start screen asks the person to turn it, with a hint about auto-rotate, and keeps the start button disabled. A desktop window is never asked.
- **During the session:** in the 3D view, a phone turned the other way gets one warning line.
- **Landscape layout:** the same bar becomes a column on the right edge (left with "Mano izquierda"). Crumbs are on top, the row scrolls down, and the gear sits at the bottom corner. The line runs along the bottom of the scene. The settings column opens beside the bar's column.

**What was done.**

- `ui/orientation.ts` (`screenShape`, `rotateTo`, `barLayout`) with property P7.
- `isHandheld` in `platform/device.ts`, and the turn request in the start screen.
- `bar.setLayout`, `bar.insets` and the `.hk-ui--side` styles. Arrows and labels now keep out of the bar on any edge through `setInsets`. Modules read `ctx.ui.insets()`; the marks module does.
- The events `orientation` (at each session start, with `screen.orientation.type`), `rotate-request` and `ui-layout`, for the phone check.
- hello-ar takes `?orientation=landscape` or `?orientation=any`.
- `orientation.spec.ts` (12 tests). It measures the side column at 780 × 360, 852 × 393 and 915 × 412 in both languages, the left hand, an edge arrow beside the column, and the turn request on an emulated touch phone.

**Numbers.** At 852 × 393 in Spanish the root column is 111 px wide, 13 % of the width (**measured** in the emulator). 226 unit and property tests pass (152 in the viewer), and all 40 e2e tests pass one spec at a time.

**CI got slower, not the viewer.** After this change, CI's e2e step took 665 to 757 s, against 444 to 483 s before, on the same runner image. Every test slowed, including 3D-view tests that run before the new spec. The dimmer test then hit its 150 s limit. Locally, with software WebGL as on CI, the frame rate is the same before and after the change: 10 fps in the emulator and 42 to 45 fps in the 3D view (**measured**, two runs each). We raised the limits of the long emulator tests: dimmer and Relocate to 300 s, marks to 420 s, two others to 150 s.

**Evidence:** verified on desktop with Playwright. Chrome's lock and the layout on the phone are **not verified** yet (viewer-ui task 15).

**Next.** The phone check of the gear and of orientation, when the phone is connected; then T11 (crowds).

## 2026-12-04 · T05 · Phone check of the gear and of orientation

**What happened.** Two guided tests on the FN-001 phone (FN-033): a portrait app held sideways during AR, with the gear, and a landscape app with the side column.

**Findings.**

- **Chrome keeps the start orientation.** Held sideways for about 27 s, a portrait session read `portrait-primary 392×872` in all 97 samples. The room turned on a screen that stayed portrait, and tracking held. This confirms the Chromium source behind ADR-026: in AR, the orientation is decided on the start screen.
- **The turn request works.** The landscape app asked to turn the phone, and the session then ran in `landscape-primary 872×392` with the side column 111 to 147 px wide and the gear in the bottom-right corner.
- **The gear in portrait.** The person found it without help, stepped the dimmer to 35 %, and moved the gear to the left corner and back.
- **A problem in landscape.** Eight settings did not fit 392 px of height: the column scrolled and "Mano izquierda" was cut off at the top edge.

**What was done.** In landscape, settings that do not fit start a second column towards the scene. `orientation.spec.ts` checks it at 780 × 300 for both hands (13 tests). Viewer-ui tasks 13 and 15 are done.

**Numbers.** Frame rate median 19.6 and 17.7 per second; skin 43.2 to 54.2 °C, recorded and the tests went on (ADR-018).

**Evidence:** FN-033 (measured and verified on the phone); `orientation.spec.ts` (verified on desktop). The second column is **not verified** on the phone.

**Next.** T11 (crowds).

## 2026-12-04 · T11 · Crowds: instancing, shader sway, vertex animation textures, formations

**What happened.** Task 11 adds crowds to the viewer: many copies of one model, for the zombies of Z-Day Drill and the bacteria of Plaque Attack.

**Decisions.** ADR-027; rules CR-01 to CR-03; the viewer-crowds spec.

- **Instancing:** one `InstancedMesh` per mesh of the model, so draw calls do not grow with the crowd. GPU Gems 3, chapter 2 (Dudash 2007) is the source of the approach.
- **Formations:** `cluster`, `ring`, `line` and `grid`, seeded, with a minimum spacing. Members come in an order whose every prefix covers the formation, so a smaller crowd still looks like the formation.
- **Motion in the vertex shader:**
  - sway about the base, with the base still;
  - or a vertex animation texture (VAT): every vertex's position per frame, as half floats.

  Each member has its own phase.

- **The VAT format belongs to the asset contract** (`animations` in `asset.json`). The validator checks the file's size and the level's vertex count. `hk assets vat` bakes code-written motions (`float`, `shamble`) for any model; Blender bakes (task 15) will use the same format.
- **Budget per tier:** 24, 60 or 150 members and 60,000, 150,000 or 300,000 triangles. All crowds keep the same share, and a higher tier never shows fewer. When the tier hides members the person saw, the line says so.
- **On the floor:** `ground: 'floor'` puts members on the floor the viewer knows, even when the model stands on a table. The first screenshots had ghosts standing on the table top and floating past its edge.

**What was done.**

- `crowd/formation.ts`, `budget.ts`, `motion.ts`, `crowd.ts` and `module.ts` in the viewer, with C1 to C6.
- `vat.ts` and `vat-loader.ts` in `@hauntkit/assets`, with AS8 and AS9. `vertices` was added to the GLB summary, and `levelObject` to the loader.
- `hk assets vat`, and the sample ghost's `float` loop (931 vertices × 24 frames, 178,752 bytes).
- In hello-ar, Settings › Crowd: a floating ring (VAT) or a swaying group (sway) of ghosts, or `?crowd=`.
- `crowds.spec.ts` (4 tests).

**Numbers (measured on desktop).** 16 ghosts and 120 ghosts both add 2 draw calls (the ghost's body and eyes). 120 ghosts cost 198,480 triangles. The group of 120 shows 60 members at `medium` and 24 at `low`.

**Evidence:** verified on desktop (unit, property and e2e tests). The frame rate on the phone is **not verified** yet (viewer-crowds task 10, FN-034).

**Next.** The phone check, then task 12 (instant drawing to 3D in the browser).

## 2026-12-04 · T11 · Phone check of the crowds

**What happened.** One guided test on the FN-001 phone (FN-034): the ghost alone, then the floating ring, then the swaying group.

**Findings.**

- **No cost at the low tier.** The phone dropped to `low` before the first crowd. The frame rate was 16.8 fps without a crowd, 17.3 with the ring of 16 and 16.7 with the group (24 of 120 shown), at 50 to 55 °C skin. Each crowd added 2 draw calls.
- **On the floor.** The ring stood on the floor around the placed ghost, each ghost floating at its own pace, and held its place while the person walked around it.
- **A row jumped back after a choice.** "Grupo que se mece" sat past the screen's edge. After the person swiped to it and pressed it, the row jumped back to its start and the chosen option was cut off. Every repaint of a level reset its scroll.
- The person forgot to press "Ninguna" at the end. They say the button works; it is not a fault.

**What was done.** A repaint of the same level keeps the row's scroll, and a level opens showing its chosen option (UI-03 revised). `layout.spec.ts` checks both. Viewer-crowds task 10 is done.

**Evidence:** FN-034 (measured and verified on the phone); `layout.spec.ts` (verified on desktop). The scroll fix is **not verified** on the phone.

**Next.** Task 12 (instant drawing to 3D in the browser).

## 2026-12-04 · Planning · Essential tasks first, and a faster test routine

**What happened.** The submission is due today. The person asked for the pending plan, with each task's importance and estimate, and for a faster test routine that keeps the same coverage.

**Decisions.**

- **Scope:**
  - Essential tasks go first, in roadmap order: 12, 13 (reduced), 14, 15, 17 to 23, 27 to 32.
  - Postponed until after them: 16 (GPU shape provider), 24 (street stops), 25 (tsunami tabletop), 26 (beach AR).
  - T13 is reduced to the view standard and a visual hull from 2 to 4 views, with no part-aware inflation.
  - T10 is closed. The walking level-switch check stays as an optional carried-over item.
- **Home mode (T22):** two points (PL-03, verified in FN-029). Place cards (ADR-023) are not adopted for v1.
- **Tests:**
  - After every change: format, lint, types, unit and property tests, and the e2e specs of the area changed.
  - After every push: CI runs the whole suite, in three parallel shards next to the checks. Its result is read before the next push and always before a new task. A red CI is fixed before anything else.
  - Once per task: the whole e2e suite locally, before the phone test.
  - Rejected: running e2e locally while editing (the tests share the dev server, which reloads on every save), and testing only every two changes (a failure is harder to pin to its change).

**Numbers (measured).** Locally, the whole e2e suite takes about 3.6 min of tests; CI's e2e step took 7 to 13 min with one worker.

**Evidence:** decision only; the CI shards are verified by the next run.

**Next.** T12 (instant drawing to 3D in the browser).

## 2026-12-04 · T12 · Instant drawing to 3D in the browser

**What happened.** A photo of a drawing on paper now becomes a rounded 3D model at its real size, in the browser, for free. That model can be placed in AR, and a crowd can be made of it.

**Decisions.** ADR-028; rules DW-01 to DW-05; the drawing spec.

- **Finding the drawing:** ink is what is darker than the local paper colour by more than Otsu's threshold, so a shadow across the sheet is not ink. A closed outline gives a solid shape, and only the largest piece is kept.
- **Shape:** Poisson inflation, h = √(2u), so each part is about as thick as it is wide (as in Ink-and-Ray and Monster Mash). The front, the back and a wall along the outline make the mesh closed.
- **The asset contract by construction:** the declared height is exact, the base's centre is at the origin, and the drawing faces +Z. The validator's own checks pass at every level.
- **Colours from the drawing:** the front is the photo; the back is the photo blurred, which keeps the colours and loses the face. The first screenshots showed paper-coloured stripes on the sides, so the wall now reads its colour from just inside the outline.
- **Before AR:** the drawing page is reached from the start screen (`links` in the manifest), because the camera app would end an AR session. The link keeps the chosen language; the first e2e run caught it opening in English.
- **Zombies from a drawing:** the VAT bake moved to the asset contract, so the browser bakes the `shamble` loop for the drawing's lighter level.

**What was done.**

- The `@hauntkit/drawing` package, with 8 unit and property tests: segmentation, inflation, mesh, texture, problems, the manifest, and the three.js helpers.
- hello-ar: `drawing.html`, "Mi dibujo" in Settings › Modelo, a crowd of the drawing, and `drawing.spec.ts` (3 tests).

**Numbers (measured on desktop).**

- A 600 × 800 figure becomes a model in about 0.3 s, with 10,400 and 1,696 triangles.
- By step, on a 1,024 × 960 photo: segmentation 83 ms, inflation 32 ms, mesh 49 ms, texture 192 ms. A blur with running sums cut the texture from 726 ms.
- A crowd of 12 of the drawing costs 1 draw call.

**Evidence:** verified on desktop. On the phone, **not verified** yet (drawing task 7, FN-035).

**Next.** The phone check with a real drawing, then T13 (Studio, reduced).

## 2026-12-04 · T12 · Phone check of the drawing

**What happened.** The person photographed a child's drawing of a cat on the phone and set it at 1.72 m (FN-035).

**Findings.** The phone rebuilt the model in 577 ms. The cat stood on the floor at life size, recognisable from the front, and held its place as the person walked around it. From behind it was olive, not yellow: the blur mixed the black lines into the fill. No crowd was made in this test.

**What was done.** Before the blur, line pixels take the fill colour around them. A new test fails without the change. Drawing task 7 is done; the crowd of a drawing stays verified on desktop only.

**Evidence:** FN-035 (measured and verified on the phone); `drawing.test.ts` (verified on desktop).

**Next.** T13 (Studio, reduced).

## 2026-12-04 · T13 · Studio: the view standard and shape from 2 to 4 drawings

**What happened.** T13, at the reduced scope agreed today: the view standard, and shape from more than one drawing, as a reproducible command that writes asset folders.

**Decisions.** ADR-029; rule DW-06.

- **Fitted inflation:** the front's round profile is fitted to the side at every height, instead of intersecting extrusions. A front circle and a side circle give a sphere within 6 % of its volume, where the plain visual hull is 27 % too large. A top drawing cuts the shape.
- **Colours:** each face takes the view it faces.
- **The view standard as data** (ADR-004): the next view and its reason, at most 4 views, the back never for shape, and the thickness asked only with one view.
- **`hk drawing build`:** photos to a validated asset folder, with two Meshopt levels and an optional crowd motion.
- **Dependencies:** `pngjs` 7.0.0 and `jpeg-js` 0.4.4, pinned, to read photos in Node; a phone's orientation tag is applied.

**What was done.** `views.ts`, `hull.ts` and `multiview.ts` in `@hauntkit/drawing`; `image-io.ts` and `drawing.ts` in `@hauntkit/cli`; 8 new tests.

**Numbers (measured on desktop).** A front and a side PNG (300 × 400) become a validated 1.7 m asset in the `cli.test.ts` run; the drawing package's 15 tests take 5 s.

**Evidence:** verified on desktop. The command has no phone part; the Studio page is T14.

**Next.** T14 (Kiro vision tasks, the asset-artist agent, the Studio page).

## 2026-12-04 · T14 · Kiro in the Studio: the asset-artist agent, renders, outline scores and the review page

**What happened.** ADR-003 gives Kiro two jobs in the Studio: interpret the drawings and review the renders. T14 builds both, and keeps the decision with deterministic gates and a person.

**Decisions.** Rule DW-07. No new ADR: this implements ADR-003. Before writing the agent, Kiro's documentation agent gave the current IDE agent format.

**What was done.**

- `render.ts`: five views without a GPU (a rasteriser with texture and light), and each view's outline scored against its drawing.
- `studio.ts`: the `interpretation.json` and `review.json` contracts and the gates. A view below 0.85 is an error, "looks right" cannot list an error, and an approval cannot pass a failing score.
- `hk drawing studio` builds the asset, renders, scores and writes `report.json` and `review.html`. `hk drawing check` checks the files, and the `validate-studio-on-save` hook runs it on save.
- The `asset-artist` agent, the `drawing-to-3d` skill, and attribution for CC BY drawings ("<title>" by <author>).
- Tests: 3 in `studio.test.ts`, 1 more in `cli.test.ts`.

**Tried on a real drawing.** The child's cat from FN-035, copied from the phone's storage (it stays outside git). Interpreted as a humanoid, 1.54 m. Built in 631 ms with 11,696 and 2,020 triangles; front outline 0.958. The review warned that with one drawing the sides and the top stretch the front's colours, and asked for a side drawing.

**Evidence:** verified on desktop, and on a real drawing (measured: IoU 0.958).

**Next.** T15 (headless Blender scripts).

## 2026-12-04 · T15 · Blender rigs a drawn model headless; its walk is baked for crowds

**What happened.** Drawn zombies needed a walk, not only a lean. Blender 5.3 is on the team's computer. It now rigs the model from its own outline and bakes the cycle into the crowds' format.

**Decisions.** ADR-030; rule DW-08. The optional Blender MCP server is postponed.

**Findings.**

- **The legs were missed at first.** The lightest level merged the cat's thin legs into one line. Bones now come from the most detailed level's silhouette, with legs from 6 % of the height.
- **A bug in the earlier crowd loops.** Compressed GLBs keep positions in each mesh's quantised frame, with the scale on the node (0.1499 for the lightest ghost level). The `float` and `shamble` loops had been baked in those units, so the ghost moved about 6.7 times less than designed. Both bakes now go through the node's matrix, and the ghost was re-baked.

**What was done.**

- `rig.ts` (bones from the outline, welding).
- `rig_walk.py` (heat weights with a distance fallback, `walk` and `zombie` cycles, an optional `.blend`).
- `hk drawing animate`, and node matrices in `levelGeometry`.
- `rig.test.ts` (3 tests), and a Blender test in `cli.test.ts` that runs where Blender is found.
- The skill updated.

**Numbers (measured).** On the FN-035 cat with `zombie`: hips, spine and both legs; heat weights; 1,244 vertices × 24 frames in 6.8 s. The feet travel 8.1 cm, the loop's seam is 4.6 cm, and the lowest point is 2.4 cm above the floor.

**Evidence:** verified on desktop with Blender 5.3.0. The walk on the phone is **not verified** yet.

**Next.** T17 (geo package).

## 2026-12-04 · T20, T23 · Z-Day Drill: a step-by-step earthquake drill with the team's drawn zombie

**What happened.** The team cut the Z-Day Drill to what the demo needs: a menu, marking in AR and the drill. There is no map view, no strict "return to the place", and no tsunami. The zombie came from four drawings on paper (front, back and both sides). The Studio built it and Blender gave it a shamble (T13 to T15). The first build (commit a7e3e65) worked on the phone, and the team liked the viewer and the model. The flow was not clear, though: a red ring with no meaning appeared after the first tap, and dangers and exits were marked in one tool with no order.

**Decisions.** ADR-031 (guide cards over the AR view, in this app only). Tasks 21 (plan mode) and 25 (tsunami) are out of the demo.

**What was done.**

- **The first tap.** The red ring is gone. The tap hint now reads "Tap to start here", and the first guide card opens right after the tap.
- **Four steps, each with a card.** Each card has a big title, our own drawings shown one after another with captions, and "Tap the screen to start". The bar then shows only that step's controls: mark, undo, back, next or skip.
  1. Unsafe spots: windows, balconies, cornices, cables, poles, lifts, glass and shelves.
  2. Safe spots: under a sturdy table, or next to an interior wall.
  3. Escape points on the floor, in order.
  4. The evacuation zone, the meeting point.
- **The zone.** A gold ring on the floor, with a soft glow, a faint light column, a pulse and about 110 sparks rising from it. A shader moves the sparks, so they cost no CPU work per frame.
- **The drill.**
  - A 3, 2, 1 countdown, then "EARTHQUAKE!" in big letters, a red throb on the screen edges and vibration.
  - Zombies rise at every danger.
  - The person drops, covers and holds on for 5 s. That happens in a safe spot within 3 m, or where they are if none is that close, because the source says not to run to other rooms while it shakes.
  - Then "It stopped. Evacuate!": the escape points light up as a trail of gold dots. A wave runs along the trail towards the zone, and the next point pulses. An edge arrow points to it.
  - Reaching the zone opens a "You made it!" card with the time, the seconds near danger, the best time, and the buttons Again and Menu. Running out of time opens "Time is up!".
- **Files.** `guide.ts`, `guide.css`, `guide-art.ts` (17 drawings) and `zone.ts`, all in `apps/z-day-drill/src/`. Nothing changed in `skeleton/`.

**Findings.** One fact from the safety source changed the design. Moving during shaking puts you at risk, so a far safe spot must not be a target while the ground shakes. Doorways are not safer either, so the exit door is not offered as a safe spot. Both come from the Earthquake Country Alliance page in `sources.md` §6.

**Evidence:** lint, typecheck, i18n check and the Vite build pass (verified). The drawings and two cards were rendered in headless Chromium at 393 × 873 px and checked by eye (verified). The e2e tests are paused by the team's decision. On the phone (FN-036), the cards, the steps and the gold route rings were verified in the video. The drill itself was run without a recording, and its time ran out.

**After the phone test (FN-036).**

- **People tap the screen to mark.** The viewer now lets an aiming tool take scene taps (`setAiming(…, onTap)`), and Z-Day Drill marks on a tap.
- **Lost tracking ate the time.** Tracking was lost for 24 s of a 70 s drill, so the drill's clock now waits while tracking is lost.
- **The zone doubled back.** The zone card now says the zone goes at the end of the route.

**Next.** A second recorded take with the drill, then Plaque Attack.

## 2026-12-04 · T29 · Plaque Attack: brushing lessons, a plaque game and a tooth explorer on a giant mouth

**What happened.** The team asked for the second proof app, simpler than Z-Day Drill but very visual and interactive, with English as the default language. It is in `apps/plaque-attack/` and changes nothing in `skeleton/`.

**Decisions.**

- **A mouth built from code.** No dental model with a clear licence exists in the repository (task 28), so `mouth.ts` builds 28 permanent teeth on two U-shaped arches, with pink gums and jaws that open on a hinge. Each crown takes its shape from its type: chisel incisors, pointed canines, two-cusp premolars and four-cusp molars. Crown sizes are rounded textbook values, scaled ten times, so the mouth is about 55 cm across.
- **English by default.** The menu uses the `?lang=` link, then the stored choice, then English, and never the browser's language. The AR page always carries `?lang=`.
- **Guide cards.** Each mode opens with a guide card, as in Z-Day Drill (ADR-031).

**What was done.**

- **Learn to brush.** A 3D toothbrush and glowing arrows show each motion on the mouth. Modified Bass has 8 steps: 45° to the gum line, short strokes, the sweep to the biting edge, moving on, the inner surfaces, the inner front teeth upright, the chewing surfaces, and 2 minutes twice a day. Fones has 5 steps: teeth closed, big circles, small circles inside, the chewing surfaces, and an adult's help. The bar has Back, Next and the switch between techniques.
- **Plaque Attack game.** 12 purple plaque blobs with eyes sit near the gum line. Holding the centre circle on a blob for 0.9 s brushes it away, and the brush and an arrow show the stroke away from the gum. Sparkles burst when a blob goes. The game lasts 60 s, keeps a best time, and an edge arrow points to the nearest blob. The clock waits while tracking is lost.
- **Meet your teeth.** Pointing at a tooth lights it and shows its name, its FDI number and its job. A toggle colours the teeth by type, with a key.
- **The rest.** A menu with three cards, our own SVG drawings, and en/es strings.

**Evidence:** typecheck, lint, the i18n check and the Vite build pass (verified). The look of the mouth and the brush in AR is **not verified**: the first phone run comes next.

**Next.** A first phone run, then fixes.
