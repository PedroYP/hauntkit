---
inclusion: always
---

# Product: HauntKit

HauntKit is a reusable **mobile AR skeleton**: clone it, describe your idea to the Kiro guide agent, and get an AR app that already handles the hard, repetitive parts of handheld AR. It is the entry for the **Kiroween 2026 "Skeleton Crew"** track.

## What the skeleton gives every app

- An AR viewer (`createARApp`) that already solves: entering AR with explained permissions, a guided scanning stage, placement, surfaces the user can see and correct, tracking loss and recovery, depth occlusion when the phone supports it, adaptive quality, an AR-specific UI that never covers the scene, languages and themes.
- Graceful degradation: full AR on Chrome for Android with ARCore; a 3D preview with simulated location on iPhone and desktop (Safari has no WebXR).
- Geo: location and heading with their uncertainty, simulated walks, geofences, tabletop maps baked from OpenStreetMap, routes.
- Content pipelines: drawing to 3D (in the browser, with Blender, or with a local NVIDIA GPU), importing existing models with license and scale checks, and lessons written in YAML.
- A Kiro layer: steering, a guide agent that interviews the user in their language, skills, hooks, a device MCP server that reads the live AR session on the phone, specs with property-based tests, and a Power.

## Users

1. **Developers** who want a solid AR base instead of re-solving scanning, recovery and UI.
2. **Non-technical creators** ("vibecoders") who build an AR app by talking to the `ar-guide` agent.
3. **End users** of the apps: they get onboarding, safety notices, permission explanations and settings.

## The two proof apps (`apps/`)

- **Z-Day Drill**: gamified earthquake and tsunami evacuation drills. Zombies made from drawings stand where you should not be after a quake (windows, facades, poles). Modes: tabletop plan of the neighbourhood, home walk-through, drill, street stops, tsunami tabletop and a beach AR mode. Locations: around UNMSM (Lima) and the San Miguel beach.
- **Plaque Attack**: oral-health education (modified Bass and Fones brushing techniques, a plaque game) plus a dental morphology section. It is built by a dentistry student with the guide agent, without touching `skeleton/`.

## Principles

- **Evidence over taste**: UI rules come from AR research and platform guidelines; each rule is enforced by code or a test (`skeleton/docs/design-rules.md`).
- **Nothing in silence**: if content moves, pauses or is lost, the user is told why and what to do.
- **Free to judge**: judges must run everything without paid keys; assets are pre-generated and the free paths always work.
- **Safety first** in physical spaces: no walking backwards, no AR while crossing streets, drills are practice aids, not certifications.

## Non-goals for v1

Photo of an animal or person to 3D, environments from photos, VR mode, native/Unity clients. They are documented as recipes in skills.
