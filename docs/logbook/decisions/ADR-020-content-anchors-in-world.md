# ADR-020: Content is anchored in the session's world, and stable surfaces do not sink

## Status

Accepted in part. 2026-12-03. Tasks: T09 follow-up. Changes the anchor choice of T03 and TR-07. The second part, stable surfaces that do not sink, was withdrawn the same day and superseded by ADR-021 (FN-025); the anchor choice stands.

## Context

Since T03 the viewer anchored placed content to the hit-test result. ARCore then attaches the anchor to the plane under it. The aim was to follow the plane when ARCore refines its height. In FN-024 that choice failed on a glossy, sunlit floor.

- **The merge:** 1 s after the cube was placed on the floor, a plane appeared 24 cm below the floor (2.65 m²). The viewer correctly ignored it as a reflection (TR-05). The platform then merged the floor with it.
- **The sinking:** in the next 40 s the merged floor plane sank from −0.81 m to −1.03 m, while the table's plane stayed put.
- **The content followed:**
  - The cube's anchor, attached to the floor plane, moved down with it ("Se movió 9 cm", then 5 cm, then 8 cm).
  - The floor memory followed the anchor.
  - The cube sank into the real floor, and the depth module hid it behind the floor (video at 95 to 108 s).
  - The table read "Mesa · 103 cm" instead of 80.
- **Anchor contexts (ARCore):** an anchor on a trackable appears "welded" to it; an anchor on the session stays at its pose in the world (https://developers.google.com/ar/develop/anchors, read 2026-12-03). The same page says ARCore does not release trackables with attached anchors. That matters since FN-023, when the viewer stopped deleting anchors during a session.

## Options

1. **Keep plane anchors, and reject plane moves toward a remembered reflection.** This only works when the reflection became a stable surface before the merge.
2. **Session anchors at the snapped pose, and stable horizontal surfaces that do not sink by more than 4 cm** (chosen). It is independent of whether the reflection was ever seen.
3. **Session anchors only.** The content would stay put, but the floor plane would still sink, and with it the floor memory, the table heights, the depth floor band and far placement.

## Decision

Option 2.

- Content is anchored with `XRFrame.createAnchor` at the snapped pose in the local reference space. A hit-test anchor is used only when the frame cannot create anchors.
- A stable horizontal surface keeps the highest height it had while stable. A report more than 4 cm below that height is pinned back to it, keeping the reported outline.
- Anchor moves, which are world corrections, shift the kept heights.
- "Buscar el suelo otra vez" and "Olvidar todas" release them.

## Consequences

- The content no longer follows genuine plane refinements. Content snaps to the plane's height when placed, so the remaining error is what ARCore refines afterwards.
- A floor that ARCore first reports too high, and then lowers by more than 4 cm, stays high until the person looks for the floor again. This should be rare: hit-to-plane offsets were 0 to 0.1 cm in FN-014.
- Retired anchors no longer keep planes alive.
- **How we would know this is wrong:** content that floats above a floor refined downward by more than 4 cm, or drift of session anchors larger than that of plane anchors, measured in a phone session.

## Sources

- ARCore, Working with anchors: https://developers.google.com/ar/develop/anchors (read 2026-12-03).
- FN-014, FN-023, FN-024; TR-02, TR-07.
