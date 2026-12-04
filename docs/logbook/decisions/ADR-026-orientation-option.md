# ADR-026: The app chooses its orientation, the phone is turned before AR, and landscape gets a side column

## Status

Accepted. 2026-12-04. Task: T05 follow-up (viewer UI). Approved by the person after FN-032: an orientation option, portrait by default.

## Context

The viewer was built and measured for portrait only (UI-01 to UI-12). That was an omission, not a decision: no ADR chose it. After the university tests the person asked why the viewer could not be used sideways, and asked for a justified answer. Both modes may be fixed options the app picks in advance.

Forces:

- **Platform guidance.** The ARCore design guidelines ask apps to support both portrait and landscape where possible, or else to pick the one that is best for the experience. They also say to rotate the UI and avoid cutting the camera feed (https://developers.google.com/ar/design/interaction/ui, section "Landscape & portrait", read 2026-12-04).
- **What Chrome does.** We read Chromium's `XrImmersiveOverlay.java` and `ArOverlayDelegate.java` (sources.md, section 4; read 2026-12-04):
  - When the AR drawing surface is ready, Chrome calls `setRequestedOrientation` with the current orientation, because the WebXR frame transport has a fixed size for the whole session.
  - For AR, the desired orientation is "undefined", which means locking whatever orientation the phone has at that moment.
  - During the session, `canLockOrientation()` returns false, so a page's `screen.orientation.lock()` is refused.
  - When the session ends, Chrome restores the previous orientation.

  So the session keeps the orientation the phone had when it started. Read from the source, then **verified** on the phone: held sideways for about 27 s, a portrait session stayed `portrait-primary 392×872` in every sample (FN-033).

- **The lock API before AR.** `screen.orientation.lock()` usually works only in fullscreen (MDN, read 2026-12-04). `requestFullscreen()` consumes the user activation (Fullscreen standard, read 2026-12-04), and `requestSession()` for an immersive session needs that same activation. Locking first and then entering AR would take two taps, and Chrome then puts the DOM overlay in fullscreen itself. **Not verified**: reasoning from the standards.
- **Space.** A landscape phone is 360 to 412 CSS px tall. The bottom dock with a level open takes about 140 px, about a third of that height, against the 20 % budget of requirement 7.1 in portrait.
- **Desktop.** Judges open the 3D view in wide desktop windows, and those must never be blocked by a request to turn.

## Options

1. **Portrait only, documented.** Nothing to build. It ignores the ARCore guidance and the person's request.
2. **Lock with the Screen Orientation API.** Refused during the session by Chrome. Before AR it needs fullscreen, which costs the tap `requestSession()` needs. Safari has no lock, and the 3D view on iPhone is a fallback we keep.
3. **A manifest option, and a request to turn the phone before starting.** The person turns the phone on the start screen. Chrome then keeps that orientation for the whole session. Landscape gets its own layout of the same bar.

## Decision

Option 3.

- **Manifest:** `orientation` is `portrait` (default), `landscape` or `any`.
- **Before starting:** a handheld device held against the app gets a start screen that says which way to turn the phone, with a hint about auto-rotate, and the start button stays disabled until the screen has the right shape. A handheld device is one whose primary pointer is coarse. A desktop window is never asked.
- **During the session:** in AR nothing changes, because Chrome keeps the start orientation. In the 3D view, a phone turned against the app gets one warning line until it is turned back.
- **Layout in landscape:** for `landscape` and `any` apps, on a screen wider than tall, the bar becomes a column on the right edge, or the left edge with "Mano izquierda". The column has the crumbs on top, the row scrolling down, and the pinned controls with the gear at the bottom corner. It takes at most 40 % of the width. The line runs along the bottom of the scene. The settings column opens beside the bar's column. `ctx.ui.insets()` tells modules where the bar is, so arrows and labels keep out of it.

This option keeps every rule of the bar (one control surface, levels, one line, 44 px targets). It works the same on Chrome, Safari and desktop, and needs no fullscreen tap.

## Consequences

- An app declares its orientation. Z-Day Drill and Plaque Attack will start with the default until their teams choose otherwise. Their tabletop modes may suit landscape.
- The bar has two layouts built from the same DOM, and both are measured. `orientation.spec.ts` covers the side layout at three landscape sizes in both languages.
- A person whose phone has auto-rotate off cannot start a `landscape` app until they turn auto-rotate on. The start screen says so.
- If Chrome ever starts honouring a desired orientation for AR, the viewer could request it instead of asking the person. The Chromium source would have to change first.
- The decision is wrong if the phone test shows that Chrome rotates the AR view mid-session, or that the start-screen request is missed. The phone check is the next viewer-ui task.

## Sources

- Google ARCore design guidelines, UI elements, "Landscape & portrait": https://developers.google.com/ar/design/interaction/ui (read 2026-12-04).
- Chromium, `components/webxr/android/java/src/org/chromium/components/webxr/XrImmersiveOverlay.java` and `ArOverlayDelegate.java`, main branch (read 2026-12-04; sources.md, section 4).
- MDN, `ScreenOrientation.lock()`: https://developer.mozilla.org/en-US/docs/Web/API/ScreenOrientation/lock (read 2026-12-04).
- WHATWG Fullscreen API standard, `requestFullscreen()` steps: https://fullscreen.spec.whatwg.org/ (read 2026-12-04).
- The person's request after FN-032 (field-notes.md); ADR-025 (the gear and the left hand).
