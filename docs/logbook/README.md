# HauntKit logbook

This folder is the project's memory: what we decided, why, what we measured, what we learned, and how Kiro was used to build it. It is written while the work happens, task by task, and checked by `npm run logbook:check`.

## How to read it

| If you want...                                              | Read                                               |
| ----------------------------------------------------------- | -------------------------------------------------- |
| The story in order                                          | [journal.md](journal.md)                           |
| Why the architecture is the way it is                       | [decisions/](decisions/) (ADRs, one decision each) |
| The research behind the UI and what we took from each paper | [sources.md](sources.md)                           |
| HauntKit's model of a universal handheld AR interface       | [ux-synthesis.md](ux-synthesis.md)                 |
| Our own measurements on the phone and on site               | [field-notes.md](field-notes.md)                   |
| Achievements and innovations, with evidence                 | [milestones.md](milestones.md)                     |
| How each Kiro feature was used, and why                     | [kiro-usage.md](kiro-usage.md)                     |
| Lines and numbers for the video and the submission          | [pitch-material.md](pitch-material.md)             |

The normative UI rules (IDs, sources, enforcement, verification) live in [skeleton/docs/design-rules.md](../../skeleton/docs/design-rules.md); this logbook explains them and links to them.

## Evidence labels

- **measured**: we measured it; the number and conditions are given.
- **verified**: we ran it and saw it work, but did not quantify it.
- **not verified**: from documentation, papers or reasoning only.

## Decisions so far

| ADR                                                          | Decision                                                                   |
| ------------------------------------------------------------ | -------------------------------------------------------------------------- |
| [001](decisions/ADR-001-web-ar-stack.md)                     | WebXR + three.js + TypeScript                                              |
| [002](decisions/ADR-002-capability-layer.md)                 | Capability object and platform adapters                                    |
| [003](decisions/ADR-003-drawing-to-3d-tiers.md)              | Drawing to 3D in three local tiers, Kiro models as interpreters            |
| [004](decisions/ADR-004-view-standard.md)                    | Necessary and sufficient views, one real length                            |
| [005](decisions/ADR-005-hazards-suggested-then-confirmed.md) | Hazards suggested from data, confirmed by people                           |
| [006](decisions/ADR-006-street-mode-by-stops.md)             | Street mode by stops                                                       |
| [007](decisions/ADR-007-shoreline-by-two-taps.md)            | Shoreline by two taps                                                      |
| [008](decisions/ADR-008-licensing.md)                        | MIT for code, per-asset licenses                                           |
| [009](decisions/ADR-009-v1-scope.md)                         | What stays out of v1                                                       |
| [010](decisions/ADR-010-tools-without-build.md)              | Tools on Node type stripping; TypeScript 6.0                               |
| [011](decisions/ADR-011-typed-strings-with-budgets.md)       | Visible strings typed by key suffix, with length budgets                   |
| [012](decisions/ADR-012-optional-xr-features.md)             | WebXR features requested as optional; decided after the session starts     |
| [013](decisions/ADR-013-desktop-ar-emulation.md)             | Desktop AR emulation with IWER, driven by Playwright on the installed Edge |
| [014](decisions/ADR-014-device-mcp-server.md)                | Own MCP server for the phone, with privacy guards                          |
| [015](decisions/ADR-015-one-bar-with-levels.md)              | One bottom bar whose levels replace each other; confirmations as levels    |
| [016](decisions/ADR-016-phone-tests-ask-first.md)            | Phone tests ask first (plan, dialog, banner) and the person starts AR      |
| [017](decisions/ADR-017-recovery-hides-and-explains.md)      | Recovery hides the content, explains a probable cause, then offers options |
| [018](decisions/ADR-018-heat-is-recorded.md)                 | Phone heat is recorded, never a reason to stop a test                      |
