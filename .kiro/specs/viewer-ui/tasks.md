# Tasks: AR interface system (Task 5)

- [x] 1. `ui/level-stack.ts` with properties P1 to P3
- [x] 2. `ui/phase.ts` (P4) and `ui/edge.ts` (P5)
- [x] 3. `ui/bar.ts`: root row, level view, item types, confirmations, notices, hints
- [x] 4. `ui/edge-indicators.ts`
- [x] 5. Wire `ctx.ui` into `createARApp`; replace the T03 HUD; confirm exit and reset with content
- [x] 6. hello-ar: a settings level with a submenu, a toggle, a slider and a confirmation; an edge indicator for the cube
- [x] 7. Playwright layout measurements at 360, 393 and 412 px in en and es
- [x] 8. `skeleton/docs/design-rules.md` (first rules with ID, source, enforcement, verification)
- [x] 9. Phone session with recording; fix what the contact sheet shows (FN-010: root row width, edge arrow on the right edge, UI events in the log)
- [x] 10. Pinned controls in the bar and the camera dimmer (8.1 to 8.4, UI-11, ADR-022): `ui/dimmer.ts`, `bar.pin`, manifest `dimmer`; P6; `stages.spec.ts`
- [x] 11. Phone check of the dimmer: content bright, room darkened, frame rate unchanged (FN-028)
- [x] 12. The settings gear and its column (UI-12, ADR-025): `bar.settings`, `ctx.ui.settings.add`, the dimmer as its first entry, Surfaces and "Mano izquierda" from the viewer; hello-ar's settings moved there; `layout.spec.ts`, `stages.spec.ts`
- [x] 13. Phone check of the gear: found without help, the column readable over the camera, the left hand (FN-033)
- [x] 14. Orientation (9.1 to 9.4, UI-13, ADR-026): manifest `orientation`, `ui/orientation.ts` with P7, the turn request on the start screen, the warning line in the 3D view, the side column (`bar.setLayout`, `.hk-ui--side`), `ctx.ui.insets()` for arrows and labels; hello-ar `?orientation=`; `orientation.spec.ts`
- [x] 15. Phone check of orientation: Chrome keeps the start orientation during AR (rotate mid-session, read the `orientation` event and `screen.orientation.type`), the turn request on the start screen, a landscape session with the side column (FN-033; the settings now start a second column when they do not fit)
