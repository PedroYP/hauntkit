# ADR-029: The Studio builds from 2 to 4 drawings by fitting the front's inflation to the side

## Status

Accepted. 2026-12-04. Task: T13, reduced scope (decided 2026-12-04): the view standard and shape from 2 to 4 views. No part-aware inflation. Tier (b) of ADR-003; follows ADR-004.

## Context

One drawing gives a rounded shape whose thickness is a guess (DW-02). The Studio, the reproducible pipeline that writes asset folders, can ask for more drawings, as ADR-004 defines: front, side, top or back by subject class, each asked only with a reason.

Forces:

- **The plain visual hull is too big.** Intersecting the silhouettes' extrusions gives the visual hull (Laurentini 1994). For a sphere seen from 2 orthogonal directions, the hull exceeds the volume by about 27 % (ADR-004). A drawn character would come out boxy.
- **The side is the thickness evidence.** A side drawing says how thick each height of the subject is, so the guess of DW-02 should give way to it.
- **Drawings come at different sizes.** Each view's paper scale differs, and only the height is shared.
- **The output must be an ordinary asset** (ADR-024): validated, Meshopt-compressed, with levels, and a crowd motion when wanted (ADR-027).

## Options

1. **The plain visual hull** of the front and side extrusions, and the top when given. Simple, but boxy: +27 % for a sphere.
2. **Front inflation fitted to the side.** Each horizontal slice keeps the front's inflated profile, scaled so its thickest point reaches the side silhouette's extent at that height, and centred on it. The top drawing, when given, cuts the shape as a hull.
3. **Part-aware inflation** (limbs, joints) from Kiro's reading of the drawing. Better for characters, but it needs T14's interpretation, and it was dropped from this reduced scope.

## Decision

Option 2.

- **Scale:** every view is scaled to the subject's full height, so drawings made at different sizes agree.
- **Shape:** an implicit field gives, inside the front silhouette, (front inflation share) × (side half-extent) minus the distance to the side's centre. Outside the front it is negative. The top cuts with its signed distance. The surface is extracted with surface nets (Gibson 1998).
- **Colours:** each triangle takes the view it faces: front, back (the back drawing, or the front without lines, DW-04), side, or top (else the front seen through). One 1024 × 1024 atlas.
- **The command:** `hk drawing build <dir> --front … [--side … --top … --back …] --height … [--depth …] --id … --title … --author … --license … [--motion shamble]`. It writes `asset.json` and two Meshopt-compressed GLB levels, bakes the motion, and validates the result like any asset. With one view it requires the thickness (ADR-004). An unacceptable license writes nothing.
- **The view standard as data:** `VIEW_STANDARD` per subject class, `nextView` (the next view to ask for), `sizesToAsk` and `addsShape` (the back never adds shape), for the Studio page (T14) and the guide agent.

For a front circle and a side circle, option 2 gives a sphere within 6 % of its true volume, where option 1 gives +27 %.

## Consequences

- Z-Day Drill's zombies can be built once with the Studio and committed as assets, so judges get them pre-generated, with no time spent building in the browser.
- New dependencies, pinned (npm registry, read 2026-12-04): `pngjs` 7.0.0 (MIT) and `jpeg-js` 0.4.4 (BSD-3-Clause) to read photos in Node, and `@types/pngjs` 6.0.5. JPEG orientation tags from phones are applied.
- A side drawing whose height range differs from the front's is matched row by row. A missing row borrows the nearest one.
- No skeleton and no joints: T15 (Blender) adds rigging and clips.

## Sources

- Laurentini, A. (1994). The Visual Hull Concept for Silhouette-Based Image Understanding. IEEE TPAMI 16(2), pp. 150–162. https://doi.org/10.1109/34.273735
- Gibson, S. F. F. (1998). Constrained Elastic Surface Nets: Generating Smooth Surfaces from Binary Segmented Data. MICCAI 1998, LNCS 1496, pp. 888–898. https://doi.org/10.1007/BFb0056277
- Borgefors, G. (1986). Distance Transformations in Digital Images. Computer Vision, Graphics, and Image Processing 34(3), pp. 344–371. https://doi.org/10.1016/S0734-189X(86)80047-0
- ADR-003, ADR-004, ADR-024, ADR-027, ADR-028.
