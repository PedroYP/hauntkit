# ADR-027: Crowds drawn with instancing, moved in the vertex shader, sized by the quality tier

## Status

Accepted. 2026-12-04. Task: T11 (crowds).

## Context

Z-Day Drill needs many zombies made from drawings, standing where people should not be after an earthquake. Plaque Attack may need many bacteria. A phone running AR at 50 °C keeps about 18 to 20 frames per second (FN-033), so a crowd must cost little and must shrink when the phone slows down.

Forces:

- **Draw calls.** Each object in three.js is one draw call per mesh. A crowd of 120 ghosts as separate objects would add 240 draw calls (body and eyes).
- **Motion.** Models made from drawings have no skeleton, and skinning many members on the CPU costs every frame. GPU Gems 3, chapter 2 (Dudash 2007), draws large animated crowds with instancing and animation data stored in textures, read in the vertex shader (sources.md, section 8).
- **Budget.** ADR-002 says the device tier drives crowd size. ADR-024 caps one model at 100,000 triangles.
- **Nothing in silence.** If the phone hides members the person saw, the person should be told.

## Options

1. **One object per member (clones).** Simple, with per-member animation. Draw calls grow with the crowd.
2. **Merged geometry.** One draw call, but members cannot move separately, and memory grows with the crowd.
3. **Instancing with motion in the vertex shader.** One `InstancedMesh` per mesh of the model, so draw calls stay the same at any size. Members move in the shader, each with its own phase: a procedural sway, or a vertex animation texture (VAT) baked for the model. The quality tier decides how many members are drawn.

## Decision

Option 3.

- **Formations** are pure and seeded: `cluster`, `ring`, `line` and `grid`. Members keep a minimum spacing and face the centre, outwards, a point, the same way or a random way. They come in an order whose every prefix covers the whole formation, so a smaller crowd is the first members of the larger one.
- **Budget per tier** (our choice, to be measured): at most 24 members and 60,000 triangles at `low`, 60 and 150,000 at `medium`, 150 and 300,000 at `high`. All crowds keep the same share of what they asked for, and each keeps at least one member. A higher tier never shows fewer members.
- **Motion:**
  - **Sway** bends each member about its base. The top moves by 4 % of the model's height at 0.5 Hz, and the base never moves.
  - **VAT** plays an animation baked as the position of every vertex of one level at every frame. It is stored as RGBA half floats in `<asset>-<name>.vat.bin` and listed in `asset.json` under `animations`. The shader blends two frames, and each member starts at its own phase.
- **The format belongs to the asset contract.** The validator checks the file's size against the layout and the vertex count against the level. `hk assets vat` bakes code-written motions (`float`, `shamble`) for any model, so every model can move for free. Blender-baked animations (task 15) use the same format.
- **Announcement.** When a lower tier hides members during the experience, the line says "Menos figuras ahora, para que todo vaya fluido". When the tier rises again, members come back with no announcement.

Option 3 is the only one that keeps draw calls flat and memory small while every member moves on its own.

## Consequences

- An app adds crowds with `createCrowdModule().add({ source, formation, motion, ground })`. `ground: 'floor'` puts members on the known floor even when the content stands on a table.
- Members share one level of the model: no per-member level of detail yet. Normals keep the rest pose under VAT, so lighting does not follow the deformation.
- Each crowd copies its level's geometry (light levels, a few hundred kilobytes). A shared buffer could not be released safely, because three.js caches vertex array states per geometry.
- On the phone at `low`, the crowds did not lower the frame rate measurably: 16.8 fps without a crowd, 17.3 with 16 ghosts and 16.7 with 24 (FN-034, measured). The `medium` and `high` budgets are not measured on a phone yet.
- The decision is wrong if a crowd of `medium` size lowers the phone's frame rate by more than the tier rules allow, or if members in a large crowd overlap real obstacles the person cannot see past.

## Sources

- Dudash, B. (2007). Animated Crowd Rendering. GPU Gems 3, chapter 2. https://developer.nvidia.com/gpugems/gpugems3/part-i-geometry/chapter-2-animated-crowd-rendering (read 2026-12-04).
- three.js, `InstancedMesh`: https://threejs.org/docs/pages/InstancedMesh.html (read 2026-12-04).
- ADR-002 (tiers drive crowd size), ADR-024 (asset contract), FN-033 (frame rate on the phone).
