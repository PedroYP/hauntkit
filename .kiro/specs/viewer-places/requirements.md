# Requirements: marks, spaces with two-point realignment, far placement (Task 9)

## Introduction

Three generic abilities the proof apps need (ADR-005, ADR-007):

- **Marks**: the person points at something and tags it with a kind the app defines (in Z-Day Drill: "window", "safe spot", "exit"). Marks stay where they were put, are labelled, and can be undone or deleted.
- **Spaces**: phone WebXR has no persistent anchors (ux-synthesis, limits), so marks are lost when the session ends. A space keeps them: the person taps two reference points once (for example two corners of a table), and in a later session taps the same two points again; the viewer computes the move and turn between the sessions and puts every mark back.
- **Far placement**: hit-test only reaches a few metres. Far placement intersects the screen-centre ray with the known floor, so content or marks can go 10 to 60 m away (a shoreline, a street corner), with an honest estimate of the error.

## Glossary

- **Frame**: the coordinates marks are kept in. Without a space it is the session's world; with a space, origin at reference point A, x axis towards B on the floor plane, y up.
- **Reference points**: A and B, tapped in this order; the app names them ("left corner of the table").
- **Realignment**: the rigid transform (turn about the vertical, then move) from the frame to the current session.
- **Depression angle**: how far below the horizon a ray points.

## Requirements

### 1. Far placement

1.1 WHEN the manifest sets `placement.far` AND a floor is known AND hit-test gives no candidate AND the screen-centre ray points at least 3° below the horizon THE viewer SHALL offer a far candidate where the ray meets the floor, up to `placement.farMaxM` (default 60 m), unless the point lies, seen from the camera, behind a stable wall of at least 0.3 m² (indoors the ray meets a wall before the floor), or, where depth is available, depth around the point is closer than it by more than max(0.5 m, 25 %) (a wall not yet found as a plane, FN-030).
1.2 The far candidate SHALL carry its distance and its uncertainty from a 0.5° pitch error; the bar's line SHALL say "≈ 23 m ± 2 m".
1.3 A far placement SHALL be anchored freely at the candidate (no hit to anchor to) and SHALL report the surface `floor` and `far: true`.

### 2. Marks

2.1 THE app SHALL define mark kinds with an id, a label key, an icon and a colour; at most 12 kinds.
2.2 THE marks module SHALL add a mark of a kind at the current candidate (near or far), and refuse with a reason when there is none.
2.3 Undo SHALL remove the last mark added; Delete all SHALL ask first (UI-06); a single mark SHALL be removable by id.
2.4 At most `max` marks (default 200); beyond it, adding SHALL be refused with a notice.
2.5 Marks SHALL be drawn as pins in their kind's colour, and the nearest 6 on screen SHALL carry a one-line label (icon and kind), like surface chips (TR-03); labels never take touches.
2.6 The bar SHALL offer the marks as a level: one button per kind, Undo, and a count; the button SHALL be visible in scanning and in the experience, not while tracking is lost.
2.7 Every add, undo, removal and clear SHALL go to the event log.

### 3. Spaces

3.1 Saving SHALL ask for reference point A, then B, each a tap with the reticle on a surface, named by the app; B SHALL be at least 0.5 m from A horizontally.
3.2 THE space SHALL be stored per app and space id (local storage), validated by a zod schema, with the A–B distance, the reference heights and the marks in the space frame.
3.3 Returning SHALL ask for A and B again; the realignment SHALL map A onto the new A and the direction A→B onto the new one.
3.4 WHEN the new A–B distance differs from the saved one by more than max(8 cm, 6 %) THE viewer SHALL say so and offer to tap again or to accept; up to 20 cm it SHALL offer to accept first, with the difference (FN-027; 5 cm and 5 % until then).
3.5 After realignment THE line SHALL state the expected error at the farthest mark: e · (1 + 2r / d), with tap error e = 2 cm, distance r from A and separation d.
3.6 Marks added after realignment SHALL be kept in the space frame and saved with the space.
3.9 A second press of "Here" within 700 ms SHALL be ignored, and a second point within 10 cm of the first SHALL NOT count (FN-028).
3.8 Saving SHALL always be offered; WITH a place saved it SHALL ask before replacing it. The level's line SHALL say that a place keeps the marks. Returning, the line SHALL say whether the ring is on the kind of surface the point lay on (FN-027).
3.7 By default the reference points SHALL be any two fixed corners on any surface, named without assuming a surface the person may not have (FN-022). While aiming, the line SHALL name the surface under the reticle. The space SHALL record what each point lay on; returning, the line SHALL say it, and after point 1 a ring at the saved distance SHALL show where point 2 must be.

### 4. Diagnostics

4.1 Telemetry SHALL include the number of marks, the space state (`none`, `defining`, `aligned`, `returning`) and the last alignment mismatch.

## Correctness properties

- F1 Far point: lies on the floor plane and on the ray, in front of the camera.
- F2 Refusal: no far point when the ray is less than 3° below the horizon, the camera is not above the floor, or the point is beyond the maximum distance (and, in the viewer, behind a wall).
- F3 Uncertainty: never negative, and at a fixed height it grows with distance.
- M1 Marks: ids are unique; undo removes exactly the last added; the count never exceeds `max`; clear leaves none.
- A1 Realignment: with exact taps, saved A maps to new A and saved B onto the ray from new A towards new B; every distance between points is kept, and heights change by the same offset.
- A2 Round trip: frame → world → frame returns every point.
- A3 Mismatch: accepted exactly when |d′ − d| ≤ max(5 cm, 5 % d).
- A4 Separation: pairs less than 0.5 m apart horizontally are refused.
- A5 Error estimate: never below the tap error, growing with the distance from A.
