# Design: Device tools (Task 4)

```mermaid
flowchart LR
  K[Kiro agent] -- MCP stdio --> S[device-mcp server.ts]
  S --> A[adb.ts: argv builders, parsers]
  S --> C[cdp.ts: tab choice, evaluate, screenshot]
  S --> F[ffmpeg.ts: contact sheet filter]
  A -->|execFile, no shell| ADB[(adb)]
  C -->|WebSocket :9222| CH[Chrome on the phone]
  F -->|execFile| FF[(ffmpeg / ffprobe)]
  S --> D[sessions/ folder]
```

- All process calls use `execFile` with argument arrays. The only string interpreted by a shell is the command passed to `adb shell`, and every untrusted part of it goes through `shellQuote`.
- Tools are found with the doctor's locator (PATH, Android SDK, winget folders).
- The viewer exposes `window.__hk.telemetry()` in development builds: stage, tracking, fps, loop p50 and p90, candidate, placement, last error. Telemetry samples add the focused window.
- Recording uses `adb shell screenrecord --time-limit N` in a child process and is stopped with `pkill -INT screenrecord` so the MP4 is finalised.

## Tools

| Tool                           | Purpose                                                  |
| ------------------------------ | -------------------------------------------------------- |
| `list_devices`                 | serials, states, models                                  |
| `reverse_ports`                | `adb reverse tcp:P tcp:P` for dev servers                |
| `open_url`                     | open a page in Chrome on the phone                       |
| `viewer_state`                 | `__hk.state()`, telemetry and recent events              |
| `cdp_eval`                     | evaluate an expression (optionally as a user gesture)    |
| `screenshot`                   | `page` (CDP) or `screen` (screencap), saved and returned |
| `record_start` / `record_stop` | screen recording + telemetry, returns a contact sheet    |
| `contact_sheet`                | sheet from any video, optionally a time range            |
| `logcat`                       | recent log lines, filtered                               |
| `battery_thermal`              | battery and thermal status                               |

## Milestone hook

`scripts/milestone.ts mark "<route>"` writes the flag. A Stop hook with `confirm` and `confirmCommand` runs `milestone.ts confirm`: it prints `{"skip": true}` unless a flag exists that was not asked about yet, and marks it as asked. On "Test now" the hook runs `milestone.ts consume`, which prints the route for the agent and deletes the flag.
