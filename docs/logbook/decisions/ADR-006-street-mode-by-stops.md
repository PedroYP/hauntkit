# ADR-006: Street mode works by stops, not as continuous AR while walking

## Status

Accepted. 2026-12-02. Task: T24.

## Context

The street part of Z-Day Drill follows an evacuation route around the UNMSM campus. Three facts shape it:

- Phone GPS in cities is typically off by 5 to 20 m and the compass by tens of degrees (**not verified** on our phone yet; to be measured in field notes).
- Without ARCore Geospatial (not available in WebXR), world-locked content at an exact street address is not possible.
- In an outdoor handheld AR study, participants looked at the screen 86 ± 7.8 % of the time, and the authors could not conclude that any of the guidance aids (map, image preview of the next point, arrow) made the app safer (Rovira et al. 2020, p. 10). How well each aid worked depended on the distance to the point and on GPS accuracy (p. 1). Looking at a phone while walking near traffic is the hazard.

## Options

1. Continuous AR navigation with arrows while walking.
2. Map-only navigation.
3. **Stops: the route is split into stops with geofences. At each stop the user halts, raises the phone and sees the next stretch lit from their feet with a cone that shows heading confidence, plus zombies approximately near facades. Between stops the phone goes down and audio guides. Moving fast hides the AR.**

## Decision

Option 3. It hides GPS and compass error inside a "look from here" moment, keeps eyes up while walking, and still shows full-size zombies, which is the visual payoff.

## Consequences

- The geo package exposes accuracy and heading confidence, not just values, and geofences with hysteresis scaled to accuracy so they do not flicker.
- Onboarding for this mode targets adults, daylight, pedestrian areas, and tells people not to cross streets while looking at the phone.
- The same pattern serves any guided outdoor tour.

## Sources

- Rovira, Fatah gen Schieck, Blume, Julier 2020, Guidance and surroundings awareness in outdoor handheld augmented reality, PLOS ONE 15(3): e0230518, https://doi.org/10.1371/journal.pone.0230518 (method pp. 3 to 7, results pp. 8 to 11).
- Google ARCore design guidelines, user safety and comfort: https://developers.google.com/ar/design/user/safety-comfort
