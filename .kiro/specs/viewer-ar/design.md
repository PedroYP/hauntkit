# Design: Real AR (Task 3)

## Flow

```mermaid
sequenceDiagram
  participant U as User
  participant App as createARApp
  participant PM as placement (pure)
  participant XR as WebXRAdapter
  U->>App: Start AR (gesture)
  App->>XR: start(host): requestSession (no await before it)
  XR-->>App: capabilities from enabledFeatures
  App->>PM: start → scanning
  loop every XR frame
    XR->>App: onFrame{tracking, candidate}
    App->>PM: candidate(present)
  end
  U->>XR: tap → select
  XR->>App: onSelect(t)
  App->>PM: select(t) → effect requestPlacement
  App->>XR: requestPlacement()
  XR->>XR: next frame: hit.createAnchor(), pose
  XR->>App: onPlace{pose, facingYaw}
  App->>PM: placed → experience
  loop
    XR->>App: onAnchorPose(pose)
  end
```

## Modules

| File                   | Role                                                                                            | Pure |
| ---------------------- | ----------------------------------------------------------------------------------------------- | ---- |
| `placement.ts`         | stage and placement reducer with effects; guard and capture rules                               | yes  |
| `geometry.ts`          | `faceUserYaw`, `surfaceOrientation`, quaternion helpers on plain arrays                         | yes  |
| `platform/webxr.ts`    | the only file that calls WebXR: session, reference spaces, hit-test source, anchors, frame loop | no   |
| `platform/emulated.ts` | lazy: installs IWER + synthetic room, then reuses the WebXR adapter                             | no   |
| `ui/reticle.ts`        | ring at the candidate, coloured by orientation                                                  | no   |
| `ui/hints.ts`          | one-line coaching hint during scanning                                                          | no   |

## Content orientation

`anchorRoot` follows the anchor pose. At placement, `content.quaternion = inverse(anchorQuat) × yaw(faceUserYaw)`, so the content faces the user and still moves with the anchor if the platform corrects it.

## Surface orientation

The hit pose's local +Y is the surface normal. With `ny = 1 − 2(qx² + qz²)`: horizontal if `ny ≥ 0.7`, vertical if `|ny| ≤ 0.35`, otherwise other (slopes, ceilings).
