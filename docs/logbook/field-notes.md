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
