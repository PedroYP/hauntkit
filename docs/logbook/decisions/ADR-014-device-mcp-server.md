# ADR-014: Give the agent eyes on the phone through its own MCP server, with privacy guards

## Status

Accepted. 2026-12-02. Task: T04.

## Context

Handheld AR fails in ways that only show on the device: tracking, heat, text that wraps on a narrow screen, content that drifts. A person describing these in words is slow and lossy. The agent needs to open the app on the phone, read the viewer's live state, see the screen, and analyse recordings. A recording is better than a screenshot because it shows behaviour over time. Agents read images, not video, so recordings must become contact sheets (time-stamped grids of key frames) next to telemetry.

The team's phone is a Xiaomi (MIUI): `adb shell input tap` is blocked there, and the first automated capture recorded personal notifications (FN-005).

## Options

1. Shell scripts called from skills. Quick, but every agent rebuilds the commands, quoting is fragile on Windows (FN-003), and there are no typed parameters.
2. A general-purpose community mobile MCP server. It covers taps and screenshots, but it knows nothing about the viewer's state, does not pair recordings with telemetry, and its taps do not work on MIUI.
3. **A HauntKit MCP server (`skeleton/tools/device-mcp`, stdio, TypeScript on Node type stripping) with eleven tools:**
   - devices, port reversing and opening URLs;
   - viewer state and JavaScript evaluation over the Chrome DevTools Protocol;
   - page and screen screenshots;
   - recording with telemetry and contact sheets;
   - logcat, battery and thermal status.

   Pure helpers (quoting, parsers, sheet layout, tab choice) are property-tested.

## Decision

Option 3. It is specific to what an AR app needs to show, it works the same for the person building the kit and for anyone who clones it, and it can enforce privacy rules in one place:

- whole-screen captures and recordings refuse to start unless Chrome is in front;
- telemetry records focus changes;
- files stay in git-ignored session folders.

## Consequences

- **Measured:** the full loop works on the team's phone through a real MCP client (FN-008): open, state, press Start AR, page screenshot, a 33.8 s recording with 29 telemetry samples, and an 18-tile contact sheet. The first analysis found a real bug (a false "lost tracking" message while the camera started).
- Taps inside the AR scene still come from the person. The scripted equivalent is `window.__hk.place()`.
- Picture-in-picture windows are not detected by the focus guard (FN-009). The skill covers this with a checklist, not with code.
- The server is registered through `.kiro/settings/mcp.json`, which the agent may not write (workspace permission rule). The repository ships `skeleton/tools/device-mcp/mcp.example.json`, and the Power (T31) will carry the same configuration.

## Sources

- Model Context Protocol TypeScript SDK 1.32.2 (`McpServer.registerTool`, stdio transport): https://github.com/modelcontextprotocol/typescript-sdk, read 2026-12-02.
- Kiro MCP configuration: https://kiro.dev/docs/mcp/configuration/, read 2026-12-02.
- Chrome DevTools Protocol, `Runtime.evaluate` and `Page.captureScreenshot`: https://chromedevtools.github.io/devtools-protocol/
- Field notes FN-003, FN-005, FN-008, FN-009.
