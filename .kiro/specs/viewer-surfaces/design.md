# Design: surfaces and scanning (Task 6)

## Layers

```mermaid
flowchart TB
  subgraph platform["Platform adapters"]
    W["webxr.ts<br/>detectedPlanes → PlaneObservation[]"]
    P["preview.ts<br/>simulated floor and table"]
  end
  subgraph pure["Pure (property-tested), src/surfaces/"]
    G["polygon.ts<br/>area, centroid, point in polygon, grid coverage"]
    T["tracker.ts<br/>stable, forgotten, hysteresis, id inheritance"]
    C["classify.ts<br/>floor, table, wall, side, ignored, doubt"]
    F["floor.ts<br/>floor memory"]
    S["system.ts<br/>one step per frame: track → classify → floor"]
    R["candidate.ts<br/>grace period, snap to surface"]
    E["one-euro.ts (src/filters/)"]
    Q["guidance.ts<br/>scanning hint"]
  end
  subgraph dom["three.js and DOM"]
    O["ui/surface-overlay.ts<br/>faint fills per surface"]
    K["ui/surface-chips.ts<br/>one-line labels"]
  end
  W & P -->|FrameInfo.planes| S
  S --> T & C & F
  APP["app.ts"] --> S & R & E & Q & O & K
```

## Data

```ts
interface PlaneObservation {
  id: string; // platform object mapped to a counter
  orientation: 'horizontal' | 'vertical';
  pose: Pose; // plane space: local +Y is the normal
  polygon: [number, number][]; // plane-local (x, z), y = 0
  centre: Vec3; // world
  normal: Vec3; // world, unit
  areaM2: number;
  extentM: [number, number];
  outlineXZ: [number, number][]; // world footprint (horizontal planes)
}

interface Surface {
  key: string; // `s1`, `s2`… survives platform id changes
  platformId: string;
  firstSeenMs: number;
  lastSeenMs: number;
  updates: number;
  stable: boolean;
  published: PlaneObservation; // after hysteresis
  correction?: 'floor' | 'table' | 'wall' | 'ignored';
}

interface ClassifiedSurface {
  key: string;
  kind: 'floor' | 'table' | 'wall' | 'side' | 'ignored';
  doubt: boolean;
  chip: boolean;
  heightAboveFloorM?: number;
  reason?: 'user' | 'reflection' | 'too-low' | 'below-floor' | 'small';
}
```

## Thresholds

| Name                  | Value                                                                                  | Source                                                                                               |
| --------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Stable                | ≥ 5 updates and ≥ 1 s                                                                  | Nuernberger et al. 2016, p. 3 (five frames); the 1 s age is ours                                     |
| Forget                | 2 s unseen, not used                                                                   | Nuernberger et al. 2016, p. 3 (one second); doubled for phones (ours)                                |
| Hysteresis            | 1 cm, 1.5°, 2 cm                                                                       | ours                                                                                                 |
| Floor candidate       | ≥ 1.0 m below, or ≥ 1.2 m² and ≥ 0.3 m below                                           | ours (people hold phones at 1.0 to 1.6 m)                                                            |
| Impossible floor      | > 2.2 m below                                                                          | ours                                                                                                 |
| Table vs floor        | 8 cm                                                                                   | ours                                                                                                 |
| Wall / side / no chip | 0.3 / 0.15 m²                                                                          | ours                                                                                                 |
| Reflection            | ≥ 60 % covered by ≥ 1.0 m² planes ≥ 12 cm above; grid 5 cm                             | ours                                                                                                 |
| Floor memory          | lower ≥ 0.5 m²; raise ≥ 1.0 m² for 10 s, only when nothing holds the floor within 8 cm | ours; the support condition came from the emulated room (a 1.25 m² low table 1.0 m below the camera) |
| Candidate grace       | 300 ms                                                                                 | FN-006 (dropouts of one or two frames)                                                               |
| Snap                  | ≤ 5 cm                                                                                 | ours; the hit-to-plane offset is measured on the phone (field note)                                  |
| 1€ filter             | min cutoff 1.5 Hz, β 4, derivative cutoff 1 Hz                                         | Casiez et al. 2012 (filter); values ours                                                             |

Every "ours" value is a design choice to be checked against field notes, not a published number.

## Per frame (app.ts)

1. The adapter puts `planes` in `FrameInfo` (WebXR: only when plane detection was granted; preview: a simulated floor and table).
2. `stepSurfaces` runs the tracker, the classifier and the floor memory, and returns events (stable, kind changed, forgotten).
3. The hit-test candidate goes through the grace period, then `snapCandidate` (height of the surface under it), then the 1€ filter for the reticle only. Placement uses the snapped, unfiltered pose.
4. While scanning: the overlay and chips are updated, the bar's surface button names the surface under the reticle, and the line shows `scanHint`.

## Placement

- `requestPlacement(target)` passes the effective candidate. The WebXR adapter anchors with this frame's hit result when there is one (the anchor can follow the plane), and with `frame.createAnchor(pose)` during the grace period. The snap offset is applied to the content inside the anchor (`content.position.y`), so the anchor stays attached to the plane.
- `onPlace` reports `floor`, `table` or `wall` from the classifier when the candidate lies on a known surface.

## Corrections

The bar's surface button opens a level with four options (Floor, Table, Wall, Not a surface). The choice is stored on the surface (`correction`), outranks detection, marks the surface as in use, and is announced with a notice. Marking a floor sets the floor memory to that height as a user floor.
