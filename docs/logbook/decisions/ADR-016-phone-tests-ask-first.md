# ADR-016: Phone tests ask first, and the person starts AR

## Status

Accepted. 2026-12-03. Tasks: T04 (device tools), applied from T06 on.

## Context

Until T06 the agent opened the app on the phone, pressed "Iniciar AR" over the DevTools protocol and started recording. The person reported that this happened without warning: they were not always looking at the phone, and the explanation in the chat had scrolled away. A phone that films a room without warning is also a privacy risk (FN-005, FN-009). And the phone can overheat within a minute (FN-013, FN-016).

## Options

1. **Ask in the chat and wait for a reply.** Simple, but the person must be reading the chat, and scripts cannot wait for it.
2. **Rely on Kiro's MCP approval prompt.** Kiro asks before every MCP tool call unless the tool is in `autoApprove`, and shows the arguments (https://kiro.dev/docs/mcp/usage, read 2026-12-02). It needs the server registered in `.kiro/settings/mcp.json`, which the agent may not write. It also does not cover scripts that drive the server directly.
3. **MCP elicitation** (a form from the server). Documented for Kiro CLI; support in the IDE is **not verified**.
4. **A plan, a dialog at the computer, a banner on the phone, and the person starts AR.**
   - A test plan (`plan.ts`) states what is tested, how long it lasts and each step.
   - `confirm_test` shows the plan in a dialog on top of every window.
   - `phone_brief` shows the steps on the phone.
   - The agent waits until the person presses "Iniciar AR".
   - `guided.ts` runs the whole sequence, reading the heat. Until ADR-018 it also refused hot phones and stopped early; since then the heat is recorded and the test goes on.

## Decision

Option 4. It works whether the person is at the computer or at the phone, from the Kiro chat and from scripts alike. AR never starts behind anyone's back. When the tools are called from the Kiro chat, option 2 adds Kiro's own prompt on top.

## Consequences

- Every phone test needs a written plan. That also makes recordings easier to analyse and to repeat.
- A test waits for people: the guided runner gives them up to `startWithinS` seconds to press "Iniciar AR", then stops without recording.
- The dialog uses Windows Forms on Windows, `osascript` on macOS and `zenity` on Linux. Elsewhere `confirm_test` answers "unavailable", and the guided runner does not start.
- The decision is wrong if people still feel surprised by tests. The test is simple: ask them after a few sessions.

## Sources

- Field notes FN-005, FN-009, FN-013, FN-016.
- Kiro documentation: MCP tool approval and `autoApprove` (https://kiro.dev/docs/mcp/usage), notifications (https://kiro.dev/docs/ide/chat/notifications), read 2026-12-02.
