# Design: crowds (Task 11)

## Layers

```mermaid
flowchart TB
  subgraph pure["pure, property-tested"]
    F["crowd/formation.ts<br/>formation(), spreadOrder()"]
    B["crowd/budget.ts<br/>crowdCounts()"]
    S["crowd/motion.ts<br/>swayOffset() (C6)"]
    V["@hauntkit/assets vat.ts<br/>vatLayout(), vatTexel(), vatFrame(), half floats"]
  end
  subgraph three["three.js"]
    C["crowd/crowd.ts<br/>buildCrowd(): InstancedMesh per mesh"]
    M["crowd/motion.ts<br/>crowdMaterial(): onBeforeCompile"]
    L["@hauntkit/assets vat-loader.ts<br/>loadVat(): half-float DataTexture"]
  end
  MOD["crowd/module.ts<br/>createCrowdModule(): add, budget, floor, notice"]
  CLI["hk assets vat<br/>bake float / shamble"]
  MOD --> F & B & C
  C --> M
  CLI --> V
  L --> V
```

## Members

`formation(spec)` returns `Placement { x, z, yawRad, scale, phase }` on the crowd's y = 0 plane, in spread order:

- `cluster`: dart throwing in a disc (default radius 0.8 × spacing × √count + spacing / 2); darts land in random order.
- `ring`: the default radius makes neighbours one spacing apart (chord = 2 r sin(π / n)). A ring too small holds fewer.
- `line`: along x, centred.
- `grid`: centred cells, the centre first.

Bit-reversed order (`spreadOrder`) spreads every prefix of a ring or a line.

## Drawing

`buildCrowd(source, placements, { motion })` walks the source's meshes. For each, it copies the geometry and adds `hkPhase` (per member) and, for a VAT, `hkVertex` (the vertex's index in crowd order). It patches a copy of each material and makes an `InstancedMesh` with one matrix per member: the member's transform × the mesh's transform relative to the source. `show(n)` sets `count`. The bounding sphere grows by half the model's height so moving members are not culled early.

## Motion in the vertex shader

Both chunks run after `#include <begin_vertex>`, on `transformed` (the vertex in its mesh's coordinates), before the instance matrix applies.

- **Sway:** `k = clamp(y / h, 0, 1)^bend`, `a = 2π (hz t + phase)`, `x += A h k sin a`, `z += 0.5 A h k cos a`.
- **VAT:** `u = fract(t · speed · fps / frames + phase)` (clamped without loop), frames `f0`, `f1` and weight from `u × frames`. The texels are `(v mod width, f × rowsPerFrame + ⌊v / width⌋)`, read with `texelFetch` and blended.

Vertex order (crowd and baker agree): meshes in traversal order (glTF nodes in scene order, primitives in mesh order), vertices in buffer order, triangle primitives only.

## The VAT file

`<asset>-<name>.vat.bin`: little-endian half floats, RGBA per texel (A = 1), width = min(vertices, 2048), height = rowsPerFrame × frames ≤ 2048. Positions are in each mesh's own coordinates. The sample ghost's `float` loop: 931 vertices × 24 frames at 12 fps, 178,752 bytes.

## Budget and floor

On every frame the module compares `ctx.tier()` with the last tier and recounts on a change. The largest common share that fits is found by bisection. Crowds with `ground: 'floor'` take the viewer's floor height under their centre every frame.
