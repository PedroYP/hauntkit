# Tasks: depth and occlusion (Task 8)

- [x] 1. `depth/frame.ts`, `depth/geometry.ts`, `depth/rules.ts` with properties D1 to D6
- [x] 2. WebXR adapter: copy the CPU depth frame; pause and resume depth sensing
- [x] 3. `depth/occlusion-pass.ts`: the depth-only full-screen pass
- [x] 4. `depth/module.ts`: `createDepthModule()` with occlusion, floor band, queries, activity and telemetry; `ctx.floorY()` and `ctx.setDepthActive()`
- [x] 5. hello-ar: depth as an optional capability, the module on, a settings toggle for occlusion
- [x] 6. Desktop test: an injected wall hides the cube and a far wall does not (`depth.spec.ts`)
- [x] 7. Design rules TR-14 to TR-17
- [x] 8. Phone sessions (FN-019): AR failed on a pause outside the XR frame; depth idle at the low tier; occlusion by the table edge, not by a moving hand; fixes for the support band, table tops after placement, the band width, the low tier, step timing
- [x] 9. Phone re-checks (FN-020): the base stays whole; from below, hidden at first and then cut along the edge (support band only from above, phone check carried into T09); a still hand never enters the depth map on this phone, so occlusion is documented as for still things
- [x] 10. The support check (3.4, TR-19, FN-025): `supportHeightM`, `stepSupportCheck`, `ctx.confirmSupport`, the floor measured by depth; D7, D8, S16; `depth.spec.ts` with an injected floor
- [x] 11. Phone session: the cube on the sunlit glossy floor with the support check (FN-026: it stayed put from 23 to 97 s after six moves; FN-028: warm-up and four measurements after a first move 8 cm off)
