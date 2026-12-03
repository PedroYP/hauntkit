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
- [ ] 12. Phone session: covered camera (dark), fast turn, cube on the table, the mirror, labels at the top edge; at most 60 s, starting below about 38 °C
