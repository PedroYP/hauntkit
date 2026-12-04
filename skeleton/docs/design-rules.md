# Design rules

Normative rules for the interface of every app built on HauntKit. The viewer applies them by default, so an app that uses `ctx.ui` follows them without extra work.

Each rule has:

- **ID**: stable. A retired rule keeps its number and is marked retired.
- **Rule**: what must hold, in testable terms.
- **Why**: the source (paper with DOI and page, standard or platform guideline with URL, or one of our field notes). Where a number is our own design choice, the rule says so.
- **Enforced by**: the code that makes the rule hold.
- **Verified by**: the test or measurement that checks it, with its status: **verified** (an automated test or a session we ran), **measured** (with the number) or **not verified**.
- **Derby Dozen**: the heuristic of the Derby Dozen checklist the rule belongs to (Derby, Aros, Chaparro 2025, https://doi.org/10.3389/frvir.2025.1700915; the 11 categories of the 2022 checklist on p. 2, plus Privacy, added on p. 3). The evaluation in task 30 uses these categories.

Prefixes: `UI-` interface, `TR-` surfaces, tracking and recovery (from task 6), `PL-` marks, spaces and far placement (from task 9), `AS-` assets (from task 10), `CR-` crowds (from task 11), `DW-` drawing to 3D (from task 12), `SF-` safety in physical spaces (from task 20). Sources are annotated in [docs/logbook/sources.md](../../docs/logbook/sources.md); field notes (`FN-NNN`) are in [docs/logbook/field-notes.md](../../docs/logbook/field-notes.md).

To add a rule: give it the next free ID, a source, the code that enforces it and a test that verifies it. A rule without a verification is a proposal, not a rule; list it under [Planned](#planned).

## Summary

| ID    | Rule                                                                                         | Verified by                                          |
| ----- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| UI-01 | The bottom bar is the only control surface                                                   | `layout.spec.ts`                                     |
| UI-02 | Levels replace each other; back is always in the same place                                  | P1, P3 in `ui-logic.test.ts`; `layout.spec.ts`       |
| UI-03 | One row that scrolls; items never wrap or shrink                                             | `layout.spec.ts`                                     |
| UI-04 | Every text fits one line within its length budget                                            | `i18n:check`; `layout.spec.ts`                       |
| UI-05 | Notices and status are one line in the flow                                                  | `layout.spec.ts`                                     |
| UI-06 | Confirm only what cannot be undone                                                           | P2 in `ui-logic.test.ts`; `layout.spec.ts`           |
| UI-07 | Targets of 44 × 44 px with a name; state not by colour                                       | `config.test.ts`; `layout.spec.ts`                   |
| UI-08 | Without tracking, app controls step aside                                                    | P4 in `ui-logic.test.ts`                             |
| UI-09 | Content out of view gets an arrow on the screen edge                                         | P5 in `ui-logic.test.ts`; `layout.spec.ts`           |
| UI-10 | A touch on a control never places content                                                    | P2 and guard test in `placement.test.ts`             |
| UI-11 | Viewer settings that act at once are pinned; the dimmer never hides the room when it matters | P6 in `ui-logic.test.ts`; `stages.spec.ts`           |
| UI-12 | Settings live behind one gear in the bottom corner, unfolding a column                       | `layout.spec.ts`; `stages.spec.ts`                   |
| UI-13 | The app chooses its orientation; the phone is turned before AR; landscape gets a side column | P7 in `ui-logic.test.ts`; `orientation.spec.ts`      |
| TR-01 | A surface is used only once stable, and forgotten when gone                                  | S1, S2 in `surfaces.test.ts`                         |
| TR-02 | Surface geometry changes only beyond a threshold                                             | S3, S4 in `surfaces.test.ts`                         |
| TR-03 | Surfaces are shown with their type and their doubt                                           | S5; `surfaces.spec.ts`                               |
| TR-04 | The person's correction outranks detection                                                   | S4, S5, S7; `surfaces.spec.ts`                       |
| TR-05 | Reflections and impossible floors are ignored                                                | S5, S6, S7 in `surfaces.test.ts`                     |
| TR-06 | The candidate survives short dropouts; no reticle shake                                      | S8, S9 in `surfaces.test.ts`                         |
| TR-07 | Content sits at the surface's height                                                         | S10; `surfaces.spec.ts`                              |
| TR-18 | Surfaces can be reviewed and corrected at any stage                                          | S13 in `levels.test.ts`; `surfaces.spec.ts`          |
| TR-20 | Floors are local in a large space, and an answer covers what the person saw                  | S17 to S20 in `local.test.ts`; `surfaces.spec.ts`    |
| TR-08 | A short loss passes quietly; a longer one gets the strip                                     | R1, R3, R5 in `tracking.test.ts`; `recovery.spec.ts` |
| TR-09 | Content is never drawn without a trusted pose                                                | R2, R4; `recovery.spec.ts`                           |
| TR-10 | Nothing moves in silence                                                                     | R6; `recovery.spec.ts`                               |
| TR-11 | Virtual light follows the room, never too dark to see                                        | R7 in `tracking.test.ts`                             |
| TR-12 | Quality steps down fast and up slowly                                                        | R8 in `tracking.test.ts`                             |
| TR-13 | The screen stays on; an unused session ends                                                  | R9; `recovery.spec.ts`                               |
| TR-14 | Real things in front hide content, with a bias                                               | D1, D4 in `depth.test.ts`; `depth.spec.ts`           |
| TR-15 | The floor and the support never cut the content's base                                       | D2 in `depth.test.ts`                                |
| TR-16 | Old depth hides nothing; queries refuse to guess                                             | D3, D5, D6 in `depth.test.ts`                        |
| TR-17 | Depth runs only while something uses it                                                      | `depth.test.ts`                                      |
| TR-19 | Content sits on the real surface depth sees under it                                         | D7, D8 in `depth.test.ts`; S16; `depth.spec.ts`      |
| PL-01 | Far placement says how far and how sure, never behind a wall                                 | F1 to F3 in `places.test.ts`; `marks.spec.ts`        |
| PL-02 | Marks come from the bar, at the reticle; undo is always there                                | M1; `marks.spec.ts`                                  |
| PL-03 | A space comes back from the same two points, checked and with its error                      | A1 to A6; `marks.spec.ts`                            |
| AS-01 | A model comes in at its real size, standing on its base, facing the person                   | AS3, AS4; `cli.test.ts`; `assets.spec.ts`            |
| AS-02 | Every model says who made it and under what license                                          | AS5, AS7; `cli.test.ts`; `assets.spec.ts`            |
| AS-03 | Models stay within a phone's budget, and detail follows their size on screen                 | AS1, AS2, AS6; `cli.test.ts`; `assets.spec.ts`       |
| CR-01 | A crowd costs the same draw calls at any size; members keep their spacing                    | C1 to C4; `crowds.spec.ts`                           |
| CR-02 | The quality tier sets how many members show, and hiding them is announced                    | C5; `crowds.spec.ts`                                 |
| CR-03 | Members move in the vertex shader, never in step; a baked animation fits its model           | C6, AS8, AS9; `crowds.spec.ts`                       |
| DW-01 | The drawing is found on uneven paper, and only the drawing                                   | DW1; `drawing.spec.ts`                               |
| DW-02 | Each part is about as thick as it is wide; the person may set the thickness                  | DW4; `drawing.spec.ts`                               |
| DW-03 | A drawn model follows the asset contract by construction, at every level                     | DW2, DW3, DW5; `drawing.spec.ts`                     |
| DW-04 | The colours are the person's drawing; the back keeps them without the face                   | `drawing.test.ts`                                    |
| DW-05 | Every problem the person can fix is named, before AR                                         | `drawing.test.ts`; `drawing.spec.ts`                 |
| DW-06 | More drawings make the shape truer, each asked with its reason; the result is an asset       | `hull.test.ts`; `cli.test.ts`                        |
| DW-07 | Kiro interprets and reviews; outline scores and a person decide                              | `studio.test.ts`; `cli.test.ts`                      |
| DW-08 | A drawn model's rig comes from its own outline; the walk is baked for crowds                 | `rig.test.ts`; `cli.test.ts` (with Blender)          |

Test files: [`packages/viewer/src/ui/ui-logic.test.ts`](../packages/viewer/src/ui/ui-logic.test.ts), [`packages/viewer/src/placement.test.ts`](../packages/viewer/src/placement.test.ts), [`packages/viewer/src/config.test.ts`](../packages/viewer/src/config.test.ts), [`examples/hello-ar/e2e/layout.spec.ts`](../examples/hello-ar/e2e/layout.spec.ts), [`examples/hello-ar/e2e/stages.spec.ts`](../examples/hello-ar/e2e/stages.spec.ts). The layout tests run in Edge through Playwright at 360 × 780, 393 × 852 and 412 × 915 CSS px, in English and Spanish.

## Interface (UI)

### UI-01 · The bottom bar is the only control surface

- **Rule:** during scanning and the experience, every control lives in the bar at the bottom of the screen (on a landscape screen, the same bar stands as a column on a side edge, UI-13). Apps add controls through `ctx.ui` (`button`, `menu`, `confirm`), never as floating elements over the scene. The root row is a single row at most 56 px tall.
- **Why:** Jibon et al. (2025), p. 5: none of the 52 commercial handheld AR apps they reviewed optimised the interface for one-handed use. One dock within thumb reach keeps the rest of the screen for the scene. The 56 px height is our choice (a 44 px target plus padding).
- **Enforced by:** `createBar` in [`ui/bar.ts`](../packages/viewer/src/ui/bar.ts) is the only in-session control API; `.hk-dock` in [`styles/viewer.css`](../packages/viewer/src/styles/viewer.css). No code stops an app from adding its own elements to the overlay; the `ar-ux-review` skill (task 19) looks for them.
- **Verified by:** `layout.spec.ts`, "bar layout …" (root row height ≤ 56 px at three widths, two languages). **Verified** on desktop. **Measured** on the phone: root row 48 px, dock 56 px, 6.4 % of the screen height (FN-010).
- **Derby Dozen:** User Interaction; Consistency & Standards.

### UI-02 · Levels replace each other; back is always in the same place

- **Rule:** opening a level (a settings page, a tool, a confirmation) replaces the row instead of stacking a panel on top of it. The level shows breadcrumbs from the last root level, and a back control at the left of the breadcrumbs. Back first asks the level (`onBack`); if the level does not handle it, the previous level returns. A submenu shows its current value in its label (`Colour: Orange`).
- **Why:** Nielsen's heuristics 3 (user control and freedom) and 6 (recognition rather than recall), https://www.nngroup.com/articles/ten-usability-heuristics/; Shneiderman's rule "reduce short-term memory load", https://www.cs.umd.edu/users/ben/goldenrules.html. Breadcrumbs and values in labels mean the person never has to remember where they are or what they chose.
- **Enforced by:** [`ui/level-stack.ts`](../packages/viewer/src/ui/level-stack.ts) (pure: open, back, close, breadcrumbs).
- **Verified by:** properties P1 (no duplicate levels; back removes exactly the top unless handled) and P3 (breadcrumbs) in `ui-logic.test.ts`; the submenu value and the path `Settings › Colour` in `layout.spec.ts`. **Verified.**
- **Derby Dozen:** Recognition Rather than Recall.

### UI-03 · One row that scrolls; items never wrap or shrink

- **Rule:** the root row and each level row are one horizontal row. Items keep their size; extra items scroll, and a fade on the edge shows that more items exist. A choice keeps the row where it is, and a level opens scrolled just enough to show its chosen option (FN-034). With a level open, the whole dock (line, breadcrumbs and row) takes at most 20 % of the viewport height.
- **Why:** a fixed dock height keeps the scene area still while people use the controls. The 20 % budget is our design choice, not a number from a paper; it leaves at least 80 % of the screen to the scene.
- **Enforced by:** `.hk-row` in `viewer.css` (`flex: 0 0 auto` on items, `overflow-x: auto`, `mask-image` fades) and `updateFades`, `revealChosen` and the kept scroll of `paint` in `ui/bar.ts`.
- **Verified by:** `layout.spec.ts`: no row wraps, and dock height / viewport height ≤ 0.2 with the hello-ar settings level open (three items, one of them a slider); after choosing the last option of a row wider than the screen, and after reopening its level, the chosen option is whole in view. **Verified** on desktop. **Measured** on the phone: at most 17 % with a level open (FN-010).
- **Derby Dozen:** Cognitive Overload.

### UI-04 · Every text fits one line within its length budget

- **Rule:** visible strings live in i18n files and their key suffix sets a length budget: `label` 24 characters, `title` 32, `legend`, `hint` and `toast` 52, `body` 280 (ADR-011). Text in the bar is one line on a solid panel. If a translation still does not fit, it ends with an ellipsis and the full text stays in the tooltip and the accessible name.
- **Why:** Gabbard et al. (2007), pp. 35–42: legibility of text over real-world backgrounds depends on how it is drawn; solid high-contrast panels are the safe default. Budgets catch long translations before they reach a phone.
- **Enforced by:** [`scripts/i18n-check.ts`](../../scripts/i18n-check.ts) (budgets and parity of English and Spanish keys), run by `npm run i18n:check` and by a hook on save of any `locales/*.json`; `white-space: nowrap` and `text-overflow: ellipsis` in `viewer.css`.
- **Verified by:** `npm run i18n:check`; `layout.spec.ts` checks that no line, breadcrumb or label overflows in English or Spanish. **Verified.** Budgets do not guarantee that a row fits with every device font: on the phone, a Spanish label within budget pushed a root button off the row until it was shortened (FN-010). Phone measurements stay part of this rule's verification.
- **Derby Dozen:** Cognitive Overload.

### UI-05 · Notices and status are one line in the flow

- **Rule:** notices, scanning status and level legends share one line just above the bar. Nothing floats over the scene as a bubble or toast. A notice replaces the legend of an open level for its duration, survives repaints, and then the legend returns. The line is a polite live region, so screen readers announce changes.
- **Why:** Jibon et al. (2025), p. 5: only 6 of 52 apps (11.54 %) gave clear visual and auditory feedback for interactions or tracking events. The viewer gives feedback by default, always in the same place. WCAG 2.2 success criterion 4.1.3 Status Messages, https://www.w3.org/TR/WCAG22/ (read 2026-12-02).
- **Enforced by:** the `.hk-line` element and `paintLine` in `ui/bar.ts` (`role="status"`, `aria-live="polite"`; a notice takes precedence over the legend and the status).
- **Verified by:** `layout.spec.ts`, "a notice replaces the level legend for its duration, then the legend returns", and the confirmation legend checks. **Verified** on desktop.
- **Derby Dozen:** Feedback.

### UI-06 · Confirm only what cannot be undone

- **Rule:** an action asks first only when it would lose something the person did: Exit with content placed, Place again, and deleting all marks (task 9). Exit with nothing placed leaves at once. The confirmation is a level of the bar: the question as title, one line saying what is lost, Cancel first, the action last in the danger colour. It resolves exactly once; Cancel, back, another level replacing it and the session ending all count as no.
- **Why:** Nielsen's heuristic 5 (error prevention), https://www.nngroup.com/articles/ten-usability-heuristics/; Shneiderman's rule "permit easy reversal of actions", https://www.cs.umd.edu/users/ben/goldenrules.html: when an action cannot be reversed, the interface asks. Asking for reversible actions teaches people to confirm without reading (our reasoning, **not verified** by a source).
- **Enforced by:** `confirm` in `ui/bar.ts` (built on `once` in `ui/level-stack.ts`); Exit and Place again in [`app.ts`](../packages/viewer/src/app.ts).
- **Verified by:** property P2 (`once` settles exactly once) in `ui-logic.test.ts`; `layout.spec.ts`, "reset asks first, Cancel keeps the placement, the action resets" and "exit with content asks first; back cancels"; the emulated AR flow in `stages.spec.ts`. **Verified.**
- **Derby Dozen:** User Interaction.

### UI-07 · Targets of 44 × 44 px with a name; state never by colour alone

- **Rule:** every control is at least 44 × 44 CSS px and has an accessible name. Controls show a text label, with an icon when the app gives one; the back control is the only icon-only control and it never moves. Toggles and options expose their state with `aria-pressed` or `aria-checked` and with a mark (✓, ●), not only with colour. Animations are turned off when the system asks for reduced motion.
- **Why:** WCAG 2.2 success criteria 2.5.5 Target Size (Enhanced), 1.4.1 Use of Color and 2.3.3 Animation from Interactions, https://www.w3.org/TR/WCAG22/ (read 2026-12-02).
- **Enforced by:** the theme schema refuses a button height under 44 px (`parseTheme` in [`config.ts`](../packages/viewer/src/config.ts)); `min-height` and `min-width` in `viewer.css`; `aria-*` attributes in `ui/bar.ts`; a `prefers-reduced-motion` block in `viewer.css`.
- **Verified by:** `config.test.ts`, "refuses touch targets smaller than 44 px"; `layout.spec.ts` measures every visible button and input. **Verified.** Reduced motion: **not verified** by a test.
- **Derby Dozen:** User Interaction.

### UI-08 · Without tracking, app controls step aside

- **Rule:** while tracking is lost (from task 7: while the recovery strip of TR-08 shows, so a one-frame dropout does not make controls flicker), the bar hides app buttons, app levels and elements marked `.hk-app-hud`. Exit and the viewer's own recovery controls stay. During scanning, only buttons with phase `scanning` or `always` are shown; app buttons default to phase `experience`.
- **Why:** Mulloni et al. (2012), p. 2: participants read tracking-induced misplacement of AR arrows as intentional instructions. While the position of content is unknown, controls that act on it mislead.
- **Enforced by:** `isPhaseVisible` in [`ui/phase.ts`](../packages/viewer/src/ui/phase.ts); `paint` in `ui/bar.ts` hides levels not marked `viewer`; `body[data-tracking='lost'] .hk-app-hud` in `viewer.css`.
- **Verified by:** property P4 in `ui-logic.test.ts`; `recovery.spec.ts` (the app's settings button leaves during a forced 12 s loss and returns after it). **Verified** on desktop; during a real loss on the phone, see the T07 field note.
- **Derby Dozen:** Feedback; Integration of Physical & Virtual Worlds.

### UI-09 · Content out of view gets an arrow on the screen edge

- **Rule:** a target registered with `ctx.ui.edge.track` that is off screen or behind the viewer shows an arrow on the edge of the screen, inside the safe area and above the dock, pointing towards it, with an optional label. The arrow hides when the target is on screen and when there is no pose.
- **Why:** FN-008: in the first recorded phone session, the cube left the field of view at 28 to 32 s and nothing said where it went.
- **Enforced by:** [`ui/edge.ts`](../packages/viewer/src/ui/edge.ts) (pure geometry) and [`ui/edge-indicators.ts`](../packages/viewer/src/ui/edge-indicators.ts); hello-ar tracks its cube.
- **Verified by:** property P5 in `ui-logic.test.ts` (the arrow lies on the inner rectangle and points towards the target's projection; straight behind points down); `layout.spec.ts`, "edge arrows stay on screen, with the label towards the centre", for targets on both sides. **Verified.** **Measured** on the phone after a fix: arrow and label inside the screen on both edges (FN-010).
- **Derby Dozen:** Integration of Physical & Virtual Worlds; Feedback.

### UI-10 · A touch on a control never places content

- **Rule:** a touch on any element of the bar cancels the WebXR select it would also produce. As a second guard, a select that arrives within 700 ms (`CONTROL_GUARD_MS`) of a touch on a control is ignored. While any level is open, taps on the scene do not place content.
- **Why:** WebXR DOM Overlays Module, section 2.1, https://www.w3.org/TR/webxr-dom-overlays-1/ (read 2026-12-02): cancelling `beforexrselect` suppresses `selectstart`, `selectend` and `select`, but DOM events such as `pointerdown` "can happen before or after" `beforexrselect`. The time guard covers the order the event cannot.
- **Enforced by:** `onBeforeSelect` and `onPointerDown` in `ui/bar.ts`; the `controlTouch` and `capture` inputs of the placement reducer in [`placement.ts`](../packages/viewer/src/placement.ts), with `onDepthChange` in `app.ts` capturing taps while a level is open.
- **Verified by:** `placement.test.ts`, property P2 ("never requests while captured, guarded, without a candidate or outside scanning") and "ignores a select that arrives within the control guard". **Verified.**
- **Derby Dozen:** User Interaction.

### UI-11 · Viewer settings that act at once are pinned; the dimmer never hides the room when it matters

- **Rule:** the camera dimmer is the first entry of the settings column, closest to the gear (UI-12; a pinned button of its own until ADR-025). Its label shows its value, for example `"◐ Atenuar: 65 %"`: the share of the camera still visible. Each tap of the dimmer steps through 100 %, 65 % and 35 %, then back to 100 % (the app's manifest sets the steps, at most 70 % hidden, or removes it). The dimmer darkens only the camera image: a full-screen quad drawn first, under every piece of content. It applies only in the experience stage with a pose. While scanning, while tracking is lost and in the 3D view, the room shows in full and the control is not offered. The person's choice comes back when the experience resumes. The other settings (Surfaces, occlusion, the app's own) are entries of the same column.
- **Why:**
  - UI-01 keeps every control in the bar. Floating buttons in a top corner, and a settings bubble with a vertical stack, were both rejected. Top corners are the hardest part of the screen to reach with one hand. In Hoober's 1,333 observations, 49 % of the people touching the screen used one hand, 67 % of those with the right thumb and 33 % with the left (https://www.uxmatters.com/mt/archives/2013/02/how-do-users-really-hold-mobile-devices.php, read 2026-12-03). A floating bubble would also be a second control surface over the scene, and its stack a panel on top of the scene instead of a level that replaces the row (UI-02).
  - One tap with the value in the label is an accelerator (Nielsen's heuristic 7, flexibility and efficiency of use) that also shows its state (heuristic 1, visibility of system status; UI-07: not by colour alone), https://www.nngroup.com/articles/ten-usability-heuristics/.
  - A darker background raises the contrast of virtual content against busy or bright real backgrounds, the legibility problem Gabbard et al. (2007, pp. 35–42) measured for text.
  - The room is never dimmed while the person scans, walks or recovers. The product's safety principle applies, and people look at the screen most of the time (Rovira et al. 2020, p. 10: 86 ± 7.8 %).
- **Enforced by:** `dimLevels`, `nextDimLevel`, `dimAlpha` and `createDimmer` in [`ui/dimmer.ts`](../packages/viewer/src/ui/dimmer.ts); the `hk-dim` entry of the settings column in `app.ts` (UI-12); the manifest's `dimmer` in `config.ts`.
- **Verified by:** P6 in `ui-logic.test.ts`; `stages.spec.ts`, "the camera dimmer…" (not offered while scanning, 44 px and lowest in the settings column, 100 → 65 → 35 → 100 %, lifted by placing again and restored after). **Verified** on desktop; on the phone the pinned version darkened the room at an unchanged frame rate (FN-028); the column version is **not verified** on the phone yet.
- **Derby Dozen:** Integration of Physical & Virtual Worlds; User Interaction.

### UI-12 · Settings live behind one gear in the bottom corner, unfolding a column

- **Rule:** the viewer pins a gear, only the ⚙ icon at 44 px, at the right end of the bar, outside the scroll. Its name ("Ajustes", "Settings") is its accessible name and tooltip, and `aria-expanded` tells whether it is open. It is shown in scanning and in the experience, and steps aside without tracking (UI-08). Pressing it unfolds a column upwards from the gear, inside the screen and never over the bar's row. Each entry rises in 160 ms, 30 ms after the one below; with reduced motion the column simply appears. Entries are ordered by the app, lower orders closest to the gear: the camera dimmer (UI-11), the app's settings (`ctx.ui.settings.add`), Surfaces (TR-18) and "Mano izquierda". Toggles, choices and sliders act in place and the column stays open. An entry with a level opens it in the bar, and the column steps aside. A touch outside the column closes it and places nothing (UI-10). "Mano izquierda" moves the gear and its column to the left corner, and the choice is kept on the device.
- **Why:** at the end of the scrolling row the settings were out of view, and every app put them somewhere else (FN-032). The bottom corners are within reach of the thumb on that side: of people holding the phone in one hand, 67 % used the right thumb and 33 % the left (Hoober 2013; sources.md, section 4), hence the left-hand option. The person asked for the gear, the vertical column and the dimmer inside it (ADR-025). The timings are ours.
- **Enforced by:** `settings` and `paintSettings` in [`ui/bar.ts`](../packages/viewer/src/ui/bar.ts) and the `.hk-settings` styles; the viewer's entries in `app.ts` (`hk-dim`, `hk-surfaces`, `hk-hand`); `ctx.ui.settings.add`.
- **Verified by:** `layout.spec.ts` (the gear in the corner beyond the row, the column inside the screen and above the row, 44 px targets and no text overflow at 360, 393 and 412 px in English and Spanish; a submenu opens its level and the column steps aside; a touch outside closes it; the left hand moves gear and column and is kept after a reload); `stages.spec.ts` (the dimmer lowest in the column, not offered while scanning). **Verified** on desktop. **Verified** on the phone with one person: the gear found without help 2 s after being asked, the dimmer stepping 100 → 65 → 35 %, the left hand moving the gear from x = 339 to 10 px and back (FN-033).
- **Derby Dozen:** User Interaction; Consistency & Standards.

### UI-13 · The app chooses its orientation; the phone is turned before AR; landscape gets a side column

- **Rule:** the manifest's `orientation` is `portrait` (default), `landscape` or `any`.
  - **Before starting:** on a handheld device (primary pointer coarse) held against the app's orientation, the start screen says which way to turn the phone ("Pon el teléfono en vertical para empezar.") with a ↻ mark, adds "¿No gira? Activa la rotación automática.", and keeps the start button disabled until the screen has the right shape. A desktop window is never asked to turn.
  - **During the session:** Chrome keeps the orientation the AR session started in, so in AR nothing changes. In the 3D view, a phone turned against the app gets one warning line ("Pon el teléfono en vertical") until it is turned back.
  - **Layout:** a portrait app keeps the bottom bar on any screen. A `landscape` or `any` app on a screen wider than tall puts the same bar in a column on the right edge (left with "Mano izquierda"). The column holds the crumbs and back on top, the row scrolling down and the pinned controls with the gear at the bottom corner; it takes at most 40 % of the width. The line and the hint run along the bottom of the scene, one line. The settings column opens beside the bar's column, upwards from the gear; entries that do not fit the screen's height start a second column towards the scene (FN-033). Arrows and labels in the scene keep out of the bar's column (`ctx.ui.insets()`).
- **Why:** the ARCore design guidelines ask for both portrait and landscape where possible, or the one that is best for the experience, and say to rotate the UI rather than cut the camera feed (https://developers.google.com/ar/design/interaction/ui, read 2026-12-04). In Chrome for Android, `XrImmersiveOverlay` locks the screen to its current orientation when the AR surface is ready, because the WebXR frame transport has a fixed size, and it answers `canLockOrientation()` with false during the session (Chromium source; sources.md, section 4). So the orientation must be right before the session starts. `screen.orientation.lock()` needs fullscreen before AR (MDN), and asking for fullscreen consumes the user activation that `requestSession()` needs (Fullscreen standard), so the viewer asks the person instead. In landscape, a bottom dock would take about a third of a 360 px-tall screen; the side column keeps the scene's full height. The 40 % cap is our choice.
- **Enforced by:** `screenShape`, `rotateTo` and `barLayout` in [`ui/orientation.ts`](../packages/viewer/src/ui/orientation.ts); `isHandheld` in `platform/device.ts`; the start screen in `ui/start-screen.ts`; `setLayout` and `insets` in `ui/bar.ts` and the `.hk-ui--side` styles; `applyOrientation` and the warning line in `app.ts`; the manifest's `orientation` in `config.ts`.
- **Verified by:** P7 in `ui-logic.test.ts` (a turn is asked only of a handheld device held against the app, and turning ends it; a side column only on a landscape screen of an app that allows it); `config.test.ts`; `orientation.spec.ts` (the side column at 780 × 360, 852 × 393 and 915 × 412 in English and Spanish: one column at the right edge, at most 40 % of the width, the gear in the bottom corner, 44 px targets, no text overflow, the settings column beside it, a level's back on top and its legend one line at the bottom; the left hand; an edge arrow left of the column; the turn request on a touch phone for portrait and landscape apps, never on a desktop window; `any` following the screen; at 780 × 300, every setting on screen and none over the bar's column, for both hands). **Verified** on desktop. **Verified** on the phone (FN-033): a portrait session held sideways for about 27 s stayed `portrait-primary 392×872`; a landscape app asked for the turn and ran with the side column 111 to 147 px wide and the gear in the bottom-right corner.
- **Derby Dozen:** User Interaction; Ergonomics & Comfort.

## Surfaces and tracking (TR)

Phone WebXR reports planes and hit-test results without labels. These rules turn them into surfaces people can see, trust and correct. Code lives in `packages/viewer/src/surfaces/` (pure) and `ui/surface-overlay.ts`, `ui/surface-chips.ts` (drawing). Properties S1 to S10 are in [`surfaces/surfaces.test.ts`](../packages/viewer/src/surfaces/surfaces.test.ts); the emulated room test is [`examples/hello-ar/e2e/surfaces.spec.ts`](../examples/hello-ar/e2e/surfaces.spec.ts).

### TR-01 · A surface is used only once stable, and forgotten when gone

- **Rule:** a surface is drawn, classified and used for snapping only after at least 5 updates and 1 s. A surface the platform stops reporting for 2 s is forgotten, unless content rests on it or the person corrected it. A forgotten stable surface waits 60 s for a plane with its geometry, which then takes over its key and the person's correction. The surface clock runs only while the platform tracks and reports planes: not during a loss, and not when the report is empty while surfaces are known (the platform pausing its planes after a loss, FN-022). Placing again keeps every surface.
- **Why:** Nuernberger et al. (2016), p. 3: constraints were used only after being seen in at least five frames and removed after one second unseen, unless in use. The 1 s minimum age and the 2 s timeout are our adaptation to phones, where planes drop out for longer (not verified by a source).
- **Enforced by:** `trackSurfaces` in [`surfaces/tracker.ts`](../packages/viewer/src/surfaces/tracker.ts) (`STABLE_MIN_UPDATES`, `STABLE_MIN_AGE_MS`, `FORGET_AFTER_MS`).
- **Verified by:** properties S1 and S2 (random schedules of observations), S14 in [`surfaces/levels.test.ts`](../packages/viewer/src/surfaces/levels.test.ts) (planes reported again under new ids within 60 s keep key and correction); `surfaces.spec.ts` (placing again keeps every surface key and the correction). **Verified** on desktop.
- **Derby Dozen:** Integration of Physical & Virtual Worlds.

### TR-02 · Surface geometry changes only beyond a threshold

- **Rule:** the geometry the viewer uses for a surface changes only when the platform's report moves more than 1 cm, tilts more than 1.5° or grows more than 2 cm. When the platform renames a plane with matching geometry, the surface keeps its key, its stability and the person's correction. Heights follow the platform: a rule that kept stable surfaces from sinking (FN-024) was withdrawn, because on the same floor the platform's planes also jumped up by up to 30 cm and the rule kept the wrong height (FN-025). Depth checks the height under placed content instead (TR-19).
- **Why:** jittering heights and outlines make chips and content shake, and a correction that disappears when the platform merges planes teaches people that correcting is useless. The thresholds are ours (not verified by a source).
- **Enforced by:** `differsBeyondHysteresis` and `sameGeometry` in `surfaces/tracker.ts`.
- **Verified by:** properties S3 and S4. **Verified.**
- **Derby Dozen:** Integration of Physical & Virtual Worlds; Consistency & Standards.

### TR-03 · Surfaces are shown with their type and their doubt

- **Rule:** while scanning, the stable surfaces the content can be placed on are drawn faintly in their type's colour (at most 8, nearest first; 6 at medium quality and 3 at low, TR-12), and surfaces get a one-line chip: "Floor", "Table · 74 cm", "Wall", "Side". Without a known floor (FN-022): a horizontal surface with another real level at least 30 cm below it is "Table?"; one with a level at least 30 cm above it is "Floor?"; otherwise, one at least 0.6 m below the highest camera point is "Floor?" when at least 1.2 m² and "Floor or table?" (a neutral colour) when smaller; one closer under the camera is "Table?". Doubtful chips are dashed. With a known floor, a surface 8 to 25 cm above it is "Floor?", not a table. When the floor is found, moves by 10 cm or more, or is dropped, every height is measured again at once and the line says so. A semantic label from the platform ("floor", "table", "wall"…) decides the type when there is one. At most 6 chips show, nearest first; a chip that would overlap a nearer one is skipped. When a surface's centre is out of view, its chip moves to a visible point of the surface, never under the reticle, and always fully on screen. A chip never sits under a table top, and a table hides the fills under it, because the floor extends under tables and nothing else hides it (FN-018). After placement the table tops stay as depth-only surfaces, so content on a table is hidden when seen from below it (FN-019, `depth.spec.ts`). Chips are labels, not controls.
- **Why:** Nuernberger et al. (2016), p. 3 and pp. 8–9: showing which structure content will snap to, and snapping to it, cut the time to position content from 11.36 s to 4.45 s. Showing doubt is our rule: a guess presented as a fact is the silent error Mulloni et al. (2012, p. 2) describe.
- **Enforced by:** `classifySurfaces` in [`surfaces/classify.ts`](../packages/viewer/src/surfaces/classify.ts) (floor: at least 1.0 m below the highest camera point, whatever its size since FN-017; wall ≥ 0.3 m²; no chip under 0.15 m²); [`ui/surface-overlay.ts`](../packages/viewer/src/ui/surface-overlay.ts) with `MAX_SURFACE_FILLS` in `app.ts`; [`ui/surface-chips.ts`](../packages/viewer/src/ui/surface-chips.ts) (`MAX_CHIPS`, overlap check, `pointer-events: none`).
- **Verified by:** properties S5 and S11, and the semantic label tests in `levels.test.ts`; `surfaces.spec.ts` (chips shown in the emulated room, at most 6, none after placement). **Verified** on desktop; on the phone, see the T06 field note; the FN-022 wording is **not verified** on the phone yet.
- **Derby Dozen:** Feedback; Integration of Physical & Virtual Worlds.

### TR-04 · The person's correction outranks detection

- **Rule:** while scanning, and in the Surfaces section (TR-18), the bar names the surface under the reticle; pressing it opens a level with the kinds that fit its orientation (horizontal: floor, table, not a surface; vertical: wall, not a surface) and "Evaluate again" ("Volver a evaluar", "Automatic" until FN-032), which gives it back to detection; after "not a surface" it comes first. A surface marked "not a surface" stays outlined in grey and stays under the reticle, so the answer can be taken back (FN-032). The answer outranks every detection rule, is announced with a notice, and keeps the surface from being forgotten. A floor marked by the person is never changed by detection, and marking a new floor gives the old mark back to detection. An answer that contradicts the measured heights is asked once more before it applies: a floor with a real surface at least 30 cm below it, a floor at least 30 cm above the known floor, or a table within 8 cm of the floor ("Is it the floor? Another surface lies 80 cm below it"). This is the only confirmation that does not guard a loss (UI-06): it catches a likely mis-tap, and the person can still insist.
- **Why:** Nielsen's heuristic 3 (user control and freedom), https://www.nngroup.com/articles/ten-usability-heuristics/. Phones give no semantic labels, so the person is the only reliable source (ADR-005 applies the same idea to hazards).
- **Enforced by:** `correctSurfaceKind` in [`surfaces/system.ts`](../packages/viewer/src/surfaces/system.ts); `setUserFloor` in [`surfaces/floor.ts`](../packages/viewer/src/surfaces/floor.ts); `correctionDoubt` and `correctionsFor` in [`surfaces/plausible.ts`](../packages/viewer/src/surfaces/plausible.ts); the `hk-surface` bar button and `openSurfaceLevel` in `app.ts`.
- **Verified by:** properties S4, S5, S7, S11b and S13; `surfaces.spec.ts` (correction through the bar with the fitting choices, notice, user floor, "Evaluate again"; "Not a surface" taken back from its grey outline). **Verified** on desktop.
- **Derby Dozen:** User Interaction.

### TR-05 · Reflections and impossible floors are ignored

- **Rule:** a horizontal surface is ignored when at least 60 % of it lies under planes of at least 1.0 m² that are at least 12 cm above it (measured on a 5 cm grid), when it is more than 2.2 m below the highest camera point, when it is more than 8 cm below a floor the person marked and at least half of it lies under that floor, or more than 8 cm below a floor depth measured and within 2 m of where depth measured it (FN-032: elsewhere in a large space a lower plane is the same floor with drift), or when, from where the camera was as it appeared, at least 75 % of its sample points (centre and 8 points towards its corners, as it was then) lie at least 10 cm behind a wall or another horizontal surface of at least 0.3 m² (a mirror, a window, or the mirror image under a glossy floor: nobody sees through them; walls from T07, FN-017; horizontal surfaces from FN-022). A detected floor held by a surface that becomes a reflection is dropped at once and chosen again from the remaining evidence, instead of waiting 10 s while the real floor reads "Table · 80 cm". The floor memory lowers only with at least 0.5 m². It rises only when no surface holds the current floor (within 8 cm) and a surface of at least 1.0 m² has stayed above it for 10 s. A large low table can pass the floor height rule (FN-012), so a held floor never gives way to it.
- **Why:** glossy floors can make the platform report a mirror image of the room below the real floor; a wrong floor would make every height wrong. On the team's phone, a mirror and a glass door produced false horizontal planes at 12 cm, 34 cm and near table height (FN-014, FN-016, FN-017). The thresholds are ours and **not verified** on site yet.
- **Enforced by:** `classifySurfaces` and `seenThroughWall` (`REFLECTION`, `FLOOR_RULES`), the camera positions recorded by `stepSurfaces` when surfaces become stable, and `updateFloor` (`FLOOR_MEMORY`).
- **Verified by:** properties S5, S6 and S7, "a horizontal surface first seen through a wall is a reflection" in `surfaces.test.ts`, and S12 in `levels.test.ts` (seen through the floor; the floor dropped at once). **Verified** as logic; on a glossy floor and in front of the mirror, **not verified** yet.
- **Derby Dozen:** Integration of Physical & Virtual Worlds.

### TR-06 · The candidate survives short dropouts and the reticle does not shake

- **Rule:** a hit-test candidate stays for 300 ms after the last hit, and a tap in that time still places content at that pose. The reticle's position is smoothed with a 1€ filter, which never overshoots.
- **Why:** FN-006: on the phone the candidate came and went 14 times in about 130 s because hit-test results drop for one or two frames. The 1€ filter (Casiez, Roussel, Vogel 2012, CHI '12, pp. 2527–2530, https://doi.org/10.1145/2207676.2208639) smooths slow movement without lagging fast movement. The grace period and the filter parameters are ours.
- **Enforced by:** `graceCandidate` in [`surfaces/candidate.ts`](../packages/viewer/src/surfaces/candidate.ts); [`filters/one-euro.ts`](../packages/viewer/src/filters/one-euro.ts); `placeFree` in `platform/webxr.ts` (anchors at the target pose when no live hit is near it).
- **Verified by:** properties S8 and S9. **Verified** as logic; candidate changes per minute on the phone: see the T06 field note.
- **Derby Dozen:** Feedback.

### TR-07 · Content sits at the surface's height

- **Rule:** a horizontal candidate that lies on a stable surface within 5 cm of its height is moved onto it, changing only the height. The content is anchored in the session's world at that snapped pose, not to the plane under it: an anchor on a plane is welded to the plane and follows it when the plane sinks towards its mirror image (FN-024). A hit-test anchor is used only where the frame cannot create anchors. The placement reports the surface type (`floor`, `table`, `wall`).
- **Why:** content floating above or sinking into a table is the first thing people notice. Snapping to visible structure is the core of SnapToReality (Nuernberger et al. 2016, pp. 8–9). The 5 cm limit is ours.
- **Enforced by:** `snapCandidate` in `surfaces/candidate.ts`; `onPlace` in `app.ts` (`localOffset`); `placeFree` in `platform/webxr.ts` (ADR-020).
- **Verified by:** property S10; `surfaces.spec.ts` (placement on the floor reports `floor` and a snap of at most 5 cm). **Verified** on desktop; the hit-to-plane offset on the phone: see the T06 field note.
- **Derby Dozen:** Integration of Physical & Virtual Worlds.

### TR-18 · Surfaces can be reviewed and corrected at any stage

- **Rule:** the viewer offers a Surfaces section that apps put in their settings (`ctx.ui.surfaces.item()`). Opening it shows the surfaces, their chips and the reticle over the scene, with the content still placed and visible. The line lists what was found ("Floor · tables: 1 · walls: 2"), or says how to correct the surface under the reticle. The section has four actions: correct that surface (TR-04); find the floor again, which drops the floor and any floor mark; evaluate all again, which asks first and drops every answer while keeping the surfaces (FN-032); and forget all, which asks first because corrections are lost. Forgotten planes come back with new keys as the platform reports them again. Closing the section hides the surfaces again. Taps on the scene place nothing while it is open (UI-10).
- **Why:** the person asked to go back to the surface analysis after placing, to update and modify it (FN-022). Before this, surfaces could only be corrected while scanning, and the only way to start over was a new session, which loses the placement. WebXR cannot delete the platform's planes, so "forget" means forgetting the viewer's reading of them.
- **Enforced by:** `surfacesLevel` and `ViewerUI.surfaces` in `app.ts`; `redetectFloor`, `reevaluateSurfaces` and `forgetSurfaces` in `surfaces/system.ts`.
- **Verified by:** S13 in `levels.test.ts`; `surfaces.spec.ts` (placed cube, Settings › Surfaces: chips shown, "Automatic", find the floor again, forget all with new keys, chips gone on leaving); `layout.spec.ts` (the section fits 360 to 412 px). **Verified** on desktop; on the phone, **not verified** yet.
- **Derby Dozen:** User Interaction; Integration of Physical & Virtual Worlds.

### TR-20 · Floors are local in a large space, and an answer covers what the person saw

- **Rule:** a horizontal surface's height counts from the floor near it: the nearest floor within 5 m. A floor stands on its own when the person or the platform marked it, when it is 1.0 to 2.2 m below the highest camera point, or when it is at least 4 m² and at least 0.6 m below it, unless a real level lies 30 cm or more below it within 5 m. Nothing of 4 m² or more is a table: it is a floor, "Floor?" or "Floor or table?". The floor memory takes evidence only within 5 m of the camera, and far placement aims at the floor under the person. An answer covers the surface as the person saw it: when the platform grows a corrected surface to more than twice that area, the answer is dropped, the surface is evaluated again, and the line says "Superficie ampliada: la reevalúo".
- **Why:** in a university courtyard the platform reported the same flat concrete from −1.0 to −1.6 m in one session. With one floor for the whole space, floor patches read "Mesa · 26 cm", one 18 m² surface read as a table, and one floor answer hid five floors of up to 77 m² as reflections. Under one key a floor grew from 2.7 to 72 m², so an area marked "No es superficie" could swallow the floor around it (FN-032). Drift after walking away and back is 3.4 to 25.1 cm on phones (Scargill et al. 2022, p. 2). The 5 m, 4 m² and twice-the-area values are ours.
- **Enforced by:** `LOCAL_FLOOR` and the floor anchors in `classifySurfaces` ([`surfaces/classify.ts`](../packages/viewer/src/surfaces/classify.ts)); `RENEW_GROWTH`, `FLOOR_EVIDENCE_RADIUS_M`, `floorNear` and `stepSurfaces` in [`surfaces/system.ts`](../packages/viewer/src/surfaces/system.ts); `correctedAreaM2` in `surfaces/tracker.ts`; the far candidate in `app.ts`.
- **Verified by:** S17 (a table measured from its own floor 20 m from another at a different height), S18 (mirror images only under the marked floor, or near where depth measured it), S19 (no table of 4 m² or more) and S20 (an answer dropped beyond twice its area; "evaluate all again") in `local.test.ts`; `surfaces.spec.ts` ("Not a surface" taken back). **Verified** on desktop; in a large space on the phone, **not verified** yet.
- **Derby Dozen:** Integration of Physical & Virtual Worlds; User Interaction.

## Tracking, light and quality (TR, task 7)

WebXR tells the page only that the viewer pose is missing or estimated. These rules decide what people see then, and how the viewer protects the phone. Code lives in `packages/viewer/src/tracking/`, `light/`, `quality/` and `session/` (pure) and `platform/device.ts` (wake lock, battery, compute pressure). Properties R1 to R9 are in [`tracking/tracking.test.ts`](../packages/viewer/src/tracking/tracking.test.ts); the forced-loss test is [`examples/hello-ar/e2e/recovery.spec.ts`](../examples/hello-ar/e2e/recovery.spec.ts). ADR-017 records the choice.

### TR-08 · A short loss passes quietly; a longer one gets the strip

- **Rule:** a loss under 0.9 s shows nothing. At 0.9 s the bar's line becomes the recovery strip (warning mark ⚠ and colour), with a probable cause and one action: paused by the system (`hidden`), too dark (`dark`), moved too fast (`fast`), or "aim at a lit area with some detail" (`unknown`). App controls step aside (UI-08). After 5 s, "Place again" appears next to Exit. Starting the camera is not a loss (FN-008).
- **Why:** Mulloni et al. (2012), p. 3: tracking errors took 9 % of AR time with a median of 1.8 s; a message for every dropout would be noise. ARCore relocalised after a pause in 1.0 to 1.4 s (Scargill et al. 2022, p. 5), so most losses under 0.9 s end by themselves. The causes and their advice follow ARCore's `TrackingFailureReason` (https://developers.google.com/ar/reference/java/com/google/ar/core/TrackingFailureReason, read 2026-12-03); only 6 of 52 apps gave clear feedback on tracking events (Jibon et al. 2025, p. 5). The 0.9 s and 5 s values are ours. Causes are inferred (light against the session's reference, turning above 150°/s or moving above 1.2 m/s just before the loss); the thresholds are ours and **not verified** on the phone yet.
- **Enforced by:** `stepRecovery` in [`tracking/recovery.ts`](../packages/viewer/src/tracking/recovery.ts) (`RECOVERY`); `inferCause` in [`tracking/cause.ts`](../packages/viewer/src/tracking/cause.ts) (`CAUSE_RULES`); `createCare` in [`tracking/care.ts`](../packages/viewer/src/tracking/care.ts); the `hk-recover-reset` button and `bar.status(…, 'warning')` in `app.ts`.
- **Verified by:** properties R1 (no strip before 0.9 s; short losses end on the first trusted frame), R3 (options at 5 s) and R5 (cause order); `recovery.spec.ts` (a 0.7 s loss shows nothing; a 12 s loss shows the strip, removes the app's button and offers "Place again"). **Verified** on desktop. **Measured** on the phone with the camera covered (FN-017): the strip at 924 ms with the cause `dark`, "Reubicar" at 5.0 s, only Exit left of the root row. The causes `fast` and `hidden` are **not verified** on the phone.
- **Derby Dozen:** Feedback; Help & Documentation.

### TR-09 · Content is never drawn without a trusted pose

- **Rule:** content is hidden while the pose is missing or only estimated (`emulatedPosition`). After the strip, it returns only after 5 trusted frames over at least 0.5 s; a new loss in that time continues the same loss. After a loss of 9 s or more, the bar asks "Is it where it was?" with "Keep it here" and "Place again".
- **Why:** Mulloni et al. (2012), p. 2: people read tracking-induced misplacement as intentional. Scargill et al. (2022), p. 4: after a pause content drifted 16.2 cm, and 31.1 cm after the phone was put down, so after a long loss only the person can tell whether the content is still right. Five frames as in TR-01; the 0.5 s and 9 s values are ours.
- **Enforced by:** `contentTrusted` and the `resuming` phase in `tracking/recovery.ts`; `anchorRoot.visible` and the `hk-recover-check` level in `app.ts`; the WebXR adapter never draws without a pose.
- **Verified by:** properties R2 (resume needs 5 frames and 0.5 s) and R4 (content trusted exactly in `ok`); `recovery.spec.ts` (content hidden during the loss, the question after a 12 s loss, "Keep it here" closes it). **Verified** on desktop. **Measured** on the phone (FN-017): after a 15.2 s loss the content returned 515 ms after the first tracked frame, with "Seguimiento recuperado" and the question.
- **Derby Dozen:** Integration of Physical & Virtual Worlds.

### TR-10 · Nothing moves in silence

- **Rule:** when the placed content's anchor ends up more than 5 cm from where the person last saw it, the line says so with the size ("It moved 12 cm to match the room"). A move during a loss is announced once, with the recovery message ("Back on track; it moved 12 cm…"). Slow drift is announced once it adds up to 5 cm.
- **Why:** content that jumps without a word looks like a bug or, worse, like an instruction (Mulloni et al. 2012, p. 2). The 5 cm threshold matches the snap limit of TR-07 (ours).
- **Enforced by:** `watchMove` in [`tracking/moves.ts`](../packages/viewer/src/tracking/moves.ts) (`MOVE_ANNOUNCE_M`); `createCare`.
- **Verified by:** property R6; `recovery.spec.ts` (a forced 12 cm anchor move is announced as 12 cm). **Verified** on desktop; on the phone an anchor correction was announced as "Se movió 6 cm" (FN-017).
- **Derby Dozen:** Feedback; Integration of Physical & Virtual Worlds.

### TR-11 · Virtual light follows the room, never too dark to see

- **Rule:** when light estimation is granted, the viewer smooths the estimate over 0.6 s and drives its lights from it: the intensity follows the current level against a slow reference of the same session (20 s), between 40 % and 150 % of the default; the colour is the main light's tint mixed half with white; the direction is the main light's, kept above the horizon. Without an estimate the default lights stay.
- **Why:** WebXR Lighting Estimation (https://immersive-web.github.io/lighting-estimation/, read 2026-12-03) defines the direction, the RGB intensity and the ambient term, but not their scale across phones, so the viewer uses the estimate relatively. The 40 % floor keeps content visible in a dim room. All values are ours; whether the light looks right on the phone is **not verified**.
- **Enforced by:** `stepLight` and `lightScale` in [`light/estimate.ts`](../packages/viewer/src/light/estimate.ts) (`LIGHT`); `readLight` in `platform/webxr.ts`; `applyLight` in `app.ts`.
- **Verified by:** property R7 (no overshoot, constant input kept, scale within [0.4, 1.5], tint within [0.5, 1], unit direction; the reference does not follow the light while tracking is lost; it settles within the first 5 s). **Verified** as logic. **Measured** on the phone (FN-017): room levels of 2.7 to 5.3, a covered camera 0.32, scale at its 40 % floor while covered. The first 10 s were drawn at the 150 % ceiling until the reference was given a 5 s warm-up; that fix is **not verified** on the phone yet.
- **Derby Dozen:** Integration of Physical & Virtual Worlds.

### TR-12 · Quality steps down fast and up slowly

- **Rule:** once a second the viewer checks the last frames. Slow frames (loop p90 above 28 ms or frame interval p90 above 50 ms) for 3 s lower the tier one level; fast frames (below 14 ms and 40 ms) for 15 s raise it one level, never above the device's base tier. A battery at or below 15 % and not charging means `low`; compute pressure `serious` caps the tier at `medium`, `critical` at `low`. Each change calls `onQualityChange`, resets the statistics, and lowers the viewer's own load: surface fills 8, 6 or 3, and in the 3D view a pixel ratio of 2, 1.5 or 1.
- **Why:** the asymmetry avoids oscillation; the thresholds are ours (28 ms is `LOOP_BUDGET_MS.lowerOne` from task 2). Compute pressure states: https://developer.mozilla.org/en-US/docs/Web/API/Compute_Pressure_API (read 2026-12-03). Battery: https://www.w3.org/TR/battery-status/ (read 2026-12-03). On the phone, loop cost stayed under 8 ms while frame rate fell during recording (FN-008), so the frame interval is the useful signal there.
- **Enforced by:** `stepQuality` and `qualityCap` in [`quality/controller.ts`](../packages/viewer/src/quality/controller.ts) (`QUALITY`); `platform/device.ts`; the quality step in `app.ts`.
- **Verified by:** property R8 (never above the cap; down only after 3 s slow, up only after 15 s fast, one level at a time). **Verified** as logic; on the phone the tier dropped from medium to low after 3 s of slow frames (FN-017). Battery and compute pressure caps are **not verified** on the phone (Chrome reported a battery; no compute pressure).
- **Derby Dozen:** Device Maintainability.

### TR-13 · The screen stays on; an unused session ends

- **Rule:** while a session runs, the viewer holds a screen wake lock and asks for it again when the page becomes visible. In AR, 60 s without a touch while the phone stays within 2 cm and 2° (or has no pose, for example face down) shows a warning with a countdown; at 90 s the session ends and the start screen says why. In the 3D view, 90 s without a touch only releases the wake lock.
- **Why:** FN-013: a session left on heated the phone to 54.8 °C on the skin while Android reported no thermal problem. Screen Wake Lock (https://www.w3.org/TR/screen-wake-lock/, read 2026-12-03): the lock is released when the page is hidden. The 60 s and 90 s values are ours.
- **Enforced by:** `stepIdle` in [`session/idle.ts`](../packages/viewer/src/session/idle.ts) (`IDLE`); `holdScreen` in `platform/device.ts`; `createCare` and the idle end in `app.ts`.
- **Verified by:** property R9; `recovery.spec.ts` (forced idle time: the warning, then the end with the note on the start screen). **Verified** on desktop. On the phone the wake lock was held during the session and released at the intro (`screenHeld` in telemetry, FN-017); the idle end on the phone is **not verified**.
- **Derby Dozen:** Device Maintainability; Comfort.

## Depth and occlusion (TR, task 8)

Depth is an optional module: an app adds `createDepthModule()` and lists `depth` in its manifest. Code lives in `packages/viewer/src/depth/` (pure: `frame.ts`, `geometry.ts`, `rules.ts`; three.js: `occlusion-pass.ts`, `module.ts`). Properties D1 to D6 are in [`depth/depth.test.ts`](../packages/viewer/src/depth/depth.test.ts); the desktop test is [`examples/hello-ar/e2e/depth.spec.ts`](../examples/hello-ar/e2e/depth.spec.ts).

### TR-14 · Real things in front hide virtual content, with a bias towards the camera

- **Rule:** when depth is fresh (at most 250 ms old), virtual content is hidden wherever the real scene is closer. Real depth is pushed back by 2 cm + 2 % of the distance, at most 6 cm, so content resting on a surface is not cut by noise. Invalid depth and depth beyond 6 m hide nothing. The reticle is never hidden.
- **Why:** SnapToReality drew content about 5 cm towards the viewer to avoid occlusion artefacts (Nuernberger et al. 2016, p. 5). ARCore's depth from motion is most accurate from 0.5 to about 5 m (https://developers.google.com/ar/develop/depth, read 2026-12-03). The 2 cm, 2 %, 6 cm and 6 m values are ours.
- **Enforced by:** `occlusionBiasM` and `DEPTH` in [`depth/rules.ts`](../packages/viewer/src/depth/rules.ts); the fragment shader in [`depth/occlusion-pass.ts`](../packages/viewer/src/depth/occlusion-pass.ts) (a depth-only full-screen pass drawn first); `depthTest: false` in `ui/reticle.ts`.
- **Verified by:** D1 (bias within [2, 6] cm, never decreasing), D4 (view geometry round trip) and window depth growing with distance; `depth.spec.ts` (an injected wall at 0.5 m hides the cube, one at 3 m does not, and without depth the cube shows). **Verified** on desktop. **Measured** on the phone: the table edge hid the cube's base seen from below (FN-019); a hand held still between the phone and the cube never entered the depth map, which read the table behind the cube in all 33 samples (FN-020). On phones without a time-of-flight sensor, occlusion is for still things.
- **Derby Dozen:** Integration of Physical & Virtual Worlds.

### TR-15 · The floor and the support never cut the content's base

- **Rule:** depth points within the band of the floor, or of the surface the content rests on while the camera is at least 5 cm above it, never hide content. The band is 1.4 × the 75th percentile of those planes' depth noise + 1 cm, between 2.5 and 12 cm, measured every 0.5 s from at least 12 depth points within 10 cm of them; until then, 5 cm. (Until FN-019 the band covered only the floor, counted points within 30 cm and reached 20 cm.)
- **Why:** depth maps are point samples, not surfaces (Du et al. 2020, p. 8): a noisy floor would bite into the bottom of everything standing on it. The floor is known exactly from its plane (TR-05), so near it the plane wins. The factor and limits are ours.
- **Enforced by:** `floorBandM` in `depth/rules.ts`; `measureBand` in [`depth/module.ts`](../packages/viewer/src/depth/module.ts); the band test in the shader.
- **Verified by:** D2 (band within [2.5, 12] cm, equal to the formula, growing with the noise). **Verified** as logic. On the phone the table top's depth noise cut the cube's base before the support plane was added (FN-019), and the base stayed whole after (FN-020, measured). Seen from below, the support band also removed the real table edge (FN-020); the camera-above condition that fixes it is **not verified** on the phone yet.
- **Derby Dozen:** Integration of Physical & Virtual Worlds.

### TR-16 · Old depth hides nothing, and queries refuse to guess

- **Rule:** depth older than 250 ms does not hide anything. Depth queries (distance, world point, normal under a screen point) refuse frames older than 800 ms and invalid points. Normals come from a ring of 8 neighbours with outliers removed in two passes (beyond 30°, then beyond 10° of the cleaner mean). Placement keeps using planes and hit-test, never raw depth.
- **Why:** occlusion in the wrong place is worse than none: it reads as a bug or an instruction (Mulloni et al. 2012, p. 2). DepthLab estimates normals on a ring neighbourhood with outlier culling (Du et al. 2020, Algorithm 1, p. 6) and warns that depth maps do not represent surfaces (p. 8). The 250 ms, 800 ms, 8 points, 30° and 10° values are ours; the second pass came from a counterexample of D5 (a steep plane with one bad neighbour gave 5.5°).
- **Enforced by:** `isFresh` in `depth/rules.ts`; `ringNormal` in [`depth/geometry.ts`](../packages/viewer/src/depth/geometry.ts); the queries of `createDepthModule`.
- **Verified by:** D3 (sampling: invalid and outside points give nothing), D5 (ring normal within 2° of a plane's normal, unit, facing the camera, also with an outlier) and D6 (freshness limits). **Verified** as logic.
- **Derby Dozen:** Integration of Physical & Virtual Worlds; Feedback.

### TR-17 · Depth runs only while something uses it

- **Rule:** depth sensing starts paused. It runs while occlusion is on and content is placed at a tier above `low` (or at any tier when the app chooses `lowTier: 'keep'`), or for 2 s after a depth query; otherwise the viewer pauses it (`pauseDepthSensing`, inside an XR frame, as Chrome requires) and stops reading it. When occlusion pauses for the tier, the line says so. The module reports `off`, `unavailable`, `waiting` (the phone must move first), `ok` or `stale`.
- **Why:** the team's phone heats by about 10 °C in the first minute of AR (FN-016, FN-017), and depth from motion is extra work for ARCore. WebXR Depth Sensing lets a page pause it (https://immersive-web.github.io/depth-sensing/, read 2026-12-03). ARCore needs motion before depth is valid (https://developers.google.com/ar/develop/depth). The 2 s value is ours.
- **Enforced by:** `depthWanted` and `depthStatus` in `depth/rules.ts`; `setDepthActive` in `platform/webxr.ts`.
- **Verified by:** the status and activity test in `depth.test.ts`. **Verified** as logic; the power saved on the phone is **not verified**.
- **Derby Dozen:** Device Maintainability.

### TR-19 · Content sits on the real surface depth sees under it

- **Rule:** while content is placed, depth is fresh and the camera looks down on the content's base, the depth module measures the real surface around the base every 500 ms. It takes the median height of depth points within 60 cm horizontally and 20 cm vertically of the base, from 12 × 16 samples across the view. It needs at least 12 such points whose heights spread no more than 4 cm (interquartile range); noisier measurements are skipped (FN-026). Depth counts from 2 s after it became fresh, and four measurements in a row within 2 cm of each other confirm a height (three until FN-028). If that height lies 3 cm or more from the base, the content moves onto it, vertically only, and the line says so; the check then waits 3 s before it may move the content again (`"Se movió 8 cm para ajustarse al lugar"`, TR-10). When the content rests on the floor, the floor memory takes the confirmed height as a floor measured by depth. Planes do not move such a floor; the person's floor and `"Buscar el suelo otra vez"` replace it. Horizontal surfaces more than 8 cm below it are reflections (TR-05).
- **Why:** on a sunlit glossy floor the platform's floor plane moved by 10 to 30 cm, both down and up, within a minute (FN-024, FN-025). Content anchored to the plane sank with it. Content anchored at the plane's first height stayed 10 cm under the real floor when the plane rose. Both times depth was hiding the cube inside the floor, so depth had the real floor. Moving the content to what depth sees also keeps occlusion consistent with the content. The thresholds are ours; that depth from motion stays right on other floors is **not verified**.
- **Enforced by:** `supportHeightM` and `stepSupportCheck` (`SUPPORT_CHECK`) in [`depth/rules.ts`](../packages/viewer/src/depth/rules.ts); the support check in `depth/module.ts`; `confirmSupport` in `app.ts`; `setDepthFloor` in `surfaces/floor.ts`.
- **Verified by:** D7 (the median ignores far points and needs 12 near ones) and D8 (three agreeing measurements, a gap starts over) in `depth.test.ts`; S16 in `levels.test.ts` (planes never move a depth floor; reflections below it); `depth.spec.ts` (an injected floor 8 cm above the base moves the cube once, then nothing; a floor 30 cm away moves nothing). **Verified** on desktop; on the phone, **not verified** yet.
- **Derby Dozen:** Integration of Physical & Virtual Worlds; Feedback.

## Marks, spaces and far placement (PL, task 9)

Phone WebXR has no persistent anchors and hit-test reaches only a few metres. These rules let apps tag places, keep the tags across sessions and reach far targets, saying how exact each one is. Code lives in `packages/viewer/src/places/` (pure: `far.ts`, `align.ts`, `marks.ts`, `space-schema.ts`; modules: `marks-module.ts`, `spaces-module.ts`). Properties are in [`places/places.test.ts`](../packages/viewer/src/places/places.test.ts); the emulated-room test is [`examples/hello-ar/e2e/marks.spec.ts`](../examples/hello-ar/e2e/marks.spec.ts).

### PL-01 · Far placement says how far and how sure, and never goes behind a wall

- **Rule:** when the manifest asks for it, a floor is known and hit-test finds nothing, the screen-centre ray is intersected with the floor, up to `farMaxM` (default 60 m). The ray must point at least 3° below the horizon. The reticle grows with distance, and the line says "Far: about 23 m ± 5 m", the error coming from a 0.5° pitch error. A point that lies, seen from the camera, behind a wall of at least 0.3 m² is refused. Where depth is available, a point is also refused when the median depth at and around it is closer than the point by more than max(0.5 m, 25 %): a wall the platform has not found as a plane (FN-030). Asking keeps depth running, and the target waits up to 1.5 s for a first depth frame; with too few depth readings (beyond depth's range) it is not refused. Far placements are anchored freely and reported with `far: true`.
- **Why:** ADR-007 needs the waterline 20 to 40 m away, beyond hit-test. At 1.4 m camera height a ray 3° down meets the floor about 27 m away, where 0.5° of pitch already moves the point by several metres, so the error must be shown, not hidden. The 3°, 0.5° and 60 m values are ours; the pitch error is **not verified** on site.
- **Enforced by:** `farHit`, `farUncertaintyM` and `farBlockedByDepth` in [`places/far.ts`](../packages/viewer/src/places/far.ts) (`FAR`); the far candidate in `app.ts`, with `seenThroughWall` from `surfaces/classify.ts` and the guard registered with `ctx.setFarGuard` by the depth module (`farCheck` in [`depth/module.ts`](../packages/viewer/src/depth/module.ts)).
- **Verified by:** F1 (on the floor and on the ray), F2 (refusals), F3 (uncertainty grows with distance) and F4 (depth refuses only when something is clearly in front); `marks.spec.ts`, "far placement never puts the target behind a wall of the room" (four directions, 4° down); `depth.spec.ts`, "the far guard" (injected walls at 2, 5.5 and 8 m for a point 6 m away). **Verified** on desktop. On the phone (FN-030) a plain wall that was not yet a plane refused far points 7.4 m behind it, and a far point 2.1 m away on the real floor was allowed. A far mark beyond hit-test is **not verified** on the phone: indoors hit-test reached 6.8 m; it is planned for the beach (roadmap task 26).
- **Derby Dozen:** Integration of Physical & Virtual Worlds; Feedback.

### PL-02 · Marks come from the bar, at the reticle; undo is always there

- **Rule:** an app defines up to 12 mark kinds (name, icon, colour). The bar's Marks level shows one button per kind: pressing one tags what the reticle points at, near or far, and says so in the line. Undo removes the last mark; Delete all asks first (UI-06). Marks are pins in their kind's colour, and the nearest 6 carry a one-line label that never takes touches. The tool shows in scanning and in the experience, not while tracking is lost (phase `session`, UI-08). At most 200 marks.
- **Why:** ADR-005: in the home, people mark hazards themselves. Marking from buttons, not by tapping the scene, keeps every control in the bar (UI-01) and lets the line name the target first. The limits are ours.
- **Enforced by:** `addMark`, `undoMark`, `clearMarks` in [`places/marks.ts`](../packages/viewer/src/places/marks.ts); `createMarksModule` in [`places/marks-module.ts`](../packages/viewer/src/places/marks-module.ts); `isPhaseVisible` (`session`) in `ui/phase.ts`.
- **Verified by:** M1 (unique ids, undo removes the last added, never more than the limit, clear leaves none); P4 with the `session` phase; `marks.spec.ts` (two marks added from the bar, one undone, each announced). **Verified** on desktop.
- **Derby Dozen:** User Interaction; Feedback.

### PL-03 · A space comes back from the same two points, checked, with its error

- **Rule:** to save a place, the person aims at two fixed points and presses "Here" for each; they must be at least 50 cm apart on the floor plane. By default the points are any two fixed corners (of a table, a tile, a door frame) on any surface: the line first says so, then names the point, the surface under the reticle and what to pick ("Point 1 · Floor: a fixed corner"). An app that knows the place may name specific points, but never a surface the person may not have (FN-022). The saved space records what each point lay on. Returning, the line says it ("Point 1: it was on Table, 79 cm up"); after point 1, a pin marks it and a ring at the saved distance (at point 2's saved height) shows where point 2 must be. Marks are saved in the frame they define (origin at the first point, x towards the second), in local storage, validated by `spaceSchema`. To return, the person aims at the same two points. When their distance differs from the saved one by more than max(8 cm, 6 %), the bar says so. Up to 20 cm it says "Casi coinciden" with the difference and offers "Usar igual" first (FN-027; 5 cm and 5 % until then). Beyond that it says the points do not match and offers only to tap again: such a pair is another pair, and using it would put every mark in the wrong place (FN-029). Returning, while the ring is on a surface, the line says whether it is the kind the point lay on ("Punto 1 · Mesa: el mismo de antes" or "Punto 1 estaba en Mesa: apunta ahí"). The level's line says what a place is for ("Guarda tus marcas para verlas otro día"): only marks are saved, not the app's content. "Guardar lugar" is always offered; with a place saved, it asks before replacing it (UI-06). A second press of "Aquí" within 700 ms is ignored (a double tap), and a second point within 10 cm of the first says "Mueve el aro al punto 2" instead of counting (FN-028). After returning, the line states the expected error at the farthest mark: e · (1 + 2r / d), with e = 2 cm per tap, or half the difference of a pair accepted with "Usar igual" when that is larger (FN-029).
- **Why:** phone WebXR keeps no anchors between sessions (ux-synthesis, limits). Two points fix position and heading on the floor plane; the distance between them is the only check the viewer can make, and the error grows with the distance from the first point. The thresholds and the 2 cm tap error are ours; FN-014 measured hit-to-plane offsets of 0 to 0.1 cm, and aiming adds more.
- **Enforced by:** `frameFromPoints`, `pairMatches`, `expectedErrorM` and `returnErrorM` in [`places/align.ts`](../packages/viewer/src/places/align.ts) (`ALIGN`); [`places/space-schema.ts`](../packages/viewer/src/places/space-schema.ts); `createSpacesModule` in [`places/spaces-module.ts`](../packages/viewer/src/places/spaces-module.ts).
- **Verified by:** A1 (exact taps bring every point back, distances kept), A2 (round trip), A3 (mismatch threshold), A4 (minimum separation), A5 (error estimate), A6 (an accepted difference never lowers the estimate); `marks.spec.ts` (a space saved from two points with the generic wording and the surfaces recorded, the page reloaded, "it was on Floor", the ring shown, a pair off by more than 20 cm refused without "Use anyway", the same two points aimed again: the mark returns within 3 cm). **Verified** on desktop. On the phone (FN-029), a place saved from two door-frame corners on the floor came back in a new AR session with a 0 cm difference, and the person saw every mark they looked for in its place; the error at the marks is **not measured**.
- **Derby Dozen:** User Interaction; Help & Documentation.

## Assets (AS, task 10)

Every model an app places comes with an `asset.json` file (ADR-024). The contract and its checks are in `packages/assets/src/` (pure: `schema.ts`, `check.ts`, `lod.ts`, `credits.ts`; browser: `loader.ts`); the Node side is the `hk` command in `tools/cli/`. Properties are in [`assets.test.ts`](../packages/assets/src/assets.test.ts) and [`cli.test.ts`](../tools/cli/src/cli.test.ts); the browser test is [`examples/hello-ar/e2e/assets.spec.ts`](../examples/hello-ar/e2e/assets.spec.ts).

### AS-01 · A model comes in at its real size, standing on its base, facing the person

- **Rule:** an asset declares its real size (`sizeM`) and uses glTF's axes: metres, +Y up, the front facing +Z, with the pivot at the centre of the base. Each GLB's bounds must match the declared size within 3 % per axis (at least 5 mm). The base must lie at y = 0 and its centre at x = z = 0, within 2 % of the size (at least 5 mm). A model exported Z-up, or in centimetres or millimetres, is named as such, with the fix. The loader never corrects a model at run time.
- **Why:** glTF 2.0, section 3.4 (metres, +Y up, front facing +Z), and Scene Viewer's "1 unit = 1 meter" (sources.md, section 8). The 3 % tolerance is ADR-004's for drawn heights; the pivot tolerance is ours.
- **Enforced by:** `checkScale` and `checkPivot` in [`check.ts`](../packages/assets/src/check.ts); `npm run hk -- assets validate`, the hook `validate-asset-on-save` and `npm run assets:check` in `verify` and CI.
- **Verified by:** AS3 (scale per axis, Z-up, units) and AS4 (pivot); `cli.test.ts` (the ghost passes; turned Z-up, it is named Z-up with the fix); `assets.spec.ts` (the ghost's hem rests on the model's origin within 2 mm). **Verified** on desktop.
- **Derby Dozen:** Integration of Physical & Virtual Worlds; Consistency & Standards.

### AS-02 · Every model says who made it and under what license

- **Rule:** an asset needs an SPDX license and an author. CC BY licenses also need the source or the attribution text. Non-commercial and no-derivatives licenses get a warning, and a no-derivatives model cannot have simplified levels. Each loaded asset gives its credit line: the license's attribution text, or "title · author · license" with the source's host. An app shows it where the person chooses the model.
- **Why:** ADR-008. CC BY requires attribution, and simplified levels are adapted material, which ND licenses forbid sharing.
- **Enforced by:** `checkLicense` in [`check.ts`](../packages/assets/src/check.ts); `buildLevels` refuses ND licenses; `creditOf` and `creditLine` in [`credits.ts`](../packages/assets/src/credits.ts); hello-ar's Settings › Model.
- **Verified by:** AS5 (license rules) and AS7 (credit line); `cli.test.ts` (no levels for CC-BY-ND-4.0); `assets.spec.ts` ("Credits: Ghost · HauntKit contributors · CC0-1.0"). **Verified** on desktop.
- **Derby Dozen:** Help & Documentation.

### AS-03 · Models stay within a phone's budget, and detail follows their size on screen

- **Rule:** more than 100,000 triangles in any level, more than 15 MB in a file, or an extension the loader does not handle are errors. More than 50,000 triangles in the most detailed level, more than 10 MB, more than 10 materials, textures above 2048 px, or more than 10,000 triangles in a single level are warnings. Levels go from most to least detailed. Each says from what share of the view's height it shows, and the last one from 0. The loader turns the shares into distances for the camera's own field of view, with 15 % hysteresis. It loads the least detailed level first and shows it at once. Geometry is Meshopt-compressed (`hk assets lod`); KTX2 textures are refused until the Studio needs them (T13).
- **Why:** Scene Viewer's model requirements (100,000 triangles recommended at most, 30,000 to 50,000 ideal, 10 materials, 2048 px, 10 MB recommended and 15 MB at most; sources.md, section 8). Engines switch detail by screen height (Unity's LOD Group). The 50,000 warning, the shares (0.25 and 0.08 by default) and the hysteresis are ours.
- **Enforced by:** `checkBudget` in [`check.ts`](../packages/assets/src/check.ts); `levelDistances` in [`lod.ts`](../packages/assets/src/lod.ts); `loadAsset` in [`loader.ts`](../packages/assets/src/loader.ts); `buildLevels` in `tools/cli/src/assets.ts`.
- **Verified by:** AS1 (order of levels), AS2 (distances give back their shares) and AS6 (budgets at their limits); `cli.test.ts` (three compressed levels, each lighter than the last); `assets.spec.ts` (three levels at the computed distances, the right level near, in between and far). **Verified** on desktop. Whether the switches are seen on the phone is **not verified** yet.
- **Derby Dozen:** Device Maintainability; Feedback.

## Crowds (CR, task 11)

### CR-01 · A crowd costs the same draw calls at any size; members keep their spacing

- **Rule:** a crowd draws one instanced mesh per mesh of its model, whatever the number of members. Its formation (`cluster`, `ring`, `line`, `grid`) keeps every two members at least the spacing apart, never holds more than asked, keeps members inside its shape, and gives the same members for the same spec. Members come in an order whose every prefix covers the whole formation.
- **Why:** each three.js object costs one draw call per mesh. Instancing draws many copies in one call (three.js `InstancedMesh`; Dudash 2007, GPU Gems 3, chapter 2; sources.md, section 8). The spread order is ours, so that a smaller crowd still looks like the formation.
- **Enforced by:** `formation` and `spreadOrder` in [`crowd/formation.ts`](../packages/viewer/src/crowd/formation.ts); `buildCrowd` in [`crowd/crowd.ts`](../packages/viewer/src/crowd/crowd.ts).
- **Verified by:** C1 to C4 in `crowd.test.ts`; `crowds.spec.ts` (16 and 120 ghosts both add 2 draw calls). **Verified** on desktop.
- **Derby Dozen:** Device Maintainability.

### CR-02 · The quality tier sets how many members show, and hiding them is announced

- **Rule:** at most 24 members and 60,000 triangles at `low`, 60 and 150,000 at `medium`, 150 and 300,000 at `high`, across all crowds. Every crowd keeps the same share of what it asked for, and at least one member. A higher tier never shows fewer members. When a lower tier hides members during the experience, the line says so once ("Menos figuras ahora, para que todo vaya fluido"); when the tier rises, they come back without an announcement.
- **Why:** ADR-002 lets the device tier drive crowd size. Nothing in silence: content the person saw does not vanish without a reason. The numbers are ours, to be checked on the phone (FN-034).
- **Enforced by:** `CROWD_BUDGET` and `crowdCounts` in [`crowd/budget.ts`](../packages/viewer/src/crowd/budget.ts); the recount and the notice in [`crowd/module.ts`](../packages/viewer/src/crowd/module.ts).
- **Verified by:** C5 in `crowd.test.ts`; `crowds.spec.ts` (120 → 60 with the notice → 24 → 120). **Verified** on desktop. **Measured** on the phone at `low` (FN-034): the group showed 24 of 120, and the frame rate was 16.8 fps without a crowd, 17.3 with the ring of 16 and 16.7 with the group.
- **Derby Dozen:** Feedback; Device Maintainability.

### CR-03 · Members move in the vertex shader, never in step; a baked animation fits its model

- **Rule:** members move without skeletons, in the vertex shader. Sway bends each member about its base: the base never moves, and the top moves by at most 4 % of the model's height (default, 0.5 Hz). A vertex animation texture plays the positions baked for one level, blending two frames. Each member has its own phase. `asset.json` lists each texture with its level, vertices, frames, fps and width; the validator checks the file's size and the level's vertex count, and the crowd refuses a texture made for another model.
- **Why:** skinning many members on the CPU costs every frame, and models made from drawings have no skeleton. Animation data in textures read by the vertex shader drives large crowds (Dudash 2007, GPU Gems 3, chapter 2). Members in step look mechanical. The amplitude, frequency and half-float format are ours.
- **Enforced by:** `swayOffset` and `crowdMaterial` in [`crowd/motion.ts`](../packages/viewer/src/crowd/motion.ts); `vatLayout`, `vatTexel`, `vatFrame` in [`assets/src/vat.ts`](../packages/assets/src/vat.ts); `checkAnimations` in `check.ts`; `loadVat`; `bakeVat` in `tools/cli/src/vat.ts`.
- **Verified by:** C6 in `crowd.test.ts`; AS8 and AS9 in `assets.test.ts`; `crowds.spec.ts` (the ring and the group change the picture between two frames, a scene without a crowd does not; members on the floor under a model on its table). **Verified** on desktop.
- **Derby Dozen:** Integration of Physical & Virtual Worlds; Device Maintainability.

## Drawing to 3D (DW, task 12)

### DW-01 · The drawing is found on uneven paper, and only the drawing

- **Rule:** ink is what is darker than the local paper colour (the brightest value within 1/12 of the image) by more than Otsu's threshold, at least 30 of 255. Lines are closed over gaps of about 4 px. The drawing is everything the photo's edge cannot reach, so a closed outline gives a solid shape. Only the largest piece is kept. A cut-out with transparency uses its alpha.
- **Why:** a sheet in a photo darkens from one side to the other, and a fixed threshold would take the shadow for ink. Otsu (1979) picks the threshold that best separates two classes. Children draw outlines as often as fills. The window and the closing radius are ours.
- **Enforced by:** `segmentDrawing` in [`drawing/src/segment.ts`](../packages/drawing/src/segment.ts).
- **Verified by:** DW1 in `drawing.test.ts` (random ellipses, outlined or filled, under a 45-level shadow: IoU > 0.9; a stray dot left out; alpha used); `drawing.spec.ts` (a figure on a shaded sheet). **Verified** on desktop; on the phone, **not verified** yet.
- **Derby Dozen:** Integration of Physical & Virtual Worlds.

### DW-02 · Each part is about as thick as it is wide; the person may set the thickness

- **Rule:** the silhouette is inflated by solving ∇²u = −1 inside it (u = 0 outside) and taking h = √(2u): a strip of width W gets a half circle of radius W / 2. With one view the person sets the real height, and the thickness from 30 to 150 % of the round one (ADR-004).
- **Why:** one view cannot give depth, so a prior is needed; round cross-sections are the usual one (Teddy, Igarashi et al. 1999; Ink-and-Ray, Sýkora et al. 2014; Monster Mash, Dvorožňák et al. 2020). ADR-004 asks for the height always, and for the thickness when there is one view.
- **Enforced by:** `inflate` in [`drawing/src/inflate.ts`](../packages/drawing/src/inflate.ts); the sliders of hello-ar's drawing page.
- **Verified by:** DW4 (a body 20 cells wide is more than 3 times thicker than an arm 4 cells wide; the arm's half-thickness is between 1.8 and 2.6 cells); `drawing.spec.ts` (150 % gives 1.5 times the thickness). **Verified** on desktop.
- **Derby Dozen:** User Interaction.

### DW-03 · A drawn model follows the asset contract by construction, at every level

- **Rule:** the model is closed: a front, a back, and a wall along the outline. It is at the declared height exactly, its base's centre at the origin, the drawing facing +Z (AS-01). Its main level stays within 50,000 triangles. A lighter level for crowds has the same width, height and depth. The same photo gives the same model.
- **Why:** the rest of the kit (placement, crowds, the validator) relies on the contract (ADR-024). Closed meshes shade and occlude correctly.
- **Enforced by:** `buildMesh` in [`drawing/src/mesh.ts`](../packages/drawing/src/mesh.ts); `drawingToModel` in `drawing.ts`.
- **Verified by:** DW2 (every welded edge in two triangles), DW3 (the validator's `checkScale` and `checkPivot` find nothing at any level), DW5; `drawing.spec.ts` (a 30 cm model stands 30 cm tall in the 3D view). **Verified** on desktop.
- **Derby Dozen:** Device Maintainability.

### DW-04 · The colours are the person's drawing; the back keeps them without the face

- **Rule:** the front shows the photo of the drawing, with its colours spread past the outline so no paper shows at the edges. The back shows the same photo blurred (5 % of its size) after its lines take the fill colour around them, so it keeps the colours but not the eyes or the lines (FN-035). The sides read the drawing 1.5 cells inside the outline. One atlas of at most 1024 × 512 px.
- **Why:** ADR-003 keeps the child's drawing recognisable: colours come from the drawing, never from a model's guess. A face on the back would be wrong for most figures. The numbers are ours (the first screenshots had paper-coloured stripes on the sides).
- **Enforced by:** `drawingAtlas` and `blur` in [`drawing/src/texture.ts`](../packages/drawing/src/texture.ts); the UVs of `buildMesh`.
- **Verified by:** `drawing.test.ts` (the front surface uses the left half of the atlas; the middle of the texture is the drawing's green; a yellow face crossed by black lines keeps a yellow back). **Verified** on desktop. **Verified** on the phone: a child's cat recognisable from the front (FN-035); the back fix is **not verified** on the phone.
- **Derby Dozen:** Integration of Physical & Virtual Worlds.

### DW-05 · Every problem the person can fix is named, before AR

- **Rule:** the drawing page names, in one line with what to do: no drawing found, the drawing touching the photo's edge, a drawing too small, faint lines, an unreadable photo, storage that refused it. "Verlo en AR" stays disabled until there is a model. The page is reached from the start screen, before AR, so the camera app never ends a session; its link keeps the chosen language.
- **Why:** nothing in silence; a photo the app cannot use must say why. On Android, opening the camera or the file picker takes Chrome out of the AR session.
- **Enforced by:** `drawingProblems` in `drawing.ts`; [`examples/hello-ar/src/drawing-page.ts`](../examples/hello-ar/src/drawing-page.ts); `links` in the manifest and the start screen.
- **Verified by:** `drawing.test.ts` (blank paper, a cut-off drawing); `drawing.spec.ts` (blank paper named, AR disabled; the link from the start screen keeps Spanish). **Verified** on desktop.
- **Derby Dozen:** Feedback; Help & Documentation.

### DW-06 · More drawings make the shape truer, each asked with its reason; the result is an asset

- **Rule:** the Studio takes from 2 to 4 drawings: front, side (the subject facing right), and top or back as the subject's class asks (ADR-004). It asks the next view by `nextView`, with a one-line reason, never more than 4, and never the back for shape. Each drawing is scaled to the subject's height. The front's inflation is fitted to the side at every height, and a top drawing cuts it. Each face takes its colours from the view it faces. `hk drawing build` writes a validated asset folder: two Meshopt-compressed levels, optionally a crowd motion. With one view it requires the thickness, and an unacceptable license writes nothing.
- **Why:** ADR-004's geometry. Two orthogonal views halve the error of the worst axis; the visual hull of two views is 27 % too large for a sphere (Laurentini 1994), and fitting the front's round profile to the side avoids that. The asset contract (ADR-024) lets everything downstream use the result.
- **Enforced by:** `VIEW_STANDARD`, `nextView`, `sizesToAsk` in [`drawing/src/views.ts`](../packages/drawing/src/views.ts); `hullField` and `surfaceNets` in [`drawing/src/hull.ts`](../packages/drawing/src/hull.ts); `drawingFromViews` in `multiview.ts`; `buildDrawingAsset` in `tools/cli/src/drawing.ts`.
- **Verified by:** `hull.test.ts` (a front circle and a side circle give a sphere within 6 % of its volume; the side sets the thickness; a top view cuts it; closed meshes for random ellipses; the view standard's limits); `drawing.test.ts` (width from the front, depth from the side, the contract's checks); `cli.test.ts` (a front and a side PNG become a validated asset with a `shamble` loop; one view without a thickness is refused; a phone's orientation tag is applied). **Verified** on desktop.
- **Derby Dozen:** Device Maintainability; Help & Documentation.

### DW-07 · Kiro interprets and reviews; outline scores and a person decide

- **Rule:** in the Studio, Kiro's `asset-artist` agent reads the drawings and writes `interpretation.json`: the subject's class, which file is which view, a suggested height with its reason, flat parts, and the next drawing worth asking for. The Studio renders the model from the front, the side, the back, the top and three-quarters, without a GPU. It scores each view's outline against its drawing (intersection over union). The agent writes `review.json`: findings per view and a verdict. A view below 0.85 is an error and below 0.92 a warning. A verdict of "looks right" cannot list an error. Only the person approves, after the review page, and an approval cannot pass a failing score. Both files are checked by their schemas on save.
- **Why:** ADR-003. Language models see and judge well but cannot be checked on geometry. So geometry comes from deterministic code, judgement from Kiro, and the decision from a deterministic gate and a person. The thresholds are ours.
- **Enforced by:** `interpretationSchema`, `reviewSchema`, `studioProblems` in [`drawing/src/studio.ts`](../packages/drawing/src/studio.ts); `renderView`, `silhouetteIoU` in `render.ts`; `runStudio` and `checkStudioFiles` in `tools/cli/src/`; the `asset-artist` agent; the `validate-studio-on-save` hook.
- **Verified by:** `studio.test.ts` (outlines at IoU > 0.9 for a front and a side; another drawing scores below 0.85; the gates; the schema); `cli.test.ts` (a Studio folder gives the asset, five renders, `report.json` and a page "Not approved yet"; an approval past a failing score is refused). **Verified** on desktop, and on a real drawing: the child's cat from FN-035 scored 0.958 on the front.
- **Derby Dozen:** Help & Documentation; Feedback.

### DW-08 · A drawn model's rig comes from its own outline; the walk is baked for crowds

- **Rule:** bones come from the model's front silhouette, at its most detailed level:
  - **legs** where the rows from the base split in two, over at least 6 % of the height;
  - **arms** where a band of rows is 1.5 times as wide as the torso below and the neck above;
  - **always** hips and a spine.

  Blender, headless and with factory settings, weights the mesh with heat, or by distance where heat leaves more than 2 % unweighted. It keys a looping `walk` or `zombie` cycle and writes every frame. The kit stores the frames as a vertex animation texture in each mesh's own frame, which is what the crowd shader reads. Without Blender, the command says where to get it, and code-written motions remain.

- **Why:** drawings differ, so a fixed skeleton would not fit them (ADR-030). Blender's automatic weights follow Baran and Popović (2007). Crowds play textures, not skeletons (ADR-027). The thresholds are ours, from a child's cat with a huge head.
- **Enforced by:** `rigBones` and `weldPositions` in [`drawing/src/rig.ts`](../packages/drawing/src/rig.ts); [`tools/cli/blender/rig_walk.py`](../tools/cli/blender/rig_walk.py); `animateDrawing` in `tools/cli/src/animate.ts`.
- **Verified by:**
  - `rig.test.ts`: a figure gets hips, a spine, legs on the correct sides and arms at shoulder height; a blob gets hips and a spine only; welding keeps positions.
  - `cli.test.ts` (runs where Blender is found): a figure walks; its feet travel more than 5 cm; the loop's seam is less than half that; nothing sinks below the floor.
  - **Measured** on the FN-035 cat (`zombie`): legs found, heat weights, 1,244 vertices × 24 frames in 6.8 s; the feet travel 8.1 cm, the seam is 4.6 cm, the lowest point is 2.4 cm above the floor.
- **Derby Dozen:** Integration of Physical & Virtual Worlds; Device Maintainability.

## Planned

Proposals that become rules when their task adds the enforcement and the test:

- **Safety in physical spaces (tasks 20 to 26, prefix `SF-`):** no instructions to walk backwards; no AR while crossing a street; street mode by stops (ADR-006); drills described as practice aids. Source: Rovira et al. (2020), p. 10 (participants looked at the screen 86 ± 7.8 % of the time).
