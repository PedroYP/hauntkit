# Design: tracking, recovery, light and adaptive quality (Task 7)

## Layers

```mermaid
flowchart TB
  subgraph platform["Platform adapters (src/platform/)"]
    W["webxr.ts<br/>pose or null, emulatedPosition,<br/>session visibility, light estimate"]
    D["device.ts<br/>wake lock, battery, compute pressure,<br/>page visibility"]
  end
  subgraph pure["Pure (property-tested)"]
    R["tracking/recovery.ts<br/>ok → wobble → lost → resuming"]
    C["tracking/cause.ts<br/>hidden, dark, fast, unknown"]
    M["tracking/moves.ts<br/>moves above 5 cm"]
    L["light/estimate.ts<br/>smoothing, scale, tint"]
    Q["quality/controller.ts<br/>tier down 3 s, up 15 s, caps"]
    I["session/idle.ts<br/>warn 60 s, end 90 s"]
    K["tracking/care.ts<br/>one step per frame: combines the above"]
  end
  W -->|FrameInfo| K
  D --> K
  K --> R & C & M & L & I
  APP["app.ts"] --> K & Q
  APP -->|line, buttons, levels| BAR["ui/bar.ts"]
  APP -->|intensity, colour, direction| LIGHTS["three.js lights"]
```

`care.ts` owns no DOM and no platform object: it takes a frame and returns what the app must do (line text, notices, buttons to offer, content visibility, light, events, end the session). `app.ts` applies it.

## Data

```ts
type TrackingState = 'initializing' | 'tracking' | 'limited' | 'lost';
type LossCause = 'hidden' | 'dark' | 'fast' | 'unknown';

interface FrameInfo {
  // existing fields …
  /** Session visibility (WebXR `visibilityState`); undefined when the platform has none. */
  visibility?: 'visible' | 'visible-blurred' | 'hidden';
  /** Light estimate this frame, when light estimation was granted and the platform has one. */
  light?: LightSample;
}

interface LightSample {
  primary: Vec3; // RGB of the main light, linear, >= 0
  direction: Vec3; // unit vector towards the light
  ambient: Vec3; // RGB of the first spherical harmonics coefficient
}

interface RecoveryState {
  phase: 'ok' | 'wobble' | 'lost' | 'resuming';
  lossStartMs?: number;
  resumeStartMs?: number;
  trustedFrames: number;
  strip: boolean; // shown from 0.9 s until ok
  options: boolean; // from 5 s
  stale: boolean; // from 9 s
  cause?: LossCause;
}
```

## Thresholds

| Name               | Value                                                    | Source                                                                                                                                                 |
| ------------------ | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Strip delay        | 0.9 s                                                    | ours: half the median tracking error of 1.8 s (Mulloni et al. 2012, p. 3), and under ARCore's 1.0 to 1.4 s relocalisation (Scargill et al. 2022, p. 5) |
| Options            | 5 s                                                      | ours                                                                                                                                                   |
| Stale placement    | 9 s                                                      | ours; drift after a pause or after putting the phone down reached 16.2 and 31.1 cm (Scargill et al. 2022, p. 4)                                        |
| Resume             | 5 trusted frames and 0.5 s                               | ours; five frames as in TR-01 (Nuernberger et al. 2016, p. 3)                                                                                          |
| Announced move     | > 5 cm                                                   | ours; the 5 cm snap limit of TR-07                                                                                                                     |
| Fast motion        | > 150°/s or > 1.2 m/s in the 0.4 s before the loss       | ours; ARCore names "excessive motion" as a cause (TrackingFailureReason)                                                                               |
| Dark               | < 25 % of the session's reference light, or < 0.02       | ours; ARCore names "insufficient light" as a cause. The absolute value is to be measured on the phone                                                  |
| Light smoothing    | time constant 0.6 s; reference 20 s                      | ours                                                                                                                                                   |
| Light scale        | 40 % to 150 %                                            | ours                                                                                                                                                   |
| Quality down / up  | slow for 3 s / fast for 15 s                             | ours; the asymmetry avoids oscillation                                                                                                                 |
| Slow / fast frames | loop p90 > 28 ms or interval p90 > 50 ms / < 14 and < 40 | ours; 28 ms is `LOOP_BUDGET_MS.lowerOne` from T02                                                                                                      |
| Low battery        | ≤ 15 %, not charging                                     | ours (Android's own battery saver prompt uses the same level by default; **not verified** by a source)                                                 |
| Idle warning / end | 60 s / 90 s without touch, within 2 cm and 2°            | ours; FN-013 (a session left on heated the phone to 54.8 °C)                                                                                           |

Every "ours" value is a design choice to be checked against field notes.

## Per frame (app.ts)

1. The adapter fills `tracking`, `viewer`, `visibility` and `light`.
2. `care.frame(...)` runs recovery (with the cause), the move watch, light smoothing and the idle count.
3. The app applies the output:
   - `anchorRoot.visible = placed && contentVisible`;
   - the bar context uses `uiTracking` (`lost` only while the strip shows), so a short loss does not make controls flicker;
   - the line shows the recovery or idle text with a warning tone, otherwise the scanning hint;
   - notices: "Back on track", "the content moved N cm";
   - a root button "Place again" while `showReplace`; a viewer level "Is it where it was?" when `askStale`;
   - lights: `sun.intensity = 1.6 × scale`, `hemisphere.intensity = 1.4 × scale`, sun colour from the tint and position from the direction;
   - `endSession: 'idle'` calls `ctx.exit()` and the start screen says why.
4. Once a second, `stepQuality` reads the frame statistics, battery and pressure. A change calls `onQualityChange`, resets the statistics (so old slow frames do not cause a second drop) and adjusts the surface fills (8, 6, 3) and, in the 3D view, the pixel ratio (2, 1.5, 1).

## Light

The light estimate's scale is unknown across phones, so the viewer uses it relatively: the intensity follows the ratio between the current level (smoothed over 0.6 s) and a slow reference (20 s, updated only while tracking), within 40 % to 150 %. The tint is the main light's colour normalised to its brightest channel and mixed half with white. The raw level goes to telemetry so the absolute dark threshold can be set from a phone measurement.

## Development helpers

`window.__hk.simulate` (development builds only):

- `loss(ms, tracking = 'lost')`: frames report no trusted pose for `ms`;
- `anchorMove([dx, dy, dz])`: the anchor reports a pose moved by that much;
- `idleFor(ms)`: the idle count behaves as if `ms` had already passed without use.
