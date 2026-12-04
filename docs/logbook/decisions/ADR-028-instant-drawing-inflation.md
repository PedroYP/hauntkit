# ADR-028: Instant drawing to 3D in the browser by Poisson inflation, textured from the photo

## Status

Accepted. 2026-12-04. Task: T12. Implements tier (a) of ADR-003; follows ADR-004 (one view: ask for height and thickness) and ADR-024 (the asset contract).

## Context

Z-Day Drill's zombies come from drawings, and judges must be able to try it with no keys and no installation (ADR-003). The browser tier must work on the phone in about a second, from one photo of a drawing on paper. It must give a model that the rest of the kit already handles: placement, crowds (ADR-027) and the asset contract (ADR-024).

Forces:

- **Photos of paper are uneven.** Light falls off across the sheet, and paper is never pure white. A fixed threshold would take shadows for ink.
- **Children draw outlines or fills.** A closed outline must give a solid shape, and a stray mark must not become part of it.
- **Shape from one view needs a prior.** The usual one is round cross-sections: Teddy (Igarashi et al. 1999), Ink-and-Ray (Sýkora et al. 2014) and Monster Mash (Dvorožňák et al. 2020) inflate a silhouette so each part is about as thick as it is wide.
- **The drawing must stay recognisable** (ADR-003): the colours come from the person's own drawing, never from a model's guess.

## Options

1. **Extrude the silhouette.** Simple, but a flat cut-out with sharp edges.
2. **Inflate by the distance to the outline.** Fast, but cross-sections come out pointed, and thin parts look like ridges.
3. **Inflate by Poisson's equation.** Solve ∇²u = −1 inside with u = 0 outside, then take h = √(2u). Across a strip of width W this is a half circle of radius W/2. A front and a back join along the outline. Texture the front with the photo, and the back with the photo blurred.

## Decision

Option 3.

- **Finding the drawing (DW-01):** the paper's colour is estimated locally as the brightest value within 1/12 of the image, and ink is whatever is darker than that by more than Otsu's threshold (at least 30 of 255). Lines are closed with a 2 px dilation and erosion. The drawing is everything the image's edge cannot reach, keeping the largest piece. A PNG with transparency uses its alpha.
- **Shape (DW-02):** Poisson by over-relaxed Gauss–Seidel on a grid of at most 96 cells across, and 40 cells for a lighter level (crowds).
- **Mesh (DW-03):**
  - front, back and a wall along the outline, so it is closed and even a one-cell stroke has thickness;
  - the outline is smoothed in 3 passes;
  - the declared height is exact, and lighter levels take the main level's width and depth;
  - the base's centre is at the origin, with the drawing facing +Z.
- **Texture (DW-04):** one atlas, at most 512 px per half. The front is the photo, with its colours spread past the outline so no paper shows at the edges. The back is the photo blurred, after the lines take the fill colour around them: colours kept, face and lines lost (FN-035). The wall reads its colour 1.5 cells inside the outline.
- **Problems named (DW-05):** no drawing, touches the photo's edge, too small, faint lines, an unreadable photo. Each comes with what to do.
- **Where it runs:** the pure core in `@hauntkit/drawing/core` (browser and Node, no three.js), and three.js helpers in `@hauntkit/drawing`. hello-ar has a drawing page reached from the start screen (`links` in the manifest), before AR, because the camera app or the file picker would end an AR session.

## Consequences

- A drawing becomes a model in about 0.3 s on desktop (measured with a 600 × 800 figure: 10,400 and 1,696 triangles), and in 0.58 s on the team's phone (FN-035, measured: a child's cat at 1.72 m).
- The same model makes a crowd: the lighter level with the code-written `shamble` loop, baked in the browser (ADR-027).
- The model is a rounded "plush" version of the drawing, with no skeleton. The Studio (T13) adds more views (a visual hull), and Blender (T15) adds rigging.
- Holes inside a drawing, such as the gap between an arm and the body, are filled when the outline closes around them.
- The kept drawing is the reduced photo (JPEG, at most 768 px) in the device's storage. Nothing leaves the device.

## Sources

- Igarashi, T., Matsuoka, S., Tanaka, H. (1999). Teddy: A Sketching Interface for 3D Freeform Design. SIGGRAPH '99, pp. 409–416. https://doi.org/10.1145/311535.311602
- Sýkora, D., Kavan, L., Čadík, M., et al. (2014). Ink-and-Ray: Bas-Relief Meshes for Adding Global Illumination Effects to Hand-Drawn Characters. ACM TOG 33(2), article 16. https://doi.org/10.1145/2591011
- Dvorožňák, M., Sýkora, D., Curtis, C., et al. (2020). Monster Mash: A Single-View Approach to Casual 3D Modeling and Animation. ACM TOG 39(6), article 214. https://doi.org/10.1145/3414685.3417805
- Otsu, N. (1979). A Threshold Selection Method from Gray-Level Histograms. IEEE Transactions on Systems, Man, and Cybernetics 9(1), pp. 62–66. https://doi.org/10.1109/TSMC.1979.4310076
- ADR-003, ADR-004, ADR-024, ADR-027.
