# Tasks: surfaces and scanning (Task 6)

- [x] 1. `surfaces/polygon.ts`: area, centroid, point in polygon, grid coverage (S6)
- [x] 2. `surfaces/tracker.ts`: stability, forgetting, hysteresis, id inheritance (S1 to S4)
- [x] 3. `surfaces/classify.ts` and `surfaces/floor.ts` (S5, S7)
- [x] 4. `surfaces/candidate.ts` (grace, snap) and `filters/one-euro.ts` (S8 to S10)
- [x] 5. `surfaces/system.ts` and `surfaces/guidance.ts`
- [x] 6. Adapters: planes from WebXR `detectedPlanes`; simulated planes in the preview; placement at the effective candidate
- [x] 7. `ui/surface-overlay.ts`, `ui/surface-chips.ts`, the bar's surface button and correction level; reticle colour by type
- [x] 8. Events, telemetry and `window.__hk.surfaces()`
- [x] 9. e2e in the emulated room: surfaces classified, chips shown, a correction announced and kept (found the floor-memory flaw in FN-012)
- [x] 10. Design rules TR-01 to TR-07
- [x] 11. Phone session (FN-014, after FN-013 postponed it): floor detected and corrected-ready, hit-to-plane offset 0.0 to 0.1 cm, the table top never became a plane; fixes for labels, low surfaces and scanning cost. Re-check of these fixes on the phone and 30 to 60 s of table scanning carried into the first T07 phone session.

## Follow-up after the T09 phone sessions (FN-022, requirements 8 to 10)

- [x] 12. `classify.ts`: other levels as evidence, "Floor or table?" (kind `unknown`), semantic labels, surfaces seen through horizontal surfaces (S11, S12)
- [x] 13. `floor.ts`: a floor held by a reflection is chosen again at once (S12); floor events carry the previous height
- [x] 14. `plausible.ts` and the correction level: choices by orientation, "Automatic", a second question for answers that contradict the heights (S11b)
- [x] 15. Surfaces kept: 60 s memory for stable surfaces, the surface clock paused on empty reports (S14); placing again keeps them (`surfaces.spec.ts`)
- [x] 16. The Surfaces section (`ctx.ui.surfaces`): review over placed content, correct, find the floor again, forget all (S13; `surfaces.spec.ts`, `layout.spec.ts`)
- [x] 17. Design rules TR-01 and TR-03 to TR-05 updated; TR-18 added
- [x] 19. Content anchored in the session's world (ADR-020, FN-024); a no-sinking rule for stable surfaces, withdrawn after FN-025 (ADR-021)
- [x] 20. A floor measured by depth (10.4, S16; TR-19)
- [x] 18. Phone session: the floor seen standing (FN-023) and from a chair (FN-024), an answer against the heights (FN-024), the Surfaces section after placing (FN-023), placing again after a loss (FN-024)

## Follow-up after the large-space sessions (FN-032, TR-20)

- [x] 21. Local floors: floor anchors, heights from the floor within 5 m, no table of 4 m² or more, floor evidence near the camera, far placement from the floor under the person (S17, S19)
- [x] 22. Mirror images only under the marked floor, or within 2 m of where depth measured it (S18)
- [x] 23. Answers renewed when their surface grows beyond twice its area; "Volver a evaluar" first after "No es superficie", grey outline, reachable under the reticle; "Volver a evaluar todas" (S20; `surfaces.spec.ts`)
- [ ] 24. Phone session in a large space: no floor patch read as a table, a floor answer that hides no distant floor, an area marked "No es superficie" taken back

## Open observations (not blocking; seen on the phone)

- [ ] O1. A hit through a part of the table that is not yet a plane lands on the floor plane under it: the surface button names the floor, and floor chips show over the table (FN-024 seated, FN-029: a "No es superficie" answer went to the floor). Depth could refuse a hit that lies far behind the real surface.
- [ ] O2. A surface 30 to 35 cm above the real floor was taken as the floor: the table read 47 cm instead of about 84 (FN-029, part 1). What that surface was is not known.
- [ ] O3. On the glossy floor, floor planes appear at many heights: the floor memory jumped 33 and 38 cm within 15 s, and eight planes were ignored as reflections (FN-030, first test; FN-024, FN-025).
- [ ] O4. The floor memory keeps the lower of two floor planes, while "Find the floor again" takes the largest one: the table's height moved by 8 cm (FN-023).
- [ ] O5. A new AR session started 2 s after the previous one reported planes at impossible heights (12 m² at 4.7 m below the start) and none at the table for 26 s (FN-029, part 2, at 55 °C). Cause not known; watch for it again.
- [ ] O6. A mark on a wall carried no surface name: the hit lay outside the stable wall's outline (FN-030).
