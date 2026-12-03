# Requirements: tracking, recovery, light and adaptive quality (Task 7)

## Introduction

Phone AR loses tracking often and briefly: in one study, 267 tracking errors took 9 % of AR time, with a median of 1.8 s (Mulloni et al. 2012, p. 3). WebXR tells the page only that the viewer pose is missing (`null`) or estimated (`emulatedPosition`). It does not say why, while ARCore itself knows five reasons (too little light, too much motion, too few features, camera taken by another app, bad state). Meanwhile the phone heats up, the battery drains, and a session left on a table keeps the camera running (FN-013, FN-016).

Task 7 makes the viewer handle this the same way for every app:

- a short loss passes without noise; a longer one gets a strip that says what probably happened and what to do; options appear when waiting does not help;
- content is never drawn while its position is not trusted, and when it comes back moved, the move is announced;
- virtual light follows the room's light, smoothly, and content never goes too dark to see;
- quality steps down when frames get slow or the battery is low, and steps up only after a long calm period;
- the screen stays on during a session, and a session nobody uses ends by itself.

## Glossary

- **Trusted pose**: a viewer pose with `tracking` equal to `tracking`. A missing pose (`lost`) and an estimated one (`limited`) are not trusted.
- **Loss**: a run of frames without a trusted pose, after the session has had one. `initializing` is not a loss (FN-008).
- **Strip**: the recovery message in the bar's line, with a warning style.
- **Stale placement**: content placed before a loss of at least 9 s; its anchor may have moved.
- **Tier**: `high`, `medium` or `low`, as in `DeviceTier`.

## Requirements

### 1. Recovery

1.1 WHEN a loss lasts less than 0.9 s THE viewer SHALL NOT show the strip, and SHALL show the content again on the first trusted frame.
1.2 WHEN a loss lasts 0.9 s THE viewer SHALL show the strip with a probable cause and one action, in one line (UI-05), and SHALL hide app controls (UI-08).
1.3 WHEN a loss lasts 5 s AND content is placed THE bar SHALL offer "Place again" next to Exit.
1.4 WHEN tracking returns after the strip was shown THE viewer SHALL keep the strip and the content hidden until 5 consecutive trusted frames spanning at least 0.5 s have passed; a new loss during that time continues the same loss.
1.5 WHEN the strip ends THE viewer SHALL say "Back on track" in the line; WHEN the loss lasted at least 9 s AND content is placed THE bar SHALL ask whether the content is where it was, with "Keep it" and "Place again".
1.6 Every loss SHALL go to the event log with its start, its cause, whether the strip was shown, and its length.

### 2. Causes

2.1 THE cause SHALL be inferred, in this order: the session is not visible (`hidden`); the light fell below a quarter of the session's reference, or below an absolute floor (`dark`); the viewer turned faster than 150°/s or moved faster than 1.2 m/s in the 0.4 s before the loss (`fast`); otherwise `unknown`, which asks for light and detail, as ARCore's "insufficient features" advice does.
2.2 THE cause MAY change while the strip shows (for example when the light comes back); the strip SHALL then show the new cause.

### 3. Nothing moves in silence

3.1 Content SHALL NOT be drawn while the pose is not trusted (the strip is shown, or the pose is missing or estimated).
3.2 WHEN the placed content's anchor has moved more than 5 cm from where the person last saw it THE line SHALL announce the move with its size in centimetres. A move during a loss SHALL be announced once, with the recovery message.

### 4. Light

4.1 WHEN the platform gives a light estimate THE viewer SHALL smooth it with a time constant of 0.6 s, and SHALL drive the virtual lights from it: direction from the estimate, colour from its tint, intensity relative to the session's reference light.
4.2 The intensity scale SHALL stay between 40 % and 150 % of the default light, so content never goes too dark to see.
4.3 WITHOUT a light estimate THE viewer SHALL keep its default lights.

### 5. Adaptive quality

5.1 THE viewer SHALL step the tier down one level when frames are slow (loop p90 above 28 ms, or frame interval p90 above 50 ms) for 3 s without a break.
5.2 THE viewer SHALL step the tier up one level when frames are fast (loop p90 below 14 ms and frame interval p90 below 40 ms) for 15 s without a break, and never above the device's base tier.
5.3 WHEN the battery is at or below 15 % and not charging THE tier SHALL be `low`. WHEN the system reports compute pressure `serious` THE tier SHALL be at most `medium`; `critical` SHALL make it `low`.
5.4 Every change SHALL call `onQualityChange` with the new tier and go to the event log with its reason. The viewer SHALL reduce its own load with the tier (surface fills; pixel ratio in the 3D view).

### 6. Screen and idle sessions

6.1 WHILE a session runs THE viewer SHALL hold a screen wake lock, and SHALL request it again when the page becomes visible.
6.2 WHEN an AR session has had no touch and the phone has stayed within 2 cm and 2° (or without a pose) for 60 s THE line SHALL warn that AR ends soon; WHEN this lasts 90 s THE viewer SHALL end the session and say why on the start screen. A touch or a movement resets the count.
6.3 In the 3D view, 90 s without a touch SHALL release the wake lock instead of ending anything.

### 7. Diagnostics

7.1 Telemetry SHALL include the recovery phase, the tier, the light scale and the raw light level, battery level and charging state, and the idle time.
7.2 Development builds SHALL be able to force a loss, an anchor move and idle time, so the flows can be tested on a desktop.

## Correctness properties

- R1 Strip timing: the strip is never shown before 0.9 s of continuous loss; a loss shorter than 0.9 s never shows it and ends on the first trusted frame.
- R2 Resume: after the strip, the phase returns to `ok` only after at least 5 consecutive trusted frames and 0.5 s; any untrusted frame in between restarts the count without restarting the loss.
- R3 Flags: options appear exactly when the loss has lasted 5 s and stale exactly at 9 s; within a loss, the flags never turn off; every loss ends with exactly one `recovered` event.
- R4 Content trust: content is trusted exactly when the phase is `ok`.
- R5 Causes: `hidden` always wins; `dark` beats `fast`; `fast` needs a speed above its threshold; with no evidence the cause is `unknown`.
- R6 Moves: a move is announced exactly when the distance from the last announced position exceeds 5 cm, and the reference then becomes the new position.
- R7 Light: the smoothed value always lies between the previous value and the new sample, a constant input is reproduced exactly, and the intensity scale is always within [0.4, 1.5].
- R8 Quality: the tier is never above the cap (base tier, battery, pressure); it goes down only after 3 s of slow frames, up only after 15 s of fast frames, one level at a time.
- R9 Idle: the warning comes only after 60 s without touch or movement, the end only after 90 s, and any touch or movement beyond the thresholds resets both.
