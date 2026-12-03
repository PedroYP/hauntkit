# ADR-015: One bottom bar whose levels replace each other, with confirmations as levels

## Status

Accepted. 2026-12-02. Task: T05.

## Context

In handheld AR the screen is the scene. Every panel drawn over it hides part of the room the person is trying to work in, and one hand holds the phone while the thumb does the work. Jibon et al. (2025, p. 5) found that none of 52 commercial handheld AR apps optimised the interface for one-handed use, and only 6 gave clear feedback for interactions or tracking events. Apps built on HauntKit will add settings, tools and confirmations, and each app would otherwise invent its own panels.

Two observations from our own sessions shaped the options:

- In the first recorded session the cube left the view with no hint of where it went (FN-008).
- A tap on an on-screen control can also reach the AR scene as a WebXR select (WebXR DOM Overlays, section 2.1).

## Options

1. **Floating panels and modal dialogs** (the usual web pattern). Familiar, but each one covers the scene, they stack, and a modal over a live camera view blocks the room while it waits.
2. **A bottom sheet that slides up.** Good for long settings, but it takes a large and variable part of the screen and invites content that needs scrolling in two directions.
3. **One bottom bar whose levels replace each other.** Root buttons in one scrollable row; opening a level (settings, a tool, a confirmation) replaces the row and shows breadcrumbs, a back control that never moves, and one line of legend. Confirmations are levels too: Cancel first, the action last in the danger colour.

## Decision

Option 3. It keeps the dock at a fixed height within thumb reach (measured on the phone: 56 px at rest, at most 148 px with a level open, 17 % of the screen; FN-010). People always know where they are from the breadcrumbs and how to go back. Apps get the pattern for free through `ctx.ui`, so they cannot drift into their own panels. Confirming only irreversible actions keeps confirmations meaningful.

## Consequences

- Rules UI-01 to UI-10 in `skeleton/docs/design-rules.md` describe the pattern, with the code that enforces each rule and its test.
- Long content (lesson text, a list of marks) needs another home than the bar. The lessons module (T27) and marks (T9) will use the line, levels with pagination, or world-anchored panels, and must not add floating DOM panels.
- Labels must be short: on the phone, three root buttons in Spanish needed 385 px in a 377 px row until the Spanish reset label was shortened (FN-010). The length budgets (ADR-011) and the phone layout measurement catch this.
- The pattern is wrong if people do not find items that scroll out of the row, or keep missing the back control. The user tests in T30 (HARUS, Derby Dozen) check both.

## Sources

- Jibon, Truong, Milky, Drysdale, Woodward (2025), https://doi.org/10.1145/3756884.3766012, p. 5.
- W3C WebXR DOM Overlays Module Level 1, section 2.1: https://www.w3.org/TR/webxr-dom-overlays-1/, read 2026-12-02.
- Nielsen's heuristics 3, 5 and 6: https://www.nngroup.com/articles/ten-usability-heuristics/
- Field notes FN-008 and FN-010; tests `skeleton/examples/hello-ar/e2e/layout.spec.ts` and `skeleton/packages/viewer/src/ui/ui-logic.test.ts`.
