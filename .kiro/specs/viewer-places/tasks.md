# Tasks: marks, spaces, far placement (Task 9)

- [x] 1. `places/far.ts`, `places/align.ts`, `places/marks.ts`, `places/space-schema.ts` with properties F1 to F3, M1, A1 to A5
- [x] 2. Viewer: far candidate (manifest `placement.far`), `ctx.candidate()`, `ctx.setAiming()`, phase `session`, generic chip colours
- [x] 3. `places/marks-module.ts`: pins, labels, the bar level, events, telemetry
- [x] 4. `places/spaces-module.ts`: define, save, return, mismatch check, error line, storage
- [x] 5. hello-ar: three mark kinds, a saved space, far placement on
- [x] 6. e2e in the emulated room: marks added and undone; a space saved, the page reloaded, the space realigned (the mark returns within 3 cm); no far target behind the room's walls
- [x] 7. Design rules PL-01 to PL-03
- [x] 7b. Generic reference points, the surface named while aiming, surfaces saved per point, the pin and the ring when returning (3.7, FN-022; `marks.spec.ts`)
- [x] 7c. Saving always offered with a replace question, the line saying what a place keeps, return guidance by surface, near misses accepted first, tolerance max(8 cm, 6 %) (3.4, 3.8, FN-027)
- [x] 7d. Beyond a near miss only "tap again" is offered; a pair accepted with a difference counts it in the error line (`returnErrorM`, A6; FN-029)
- [x] 8. Phone session: marks on the floor, a space saved and recovered in a new AR session (FN-029; the page was not reloaded, the space was read again from storage); the view from below the table (FN-020)
- [x] 8b. Phone: a mark on a wall (FN-030); far targets refused by depth in front of a wall that is not yet a plane (`farBlockedByDepth`, F4, `farCheck`, `ctx.setFarGuard`; FN-030)
- [ ] 8c. Phone, outdoors: a far mark beyond hit-test (indoors hit-test reached 6.8 m; planned with roadmap task 26, beach AR)
