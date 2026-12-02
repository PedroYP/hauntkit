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
