# Design: HauntKit programme (roadmap spec)

The architecture decisions are recorded as ADRs in [docs/logbook/decisions/](../../../docs/logbook/decisions/). This file is the map.

## Layers

```mermaid
flowchart TB
  K[".kiro: steering · agents · skills · hooks · MCP · specs"]
  subgraph SK["skeleton/"]
    V["viewer: createARApp() + modules"]
    P["platform adapters: webxr · preview · emulated"]
    G["geo"]
    A["assets"]
    D["drawing core"]
    S["studio"]
    M["device-mcp"]
    DR["doctor"]
  end
  Z["apps/z-day-drill"] --> V & G & A & D
  PA["apps/plaque-attack"] --> V & A
  V --> P
  S --> D & A
  K -.-> Z & PA & S & M & DR
```

## Decisions that shape every task

| ADR | Decision                                                        |
| --- | --------------------------------------------------------------- |
| 001 | WebXR + three.js + TypeScript                                   |
| 002 | Capability object + platform adapters                           |
| 003 | Drawing to 3D in three local tiers, Kiro models as interpreters |
| 004 | Necessary and sufficient views, one real length                 |
| 005 | Hazards suggested from data, confirmed by people                |
| 006 | Street mode by stops                                            |
| 007 | Shoreline by two taps                                           |
| 008 | MIT for code, per-asset licenses                                |
| 009 | v1 scope                                                        |
| 010 | Tools on Node type stripping, TypeScript 6.0                    |

## Testing strategy

- Pure logic: Vitest + fast-check properties, next to the code.
- Stage flows and UI measurements: Playwright + IWER (desktop WebXR emulation).
- Phone: device MCP sessions with contact sheets and telemetry; findings go to `docs/logbook/field-notes.md`.
- Each module spec lists its properties under "Correctness properties".
