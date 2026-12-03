# Requirements: surfaces and scanning (Task 6)

## Introduction

Phone WebXR reports planes (`frame.detectedPlanes`) and hit-test results, but no labels: it does not say which plane is the floor, which is a table, or which is a mirror image on a glossy floor. Planes also appear, merge, change id and jitter. Task 6 turns that stream into surfaces people can see, trust and correct:

- surfaces become usable only once stable, and are forgotten when they stop being seen;
- each surface gets a type (floor, table, wall, side) with its doubt, and heights above the floor;
- reflections and impossible floors are ignored, and the person's correction outranks detection;
- the reticle survives short hit-test dropouts, is smoothed without lag, and content sits at the surface's real height;
- scanning guidance names what is missing.

## Glossary

- **Observation**: one plane as the platform reports it in one frame (id, pose, polygon, orientation).
- **Surface**: the viewer's tracked view of a plane, with a key that survives platform id changes.
- **Stable**: seen in at least 5 frames and for at least 1 s.
- **Highest camera point**: the highest camera height seen in this session. Floors are judged against it because people hold the phone above the floor.
- **Floor memory**: the viewer's current floor height, kept relative to the placed content.
- **Large plane**: a horizontal plane of at least 1.0 m².

## Requirements

### 1. Stabilisation

1.1 A surface SHALL be offered for use (chips, classification, snapping) only once it has at least 5 updates and is at least 1 s old.
1.2 WHEN a surface has not been seen for 2 s AND it is not in use THE viewer SHALL forget it. A surface in use (content rests on it, or the person corrected it) SHALL NOT be forgotten.
1.3 The published geometry of a surface SHALL change only when an observation differs by more than 1 cm in position, 1.5° in normal or 2 cm in extent.
1.4 WHEN the platform replaces a plane with a new id whose geometry matches (same orientation, within 3 cm in height or distance, overlapping footprint) THE new surface SHALL inherit the old key, its stability and the person's correction.

### 2. Classification with doubt

2.1 A horizontal surface SHALL be a floor candidate when it is at least 1.0 m below the highest camera point. (Until T07, a surface of at least 1.2 m² and 0.3 m below also counted; on the phone that made a large table, or its reflection, the floor: FN-017.)
2.2 A floor candidate more than 2.2 m below the highest camera point SHALL be ignored.
2.3 WITHOUT a known floor, every horizontal surface that is not a floor SHALL be shown as "Table?" (a table, with doubt). WITH a known floor, a horizontal surface more than 25 cm above it SHALL be a table, with its height above the floor; one between 8 and 25 cm above it SHALL be "Floor?" (floor, with doubt), because on the phone such planes were floor reported at the wrong height (FN-014).
2.4 A vertical surface of at least 0.3 m² SHALL be a wall; a smaller one SHALL be a side; one under 0.15 m² SHALL have no chip.
2.5 A horizontal surface covered at least 60 % by the union of large planes at least 12 cm above it SHALL be ignored as a reflection. Coverage SHALL be measured on a grid.
2.6 WHEN the person marked the floor THEN any horizontal surface more than 8 cm below it SHALL be ignored as a reflection.
2.7 The person's correction (floor, table, wall, not a surface) SHALL outrank every detection rule.
2.8 WHEN, from where the camera was when a horizontal surface became stable, the surface lies at least 10 cm behind a stable vertical surface of at least 0.3 m² (the line of sight crosses it) THE surface SHALL be ignored as a reflection (a mirror or a window; FN-016, FN-017).

### 3. Floor memory

3.1 The floor height SHALL be kept relative to the placed content, so it moves with anchor corrections.
3.2 Detection SHALL lower the floor only with a surface of at least 0.5 m². It SHALL raise the floor only when no surface holds the current floor (within 8 cm) and a surface of at least 1.0 m² has been seen above it for 10 s.
3.3 A floor marked by the person SHALL NOT be changed by detection.

### 4. Candidate and reticle

4.1 WHEN hit-test results drop for less than 300 ms THE candidate SHALL stay, and placement SHALL still work at the last candidate pose.
4.2 The reticle position SHALL be smoothed with a 1€ filter, which never overshoots the observed positions.
4.3 WHEN a horizontal candidate lies on a stable surface within 5 cm of its height THE candidate and the placed content SHALL use the surface's height.
4.4 The reticle SHALL show the type of the surface it captured (colour) and the bar SHALL name it ("Table? 74 cm").

### 5. Visible surfaces and corrections

5.1 WHILE scanning THE viewer SHALL draw faintly, coloured by type, the stable surfaces the content can be placed on (the manifest's surface orientation; at most 8, nearest first), and show a one-line chip for each surface that has one (type, and height above the floor when known). At most 6 chips SHALL show, nearest first, and a chip that would overlap a nearer one SHALL be skipped.
5.2 WHILE scanning AND the reticle is on a surface THE bar SHALL show a button naming that surface; it SHALL open a level to correct its type. The correction SHALL be announced with a notice.
5.3 Chips SHALL NOT take touches; corrections happen in the bar (UI-01).

### 6. Guidance

6.1 WHILE scanning THE line SHALL say what is missing: start the camera, move over a surface, point at a wall (vertical content), point where the content should go, or tap to place.

### 7. Diagnostics

7.1 Surfaces becoming stable, changing type, being corrected and being forgotten SHALL go to the event log; telemetry SHALL include surface counts and the floor height.

## Correctness properties

- S1 Stability: no surface is stable with fewer than 5 updates or less than 1 s of age.
- S2 Forgetting: a surface in use is never forgotten; a surface unseen for more than 2 s and not in use is never reported.
- S3 Hysteresis: observations within the thresholds never change the published geometry; one beyond a threshold always does.
- S4 Identity: keys are unique, and a correction survives any platform id change with matching geometry.
- S5 Classification: every stable surface gets exactly one class; reflections and floors more than 2.2 m below the highest camera point are never floor or table; the person's correction always wins; without a known floor every non-floor horizontal surface is a table with doubt, and a surface less than 1.0 m below the highest camera point is never a floor, whatever its size; a surface first seen through a wall is a reflection.
- S6 Coverage: coverage is in [0, 1], is 1 for a polygon covered by itself, 0 for a disjoint one, and never falls when a coverer is added.
- S7 Floor memory: a user floor never changes by detection; detection never lowers it with less than 0.5 m², never raises it while a surface holds the current floor, and never raises it without 10 s of 1.0 m² evidence.
- S8 Grace: a candidate is reported only if a hit was seen in the last 300 ms.
- S9 1€ filter: every output lies between the previous output and the new input (no overshoot), and a constant input is reproduced exactly.
- S10 Snap: snapping changes only the height, by at most 5 cm, and only onto a stable horizontal surface that contains the point.
