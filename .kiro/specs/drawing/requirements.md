# Requirements: drawing to 3D in the browser (Task 12)

## Introduction

A photo of a drawing on paper becomes a rounded 3D model at the real size the person declares, in the browser, for free, in about a second. It is tier (a) of ADR-003; the Studio (T13) and Blender (T15) build on the same core. Decision: ADR-028. Rules: DW-01 to DW-05 in `skeleton/docs/design-rules.md`.

## Glossary

- **Segmentation**: which pixels of the photo are the drawing.
- **Inflation**: giving the silhouette depth, about as thick as each part is wide.
- **Atlas**: one texture with the front (the photo) and the back (the photo blurred).

## Requirements

### 1. Finding the drawing

1.1 THE core SHALL find a drawing on paper under uneven light, outlined or filled, at an intersection over union of at least 0.9 with the true shape.
1.2 A closed outline SHALL give a solid shape; only the largest piece SHALL be kept.
1.3 An image with transparency SHALL use its alpha.
1.4 THE core SHALL name each problem the person can fix: no drawing, touching the photo's edge, too small, faint lines; the page SHALL also name an unreadable photo and storage that refused the drawing.

### 2. The model

2.1 THE model SHALL be closed, at the declared height exactly, its base's centre at the origin, the drawing facing +Z, and pass the validator's scale and pivot checks (AS-01).
2.2 Each part SHALL be about as thick as it is wide; the person MAY set the thickness (ADR-004).
2.3 THE model SHALL have a main level within 50,000 triangles and a lighter level for crowds, both at the same size.
2.4 THE colours SHALL come from the photo: the front as drawn, the back blurred.
2.5 THE same photo SHALL give the same model.

### 3. In hello-ar

3.1 A drawing page, reached from the start screen before AR, SHALL take or pick a photo, show the outline found, set the height and thickness, turn the model in 3D, and open AR with it.
3.2 In AR, Settings › Modelo SHALL offer "Mi dibujo" once a drawing is kept; with it, Settings › Multitud SHALL make a crowd of the drawing (a shambling ring, a swaying group).
3.3 THE start screen's links SHALL keep the chosen language.

### 4. The Studio (Task 13, reduced scope; ADR-029)

4.1 THE view standard SHALL say, per subject class, which drawing to ask for next and why: at most 4 views, never the back for shape (ADR-004).
4.2 WITH a front and a side drawing, THE model SHALL take its width from the front and its thickness from the side, at the declared height; a top drawing SHALL cut it.
4.3 Each face SHALL take its colours from the view it faces.
4.4 `hk drawing build` SHALL write a validated asset folder from PNG or JPEG photos (with the camera's orientation applied), require the thickness with one view, refuse an unacceptable license before writing, and bake a crowd motion when asked.

### 5. Kiro in the Studio (Task 14; ADR-003)

5.1 THE `asset-artist` agent SHALL read the drawings and write `interpretation.json`; it SHALL never invent views or geometry, and it SHALL ask for at most one more drawing at a time with its reason.
5.2 THE Studio SHALL render five views without a GPU and score each view's outline against its drawing.
5.3 `review.json` SHALL hold Kiro's findings and verdict; a verdict "looks-right" SHALL NOT list an error; only a person SHALL approve, and an approval SHALL NOT pass a failing score.
5.4 THE Studio SHALL write `review.html`, the page the person opens: drawings, renders, scores, checks, Kiro's review and the next drawing.
5.5 Both files SHALL be checked against their schemas when saved.

## Correctness properties

- DW1 Segmentation: IoU ≥ 0.9 for random ellipses, outlined or filled, under a shadow; a stray mark is left out.
- DW2 Closed: every edge of the welded mesh belongs to exactly two triangles.
- DW3 Contract: `checkScale` and `checkPivot` find nothing for every level; the height (and the thickness, when given) is exact.
- DW4 Thickness follows width: a body 20 cells wide is more than 3 times thicker than an arm 4 cells wide, and the arm's height is about half its width.
- DW5 Determinism.
- DW7 Studio: a model's outlines match their drawings at IoU > 0.9; a different drawing scores below 0.85; the gates refuse a looks-right verdict with an error and an approval past a failing score.
- DW6 Views: a front circle and a side circle give a sphere within 6 % of its volume (the plain hull gives +27 %); the side sets the thickness; a top view lowers the volume; meshes are closed.

## Non-goals for T12

More than one view (T13), rigging and authored animation (T15), saving the model as asset files (T13), GPU shape models (T16, postponed).
