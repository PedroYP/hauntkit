# Design: depth and occlusion (Task 8)

## Layers

```mermaid
flowchart TB
  W["platform/webxr.ts<br/>getDepthInformation(view) → DepthFrame (copied)<br/>pause / resume depth sensing"]
  subgraph pure["Pure (property-tested), src/depth/"]
    F["frame.ts<br/>sample at view coordinates, metres buffer"]
    G["geometry.ts<br/>unproject, project, ring normal"]
    R["rules.ts<br/>bias, floor band, freshness, activity"]
  end
  O["depth/occlusion-pass.ts (three.js)<br/>full-screen quad writing depth only"]
  M["depth/module.ts<br/>createDepthModule(): a ViewerModule with queries"]
  W -->|FrameInfo.depth| M
  M --> F & G & R & O
  APP["app (hello-ar)"] -->|modules: [depth]| M
```

## Data

```ts
interface DepthFrame {
  width: number;
  height: number;
  data: Uint16Array | Float32Array; // copied: the platform buffer is valid only during the frame
  rawValueToMeters: number;
  /** normDepthBufferFromNormView, column-major 4 × 4. */
  uvTransform: Float32Array;
  timeMs: number;
}
```

## Occlusion pass

A full-screen quad drawn first (`renderOrder` −1000), writing depth only (`colorWrite: false`, `depthTest: false`). For each fragment:

1. View coordinates `(u, v) = (x, 1 − y)` of the quad; buffer coordinates through `uvTransform`.
2. `d` = depth in metres (a float texture updated from the CPU buffer). `d = 0` or `d > 6 m`: discard.
3. Floor and support band: the world point `(x, y, z)` is rebuilt from `d`, the projection and the camera's world matrix; `|y − floorY| < band` or `|y − supportY| < band`: discard.
4. `d' = d + bias(d)`; `gl_FragDepth` is the depth `d'` would have through the camera's projection.

Every virtual object then passes the depth test only where it is closer than the biased real depth. The reticle ignores depth (`depthTest: false`), so aiming is never hidden.

## Thresholds

| Name               | Value                                                                              | Source                                                                                         |
| ------------------ | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Bias               | 2 cm + 2 % · d, at most 6 cm                                                       | ours; SnapToReality drew content about 5 cm towards the viewer (Nuernberger et al. 2016, p. 5) |
| Usable range       | up to 6 m                                                                          | ours; ARCore: most accurate from 0.5 to about 5 m                                              |
| Floor band         | 1.4 × noise p75 + 1 cm, in [2.5, 12] cm, floor and support plane                   | ours; 20 cm was too wide on the phone (FN-019)                                                 |
| Band measurement   | every 0.5 s, ≥ 12 points within 10 cm                                              | ours (30 cm counted furniture as floor noise, FN-019)                                          |
| Freshness          | 250 ms for occlusion, 800 ms for queries                                           | ours                                                                                           |
| Ring normal        | 8 neighbours, radius 2 % of the view, outliers removed beyond 30°, then beyond 10° | Du et al. 2020, Algorithm 1, p. 6 (ring neighbourhood and outlier culling); values ours        |
| Idle query timeout | 2 s                                                                                | ours                                                                                           |

## Activity

`depthWanted = occlusionOn && placed && tier !== 'low' || queriedWithin2s`. The module calls `ctx.setDepthActive(wanted)`; the WebXR adapter maps it to `pauseDepthSensing()` / `resumeDepthSensing()` when the browser has them.
