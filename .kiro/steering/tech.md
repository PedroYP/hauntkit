---
inclusion: always
---

# Tech stack and commands

## Stack

| Area              | Choice                                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ |
| Language          | TypeScript (strict, `erasableSyntaxOnly`, `verbatimModuleSyntax`, relative imports with `.ts` extensions)          |
| Runtime for tools | Node.js >= 22.18 (team machines: 26 LTS) with native type stripping: tools run as `node src/cli.ts`, no build step |
| AR and 3D         | WebXR (`immersive-ar`) + three.js; IWER emulator for desktop tests                                                 |
| Apps              | Vite, one npm workspace per app under `apps/`                                                                      |
| Validation        | zod schemas, exported to JSON Schema for hooks and editors                                                         |
| Tests             | Vitest + fast-check (property-based tests) for pure logic; Playwright + IWER for stage flows and UI measurements   |
| Lint/format       | ESLint (typescript-eslint strict) + Prettier                                                                       |
| 3D assets         | glTF/GLB with meshopt + KTX2/WebP; gltf-transform; USDZ for iPhone Quick Look                                      |
| Studio            | Blender (headless `blender -b -P`), optional local GPU shape model                                                 |

TypeScript is pinned to 6.0.x because typescript-eslint supports `<6.1`. Check versions with Context7 or the npm registry before adding or upgrading a dependency; record pins in the logbook.

## Commands (repository root)

| Command                              | What it does                                                                      |
| ------------------------------------ | --------------------------------------------------------------------------------- |
| `npm install`                        | Install all workspaces                                                            |
| `npm run doctor`                     | Environment report: phone over adb, ffmpeg, Blender, NVIDIA GPU, capability tiers |
| `npm test`                           | All Vitest suites (single run, no watch)                                          |
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript                                                               |
| `npm run check:refs`                 | Forbidden-reference scan                                                          |
| `npm run logbook:check`              | Logbook completeness and references                                               |
| `npm run verify`                     | lint + typecheck + test + logbook check                                           |

**Windows note:** the recommended terminal is PowerShell 7 with Kiro's shell integration enabled (FN-015: exit codes, waits and UTF-8 output then work). Windows PowerShell 5.1 may block `npm.ps1` (execution policy); there, use `npm.cmd ...` or `cmd /c "npm ..."` instead of changing the policy.

**Long commands for agents (FN-015):** for runs longer than the terminal timeout (e2e, phone sessions), or when the terminal cannot tell that a command ended, run it as a job in the background and read its status file instead of the terminal:

| Command                                                | What it does                                                                                    |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `node scripts/job.ts verify <name> [--fix] [--all]`    | The CI checks (`--fix` formats first; `--all` adds the hello-ar build and e2e)                  |
| `node scripts/job.ts run <name> -- <script> [args...]` | Any Node script, for example the guided phone session                                           |
| `.kiro/local/jobs/<name>.json` / `.log`                | Status (`running`, `passed`, `failed`, exit code per step) and a UTF-8 log without colour codes |

Use a new name per run (Kiro reuses a background process with the same command), and never wait with `Start-Sleep` in the agent terminal: it blocks every later command.

## Rules

- Never start dev servers or watchers from the agent shell; tell the user the exact command (for example `npm run dev -w apps/z-day-drill`).
- Fixed ports with `strictPort`; durations carry their unit in the name (`timeoutMs`).
- Debug helpers (`window.__hk`) exist only in development builds.
- Every paid or remote integration has a free local double with the same interface; nothing in the judged path needs a key.
- WebXR needs HTTPS or `localhost`. On the phone, use `adb reverse tcp:<port> tcp:<port>` and open `http://localhost:<port>`.
