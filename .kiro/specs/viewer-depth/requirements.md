# Requirements: depth and occlusion (Task 8)

## Introduction

ARCore's Depth API estimates, for every camera pixel, how far the scene is, from the phone's motion ("depth from motion"). It is most accurate from about 0.5 to 5 m, needs the phone to move before it is valid, and is imprecise on blank walls (https://developers.google.com/ar/develop/depth, read 2026-12-03). The team's phone supports it (https://developers.google.com/ar/devices, read 2026-12-03). WebXR passes it to the page as a small depth buffer per frame (WebXR Depth Sensing, https://immersive-web.github.io/depth-sensing/, read 2026-12-03).

Task 8 adds an **optional module** that apps switch on: real things in front of virtual content hide it (occlusion), without the floor cutting the bottom of the content, and apps can ask for the distance, the 3D point and the surface normal under a screen point. Depth costs power on a phone that already heats quickly (FN-017), so it runs only while something uses it.

## Glossary

- **Depth frame**: one depth buffer with its size, the factor to metres and the transform from view to buffer coordinates.
- **View coordinates**: `(u, v)` in [0, 1], origin at the top left of the view, `v` growing downward.
- **Depth**: distance from the camera plane, not from the camera centre (Depth Sensing spec, section 4). 0 means invalid.
- **Floor band**: a height range around the known floor inside which depth never hides content.

## Requirements

### 1. Availability

1.1 THE viewer SHALL request depth only when the manifest lists `depth` as a capability, on the CPU path (`cpu-optimized`), preferring `luminance-alpha` (the format every implementation must support).
1.2 WHEN depth is not granted, or only on the GPU path, THE module SHALL report `unavailable` and the app SHALL work as without it.
1.3 THE module SHALL report its state: `off` (not used), `unavailable`, `waiting` (no valid data yet: the phone must move), `ok` or `stale`.

### 2. Occlusion

2.1 WHEN occlusion is on AND the depth frame is at most 250 ms old THE viewer SHALL hide virtual content wherever the real scene is closer to the camera.
2.2 Real depth SHALL be pushed away from the camera by a bias of 2 cm + 2 % of the distance, at most 6 cm, so content resting on a surface is not cut by depth noise.
2.3 Invalid depth (0) and depth beyond 6 m SHALL never hide content.
2.4 Depth points within the band of the known floor, or of the surface the placed content rests on while the camera is at least 5 cm above it (FN-020), SHALL never hide content: the band is 1.4 × the 75th percentile of those planes' depth noise + 1 cm, between 2.5 and 12 cm, measured at most every 0.5 s from at least 12 points within 10 cm of them; until measured it is 5 cm (FN-019).
2.5 Depth older than 250 ms SHALL NOT hide anything (no occlusion is better than occlusion in the wrong place).

### 3. Queries

3.1 THE module SHALL answer, for a screen point: the depth, the world point, and the surface normal estimated on a ring of neighbours with outliers removed (DepthLab, Du et al. 2020, Algorithm 1, p. 6).
3.2 Queries SHALL refuse depth frames older than 800 ms and invalid points, returning nothing rather than a guess.
3.3 Placement SHALL keep using planes and hit-test: depth maps are point samples, not surfaces (Du et al. 2020, p. 8).

3.4 (After FN-024 and FN-025.) WHILE content is placed, depth is at most 800 ms old AND the camera is at least 5 cm above the content's base, THE module SHALL measure every 500 ms the median height of depth points within 60 cm horizontally and 20 cm vertically of the base, with at least 12 points whose interquartile range is at most 4 cm, starting 2 s after depth became fresh. Four measurements in a row within 2 cm SHALL confirm a height. WHEN the confirmed height is 3 cm or more from the base THE viewer SHALL move the content onto it vertically and announce it, and the check SHALL NOT move it again for 3 s. WHEN the content rests on the floor THE floor memory SHALL take the confirmed height, and planes SHALL NOT move it. Placement itself still uses planes and hit-test (3.3); the check uses many points, not one sample.

### 4. Cost

4.1 Depth sensing SHALL be paused while nothing uses it: before content is placed, when occlusion is off and no query was made in the last 2 s, and at the `low` quality tier unless the app keeps it there (`lowTier: 'keep'`). It SHALL resume when needed; pause and resume SHALL be called inside an XR animation frame (FN-019). WHEN occlusion pauses for the tier THE line SHALL say so.

### 5. Diagnostics

5.1 Telemetry SHALL include the module state, the buffer size, the age of the last frame, the share of valid points and the floor band.
5.2 Development builds SHALL be able to inject a depth frame (for example a wall at a given distance) so occlusion can be tested on a desktop.

## Correctness properties

- D1 Bias: always between 2 and 6 cm, never decreasing with distance.
- D2 Floor band: always within [2.5, 12] cm, equal to the formula when it is inside, never decreasing when the noise grows.
- D3 Sampling: an invalid or out-of-range point gives nothing; a valid one gives the buffer value times the factor, at the transformed coordinates.
- D4 Geometry: projecting an unprojected point returns the same view coordinates and depth.
- D5 Normals: on a synthetic plane the ring normal is within 2° of the plane's normal, has unit length and faces the camera, also with one outlier point.
- D7 Support height: points of a floor within the window give its height whatever stands outside it; fewer than 12 near points, or a spread over 4 cm, give none.
- D8 Confirmation: a height is confirmed only after four measurements in a row within 2 cm, and it lies within them; a missing measurement starts over.
- D6 Freshness: occlusion uses a frame exactly when it is at most 250 ms old; queries exactly when at most 800 ms old.
