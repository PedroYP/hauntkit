# ADR-012: Request every WebXR feature as optional and decide after the session starts

## Status

Accepted. 2026-12-02. Tasks: T02, T03.

## Context

WebXR lets a page list `requiredFeatures` and `optionalFeatures` when it requests a session. If a required feature is not supported, the request is rejected, and the page learns nothing about which feature was missing. Apps declare required capabilities (for example hit-test) and optional ones (anchors, planes, depth, light).

## Options

1. Pass the app's required capabilities as `requiredFeatures`. Simple, but a rejection gives the user no reason and no fallback.
2. **Pass everything as `optionalFeatures`, read `session.enabledFeatures` once the session is running, build the capability object from it, and only then apply the app's requirements and fallback.**

## Decision

Option 2. The viewer can then always say which capability is missing ("Missing for AR: depth") and fall back to the 3D preview, as the capability layer requires (ADR-002). DOM overlay and hit-test are always requested because the viewer's own UI and placement need them.

## Consequences

- `xrFeaturesFor()` returns a de-duplicated list of optional features; a property test checks it never asks for non-XR capabilities.
- If `enabledFeatures` is missing in an older browser, the adapter must probe features by use (for example by creating a hit-test source) instead of assuming they were granted. To be verified in T03.

## Sources

- WebXR Device API, `XRSessionInit` and `XRSession.enabledFeatures`: https://www.w3.org/TR/webxr/#feature-dependencies
