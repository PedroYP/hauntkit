# Journal

Newest entries at the bottom. Heading format: `## YYYY-MM-DD · T<NN> · Title` (or `Planning`). Every entry has an **Evidence:** line.

## 2026-12-02 · Planning · From an idea to an approved architecture

**What happened.** Over several planning turns with Kiro, the team's idea became an approved plan: an AR viewer that is universal but light, a Kiro layer that guides both developers and non-technical creators, and two proof apps that stress different parts of the kit.

**Decisions** (each has an ADR):

- Build on WebXR + three.js + TypeScript and treat iPhone and desktop as a first-class 3D preview (ADR-001).
- One capability object with platform adapters, so every degradation is declared and testable (ADR-002).
- Drawing to 3D in three local, free tiers, with Kiro's vision models interpreting drawings and reviewing results (ADR-003), and a view standard that asks only for the views that add geometry (ADR-004).
- Hazards suggested from map data and confirmed by people; the home is marked by hand, which is also the lesson (ADR-005).
- Street mode by stops (ADR-006) and a shoreline drawn with two taps so arrows on the beach do not depend on the compass (ADR-007).
- MIT for code (ADR-008) and a v1 scope that leaves photo-to-person 3D, environments from photos and VR as documented recipes (ADR-009).

**Findings that changed the plan.**

- WebXR on phones has no semantic labels, no persistent anchors and no geospatial anchoring, so detection is replaced with correction, realignment and stops.
- Phone GPS and compass are too coarse for continuous street AR.
- The tsunami scenario is valuable because it flips the safe-zone rule: in an earthquake open space is safe, but on a beach it is not. It became a second scenario file and a beach AR mode.
- The second app changed from a Halloween theme to something useful for the dentistry student (patient education on brushing technique, with a morphology section).

**Evidence:** verified. The plan was approved by the team on 2026-12-02, and the ADRs record each decision with its sources.

## 2026-12-02 · T01 · Repository base, Kiro foundation and logbook

**What was done.**

- npm workspaces with TypeScript 6.0.3 (strict, `erasableSyntaxOnly`), ESLint with typescript-eslint, Prettier, Vitest 5 and fast-check 4. MIT license. A `.gitignore` that keeps `.kiro/` tracked except `.kiro/local/`.
- Steering: `product`, `tech`, `structure` and `language-policy` (always on), plus `logbook` (fileMatch).
- Specs: `roadmap` (requirements R1 to R12, design map, 32 tasks) and `foundation`.
- **Environment doctor** (`skeleton/tools/doctor`): pure parsers and report, a locator that searches PATH and the usual install folders, and a probe with per-command timeouts and no shell. It runs with plain Node before `npm install`. Modes: full, `--brief` (used by the SessionStart hook), `--json` and `--strict`.
- Hooks: `session-doctor` (SessionStart), `post-task-tests` and `post-task-logbook` (PostTaskExec).
- Logbook: README, sources (verified), UX synthesis draft, field notes, milestones, Kiro usage, pitch material, ten ADRs and a template.
- `check:refs` and `logbook:check`, with their pure logic under test.

**Decisions.** ADR-010: tools run on Node type stripping; TypeScript is pinned to 6.0.3 because typescript-eslint supports `<6.1` while npm's latest TypeScript is 7.0.2.

**Findings.**

- PowerShell blocks `npm.ps1` on this machine, and adb and ffmpeg are installed but not on PATH. The doctor finds both, and hooks call `node` directly (FN-002).
- The phone is ready for WebXR work: Android 12, Google Play Services for AR 1.57, Chrome 151 (FN-001).
- All 14 DOIs in `sources.md` resolve in Crossref. Quoted numbers were checked against the papers' full text, which corrected two details inherited from earlier notes:
  - DepthLab's normal estimation averages over a ring neighbourhood whose radius is a parameter (Algorithm 1, p. 6), not a fixed 5 × 5 window. The depth module will expose the radius.
  - The Here To Stay drift figures belong to different actions and phones: 12.6 cm for the longest move on the Nokia 7.1; 16.2 cm after a pause and 31.1 cm after placing the phone down (p. 4); ARCore relocalisation after a pause took 1.0 to 1.4 s (p. 5).
- The agent cannot create `.kiroignore` (a workspace permission rule blocks it). Suggested content: secrets (`.env`, `.env.*`, `!.env.example`, `*.pem`, `*.key`), `node_modules/`, `dist/`, `coverage/`, `recordings/`, `*.mp4`, `*.webm`.

**Numbers.** 34 tests (26 for the doctor, 8 for the logbook and reference checks), all passing. 17 local forbidden-reference patterns, 0 matches.

**Evidence:** measured (test counts, versions from the doctor) and verified (lint, typecheck, `check:refs`, `logbook:check`, doctor run on this laptop with the phone connected).

**Next.** T02: `@hauntkit/viewer` bootstrap with the capability object, preview adapter, i18n and themes.
