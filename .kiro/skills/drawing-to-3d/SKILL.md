---
name: drawing-to-3d
description: Turn drawings on paper into a 3D model for a HauntKit app, for free and on this computer. Covers the instant browser path (one photo, hello-ar's drawing page), the Studio path (2 to 4 drawings, a validated asset folder, renders, scores and a review page), which drawings to ask for and why, crowd motions, and approval. Use when someone wants a model, a character or a zombie from their drawings.
---

# Drawing to 3D

Two paths, both free and local (ADR-003). Talk to the person in their language; write files in English.

## Which path

| Need                                           | Path                                                                                                    |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Try a drawing now, on the phone                | **Instant:** hello-ar's drawing page (`drawing.html`), one photo, about a second on the phone (FN-035). |
| A model an app ships (judges get it pre-built) | **Studio:** `hk drawing studio`, 2 to 4 drawings, a validated asset folder.                             |

## How to draw (tell the person)

- Light paper, a dark marker or crayons, good light. One subject per sheet.
- Closed outline. Leave a margin: the drawing must not touch the photo's edge.
- Take the photo straight on, the whole sheet in view.
- For the Studio, draw each view at about the same height on its sheet:
  - **front:** a person or a zombie in an A-pose, arms a little away from the body;
  - **side:** the subject **facing right**;
  - **top** (animals, winged things, objects): seen from above, its front at the bottom of the page;
  - **back:** only for colours. It never improves the shape.

## Which drawings to ask for (ADR-004)

The view standard is data in `skeleton/packages/drawing/src/views.ts` (`VIEW_STANDARD`, `nextView`):

| Subject              | Ask, in this order         |
| -------------------- | -------------------------- |
| humanoid             | front, side, back (colour) |
| quadruped            | side, front, top           |
| winged or flat parts | front, side, top           |
| serpent              | top, side, front           |
| object               | front, side, top           |
| round                | front, side                |

- Ask for one more drawing at a time, with its reason ("the side tells how thick the body is").
- At most 4 views. Always ask for the real height.
- With only a front drawing, also ask for the thickness, or let the instant path make round cross-sections.

## Instant path

1. Start the dev server (the person runs it): `npm run dev -w @hauntkit/example-hello-ar`.
2. Open `http://localhost:5170/drawing.html` (on the phone through `adb reverse tcp:5170 tcp:5170`), or use the link "Dibujar un modelo" on the start screen.
3. Take the photo, check the orange outline, set the height and thickness, then press "Verlo en AR".
4. In AR: Settings › Modelo › "Mi dibujo"; Settings › Multitud makes a crowd of it.

## Studio path

1. Put the photos in a folder, for example `studio/zombie-ana/front.jpg` and `side.jpg`.
2. Run the `asset-artist` agent. It reads the drawings and writes `interpretation.json`. You can also write that file yourself (schema: `interpretationSchema` in `skeleton/packages/drawing/src/studio.ts`).
3. Build, render and score:
   ```
   npm run hk -- drawing studio studio/zombie-ana --out apps/z-day-drill/public/models/zombie-ana --author "Ana" --license CC-BY-4.0 --motion shamble
   ```
   This writes the asset (`asset.json`, two Meshopt levels and the crowd loop), `renders/`, `report.json` and `review.html`.
4. Open `studio/zombie-ana/review.html`: the drawings next to five renders, and each outline's score against its drawing. A score below 0.85 is an error.
5. The agent writes `review.json` with its findings. Only the person approves, after looking at the page.
6. Check the folder: `npm run hk -- drawing check studio/zombie-ana`. The hook `validate-studio-on-save` runs it on every save.

Without the agent, `hk drawing build <dir> --front … --side … --height 1.7 --id … --title … --author … --license …` builds the asset alone.

## Crowds

- **A walk (needs Blender, free):** `npm run hk -- drawing animate <asset.json> --clip zombie` (or `walk`). Blender finds the legs and arms in the drawing, weights them, and bakes the cycle (DW-08). Add `--blend` to keep the rigged scene for an artist.
- **Without Blender:** `--motion shamble` is a zombie's lurch and `--motion float` a ghost.
- The motion is baked on the lighter level, the one crowds draw.
- In an app:
  ```ts
  crowds.add({
    id,
    source: asset.levelObject(clip.level),
    formation,
    motion: { kind: 'vat', clip },
  });
  ```
  with `clip = await loadVat(asset, 'shamble')` (ADR-027).

## Licenses

- The person's own drawing: they choose. Suggest CC-BY-4.0, or CC0-1.0 for no conditions.
- The validator refuses unknown licenses; CC BY needs the author (ADR-024).
- A drawing by a child is credited the way the family chooses. Ask before writing a name.

## Limits (say them plainly)

- Rounded "plush" shapes. Holes between an arm and the body are filled when the outline closes around them.
- Legs swing from the hips, but the feet slide a little (no foot planting). Single-line arms are often too thin to rig.
- Records: `docs/logbook/decisions/ADR-028-instant-drawing-inflation.md`, `ADR-029-studio-views-fitted-inflation.md`; rules DW-01 to DW-07 in `skeleton/docs/design-rules.md`.
