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
