# ADR-019: Sensors: WebXR first, device sensors only for a need they serve

## Status

Accepted. 2026-12-03. Tasks: T09 follow-up; applies to T17 (geo) and later.

## Context

The person asked that the kit work on many phones and use every sensor that helps. A phone browser offers two groups of sources.

- **WebXR features** inside the AR session: hit-test, planes, anchors, depth, light, DOM overlay and the camera image. The kit already requests all but the camera image, each as optional (ADR-012).
- **Device APIs** outside it: motion and orientation events, Generic Sensor classes, geolocation, battery, compute pressure, wake lock, vibration, memory class.

The review in [`skeleton/docs/sensors.md`](../../../skeleton/docs/sensors.md) found:

- **Gravity:** the AR session's world already has +Y up. Planes came back with +Y normals in every phone session (verified), so device gravity adds nothing in AR.
- **Floor and table heights:** the hard question here is where the floor is. No inertial sensor measures height. The answer comes from planes, the camera's height history, the other surfaces and the person (FN-022).
- **Camera image:** its specification calls it the WebXR feature with the highest privacy impact and asks apps not to request it if anything else will do. Its frame-rate cost is not measured.
- **Depth hardware:** no API tells whether a phone's depth comes from a time-of-flight sensor or from motion. On the team's phone, which has none, a hand held still was never in the depth map (FN-020).
- **Device APIs on the phone:** Compute Pressure gave no reading in any of 506 telemetry samples. Battery and wake lock worked in all of them (FN-022, measured).

## Options

1. **Read every sensor that exists:** maximal data, but more permissions, power and fingerprinting surface, with no consumer for most readings.
2. **WebXR first; a device sensor only when a named need has no WebXR answer** (chosen). Each source in `sensors.md` lists the need it serves, its fallback and its evidence.
3. **WebXR only:** simplest, but then outdoor modes have no compass heading and the quality caps lose battery and pressure.

## Decision

Option 2.

- The kit keeps every WebXR feature optional and degrades per feature.
- It uses the platform's semantic plane labels when present, below the person's correction.
- The orientation capability reports `absolute` when a compass-referenced source exists, for the geo package.
- It does not request the camera image, and does not use vibration during AR.
- Motion sensors stay unused in production. Development builds count motion events during AR (`telemetry().sensors.motionHz`), to measure whether they keep arriving there.

## Consequences

- No new permission prompt, and nothing extra running in production builds.
- The geo package (task 17) gets its heading from the `absolute` capability.
- A reference photo for saved points stays an opt-in candidate. It needs a measured frame-rate cost and a clear benefit first.
- Phones without plane detection get placement without surface names. A floor estimate from hit-test samples would help them; it waits for such a phone to test.
- **How we would know this is wrong:** a phone session where a need goes unmet and a device sensor would have met it. One example is a recovery cause that only the gyroscope could name.

## Sources

- WebXR Plane Detection Module: https://immersive-web.github.io/plane-detection/ (read 2026-12-03).
- WebXR Raw Camera Access Module, section 5: https://immersive-web.github.io/raw-camera-access/ (read 2026-12-03).
- Chrome for Developers, Generic Sensor API: https://developer.chrome.com/docs/capabilities/web-apis/generic-sensor (read 2026-12-03).
- Chrome 147 beta (plane detection): https://developer.chrome.com/blog/chrome-147-beta (read 2026-12-03).
- FN-020, FN-022; ADR-002, ADR-012.
