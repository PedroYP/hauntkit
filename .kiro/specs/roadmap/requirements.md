# Requirements: HauntKit programme (roadmap spec)

This spec covers the whole programme at the level of outcomes. Each module and app has its own spec with detailed EARS requirements; this file lists what the programme as a whole must satisfy and where each requirement is detailed.

## Introduction

HauntKit is a reusable mobile AR skeleton with a Kiro development layer, proven by two apps: Z-Day Drill (earthquake and tsunami drills) and Plaque Attack (oral-health education built by a non-technical author).

## Requirements

### R1 Repository layout and license

1. THE repository SHALL contain `/.kiro` at the root, tracked by git, `/skeleton` with the kit, `/apps/z-day-drill`, `/apps/plaque-attack`, `/docs/logbook` and an MIT `LICENSE`.
2. THE repository SHALL NOT reference earlier private experiments; WHEN `npm run check:refs` runs with the local list THEN it SHALL report zero matches.

### R2 Languages

1. THE repository content SHALL be in English.
2. THE apps SHALL load visible strings from i18n files with English (default) and Spanish, with identical key sets.

### R3 Platforms and degradation

1. WHEN the device grants WebXR `immersive-ar` THE viewer SHALL run full AR.
2. IF `immersive-ar` is unavailable THEN THE viewer SHALL offer a 3D preview with the same content and explain why AR is unavailable.
3. THE viewer SHALL derive every degradation from a single capability object (ADR-002).

### R4 Viewer core (detailed in `specs/viewer-*`)

Scanning, placement, correctable surfaces, tracking and recovery, depth and occlusion, light, adaptive quality, AR UI without windows, marks, spaces, far placement, crowds, timeline, body cues, lessons, diagnostics, i18n, themes.

### R5 Two audiences

1. THE viewer SHALL provide onboarding, permission explanations in context, safety notices and settings for end users.
2. THE Kiro layer SHALL let a non-technical author create an app by conversation (`ar-guide`).

### R6 Drawing to 3D (ADR-003, ADR-004)

1. THE pipeline SHALL work for free and locally in three tiers selected by the doctor.
2. THE pipeline SHALL request only the necessary and sufficient views, each request with its reason.
3. THE output SHALL follow the `asset.json` contract (metres, +Y up, +Z forward, base-centre pivot, license).

### R7 Geo (ADR-006, ADR-007)

Location and heading with uncertainty, simulation, geofences with hysteresis, OSM tabletop baked ahead of time with ODbL attribution, hazard-aware routes.

### R8 Proof apps

1. Z-Day Drill SHALL implement plan, home, drill, street stops, tsunami tabletop and beach modes.
2. Plaque Attack SHALL be authored with `ar-guide` and SHALL NOT require changes under `skeleton/`.

### R9 Development workflow

1. THE kit SHALL let the agent observe a live AR session on the phone (state over CDP, recordings, contact sheets).
2. THE kit SHALL prompt for phone tests at milestones and document USB debugging per brand.

### R10 Judging

1. THE judged path SHALL require no paid keys and SHALL be served over HTTPS.
2. THE Kiro usage (specs, hooks, steering, MCP, Power, property-based tests) SHALL be visible and documented.

### R11 UX rigor

Rules with ID, source, enforcement and verification in `skeleton/docs/design-rules.md`; evaluation with the Derby Dozen, XAUR and HARUS.

### R12 Logbook

1. THE project SHALL keep a continuous logbook in `docs/logbook/`.
2. WHEN a roadmap task is marked done THEN `npm run logbook:check` SHALL find a journal entry tagged with that task.
