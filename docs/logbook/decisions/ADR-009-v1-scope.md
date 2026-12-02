# ADR-009: What stays out of the v1 code

## Status

Accepted. 2026-12-02. Task: planning.

## Context

The team brainstormed more capabilities than two apps need: photo of a person or animal to 3D, 3D environments from photos (for virtual tours), VR mode, physics with the real environment, native clients. A template must be "lean enough to be clear but flexible enough" (Skeleton Crew track description).

## Options

1. Build everything as code.
2. **Build what the two apps exercise; document the rest as recipes in skills with the extension points they would use.**

## Decision

Option 2. Out of v1 code: photo of a person or animal to 3D (needs a generative model to look acceptable), environments from photos (Gaussian splats are heavy on phones), VR mode, rigid-body physics with the environment, native or Unity clients. The skill `environment-capture` documents the photo-to-environment recipe; the capability layer (ADR-002) and the asset contract are the extension points.

## Consequences

- The core stays small and testable; every module in it is used by at least one proof app.
- Recipes cite their costs and licenses so a team can pick them up later.

## Sources

- Kiroween 2026 rules and track descriptions on Devpost (read by the team; automated fetch blocked with HTTP 403 on 2026-12-02, **not verified** by the agent).
