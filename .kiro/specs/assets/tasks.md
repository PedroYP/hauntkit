# Tasks: asset contract, loader, levels of detail and validation (Task 10)

- [x] 1. ADR-024 and sources; this spec
- [x] 2. `@hauntkit/assets/contract`: `schema.ts`, `lod.ts`, `credits.ts`, `check.ts` with properties AS1 to AS7; JSON Schema file and its drift test
- [x] 3. `@hauntkit/cli` (`hk`): `inspect.ts` with glTF Transform; `assets validate`, `assets lod`, `assets schema`, `assets sample ghost`; root scripts `hk` and `assets:check` (in `verify` and CI)
- [x] 4. Kiro hook: validate an `asset.json` on save
- [x] 5. `loader.ts`: `loadAsset()` with Meshopt, progressive levels in `THREE.LOD`, credit, dispose
- [x] 6. hello-ar: the ghost generated and validated in `public/models/ghost/`; Settings › Model with its credit line; `?model=ghost`
- [x] 7. e2e: the ghost loads and rests on the surface, three levels switch at the computed distances, the credit line shows, the cube stays the default
- [x] 8. Design rules AS-01 to AS-03
- [ ] 9. Phone session: load time, frame rate with the ghost, level switches while walking away
