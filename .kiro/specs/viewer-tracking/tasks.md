# Tasks: tracking, recovery, light and adaptive quality (Task 7)

- [x] 1. `tracking/recovery.ts`, `tracking/cause.ts`, `tracking/moves.ts` (R1 to R6)
- [x] 2. `light/estimate.ts` (R7)
- [x] 3. `quality/controller.ts` (R8) and `frameP90Ms` in the frame statistics
- [x] 4. `session/idle.ts` (R9)
- [x] 5. `tracking/care.ts`: one step per frame over 1, 2 and 4
- [x] 6. Adapters: session visibility and light estimate in `webxr.ts`; `platform/device.ts` (wake lock, battery, pressure, page visibility)
- [x] 7. `app.ts`: strip, notices, "Place again", stale check level, lights, quality, idle end, start screen note; strings in English and Spanish
- [x] 8. Telemetry and `window.__hk.simulate`
- [x] 9. e2e in the emulated room: short loss without strip; long loss with strip, options and resume; announced move; idle warning and end
- [x] 10. Design rules TR-08 to TR-13
- [x] 11. Device tools: a capture mode with a raw screenshot every few seconds instead of a video, for guided tests
- [x] 12. Phone session (FN-017): covered camera (strip with "dark" at 924 ms, options, the question, resume), cube on the table, a 6 cm move announced, the mirror; heat recorded, not a reason to stop (ADR-018). Fixes from it: no floor from area alone, surfaces behind a wall are reflections, the surface clock stops during losses, the light reference warms up in 5 s, arrows stay above an open level, page calls reuse their DevTools connection
- [x] 13. Phone re-check of the fixes in task 12 (FN-018): the table at 82 to 84 cm over a real floor, no surfaces in the mirror, light at 1.03 at the start, the arrow above the dock with a level open, steps within 0.6 s. It found the floor's fill and label drawn over the table top; tables now hide fills and labels under them (phone check carried into T08, where depth occlusion is tested)
