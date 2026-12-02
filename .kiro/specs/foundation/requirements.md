# Requirements: Foundation (Task 1)

## Introduction

The repository base every other task builds on: workspaces and tooling, license, base steering, an environment doctor, the logbook, and the checks that keep provenance and the logbook honest.

## Glossary

- **Doctor**: `skeleton/tools/doctor`, a dependency-free Node tool that inspects the machine.
- **Tier**: a capability level derived by the doctor (phone testing; drawing-to-3D instant, studio-cpu, studio-gpu).
- **Denylist**: `.kiro/local/denylist.txt`, an untracked list of forbidden reference patterns.

## Requirements

### 1. Workspaces and tooling

1.1 THE repository SHALL define npm workspaces for `skeleton/packages/*`, `skeleton/tools/*` and `apps/*`.
1.2 THE repository SHALL provide `lint`, `typecheck`, `test`, `doctor`, `check:refs`, `logbook:check` and `verify` scripts.
1.3 THE TypeScript configuration SHALL reject syntax that Node cannot strip (`erasableSyntaxOnly`).

### 2. License and ignores

2.1 THE repository SHALL include an MIT `LICENSE` that also names third-party data licenses.
2.2 THE `.gitignore` SHALL NOT ignore `.kiro/` except `.kiro/local/`.

### 3. Doctor

3.1 WHEN the doctor runs THE doctor SHALL report Node, dependencies, git, adb, the phone, Google Play Services for AR, Chrome on the phone, ffmpeg, scrcpy, Blender, NVIDIA GPUs and uv.
3.2 THE doctor SHALL run with plain Node and no installed dependencies.
3.3 IF a tool is not on PATH THEN THE doctor SHALL search its usual install folders (Android SDK, Blender Foundation, NVIDIA, winget packages).
3.4 WHEN Blender of at least the minimum version is found THE doctor SHALL enable the studio-cpu tier.
3.5 WHEN Blender, uv and an NVIDIA GPU with at least about 6 GB of VRAM are found THE doctor SHALL enable the studio-gpu tier.
3.6 IF the phone is connected but unauthorised THEN THE doctor SHALL tell the user to accept the USB debugging prompt.
3.7 WHEN run with `--brief` THE doctor SHALL print a short summary suitable for a SessionStart hook; WHEN run with `--json` it SHALL print a machine-readable report; WHEN run with `--strict` it SHALL exit with 1 if a required check fails.
3.8 THE doctor SHALL never abort because one tool fails or hangs; each command SHALL have a timeout.

### 4. Logbook

4.1 THE repository SHALL contain `docs/logbook/` with README, journal, sources, UX synthesis, field notes, milestones, Kiro usage, pitch material and decisions.
4.2 WHEN a roadmap task is marked done THEN `logbook:check` SHALL fail unless the journal has an entry tagged with that task.
4.3 THE `logbook:check` SHALL fail on journal entries without an evidence line and on malformed or non-contiguous ADRs.

### 5. Provenance

5.1 WHEN `check:refs` runs and the denylist exists THEN it SHALL fail on any tracked text file matching a pattern.
5.2 IF the denylist does not exist THEN `check:refs` SHALL report that it was skipped and pass.

### 6. Kiro layer

6.1 THE repository SHALL include always-on steering for product, tech, structure and language policy, and fileMatch steering for the logbook.
6.2 THE repository SHALL run the doctor at session start and, after each spec task, the test suite and a logbook reminder.

## Correctness properties

- P1: `parseAdbDevices` never throws and round-trips generated device lines.
- P2: `compareVersions` is reflexive and antisymmetric.
- P3: the studio-gpu tier is enabled if and only if Blender, uv and VRAM ≥ threshold are all present; the instant tier is always enabled.
- P4: a done task is covered if and only if some journal entry carries its tag.
- P5: the reference scan never reports a pattern absent from the text.
