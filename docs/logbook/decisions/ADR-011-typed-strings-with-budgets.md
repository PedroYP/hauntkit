# ADR-011: Visible strings are typed by their key suffix, and each type has a length budget

## Status

Accepted. 2026-12-02. Task: T02.

## Context

In handheld AR the screen is the scene, so every extra line of text covers the world. The UI design calls for one-line legends, short button labels and no paragraphs over the scene. Spanish runs longer than English, so a label that fits in one language can wrap in the other. Apps will be written partly by a non-technical author who cannot be expected to measure pixels.

## Options

1. Free-form strings, truncated or wrapped by CSS. Silent: text is cut on some phones and nobody notices until a video shows it.
2. An ICU MessageFormat library. Powerful for plurals, but heavier and still says nothing about length.
3. **A key convention that makes the string's role explicit (`.label`, `.title`, `.legend`, `.hint`, `.toast`, `.body`), with a character budget per role checked for every language, plus placeholder parity.** The checker runs in tests and in a Kiro hook whenever a locale file is saved.

## Decision

Option 3. It turns a layout rule into something a hook can enforce before anyone looks at the phone, and it gives the guide agent a vocabulary to write strings with ("a legend must fit in 52 characters").

## Consequences

- Every visible string declares its type; untyped keys fail the check.
- Budgets (24, 32, 52, 52, 52, 280 characters) are a first approximation from a 393 px wide phone. T05 measures real widths with Playwright at 360 to 412 px in both languages and adjusts them.
- Plurals are handled by separate keys for now; revisit if an app needs real plural rules.

## Sources

- [ux-synthesis.md](../ux-synthesis.md), principle P2 (three channels, one line of guidance).
- Field note FN-004 (viewport 393 × 772 CSS px on the team phone).
