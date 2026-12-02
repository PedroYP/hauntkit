---
inclusion: always
---

# Repository structure

```
.kiro/                 Kiro layer (versioned; required at the root)
  steering/            always / fileMatch / manual guidance
  agents/              ar-guide (interviews users), asset-artist (vision + QA)
  skills/              slash-command workflows (device-test-session, drawing-to-3d, ...)
  hooks/               automation (*.json, version v1)
  settings/mcp.json    MCP servers (hauntkit-device, context7, optional blender)
  specs/               one spec per module and per app; roadmap/ lists all tasks
  local/               machine-local files, git-ignored (denylist, flags)
skeleton/              THE KIT (what Skeleton Crew judges as the template)
  packages/viewer      @hauntkit/viewer: createARApp, adapters, modules, UI
  packages/geo         @hauntkit/geo: location, heading, geofences, OSM tabletop, routes
  packages/assets      @hauntkit/assets: asset.json contract, loader, LOD, validation CLI
  packages/drawing     @hauntkit/drawing: drawing-to-3D core shared by browser and Node
  tools/doctor         environment checks and capability tiers
  tools/device-mcp     MCP server: adb, CDP live state, recording, contact sheets
  tools/studio         reproducible drawing-to-3D pipeline (Blender, GPU provider)
  tools/cli            `hk` command (assets, geo bake, new-app)
  templates/app        starting point used by `npm run new-app`
  examples/hello-ar    smallest working app
  docs/                design-rules.md (normative UI/UX rules), API docs
  power/               Kiro Power generated from the skills and the MCP server
apps/
  z-day-drill/         proof app 1
  plaque-attack/       proof app 2 (must not require changes in skeleton/)
docs/logbook/          project logbook: journal, ADRs, sources, UX synthesis, field notes, pitch
scripts/               repository maintenance scripts (reference and logbook checks)
```

## Conventions

- Apps depend on `skeleton/` packages; packages never import from `apps/`.
- A package exposes its public API from `src/index.ts`; tests sit next to the code as `*.test.ts`.
- Pure logic (state machines, geometry, rules) lives in modules without DOM or WebXR access so it can be property-tested. Platform calls are confined to adapters (`packages/viewer/src/platform/`).
- Data contracts (manifest, asset, scenario, lesson, space) are zod schemas in the owning package and are validated by hooks on save.
- File names: kebab-case. Types and classes: PascalCase. Functions and variables: camelCase.
- New rules for UI behaviour go to `skeleton/docs/design-rules.md` with an ID, a source and a verification.
