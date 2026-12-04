# ADR-031: Guide cards over the AR view, in Z-Day Drill

## Status

Accepted. 2026-12-04. Task(s): T20, T23.

## Context

The team tried the first Z-Day Drill build on the phone (commit a7e3e65). The viewer and the drawn zombie worked, but the flow was not clear. After scanning, "tap to place" put a red ring on the floor that meant nothing to the person. Marking dangers and exits happened in one tool with no order and no examples. The bar's one-line notices and legends (UI-05) were too small to teach what a danger or a safe spot is.

UI-01 says the bottom bar is the only control surface during the experience. A card that covers the scene breaks it.

## Options

1. **Keep everything in the bar.** Longer legends and notices. It keeps UI-01, but one line of at most 52 characters cannot show examples, and the person had already missed them.
2. **Guide cards inside the app.** A full-screen card over the AR view at the start of each step, with a translucent dark backdrop, a big title, a burst of drawings with captions, and "tap the screen to start". The result card uses buttons. The bar keeps every control during the step itself.
3. **A guide card API in the kit** (`ctx.ui.card`) with a design rule. It is the right home if cards work, but it would change `skeleton/` on the deadline day before one phone test.

## Decision

Option 2. Cards are the only way to show examples big enough, and the team asked for them. They stay in `apps/z-day-drill/src/guide.ts` and open only between steps. One tap closes a step card. While a card is open, taps place nothing (`setCapture`, `data-hk-control`) and the reticle is off. The scene stays visible behind a backdrop at 74 % opacity.

## Consequences

- UI-01 is broken on purpose, and only in this app, only while a card is open. During each step, the bar holds the controls again.
- The red ring is gone. "Tap to place" now reads "Tap to start here", and the first card opens right after that tap.
- The drawings are our own SVG (`guide-art.ts`), so they need no licence work.
- If the phone test shows that people read the cards and then mark the right things, move the card into the kit as `ctx.ui.card` with a UI rule. If people tap the cards away without reading them, shorten the cards to the title and one drawing.

## Sources

- The team's phone test of commit a7e3e65 (2026-12-04): the flow was not clear and the red ring had no meaning.
- Earthquake Country Alliance, "Drop, Cover, and Hold On", https://www.earthquakecountry.org/dropcoverholdon/ (read 2026-12-04): the content of the cards (see `sources.md` §6).
- `skeleton/docs/design-rules.md`, UI-01 and UI-05.
