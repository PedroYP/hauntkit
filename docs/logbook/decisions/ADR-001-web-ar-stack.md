# ADR-001: Build the skeleton on WebXR, three.js and TypeScript

## Status

Accepted. 2026-12-02. Task: planning (applies from T02).

## Context

The skeleton must run the two proof apps on the team's phone (Xiaomi Redmi Note 11 Pro+ 5G, Android 12, Chrome 151, Google Play Services for AR 1.57, no time-of-flight sensor; **verified** with `npm run doctor`), be judged for free by people who mostly carry iPhones, and be usable by a non-technical creator on Windows. The judges open links; they do not install APKs.

## Options

1. **WebXR + three.js (web).** One URL; no store, no build for the user; iterate in seconds; same code path on Quest and Android XR browsers. Costs: no WebXR in Safari on iOS, no semantic labels, no persistent anchors, no ARCore Geospatial, image tracking not under active development in Chrome.
2. **Native Android (Kotlin + ARCore/SceneView).** Better tracking features (Geospatial, persistent Cloud Anchors, depth on GPU). Costs: Gradle toolchain is heavy for a vibecoder; judges must sideload an APK; no iPhone either.
3. **Unity + AR Foundation.** iPhone and Android natively, plus headsets via OpenXR. Costs: very heavy toolchain, iOS builds need a Mac or a cloud build and the Apple developer program; slow iteration; hard to drive from an agent.

## Decision

Option 1. Reach and iteration speed decide this project: the judging format is a URL, the non-technical author needs zero native tooling, and the agent can observe a web session live over the Chrome DevTools Protocol. The missing native features are handled by design (see ADR-002, ADR-006, ADR-007) instead of by platform.

## Consequences

- iPhone and desktop get a 3D preview mode with simulated location, built into the viewer, not an afterthought.
- Everything WebXR-specific lives behind a platform adapter so a native client can be added later without touching apps.
- WebXR needs HTTPS or localhost: development uses `adb reverse`; judging uses GitHub Pages.
- WebXR is not exposed inside Android WebViews, so wrapping the app with Capacitor or similar is not an option (**not verified** on our phone; reported by Chromium developers).
- Revisit if a must-have scene fails in Chrome on real hardware and a native API would fix it.

## Sources

- Google, "Hello WebXR" (ARCore with WebXR and three.js): https://developers.google.com/ar/develop/webxr/hello-webxr
- Immersive Web Working Group, WebXR Device API and AR Module: https://www.w3.org/TR/webxr/ and https://www.w3.org/TR/webxr-ar-module-1/
- Field note FN-001 (device inventory) in [field-notes.md](../field-notes.md).
