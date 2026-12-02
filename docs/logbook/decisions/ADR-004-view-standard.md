# ADR-004: Ask for the necessary and sufficient views, and always one real length

## Status

Accepted. 2026-12-02. Tasks: T12, T13.

## Context

More drawings reduce uncertainty, but every extra drawing costs the user time, and some views add nothing to the shape. We need a rule that a child, a vibecoder and the Studio pipeline all understand.

Geometry gives clear answers (**computed**, not measured):

- One view loses one coordinate per point; depth needs a prior (round cross-sections, symmetry) or another view.
- Two orthographic views at angle θ, each with error σ, give error σ / √(1 − |cos θ|) on the worst axis: σ at 90°, 1.85 σ at 45°, 4.1 σ at 20°. Front plus side at 90° is the best pair.
- Silhouette-based shape is bounded by the visual hull (Laurentini 1994). For a sphere, the hull from 2 orthogonal directions exceeds the volume by about 27 %, from 3 by about 12 %, from 4 horizontal directions by about 5.5 %.
- Opposite views have mirror-identical silhouettes: a back view adds texture, never shape.
- Images never give absolute size; one declared length fixes the scale.
- Views invented by a generative model are not evidence and can make reconstruction worse.

## Options

1. Always ask for four views.
2. Ask for one view and let a model guess the rest.
3. **A table per subject class with a minimum, a standard and a high level, where each extra view is requested only when a quality check fails, together with one line explaining why.**

## Decision

Option 3, with these rules: at most 4 views; never ask for the opposite view to improve shape; always ask for the height, and for the depth too when there is only one view. Classes: humanoid (front in A-pose, then side, then back for texture), quadruped (side with four legs apart, then front, then top), winged or flat parts (front with wings open, then side, then top), serpent (top, then side, then front), hard object (front, side, top), round (front, then side).

## Consequences

- The printable template has boxes per view with a shared ground line and height line, so views can be measured and compared; heights that disagree by more than 3 % raise a warning.
- Messages are concrete: "draw the top view: the wings come out as thick as they are wide".
- The Studio exposes the uncertainty instead of hiding it.

## Sources

- Laurentini 1994, The visual hull concept for silhouette-based image understanding, IEEE TPAMI 16(2), https://doi.org/10.1109/34.273735.
- Formulas above derived in this project; to be restated with tests in T13 (volume of the hull against theory).
