# Requirements: crowds (Task 11)

## Introduction

Apps need many copies of one model: zombies made from drawings in Z-Day Drill, bacteria in Plaque Attack. Task 11 adds crowds to the viewer:

- formations that say where each member stands and which way it faces;
- instanced drawing, so draw calls do not grow with the crowd;
- motion in the vertex shader: a procedural sway, or a vertex animation texture baked for the model;
- a budget per quality tier, announced when it hides members.

Decision: ADR-027. Rules: CR-01 to CR-03 in `skeleton/docs/design-rules.md`.

## Glossary

- **Crowd**: many members copying one model, added by an app through the crowd module.
- **Member**: one copy, with its position on the crowd's floor, its yaw, its size and its motion phase.
- **Formation**: the rule that places members (`cluster`, `ring`, `line`, `grid`).
- **VAT (vertex animation texture)**: an animation stored as the position of every vertex of one level at every frame.

## Requirements

### 1. Formations

1.1 THE formation SHALL keep every two members at least the spacing apart.
1.2 THE formation SHALL never hold more members than asked. With its default size, a cluster, a ring, a line and a grid SHALL hold all of them.
1.3 Members SHALL stay inside the formation: a cluster's disc, a ring's circle, a line along x, a grid's cells.
1.4 THE same spec SHALL always give the same members. Members facing the centre SHALL face it.
1.5 Members SHALL come in an order whose every prefix covers the whole formation.

### 2. Drawing and budget

2.1 A crowd SHALL draw with one instanced mesh per mesh of its model, whatever the number of members.
2.2 THE module SHALL show, for each crowd, the same share of what it asked for, the largest share the tier's members and triangles allow, and at least one member.
2.3 A higher tier SHALL never show fewer members.
2.4 WHEN a lower tier hides members during the experience THE line SHALL say so once. WHEN the tier rises, members SHALL come back without an announcement.
2.5 THE module SHALL log `crowd-size` events and report crowds, members, draw calls and triangles in its telemetry.

### 3. Motion

3.1 Sway SHALL leave the base still and move no point beyond its reach. Members SHALL not move in step.
3.2 A VAT SHALL play in the vertex shader, blending two frames, each member at its own phase. A clip that does not loop SHALL hold its last frame.
3.3 THE crowd SHALL refuse a VAT whose vertex count differs from its model's.

### 4. The VAT format (asset contract)

4.1 `asset.json` SHALL list animations with their level, file, vertices, frames, fps, loop, encoding (`float16`) and texture width. The schema SHALL refuse an unknown level, a width that breaks the layout rule, and a texture taller than 2048 px.
4.2 THE validator SHALL check the file's size against the layout, and the vertex count against the level's GLB.
4.3 `hk assets vat` SHALL bake code-written motions (`float`, `shamble`) for any level. The sample ghost SHALL ship a `float` loop.

### 5. In hello-ar

5.1 Settings › Crowd SHALL offer none, a floating ring (VAT) and a swaying group (sway) of ghosts on the floor around the model. `?crowd=ring` or `?crowd=cluster` SHALL start with one.

## Correctness properties

- C1 Spacing: no two members of any formation stand closer than the spacing.
- C2 Count: never more than asked; the default sizes hold every member.
- C3 Bounds: members stay inside their formation; sizes within ±30 %; phases in [0, 1).
- C4 Determinism and facing: the same spec gives the same members; `center` faces the centre.
- C5 Budget: never above what was asked; within the tier except for single members; monotone in the tier; one crowd's triangles within the tier.
- C6 Sway: the base never moves; no point beyond the reach; phases differ.
- AS8 VAT layout: every vertex at every frame has its own texel inside the texture; the frames to blend stay in the clip; half floats round-trip within their precision.
- AS9 VAT in `asset.json`: the schema and the checks above.

## Non-goals for T11

Per-member levels of detail, avoidance of real obstacles, members walking routes (task 18), Blender-baked VATs (task 15), normals that follow the VAT.
