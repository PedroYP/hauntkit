# How HauntKit uses Kiro

What each Kiro feature does in this project, why it was chosen over the alternatives, and where to see it. Updated with every task.

## Steering (`.kiro/steering/`)

| File                 | Inclusion                   | Why                                                                                                                              |
| -------------------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `product.md`         | always                      | What HauntKit is, who it is for, the two proof apps, principles and non-goals, so every answer is aligned with the product       |
| `tech.md`            | always                      | Stack, pinned versions and the commands that work on Windows (including the `npm.ps1` policy workaround)                         |
| `structure.md`       | always                      | Where things go and the layering rules (apps depend on the kit, never the reverse; platform calls only in adapters)              |
| `language-policy.md` | always                      | English in the repository, the user's language in chat and in the guide agent, en/es app strings, provenance and evidence labels |
| `logbook.md`         | fileMatch `docs/logbook/**` | How to write the logbook; loaded only when the agent touches it, to save context                                                 |

Planned next: `viewer-rules` (`skeleton/**`), `ar-ux-rules` (`apps/**`), `assets`, `geo`, `i18n`, `safety-content` (Z-Day only) and a manual `device-testing` file.

## Specs (`.kiro/specs/`)

- `roadmap/`: the whole programme as requirements (R1 to R12, EARS style), a design map that links the ADRs, and the 32 top-level tasks. Each task points to the requirements it serves, and the logbook check reads this file to make sure every finished task has a journal entry.
- `foundation/`: the spec for Task 1 (repository base, doctor, logbook).
- One spec per module and per app follows, each with correctness properties for property-based tests.

## Hooks (`.kiro/hooks/`)

| Hook                | Trigger      | Action                                             | Why                                                                                                                                         |
| ------------------- | ------------ | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `session-doctor`    | SessionStart | command: the doctor in `--brief` mode              | The agent knows at once whether the phone is connected and which drawing tiers the machine supports, before proposing a test or a pipeline  |
| `post-task-tests`   | PostTaskExec | command: `node node_modules/vitest/vitest.mjs run` | Every finished spec task is checked by the full unit and property suite; calling Node directly avoids the PowerShell `npm.ps1` policy issue |
| `post-task-logbook` | PostTaskExec | agent prompt                                       | The logbook is written as part of finishing a task, not at the end of the project                                                           |

Hooks were created with Kiro's hook tool, so the files follow the current `version: "v1"` schema with PascalCase triggers.

### Added in T02

| Hook                 | Trigger                                            | Action                           | Why                                                                                                                                             |
| -------------------- | -------------------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `i18n-check-on-save` | PostFileSave, matcher `locales[\\/][^\\/]+\.json$` | command: `scripts/i18n-check.ts` | A string that breaks the one-line budget or misses its Spanish twin is reported the moment it is written, by the agent or by a person (ADR-011) |

Spec `viewer-core/` (requirements with EARS clauses, design with the module map, tasks with property IDs P1 to P8) drove the implementation; every property became a fast-check test.

### Added in T10

| Hook                     | Trigger                                        | Action                                                   | Why                                                                                                                                                                                                      |
| ------------------------ | ---------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `validate-asset-on-save` | PostFileSave, matcher `(^\|[\\/])asset\.json$` | command: `skeleton/tools/cli/src/cli.ts assets validate` | A model's `asset.json` is checked against its GLB files when it is saved: real size, pivot, license, triangle counts, budgets. The drawing pipeline and the `ar-guide` agent write these files (ADR-024) |

Spec `assets/` (requirements, design with properties AS1 to AS7, tasks) drove the contract, the `hk` command and the loader. Context7 supplied the glTF Transform 4.5.1 API for simplification, Meshopt compression and bounds.

### Added in T03

- Spec `viewer-ar/`: requirements for session, stages, placement, emulation and publishing; a sequence diagram in the design; properties P1 to P5 turned into fast-check tests over random sequences of taps, captures and outcomes.
- The agent tested on the phone itself:
  - it pressed "Start AR" over CDP as a user gesture;
  - it waited for a candidate;
  - it read the event log back.

  It found and fixed three bugs with the desktop emulator first (FN-007).

- Workflows for CI and GitHub Pages are written but not pushed, following the rule to ask before publishing.

## Not yet used (planned)

The custom agent `ar-guide`, authoring skills (`new-ar-app`, `model-import`, `geo-scenario`, `ar-ux-review`), the optional Blender MCP server and a Power. The device skill, the device and Context7 MCP servers and the milestone Stop hook arrived in T04 (below).

### Added in T04

| Feature                                        | File                                                             | Why                                                                                                                                                                                  |
| ---------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| MCP server (own)                               | `skeleton/tools/device-mcp/` (config: `mcp.example.json`)        | Eleven typed tools that let any Kiro agent see the phone: live viewer state, screenshots, recordings with telemetry and contact sheets. Privacy guards live in the server (ADR-014). |
| MCP server (Context7)                          | same config                                                      | Up-to-date documentation for three.js, WebXR, Vite and gltf-transform when versions change.                                                                                          |
| Skill                                          | `.kiro/skills/device-test-session/SKILL.md`                      | Step-by-step USB debugging per brand for non-technical people, test routes, recording and analysis, privacy, logbook. Invoked as `/device-test-session` or picked up automatically.  |
| Hook (Stop, with `confirm` + `confirmCommand`) | `.kiro/hooks/phone-test-milestone.json` + `scripts/milestone.ts` | Asks "test on the phone now?" only when a milestone is ready, once per milestone, and hands the route to the agent when the person accepts.                                          |

The hook scripts and the MCP server run on Node's built-in TypeScript support. No build step and no npm shim are needed, which also avoids the PowerShell execution policy problem on Windows.

### Added in T05

- Spec `viewer-ui/`: requirements in EARS form for levels, confirmations, notices, phases, edge indicators, accessibility and measured layout; a design with the pure and DOM layers; nine tasks. Properties P1 to P5 became fast-check tests in `ui/ui-logic.test.ts`.
- The device MCP server in a real test session. A script used it through an MCP client, the same path Kiro uses, for a 170 s session on the phone. It pressed bar controls over CDP, measured the layout in the phone's own DOM, recorded the screen and built a 24-tile contact sheet. The sheet showed a bug that the desktop tests had missed: on the right edge, the arrow pointing to off-screen content was itself off screen (FN-010). The fix came with a new e2e test.
- The `structure.md` steering rule "new UI rules go to `skeleton/docs/design-rules.md` with an ID, a source and a verification" now has its file. Each rule there names its source, the code that enforces it, its test and its Derby Dozen heuristic.

### Added in T06

- Spec `viewer-surfaces/` with properties S1 to S10, all written as fast-check tests before the integration.
- The agent used the desktop emulator as a second test device: a Playwright script read the viewer's classified surfaces in the synthetic room. That found a floor-memory flaw (a large low table about to become the floor) before any phone test (FN-012).
- After T06 (journal, 2026-12-03), every phone test asks first. A dialog at the computer shows the plan, and the person starts AR themselves (`confirm_test`, `phone_brief`, `guided.ts`). When the agent calls these tools from the Kiro chat, Kiro's own approval prompt also shows the plan as the tool's arguments, unless the tools are in `autoApprove`.
- The device skill learned three rules from this task. Scripts check the phone's temperature themselves and stop (FN-013). The agent ends the AR sessions it starts. Nobody edits app or kit source while a phone session runs, because the dev server reloads the page (FN-014). In the T06 session the temperature check stopped the recording on its own when skin reached 52 °C.

### Added in T07

- Spec `viewer-tracking/` with properties R1 to R9 as fast-check tests. One of them found that smoothing a constant −0 returned +0, the same class of bug as T06's `compareVersions`.
- Kiro's documentation agent (`introspect`) answered where `.kiroignore` must live and how `autoApprove` matches tool names, with the doc URLs. Its answer showed that the person's copy of `.kiroignore` sat in `.kiro/`, where it covers only that folder, and that the Context7 approval entry named an old tool. The agent may not write either file (https://kiro.dev/docs/permissions), so it fixed the examples and asked the person. After the person moved `.kiroignore` to the root and listed it in "Agent Ignore Files", the agent's attempt to read a file under `node_modules/` was blocked, with `.kiroignore` named as the source (verified). Both files are now in the repository.
- With PowerShell 7 and Kiro's shell integration turned on by the person, the agent's terminal reported real exit codes and finished waits before returning (FN-015). Long runs still go through `scripts/job.ts`.
- The device MCP server's `record_start` gained a stills mode for guided tests, so the agent can watch a test without the phone running its video encoder.

### Added in T12 to T14

| Feature             | File                                       | Why                                                                                                                                                                                                                                                                                                                  |
| ------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Custom agent        | `.kiro/agents/asset-artist.md`             | Reads the person's drawings (vision), writes `interpretation.json`, runs the Studio, reviews the renders against the drawings in `review.json`, and asks the person to approve. It loads ADR-003, ADR-004, ADR-029 and the contracts as resources. It never invents views, and it never approves on its own (DW-07). |
| Skill               | `.kiro/skills/drawing-to-3d/SKILL.md`      | Both paths, the instant browser page and the Studio, for a non-technical person: how to draw, which drawings to ask for and why, crowd motions, licenses and limits. Invoked as `/drawing-to-3d`.                                                                                                                    |
| Hook (PostFileSave) | `.kiro/hooks/validate-studio-on-save.json` | Checks `interpretation.json` and `review.json` against their schemas and gates on every save, so neither a malformed interpretation nor an approval past a failing outline score lands.                                                                                                                              |
| Documentation agent | `introspect`                               | Answered the current format of IDE agents (`.kiro/agents/*.md` with YAML frontmatter, `resources` with `skill://`, no `hooks` field in the IDE), with kiro.dev URLs, before the agent was written.                                                                                                                   |

The agent's flow was tried on a real drawing: the child's cat from FN-035. The agent wrote the interpretation and the Studio built the asset. The front outline scored 0.958, and the review listed a warning for the streaked sides, with the side drawing that would fix them.
