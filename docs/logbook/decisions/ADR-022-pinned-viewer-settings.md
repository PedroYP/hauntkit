# ADR-022: Viewer settings that act at once are pinned in the bar

## Status

Accepted. 2026-12-03. Tasks: T09 follow-up (viewer-ui requirement 8). Adds to ADR-015 (one bar with levels). Placement superseded by ADR-025: the dimmer now sits in the settings column behind the gear; its steps and its rules about when it applies stay.

## Context

The person asked for a camera dimmer: an ultra-simple control that darkens the camera image so 3D models stand out, with preset values. They asked for it in hello-ar, and in the kit if it is worth it. They also asked where it belongs: in the bottom bar, in a corner, or in a settings bubble that opens a vertical stack of viewer settings, kept apart from the app's activity buttons.

Constraints from our rules:

- **UI-01:** the bar is the only control surface.
- **UI-02:** levels replace the row instead of stacking panels.
- **UI-03:** the root row scrolls, and on the team's phone four root buttons already overflow it (FN-021).
- **UI-07:** controls are 44 px and have a visible name.
- **Safety:** the room must stay visible while the person moves.

Technically, the camera image is composited under the WebGL layer. A DOM overlay would therefore dim the content too, so the dimming has to be drawn in the scene, before the content.

## Options

1. **A floating button in a top corner:** one tap, but a second control surface over the scene, in the area hardest to reach with one hand (Hoober 2013: 49 % one-handed, a third of those with the left thumb), and where Chrome shows its full-screen hint (FN-017).
2. **A settings bubble with a vertical accordion:** groups viewer settings, but it is a floating panel over the scene. It hides its items behind a tap (recognition rather than recall) and duplicates the levels the bar already has.
3. **A root button in the scrolling row:** consistent, but it competes for space with the app's actions and can scroll out of sight.
4. **Only inside the app's settings level:** two taps or more for something people change often while looking at content.
5. **A pinned control at the right end of the bar, outside the scroll** (chosen). One tap, the value in its label, always in the same place at the root and in levels, inside the thumb's reach. Rare or many-valued viewer settings (Surfaces, occlusion) stay in the settings level, as before.

## Decision

Option 5, in the kit.

- `bar.pin` adds pinned controls.
- The viewer pins the camera dimmer, which steps through 100 %, 65 % and 35 % of the camera visible. The manifest's `dimmer` sets the steps (at most 70 % hidden) or removes it.
- The dimmer is a full-screen quad drawn first, so content is never dimmed.
- It applies only in the experience stage with a pose. While scanning, during a loss and in the 3D view, the room shows in full and the control is not offered.

## Consequences

- **Every app gets the dimmer at no cost.** Nothing is drawn while it is off. When on, it costs one blended full-screen draw.
- **Pinned controls take width from the row.** The kit has one; a second needs a reason of the same kind.
- **Contrast is not measured.** Whether dimming helps on the phone in daylight is **not verified**; the next phone session checks how it looks and the frame rate.
- **How we would know this is wrong:** people miss the control, or use it while walking because the scanning rule is too narrow.

## Sources

- Hoober, S. (2013). How do users really hold mobile devices? UXmatters. https://www.uxmatters.com/mt/archives/2013/02/how-do-users-really-hold-mobile-devices.php (read 2026-12-03).
- Nielsen Norman Group, 10 usability heuristics: https://www.nngroup.com/articles/ten-usability-heuristics/ (heuristics 1, 6, 7).
- Gabbard et al. (2007), pp. 35–42; Rovira et al. (2020), p. 10 (`docs/logbook/sources.md`).
- UI-01, UI-02, UI-03, UI-07, UI-11; FN-017, FN-021.
