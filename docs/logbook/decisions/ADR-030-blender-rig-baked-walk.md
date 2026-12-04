# ADR-030: Blender rigs a drawn model headless and its walk is baked as a vertex animation texture

## Status

Accepted. 2026-12-04. Task: T15 (headless Blender scripts). Tier (b) of ADR-003; output in the format of ADR-027. The optional Blender MCP server is postponed: the scripts cover the judged path.

## Context

Drawn models have no skeleton (ADR-028, ADR-029). Crowds move them with code-written motions: a lean (`shamble`) or a float. A zombie that walks needs legs that swing, and that needs a rig. Blender is free, local and scriptable without a window (`blender -b -P`). The team's computer has Blender 5.3 (verified by the doctor). Judges may not have it.

Forces:

- **Where the bones go must come from the drawing.** Drawings differ: a child's cat has a huge head on thin legs.
- **Crowds play vertex animation textures** (ADR-027), not skeletons. The rig is a means to bake one.
- **Blender's importers and the kit's compressed GLBs.** Meshopt files store positions quantised in their mesh's frame, with the scale on the node; the lightest ghost level has a node scale of 0.1499 (measured). Passing GLB files through Blender's importer adds a format the kit does not control.
- **Automatic weights can fail** on thin or open shapes.

## Options

1. **Skinning in TypeScript.** No Blender, but it rebuilds what Blender already does well (weights, posing, an artist's later edits).
2. **Import the GLB into Blender**, rig, animate, export a skinned GLB. Gives three.js a skeleton, but crowds would need a second animation system, and the importer's vertex order is not guaranteed.
3. **Blender as a rigging and baking step.** Node gives Blender the welded positions and triangles of the lightest level, in a plain JSON file, with bones placed from the model's silhouette. Blender builds the mesh and the armature, weights with heat (falling back to distance weights), keys a cycle, and writes every frame's positions. Node maps them back to every GLB vertex and writes a vertex animation texture in each mesh's own frame.

## Decision

Option 3.

- **Bones (pure, `rig.ts`):** the model's front silhouette is rasterised from the most detailed level (a light level can merge thin legs into one line).
  - **Legs:** rows from the base that split in two, over at least 6 % of the height (a cat with a huge head has legs about 10 % of its height).
  - **Arms:** a band of rows at least 1.5 times as wide as the torso below and the neck above, or rows whose outer parts stand apart from the middle.
  - **Always:** hips and a spine.
- **Blender (`tools/cli/blender/rig_walk.py`):** a factory-startup session, no add-ons, no network. Heat weights first, distance weights when heat leaves more than 2 % of the vertices unweighted.
  - **`walk`:** legs ±0.45 rad, arms swinging, a 1.2 % bob.
  - **`zombie`:** legs ±0.30 rad, a lean of 0.14 rad, arms raised forward.
  - 24 frames at 12 fps by default. `--blend` keeps the rigged scene for an artist.
- **Baking:** positions are mapped back through the weld, then through the inverse of each node's matrix, so the shader's positions match the compressed GLB. The same fix applies to `hk assets vat`.
- **Without Blender:** `hk drawing animate` says where to get it, and code motions remain the free path.

## Consequences

- `npm run hk -- drawing animate <asset.json> --clip zombie` gives a drawn zombie a walk for crowds. Assets ship with the bake, so judges need no Blender.
- The earlier code-written loops were baked in each mesh's quantised units, not metres. The ghost's float moved about 6.7 times less than designed. Re-baked.
- Legs swing about the hip, but the feet are not planted (no inverse kinematics), and they slide a little.
- Single-line arms of a light level are often too thin to find. The spine and legs still move.
- Normals keep the rest pose (ADR-027).

## Sources

- Blender manual, command line arguments (`-b`, `-P`, `--factory-startup`, `--python-exit-code`): https://docs.blender.org/manual/en/latest/advanced/command_line/arguments.html (read 2026-12-04, **not verified** against 5.3's manual page; verified by running Blender 5.3.0).
- Baran, I., Popović, J. (2007). Automatic Rigging and Animation of 3D Characters. ACM TOG 26(3), article 72. https://doi.org/10.1145/1276377.1276467 (the heat-diffusion weights Blender's automatic weights follow).
- ADR-003, ADR-024, ADR-027, ADR-028, ADR-029.
