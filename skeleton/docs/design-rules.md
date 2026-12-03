# Design rules

Normative rules for the interface of every app built on HauntKit. The viewer applies them by default, so an app that uses `ctx.ui` follows them without extra work.

Each rule has:

- **ID**: stable. A retired rule keeps its number and is marked retired.
- **Rule**: what must hold, in testable terms.
- **Why**: the source (paper with DOI and page, standard or platform guideline with URL, or one of our field notes). Where a number is our own design choice, the rule says so.
- **Enforced by**: the code that makes the rule hold.
- **Verified by**: the test or measurement that checks it, with its status: **verified** (an automated test or a session we ran), **measured** (with the number) or **not verified**.
- **Derby Dozen**: the heuristic of the Derby Dozen checklist the rule belongs to (Derby, Aros, Chaparro 2025, https://doi.org/10.3389/frvir.2025.1700915; the 11 categories of the 2022 checklist on p. 2, plus Privacy, added on p. 3). The evaluation in task 30 uses these categories.

Prefixes: `UI-` interface, `TR-` tracking and recovery (from task 7), `SF-` safety in physical spaces (from task 20). Sources are annotated in [docs/logbook/sources.md](../../docs/logbook/sources.md); field notes (`FN-NNN`) are in [docs/logbook/field-notes.md](../../docs/logbook/field-notes.md).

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

## Planned

Proposals that become rules when their task adds the enforcement and the test:

- **Tracking and recovery (tasks 6 to 8, prefix `TR-`):** surfaces shown with their doubt ("Table?") and corrected by a tap; a recovery strip with cause and action after 0.9 s of loss; nothing moves in silence (a correction above 5 cm is announced with its size); never draw content without a pose. Sources: Nuernberger et al. (2016), p. 3; Mulloni et al. (2012), p. 3; Scargill et al. (2022), pp. 2 and 4.
- **Safety in physical spaces (tasks 20 to 26, prefix `SF-`):** no instructions to walk backwards; no AR while crossing a street; street mode by stops (ADR-006); drills described as practice aids. Source: Rovira et al. (2020), p. 10 (participants looked at the screen 86 ± 7.8 % of the time).
