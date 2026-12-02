# ADR-007: On the beach, the user marks the shoreline with two taps; inland is computed, not read from the compass

## Status

Accepted. 2026-12-02. Task: T26.

## Context

The beach AR mode shows a horde of zombies standing along the waterline and arrows that point inland towards the evacuation exit. The arrows must point the right way. Compass heading on phones drifts by tens of degrees near metal and after calibration loss, and the waterline is 20 to 40 m away, beyond the comfortable reach of a hit-test.

## Options

1. Use the compass and a map polygon of the coast.
2. Ask the user to point the phone at the sea.
3. **Two taps on the waterline. Each tap ray is intersected with the detected ground plane (far placement), giving two points of the shoreline. Inland is the horizontal direction perpendicular to that line on the user's side. The compass and the map only refine which ramp or crossing to aim for.**

## Decision

Option 3. Geometry from the scene is more reliable than the magnetometer, and the user can see and correct the line they drew.

## Consequences

- The viewer gains far placement (ray against the ground plane) as a generic feature, also useful for parades, stadiums and outdoor tours.
- Property tests check that the inland direction always points to the user's side of the line and is perpendicular to it.
- On featureless sand, the ground plane may be slow to appear: onboarding asks to scan where there are footprints or seaweed.

## Sources

- Rovira et al. 2020 (see ADR-006): the value of direction aids outdoors depended on GPS accuracy (p. 1); a line the user drew on the sand does not depend on GPS or the compass.
- Field test plan for the San Miguel beach (to be written in T26).
