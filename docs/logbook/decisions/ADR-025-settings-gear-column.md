# ADR-025: Settings behind a gear pinned at the bottom corner, unfolding a vertical column

## Status

Accepted. 2026-12-03. Task: T05 follow-up (viewer UI). Supersedes the placement part of ADR-022: the camera dimmer moves from its own pinned button into the column.

## Context

Each app put its settings in its own root button, at the end of the bar's scrolling row (UI-03). In the university tests the row ended at "Lug…" and the settings were out of view (FN-032). The person asked for a single gear in the bottom-right corner, only the classic icon, that unfolds its options vertically with a simple animation and leaves the bar alone. They also asked for the camera dimmer inside that list, and approved an option for the left hand.

Forces:

- The bar is the only control surface (UI-01), and nothing should stay over the scene (UI-02).
- The bottom corners are the easiest places to reach for the thumb of the hand on that side. Of people holding a phone in one hand, 67 % used the right thumb and 33 % the left (Hoober 2013).
- Settings change rarely, and each app had its own settings button in a different place.
- ADR-022 had rejected a settings bubble with a vertical stack, because the stack covers the scene (UI-02). This decision accepts that cost while the column is open: the person opens it on purpose, and any touch outside closes it.

## Options

1. **Keep settings as an app button in the scrolling row.** Nothing to build, but the button scrolls out of view, and every app places it differently.
2. **A floating button in a top corner.** Rejected in ADR-022: the hardest place to reach with one hand.
3. **A gear pinned at the bottom corner of the bar, unfolding a vertical column over the scene's lower corner.** Always in view and in reach, and the same in every app. While open, the column covers part of the scene.

## Decision

Option 3. The viewer owns the gear (`ctx.ui.settings.add`), so every app gets the same control in the same place.

- **The gear:** only the ⚙ icon, 44 px, pinned at the right end of the bar, outside the scroll. Its name ("Ajustes", "Settings") is its accessible name and tooltip, and `aria-expanded` tells whether the column is open.
- **The column:** it grows upwards from the gear, with a 160 ms rise staggered by 30 ms per entry; with reduced motion it simply appears. Lower orders sit closer to the gear:
  - the camera dimmer first ("◐ Atenuar: 65 %", one tap per step, only after placement);
  - then the app's own settings;
  - then Surfaces;
  - then "Mano izquierda".
- **Using an entry:** toggles, choices and sliders act in place, and the column stays open. An entry that opens a level opens it in the bar, and the column steps aside.
- **Closing:** a touch on the scene closes the column and places nothing.
- **The left hand:** "Mano izquierda" moves the gear and its column to the left corner. The choice is kept on the device.

## Consequences

- An app no longer adds a settings root button. Its settings go to `ctx.ui.settings.add` with an id and an order. hello-ar now does so.
- The dimmer takes two taps instead of one, as the person asked.
- While the column is open, a strip about 320 px wide over the scene's lower corner is covered. It closes on any touch outside it.
- Levels opened from the column have one crumb ("Superficies") instead of two ("Ajustes › Superficies").
- Rule UI-11 is revised and UI-12 added. `layout.spec.ts` measures the column at three widths in both languages.
- On the phone, the person found the gear without help, 2 s after being asked, and the left-hand option moved it to the left corner and back (FN-033, **verified** with one person).

## Sources

- Hoober, S. (2013), How Do Users Really Hold Mobile Devices? (sources.md, section 4).
- The person's request and FN-032 (field-notes.md).
- ADR-015 (one bar with levels), ADR-022 (pinned viewer settings).
