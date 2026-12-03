# ADR-018: Phone heat is recorded, never a reason to stop a test

## Status

Accepted. 2026-12-03. Tasks: T07 and later. Changes the heat handling of ADR-016 and FN-013.

## Context

The team's phone heats by about 8 to 11 °C in the first minute of AR while charging (FN-016, FN-017). Under the rule from FN-013, guided tests refused to start above 43 °C and stopped at 49 °C. Two of the three T07 attempts ended early or waited, and the person found the interrupted tests more costly than the heat. The person decided: tests are not cancelled or postponed because the device is hot; the heat is recorded.

## Options

1. **Stop and wait (FN-013 rule):** comparable conditions between sessions, but tests end before reaching what they test.
2. **Record and continue** (chosen): every test reaches its end; results carry their temperature, so slow frames or lost tracking at 53 °C are read in that light.
3. **No heat reading at all:** simplest, but results could no longer be explained.

## Decision

Option 2, as the default of every plan (`"heat": "record"`). The skin temperature is read at the start and every 30 s, shown in the consent dialog, and marked in `summary.json` when it passes `maxSkinC` and `stopSkinC`. A plan can still choose `"heat": "stop"` when its owner asks for it.

## Consequences

- Field notes give the temperature next to every frame rate, tracking and quality result.
- The viewer's own protections stay: adaptive quality (TR-12) and the end of unused sessions (TR-13).
- The person holds the phone; if it feels too hot to hold, the person stops the test from the phone (Exit) and the script ends cleanly.

## Sources

- FN-013, FN-016, FN-017.
- `skeleton/tools/device-mcp/src/plan.ts` (`heat`), `guided.ts`.
