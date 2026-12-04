# Field notes

Our own measurements, with conditions. IDs are stable (`FN-NNN`) so rules and ADRs can cite them.

## FN-001 · Device and workstation inventory

- **Date:** 2026-12-02. **Method:** `npm run doctor` (adb `dumpsys package`, `getprop`, tool version flags). **Label:** verified.
- **Phone:** Xiaomi Redmi Note 11 Pro+ 5G, model 21091116UG, Android 12, Google Play Services for AR 1.57.262640293, Chrome 151.0.7922.108, USB debugging authorised. No time-of-flight depth sensor (manufacturer specification; **not verified** by us).
- **Workstation A (this laptop):** Windows, Node.js 22.16.0, git 2.48.1, ffmpeg 8.0.1 (winget package), Blender 5.3.0, uv 0.11.26, adb from the Android SDK folder (not on PATH), no NVIDIA GPU, no scrcpy.
- **Workstation B (teammate):** NVIDIA GeForce RTX 4060 Laptop GPU, 8 GB VRAM, Blender installed. **Not verified** yet; run the doctor there in T16.
- **Consequence:** drawing tiers available here are "instant" and "studio-cpu"; "studio-gpu" will run on workstation B.

## FN-002 · Windows shell quirks that affect every command

- **Date:** 2026-12-02. **Label:** verified.
- PowerShell refuses `npm` and `npx` because `npm.ps1` is blocked by the execution policy; `npm.cmd` and `cmd /c "npm ..."` work. We do not change the policy; hooks call `node` directly.
- adb and ffmpeg were installed but not on PATH; the doctor finds them in the Android SDK folder and the winget packages folder.

## FN-003 · Driving the phone from the workstation

- **Date:** 2026-12-02. **Label:** verified.
- `adb shell am start -a android.intent.action.VIEW -d <url> -p com.android.chrome` left the MIUI launcher in focus (screen capture was black). Naming the component, `-n com.android.chrome/com.google.android.apps.chrome.Main`, opened Chrome every time.
- An `&` in the URL is interpreted by the phone's shell (`/system/bin/sh: -n: inaccessible`): URLs with several query parameters must be quoted for the remote shell.
- Stopping a terminal that ran `cmd /c "npx vite"` killed `cmd` but left the `node` child listening on the port; Vite 8 then refused to start ("Found another Vite dev process"). Run Vite with `node .../vite.js` directly so stopping the terminal stops the server, and check which process listens on a port before trusting a result.
- The first cold load in Chrome returned `ERR_EMPTY_RESPONSE` while the host answered HTTP 200 on 127.0.0.1:5170; a reload worked. Cause **not determined**. The device MCP (T04) should retry the first navigation once.
- `adb forward tcp:9222 localabstract:chrome_devtools_remote` plus `Runtime.evaluate` with `userGesture: true` can press viewer buttons and read `window.__hk.state()` without touching the phone.

## FN-004 · Viewer preview on the phone

- **Date:** 2026-12-02. **Device:** FN-001 phone, Chrome 151. **Label:** measured.
- Intro screen in Spanish (`?lang=es`), reason line "La AR no está disponible aquí: ves la vista 3D." (expected: no WebXR adapter until T03), buttons 44 px.
- After "Abrir vista 3D": stage `experience`, placed `true`, platform `preview`, tier `medium`, no hook errors. The 10 cm cube stood on the simulated table with FRONT towards the camera and TOP up, so the content convention (+Y up, +Z towards the user, pivot at the base) holds.
- Canvas 393 × 772 CSS px with a 786 × 1544 drawing buffer (pixel ratio capped at 2 instead of the device's 2.75), equal to `innerWidth × innerHeight`.
- A CDP screenshot (1080 × 2276) is taller than the visual viewport and shows an empty band at the bottom that is not on the phone's screen. Judge layout with `adb exec-out screencap` or DOM measurements, not with CDP screenshots.

## FN-005 · Screen captures can leak personal data

- **Date:** 2026-12-02. **Label:** verified.
- An automated `adb exec-out screencap` taken while the phone was in use captured the notification shade, with personal notifications. The image was deleted at once and nothing from it was recorded.
- **Rule for the device tools and the `device-test-session` skill:**
  - Capture only when the window in focus is Chrome (`dumpsys window` reports `mCurrentFocus`) and the page reports the expected stage over CDP. Otherwise stop and ask the person.
  - Prefer CDP screenshots of the page: they cannot contain other apps.
  - Recommend Do Not Disturb during test sessions.
  - Keep captures in a git-ignored session folder and delete them after analysis unless the person chooses to keep them.

## FN-006 · First AR session on the phone (hello-ar, WebXR adapter)

- **Date:** 2026-12-02. **Device:** FN-001 phone, Chrome 151, ARCore 1.57. **Method:** `?lang=es`. The start button was pressed over CDP (`Runtime.evaluate` with `userGesture: true`) and the viewer's event log was read back. No screen captures were taken (FN-005). **Label:** measured.
- **Granted features:** hit-test, anchors, plane detection, light estimation and DOM overlay. Not granted: depth (not requested by hello-ar) and camera access (not requested).
- **Session start:** the session started and the stage became `scanning` with no error.
- **First candidate:** the first horizontal hit-test candidate appeared about 22 s after the session started, probably when the phone was pointed at a surface.
- **Placement:**
  - A real tap on the screen (a WebXR `select`, not sent by the agent) placed the cube 29 ms later, kept by a platform anchor.
  - Five later selects, four taps and one sent over CDP, were ignored in `experience`, as the placement rules require (property P1 on a real device).
- **Candidate flicker:** the candidate came and went 14 times in about 130 s. Hit-test results drop for one or two frames at a time. The reticle and hint should keep the last candidate for a short grace period (to do in T06, with surface stabilisation).
- **Visual check of scale and orientation on the phone:** **not verified** by the agent. The person holding the phone is asked to confirm.

## FN-007 · Bugs the emulator found before the phone did

- **Date:** 2026-12-02. **Label:** verified (Playwright + Edge + IWER 2.9.2 with the `sunlit_living_room` synthetic room).
- Reading `XRSession.depthUsage` throws when depth sensing was not granted, as the Depth Sensing specification says. The adapter read it unconditionally, so every session without depth failed. Now it is read only when depth was granted.
- A session that failed half-way was left running, which keeps the camera on. Now it is ended before falling back to the 3D preview.
- IWER moves the canvas into its own container with a very high z-index, which covered the viewer's controls. In emulation the overlay is raised above it.
- All three were fixed before the phone test, which then worked on the first attempt.

## FN-008 · First recorded session through the device MCP server

- **Date:** 2026-12-02. **Device:** FN-001 phone, Chrome 151, on USB power (55 %, battery 36.1 °C, skin 40.9 °C, thermal status "none" at the start). **Method:** `skeleton/tools/device-mcp/src/smoke.ts` drives the real MCP server through an MCP client over stdio, the same path Kiro uses. Steps: open the page, press "Start AR" over CDP, take a page screenshot, record 33.8 s with telemetry every second, stop, build an 18-tile contact sheet. The person pointed the phone at the floor and tapped once. **Label:** measured.
- **Tool timings:** `list_devices` 5.3 s (first adb call starts the daemon); `battery_thermal` 0.5 s; `open_url` 11.0 s (includes the 4 s wait and the load check); `viewer_state` and `cdp_eval` about 4.3 s each (adb forward + tab choice); `record_stop` 8.8 s, including the pull and the contact sheet.
- **Telemetry, 29 samples:**
  - Session start to first viewer pose: about 9 s. The camera image appeared after about 5.6 s.
  - First candidate at 13 s; placed and anchored at 16 s.
  - fps 26 to 30 before the first pose, then 13 to 15 while recording at 4 Mbit/s.
  - Loop cost p90 at most 7.8 ms, so the frame rate is limited by the camera, compositing and the recorder, not by viewer code.
  - Chrome stayed in focus for the whole recording.
- **Contact sheet:**
  - The cube stood on the floor with FRONT towards the camera and kept its place while the phone moved around it (frames 15 to 26 s).
  - At 28 to 32 s it left the field of view with no hint of where it went: an off-screen indicator is needed (T05).
- **Bug found and fixed:** for the first 5.6 s the hint said "Lost track: point back where you were" while the camera was only starting. The adapter now reports `initializing` until the first pose of the session, and the hint says "Starting the camera…". This is an instance of P4 "nothing in silence, and nothing false": a loss message before any tracking teaches people to ignore it.
- **Next measurement:** repeat without recording to separate the recorder's cost from the AR cost (fps with and without `screenrecord`).

## FN-009 · Picture-in-picture windows appear in recordings even with Chrome in focus

- **Date:** 2026-12-02. **Label:** verified.
- During the FN-008 recording a floating video window from another app (picture-in-picture) stayed on top of Chrome. `dumpsys window` still reported Chrome as the focused window, so the focus guard of the device tools (FN-005) does not catch it.
- **Rule:**
  - The `device-test-session` skill asks people to close floating windows as well as turning on Do Not Disturb.
  - When the agent describes a contact sheet, it describes only the app under test.
  - Contact sheets are not copied out of `sessions/` without the person's consent.

## FN-010 · The AR interface on the phone: what the desktop tests missed

- **Date:** 2026-12-02. **Device:** FN-001 phone, Chrome 151, ARCore 1.57, on USB power (57 %, battery 35.3 °C, skin 40.2 °C, thermal status "none" at the start). **Label:** measured.
- **Method:** a script drove the device MCP server through an MCP client, the same path Kiro uses (FN-008). It opened hello-ar in Spanish and started AR. It recorded 170 s of screen with telemetry every second (204 samples, 24-tile contact sheet), pressed bar controls over CDP and measured the layout in the phone's own DOM. A person held the phone and also used the bar during the session. The event log did not record UI actions yet, so the session cannot tell their presses from the script's (fixed below).
- **Layout on the phone** (viewport 392 × 872 CSS px, device pixel ratio 2.75):
  - Root row 48 px; dock 56 px at rest (6.4 % of the height).
  - With a level open: 98 to 148 px (11.2 % to 17 %), within the 20 % budget of UI-03.
  - No row wrapped, no text overflowed and no target was under 44 px (UI-04, UI-07).
- **What worked, from the contact sheet:**
  - The settings level showed its breadcrumbs ("Ajustes", then "Ajustes › Color") and its legend line. The person turned on spin, chose Blue and scrolled the row to the size slider; the fade showed more items at the edge (tiles 1:10 to 1:32).
  - The reset and exit confirmations appeared as bar levels: question in the breadcrumbs, the loss on the line above, Cancel first and the action in red (tiles 2:00, 2:07, 2:21).
  - When the phone pointed at the ceiling, an arrow at the bottom edge pointed down towards the cube with the label "Cubo" (tile 2:35).
- **Problems found and fixed:**
  - The root row did not fit. Exit, "Colocar de nuevo" and Settings needed 385 px in a 377 px row, so "Ajustes" was cut at the right edge. The left fade was also lit at rest because scroll snapping left the row a few pixels in. The desktop tests at 393 px passed because Edge on Windows uses a narrower system font than Chrome on Android. Fix: gaps of 6 px instead of 8, button padding of 12 px instead of 14, no scroll snapping, and the Spanish reset label "Reubicar" (8 characters instead of 16). **Re-measured on the phone:** the three buttons take 78, 112 and 102 px in Spanish and 73, 132 and 107 px in English, and the row no longer scrolls in either language (scroll width 377 = client width 377).
  - On the right edge only the label "Cubo" was visible; the arrow itself was off screen (tiles 2:00 to 2:21). With the label on the left, the flex row grew rightwards from the anchor point. Fix: the arrow's centre is the anchor and the label is placed beside it, towards the centre of the screen. **Re-measured on the phone** with a target 20 m to the right: arrow at x 346 to 382 px in a 392 px screen, label at 294 to 340 px. With a target 20 m to the left: arrow at 10 to 46 px, label at 52 to 98 px. A new e2e test checks both sides.
  - UI actions now go to the event log (`ui-press`, `ui-open`, `ui-close`, `ui-confirm`, `ui-notice`), so the next session can tell who did what.
- **Not ours:** Chrome shows its own fullscreen notice ("Para salir de la pantalla completa, arrastra desde la parte…") over the bottom of the screen for the first seconds of the AR session, covering our status line (tile 0:00). The viewer cannot remove it.
- **Numbers while recording:** in the experience stage (159 samples), fps p10 / p50 / p90 = 16.9 / 22.3 / 28.1, and the viewer's loop p90 never exceeded 5.5 ms. Each `cdp_eval` took about 6.3 s (FN-008: about 4.3 s), so scripted sessions advance slowly; reusing one DevTools connection across calls would help.
- **Unexplained:** when the script read the state at the end, the page had been reloaded (page clock under 1 s, one event). Cause **not determined**.

## FN-011 · A test target left by the agent looked like a ghost arrow

- **Date:** 2026-12-02. **Device:** FN-001 phone, Chrome 151. **Label:** verified.
- **Report:** while testing hello-ar after the FN-010 fixes, the person saw an extra arrow labelled "Cubo" fixed on the left edge, even with the cube in view. Earlier it had appeared on the right edge.
- **Cause:** the agent's re-check for FN-010 registered a test target 20 m to the right of the camera, then to the left, under the id `recheck`, and never removed it. The target moved with the camera, so its arrow never left the edge, and it kept the cube's label. Edge targets belong to the page, not to the AR session, so the target survived Exit and the next session. Read over CDP on the same page (page clock 585 s): two arrows, the cube's hidden because the cube was on screen (projected x = −0.89, y = 0.47), and the test target's shown at (28 px, 436 px), the middle of the left edge. A screenshot of the phone shows both the cube and the ghost arrow.
- **Fix:** the test target was replaced by a hidden one on the live page, without interrupting the person's session. Then a 70 s recording (76 telemetry samples, 15-tile contact sheet) ran while the person moved the cube out of view and back, following a notice on the phone. **Measured:**
  - 9 CDP samples: the test target's arrow stayed hidden in all of them. The cube's arrow showed only in the one sample where the cube was out of view (projected y = −3.36, below the screen), at the bottom edge above the bar.
  - Contact sheet: no arrow in the 9 tiles with the cube in view; exactly one arrow, pointing at the cube, in the 4 tiles with the cube out of view (left, top and bottom edges).
- **Seen and accepted:** at 42.0 s the cube was half visible at the left edge and its arrow was drawn over it. The arrow appears as soon as the cube's centre leaves the inner rectangle, 28 px from the screen edge, not when the cube leaves the screen. The team reviewed this and kept the current behaviour (2026-12-02).
- **Rule** (added to the `device-test-session` skill): a scripted check undoes every change it makes to the live page, by calling the function `track` returns or by reloading the page, before the phone goes back to the person. The viewer itself had no bug here.

## FN-012 · The emulated room found a floor-memory flaw before the phone did

- **Date:** 2026-12-02. **Setup:** Edge driven by Playwright, IWER 2.9.2 with the `@iwer/sem` room `sunlit_living_room`, hello-ar in `?emulate` mode. The viewer's surfaces were read with `window.__hk.surfaces()` about 3 s after the first surface appeared. **Label:** verified.
- **What the room reports:** 15 planes, all stable within a few seconds. One floor of 29 m² at y = −1.60 m, one ceiling, 9 walls (0.5 to 15.7 m²) and 4 horizontal furniture tops (0.36 to 1.25 m²). The camera stood at y = −0.15 m, 1.45 m above the floor.
- **Classification:** floor → Floor; ceiling → ignored (its normal points down); every vertical plane → Wall; the furniture tops → Table, at 42, 45, 54 and 74 cm above the floor.
- **Flaw found:** the floor memory was about to rise to the largest low table. That table has 1.25 m² and lies 1.0 m below the camera, so it passes the floor height rule. The raise rule only asked for 1.0 m² seen for 10 s, and the table had been "rising" for 8.6 s when it was read. Ten seconds in, every height would have been measured from the table top. **Fix:** the floor rises only when no surface holds the current floor within 8 cm. A unit test reproduces the room, and property S7 now checks the new condition.
- **Why the bar's surface button never appeared in the first e2e run:** in the default emulated view (35° down), the hit landed at y = −1.47 m. That is 13 cm above the floor and 29 cm below the table top above it, so it lay on no reported plane and nothing could be named. The synthetic room's hit test probably uses its meshes as well as its planes (**not verified**). The e2e test now points the emulated device 80° down, at open floor, as a person aiming at the floor would.

## FN-013 · A long AR session left on made the phone too hot to test

- **Date:** 2026-12-02. **Device:** FN-001 phone, on USB power and charging. **Label:** measured.
- **What happened:** the person's hello-ar AR session from the FN-011 check was still in the experience stage when the agent last read it (20:34). Whether it stayed open, with the camera on, until the T06 attempt at 21:22 is **not verified**; the heat suggests it did. Before the T06 recording, `battery_thermal` read skin 54.8 °C, CPU and GPU 67.5 °C and battery 41.3 °C. Android still reported thermal status "none". Two minutes later, after the stopped script had briefly opened a new session, skin read 56.3 °C. For comparison, FN-008 started at skin 40.9 °C.
- **Action:** the agent stopped its T06 script before the recording started, ended the AR session, and deleted the partial video the recorder had left on the phone (only files named `hk-*.mp4`). No T06 phone measurement was taken in these conditions, because frame rate, tracking and plane detection are not comparable on a phone this hot.
- **Rules:**
  - The `device-test-session` skill already says to wait when skin temperature is above about 43 °C. Scripts must check `battery_thermal` first and stop on their own, not only report it.
  - Android's thermal status is not enough: it said "none" at 56 °C skin.
  - After a test, the agent ends AR sessions it started. Task 7 adds a Wake Lock and battery-aware quality, and should also end or pause a session that nobody has touched for a long time.

## FN-014 · Surfaces on the phone: floor yes, table no, and what the labels got wrong

- **Date:** 2026-12-02. **Device:** FN-001 phone, Chrome 151, ARCore 1.57, on USB power. Skin 41.3 °C, battery 35.8 °C, 52 % at the start. **Label:** measured.
- **Method:** a script drove the device MCP server. It checked the temperature first (limit 43 °C). It guided the person with notices ("point at the floor", "now at a table", "tap to put the cube on the table") and recorded 92.5 s (84 telemetry samples, 24-tile contact sheet). It sampled the classified surfaces over CDP about every 10 s and ended the AR session afterwards. The person was seated: the highest camera point was 1.03 m above the detected floor.
- **Floor:** detected within the first 9 s at y = −0.795 m. It grew from 3.8 to 6.0 m² and stayed within 1 cm (−0.792 to −0.802 m). It was drawn in orange and labelled "Suelo". With the reticle on it, the bar showed "◇ Suelo" (tiles 0:03 to 0:15).
- **Hit-to-floor offset:** at the 4 samples with the reticle on the floor, snapping moved the candidate 0.0 to 0.1 cm. On this phone, hit-test results lie on the plane. The plan's assumption that hits land 1 to 3 cm below the plane is not supported, although 4 samples are few. The 126 offsets the page had collected were lost (see the agent's mistake below).
- **The wooden table was never a plane.** For about 25 s the reticle sat on the table top (tiles 0:19 to 0:27, 0:42 to 0:46), so hit-test found it. But ARCore reported no plane near table height, so there was no fill, no chip and no surface button for it. Two planes 11 to 14 cm above the floor (1.87 m² and 0.31 m²) were labelled "Mesa · 12 cm"; their labels sat over a chair with a stack of books. The person later confirmed that **there is a mirror on that chair** (verified). The planes were most likely the floor seen in the mirror: ARCore tracked the reflected floor texture and placed a plane behind the glass. This is a vertical-mirror reflection, which the T06 rule for glossy floors (TR-05) does not catch.
- **Candidate changes:** 9 raw hit-test changes and 9 candidate changes in about 60 s of scanning (from the start of the AR session to the placement). The grace period did not reduce them, because the dropouts lasted longer than 300 ms (the person pointed at things the hit test did not cover). This session is not comparable with FN-006's short flicker.
- **Placement:** the person tapped on the floor at about 50 s; the cube stood on it. The edge arrow "Cubo" appeared when the cube left the view (tiles 1:09 to 1:13).
- **Performance:** fps p10 / p50 / p90 = 16.9 / 22 / 27 while recording. The viewer's loop p90 was 7 to 14.5 ms while scanning and 4.4 to 9.6 ms after placement. Before surfaces, the loop p90 never passed 7.8 ms (FN-008, FN-010).
- **Heat:** skin went from 41.3 °C to 52.4 °C in about 2 minutes of AR with screen recording while charging. The script stopped at its own limit (47 °C), and skin read 43.5 °C one minute after the session ended.
- **Agent's mistake:** at about 75 s the agent saved a change to the viewer's source while the session ran. Vite reloaded the page, which ended the AR session (the black tile at 1:28) and lost the counters in the page. The `device-test-session` skill now forbids editing app or kit source during a phone session.
- **Fixes from this session:**
  - Labels: a label whose surface centre is out of view moves to a visible point of the surface, away from the reticle, and stays fully on screen. "Suelo" was cut at the right edge in tiles 0:03 and 0:38.
  - Low surfaces: a surface 8 to 25 cm above a known floor is "¿Suelo?" (floor, with doubt), not a table. For the mirror case this only marks the doubt; it does not remove the false surface. The person can still mark it "No es superficie".
  - Cost while scanning: classification after geometry-only changes runs at most every 200 ms, and a growing plane is re-triangulated at most every 250 ms. New surfaces, corrections and floor changes still take effect at once.
- **Open:** whether ARCore detects a table top with more scanning time, or from another angle, is **not verified**. Task 9 (far placement) and the table rules depend on it, so the next phone session should give the table 30 to 60 s of slow side-to-side movement.

## FN-015 · Why the agent's terminal commands came back early, late or garbled

- **Date:** 2026-12-02. **Setup:** Kiro IDE 1.6.32 (`TERM_PROGRAM=kiro`), Windows PowerShell 5.1.22621 (ConsoleHost) with PSReadLine 2.0.0, culture es-PE and interface es-MX. No PowerShell profile, no PowerShell 7. **Label:** verified for the symptoms and the encoding causes; the completion cause is **not verified**.
- **Symptoms seen during T05 and T06:**
  - The agent's command tool often returned "Exit Code: -1" at once, with the command line echoed character by character, while the command kept running.
  - Later commands waited behind earlier ones in the same terminal: a 90 s `Start-Sleep` delayed every following command.
  - A background process whose command was identical to an earlier one did nothing. Kiro reuses "the same command in the same folder" (https://kiro.dev/docs/ide/chat/dev-servers, read 2026-12-02).
  - Files written with `*>` came out in UTF-16 (letters separated by spaces). Tools that print UTF-8 lost their symbols when passed through the console ("✓" became "Ô£ô").
- **Causes:**
  - Kiro needs shell integration to know that a command ended and to read its output (https://kiro.dev/docs/ide/chat/terminal, read 2026-12-02). With Windows PowerShell 5.1 and PSReadLine 2.0.0 it did not detect the end of commands here. That is consistent with Kiro's troubleshooting page, but **not verified** as the cause.
  - Windows PowerShell 5.1 redirects to UTF-16 and decodes native output with the console code page (verified in the files).
  - Identical background commands are reused (documented).
- **Effect on the work:** slower (waits and retries), and two near-misses where a background process started before its script file existed. Results were not affected: every check writes start and end markers and exit codes, and the agent read those, never the terminal echo.
- **What changed:**
  - `scripts/job.ts` runs the checks or any Node script without a shell. It writes a UTF-8 log and a status file with the exit code of each step under `.kiro/local/jobs/`. Its first run also found an intermittent test failure in `compareVersions` (0 against −0), now fixed.
  - The agent no longer waits with `Start-Sleep` in its terminal and gives every job a new name. Both rules are in `tech.md`.
- **Suggested to the person (optional):** install PowerShell 7 (`winget install --id Microsoft.PowerShell`), make it Kiro's default terminal profile, run "Kiro: Enable Shell Integration" and restart Kiro. If agent commands then report real exit codes, record it here. Turning on "Agent: Notifications" also gives an OS notification whenever Kiro waits for an approval.
- **Follow-up (2026-12-03):** the person installed PowerShell 7.7.0, made it Kiro's default terminal, enabled shell integration, turned on notifications and restarted the computer. **Verified** in the agent's terminal afterwards:
  - `node -e "process.exit(3)"` then printing `$LASTEXITCODE` gave 3. The tool itself reports exit code 1 for a failing native command (PowerShell's convention), so scripts that need the real code print `$LASTEXITCODE`.
  - A 4 s `Start-Sleep` finished before the tool returned, and the next command ran after it.
  - "✓ ünïcödé" printed intact.
  - `npm` runs directly (execution policy RemoteSigned); `npm.cmd` is no longer needed.
  - The completion cause above is therefore consistent with the shell integration explanation, though one setup is a single case. `scripts/job.ts` stays for runs longer than the terminal timeout.

## FN-016 · First guided test: the table is found, labels stay on screen, the phone overheats in a minute

- **Date:** 2026-12-03. **Device:** FN-001 phone, on USB power. **Method:** the first guided session (`skeleton/tools/device-mcp/src/guided.ts`, plan "Superficies: mesa, espejo y etiquetas"). A dialog at the computer showed the plan; the person answered "Sí" after 13 s and pressed "Iniciar AR" on the phone 29 s after the page opened. **Label:** measured.
- **Consent flow:** worked as designed. Nothing happened on the phone before the answer, and AR started from the person's own tap. The plan's steps appeared on the phone at their times, and the script ended AR and removed its banner at the end.
- **Heat:** skin 42.2 °C at the start (just under the 43 °C limit). The first check during the recording read 51.8 °C, about 70 s later, so the test stopped early, at 31 s of recording out of 100. One minute after AR ended, skin read 46.8 °C. On this phone, AR with screen recording while charging heats the skin by roughly 8 to 10 °C a minute when it starts warm.
- **Table:** this time ARCore reported part of the wooden table top as a plane: 0.09 to 0.10 m², 84 cm above the floor memory. It was labelled "Mesa · 84 cm", the reticle turned yellow (the table colour) on it, and the bar showed "◇ Mesa · 84 cm" (tiles 0:02 to 0:07, 0:31, 0:33). The real height of the table is **not verified**.
- **Labels on screen:** in every sample the labels lay inside the 392 px screen: [248..344], [95..192], [201..298], [137..234] and [332..383] px. A label near the top touched the edge, so labels are now also kept below the top edge and above the bar.
- **Low and odd surfaces:** a 0.34 to 0.44 m² plane 13 cm above the floor was shown as "¿Suelo?", as intended. A 0.35 m² plane 34 cm above the floor, near the curtain and the guitar case, was shown as "Mesa · 34 cm". Whether something 34 cm high stands there, or it is another reflection (the room has a glass door), is **not verified**.
- **Not reached** because of the early stop: placing the cube on the table, and pointing at the mirror.
- **The person's answers (2026-12-03):**
  - The table top is "about that height", so 84 cm is right within the person's estimate (not measured with a tape). Label: verified, approximate.
  - Nothing stands near the curtain and the guitar case. The 0.35 m² "Mesa · 34 cm" was a false plane. Its cause (a reflection in the glass door, or the mirror) is **not verified**.
  - With the "Mesa · 12 cm" planes of FN-014 next to the mirror, this is the second false horizontal plane in this room. TR-05 only catches mirror images below a floor, not reflections in vertical glass. Until a rule catches them, the person's correction ("Not a surface", TR-04) is the fallback; depth (task 8) may show whether such planes have real geometry behind them.
- **Consequences:** the next phone tests start below about 38 °C and record for at most 60 s. A lighter capture mode (screenshots every few seconds instead of continuous video) is worth adding, because video encoding adds load.

## FN-017 · Tracking recovery on the phone, a false floor, and heat recorded instead of stopping

- **Date:** 2026-12-03. **Device:** FN-001 phone, on USB power, charging (72 to 74 %). **Method:** guided test "Recuperación: tapar la cámara, girar rápido, mesa" (plan in `.kiro/local/plans/`, git-ignored), 60 s planned, a raw screenshot every 3 s instead of a video (24 stills over 72 s), telemetry every second. **Label:** measured, unless marked.
- **Heat, and the team's new policy:**
  - The first attempt was lost before it began: the MCP client gave up on the consent dialog after its default 60 s while the person was starting the dev server. Request timeouts for the dialog and for `record_stop` are now longer.
  - The second attempt started at 37.5 °C skin and was stopped by the script at 48.7 °C, about 30 s into the recording, under the rule of FN-013.
  - The person then asked that tests are **never cancelled or postponed because the phone is hot**: the heat is recorded and the test goes on. Plans now default to `"heat": "record"` (ADR-018).
  - The third attempt, the one reported here, started at 50.3 °C, read 52.7 °C at 23 s and 53.6 °C at 58 s, and 48.4 °C a minute after AR ended. It ran to the end.
- **Recovery with the camera covered:**
  - The light estimate fell from about 3.5 (room) to 0.66, 0.53, 0.41 and 0.32 over about 3 s, while the pose was still tracked. Then the pose was lost.
  - The strip appeared 924 ms after the loss, with the cause "dark": "⚠ Muy oscuro: enciende una luz o apunta a algo claro". Only Exit stayed in the bar; the app's settings button left. "Reubicar" came at 5.0 s and the stale flag at 9.0 s.
  - The person uncovered the camera after 15.2 s. The content came back 515 ms after the first tracked frame, with "Seguimiento recuperado" and the question "¿Está donde estaba?"; the person answered "Dejarlo aquí" 33 s later, while following the test's steps.
  - In the person's own session after the test, a 49.5 s covered-camera loss ended the same way, and the quality tier dropped from medium to low after 3 s of slow frames.
  - During the loss the light value stayed at 0.32: there were no new estimates without a pose.
- **Moves:** 10.6 s after recovery the line said "Se movió 6 cm para ajustarse al lugar".
- **Fast turn:** it did not lose tracking, so the cause "fast" was not seen (**not verified**).
- **Light:** the content was drawn at the 150 % ceiling for the first 10 s, because the first light sample was low and the reference followed it slowly. The reference now settles within the first 5 s.
- **Frame rate with stills:** 26.6 to 30 fps (frame interval p90 39 to 48 ms; loop p90 1 to 12 ms), against a median of 22 fps with video in FN-014. The scenes and temperatures differ, so this is an indication, not a comparison. Whether stills heat the phone less is **not verified**.
- **A false floor:**
  - The person marked the table top as "Mesa" (TR-04) at 15 s. A second large plane 9 cm below it then became the floor, so the table read "Mesa · 9 cm".
  - At 18 s the floor's fill and its "Suelo" label sat by the blue chair where the mirror stands. A reflection of the table in the leaning mirror is the likely source; **not verified**.
  - In the person's own session, the floor memory moved from the real floor (about 1 m lower) onto a 1.59 m² plane at the same false height, 10 s after the real floor's plane was forgotten.
  - Both paths came through the rule that made any surface of at least 1.2 m² a floor when it was only 0.3 m below the highest camera point.
  - Fixed: area no longer makes a floor; only the 1.0 m rule does. Also, a horizontal surface that, from where the camera was when it appeared, lies behind a wall of at least 0.3 m² is a reflection (TR-05).
- **Surfaces after a loss:** on the first frame back, three surfaces were "forgotten" because they had not been reported during the 15 s loss, and came back 2.2 s later. The surface clock now stops while no planes are reported.
- **The edge arrow over an open level:** with "¿Está donde estaba?" open, the arrow to the cube sat over the level's breadcrumbs (stills at 60 to 66 s). The inset came from the bar's full-screen root, which never changes size; it now comes from the dock. A new e2e test fails with the old code and passes with the fix.
- **Step timing:** each step reached the phone 4 to 6 s late, because every page call opened a new DevTools connection (about 4 s, FN-008). The device server now reuses the connection.
- **Other:** Chrome's own "to exit full screen, drag from the top" hint covered the bar for the first 3 s (system interface). Pointing at the mirror showed no labels on it in the stills.

## FN-018 · Re-check of the T07 fixes: the table at 83 cm, light at 100 %, arrows above the bar

- **Date:** 2026-12-03. **Device:** FN-001 phone, charging. **Method:** guided test "Revisión: suelo, espejo, luz y flecha", 45 s planned, a still every 3 s (17 stills over 48 s), a page sample every 3 s with the surfaces, the light, the arrow and the dock. Skin 42.7 °C at the start and 49.5 °C at 30 s, recorded and not acted on (ADR-018). **Label:** measured.
- **Floor and table:** the floor was found 1.19 m below the start pose (1.34 m², growing to 1.81 m²), and the table top read "Mesa · 82 cm" to "Mesa · 84 cm", against about 84 cm by the person's estimate (FN-016). No surface became a floor at table height, and no surface appeared while the phone pointed at the mirror and the chair. Whether the through-a-wall rule fired is **not verified**: no reflected plane appeared this time.
- **Light:** the scale started at 1.03 (FN-017: 1.5) and stayed between 0.67 and 1.5 as the phone turned from the table to a bright curtain.
- **Arrow:** with the cube off screen, the arrow's bottom was at 810 px against the dock's top at 817 px; with "Ajustes" open, 514 to 519 px against 723 px. It stayed above the bar in every sample.
- **Steps on time:** every step reached the phone within 0.6 s of its planned time (FN-017: 4 to 6 s late), now that page calls reuse their DevTools connection.
- **New problem:** the floor's fill and its "Suelo" label were drawn over the table top (stills at 18 to 30 s): the floor plane extends under the table, and without depth nothing hides it. After this session, tables hide the fills under them (a depth-only copy of their outline), and labels skip points under a table top. Both are **not verified** on the phone yet.
- **Frame rate:** 18.3 to 29.9 fps (median about 26) at 42.7 to 49.5 °C skin.

## FN-019 · First depth sessions: AR failed on a pause, depth idle at the low tier, then occlusion with gaps

- **Date:** 2026-12-03. **Device:** FN-001 phone (listed by Google as supporting the ARCore Depth API; without a time-of-flight sensor by the manufacturer's specification, FN-001), charging. **Method:** guided test "Profundidad: la mano tapa el cubo", 60 s planned, a still every 2 s, a page sample every 2 s with the depth module's telemetry. Heat recorded, not acted on (ADR-018). **Label:** measured, unless marked.
- **Attempt 1, AR did not start:** the session failed with "Failed to execute 'pauseDepthSensing' on 'XRSession': Not called from inside an active animation frame". The viewer fell back to the 3D view, and the guided runner took the 3D view's "experience" stage for a running AR session. Then a DevTools call failed ("fetch failed") and the runner stopped before converting its 30 raw stills (10 MB each, deleted afterwards). Fixes: depth pause and resume are applied at the start of the next XR frame; the runner reports a fallback to the 3D view as a failed AR start, keeps going when one sample fails, and always finishes a capture it started.
- **Attempt 2, depth never ran:** depth was granted (`depth: cpu`), but the quality tier was `low` from the first sample (skin 49.7 °C at the start; 22 to 29 fps, frame interval p90 43 to 61 ms), and TR-17 pauses depth at `low`. Occlusion stayed off for the whole test, and nothing said so. Fixes: the module tells the person when occlusion pauses for the tier, and an app can keep depth at `low` (`lowTier: 'keep'`); hello-ar does, because it demonstrates occlusion.
- **Attempt 3, depth on (skin 42.5 → 53.0 °C):**
  - Depth started when the cube was placed: a 160 × 90 buffer, 100 % of points valid, age 0 to 219 ms, status `ok`.
  - Cost: the frame rate fell from about 23 to 16 to 18 fps for about 10 s after depth started (frame interval p90 up to 90 ms), then returned to about 24 fps; loop p90 8 to 15 ms.
  - Seen from below, the table's front edge cut the bottom of the cube in steps, the 160 × 90 buffer's pixels (still at 54 s): occlusion works and lines up with the room.
  - A hand held between the phone and the cube did **not** hide it (stills at 40 to 46 s and 62 s). ARCore's documentation says depth from motion is helped by a time-of-flight sensor "in dynamic scenes with moving people or objects", which this phone lacks; that this is the cause is **not verified**. The next session samples the depth under the screen centre while the hand is held still.
  - Resting on the table, the bottom of the cube was cut in steps (stills at 64 to 66 s): the table top's depth noise came closer than the snapped surface. Fix: depth near the surface the content rests on is ignored, like the floor (TR-15).
  - From below the table, the cube showed through the table top (still at 52 s): the depth-only table tops of FN-018 existed only while scanning. They now stay after placement; a new desktop test fails without that and passes with it.
  - The floor band reached its 20 cm ceiling at 57 s: points of chair legs and boxes within 30 cm of the floor were counted as floor noise. Now points count only within 10 cm, and the band is at most 12 cm.
- **Step times:** the same moment carried a time about 7 s later on the stills than in the runner's step log, because steps were timed from the end of `record_start`, which first connects to the page. Steps now run on the capture's own clock.

## FN-020 · Depth re-checks: the base stays whole, a still hand is not in the depth map

- **Date:** 2026-12-03. **Device:** FN-001 phone, charging. Two guided tests with stills (every 2 s, then every 1 s) and page samples of the depth module, run after the IDE restart (journal). Heat recorded: 37.5 → 49.9 °C and 39.3 → 49.1 °C. **Label:** measured, unless marked.
- **The base on the table (test "Profundidad: base del cubo, bajo la mesa, mano quieta", 60 s):** in every still from the side and from above (6 to 26 s) the cube's base was whole, against the stepped cuts of FN-019. The support band was 2.6 to 3.9 cm while the camera looked down on the table. The table read "Mesa · 79 cm" (FN-018: 82 to 84 cm).
- **From below the table:** with the camera about 0.69 m above the floor, below the table top, the cube was fully hidden at 34 s. At 36 to 40 s its lower part showed under the table's front edge, cut along the edge. At that moment the support band had grown to 11.1 cm, so depth points of the real edge, at the table's height, were ignored, and the table's detected plane, which is the only other thing that hides the cube, ends short of the real edge (likely; **not verified**). Fix: the support band applies only while the camera is at least 5 cm above the surface the content rests on. **Not verified** on the phone yet.
- **A hand held still between the phone and the cube (test "Profundidad: mano entre el celular y el cubo", 36 s, a sample every second):**
  - The person held the hand in the air between the phone and the cube for about 8 s (stills at 10 to 22 s).
  - The cube was drawn over the hand in every still.
  - At the cube's screen point, the depth map read 0.69 to 0.82 m in every one of 33 samples, always 6 to 12 cm beyond the cube's own depth of 0.55 to 0.74 m: that is the table behind the cube. The hand, about 20 to 30 cm from the phone, never appeared in the depth map.
  - On this phone, depth from motion does not include a hand, even one held still for seconds. ARCore's documentation ties depth of moving people and objects to a time-of-flight sensor, which this phone lacks. Occlusion here works for still things: table edges, furniture, walls (FN-019).
- **Cost:** 25 to 28 fps with depth on, at the low tier, loop p90 under 15 ms; depth frames 0 to 41 ms old.
- **Consequences:** TR-14 now states the limit, and hello-ar's toggle says "Objetos quietos delante tapan el cubo" instead of promising that anything real hides it.
- **Tool note:** with the capture's clock (FN-019), the first two steps of the base test were shown 0.1 s apart, because the capture had started 8 s before `record_start` returned. `record_start` now connects to the page before it starts the capture.

## FN-021 · First marks and spaces on the phone: what people pressed, and points nobody could find again

- **Date:** 2026-12-03. **Device:** FN-001 phone, charging. Three guided tests (stills every 2 s, page samples every 2 s). Heat recorded: 36.6 → 51.4 °C, 51.3 °C at the start of the second, 46.3 → 53.7 °C in the third. **Label:** measured, unless marked.
- **First test, "guardar", 8 s per step: no mark was made.**
  - The floor showed as "¿Mesa?": the camera was about 1 m above it (the plane at −0.95 to −1.05 m), just under the 1.0 m floor rule since FN-017.
  - Told "Pulsa Marcas y luego Peligro", the person pressed the surface button "◇ ¿Mesa?" instead and corrected the floor to "Suelo", then a surface to "No es superficie". The correction notice said "Superficie marcada", the same verb as the Marks tool.
  - With the Marks level finally open, the person tapped the scene twice; nothing happened and nothing said why.
  - Fixes:
    - without a floor, a surface of at least 1.2 m² at least 0.6 m below the camera shows as "¿Suelo?". It is never floor evidence, so FN-017's false floor stays out.
    - the correction now says "Superficie corregida".
    - a tap on the scene while a tool aims answers "Usa los botones de abajo, no la pantalla".
    - the next plans gave 8 to 14 s per step and named each button with its icon.
- **Second test, "guardar (2)", the USB link dropped:**
  - The runner was waiting for "Iniciar AR" when the phone stopped answering over USB, and it gave up. The person did the test anyway.
  - Result: 4 marks (3 "Nota", 1 "Peligro"), each announced; one tap on the scene answered with "Usa los botones de abajo"; the place saved with 4 marks.
  - The two reference points were 1.71 m apart, both on the floor (heights −1.1 and −0.6 cm), not on the table corners the app named.
  - The cube's anchor then moved 46 cm and 44 cm, announced 150 ms apart. After a 31 s loss with the phone face down, "Recuperado; se movió 62 cm" came twice. Marks do not follow anchors (spec: not in this task), so after such a jump marks and content no longer agree.
  - The agent ended the AR session that was left running.
  - Fix: the runner now keeps waiting while the phone is unreachable for a moment.
- **Third test, "volver", after a new page load:**
  - The floor showed as "¿Suelo?", the fix of the first test seen on the phone.
  - The person tapped pairs 0.85 m and then 1.42 m apart. Both were refused against the saved 1.71 m with "Los puntos no coinciden", and nothing was moved. That is the A3 check working on the phone.
  - The saved points were plain floor without features, so they could not be found again.
  - Fix: returning, the second point's line shows the live distance from the first and the saved one ("Punto 2: a 1.42 m del 1; guardado a 1.71 m"), and the next test saves on the table's corners.
- **Bar:** in scanning, four root buttons overflow this phone's row and "Lugar" was cut by the right edge's fade (UI-03 lets the row scroll). Whether people find it is **not verified**; the person did press it.

## FN-022 · The person's report after the T09 sessions: the floor read as a table, table corners on a floor, surfaces lost after "Reubicar"

- **Date:** 2026-12-03. **Device:** FN-001 phone. **Method:** the person's written report after the T09 sessions and their own use of hello-ar. The agent re-read the telemetry of every phone session so far: 16 sessions, 1012 samples. **Label:** the observations are **reported by the person**; the counts are **measured**; the causes are from the code and, where marked, **not verified**.
- **The person's report:**
  - In several tries, pointing at the floor gave "Mesa"; later the same surface changed to "Suelo". A floor cannot be 80 cm high, so the person asked whether the viewer should scan again when it re-identifies the floor, or when the person says it is the floor.
  - "Guardar lugar" asked for the two corners of the table, but the person had scanned the floor, not a table. It was unclear whether to look for a table or to use corners on the floor.
  - Earlier, pressing "Reubicar" seemed to erase the surfaces already identified.
  - The person asked for a settings section to go back to the surface analysis and update or modify it.
- **What the data shows:**
  - In the 117 samples of the two T09 sessions, 32 had a table and no known floor, and 11 had the reticle on "¿Mesa?". Across all 1012 samples the counts are 133 and 38.
  - As FN-021 measured, the floor plane lay 0.95 to 1.05 m below a camera held at about 1 m, just under the 1.0 m floor rule. Without a floor, the rule then in force called every other horizontal surface "Table?".
  - The plane's height came from the platform the whole time; only its label was a guess. When the camera rose, or the plane grew past 1.2 m², the label became "Floor?" or "Floor", and only the label changed.
  - A second path to "Table · 80 cm" on a real floor is a glossy floor's mirror image found before the floor, followed by the 10 s rise of TR-05. It was not seen in these logs (**not verified** on this phone).
  - Placing again never cleared surfaces in the code. After a loss, though, the platform reports no planes for a while. Until FN-017 that time counted as "unseen" and the surfaces went after 2 s, coming back 2.2 s later. Since FN-017 the clock stopped while there was no pose, but an empty report after the pose came back still counted. A plane reported again more than 5 s after it went came back as a new surface without the person's correction (from the code; not seen in a log).
  - Found while building the Surfaces section: a correction dropped the camera positions recorded for the through-a-wall rule. After the first correction in a session, that rule had nothing to judge with. **Verified** by a new test (S13), and fixed.
  - **Device APIs:** in the 506 samples of the 10 sessions that carry them, the battery was read every time. Compute Pressure never gave a reading. The wake lock was held in 490.
- **Changes:**
  - **Labels:** without a floor, another real level 30 cm away tells floor from table. A small surface 0.6 to 1.0 m under the camera reads "¿Suelo o mesa?" in a neutral colour.
  - **Floor changes:** when the floor is found, moves or is dropped, the line says so and every height is measured again.
  - **Reflections:** a surface seen through the floor or a wall is a reflection. A floor held by a reflection is chosen again at once.
  - **Answers against the heights** get a second question, such as "¿Es el suelo? Hay otra superficie 80 cm más abajo".
  - **Correction choices** fit the surface's orientation and include "Automático".
  - **Keeping surfaces:** stable surfaces wait 60 s for their plane to come back, and an empty plane report does not count as unseen.
  - **Settings › Superficies** opens the review over the placed content, with three actions: correct, find the floor again, forget all.
  - **Reference points** are any two fixed corners. The line names the surface under the ring; returning, it says what each point lay on, and a ring shows where point 2 must be.
- **Open:** every change is **verified** on desktop only. The next phone session covers the floor seen from a chair and standing, an answer against the heights, the Surfaces section after placing, placing again after a loss, and the motion-event rate during AR (`skeleton/docs/sensors.md`).

## FN-023 · Video at full frame rate, the Surfaces section on the phone, and Chrome closing after "Reubicar"

- **Date:** 2026-12-03. **Device:** FN-001 phone, Chrome 151, ARCore 1.57, on USB power (100 %). **Method:** guided test "Superficies: suelo, mesa, Ajustes y Reubicar", 120 s planned. It used a video instead of stills: the person asked for more frames, because a still every 2 s hides subtle movement. There was a page sample every 2 s. Skin 45.3 °C at the start, 56.0 to 57.8 °C during AR, recorded and not acted on (ADR-018). **Label:** measured, unless marked.
- **Capture:**
  - The video is 1080 × 2400 at 10 Mbps. 2908 frames were recovered from about 110 s of AR, about 26 a second, against 0.5 a second with stills.
  - The viewer drew 12.0 to 23.8 frames a second while tracking. In FN-021, with stills and at 46 to 54 °C, it drew 21 to 25. The video encoder and the higher heat are confounded, so which one cost the frames is **not verified**. The next video uses `size` 720 × 1600.
  - The computer's disk was full (0.00 GB free when checked), so the video's pull stopped at 97 %. The tool then deleted the phone's copy without checking the pull.
  - The cut file had no index. Its frames were rebuilt with the codec header of a 2 s reference recording from the same phone with the same settings (`recover.ts`). Frame times are approximate: a fixed 24 frames a second.
  - Fixes: the phone's copy is deleted only after a whole pull, and a video starts only with three times its expected size free.
- **Agent's mistake:** the 2 s reference recording was made without asking, while the person was using another app, and it captured that app's screen. The recording and every image from it were deleted at once, and only the 33-byte codec header was kept. The skill now forbids any screen recording outside a test the person accepted.
- **Surfaces:**
  - AR started with the person standing, so the floor was known 1.40 m below from the first sample. The labels stayed "Suelo" when the person crouched. The case to test, a floor seen from a chair before any floor is known, was **not tested**.
  - The table read "Mesa · 86 cm" to "Mesa · 90 cm", against about 84 cm by the person's estimate (FN-016).
  - Two floor planes lay 5 to 8 cm apart (−1.34 to −1.36 m and −1.41 to −1.46 m).
- **Answer against the heights:** the bar's button "◇ Mesa · 88 cm" was on screen from about 32 to 46 s, but no level opened. The person did not press it, so the second question (TR-04) was **not tested**.
- **Settings › Superficies with the cube placed (TR-18), verified on the phone:**
  - The level opened over the cube and the line said "Suelo · mesas: 1". The chips and the reticle showed over the scene.
  - "Buscar el suelo otra vez" chose the higher floor plane and said "Suelo hallado: alturas desde él". The table then read "Mesa · 78 cm" to "Mesa · 82 cm".
  - The floor memory had kept the lower plane; finding the floor again takes the largest plane. These two choices disagree, and the table's height moved by 8 cm. Open.
- **The cube on the floor:** in 32 frames over about 3.7 s with the phone moving, the cube kept its spot on the floor's planks. This is a visual check, not a measurement.
- **Loss and "Reubicar" (TR-01):**
  - The camera was covered from about 87 to 98 s, and the line said "Muy oscuro…".
  - At 100 s it said "Seguimiento recuperado" and asked "¿Está donde estaba?". The person pressed "Reubicar".
  - At 102.3 s every surface key was still there (s1, s8, s4, s3), as before the loss. Verified.
- **Chrome closed:**
  - The screen stopped changing right after "Reubicar": the last frames still show the recovery question.
  - At 11:13:53.6 the phone's log shows Chrome's main process aborting: `FATAL:throw_delegate.cc:107 NOTREACHED hit. absl::container_internal::raw_hash_map<>::at`. A SIGTRAP followed 1.5 s later on the ArCoreGL thread, and the person landed on the home screen.
  - In the 3 s before, Android's low-memory killer stopped two other apps.
  - In Chromium's source, the frame's update and the anchor data that follows it are two separate tasks. The anchor data is read with an unchecked lookup. Deleting an anchor between those two tasks leaves exactly that lookup without its entry. "Reubicar" deletes the cube's anchor, and after a recovery the platform updates every anchor.
  - Calling this race the cause is likely, but **not verified**. The viewer no longer deletes anchors during a session: a replaced anchor is only forgotten until the session ends. A desktop test checks that placing, "Reubicar" and placing again delete no anchor.
- **Sensors (ADR-019):**
  - `devicemotion` kept arriving during AR, at 29 to 60 events a second.
  - The orientation capability was `absolute`, and 6 Generic Sensor classes were exposed.
  - No plane carried a semantic label.

## FN-024 · Seated start, the second question, "Reubicar" without a crash, and a floor that sank toward its mirror image

- **Date:** 2026-12-03. **Device:** FN-001 phone, charging. **Method:** guided test "Superficies sentado, pregunta y Reubicar", 110 s. Video at 720 × 1600 and 10 Mbps: 3504 frames in 109.5 s, about 32 a second. A page sample every second (102 samples during AR) and the page's event log. Skin 44.4 °C at the start, 52.8 to 54.7 °C during AR, recorded (ADR-018). Sunny daylight on a glossy laminate floor. **Label:** measured, unless marked.
- **Seated start (FN-022 fix, verified on the phone):**
  - The floor lay 0.76 to 0.86 m below the camera, under the 1.0 m rule, and read "¿Suelo?" for the first 15 s. It never read "¿Mesa?".
  - When the camera rose to 0.28 m above its start, the floor became 1.08 m below it. The line said "Suelo hallado: alturas desde él" (16 s), and the table read "Mesa · 80 cm" (the person's estimate: about 84 cm).
- **The second question (TR-04, verified on the phone):**
  - On the table, ◇ opened "Esta superficie" with the choices that fit a horizontal surface.
  - Choosing "Suelo" asked "¿Es el suelo?" with "Hay otra superficie 81 cm más abajo", "Cancelar" and "Marcar igual".
  - The person cancelled, and no correction was applied.
- **"Reubicar" after a loss (FN-023 fix):**
  - The camera was covered for 11.3 s. The person then chose "Reubicar" at the question "¿Está donde estaba?" and placed the cube again 3 s later.
  - Chrome stayed open, and every surface key was the same before and after (s1, s5, s9, s7).
  - One session without the crash is consistent with the anchor race of FN-023. It is not proof.
- **A floor that sank:**
  - 1.8 s after the first placement, a 2.65 m² plane appeared at −1.04 m, 24 cm below the floor at −0.81 m. The viewer ignored it as a reflection (TR-05), and 3.3 s later it was gone.
  - From then on the floor plane sank: −0.81 → −0.91 m within 3 s, then to −1.03 m over the next 40 s. The table's plane stayed at −0.01 to 0.00 m, so the table read 80 → 88 → 94 → 103 cm.
  - The cube's anchor was attached to the floor plane. It moved with it, announced as "Se movió 9 cm", "5 cm", "8 cm" and "5 cm".
  - From 95 s the video shows the cube cut along the floor, and from 101 s almost entirely hidden: it had sunk into the real floor, and the depth module hid it behind it.
  - The platform most likely merged the floor with its mirror image, and the merged height moved toward the reflection's. This is **not verified** in the platform.
  - Fixes (ADR-020): content is anchored in the session's world, and a stable horizontal surface does not sink more than 4 cm (TR-02). Both are **verified** on desktop only.
- **Open: floor labels on the table:** seated, "Suelo" chips and the floor's orange fill showed over parts of the real table top (15 to 36 s). The platform's table plane covered only 0.11 m² of the table, so nothing told the viewer that the floor lay under the rest of it. Depth could hide chips behind real things, but it is off while scanning (TR-17).
- **Other numbers:**
  - Frame rate while tracking: 12.5 to 28.2 per second, at the low quality tier from 3 s.
  - `devicemotion`: 44 to 60 events a second.
  - Disk: the whole video was pulled (136 MB).

## FN-025 · The same floor, both ways: planes that rose and jumped, a pin that kept the wrong height, and a place that did not match

- **Date:** 2026-12-03. **Device:** FN-001 phone, charging. **Method:** guided test "Cubo en el suelo brillante y lugar guardado", 140 s, with a 720 × 1600 video (139.4 s) and a page sample every second. It had two AR sessions, the second after "Salir" and "Iniciar AR". The page's event log was read afterwards. Skin 52.5 to 57.8 °C, recorded (ADR-018). Sunny daylight on the glossy laminate floor of FN-024. The viewer included ADR-020: session anchors and the no-sinking rule. **Label:** measured, unless marked.
- **First session: the plane rose:**
  - The cube was placed at 13 s on the floor plane at −0.99 m and anchored in the session's world.
  - The floor plane then rose to −0.96 m (18 s) and −0.89 m (22 s), and stayed between −0.88 and −0.91 m until the end of the session. The cube stayed at −0.99 m.
  - From 13 to 19 s the cube was not visible where it was placed. It appeared at 22 s, when the floor memory took −0.89 m and the floor band started ignoring the floor's depth points.
  - The cube's top was at −0.89 m, exactly where depth saw the floor, so depth hid the whole cube. The real floor was at about −0.89 m, and the cube stood 10 cm under it.
- **Second session: planes everywhere:**
  - Within 60 s the platform reported floor planes at −0.87, −0.95, −1.01, −1.02, −1.06, −1.09, −1.25, −1.32 and −1.48 m. The viewer ignored −1.48, −1.09 and −1.25 m as reflections.
  - One plane rose from −1.29 to −1.02 m. The no-sinking rule then held it at −1.02 m while the platform reported it back at −1.15 to −1.34 m, up to 33 cm lower.
  - That plane read "Mesa", 30 cm above the floor memory. Three more planes were held 27 to 32 cm above their reports and also read "Mesa".
  - At 139 s the floor memory moved 36 cm, from −1.32 to −0.95 m ("El suelo cambió 36 cm; alturas nuevas").
- **Marks and place:**
  - A ⚠ mark was made from the bar, and the place was saved with two points 1.24 m apart, both on the floor. The line said "Punto 2 · Suelo: otra, a 50 cm o más".
  - Returning, the line said "Punto 1: estaba en Suelo". The person's two points were 1.17 m apart, and the viewer refused them ("Los puntos no coinciden"; the tolerance at 1.24 m is 6.2 cm).
  - The person chose "Marcar de nuevo", but the test ended first. A pair aimed at planes whose heights are off by up to 30 cm can land several centimetres off along the line of sight. That this caused the mismatch is **not verified**.
- **Decision (ADR-021):** the no-sinking rule is withdrawn. Depth checks the surface under placed content: the median height of depth points around the base, confirmed by three measurements, moves the content onto it and, on the floor, sets the floor memory. Desktop tests only.
- **Other:** Chrome stayed open across both sessions. The frame rate while tracking was 15 to 28 per second.

## FN-026 · The support check on the phone: the cube stayed on the floor, after six moves

- **Date:** 2026-12-03. **Device:** FN-001 phone, charging. **Method:** guided test "Cubo sobre el suelo real y lugar con la mesa", 140 s, with a 720 × 1600 video and a page sample every second. Skin 54.2 to 57.3 °C, recorded (ADR-018). The same sunlit glossy floor as FN-024 and FN-025, with the support check of TR-19. **Label:** measured, unless marked.
- **Support check:**
  - The cube was placed at 5.8 s at −1.27 m, on a floor plane between −1.24 and −1.29 m.
  - The support check moved it six times in 92 s: 5 cm up (7 s), 12 cm down (16 s), then 3, 4 and 5 cm up (17 to 23 s), and 4 cm up (98 s). From 23 to 97 s it stayed at −1.21 to −1.22 m. In the 24 page samples of that span that carry a measurement, depth was within ±1.5 cm of its base in 19; two more noisy readings (−8.5 and −12.2 cm, at 41 and 89 s) did not reach three in a row.
  - The floor memory became a floor measured by depth at −1.21 to −1.22 m. The table then read "Mesa · 82 cm", against 89 cm from the floor plane and about 84 cm by the person's estimate. **Verified:** the person's estimate and the depth floor agree within 2 cm, closer than the plane's 5 cm.
  - In the video the cube stood whole on the floor from placement to 36 s, also seen from 30 cm away (25 to 33 s). It was never hidden inside the floor, unlike FN-024 and FN-025.
- **The 12 cm drop:**
  - Two measurements 6 and 13 cm below the base came while the person walked around the cube, with the floor band at its 12 cm ceiling, which means very noisy depth. The third agreed, and the cube dropped. Three moves brought it back.
  - Fixes: a measurement whose heights spread more than 4 cm is skipped, and after a move the check waits 3 s. The noisy episode's spread was not recorded, so that the gate would have stopped it is **not verified**.
- **Place with the table's corners:**
  - Saved with two points on the table 0.51 m apart. The line said "Punto 2 · Mesa: otra, a 50 cm o más".
  - The person exited 31 s after the step said so. In the new session no table plane appeared within the 30 s left. The pair tapped was 1.25 m apart and was refused, and the test ended.
  - The plan's fixed times were too short for two sessions: the return was **not tested**. The next plan gives the table time to appear before returning.

## FN-027 · The person's questions about "Guardar lugar": what it keeps, which points, and why saving was refused

- **Date:** 2026-12-03. **Device:** FN-001 phone. **Method:** the person's written questions after FN-021 to FN-026. **Label:** reported by the person, with causes from the code (verified by reading it) and from FN-021, FN-025 and FN-026 (measured).
- **The questions:**
  - What does "Guardar lugar" do, and what should happen when returning?
  - Must the two points be on the floor, and is that what "esquinas de la mesa" meant?
  - Can several places be saved?
  - With a place saved, a new session would not let the person save, even after placing the cube and marks again.
  - Returning always ended in "Los puntos no coinciden".
- **Causes in the viewer:**
  - Nothing said that a place keeps the marks only, not the app's content (the cube).
  - With a place saved and not returned to, "Guardar lugar" was hidden, to avoid overwriting by mistake. Only "Olvidar lugar" got it back, and nothing said so.
  - The match tolerance, max(5 cm, 5 %), was below what aiming at a corner achieves. FN-025 measured 7 cm on the same points.
  - In a new session the table may not be detected yet, and nothing told the person to wait for it (FN-026).
  - hello-ar has one place; the kit allows several, one per `id`, but offers no list.
- **Changes:**
  - The level's line says "Guarda tus marcas para verlas otro día".
  - "Guardar lugar" is always offered, and asks before replacing a saved place.
  - Returning, the line says whether the ring is on the kind of surface the point lay on.
  - The tolerance is max(8 cm, 6 %). Up to 20 cm the viewer says "Casi coinciden" and offers "Usar igual" first.
  - All of this is verified on desktop (`marks.spec.ts`), and **not verified** on the phone.
- **Explained to the person:** the two points are any two fixed corners the person can find again within 1 to 2 cm, on any surface, in the same order. On this floor the table is a better choice than the floor, because the floor plane's height changed by 10 to 30 cm (FN-025).

## FN-028 · The dimmer on the phone, the replace question, and a first support move that was 8 cm off

- **Date:** 2026-12-03. **Device:** FN-001 phone, charging. **Method:** guided test "Atenuar la cámara y lugar con la mesa", 165 s, with a 720 × 1600 video and a page sample every second. Skin 51.9 to 57.4 °C, recorded (ADR-018). **Label:** measured, unless marked.
- **The dimmer (UI-11), verified on the phone:**
  - The person found "◐ 100 %" at the right end of the row without the step's help, and pressed it five times: 65 %, 35 %, 100 %, 65 %, 35 %, 100 %.
  - In the video the room darkened at each step and the cube kept its colours, so only the camera was dimmed.
  - The frame rate stayed at 22.6 to 27.9 per second while dimmed, against 23.2 to 25.5 in the 5 s before.
- **The replace question, verified on the phone:** a place from an earlier test was still saved, because the agent's attempt to clear it timed out. "Guardar lugar" asked "¿Reemplazar el lugar guardado?" with "Se pierden sus 3 marcas guardadas", and the person accepted.
- **Points:**
  - Saving, a second press of "Aquí" landed less than 50 cm from the first point ("Muy cerca"). The place was then saved 1.13 m apart, forgotten by the person, and saved again 0.61 m apart on the table.
  - Returning in the new session, a tap on the scene got "Usa los botones de abajo", and "Muy cerca" came again. The test ended with point 2 at 0.43 to 1.47 m from point 1, so the return was **not completed**.
  - Repeated presses of "Aquí" are the likely cause of "Muy cerca" (**not verified**: presses are not logged). Fixes: a second press within 700 ms is ignored, and a second point within 10 cm of the first says "Mueve el aro al punto 2".
- **Support check:**
  - 2 s after placement, depth put the support 8.5 cm above the base, and the cube moved up 8 cm. Over the next 9 s depth came back down, and the cube moved down 5 cm.
  - The final depth floor was −1.255 m, 1.3 cm above the plane's −1.268 m. The table then read "Mesa · 83 cm", against about 84 cm by the person's estimate.
  - The first move was wrong. ARCore documents that depth from motion becomes valid only after the phone moves (sources.md, section 4). Fixes: depth counts 2 s after it became fresh, and four agreeing measurements are needed instead of three.
- **Test design:** saving and returning in one 165 s run left too little time twice. The next tests split them: one run saves, a second run, with a fresh page, returns.

## FN-029 · A saved place came back on the phone from two door-frame corners; a pair 2.1 m off had been accepted

- **Date:** 2026-12-03. **Device:** FN-001 phone, charging. **Method:** three runs.
  - Two guided tests of 90 s each, "Lugar 1 de 2: guardar con la mesa" and "Lugar 2 de 2: volver con la mesa", with a 720 × 1600 video and a page sample every second. Times below are seconds into each recording.
  - Then the person's own run, without a recording. Its numbers come from the page's event log, read over the DevTools protocol after the run.
  - Skin 43.6 to 55.1 °C, recorded (ADR-018).
  - **Label:** measured, unless marked.
- **Part 1, saving:**
  - Three marks were made while scanning (⚠ Peligro, 🚪 Salida, • Nota). The place was saved with two points on "Mesa", 0.56 m apart. "Muy cerca" came once, at 54.5 s.
  - The floor memory took a plane at −0.94 m while a "¿Suelo?" plane lay at −1.29 m. The table then read "Mesa · 47 cm", against about 84 cm by the person's estimate.
  - With the floor at −1.29 m, the table would read 82 cm, as depth measured in FN-026. So a surface about 35 cm above the real floor was taken as the floor. What that surface was is **not known**.
  - The cube was placed at 76 s, and the support check (TR-19) moved it 3 cm.
- **Part 2, returning, first AR session:**
  - The floor appeared 9 s after the start at −1.01 m and grew to 3.8 m² at −1.04 m. A table plane of 0.28 m² appeared at −0.50 m and read "Mesa · 56 cm".
  - In the video, the floor's chip "Suelo" stood over the table top from 8 to 22 s, as in FN-024.
  - At about 22 s the person opened the surface button with the reticle on the table top and chose "No es superficie". The correction went to the floor plane, not to the table, which kept "Mesa · 55 cm" in the video until the session ended.
  - Likely cause (**not verified**: the hit's height is not logged): the table plane covered only part of the top. The hit passed through the undetected part and landed on the floor plane under the table, so the surface button named the floor.
  - The person's report: they believed the answer had stopped the table from being any surface. The log shows that the floor was the surface removed.
  - The person exited at about 41 s and started AR again 2 s later.
- **Part 2, second AR session:**
  - Tracking reported "tracking" throughout. Yet no plane became stable for 26 s with the table in view, against 9 s in the first session.
  - Then planes came at impossible heights: 12.1 m² at 4.73 m below the session's start, 0.22 m² at −4.33 m, and a downward-facing plane at −1.21 m. Every horizontal plane was ignored (too low, or a ceiling), and only walls got chips.
  - The cause is **not known**. It came at 55 °C skin, 2 s after the previous session ended.
  - The two points were tapped 2.66 m apart, against 0.56 m saved. "Los puntos no coinciden" offered "Marcar de nuevo" and "Usar igual", and the person chose "Usar igual" (after the recording, from the event log).
  - The marks were placed from the wrong pair, while the line said "Alineado: ±7 cm en la marca más lejana": the estimate for a perfect pair. The person did not find the marks (reported).
  - Fixes:
    - beyond the 20 cm near miss, only "Marcar de nuevo" is offered;
    - a pair accepted with a difference counts it in the error: each tap is assumed off by half the difference, never less than 2 cm (`returnErrorM`, property A6).
    - Both are **verified** on desktop: in `marks.spec.ts`, a pair off by more than 20 cm shows "The points do not match" without "Use anyway".
- **The person's own run, the place recovered:**
  - First session:
    - The floor settled between −1.32 and −1.48 m, a 16 cm move that was announced.
    - Six marks: four ⚠ Peligro and one 🚪 Salida on the floor, and one 🚪 Salida on no named surface.
    - The place was saved with points 0.69 m apart.
  - The method, **reported by the person:**
    - They chose two spots to stand on, the two ends of a door frame. From one spot they saved the position of the other.
    - Returning, they stood on the spot they had marked and aimed at where they had stood before.
  - A cube placed on a table in the first session moved 18 cm and then 9 cm with its ARCore anchor. Both moves were announced ("Se movió 18 cm para ajustarse al lugar").
  - New AR session:
    - The person exited and started a new AR session on the same page. The place was read again from storage, but the page was not reloaded. The floor moved 21 cm (−1.41 to −1.62 m).
    - 13 s after pressing "⌖ Lugar", the place was aligned. The pair matched the saved distance to within 1 cm (difference 0 cm). Six marks were restored.
    - The line said "Alineado: ±24 cm en la marca más lejana". By the formula of PL-03, the farthest mark was about 3.7 to 3.9 m from point 1.
  - Result, **verified by the person's eye, not measured:**
    - Every mark they looked for, five of the six restored, stood in its place, with no error they could see.
    - Whether the sixth was checked is not known.
    - Because no error was visible, the ±24 cm estimate is likely conservative.
- **What this shows:**
  - Two-point return works on this phone when the points are fixed and easy to find again. Two door-frame corners on the floor, each aimed at from a spot the person can stand on again, matched at the first try.
  - Every earlier return on the phone had failed, each for a different reason:
    - FN-021: points on plain floor that could not be found again;
    - FN-025: floor points, a mismatch;
    - FN-026: no table plane in time;
    - FN-028: repeated presses;
    - part 2 here: a session with impossible heights.
- **Open:**
  - A hit through an undetected part of a table onto the floor below, and the floor's chips over the table (FN-024). Depth could refuse a hit that lies far behind the real surface; this is not done.
  - A surface 30 to 35 cm above the real floor taken as the floor (part 1).
  - The second session's impossible heights.
  - A far mark and a mark on a wall have not been tried on the phone (viewer-places task 8b; see FN-030).

## FN-030 · A mark on a wall; a far target behind a plain wall, then refused by depth

- **Date:** 2026-12-03. **Device:** FN-001 phone, charging. **Label:** measured, unless marked.
- **Method:** two guided tests with a 720 × 1600 video and a page sample every second. Times are seconds into each recording.
  - "Marca lejana y marca en una pared", 100 s, skin 42.7 to 55.5 °C.
  - "Marca lejana, otra vez", 100 s, skin 42.5 to 53.1 °C, after the fix below.
  - Heat recorded (ADR-018).
- **A mark on a wall, verified on the phone:**
  - The plain wall became a stable "Pared" of 0.56 m² at 57 s. The reticle turned into the blue vertical ring on it, and "🚪 Salida" was marked at 63 s with orientation vertical.
  - In the video the pin stood on the wall where the ring had been.
  - The mark has no surface name: the hit was not inside the stable wall's outline. Why is **not verified**.
- **A far target behind a plain wall (first test):**
  - From 28 to 58 s the camera faced the same plain wall, 1.5 to 2 m away, before it was a plane. From 33 s on, far targets 4.8 to 7.6 m away (± 0.2 to 0.4 m) came and went, and the line said "A unos 6 m ± 1 m; elige qué es".
  - The ray met the floor plane behind the wall. PL-01 refuses points behind a wall, but only behind walls found as planes.
  - The person had already marked "⚠ Peligro" twice, at 2.8 m and on a table, before the far target appeared. The plan's step text covered the line that would have shown it. No far mark was made.
- **The fix (PL-01):**
  - Where depth is available, the far target needs depth to agree: depth read at the far point and at 4 points around it, with a median closer than the point by more than max(0.5 m, 25 %), refuses it.
  - Asking keeps depth running. The target waits up to 1.5 s for a first depth frame. With too few readings, as on an open floor beyond depth's 8 m, the target is not refused.
  - Code: `farBlockedByDepth` (property F4), the depth module's `farCheck`, and `ctx.setFarGuard`.
  - **Verified** on desktop: `depth.spec.ts`, with injected walls at 2 m (refused), 5.5 m and 8 m (allowed) for a point 6 m away.
- **Second test, after the fix:**
  - At 23 s, facing the plain wall again, the guard refused a far point 7.4 m away, and no far reticle appeared (video, 20 to 27 s). **Verified** on the phone.
  - At 87 to 95 s it refused points 14.6 m and 5.5 m away, with a wall in view.
  - At 96 s it allowed a far point 2.1 m away on the real floor near a wall, where hit-test had no plane.
  - Aimed through the door and along the flat, hit-test reached the floor plane up to 6.8 m away, so no far target was needed. The person's mark at 76 s was a near hit at 4.1 m.
- **What this shows:** indoors, hit-test covers the floor in view, and far targets matter only outdoors, as ADR-007 plans for the beach waterline 20 to 40 m away. A far mark beyond hit-test on the phone is **not verified**. It moves to roadmap task 26, "Z-Day Drill: beach AR".
- **Test design:** a step's text covers the bar's line for 8 s. A step that asks the person to wait for a line must leave that line visible.

## FN-031 · The ghost on the phone: loaded in 88 ms, at its real size, with distances from the phone's own field of view

- **Date:** 2026-12-03. **Device:** FN-001 phone, charging, on USB.
- **Method:** guided test "Fantasma: carga y nivel de detalle", 100 s, on a concrete floor. Page served by the dev server over `adb reverse`, with a 720 × 1600 video and a page sample every second. The event log was read over the DevTools protocol after the test. Skin 44.4 to 55.6 °C, recorded (ADR-018).
- **Label:** measured, unless marked.
- **Loading (ADR-024):**
  - The least detailed level showed 88 ms after the app started loading, and all three levels were in after 131 ms. Total size: 166 KB.
  - Both times are over USB from the computer, not over a phone network: they show the loader's own cost, not a download.
- **The ghost in the scene, verified on the phone (video, 20 to 98 s):**
  - It stood on the floor at its real size, about 30 cm, with its face and eyes towards the person, and the wavy hem on the ground.
  - The room's light estimate lit it: brighter under the ceiling light, darker when the notification shade dimmed the view at 50 s.
  - Out of view, the edge arrow said "Fantasma" (72 and 76 s).
  - Settings › Modelo offered "Cubo" and "Fantasma" (89 s).
- **Levels of detail:**
  - Read from the phone's own projection, the switching distances were 0.86 m (level 0 to 1) and 2.69 m (level 1 to 2). They match a vertical field of view of about 70°, against 1.04 and 3.25 m for the 60° assumed before AR. `fitToCamera` applied the phone's own view: **verified**.
  - The camera stayed 1.3 to 2.1 m from the ghost for the whole test, so level 1 showed throughout, as the distances say.
  - The person did not get closer than 1.3 m or farther than 2.1 m. The USB cable to the computer limits how far the person can walk. So switching between levels on the phone, and whether it is seen, is **not verified**.
  - At placement the log shows level 0, then level 1 0.3 s later: the level before three.js's first update. That one frame was not seen in the video (**not verified** at frame level).
- **Other:**
  - The floor memory jumped 57 cm before placement, on this floor too (viewer-surfaces O3).
  - The support check moved the ghost up 9 cm onto the floor that depth measured (TR-19), and announced it.
  - Frame rate: 12 to 19 per second, frame p90 70 to 100 ms, at the low tier and 53 to 56 °C. That is the same range as the cube in FN-029 and FN-030 at the same heat. That the ghost costs no frames is **not verified**, because heat and tier confound it.
- **Next:** a level-switch test with room to walk, over Wi-Fi debugging instead of the cable.

## FN-032 · A large space: floor planes at many heights, a floor answer that hid five floors, and a settings button out of reach

- **Date:** 2026-12-03, at night. **Device:** FN-001 phone, on USB to a laptop carried by the person. **Place:** a university's covered concrete courtyard and its corridors, under artificial light.
- **Method:** three guided tests, each with a 720 × 1600 video and a page sample every second, plus the page's event log read over the DevTools protocol after each test. Skin 39.3 to 52.3 °C, recorded (ADR-018). Times are seconds into each recording.
  - "Universidad 1: superficies, correcciones y giro", 168 s.
  - "Universidad 2: guardar un lugar con marcas", 158 s. Its first launch stopped because the USB link dropped and came back.
  - "Universidad 3: volver al lugar guardado": not started, because nobody answered at the computer within 300 s.
- **Label:** measured, unless marked.
- **Floor planes at many heights:**
  - In test 2 the platform reported floor planes from −1.0 to −1.6 m across the courtyard, all within one session. They included 77.3 m² at −1.323 m, 39.7 m² at −1.41 m and 27.8 m² at −1.407 m. In the video they are the same flat concrete.
  - The floor memory moved by 17 to 38 cm several times in tests 1 and 2.
  - Flat floor patches read "Mesa · 25 cm" and "Mesa · 26 cm" (video 2:21). One "table" was 18.1 m², far larger than any table.
  - The floor was cleared from about 72 to 134 s of test 2. For those 62 s no far target could be offered and no height could be read.
  - Likely cause: tracking drift over tens of metres, which tilts and shifts planes far from where the session started (Scargill et al. 2022 measured 3.4 to 25.1 cm of drift after walking away and back). The viewer keeps one floor height for the whole space. This is **not verified** in the platform.
- **A floor answer hid five floors (the person's report, reproduced in test 2):**
  - At 154 s the person marked a 1.14 m² surface as "Suelo", which the viewer had read as a table. The line said "Suelo marcado: alturas desde él".
  - Within 31 s, five floor planes 8 to 36 cm lower were ignored as reflections: 77.3, 39.7, 27.8, 1.8 and 2.4 m². In the video their fill vanished at once (2:34 to 2:36) and did not come back.
  - Cause, **verified** by reading the code: since FN-024, a surface more than 8 cm below a floor the person marked counts as a mirror image (TR-05). The rule holds for the whole space and the whole session. And the person's answer sets one floor height for every surface.
- **"No es superficie" (the person's report, not recorded):**
  - The person reported that an area marked "No es superficie" never shows a surface again.
  - Cause, **verified** by reading the code: a correction sticks to the surface for the whole session. The platform keeps merging planes as it sees more; in test 1 one floor grew from 2.7 to 71.9 m² under the same key. So an ignored patch can take the area around it.
  - An ignored surface shows nothing to press, so the person cannot take the answer back. Only Settings › Superficies › "Olvidar todas" undoes it, for every surface at once.
- **Tracking:**
  - 25 short losses in test 1 (50 to 400 ms, most with cause "unknown"), and 3 strips past 0.9 s.
  - Frame rate 10 to 14 per second at the low tier, at 46 to 52 °C.
  - Covering the camera in test 2: the strip "Sin seguimiento", then the question about the content after 5.1 s; tracking came back after 7.8 s.
- **Marks and places, verified on the phone:**
  - Test 1: four "⚠ Peligro" on the floor and a "🚪 Salida" on an open gate's frame. The edge arrow "Cubo" pointed at the cube while it was out of view.
  - Test 1, far placement: depth refused a far point 4.3 m away once, then allowed it ("A unos 4 m ± 1 m").
  - Test 2: a place saved from two door-frame corners 1.02 m apart, with five marks; two "• Nota" were added with no surface name.
  - The return was **not tested** (test 3 did not start).
- **Interface:**
  - The app's "⚙ Ajustes" sits at the end of the scrolling row. In the videos the row ends at "Lug…" and the button is out of view (the person's report: "perdido al final").
  - Taps on the scene while the Marks level was open got "Usa los botones de abajo, no la pantalla" again.
- **Landscape:**
  - The viewer has no orientation handling: it neither locks nor adapts.
  - During test 1's step that asked to turn the phone, the page stayed 392 × 872, portrait-primary. Whether the person turned the phone, and what Chrome does with an AR session when it is turned, are **not verified**.
- **Test 3, the return** ("Universidad 3: volver al lugar guardado", 147.5 s, run later after a second launch):
  - The session started in a dark corridor. Within 22 s the floor memory moved from −1.58 to −1.12 m. The floor by the door read "Mesa · 35 cm" (video 0:14).
  - The person marked that surface as the floor and confirmed it at the second question ("Marcar igual"). Every height then counted from −0.84 m, and lower floor planes lost their names.
  - The pair was tapped 0.87 m apart, against 1.02 m saved (−15 cm). "Casi coinciden" offered "Usar igual" first, and the person took it. The line said "Alineado: ±55 cm en la marca más lejana", which counts the difference (A6, FN-029).
  - All five marks came back. The video shows "• Nota" (1:12), "🚪 Salida" (1:34) and "⚠ Peligro" by the bike rack (1:42). Whether each stood where it had been put is **not verified**: the person left before saying.
- **Videos kept** for the demo (`sessions/`, git-ignored): `2026-12-03T22-42-50-universidad-1-…`, `2026-12-03T22-53-26-universidad-2-…` and `2026-12-03T23-27-43-universidad-3-…`.

## FN-033 · Chrome keeps the orientation an AR session starts in; the side column on the phone

- **Date:** 2026-12-04, at night. **Device:** FN-001 phone (Chrome 151, ARCore 1.57), on USB to a laptop, charging. **Place:** a bedroom with a wooden floor, under artificial light.
- **Method:** two guided tests, each with a 720 × 1600 video and a page sample every second (`screen.orientation.type`, `innerWidth` × `innerHeight`, the bar's layout, the column's place, the gear's place, the event log). Skin 43.2 to 54.2 °C, recorded and the tests went on (ADR-018). Times are seconds into each recording.
  - "Orientación 1: app vertical girada en la AR, y el engranaje", 109 s, hello-ar with the default `portrait`.
  - "Orientación 2: app horizontal con la columna lateral", 119 s, hello-ar with `?orientation=landscape`.
- **Label:** measured, unless marked.
- **Chrome keeps the start orientation (test 1):**
  - The person placed the cube, then held the phone sideways from about 17 to 44 s. In the video the room and the cube turn 90° on a screen that stays portrait, and the bar stays at the bottom.
  - All 97 samples read `portrait-primary 392×872`, and no `rotate-request` event came during the session. The page saw no change at all.
  - Tracking held in every sample, and the cube stayed on the floor while the phone was sideways (verified in the video).
  - This confirms what Chromium's source says (sources.md, section 4): the session keeps the orientation it starts in. The in-session warning line of UI-13 can only appear in the 3D view, never in AR.
- **The same in landscape (test 2):**
  - The start screen asked to turn the phone. The event log has a `rotate-request` to `landscape`, then `null` when the phone was turned, then the `orientation` event `landscape`, `side`, `handheld: true`, `landscape-primary`.
  - All 105 samples read `landscape-primary 872×392`, including from about 86 to 98 s, when the step asked for the phone upright for 10 s. In the video the image does not turn in those seconds, so the person may not have turned the phone (**not verified**). Test 1 already shows the lock.
- **The side column on the phone (test 2, verified in the video):**
  - The column was 111 to 147 px wide, 13 to 17 % of the 872 px width. The gear stayed at (819, 339), the bottom-right corner.
  - The Marcas level read well: back and "Marcas" on top, five entries below, the line at the bottom of the scene.
  - Problem: the settings column had eight entries, about 400 px, on a screen 392 px tall. It scrolled, and "Mano izquierda" sat cut off at the top edge. The person did not press it, and the samples have no `hand` event.
  - Problem, minor: while the settings column was open, edge-arrow and mark labels showed under it.
- **The gear in portrait (test 1, verified):**
  - The person opened the settings at 58 s, 2 s after the step asked for them, without help.
  - "Atenuar" went 100 → 65 → 35 %, and the room darkened in the video.
  - "Mano izquierda" moved the gear from x = 339 to x = 10 px and the column to the left. Taking it away moved them back.
  - At the end the person opened "Superficies" instead of pressing "Salir". The line still showed the step, so it is not clear whether this was a mistake (**not verified**).
- **Frame rate:** median 19.6 per second in test 1 and 17.7 in test 2 (minimum 11.9 and 14.1), at 49 to 54 °C skin.
- **Done after this note:**
  - In landscape, the settings that do not fit start a second column towards the scene. `orientation.spec.ts` checks it at 780 × 300 for both hands: every entry on screen, none over the bar's column.

## FN-034 · Crowds on the phone: no frame-rate cost at the low tier, and a row that jumped back after a choice

- **Date:** 2026-12-04, morning. **Device:** FN-001 phone (Chrome 151, ARCore 1.57), on USB to a laptop, battery full. **Place:** a room with a wooden floor, in daylight.
- **Method:** one guided test, "T11: multitudes de fantasmas", 134 s of 720 × 1600 video and a page sample every second (frame rate, loop and frame percentiles, tier, crowd telemetry, draw calls). hello-ar with the ghost; Settings › Multitud. Skin 41.2 °C before, then 49.7 to 55.4 °C, recorded and the test went on (ADR-018). Times are seconds into the recording.
- **Label:** measured, unless marked.
- **The tier:** the session started at `medium` and dropped to `low` ("slow") before the first crowd. The whole crowd part ran at `low`.
- **Frame rate in the experience, by crowd (medians over the samples):**

  | Crowd                        | Samples | fps (min to max) | loop p90 | frame p90 |
  | ---------------------------- | ------- | ---------------- | -------- | --------- |
  | None                         | 27      | 16.8 (15.8–18.9) | 15.1 ms  | 86.9 ms   |
  | Ring, 16 of 16 (VAT)         | 37      | 17.3 (14.6–21.6) | 13.2 ms  | 83.1 ms   |
  | Group, 24 of 120 (sway, low) | 49      | 16.7 (12.9–20.7) | 10.3 ms  | 100 ms    |

  The crowds did not lower the frame rate measurably at this tier. The phone was already slow without them, at 50 to 55 °C. Each crowd added 2 draw calls (the ghost's body and eyes), as on desktop.

- **The budget (verified):** the group asked for 120 ghosts and showed 24 at `low`, as CR-02 says; `crowd-size` logged both crowds. No notice appeared, because the tier did not drop while a crowd was shown.
- **What the video shows (verified):** the ring of 16 stood on the floor around the ghost the person placed, each floating at its own pace, and held its place while the person walked around it (36 to 64 s). The group stood on the floor between furniture (104 to 126 s).
- **Problem: a choice at the end of a long row jumped out of view.** "Ninguna", "Anillo que flota" and "Grupo que se mece" do not fit 323 px. The person swiped the row to reach "Grupo que se mece" and pressed it. The row jumped back to its start, so the chosen option was cut off at the right edge (about 78 s). Cause, **verified** by reading the code: every repaint of a level set its row's scroll to 0.
- **"Ninguna" not pressed:** at 108 s the step asked for "Ninguna", and the group stayed to the end. The person says they forgot to press it, and that the button works. On desktop it works (`crowds.spec.ts`); on the phone it was not pressed (**not verified**).
- **Done after this note:** a repaint of the same level keeps the row's scroll, and opening a level scrolls just enough to show the chosen option. `layout.spec.ts` checks both at 360 px.

## FN-035 · A child's drawing of a cat became a 1.72 m model in 0.58 s on the phone

- **Date:** 2026-12-04, midday. **Device:** FN-001 phone (Chrome 151, ARCore 1.57), on USB to a laptop. **Place:** a room with a wooden floor, in daylight.
- **Method:** one guided test, "T12: tu dibujo en 3D y en AR". The person photographed their own drawing on the phone's drawing page, which is not recorded, then opened AR, which is recorded: 119 s of 720 × 1600 video and a page sample every second. Skin 53.1 to 56.2 °C, recorded and the test went on (ADR-018).
- **Label:** measured, unless marked.
- **The drawing:** a cat drawn with crayons and a black outline: a large yellow face with pink ears, a red nose, whiskers and a smile, on thin crossed legs.
- **Building on the phone:** rebuilding the model from the kept photo took 577 ms (`drawing-loaded`): decoding, segmentation, both levels and the texture. No problem was named. The person set 1.72 m, and the model came out 0.70 m thick (round cross-sections, DW-02). Levels: 11,688 and 2,016 triangles.
- **In AR (verified in the video):**
  - The cat stood on the floor at life size and was recognisable from the front: face, colours, whiskers and outline as drawn.
  - The person walked in front of it and around it, and the model held its place.
  - Frame rate median 14.9 per second (11.8 to 19.5) at the `low` tier.
- **Problem: the back was olive, not yellow.** Seen from behind (about 1:31 to 1:38) the cat was dark olive. Cause, **verified** by reading the code: the back is the photo blurred, and blurring mixed the black lines and whiskers into the yellow.
- **Not seen:** no crowd was made. The samples show no "Multitud" level and no crowd at any time (**not verified** why). A system screenshot preview appeared at 46 s.
- **Done after this note:** before the blur, line pixels (much darker than their neighbours) take the fill colour around them. A test with a yellow face crossed by thick black lines checks that the back stays yellow. It fails without the change.

## FN-036 · Z-Day Drill's step cards on the phone: people tap to mark, and a lost track ate the drill's time

- **Date:** 2026-12-04, afternoon. **Device:** FN-001 phone (Chrome, ARCore), on USB to a laptop. **Place:** a flat with a wooden floor, a window, a balcony door, a table and chairs, in daylight.
- **Method:** one guided test, "Demo: Z-Day Drill paso a paso", for the demo video. 170 s of 720 × 1600 video and a page sample every second. The guided test ends AR when the recording ends. The person then started AR again on their own, marked everything again and ran the drill, without a recording. That part is known from the page's event log only. Skin 46.7 °C at the start and 52.9 to 57.7 °C during the test, recorded and the test went on (ADR-018).
- **Label:** measured, unless marked.
- **Seen in the video (verified):**
  - "Tap to start here", then the first card, "Mark the unsafe spots!". Its drawings ran one after another with captions, over a dark layer that let the room show through.
  - After one tap the bar showed only that step: "1/4 · Unsafe spots", Mark danger, Undo, Next.
  - The cards for steps 2 and 3 followed. The escape points showed as gold rings with a trail of dots between them.
  - The page was in English: its language had been switched to EN on the start screen (stored `hk.lang`), so the `?lang=es` link did not decide it. The viewer works as designed here (the start screen's choice is kept).
- **Problem 1: people tap the screen to mark.** At 0:42 and 0:49 the bar answered "Use the buttons below, not the screen" twice, before the first danger was marked.
- **Marks:** in the recorded session, 7 dangers, 6 safe spots and 8 escape points. In the second session, 4 dangers, 3 safe spots, 8 escape points and the zone. The first zone mark was replaced 24 s later by a second one.
- **Problem 2: the drill ran out of time.**
  - The drill allowed 70 s. The person held on for 5 s in a safe spot, then evacuated, and time ran out (`elapsedS` 70, `dangerS` 0).
  - Tracking was lost for 24.2 s of those 70 s. The clock kept running meanwhile.
  - The zone was marked about 5.7 m from the last escape point, back near the start of the route, so the way to it doubled back.
- **Frame rate:** median 14.3 per second (10.3 to 22.3). The tier went from `medium` to `low` in the first seconds, at a skin temperature above 52 °C (**not verified** as the cause).
- **Done after this note:**
  - A tool that aims can now take taps in the scene (`setAiming(owner, on, surface, onTap)` in the viewer). In Z-Day Drill a tap marks the current step's kind, and the buttons still work.
  - The drill's clock waits while tracking is lost or starting.
  - The zone card says the zone goes at the end of the route.
