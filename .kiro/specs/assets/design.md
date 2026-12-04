# Design: asset contract, loader, levels of detail and validation (Task 10)

## Layers

```mermaid
flowchart TB
  subgraph pure["@hauntkit/assets/contract (pure, property-tested; browser and Node)"]
    S["schema.ts<br/>zod contract, JSON Schema export"]
    C["check.ts<br/>manifest × summaries → problems"]
    L["lod.ts<br/>screen share ↔ distance"]
    CR["credits.ts<br/>credit and credit line"]
  end
  subgraph web["@hauntkit/assets (browser)"]
    LD["loader.ts<br/>loadAsset(): GLTFLoader + MeshoptDecoder, THREE.LOD"]
  end
  subgraph node["@hauntkit/cli (Node, glTF Transform)"]
    I["inspect.ts<br/>GLB → summary"]
    V["validate: find asset.json, inspect, check, print"]
    LO["lod: simplify, meshopt, write counts"]
    G["sample ghost: a model written by code"]
  end
  LD --> S & L & CR
  V --> I & C & S
  LO --> I & S
  G --> LO
  HOOK[".kiro/hooks/validate-asset-on-save.json"] --> V
```

- The browser package never imports glTF Transform: the CLI reads GLB files in Node, and the pure checks are shared through the `./contract` export.
- `@hauntkit/assets` depends on `three` (the app's copy) and `zod`. `@hauntkit/cli` depends on `@gltf-transform/core`, `functions` and `extensions` 4.5.1 and `meshoptimizer` 1.3.0 (versions read from the npm registry on 2026-12-03).

## The summary the checks read

```ts
interface GlbSummary {
  file: string;
  bytes: number;
  min: Vec3;
  max: Vec3; // world bounds of the default scene
  triangles: number; // triangle-list primitives, counted per node instance
  materials: number;
  maxTexturePx: number; // 0 without textures
  extensions: string[]; // extensionsUsed
}
```

## Levels in three.js

`THREE.LOD` holds one child per level. `addLevel(object, distance, 0.15)` gets the distance from `levelDistances(sizeM.height, fovY, screens)`. The renderer updates the level every frame from the camera it draws with, which in AR is the XR camera. `fitToCamera(camera)` recomputes the distances when the field of view changes by more than 1°, because phones report their own camera intrinsics. Until then a 60° field of view is assumed.

Progressive loading starts with the last level: while it is the only one, three.js shows it at every distance. Each more detailed level is added when it arrives. `ready` resolves when all levels are in.

## Correctness properties

- **AS1 (schema):** every manifest built by the sample generator parses; a missing license, levels out of order, or a last level whose `screen` is not 0 are refused.
- **AS2 (distances):** distances grow as screen shares shrink. At each switching distance, the object's projected screen share equals the level's share.
- **AS3 (scale):** a level is flagged on exactly the axes off by more than 3 % (at least 5 mm). Bounds whose y and z are swapped relative to `sizeM` get the Z-up hint.
- **AS4 (pivot):** a base off y = 0, or a centre off x = z = 0, by more than 2 % of the size (at least 5 mm) is flagged, and never otherwise.
- **AS5 (license):** an unknown or missing license is an error; CC BY without author or source is an error; CC0, MIT and CC BY with author and source pass; NC and ND warn.
- **AS6 (budgets and counts):** the error and warning thresholds of 2.5 hold exactly at their boundaries, and a declared triangle count that differs from the summary's is an error.
- **AS7 (credit line):** the line contains the license, and either the attribution text or the title, the author and the source's host.

## hello-ar

`Settings › Model` is a level with an options item: Cube or Ghost. The ghost is loaded at start-up in the background from `public/models/ghost/asset.json`. Choosing it before it is ready switches when it arrives, and a failure is announced and keeps the cube. The model sits in a group named `hello-model`; the cube keeps its name `hello-cube` for the depth tests.
