# Requirements: AR interface system (Task 5)

## Introduction

In handheld AR the screen is the scene. Task 5 builds the interface every HauntKit app inherits:

- a bottom contextual bar whose levels replace each other;
- confirmations as a level of that bar;
- one-line notices;
- gesture hints;
- edge indicators for content off screen;
- phases that keep app controls out of scanning and recovery.

It also starts `skeleton/docs/design-rules.md`, where each rule has an ID, a source, how the code enforces it and how it is verified.

## Glossary

- **Bar**: the bottom strip within thumb reach. It shows the root level (the app's buttons) or one open level.
- **Level**: a set of items with a title, breadcrumbs, a fixed back control and one line of legend. Opening a level replaces what was shown; back restores it.
- **Item**: button, toggle, options, slider, submenu, text or node (an element the app supplies).
- **Phase**: when a root button is shown: `experience` (default), `scanning` or `always`.
- **Edge indicator**: an arrow at the screen edge pointing to a target that is off screen.

## Requirements

### 1. Levels

1.1 WHEN a level opens THE bar SHALL replace the previous row with that level's items and show breadcrumbs, a back control in a fixed position, and one line of legend.
1.2 WHEN back is pressed THE bar SHALL call the level's `onBack` first; IF it returns true THEN the level stays (the level handled it, for example by cancelling a tool), ELSE the previous level returns.
1.3 A submenu item SHALL show its current value in its label and open a child level.
1.4 A level opened as a root SHALL start its own breadcrumbs.
1.5 A level without back (`noBack`) SHALL close only by choosing an option or by the viewer.
1.6 THE bar SHALL be one row, horizontally scrollable, with a fade on the edge that hides more items; buttons SHALL NOT shrink.

### 2. Confirmations

2.1 `confirm()` SHALL open a level with the question as title, one line saying what is lost, Cancel first and the destructive action last in the danger colour.
2.2 THE confirmation SHALL resolve exactly once: true for the action, false for Cancel, back, another level replacing it, or the session ending.
2.3 WHILE a level or a confirmation is open THE viewer SHALL NOT place content on a tap (capture).
2.4 Only irreversible actions SHALL be confirmed (exit with placed content, reset with content, delete all).

### 3. Notices and hints

3.1 WHEN a level is open, a notice SHALL replace its legend for its duration and then restore it; repaints SHALL NOT overwrite it.
3.2 WITHOUT a level, a notice SHALL be one line in the flow above the bar, never a floating bubble.
3.3 A gesture hint SHALL be one line with an icon above the bar and SHALL hide while a level is open.

### 4. Phases

4.1 WHILE scanning THE bar SHALL show only buttons with phase `scanning` or `always`.
4.2 WHILE tracking is lost THE bar SHALL hide app levels and app buttons, and elements marked as app HUD.

### 5. Edge indicators

5.1 WHEN a registered target is off screen or behind the viewer THE viewer SHALL show an arrow on the screen edge, inside the safe area, pointing towards it, with an optional label.
5.2 WHEN the target is on screen THE indicator SHALL be hidden.

### 6. Accessibility and touch

6.1 Every control SHALL be at least 44 × 44 CSS px, show an icon and text, and expose an accessible name; state SHALL never be shown by colour alone (`aria-pressed`, `aria-checked`).
6.2 Motion SHALL respect `prefers-reduced-motion`.
6.3 Touches on any bar element SHALL NOT place content (`beforexrselect` and the control guard).

### 7. Measured layout

7.1 At 360 to 412 px wide, in English and Spanish, the root bar SHALL be one row, a level with legend SHALL stay within 20 % of the viewport height, and no text line SHALL overflow its container.

### 8. Pinned viewer settings and the camera dimmer (UI-11, ADR-022)

8.1 THE bar SHALL offer pinned controls: viewer settings that act with one tap, at the right end of the row, outside its scroll, visible at the root and in levels. Their label SHALL show the current value.
8.2 THE viewer SHALL offer a camera dimmer as a pinned control. Each tap SHALL step through full brightness and the manifest's dim levels (default 35 % and 65 % of the camera hidden, at most 70 %), then back to full. The manifest SHALL be able to remove it (`dimmer: false`).
8.3 THE dimmer SHALL darken only the camera image, never the virtual content, and SHALL draw nothing when off.
8.4 THE room SHALL be shown in full while scanning, while tracking is lost and in the 3D view; the person's chosen level SHALL return when the experience resumes.

### 9. Orientation (UI-13, ADR-026)

9.1 THE manifest SHALL accept `orientation`: `portrait` (default), `landscape` or `any`.
9.2 WHEN a handheld device is held against the app's orientation on the start screen THE viewer SHALL say which way to turn it, mention auto-rotate, and keep the start button disabled until the screen has the right shape. A desktop window SHALL never be asked to turn.
9.3 WHEN a phone is turned against the app during the 3D view THE line SHALL show one warning until it is turned back.
9.4 WHEN a `landscape` or `any` app runs on a screen wider than tall THE bar SHALL stand as a column on the side edge of the gear's hand, at most 40 % of the width, with the gear at the bottom corner and the line along the bottom of the scene. Arrows and labels SHALL keep out of it.

## Correctness properties

- P1 After any sequence of open/back/close operations, the stack never contains duplicates of an id, and `back` from depth n leads to depth n − 1 (or n if `onBack` handled it).
- P2 A confirmation resolves exactly once, whatever happens to the stack afterwards.
- P3 Breadcrumbs are the titles of the stack from the last root level to the top.
- P4 Phase visibility: a button is visible iff its phase matches the stage (or is `always`) and tracking is not lost.
- P6 Dimmer: the drawn alpha is in [0, 0.7], and 0 outside the experience, without a pose or without a camera; one tap is one step, and the steps return to off.
- P7 Orientation: a turn is asked only of a handheld device held against the app, and turning as asked ends it; the side column appears only on a landscape screen of an app that allows landscape.
- P5 Edge indicator geometry: for any off-screen point, the arrow lies on the inner rectangle's border and points in the direction of the target's projection.
