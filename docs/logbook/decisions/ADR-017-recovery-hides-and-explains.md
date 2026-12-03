# ADR-017: Tracking recovery hides the content, explains a probable cause, then offers options

## Status

Accepted. 2026-12-03. Task: T07.

## Context

On phones, tracking is lost often and briefly. Mulloni et al. (2012, p. 3) counted 267 tracking errors in 16 sessions, 9 % of AR time, median 1.8 s; participants read misplaced AR arrows as intentional instructions (p. 2). ARCore relocalised after a pause in 1.0 to 1.4 s on average, but content drifted 16.2 cm after a pause and 31.1 cm after the phone was put down (Scargill et al. 2022, pp. 4–5). WebXR only tells the page that the viewer pose is missing (`null`) or estimated (`emulatedPosition`); ARCore's own reasons (too little light, excessive motion, too few features, camera taken) do not reach the page (ARCore `TrackingFailureReason`, read 2026-12-03).

Until T07 the viewer showed "Lost track: point back where you were" on the first frame without a pose, kept drawing the content with an estimated pose, and gave no options.

## Options

1. **Message at once, content kept**: simple, but every one-frame dropout flashes a message and app controls (FN-006 saw dropouts of one or two frames), and content drawn with an estimated pose sits in the wrong place.
2. **Full-screen recovery screen**: impossible to miss, but it covers the room the person must point at to recover, and breaks UI-01.
3. **Delayed strip in the bar's line, content hidden, options later** (chosen): nothing for losses under 0.9 s; then one line with a probable cause and one action; "Place again" after 5 s; after 9 s, a question whether the content is still in place.
4. **Ask for raw camera access to show the last good frame as a reference**: helps people point back, but camera access costs frame rate on Android (ADR-002) and is a new permission. Left for later.

## Decision

Option 3. It keeps the room visible, stays inside the bar (UI-01, UI-05), never draws content in a position the viewer does not trust, and gives the person something to do. Causes are inferred from what the page can see: session visibility, the light estimate against the session's reference, and turning or moving speed just before the loss. When nothing points to a cause, the advice is ARCore's for "insufficient features": light and detail.

## Consequences

- Short losses pass without noise; a long loss always ends with "Back on track", and a move above 5 cm is announced with its size (TR-10).
- App controls step aside only while the strip shows, not on every dropout (UI-08 now uses the recovery state).
- The inferred cause can be wrong. The strip says what to try, not what happened, and the cause is logged so phone sessions can check it against what the person did.
- The 0.9 s, 5 s and 9 s thresholds are ours. If phone sessions show people waiting through many strips, or missing real losses, the thresholds change here first.

## Sources

- Mulloni et al. (2012), pp. 2–3: https://www.hci.otago.ac.nz/papers/MulloniMobileHCI2012.pdf
- Scargill, Premsankar, Chen, Gorlatova (2022), pp. 4–5: https://doi.org/10.1109/CPHS56133.2022.9804545
- ARCore `TrackingFailureReason`: https://developers.google.com/ar/reference/java/com/google/ar/core/TrackingFailureReason (read 2026-12-03)
- WebXR Device API, `emulatedPosition` and `visibilityState`: https://www.w3.org/TR/webxr/ (read 2026-12-03)
- FN-006 (dropouts of one or two frames), FN-008 (starting is not a loss).
- Tests: properties R1 to R6 in `skeleton/packages/viewer/src/tracking/tracking.test.ts`; `skeleton/examples/hello-ar/e2e/recovery.spec.ts`.
