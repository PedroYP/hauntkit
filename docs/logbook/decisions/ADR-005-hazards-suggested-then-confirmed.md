# ADR-005: Hazards and safe zones are suggested from data and confirmed by people; the home is marked by hand

## Status

Accepted. 2026-12-02. Tasks: T18, T21, T22.

## Context

Z-Day Drill places a zombie where you should not stand after an earthquake (windows, glass, facades, cornices, poles, cables) and lights up safe open areas and the family meeting point. Should the app detect these places automatically?

- Phone WebXR returns horizontal and vertical planes without semantic labels: it cannot tell a window from a wall. Image-based detection would need camera access (about 4 to 6 fps lost on Android) or a vision model per event.
- OpenStreetMap has useful tags (buildings, `power=pole`, `highway=street_lamp`, parks, pitches, stadiums, `emergency=assembly_point`) but coverage is uneven. About 13,000 `emergency=assembly_point` uses existed worldwide in mid-2023, about 5,700 of them from a single import in Taiwan.
- Pedagogically, finding the hazards yourself is the lesson: it is the family emergency plan turned into a game.

## Options

1. Fully automatic detection (vision model plus OSM).
2. Fully manual marking.
3. **Map: automatic suggestions from OSM, confirmed or edited by the user. Home: manual marking guided by a room-by-room checklist. AI: optional "is this a window?" hint on tap, never a decision.**

## Decision

Option 3. It uses data where it is cheap and reliable (the map), keeps people in control where machines are weak (inside homes), and turns the marking itself into the learning activity. It also exercises generic viewer capabilities (marks, taxonomies defined by the app, anchors per mark) instead of Z-Day-specific code.

## Consequences

- The kit gains a `marks` module with app-defined taxonomies and a `spaces` module for realignment.
- Every suggestion carries its source tag and can be rejected.
- The app never claims that a building is safe; it says the drill is a practice aid.

## Sources

- OSM wiki, Tag:emergency=assembly_point (usage note), https://wiki.openstreetmap.org/wiki/Tag:emergency=assembly_point, read 2026-12-02.
- Immersive Web WebXR Plane Detection (orientation only on phones), https://immersive-web.github.io/real-world-geometry/plane-detection.html
- Great ShakeOut, Drop, Cover, and Hold On: https://www.shakeout.org/dropcoverholdon/
