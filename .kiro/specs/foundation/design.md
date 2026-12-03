# Design: Foundation (Task 1)

## Doctor

```mermaid
flowchart LR
  L["locate.ts<br/>PATH + known folders<br/>(injected fs/env)"] --> P["probe.ts<br/>execFile with timeouts"]
  P --> R["report.ts<br/>pure: checks + tiers"]
  R --> C["cli.ts<br/>--brief | --json | --strict"]
  X["parsers.ts<br/>pure parsers"] --> P
```

- **Pure core, thin shell.** Parsers and the report are pure functions; the probe is the only part that spawns processes. Unit and property tests cover the pure parts with fixtures captured from real tool output (serials anonymised).
- **No dependencies.** The doctor runs with `node` (type stripping is on by default since Node 22.18), so it works on a fresh clone and from hooks without npm (ADR-010).
- **No shell.** Commands run with `execFile` and fixed arguments; nothing from the environment is interpolated into a shell string.
- **Thresholds as named constants** in `report.ts`: `MIN_NODE`, `MIN_BLENDER`, `MIN_GPU_SHAPE_MIB`, `MIN_CHROME_MAJOR`.
- **Phone details** (Android version, ARCore and Chrome versions) are skipped in `--brief` mode to keep session start fast.

## Checks for the logbook and provenance

- `scripts/lib/refs.ts`: pattern parsing (substring or `/regex/flags`) and line scanning.
- `scripts/lib/logbook.ts`: roadmap parsing (`- [x] N. Title`), journal parsing (`## date · T<NN> · title` plus `**Evidence:**`), ADR rules (name, title, sections, contiguous numbers).
- `scripts/check-refs.ts` and `scripts/logbook-check.ts` wire them to the disk.

## Kiro layer

- Steering: four always-on files and `logbook.md` (fileMatch `docs/logbook/**`).
- Hooks: `session-doctor` (SessionStart), `post-task-tests` and `post-task-logbook` (PostTaskExec), created with Kiro's hook tool.
- Specs: `roadmap/` (programme) and `foundation/` (this one).
