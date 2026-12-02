# ADR-002: A capability object and platform adapters, with degradations declared per capability

## Status

Accepted. 2026-12-02. Tasks: T02, T03.

## Context

Phones differ in what WebXR grants: hit-test, anchors, plane detection, depth (CPU or GPU, and in which format), light estimation, DOM overlay, raw camera access. Some cost frame rate: on Android, requesting `camera-access` is reported to cost about 4 to 6 fps. Some do not exist at all on a platform (Safari on iOS has no WebXR). If each module probes features on its own, degradations become scattered and untestable, and adding another platform means editing every module.

## Options

1. Probe features ad hoc where they are used.
2. **One capability object resolved at session start, consumed by every module, and platform adapters (`webxr`, `preview`, `emulated`) that implement one interface.** The same idea as the "subsystems" of AR Foundation and the features manager of Babylon.js.
3. Abstract over a third-party framework that already wraps platforms.

## Decision

Option 2. Apps declare required and optional capabilities in their manifest; the viewer requests only those, resolves a capability object, and each module declares what it does without each capability (for example: no depth means no occlusion and a contact shadow only; no anchors means a session-relative pose plus realignment). All WebXR calls live in `packages/viewer/src/platform/webxr*`.

## Consequences

- The same app runs as full AR on Android and as a 3D preview elsewhere, with the reason shown to the user.
- Device tiers (high, medium, low) derive from capabilities plus the measured 90th-percentile frame-loop cost, and drive LOD, crowd size, shadows and occlusion.
- Tests run the stage machine against a fake adapter; IWER exercises the WebXR adapter on desktop.
- A native adapter is possible later without changing apps.

## Sources

- Unity AR Foundation manual (subsystems and platform support): https://docs.unity3d.com/Packages/com.unity.xr.arfoundation@6.1/manual/index.html
- Babylon.js WebXR features manager: https://doc.babylonjs.com/features/featuresDeepDive/webXR/webXRFeaturesManager
- Jibon et al. 2025, VRST, https://doi.org/10.1145/3756884.3766012, p. 5: only 6 of 52 commercial handheld AR apps (11.54 %) gave clear visual and auditory feedback for interactions or tracking events. A viewer can only explain a limitation it has modelled.
