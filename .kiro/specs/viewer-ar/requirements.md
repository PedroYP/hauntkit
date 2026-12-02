# Requirements: Real AR (Task 3)

## Introduction

Task 3 makes the viewer run in AR on the phone: a WebXR adapter that owns every WebXR call, the stage machine (intro, scanning, experience), placement with a reticle and anchors, an emulated adapter for desktop tests, and a workflow that publishes the example over HTTPS.

## Glossary

- **Candidate**: the current hit-test result under the screen centre that the content could be placed on.
- **Capture**: a UI mode that owns touches (a menu, a marking tool); while any capture is active, a tap must not place content.
- **Control touch**: a touch on a viewer control; the WebXR `select` that the same touch may produce must not place content.

## Requirements

### 1. Session

1.1 WHEN the user presses Start AR THE adapter SHALL request an `immersive-ar` session in the same user gesture, with every feature optional (ADR-012) and the viewer overlay as DOM overlay root.
1.2 IF the session request fails (denied camera, unsupported) THEN THE viewer SHALL fall back to the 3D preview and say why.
1.3 WHEN the session starts THE viewer SHALL build the capability object from the granted features; IF a required capability is missing THEN it SHALL end the session and fall back to the preview naming what is missing.
1.4 WHEN the session ends (back button, system) THE viewer SHALL return to the intro stage without losing its configuration.

### 2. Stages

2.1 THE viewer SHALL expose its stage on `body[data-stage]` and recompute it in the same step in which placement changes.
2.2 WHILE scanning without a candidate THE viewer SHALL show a one-line coaching hint; WHILE scanning with a candidate it SHALL show where a tap will place.
2.3 THE app's content SHALL be hidden until placed.

### 3. Placement

3.1 THE viewer SHALL show a reticle at the candidate, aligned with the surface, only while scanning.
3.2 THE viewer SHALL accept candidates that match the manifest's surface (`horizontal`, `vertical`, `any`).
3.3 WHEN the user taps and placement is allowed THE viewer SHALL request placement once; the anchor SHALL be created inside the next XR frame using that frame's hit result.
3.4 IF a capture is active, or a control was touched less than 700 ms before, or there is no candidate, THEN a tap SHALL NOT place.
3.5 Touches on viewer controls SHALL cancel the WebXR select they would generate (`beforexrselect`).
3.6 WHEN placed THE content SHALL face the user (its +Z towards the camera, rotation about the vertical only) and follow the anchor when the anchor pose updates.
3.7 IF anchors are not granted THEN THE viewer SHALL place at the hit pose for the session and record that the placement is session-relative.

### 4. Emulation

4.1 WHEN the URL contains `?emulate` THE viewer SHALL install a WebXR emulator with a synthetic room and run the same WebXR adapter against it.
4.2 THE emulator SHALL be loaded only in that case (separate chunk).

### 5. Publishing

5.1 THE repository SHALL contain a workflow that builds the example and publishes it to GitHub Pages over HTTPS. It SHALL NOT be pushed without the team's confirmation.

## Correctness properties

- P1 Placement is requested at most once between two outcomes (placed, failed, reset).
- P2 Placement is never requested while captured, inside the control guard, without a candidate, or outside scanning.
- P3 After start, the stage is `experience` if and only if content is placed.
- P4 `faceUserYaw` turns +Z towards the viewer: the rotated axis is parallel to the horizontal direction from content to viewer.
- P5 `surfaceOrientation` classifies a pose as horizontal (up), vertical or other from its normal, and the classes do not overlap.
