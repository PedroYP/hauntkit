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
- [ ] 18. Phone session: the floor seen from a chair and standing, an answer against the heights, the Surfaces section after placing, placing again after a loss
