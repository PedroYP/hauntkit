# Design: marks, spaces, far placement (Task 9)

## Layers

```mermaid
flowchart TB
  subgraph pure["Pure (property-tested), src/places/"]
    F["far.ts<br/>ray ∩ floor, uncertainty"]
    A["align.ts<br/>frame from A and B, realignment, checks, error"]
    M["marks.ts<br/>add, undo, remove, clear, limits"]
    S["space-schema.ts<br/>zod contract for saved spaces"]
  end
  subgraph dom["three.js and DOM"]
    MM["marks-module.ts<br/>createMarksModule(): pins, labels, bar level"]
    SM["spaces-module.ts<br/>createSpacesModule(): two-tap flows, storage"]
  end
  APP["app.ts<br/>far candidate, ctx.candidate(), ctx.setAiming()"] --> F
  MM --> M & A
  SM --> A & S & MM
```

## Viewer additions

- `ctx.candidate()`: the current effective candidate (near or far), with `far`, `distanceM`, `uncertaintyM` and the surface kind under it.
- `ctx.setAiming(owner, on, surface)`: a tool aims with the reticle outside scanning; while any tool aims, the reticle shows and candidates of `surface` orientation are accepted. Tools act through bar buttons at the reticle, never by taps on the scene (UI-01), so no tap capture is needed.
- Phase `session`: visible in scanning and in the experience, hidden while tracking is lost (UI-08).

## Data

```ts
interface Mark {
  id: string; // m1, m2…
  kind: string;
  p: [number, number, number]; // frame coordinates
  orientation: 'horizontal' | 'vertical';
  far: boolean;
  atMs: number;
}

interface Space {
  version: 1;
  appId: string;
  id: string;
  separationM: number; // A–B, horizontal
  heightsM: [number, number]; // A and B above the floor, when known
  pointSurfaces?: [Kind, Kind]; // what A and B lay on (floor, table, wall, side), when known (3.7)
  marks: Mark[];
  savedAt: string; // ISO
}
```

## Frame and realignment

From A and B (world, horizontal components): yaw θ = atan2(Bz − Az, Bx − Ax) measured so that the frame's +x points from A to B; frame → world: rotate about y by θ, then add A. Realignment uses the new A′, B′ the same way, so a saved frame point maps to world with the new transform. Heights: the frame's y is relative to A, so a different A height moves every mark by the same offset.

## Thresholds

| Name                | Value                       | Source                                                                           |
| ------------------- | --------------------------- | -------------------------------------------------------------------------------- |
| Far: min depression | 3°                          | ours; at 1.4 m camera height, 3° reaches about 27 m                              |
| Far: max distance   | 60 m (manifest)             | ours; ADR-007 needs 20 to 40 m                                                   |
| Pitch error         | 0.5°                        | ours (to be measured against a tape on site)                                     |
| Separation          | ≥ 0.5 m                     | ours: at 0.5 m, a 2 cm tap error turns the frame by up to 4.6°                   |
| Mismatch            | max(5 cm, 5 %)              | ours                                                                             |
| Tap error           | 2 cm                        | ours; FN-014 measured hit-to-plane offsets of 0 to 0.1 cm, taps add aiming error |
| Marks               | 200 max, 12 kinds, 6 labels | ours                                                                             |

## Not in this task

Per-mark anchors. Marks live in session coordinates (or the space frame) and drift with the session's map; "Volver a alinear" fixes drift at any time. Persistent or cloud anchors are not available in phone WebXR.
