# Tasks: drawing to 3D in the browser (Task 12)

- [x] 1. `@hauntkit/drawing` package: `image.ts`, `segment.ts` (DW1), `inflate.ts` (DW4), `mesh.ts` (DW2, DW3), `texture.ts`, `drawing.ts` (problems, levels, `drawingManifest`)
- [x] 2. three.js helpers: `imageFromBlob` (photo orientation), `atlasTexture`, `drawingMesh`, `drawingMotion` (a crowd's shamble, ADR-027)
- [x] 3. The VAT bake moved to the asset contract (`vat-bake.ts`), shared by the browser and `hk assets vat`
- [x] 4. Viewer: `links` in the manifest, on the start screen, keeping the language
- [x] 5. hello-ar: `drawing.html` and `drawing-page.ts`; "Mi dibujo" in Settings › Modelo; a crowd of the drawing; `drawing.spec.ts`
- [x] 6. ADR-028; DW-01 to DW-05
- [x] 7. Phone check: a real drawing photographed with the phone, the time to build (577 ms), the model in AR (FN-035). The back's colours fixed after it. Not seen on the phone: a crowd of the drawing.
- [x] 8. T13 (reduced scope, ADR-029): `views.ts` (the view standard as data), `hull.ts` (fitted inflation, surface nets, a top view as a hull cut), `multiview.ts` (colours by facing view, one atlas), `hk drawing build` (PNG and JPEG with orientation, validated asset folder, optional crowd motion); `hull.test.ts`, `cli.test.ts`; DW-06
- [x] 9. T14: `render.ts` (five views without a GPU, outline IoU), `studio.ts` (`interpretation.json` and `review.json` contracts, gates), `hk drawing studio` (asset, renders, `report.json`, `review.html`) and `hk drawing check`; the `asset-artist` agent, the `drawing-to-3d` skill and the `validate-studio-on-save` hook; DW-07. Tried on the FN-035 cat: front IoU 0.958
- [x] 10. T15 (ADR-030): `rig.ts` (bones from the silhouette, welding), `tools/cli/blender/rig_walk.py` (heat weights with a distance fallback, `walk` and `zombie` cycles, optional `.blend`), `hk drawing animate`; VATs in each mesh's own frame (the ghost's float re-baked); `rig.test.ts`, the Blender test in `cli.test.ts`; DW-08. The optional Blender MCP server is postponed
