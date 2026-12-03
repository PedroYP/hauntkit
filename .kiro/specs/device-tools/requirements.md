# Requirements: Device tools (Task 4)

## Introduction

The agent must be able to see what happens on the phone without a person describing it: open the app, read the viewer's live state, take screenshots, record the screen with telemetry, and turn recordings into contact sheets (a grid of key frames) it can analyse. A skill guides people through USB debugging and test routes, and a Stop hook asks for a phone test only when a milestone is ready.

## Glossary

- **Device MCP**: `skeleton/tools/device-mcp`, a Model Context Protocol server over stdio.
- **Session folder**: `sessions/<timestamp>-<label>/` at the repository root, git-ignored.
- **Contact sheet**: one JPEG tiling frames sampled from a video, each stamped with its time.
- **Milestone flag**: `.kiro/local/milestone.json`, written when a change is ready for a phone test.

## Requirements

### 1. Devices and pages

1.1 THE server SHALL list connected devices with their state and model, and use `ANDROID_SERIAL` or the first authorised device by default.
1.2 WHEN asked to open a URL THE server SHALL accept only `http(s)` URLs, quote them for the device shell, and open them in Chrome by explicit component (FN-003).
1.3 THE server SHALL set up `adb reverse` for requested ports and `adb forward` for Chrome DevTools before CDP calls.

### 2. Live state

2.1 THE server SHALL evaluate JavaScript in the page whose URL matches a filter, preferring the visible tab, with a time limit.
2.2 THE server SHALL return the viewer's state, telemetry and recent events in one call.

### 3. Images

3.1 THE server SHALL capture the page through CDP (only the page) or the whole screen through `screencap`.
3.2 IF a whole-screen capture or recording is requested while Chrome is not in the foreground THEN THE server SHALL refuse unless `force` is set, and say what is in front (FN-005).
3.3 THE server SHALL save every image in the session folder and return it as image content.

### 4. Recording

4.1 WHEN recording starts THE server SHALL record the screen on the device (up to 180 s) and sample telemetry over CDP at a fixed interval, including which window has focus.
4.2 WHEN recording stops THE server SHALL pull the video, delete it from the phone, write telemetry as JSON lines, and return a contact sheet.
4.3 THE contact sheet SHALL cover the requested time range evenly, stamp each tile with its time, and stay within 2000 px in width.

### 5. Phone health

5.1 THE server SHALL report battery level, charging state, battery temperature and the thermal status.

### 6. Workflow

6.1 THE skill `device-test-session` SHALL explain USB debugging per brand, the test route format, recording rules and how findings go to the logbook.
6.2 WHEN a milestone flag exists and has not been asked about THE Stop hook SHALL ask once whether to test on the phone; WHEN the person accepts THE hook SHALL hand the route to the agent and clear the flag.

## Correctness properties

- P1 `shellQuote` output, interpreted by a POSIX shell, yields the original string (checked by an exact inverse parser).
- P2 `buildOpenUrl` rejects every non-http(s) URL.
- P3 `sheetLayout` covers the range: the first sample is at or after the start, the last at or before the end, samples are evenly spaced and there are at most cols × rows.
- P4 `pickTab` returns a tab matching the filter whenever one exists, and a visible one whenever a matching visible one exists.
- P5 The milestone flow asks at most once per flag.
