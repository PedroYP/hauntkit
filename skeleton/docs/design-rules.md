# Design rules

Normative rules for the interface of every app built on HauntKit. The viewer applies them by default, so an app that uses `ctx.ui` follows them without extra work.

Each rule has:

- **ID**: stable. A retired rule keeps its number and is marked retired.
- **Rule**: what must hold, in testable terms.
- **Why**: the source (paper with DOI and page, standard or platform guideline with URL, or one of our field notes). Where a number is our own design choice, the rule says so.
- **Enforced by**: the code that makes the rule hold.
- **Verified by**: the test or measurement that checks it, with its status: **verified** (an automated test or a session we ran), **measured** (with the number) or **not verified**.
- **Derby Dozen**: the heuristic of the Derby Dozen checklist the rule belongs to (Derby, Aros, Chaparro 2025, https://doi.org/10.3389/frvir.2025.1700915; the 11 categories of the 2022 checklist on p. 2, plus Privacy, added on p. 3). The evaluation in task 30 uses these categories.

Prefixes: `UI-` interface, `TR-` surfaces, tracking and recovery (from task 6), `SF-` safety in physical spaces (from task 20). Sources are annotated in [docs/logbook/sources.md](../../docs/logbook/sources.md); field notes (`FN-NNN`) are in [docs/logbook/field-notes.md](../../docs/logbook/field-notes.md).

To add a rule: give it the next free ID, a source, the code that enforces it and a test that verifies it. A rule without a verification is a proposal, not a rule; list it under [Planned](#planned).

## Summary

| ID    | Rule                                                        | Verified by                                    |
| ----- | ----------------------------------------------------------- | ---------------------------------------------- |
| UI-01 | The bottom bar is the only control surface                  | `layout.spec.ts`                               |
| UI-02 | Levels replace each other; back is always in the same place | P1, P3 in `ui-logic.test.ts`; `layout.spec.ts` |
| UI-03 | One row that scrolls; items never wrap or shrink            | `layout.spec.ts`                               |
| UI-04 | Every text fits one line within its length budget           | `i18n:check`; `layout.spec.ts`                 |
| UI-05 | Notices and status are one line in the flow                 | `layout.spec.ts`                               |
| UI-06 | Confirm only what cannot be undone                          | P2 in `ui-logic.test.ts`; `layout.spec.ts`     |
| UI-07 | Targets of 44 × 44 px with a name; state not by colour      | `config.test.ts`; `layout.spec.ts`             |
| UI-08 | Without tracking, app controls step aside                   | P4 in `ui-logic.test.ts`                       |
| UI-09 | Content out of view gets an arrow on the screen edge        | P5 in `ui-logic.test.ts`; `layout.spec.ts`     |
| UI-10 | A touch on a control never places content                   | P2 and guard test in `placement.test.ts`       |
| TR-01 | A surface is used only once stable, and forgotten when gone | S1, S2 in `surfaces.test.ts`                   |
| TR-02 | Surface geometry changes only beyond a threshold            | S3, S4 in `surfaces.test.ts`                   |
| TR-03 | Surfaces are shown with their type and their doubt          | S5; `surfaces.spec.ts`                         |
| TR-04 | The person's correction outranks detection                  | S4, S5, S7; `surfaces.spec.ts`                 |
| TR-05 | Reflections and impossible floors are ignored               | S5, S6, S7 in `surfaces.test.ts`               |
| TR-06 | The candidate survives short dropouts; no reticle shake     | S8, S9 in `surfaces.test.ts`                   |
| TR-07 | Content sits at the surface's height                        | S10; `surfaces.spec.ts`                        |

Test files: [`packages/viewer/src/ui/ui-logic.test.ts`](../packages/viewer/src/ui/ui-logic.test.ts), [`packages/viewer/src/placement.test.ts`](../packages/viewer/src/placement.test.ts), [`packages/viewer/src/config.test.ts`](../packages/viewer/src/config.test.ts), [`examples/hello-ar/e2e/layout.spec.ts`](../examples/hello-ar/e2e/layout.spec.ts), [`examples/hello-ar/e2e/stages.spec.ts`](../examples/hello-ar/e2e/stages.spec.ts). The layout tests run in Edge through Playwright at 360 × 780, 393 × 852 and 412 × 915 CSS px, in English and Spanish.

## Interface (UI)

### UI-01 · The bottom bar is the only control surface

- **Rule:** during scanning and the experience, every control lives in the bar at the bottom of the screen. Apps add controls through `ctx.ui` (`button`, `menu`, `confirm`), never as floating elements over the scene. The root row is a single row at most 56 px tall.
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

- **Rule:** the root row and each level row are one horizontal row. Items keep their size; extra items scroll, and a fade on the edge shows that more items exist. With a level open, the whole dock (line, breadcrumbs and row) takes at most 20 % of the viewport height.
- **Why:** a fixed dock height keeps the scene area still while people use the controls. The 20 % budget is our design choice, not a number from a paper; it leaves at least 80 % of the screen to the scene.
- **Enforced by:** `.hk-row` in `viewer.css` (`flex: 0 0 auto` on items, `overflow-x: auto`, `mask-image` fades) and `updateFades` in `ui/bar.ts`.
- **Verified by:** `layout.spec.ts`: no row wraps, and dock height / viewport height ≤ 0.2 with the hello-ar settings level open (three items, one of them a slider). **Verified** on desktop. **Measured** on the phone: at most 17 % with a level open (FN-010).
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

- **Rule:** while tracking is lost, the bar hides app buttons, app levels and elements marked `.hk-app-hud`. Exit and the viewer's own recovery level stay. During scanning, only buttons with phase `scanning` or `always` are shown; app buttons default to phase `experience`.
- **Why:** Mulloni et al. (2012), p. 2: participants read tracking-induced misplacement of AR arrows as intentional instructions. While the position of content is unknown, controls that act on it mislead.
- **Enforced by:** `isPhaseVisible` in [`ui/phase.ts`](../packages/viewer/src/ui/phase.ts); `paint` in `ui/bar.ts` hides levels not marked `viewer`; `body[data-tracking='lost'] .hk-app-hud` in `viewer.css`.
- **Verified by:** property P4 in `ui-logic.test.ts`. **Verified** as logic; behaviour on the phone during a real loss is **not verified** yet (task 7 adds forced-loss sessions).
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

## Surfaces and tracking (TR)

Phone WebXR reports planes and hit-test results without labels. These rules turn them into surfaces people can see, trust and correct. Code lives in `packages/viewer/src/surfaces/` (pure) and `ui/surface-overlay.ts`, `ui/surface-chips.ts` (drawing). Properties S1 to S10 are in [`surfaces/surfaces.test.ts`](../packages/viewer/src/surfaces/surfaces.test.ts); the emulated room test is [`examples/hello-ar/e2e/surfaces.spec.ts`](../examples/hello-ar/e2e/surfaces.spec.ts).

### TR-01 · A surface is used only once stable, and forgotten when gone

- **Rule:** a surface is drawn, classified and used for snapping only after at least 5 updates and 1 s. A surface unseen for 2 s is forgotten, unless content rests on it or the person corrected it.
- **Why:** Nuernberger et al. (2016), p. 3: constraints were used only after being seen in at least five frames and removed after one second unseen, unless in use. The 1 s minimum age and the 2 s timeout are our adaptation to phones, where planes drop out for longer (not verified by a source).
- **Enforced by:** `trackSurfaces` in [`surfaces/tracker.ts`](../packages/viewer/src/surfaces/tracker.ts) (`STABLE_MIN_UPDATES`, `STABLE_MIN_AGE_MS`, `FORGET_AFTER_MS`).
- **Verified by:** properties S1 and S2 (random schedules of observations). **Verified.**
- **Derby Dozen:** Integration of Physical & Virtual Worlds.

### TR-02 · Surface geometry changes only beyond a threshold

- **Rule:** the geometry the viewer uses for a surface changes only when the platform's report moves more than 1 cm, tilts more than 1.5° or grows more than 2 cm. When the platform renames a plane with matching geometry, the surface keeps its key, its stability and the person's correction.
- **Why:** jittering heights and outlines make chips and content shake, and a correction that disappears when the platform merges planes teaches people that correcting is useless. The thresholds are ours (not verified by a source).
- **Enforced by:** `differsBeyondHysteresis` and `sameGeometry` in `surfaces/tracker.ts`.
- **Verified by:** properties S3 and S4. **Verified.**
- **Derby Dozen:** Integration of Physical & Virtual Worlds; Consistency & Standards.

### TR-03 · Surfaces are shown with their type and their doubt

- **Rule:** while scanning, the stable surfaces the content can be placed on are drawn faintly in their type's colour (at most 8, nearest first), and surfaces get a one-line chip: "Floor", "Table · 74 cm", "Wall", "Side". Without a known floor, a horizontal surface that is not a floor is shown as "Table?", and the chip is dashed. With a known floor, a surface 8 to 25 cm above it is "Floor?", not a table. At most 6 chips show, nearest first; a chip that would overlap a nearer one is skipped. When a surface's centre is out of view, its chip moves to a visible point of the surface, never under the reticle, and always fully on screen. Chips are labels, not controls.
- **Why:** Nuernberger et al. (2016), p. 3 and pp. 8–9: showing which structure content will snap to, and snapping to it, cut the time to position content from 11.36 s to 4.45 s. Showing doubt is our rule: a guess presented as a fact is the silent error Mulloni et al. (2012, p. 2) describe.
- **Enforced by:** `classifySurfaces` in [`surfaces/classify.ts`](../packages/viewer/src/surfaces/classify.ts) (floor: at least 1.0 m below the highest camera point, or at least 1.2 m² and 0.3 m below it; wall ≥ 0.3 m²; no chip under 0.15 m²); [`ui/surface-overlay.ts`](../packages/viewer/src/ui/surface-overlay.ts) with `MAX_SURFACE_FILLS` in `app.ts`; [`ui/surface-chips.ts`](../packages/viewer/src/ui/surface-chips.ts) (`MAX_CHIPS`, overlap check, `pointer-events: none`).
- **Verified by:** property S5; `surfaces.spec.ts` (chips shown in the emulated room, at most 6, none after placement). **Verified** on desktop; on the phone, see the T06 field note.
- **Derby Dozen:** Feedback; Integration of Physical & Virtual Worlds.

### TR-04 · The person's correction outranks detection

- **Rule:** while scanning, the bar names the surface under the reticle; pressing it opens a level to mark it as floor, table, wall or not a surface. The answer outranks every detection rule, is announced with a notice, and keeps the surface from being forgotten. A floor marked by the person is never changed by detection.
- **Why:** Nielsen's heuristic 3 (user control and freedom), https://www.nngroup.com/articles/ten-usability-heuristics/. Phones give no semantic labels, so the person is the only reliable source (ADR-005 applies the same idea to hazards).
- **Enforced by:** `correctSurfaceKind` in [`surfaces/system.ts`](../packages/viewer/src/surfaces/system.ts); `setUserFloor` in [`surfaces/floor.ts`](../packages/viewer/src/surfaces/floor.ts); the `hk-surface` bar button in `app.ts`.
- **Verified by:** properties S4, S5 and S7; `surfaces.spec.ts` (correction through the bar, notice, user floor). **Verified.**
- **Derby Dozen:** User Interaction.

### TR-05 · Reflections and impossible floors are ignored

- **Rule:** a horizontal surface is ignored when at least 60 % of it lies under planes of at least 1.0 m² that are at least 12 cm above it (measured on a 5 cm grid), when it is more than 2.2 m below the highest camera point, or when it is more than 8 cm below a floor the person marked. The floor memory lowers only with at least 0.5 m². It rises only when no surface holds the current floor (within 8 cm) and a surface of at least 1.0 m² has stayed above it for 10 s. A large low table can pass the floor height rule (FN-012), so a held floor never gives way to it.
- **Why:** glossy floors can make the platform report a mirror image of the room below the real floor; a wrong floor would make every height wrong. The thresholds are ours and **not verified** on site yet.
- **Enforced by:** `classifySurfaces` (`REFLECTION`, `FLOOR_RULES`) and `updateFloor` (`FLOOR_MEMORY`).
- **Verified by:** properties S5, S6 and S7. **Verified** as logic; on a glossy floor, **not verified**.
- **Derby Dozen:** Integration of Physical & Virtual Worlds.

### TR-06 · The candidate survives short dropouts and the reticle does not shake

- **Rule:** a hit-test candidate stays for 300 ms after the last hit, and a tap in that time still places content at that pose. The reticle's position is smoothed with a 1€ filter, which never overshoots.
- **Why:** FN-006: on the phone the candidate came and went 14 times in about 130 s because hit-test results drop for one or two frames. The 1€ filter (Casiez, Roussel, Vogel 2012, CHI '12, pp. 2527–2530, https://doi.org/10.1145/2207676.2208639) smooths slow movement without lagging fast movement. The grace period and the filter parameters are ours.
- **Enforced by:** `graceCandidate` in [`surfaces/candidate.ts`](../packages/viewer/src/surfaces/candidate.ts); [`filters/one-euro.ts`](../packages/viewer/src/filters/one-euro.ts); `placeFree` in `platform/webxr.ts` (anchors at the target pose when no live hit is near it).
- **Verified by:** properties S8 and S9. **Verified** as logic; candidate changes per minute on the phone: see the T06 field note.
- **Derby Dozen:** Feedback.

### TR-07 · Content sits at the surface's height

- **Rule:** a horizontal candidate that lies on a stable surface within 5 cm of its height is moved onto it, changing only the height. The anchor stays on the hit, so it can follow the plane, and the content is offset inside it. The placement reports the surface type (`floor`, `table`, `wall`).
- **Why:** content floating above or sinking into a table is the first thing people notice. Snapping to visible structure is the core of SnapToReality (Nuernberger et al. 2016, pp. 8–9). The 5 cm limit is ours.
- **Enforced by:** `snapCandidate` in `surfaces/candidate.ts`; `onPlace` in `app.ts` (`localOffset`).
- **Verified by:** property S10; `surfaces.spec.ts` (placement on the floor reports `floor` and a snap of at most 5 cm). **Verified** on desktop; the hit-to-plane offset on the phone: see the T06 field note.
- **Derby Dozen:** Integration of Physical & Virtual Worlds.

## Planned

Proposals that become rules when their task adds the enforcement and the test:

- **Tracking and recovery (tasks 7 and 8, prefix `TR-`):** a recovery strip with cause and action after 0.9 s of loss; nothing moves in silence (a correction above 5 cm is announced with its size); never draw content without a pose. Sources: Mulloni et al. (2012), p. 3; Scargill et al. (2022), pp. 2 and 4.
- **Safety in physical spaces (tasks 20 to 26, prefix `SF-`):** no instructions to walk backwards; no AR while crossing a street; street mode by stops (ADR-006); drills described as practice aids. Source: Rovira et al. (2020), p. 10 (participants looked at the screen 86 ± 7.8 % of the time).
