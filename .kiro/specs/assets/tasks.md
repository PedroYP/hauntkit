# Tasks: asset contract, loader, levels of detail and validation (Task 10)

- [x] 1. ADR-024 and sources; this spec
- [x] 2. `@hauntkit/assets/contract`: `schema.ts`, `lod.ts`, `credits.ts`, `check.ts` with properties AS1 to AS7; JSON Schema file and its drift test
- [x] 3. `@hauntkit/cli` (`hk`): `inspect.ts` with glTF Transform; `assets validate`, `assets lod`, `assets schema`, `assets sample ghost`; root scripts `hk` and `assets:check` (in `verify` and CI)
- [x] 4. Kiro hook: validate an `asset.json` on save
- [x] 5. `loader.ts`: `loadAsset()` with Meshopt, progressive levels in `THREE.LOD`, credit, dispose
- [x] 6. hello-ar: the ghost generated and validated in `public/models/ghost/`; Settings › Model with its credit line; `?model=ghost`
- [x] 7. e2e: the ghost loads and rests on the surface, three levels switch at the computed distances, the credit line shows, the cube stays the default
- [x] 8. Design rules AS-01 to AS-03
- [x] 9. Phone session (FN-031): load time (88 ms first level, 131 ms all, over USB), the ghost at its real size facing the person, distances from the phone's own field of view (0.86 and 2.69 m)
- [ ] 10. Phone: level switches while walking 0.5 to 4 m away, with room to walk (Wi-Fi debugging instead of the USB cable), and whether a switch is seen
- [x] 11. Vertex animation textures (T11, ADR-027): `vat.ts` (AS8), `animations` in the schema and checks (AS9), `vertices` in the GLB summary, `loadVat`, `levelObject`, `hk assets vat`, the ghost's `float` loop
