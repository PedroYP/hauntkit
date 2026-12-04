# Design: drawing to 3D in the browser (Task 12)

## Pipeline

```mermaid
flowchart LR
  P["photo (RgbaImage)"] --> D["downscale to 256"]
  D --> S["segmentDrawing<br/>local paper colour, Otsu, close, fill from the edge, largest piece"]
  S --> R["resampleMask<br/>96 and 40 cells, one empty cell around"]
  R --> I["inflate<br/>∇²u = −1, h = √(2u)"]
  I --> M["buildMesh<br/>front, back, wall; outline smoothed; exact size"]
  P --> T["drawingAtlas<br/>front: photo, colours bled; back: blurred"]
  M & T --> O["DrawingModel<br/>levels, texture, problems, sizeM"]
```

- `@hauntkit/drawing/core` is pure (no DOM, no three.js); `@hauntkit/drawing` adds the three.js helpers.
- Measured on desktop (Node 26, a 1024 × 960 photo): downscale 18 ms, segmentation 83 ms, inflation 32 ms (96 cells) and 6 ms (40), meshes 49 and 7 ms, atlas 192 ms.

## Mesh

- Cells are vertices. Each 2 × 2 block of cells gives two triangles (4 cells inside) or one (3 inside), counter-clockwise from +Z; the back is the same triangles reversed.
- Outline edges are front edges used by one triangle. Each gets a wall quad between its front and back copies, so the mesh is closed, and parts one cell wide keep a half-thickness of at least half a cell.
- Positions: x, y in cells, the outline smoothed by 3 passes (each vertex halfway to its outline neighbours' mean). Then x and y are scaled to the declared height (and the main level's width), y = 0 at the base, x centred. z = ±h × scale: the declared thickness, or round cross-sections.
- Normals come from the welded topology, so the front, the back and the wall meet without a lighting seam.
- UVs: the front maps the cell into the left half of the atlas, the back into the right half. The wall reads the front 1.5 cells inside the outline. v = 0 is the photo's top row (DataTexture without flip).

## hello-ar

- `drawing.html`, before AR. A photo is reduced to 768 px, built at once, and shown with its outline in orange next to the turning model. "Verlo en AR" keeps the reduced photo as JPEG in `localStorage` (`hk.hello-ar.drawing`) and opens `./?model=drawing`.
- `main.ts` rebuilds the model from the kept photo. With the drawing shown, the ring of the crowd uses the lighter level with `drawingMotion(model, 1, 'shamble')`, and the group uses sway.
